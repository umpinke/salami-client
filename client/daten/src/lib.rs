//! Profile, Einstellungen und geteilte Ordner des Launchers.
//!
//! Einstieg ist [`Daten`]. Der alte Bestand wird mit [`Daten::uebernehmen`] einmalig gelesen und nie verändert.
//! Alle Aufrufe blockieren kurz; aus der Oberfläche in einem Hintergrundfaden aufrufen.

pub mod datenbank;
pub mod einstellungen;
pub mod fehler;
pub mod gemeinsam;
pub mod modell;
pub mod ordner;
pub mod papierkorb;
pub mod profile;
pub mod sicherheit;
pub mod sicherung;
pub mod uebernahme;

pub use datenbank::Daten;
pub use fehler::{Fehler, Text};
pub use ordner::{Datenordner, Kopierstand};
pub use sicherheit::{Bestaetigung, Risiko, RisikoArt};

pub type Ergebnis<T> = Result<T, Fehler>;

/// Für Dateinamen, sortierbar, UTC.
pub(crate) const ZEITFORM: &str = "%Y%m%d-%H%M%S-%3f";

pub(crate) fn zeitstempel() -> String {
    chrono::Utc::now().format(ZEITFORM).to_string()
}

pub(crate) fn jetzt() -> i64 {
    chrono::Utc::now().timestamp_millis()
}
