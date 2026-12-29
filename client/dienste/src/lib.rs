//! Alles, was der Launcher bei den Salami-Diensten macht: Capes, Shop, Freunde, Teilen, Handy-App, Quests.
//!
//! Einstieg ist [`Salami`]. Kennt weder Fenster noch Profile; was es davon braucht, kommt über [`Ausweis`] und
//! [`Umfeld`]. Fehlt ein Dienst, fehlt nur seine Funktion: Nichts hier hält den Launcher oder ein Spiel auf.
//! Feldnamen der Antworten stehen in `ui/src/bruecke/dienste.ts`.

pub mod angelegtes;
pub mod app;
mod bremse;
pub mod capebild;
pub mod capes;
pub mod clips;
mod datei;
mod ereignis;
mod fehler;
pub mod freunde;
pub mod galerie;
pub mod katalog;
pub mod medien;
mod modell;
mod netz;
mod online;
pub mod pruefen;
pub mod quests;
mod sitzung;
pub mod spielzeit;
mod stand;
pub mod teilen;

pub use ereignis::{Anruf, Ereignis, Klingelende, Sender};
pub use fehler::{Code, Dienstfehler, Ergebnis, Fehler};
pub use netz::Adressen;
pub use sitzung::{Aktiv, Ausweis};
pub use stand::AlteHuellen;

use salami_auth::Schutz;
use salami_core::Abbruch;
use serde::Serialize;
use std::collections::HashMap;
use std::future::Future;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard};
use uuid::Uuid;

/// Was die Dienste vom übrigen Launcher wissen müssen. Die Aufrufe dürfen blockieren.
pub trait Umfeld: Send + Sync {
    /// Einstellung `salami_app_sync`: Spielzeit und Screenshots zur Handy-App
    fn abgleich_an(&self) -> bool;
    /// Noch laufende Spiele mit dem bisherigen Ende
    fn laufende(&self) -> Vec<spielzeit::Sitzung>;
    /// Gerade startet ein Spiel; dann wird nichts hochgeladen.
    fn startet(&self) -> bool;
    /// Screenshots aller Profile
    fn screenshots(&self) -> Vec<app::Screenshot>;
    /// `None`: Clips sollen nicht zur Handy-App (`salami_app_clips`).
    fn clips(&self) -> Option<Vec<clips::Clip>> {
        None
    }
}

pub struct Aufbau {
    pub wurzel: PathBuf,
    pub adressen: Adressen,
    pub schutz: Arc<dyn Schutz>,
    pub ausweis: Arc<dyn Ausweis>,
    pub umfeld: Arc<dyn Umfeld>,
    pub sender: Sender,
    pub alt: AlteHuellen,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Spieler {
    pub uuid: Uuid,
    pub name: String,
}

/// Für wen eine Anfrage läuft. Nach einem Kontowechsel ist `abbruch` ausgelöst.
#[derive(Clone)]
pub(crate) struct Wer {
    pub uuid: Uuid,
    pub abbruch: Abbruch,
}

#[derive(Default)]
struct Kontostand {
    aktiv: Option<Aktiv>,
    abbruch: Abbruch,
}

/// Billig zu klonen.
#[derive(Clone)]
pub struct Salami(Arc<Innen>);

pub(crate) struct Innen {
    wurzel: PathBuf,
    ablage: Arc<stand::Ablage>,
    netz: netz::Netz,
    ausweis: Arc<dyn Ausweis>,
    umfeld: Arc<dyn Umfeld>,
    sender: Sender,
    /// Beendet alle Hintergrundarbeiten.
    ende: Abbruch,
    konto: Mutex<Kontostand>,
    schalter: Mutex<stand::Schalter>,
    /// Ließ sich die Datei beim Öffnen nicht lesen, darf sie niemand überschreiben.
    schalter_lesbar: bool,
    token: Mutex<stand::Alletoken>,
    /// Sitzungen zum Prüfen von Capes, nie auf der Platte
    pruefer: Mutex<HashMap<Uuid, salami_auth::Geheim>>,
    token_lesbar: bool,
    token_schreiben: tokio::sync::Mutex<()>,
    tore: Mutex<sitzung::Tore>,
    katalog: katalog::Lager,
    angelegtes: Mutex<angelegtes::Beobachtet>,
    capes: capes::Lager,
    galerie: galerie::Lager,
    freunde: freunde::Lager,
    medien: medien::Lager,
    spielzeit: spielzeit::Puffer,
    app: app::Lager,
    quests: quests::Lager,
    online: Mutex<Option<u32>>,
}

/// Ein Absturz in einem anderen Faden soll die Dienste nicht dauerhaft sperren.
pub(crate) fn sperren<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// Unix-Millisekunden
pub(crate) fn jetzt() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

pub(crate) async fn blockierend<T: Send + 'static>(
    arbeit: impl FnOnce() -> Ergebnis<T> + Send + 'static,
) -> Ergebnis<T> {
    tokio::task::spawn_blocking(arbeit).await.map_err(|e| {
        Fehler::Kern(salami_core::Fehler::Start {
            grund: e.to_string().into(),
        })
    })?
}

impl Salami {
    /// Liest den gespeicherten Stand und übernimmt den des alten Launchers. Blockiert, schickt aber nichts.
    pub fn oeffnen(a: Aufbau) -> Self {
        let ordner = a.wurzel.join("salami_dienste");
        let ablage = Arc::new(stand::Ablage::neu(ordner.clone(), a.schutz));
        let (mut schalter, schalter_lesbar) = match ablage.schalter() {
            Ok(s) => (s, true),
            Err(f) => {
                log::warn!("Schalter der Dienste nicht lesbar: {}", f.code());
                (Default::default(), false)
            }
        };
        let spielzeit = spielzeit::Puffer::oeffnen(ordner.join("spielzeit.json"));
        let (mut token, token_lesbar) = match ablage.token() {
            Ok(t) => (t, true),
            Err(f) => {
                log::warn!("Sitzungen nicht lesbar: {}", f.code());
                (Default::default(), false)
            }
        };
        let vorher = schalter.uebernommen.len();
        let mut alt = stand::Altbestand::default();
        if schalter_lesbar {
            alt = stand::uebernehmen(&a.wurzel, &a.alt, &mut schalter);
        }
        if schalter.uebernommen.len() != vorher {
            for (id, t) in alt.token {
                let da = token.entry(id).or_default();
                da.capes = da.capes.take().or(t.capes);
                da.app = da.app.take().or(t.app);
            }
            // Erst Spielzeit und Token sichern, zuletzt den Vermerk, dass alles übernommen ist.
            let r = spielzeit.dazu(alt.sitzungen).and_then(|()| {
                if token_lesbar {
                    ablage.token_schreiben(&token)?;
                }
                ablage.schalter_schreiben(&schalter)
            });
            if let Err(f) = r {
                log::warn!("Übernahme der Dienste nicht gespeichert: {}", f.code());
            }
        } else if schalter_lesbar && !ordner.join("stand.json").exists() {
            // Die Kennung dieser Installation soll gleich bleiben.
            let _ = ablage.schalter_schreiben(&schalter);
        }
        let aktiv = a.ausweis.aktiv().unwrap_or_else(|f| {
            log::warn!("Konto für die Dienste nicht lesbar: {}", f.code());
            None
        });
        Self(Arc::new(Innen {
            netz: netz::Netz::neu(a.adressen),
            katalog: katalog::Lager::oeffnen(&ordner),
            capes: capes::Lager::oeffnen(&ordner),
            galerie: galerie::Lager::oeffnen(&ordner),
            app: app::Lager::oeffnen(&ordner),
            medien: medien::Lager::neu(a.wurzel.join("salami_friends").join("media")),
            angelegtes: Default::default(),
            freunde: Default::default(),
            quests: Default::default(),
            online: Default::default(),
            wurzel: a.wurzel,
            ablage,
            ausweis: a.ausweis,
            umfeld: a.umfeld,
            sender: a.sender,
            ende: Abbruch::new(),
            konto: Mutex::new(Kontostand {
                aktiv,
                abbruch: Abbruch::new(),
            }),
            schalter: Mutex::new(schalter),
            schalter_lesbar,
            token: Mutex::new(token),
            token_lesbar,
            token_schreiben: Default::default(),
            tore: Default::default(),
            pruefer: Default::default(),
            spielzeit,
        }))
    }

    /// Startet die Hintergrundarbeiten: Online-Zahl, Kataloge, Freunde, Quests und Handy-App. Was
    /// ausgeschaltet ist, schickt nichts. Braucht eine laufende Tokio-Umgebung.
    pub fn starten(&self) {
        self.dauerhaft(online::dauernd);
        self.dauerhaft(katalog::dauernd);
        self.dauerhaft(freunde::dauernd);
        self.dauerhaft(app::dauernd);
        self.dauerhaft(clips::dauernd);
        self.dauerhaft(quests::dauernd);
        self.dauerhaft(angelegtes::beobachten);
    }

    fn dauerhaft<F: Future<Output = ()> + Send + 'static>(
        &self,
        arbeit: impl FnOnce(Arc<Innen>) -> F,
    ) {
        let (ende, arbeit) = (self.0.ende.clone(), arbeit(self.0.clone()));
        tokio::spawn(async move {
            tokio::select! {
                _ = ende.cancelled() => {}
                _ = arbeit => {}
            }
        });
    }

    /// Hört mit allem auf und meldet den Launcher höflich ab, höchstens zwei Sekunden lang.
    pub async fn beenden(&self) {
        self.0.ende.cancel();
        sperren(&self.0.konto).abbruch.cancel();
        online::abmelden(&self.0).await;
    }

    /// Nach Anmelden, Wechseln, Erneuern und Entfernen eines Kontos aufrufen. Was für das alte Konto noch
    /// läuft, endet mit `abgebrochen`.
    pub async fn konto_geaendert(&self) {
        let ausweis = self.0.ausweis.clone();
        let neu = match blockierend(move || ausweis.aktiv()).await {
            Ok(n) => n,
            Err(f) => return log::warn!("Konto für die Dienste nicht lesbar: {}", f.code()),
        };
        let wechsel = {
            let mut k = sperren(&self.0.konto);
            if k.aktiv == neu {
                return;
            }
            let wechsel = k.aktiv.as_ref().map(|a| a.uuid) != neu.as_ref().map(|a| a.uuid);
            if wechsel {
                k.abbruch.cancel();
                k.abbruch = Abbruch::new();
            }
            k.aktiv = neu;
            wechsel
        };
        let i = &self.0;
        i.freunde.konto_geaendert(wechsel);
        i.app.anstossen();
        i.quests.anstossen();
        if wechsel {
            i.app.konto_gewechselt();
            // Sie nennt auch, was nur dem alten Konto gehört.
            i.galerie.veraltet();
            for e in [
                Ereignis::KatalogGeaendert,
                Ereignis::BelohnungenGeaendert,
                Ereignis::AngelegtesGeaendert,
                Ereignis::SalamicapesGeaendert,
            ] {
                i.senden(e);
            }
        }
        for e in [
            Ereignis::FreundeGeaendert,
            Ereignis::AppGeaendert,
            Ereignis::QuestsGeaendert,
        ] {
            i.senden(e);
        }
    }

    /// Nach dem Entfernen eines Kontos aufrufen, statt [`Self::konto_geaendert`].
    pub async fn konto_entfernt(&self, spieler: Uuid) {
        // Bricht erst ab, was für dieses Konto noch läuft und sich sonst neu anmelden könnte.
        self.konto_geaendert().await;
        self.0.sitzungen_beenden(spieler).await;
    }

    /// Nach einer Änderung an `salami_app_sync` und nach jedem Spiel: gleich abgleichen statt erst in ein paar Minuten
    pub fn anstossen(&self) {
        self.0.app.anstossen();
        self.0.quests.anstossen();
    }

    pub fn online_zahl(&self) -> Option<u32> {
        *sperren(&self.0.online)
    }
}

impl Innen {
    pub(crate) fn senden(&self, e: Ereignis) {
        if !self.ende.is_cancelled() {
            (self.sender)(e);
        }
    }

    pub(crate) fn aktiv(&self) -> Option<Aktiv> {
        sperren(&self.konto).aktiv.clone()
    }

    /// Aktives Konto, auch wenn seine Anmeldung abgelaufen ist
    pub(crate) fn wer(&self) -> Ergebnis<Wer> {
        let k = sperren(&self.konto);
        let a = k.aktiv.as_ref().ok_or(Code::KeinKonto)?;
        Ok(Wer {
            uuid: a.uuid,
            abbruch: k.abbruch.clone(),
        })
    }

    pub(crate) fn konto_abgelaufen(&self, wer: &Wer) {
        {
            let mut k = sperren(&self.konto);
            match &mut k.aktiv {
                Some(a) if a.uuid == wer.uuid && !a.abgelaufen => a.abgelaufen = true,
                _ => return,
            }
        }
        for e in [
            Ereignis::FreundeGeaendert,
            Ereignis::AppGeaendert,
            Ereignis::QuestsGeaendert,
        ] {
            self.senden(e);
        }
    }

    /// Verwirft das Ergebnis, sobald ein anderes Konto gilt.
    pub(crate) async fn fuer<T>(
        &self,
        wer: &Wer,
        arbeit: impl Future<Output = Ergebnis<T>>,
    ) -> Ergebnis<T> {
        tokio::select! {
            biased;
            _ = wer.abbruch.cancelled() => Err(Code::Abgebrochen.into()),
            r = arbeit => {
                if wer.abbruch.is_cancelled() {
                    return Err(Code::Abgebrochen.into());
                }
                r
            }
        }
    }

    pub(crate) fn spielerschalter(&self, id: Uuid) -> stand::Spielerschalter {
        let s = sperren(&self.schalter);
        s.spieler.get(&id).cloned().unwrap_or_default()
    }

    /// Ändert und speichert. Klappt das Speichern nicht, gilt weiter der alte Stand.
    pub(crate) async fn schalter_aendern(
        self: &Arc<Self>,
        aenderung: impl FnOnce(&mut stand::Schalter) + Send + 'static,
    ) -> Ergebnis<()> {
        let i = self.clone();
        blockierend(move || {
            if !i.schalter_lesbar {
                return Err(i.ablage.schalter().err().unwrap_or_else(|| {
                    // Inzwischen lesbar; bis zum Neustart gilt trotzdem nur, was beim Öffnen gelesen wurde.
                    Fehler::Kern(salami_core::Fehler::datei(
                        &i.ablage.ordner,
                        "war beim Start nicht lesbar",
                    ))
                }));
            }
            let mut s = sperren(&i.schalter);
            let mut neu = s.clone();
            aenderung(&mut neu);
            i.ablage.schalter_schreiben(&neu)?;
            *s = neu;
            Ok(())
        })
        .await
    }
}

/// Zeit aus einer Antwort (RFC 3339) in Unix-Millisekunden
pub(crate) fn zeit(text: &str) -> Option<i64> {
    let t = chrono::DateTime::parse_from_rfc3339(text).ok()?;
    let ms = t.timestamp_millis();
    // Bis zum Jahr 2200; mehr verträgt keine Anzeige.
    (0..7_258_118_400_000).contains(&ms).then_some(ms)
}

pub(crate) fn als_zeit(ms: i64) -> String {
    chrono::DateTime::from_timestamp_millis(ms)
        .unwrap_or_default()
        .to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

/// Pause vor dem nächsten Versuch: verdoppelt sich bis `hoechstens`, dazu bis zu ein Viertel Zufall, damit nach
/// einer Störung nicht alle Launcher im selben Augenblick wiederkommen.
pub(crate) fn pause(versuch: u32, hoechstens: std::time::Duration) -> std::time::Duration {
    let grund = std::time::Duration::from_secs(1 << versuch.min(10)).min(hoechstens);
    grund + grund.mul_f64(f64::from(zufall() % 1000) / 4000.0)
}

pub(crate) fn zufall() -> u32 {
    Uuid::new_v4().as_fields().0
}

/// Fremder Name oder Text: ohne Steuer- und Formatzeichen, gekürzt
pub(crate) fn sauber(text: &str, zeichen: usize) -> String {
    text.chars()
        .filter(|c| !c.is_control() && *c != '§' && !unsichtbar(*c))
        .take(zeichen)
        .collect()
}

/// Dreht die Schreibrichtung oder versteckt sich im Text.
fn unsichtbar(c: char) -> bool {
    matches!(c, '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}')
}

pub(crate) fn name_erlaubt(name: &str) -> bool {
    (1..=16).contains(&name.len()) && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
}
