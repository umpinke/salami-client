//! Lange Aufgaben: Abbruch über eine Kennung der Oberfläche und Fortschritt in verträglicher Menge.

use crate::fehler::{t, Fehler, R};
use salami_core::{Abbruch, Ereignis};
use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};
use uuid::Uuid;

pub const ABSTAND: Duration = Duration::from_millis(100);
/// So viele zu früh gekommene Abbrüche merken wir uns.
const VORAB: usize = 64;

#[derive(Default)]
pub struct Vorgaenge(Mutex<Innen>);

#[derive(Default)]
struct Innen {
    laufend: HashMap<Uuid, Abbruch>,
    vorab: VecDeque<Uuid>,
}

impl Vorgaenge {
    fn offen(&self) -> MutexGuard<'_, Innen> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn beginnen(&self, id: Uuid) -> R<Abbruch> {
        let mut i = self.offen();
        if i.laufend.contains_key(&id) {
            return Err(Fehler::neu(
                "vorgang_doppelt",
                t("Das läuft schon.", "This is already running."),
                String::new(),
            ));
        }
        let abbruch = Abbruch::new();
        // Der Klick auf „Abbrechen“ kann den Auftrag überholen.
        if i.vorab.contains(&id) {
            abbruch.cancel();
        }
        i.laufend.insert(id, abbruch.clone());
        Ok(abbruch)
    }

    pub fn abbrechen(&self, id: Uuid) {
        let mut i = self.offen();
        if let Some(a) = i.laufend.get(&id) {
            return a.cancel();
        }
        if i.vorab.len() >= VORAB {
            i.vorab.pop_front();
        }
        i.vorab.push_back(id);
    }

    pub fn beenden(&self, id: Uuid) {
        self.offen().laufend.remove(&id);
    }

    pub fn laeuft_etwas(&self) -> bool {
        !self.offen().laufend.is_empty()
    }
}

/// Fortschritt der Pakete, die nicht über den Kern melden, in derselben Form
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Kopierstand {
    pub art: &'static str,
    pub schritt: &'static str,
    pub dateien: usize,
    pub dateien_gesamt: usize,
    pub bytes: u64,
    pub bytes_gesamt: u64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Meldung {
    Kern(Ereignis),
    Kopie(Kopierstand),
}

impl Meldung {
    fn gleicher_schritt(&self, andere: &Self) -> bool {
        match (self, andere) {
            (
                Self::Kern(Ereignis::Fortschritt { schritt: a, .. }),
                Self::Kern(Ereignis::Fortschritt { schritt: b, .. }),
            ) => a == b,
            (Self::Kopie(a), Self::Kopie(b)) => a.schritt == b.schritt,
            _ => false,
        }
    }

    fn ist_fortschritt(&self) -> bool {
        self.gleicher_schritt(self)
    }
}

#[derive(Default)]
struct Stand {
    zuletzt: Option<Instant>,
    offen: Option<Meldung>,
    zu: bool,
}

/// Lässt höchstens alle [`ABSTAND`] einen Fortschritt durch. Der letzte Stand jedes Schritts kommt immer an,
/// und zwar vor dem, was danach passiert.
pub struct Drossel {
    senden: Box<dyn Fn(Meldung) + Send + Sync>,
    stand: Mutex<Stand>,
}

impl Drossel {
    pub fn neu(senden: impl Fn(Meldung) + Send + Sync + 'static) -> Self {
        Self {
            senden: Box::new(senden),
            stand: Default::default(),
        }
    }

    /// Gesendet wird mit gehaltener Sperre, sonst könnten sich zwei Meldungen überholen.
    fn offen(&self) -> MutexGuard<'_, Stand> {
        self.stand.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn melden(&self, m: Meldung) {
        let mut s = self.offen();
        if s.zu {
            return;
        }
        if s.offen.as_ref().is_some_and(|o| !o.gleicher_schritt(&m)) {
            s.offen.take().into_iter().for_each(&self.senden);
        }
        if !m.ist_fortschritt() {
            return (self.senden)(m);
        }
        if s.zuletzt.is_some_and(|z| z.elapsed() < ABSTAND) {
            s.offen = Some(m);
            return;
        }
        s.offen = None;
        s.zuletzt = Some(Instant::now());
        (self.senden)(m);
    }

    /// Regelmäßig aufrufen, damit der letzte Stand auch dann erscheint, wenn nichts mehr folgt.
    pub fn nachholen(&self) {
        let mut s = self.offen();
        if s.zuletzt.is_none_or(|z| z.elapsed() >= ABSTAND) {
            if let Some(m) = s.offen.take() {
                s.zuletzt = Some(Instant::now());
                (self.senden)(m);
            }
        }
    }

    /// Schickt den letzten Stand; danach kommt nichts mehr.
    pub fn schliessen(&self) {
        let mut s = self.offen();
        s.offen.take().into_iter().for_each(&self.senden);
        s.zu = true;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use salami_core::Schritt;
    use std::sync::Arc;

    fn f(schritt: Schritt, dateien: usize) -> Meldung {
        Meldung::Kern(Ereignis::Fortschritt {
            schritt,
            dateien,
            dateien_gesamt: 9999,
            bytes: 0,
            bytes_gesamt: 0,
        })
    }

    fn drossel() -> (Drossel, Arc<Mutex<Vec<Meldung>>>) {
        let da: Arc<Mutex<Vec<Meldung>>> = Default::default();
        let ziel = da.clone();
        (Drossel::neu(move |m| ziel.lock().unwrap().push(m)), da)
    }

    #[test]
    fn letzter_stand_kommt_an() {
        let (d, da) = drossel();
        let beginn = Instant::now();
        for i in 1..=5000 {
            d.melden(f(Schritt::Assets, i));
        }
        let erlaubt = beginn.elapsed().as_millis() / ABSTAND.as_millis() + 1;
        assert!(da.lock().unwrap().len() as u128 <= erlaubt);
        std::thread::sleep(ABSTAND);
        d.nachholen();
        assert_eq!(da.lock().unwrap().last(), Some(&f(Schritt::Assets, 5000)));
        let vorher = da.lock().unwrap().len();
        d.nachholen();
        assert_eq!(da.lock().unwrap().len(), vorher, "nichts doppelt");
        d.melden(f(Schritt::Assets, 5001));
        d.schliessen();
        assert_eq!(da.lock().unwrap().last(), Some(&f(Schritt::Assets, 5001)));
        d.melden(f(Schritt::Assets, 1));
        assert_eq!(da.lock().unwrap().last(), Some(&f(Schritt::Assets, 5001)));
    }

    #[test]
    fn reihenfolge_beim_schrittwechsel() {
        let (d, da) = drossel();
        let schritt = Meldung::Kern(Ereignis::Schritt {
            schritt: Schritt::Mods,
        });
        d.melden(f(Schritt::Java, 1));
        d.melden(f(Schritt::Java, 2));
        d.melden(f(Schritt::Assets, 3));
        d.melden(schritt.clone());
        assert_eq!(
            *da.lock().unwrap(),
            [
                f(Schritt::Java, 1),
                f(Schritt::Java, 2),
                f(Schritt::Assets, 3),
                schritt
            ]
        );
    }

    #[test]
    fn abbrechen() {
        let v = Vorgaenge::default();
        let (a, b) = (Uuid::new_v4(), Uuid::new_v4());
        let laeuft = v.beginnen(a).unwrap();
        assert!(v.beginnen(a).is_err(), "doppelte Kennung");
        v.abbrechen(b);
        assert!(!laeuft.is_cancelled());
        v.abbrechen(a);
        assert!(laeuft.is_cancelled());
        assert!(
            v.beginnen(b).unwrap().is_cancelled(),
            "Abbruch kam vor dem Auftrag"
        );
        v.beenden(a);
        assert!(v.laeuft_etwas());
        v.beenden(b);
        assert!(!v.laeuft_etwas());
    }

    #[test]
    fn form_der_ereignisse() {
        let j = serde_json::to_value(f(Schritt::Assets, 1)).unwrap();
        assert_eq!(
            (j["art"].as_str(), j["schritt"].as_str()),
            (Some("fortschritt"), Some("assets"))
        );
    }
}
