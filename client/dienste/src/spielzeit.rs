//! Beendete Spielsitzungen, die der App-Server noch nicht hat. Sie bleiben auf der Platte, bis er jede
//! einzelne angenommen hat. Doppelt melden schadet nicht: Der Server erkennt sie an der Kennung.

use crate::datei;
use crate::fehler::{Code, Ergebnis};
use crate::netz::{Anfrage, Dienst, JSON_HOECHSTENS};
use crate::{als_zeit, sauber, sperren, Innen, Salami, Wer};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Mutex;
use uuid::Uuid;

const HOECHSTENS: usize = 2000;
const JE_ANFRAGE: usize = 200;

/// Zeiten in Unix-Millisekunden
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Sitzung {
    pub id: Uuid,
    pub spieler: Uuid,
    pub start: i64,
    pub ende: i64,
    pub profil: String,
    pub minecraft: String,
}

impl Sitzung {
    /// Dieselbe Kennung für denselben Lauf, egal wie oft er gemeldet wird
    pub fn kennung(lauf: &str, begonnen: i64) -> Uuid {
        let h = Sha256::digest(format!("salami-lauf|{lauf}|{begonnen}"));
        let mut b = [0; 16];
        b.copy_from_slice(&h[..16]);
        uuid::Builder::from_random_bytes(b).into_uuid()
    }

    fn json(&self, offen: bool) -> Value {
        let mut v = json!({
            "id": self.id,
            "start": als_zeit(self.start),
            "end": als_zeit(self.ende.max(self.start)),
            "profile": sauber(&self.profil, 80),
            "mcVersion": sauber(&self.minecraft, 40),
        });
        if offen {
            v["open"] = json!(true);
        }
        v
    }
}

/// Noch nicht gemeldete Sitzung aus `salami_app.json`
pub(crate) fn alte_sitzung(w: &Value, spieler: Option<Uuid>) -> Option<Sitzung> {
    let zeit = |n: &str| match w.get(n)? {
        Value::String(t) => crate::zeit(t),
        Value::Number(n) => n.as_i64(),
        _ => None,
    };
    let text = |n: &str| w.get(n).and_then(Value::as_str).unwrap_or("").to_owned();
    Some(Sitzung {
        id: w.get("id")?.as_str()?.parse().ok()?,
        spieler: spieler?,
        start: zeit("start")?,
        ende: zeit("end")?,
        profil: text("profile"),
        minecraft: text("mc_version"),
    })
}

#[derive(Default, Serialize, Deserialize)]
struct Inhalt {
    #[serde(default)]
    sitzungen: Vec<Sitzung>,
}

pub(crate) struct Puffer {
    pfad: PathBuf,
    /// `None`: Datei gerade nicht lesbar; dann wird sie auch nicht überschrieben.
    liste: Mutex<Option<Vec<Sitzung>>>,
    /// Vom Server einzeln abgewiesen. Bleibt auf der Platte und wird erst nach einem Neustart wieder versucht.
    abgewiesen: Mutex<HashSet<Uuid>>,
}

impl Puffer {
    pub fn oeffnen(pfad: PathBuf) -> Self {
        let liste = lesen(&pfad)
            .inspect_err(|f| log::warn!("Gepufferte Spielzeit nicht lesbar: {}", f.code()))
            .ok();
        Self {
            pfad,
            liste: Mutex::new(liste),
            abgewiesen: Default::default(),
        }
    }

    fn aendern<T>(&self, arbeit: impl FnOnce(&mut Vec<Sitzung>) -> T) -> Ergebnis<T> {
        let mut l = sperren(&self.liste);
        let mut neu = match &*l {
            Some(l) => l.clone(),
            None => lesen(&self.pfad)?,
        };
        let r = arbeit(&mut neu);
        if l.as_ref() != Some(&neu) {
            let inhalt = Inhalt { sitzungen: neu };
            datei::json_schreiben(&self.pfad, &inhalt)?;
            neu = inhalt.sitzungen;
        }
        *l = Some(neu);
        Ok(r)
    }

    pub fn dazu(&self, neue: Vec<Sitzung>) -> Ergebnis<()> {
        if neue.is_empty() {
            return Ok(());
        }
        self.aendern(|l| {
            for s in neue {
                if !l.iter().any(|a| a.id == s.id) {
                    l.push(s);
                }
            }
            let zu_viel = l.len().saturating_sub(HOECHSTENS);
            l.drain(..zu_viel);
        })
    }

    pub fn von(&self, spieler: Uuid) -> Vec<Sitzung> {
        let l = sperren(&self.liste);
        let l = l.iter().flatten();
        l.filter(|s| s.spieler == spieler).cloned().collect()
    }

    /// Was der Server annehmen kann. Eine Sitzung aus der Zukunft (verstellte Uhr) wartet, bis sie es nicht mehr ist.
    pub fn zu_melden(&self, spieler: Uuid) -> Vec<Sitzung> {
        let abgewiesen = sperren(&self.abgewiesen).clone();
        let mut l = self.von(spieler);
        l.retain(|s| vergangen(s) && !abgewiesen.contains(&s.id));
        l
    }

    fn weg(&self, ids: &[Uuid]) -> Ergebnis<()> {
        self.aendern(|l| l.retain(|s| !ids.contains(&s.id)))
    }

    pub fn vergessen(&self, spieler: Uuid) -> Ergebnis<()> {
        self.aendern(|l| l.retain(|s| s.spieler != spieler))
    }
}

fn vergangen(s: &Sitzung) -> bool {
    s.start < crate::jetzt() + 60_000
}

fn lesen(pfad: &std::path::Path) -> Ergebnis<Vec<Sitzung>> {
    Ok(datei::json_lesen::<Inhalt>(pfad)?
        .unwrap_or_default()
        .sitzungen)
}

impl Salami {
    /// Merkt sich ein beendetes Spiel, wenn sein Spieler Quests oder den Abgleich eingeschaltet hat. Zeit von davor
    /// zählt nicht mit. Blockiert. Erst nach `Ok` gilt der Lauf als erledigt; doppelt aufrufen schadet nicht.
    pub fn gespielt(&self, mut s: Sitzung) -> Ergebnis<()> {
        let i = &self.0;
        let schalter = i.spielerschalter(s.spieler);
        let Some(seit) = schalter.spielzeit_seit(i.umfeld.abgleich_an()) else {
            return Ok(());
        };
        s.start = s.start.max(seit);
        if s.ende <= s.start {
            return Ok(());
        }
        i.spielzeit.dazu(vec![s])?;
        i.senden(crate::Ereignis::AppGeaendert);
        Ok(())
    }
}

impl Innen {
    /// Meldet alles Gepufferte dieses Spielers und den Zwischenstand laufender Spiele.
    pub(crate) async fn spielzeit_melden(&self, wer: &Wer) -> Ergebnis<()> {
        let umfeld = self.umfeld.clone();
        let (an, laufende) =
            crate::blockierend(move || Ok((umfeld.abgleich_an(), umfeld.laufende()))).await?;
        let Some(seit) = self.spielerschalter(wer.uuid).spielzeit_seit(an) else {
            return Ok(());
        };
        let fertige = self.spielzeit.zu_melden(wer.uuid);
        let mut stapel: Vec<&[Sitzung]> = fertige.chunks(JE_ANFRAGE).rev().collect();
        while let Some(teil) = stapel.pop() {
            match self.sitzungen_schicken(wer, teil, false).await {
                Ok(()) => {}
                // Eine unpassende hält sonst alle anderen auf: halbieren, bis sie allein ist.
                Err(f) if f.ist(Code::PasstNicht) => match teil {
                    [s] => {
                        log::info!("Spielsitzung abgewiesen");
                        sperren(&self.spielzeit.abgewiesen).insert(s.id);
                    }
                    _ => {
                        let (vorn, hinten) = teil.split_at(teil.len() / 2);
                        stapel.extend([hinten, vorn]);
                    }
                },
                Err(f) => return Err(f),
            }
        }
        let offene: Vec<_> = laufende
            .into_iter()
            .filter(|s| s.spieler == wer.uuid && s.ende > seit && vergangen(s))
            .map(|s| Sitzung {
                start: s.start.max(seit),
                ..s
            })
            .collect();
        if !offene.is_empty() {
            match self.sitzungen_schicken(wer, &offene, true).await {
                // Nur ein Zwischenstand; das fertige Spiel kommt später noch einmal.
                Err(f) if f.ist(Code::PasstNicht) => {}
                r => r?,
            }
        }
        Ok(())
    }

    async fn sitzungen_schicken(&self, wer: &Wer, teil: &[Sitzung], offen: bool) -> Ergebnis<()> {
        let inhalt = json!({ "sessions": teil.iter().map(|s| s.json(offen)).collect::<Vec<_>>() });
        self.mit_sitzung(wer, Dienst::App, JSON_HOECHSTENS, None, |_| {
            let r = self.netz.an(Method::POST, Dienst::App, "/v1/sync/sessions");
            r.inhalt(&inhalt)
        })
        .await?;
        if !offen {
            // Bricht hier alles ab, wird noch einmal gemeldet und der Server zählt sie nicht doppelt.
            self.spielzeit
                .weg(&teil.iter().map(|s| s.id).collect::<Vec<_>>())?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sitzung(n: u8, spieler: Uuid) -> Sitzung {
        Sitzung {
            id: Uuid::from_bytes([n; 16]),
            spieler,
            start: 1_700_000_000_000,
            ende: 1_700_000_100_000,
            profil: "PvP".into(),
            minecraft: "1.21.11".into(),
        }
    }

    #[test]
    fn puffer_ueberlebt_neustart_und_zaehlt_nichts_doppelt() {
        let o = tempfile::tempdir().unwrap();
        let pfad = o.path().join("spielzeit.json");
        let (a, b) = (Uuid::from_bytes([1; 16]), Uuid::from_bytes([2; 16]));
        let p = Puffer::oeffnen(pfad.clone());
        p.dazu(vec![sitzung(1, a), sitzung(2, b)]).unwrap();
        p.dazu(vec![sitzung(1, a)]).unwrap();
        let p = Puffer::oeffnen(pfad);
        assert_eq!(p.von(a), [sitzung(1, a)]);
        p.weg(&[sitzung(1, a).id]).unwrap();
        assert!(p.von(a).is_empty());
        assert_eq!(p.von(b).len(), 1);
    }

    #[test]
    fn unlesbarer_puffer_wird_nicht_ueberschrieben() {
        let o = tempfile::tempdir().unwrap();
        // Ein Ordner an dieser Stelle: Lesen scheitert, ist aber kein „fehlt“.
        let pfad = o.path().join("spielzeit.json");
        std::fs::create_dir(&pfad).unwrap();
        let p = Puffer::oeffnen(pfad.clone());
        let a = Uuid::from_bytes([1; 16]);
        assert!(p.dazu(vec![sitzung(1, a)]).is_err());
        std::fs::remove_dir(&pfad).unwrap();
        p.dazu(vec![sitzung(1, a)]).unwrap();
        assert_eq!(p.von(a).len(), 1);
    }

    #[test]
    fn kennung_ist_fest() {
        let k = Sitzung::kennung("abc", 5);
        assert_eq!(k, Sitzung::kennung("abc", 5));
        assert_ne!(k, Sitzung::kennung("abc", 6));
        assert_eq!(k.get_version_num(), 4);
    }
}
