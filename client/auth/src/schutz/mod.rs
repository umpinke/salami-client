//! Verschlüsselung der Kontodatei. Welche Art gilt, steht in der Hülle selbst.

mod aes;
#[cfg(windows)]
pub(crate) mod dpapi;
mod passwort;
#[cfg(any(target_os = "linux", target_os = "macos"))]
mod schluesselbund;
mod system;

pub use passwort::Passwortschutz;
pub(crate) use passwort::{
    ableiten, oeffnen_mit_schluessel, ohne_art_verschliessen, ART as PASSWORT, RUNDEN, RUNDEN_MAX,
};
pub use system::{Schluesselspeicher, SpeicherFehler, Systemschutz};

use crate::fehler::Ergebnis;
use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

/// Verschlüsselter Inhalt. Binärfelder sind Base64.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Huelle {
    pub art: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub runden: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub salz: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub nonce: Option<String>,
    pub daten: String,
}

/// Schnittstelle zum Ver- und Entschlüsseln der Kontodatei.
///
/// `KontodateiKaputt` heißt: endgültig unlesbar, die Datei wird beiseitegelegt. Alle anderen Fehler
/// lassen sie unangetastet.
pub trait Schutz: Send + Sync {
    fn verschliessen(&self, klartext: &[u8]) -> Ergebnis<Huelle>;
    fn oeffnen(&self, huelle: &Huelle) -> Ergebnis<Zeroizing<Vec<u8>>>;
}

/// Konten und die Sitzungen der Salami-Dienste teilen sich einen Schutz.
impl Schutz for std::sync::Arc<dyn Schutz> {
    fn verschliessen(&self, klartext: &[u8]) -> Ergebnis<Huelle> {
        self.as_ref().verschliessen(klartext)
    }

    fn oeffnen(&self, huelle: &Huelle) -> Ergebnis<Zeroizing<Vec<u8>>> {
        self.as_ref().oeffnen(huelle)
    }
}
