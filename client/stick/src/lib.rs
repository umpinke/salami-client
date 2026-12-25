//! Der Launcher auf einem USB-Stick: erkennen, erstellen, aktualisieren.
//!
//! Aufbau auf dem Stick, je System nur das eigene Programm, die Daten gemeinsam:
//! ```text
//! Salami Client/salami-portable.txt   Kennzeichen
//!               SalamiData/           Daten wie sonst auf dem Rechner
//!               Salami Client.exe, beilagen/
//!               Linux/start.sh, …
//!               Salami Client.app
//! ```

mod erstellen;
mod fehler;
mod kopie;
mod laufwerke;
mod ort;
mod programm;
#[cfg(test)]
mod tests;
mod umfang;

pub use erstellen::{erstellen, umfang, Auftrag, Fertig, Quelle, Umfang};
pub use fehler::Fehler;
pub use kopie::{sichern, Stand};
pub use laufwerke::{laufwerke, Laufwerk, Vorhanden};
pub use ort::{wie_vorher, Stick, Umgebung};
pub use programm::Programm;
pub use umfang::Profilumfang;

pub type Ergebnis<T> = Result<T, Fehler>;

pub(crate) fn zeitstempel() -> String {
    chrono::Local::now().format("%Y%m%d-%H%M%S").to_string()
}
