use super::aes::{self, Schluessel};
use super::{Huelle, Schutz};
use crate::ablage;
use crate::fehler::{Ergebnis, Fehler};
use crate::geheim::zufall;
use std::path::PathBuf;
use std::sync::Mutex;
use zeroize::Zeroizing;

const BUND: &str = "schluesselbund";
const DATEI: &str = "schluesseldatei";
#[cfg(windows)]
const DPAPI: &str = "dpapi";
#[cfg(windows)]
const DPAPI_ZUSATZ: &[u8] = b"dev.salamiclient.launcher/konten-v2";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SpeicherFehler {
    /// Gesperrt, Nachfrage abgelehnt oder kein Schlüsselbund-Dienst vorhanden.
    NichtErreichbar,
}

/// Ein Platz für genau einen Schlüssel im Schlüsselbund des Systems.
pub trait Schluesselspeicher: Send + Sync {
    /// `Ok(None)` nur, wenn sicher kein Eintrag da ist.
    fn lesen(&self) -> Result<Option<Vec<u8>>, SpeicherFehler>;
    fn schreiben(&self, schluessel: &[u8]) -> Result<(), SpeicherFehler>;
}

/// Schutz mit Mitteln des Systems.
///
/// Windows: DPAPI. macOS und Linux: Ein zufälliger Schlüssel liegt im Schlüsselbund, die Datei ist damit
/// per AES-256-GCM verschlüsselt. Ohne Schlüsselbund (manche Linux-Systeme) liegt der Schlüssel in einer
/// eigenen Datei, die nur der Benutzer lesen darf; beim nächsten Speichern mit Schlüsselbund zieht er um.
pub struct Systemschutz {
    speicher: Option<Box<dyn Schluesselspeicher>>,
    schluesseldatei: PathBuf,
    gemerkt: Mutex<Option<Schluessel>>,
}

impl Systemschutz {
    /// `ordner` ist der Datenordner des Launchers.
    pub fn neu(ordner: impl Into<PathBuf>) -> Self {
        #[cfg(any(target_os = "linux", target_os = "macos"))]
        let speicher: Option<Box<dyn Schluesselspeicher>> =
            Some(Box::new(super::schluesselbund::Systembund));
        #[cfg(not(any(target_os = "linux", target_os = "macos")))]
        let speicher = None;
        Self::mit_speicher(ordner, speicher)
    }

    /// Mit eigenem Schlüsselspeicher; `None` nimmt gleich die Schlüsseldatei.
    pub fn mit_speicher(
        ordner: impl Into<PathBuf>,
        speicher: Option<Box<dyn Schluesselspeicher>>,
    ) -> Self {
        Self {
            speicher,
            schluesseldatei: ordner.into().join("konten.schluessel"),
            gemerkt: Mutex::new(None),
        }
    }

    fn aus_bund(&self, anlegen: bool) -> Ergebnis<Schluessel> {
        let mut gemerkt = crate::sperren(&self.gemerkt);
        if let Some(s) = &*gemerkt {
            return Ok(s.clone());
        }
        let speicher = self
            .speicher
            .as_ref()
            .ok_or(Fehler::SchluesselbundGesperrt)?;
        let lesen = || {
            speicher
                .lesen()
                .map(|s| s.map(Zeroizing::new))
                .map_err(|_| Fehler::SchluesselbundGesperrt)
        };
        let mut wert = lesen()?;
        if wert.is_none() && anlegen {
            speicher
                .schreiben(&Zeroizing::new(zufall::<32>())[..])
                .map_err(|_| Fehler::SchluesselbundGesperrt)?;
            // Zurücklesen: Nur ein wirklich gespeicherter Schlüssel darf benutzt werden.
            wert = lesen()?;
        }
        let schluessel = als_schluessel(&wert.ok_or(Fehler::KontodateiKaputt)?)?;
        *gemerkt = Some(schluessel.clone());
        Ok(schluessel)
    }

    fn aus_datei(&self, anlegen: bool) -> Ergebnis<Schluessel> {
        match ablage::lesen(&self.schluesseldatei)? {
            Some(bytes) => match als_schluessel(&bytes) {
                Err(_) if anlegen => {}
                ergebnis => return ergebnis,
            },
            None if !anlegen => return Err(Fehler::KontodateiKaputt),
            None => {}
        }
        let neu = Zeroizing::new(zufall::<32>());
        ablage::schreiben(&self.schluesseldatei, &neu[..])?;
        Ok(neu)
    }
}

fn als_schluessel(bytes: &[u8]) -> Ergebnis<Schluessel> {
    bytes
        .try_into()
        .map(Zeroizing::new)
        .map_err(|_| Fehler::KontodateiKaputt)
}

impl Schutz for Systemschutz {
    fn verschliessen(&self, klartext: &[u8]) -> Ergebnis<Huelle> {
        #[cfg(windows)]
        if self.speicher.is_none() {
            use base64::{engine::general_purpose::STANDARD, Engine};
            return Ok(Huelle {
                art: DPAPI.into(),
                daten: STANDARD.encode(super::dpapi::verschliessen(klartext, DPAPI_ZUSATZ)?),
                ..Default::default()
            });
        }
        // Ist die vorhandene Datei per Schlüsselbund geschützt, wurde sie vorher gelesen und der
        // Schlüssel ist gemerkt. Der Ausweichweg greift also nur, wenn es nie einen Schlüsselbund gab.
        match self.aus_bund(true) {
            Ok(s) => Ok(aes::verschliessen(&s, BUND, klartext)),
            Err(_) => Ok(aes::verschliessen(&self.aus_datei(true)?, DATEI, klartext)),
        }
    }

    fn oeffnen(&self, huelle: &Huelle) -> Ergebnis<Zeroizing<Vec<u8>>> {
        match huelle.art.as_str() {
            BUND => aes::oeffnen(&self.aus_bund(false)?, huelle),
            DATEI => aes::oeffnen(&self.aus_datei(false)?, huelle),
            "passwort" => Err(Fehler::PasswortNoetig),
            #[cfg(windows)]
            DPAPI => {
                use base64::{engine::general_purpose::STANDARD, Engine};
                let daten = STANDARD
                    .decode(&huelle.daten)
                    .map_err(|_| Fehler::KontodateiKaputt)?;
                super::dpapi::oeffnen(&daten, DPAPI_ZUSATZ)
            }
            _ => Err(Fehler::KontodateiKaputt),
        }
    }
}
