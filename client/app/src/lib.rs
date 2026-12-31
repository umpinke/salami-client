//! Verbindet Konten, Profile, Inhalte und Spielstart zu dem, was die Oberfläche aufruft.
//!
//! Einstieg ist [`App::oeffnen`]. Ganz am Anfang von `main` muss
//! [`salami_core::begleiter::aufruf`] stehen, sonst startet kein Spiel.

pub mod ablage;
mod absturz;
mod alt;
pub mod aufraeumen;
pub mod clips;
mod eigene;
mod fehler;
mod grafik;
mod hilfe;
mod hochladen;
mod inhalte;
mod laeufe;
pub mod logbuch;
mod minime;
mod modpack;
mod nutzung;
mod profile;
mod protokolle;
mod salami;
mod start;
mod stick;
#[cfg(test)]
mod testfeld;

pub use ablage::{Dateiart, Uebernommen};
pub use absturz::{Absturzart, Deutung};
pub use aufraeumen::{Aufraeumart, Posten};
pub use eigene::{Eigene, Weggelegt};
pub use fehler::Fehler;
pub use hilfe::hilfetext;
pub use inhalte::{Aktualisiert, Wechsel};
pub use laeufe::Spielende;
pub use modpack::{Angelegt, Modpackdatei, Packwahl};
pub use nutzung::{Ersetzt, Modort};
pub use protokolle::{Protokollart, Protokolldatei};
pub use salami::{Ausgelassen, Auslassgrund, Teilmod, Teilumfang};
pub use start::{Gestartet, Kontowahl, Startwunsch};
pub use stick::VomStick;

use salami_auth::{AlteQuelle, Kontenverwaltung, Schutz, Systemschutz};
use salami_core::pack::Pack;
use salami_core::{Abbruch, Kern, Melder, Ordner};
use salami_daten::einstellungen::{Einstellungen, Einstellungsdatei};
use salami_daten::uebernahme::Bericht;
use salami_daten::{Daten, Datenordner, Text};
use salami_dienste::{AlteHuellen, Salami};
use salami_inhalte::Dienste;
use salami_neues::Nachladen;
use std::path::PathBuf;
use std::sync::Arc;

pub type Ergebnis<T> = Result<T, Fehler>;

pub(crate) fn text(de: impl Into<String>, en: impl Into<String>) -> Text {
    Text {
        de: de.into(),
        en: en.into(),
    }
}

/// Woraus der Launcher besteht. In Tests zeigen die Adressen auf einen lokalen Server.
pub struct Aufbau {
    /// Datenordner, siehe daten.md Abschnitt 2
    pub wurzel: PathBuf,
    /// Ordner mit den mitgelieferten Mods
    pub beilagen: PathBuf,
    pub schutz: Box<dyn Schutz>,
    pub anmeldung: salami_auth::Einstellungen,
    /// Zusatzwert der alten Windows-Hülle und Passwort des Sticks
    pub dpapi_zusatz: Option<Vec<u8>>,
    pub stick_passwort: Option<salami_auth::Geheim>,
    pub adressen: salami_core::Adressen,
    pub plattformen: salami_inhalte::Adressen,
    /// Dienst für hochgeladene Protokolle
    pub mclogs: String,
    pub pack: Pack,
    /// Capes, Freunde, Quests …
    pub salami: salami_dienste::Adressen,
    pub ereignisse: salami_dienste::Sender,
    /// Programm mit dem Begleiter; sonst das laufende selbst
    pub begleiter: Option<PathBuf>,
    /// Neuere Salami-Mods als die mitgelieferten
    pub nachladen: Option<Arc<Nachladen>>,
    /// Der Launcher läuft von einem Stick.
    pub stick: Option<VomStick>,
}

impl Aufbau {
    pub fn neu(wurzel: impl Into<PathBuf>, beilagen: impl Into<PathBuf>) -> Self {
        let wurzel = wurzel.into();
        Self {
            schutz: Box::new(Systemschutz::neu(&wurzel)),
            wurzel,
            beilagen: beilagen.into(),
            anmeldung: salami_auth::Einstellungen::vom_bau(),
            dpapi_zusatz: None,
            stick_passwort: None,
            adressen: Default::default(),
            plattformen: Default::default(),
            mclogs: "https://api.mclo.gs".into(),
            pack: Pack::eingebaut(),
            salami: Default::default(),
            ereignisse: Arc::new(|_| {}),
            begleiter: None,
            nachladen: None,
            stick: None,
        }
    }
}

/// Ein Vorgang mit Fortschritt und Abbruch; je Klick ein neuer.
#[derive(Clone)]
pub struct Vorgang {
    pub melder: Melder,
    pub abbruch: Abbruch,
}

impl Vorgang {
    pub fn neu(melder: Melder) -> Self {
        Self {
            melder,
            abbruch: Abbruch::new(),
        }
    }

    pub(crate) fn weiter(&self) -> Ergebnis<()> {
        if self.abbruch.is_cancelled() {
            return Err(salami_core::Fehler::Abgebrochen.into());
        }
        Ok(())
    }
}

/// Was beim Öffnen passiert ist und der Spieler erfahren soll.
#[derive(Debug, Default)]
pub struct Oeffnung {
    pub uebernahme: Bericht,
    /// Neu übernommene Konten; ohne Erneuerung müssen sie sich einmal neu anmelden.
    pub konten: usize,
    /// Der Launcher läuft trotzdem, z. B. bei unlesbaren alten Konten.
    pub fehler: Vec<Fehler>,
    /// Beiseitegelegte kaputte Einstellungen; es gelten die Vorgaben.
    pub kaputte_einstellungen: Option<PathBuf>,
}

/// Der geöffnete Launcher. Billig zu klonen.
#[derive(Clone)]
pub struct App {
    pub daten: Arc<Daten>,
    pub konten: Arc<Kontenverwaltung>,
    pub einstellungen: Einstellungsdatei,
    /// Schickt von selbst nichts, bis [`Salami::starten`] gerufen ist.
    pub salami: Salami,
    dienstadressen: Arc<salami_dienste::Adressen>,
    startet: salami::Startende,
    kern: Kern,
    plattformen: Arc<salami_inhalte::Adressen>,
    mclogs: Arc<str>,
    pack: Arc<Pack>,
    beilagen: PathBuf,
    begleiter: Option<PathBuf>,
    nachladen: Option<Arc<Nachladen>>,
    stick: Option<VomStick>,
    /// Starts lesen, die Java-Aktualisierung schreibt.
    java: Arc<tokio::sync::RwLock<()>>,
}

impl App {
    /// Öffnet alle Daten und übernimmt beim ersten Mal den alten Bestand. Schreibt Spielzeit gut, die
    /// ohne den Launcher zusammenkam.
    ///
    /// [`Fehler::OrdnerFehlt`]: Der verlegte Datenordner ist nicht erreichbar.
    /// `DatenbankKaputt`: Startdialog mit [`Daten::zuruecksetzen`].
    pub async fn oeffnen(a: Aufbau) -> Ergebnis<(Self, Oeffnung)> {
        im_hintergrund(move || {
            let einstellungen = Einstellungsdatei::neu(&a.wurzel, Some(arbeitsspeicher()));
            let geladen = einstellungen.laden()?;
            let verlegt = geladen.werte.custom_game_directory;
            let ordner = Ordner::neu(&a.wurzel)?;
            let ordner = match &verlegt {
                Some(v) => ordner.verlegt(v),
                None => ordner,
            };
            let daten = Daten::oeffnen(Datenordner::neu(&a.wurzel, verlegt.as_deref())?)?;
            let mut o = Oeffnung {
                kaputte_einstellungen: geladen.kaputt,
                ..Default::default()
            };
            // Was der Umstieg zu melden hatte, stand schon beim ersten Start auf dem Schirm.
            match daten.uebernahme_bericht().and_then(|damals| match damals {
                Some(_) => Ok(Bericht {
                    vollstaendig: true,
                    ..Default::default()
                }),
                None => daten.uebernehmen(false),
            }) {
                Ok(b) => o.uebernahme = b,
                Err(f) => o.fehler.push(f.into()),
            }
            daten.standardprofil()?;
            let schutz: Arc<dyn Schutz> = a.schutz.into();
            let konten = Kontenverwaltung::neu(&a.wurzel, Box::new(schutz.clone()), a.anmeldung);
            match konten.alte_uebernehmen(&AlteQuelle {
                pfad: a.wurzel.join("accounts.json"),
                dpapi_zusatz: a.dpapi_zusatz.clone(),
                stick_passwort: a.stick_passwort.clone(),
            }) {
                Ok(n) => o.konten = n,
                Err(f) => o.fehler.push(f.into()),
            }
            let mut kern = Kern::neu(ordner, Arc::new(|_| {}), Abbruch::new())?;
            kern.adressen = a.adressen;
            let (daten, konten) = (Arc::new(daten), Arc::new(konten));
            let startet = salami::Startende::default();
            let salami = Salami::oeffnen(salami_dienste::Aufbau {
                wurzel: a.wurzel,
                adressen: a.salami.clone(),
                schutz,
                ausweis: Arc::new(salami::Kontenausweis(konten.clone())),
                umfeld: Arc::new(salami::Nahes {
                    kern: kern.clone(),
                    daten: daten.clone(),
                    einstellungen: einstellungen.clone(),
                    startet: startet.clone(),
                    konten: konten.clone(),
                }),
                sender: a.ereignisse,
                alt: AlteHuellen {
                    dpapi_zusatz: a.dpapi_zusatz,
                    stick_passwort: a.stick_passwort,
                },
            });
            let app = Self {
                daten,
                konten,
                salami,
                dienstadressen: Arc::new(a.salami),
                startet,
                einstellungen,
                kern,
                plattformen: Arc::new(a.plattformen),
                mclogs: a.mclogs.into(),
                pack: Arc::new(a.pack),
                beilagen: a.beilagen,
                begleiter: a.begleiter,
                nachladen: a.nachladen,
                stick: a.stick,
                java: Default::default(),
            };
            if let Err(f) = app.abrechnen() {
                o.fehler.push(f);
            }
            app.spielzeit_melden();
            Ok((app, o))
        })
        .await
    }

    /// Wo Spieldateien, Java und Mods liegen, z. B. zum Kopieren auf einen Stick
    pub fn kernordner(&self) -> Ordner {
        self.kern.ordner.clone()
    }

    /// Kern mit Fortschritt und Abbruch dieses Vorgangs.
    pub fn kern(&self, v: &Vorgang) -> Kern {
        let mut k = self.kern.clone();
        k.lader.melder = v.melder.clone();
        k.lader.abbruch = v.abbruch.clone();
        k
    }

    /// Suche, Projektseiten und Packs lesen; dafür braucht es kein Profil.
    pub fn dienste(&self, v: &Vorgang) -> Ergebnis<Dienste> {
        let parallel = self.einstellungen()?.concurrent_downloads as usize;
        let lader = self.kern(v).lader.parallel(parallel);
        Ok(Dienste::neu(&self.kern.ordner, &self.plattformen, lader)?)
    }

    pub(crate) fn einstellungen(&self) -> Ergebnis<Einstellungen> {
        Ok(self.einstellungen.laden()?.werte)
    }

    /// Arbeit mit den Profildaten in einem Hintergrundfaden, z. B. `app.lesen(|d| d.profile())`.
    /// Löschen, Reparieren und alles an Ordnern geht über die Funktionen der App, denn nur sie
    /// achten auf laufende Spiele.
    pub async fn lesen<T: Send + 'static>(
        &self,
        arbeit: impl FnOnce(&Daten) -> salami_daten::Ergebnis<T> + Send + 'static,
    ) -> Ergebnis<T> {
        let d = self.daten.clone();
        im_hintergrund(move || Ok(arbeit(&d)?)).await
    }

    /// Das mitgelieferte Salami-Pack, z. B. für die Auswahl seiner Mods
    pub fn pack(&self) -> &Pack {
        &self.pack
    }

    /// Papierkorb für Mods, Pakete und Welten
    pub fn papierkorb(&self) -> PathBuf {
        self.kern.ordner.meta.join("trash")
    }

    /// Vom Launcher geladene und vorhandene Java-Fassungen, höchstens etwa 20 Sekunden lang
    pub async fn java_suchen(&self) -> Vec<salami_core::java::suche::Fund> {
        self.kern.java_suchen().await
    }

    /// Hier liegen Protokolle früherer Läufe, je Lauf ein Ordner.
    pub fn laufordner(&self, lauf: &str) -> Ergebnis<PathBuf> {
        Ok(self.kern.laufordner(lauf)?)
    }

    /// Arbeit mit Konten in einem Hintergrundfaden. Der Abbruch erreicht auch wartende Anfragen.
    pub async fn konto<T: Send + 'static>(
        &self,
        abbruch: &Abbruch,
        arbeit: impl FnOnce(&Kontenverwaltung, &salami_auth::Abbruch) -> salami_auth::Ergebnis<T>
            + Send
            + 'static,
    ) -> Ergebnis<T> {
        let (konten, a) = (self.konten.clone(), salami_auth::Abbruch::neu());
        let innen = a.clone();
        let mut lauf = std::pin::pin!(im_hintergrund(move || Ok(arbeit(&konten, &innen)?)));
        tokio::select! {
            r = &mut lauf => r,
            _ = abbruch.cancelled() => {
                a.abbrechen();
                lauf.await
            }
        }
    }
}

pub(crate) async fn im_hintergrund<T: Send + 'static>(
    arbeit: impl FnOnce() -> Ergebnis<T> + Send + 'static,
) -> Ergebnis<T> {
    let faden = tokio::task::spawn_blocking(arbeit).await;
    faden.map_err(|e| salami_core::Fehler::Start {
        grund: e.to_string().into(),
    })?
}

/// MiB
pub fn arbeitsspeicher() -> u32 {
    let mut s = sysinfo::System::new();
    s.refresh_memory();
    (s.total_memory() >> 20).try_into().unwrap_or(u32::MAX)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Das Programm gibt diese Arbeiten in eigene Tasks. Es reicht, dass es übersetzt.
    #[allow(dead_code)]
    fn laesst_sich_verschieben(app: &App, v: &Vorgang) {
        fn sendbar(_: impl std::future::Future + Send) {}
        let id = Default::default();
        sendbar(app.java_aktualisieren(v));
        sendbar(app.starten(id, Startwunsch::default(), v));
        sendbar(app.aktualisieren(id, None, v));
    }
}
