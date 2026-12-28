//! Mods, Pakete und Modpacks: suchen, installieren, aktuell halten, lesen und schreiben.
//!
//! Einstieg ist [`Dienste`]. Speichern ist Sache des Aufrufers: Alle Funktionen ändern nur Dateien und
//! die übergebenen Einträge.

mod archiv;
pub mod beschaffen;
pub mod bestand;
mod curseforge;
pub mod einbau;
mod fehler;
pub mod fingerabdruck;
pub mod metadaten;
pub mod modpack;
mod modrinth;
mod netz;
pub mod plan;
pub mod plattform;
pub mod schreiben;
mod skripte;

pub use beschaffen::Handladung;
pub use fehler::Fehler;
pub use plan::{Plan, Umgebung, Wunsch};
pub use plattform::{Adressen, Bereich, Dienste, Plattform, Suche};

pub type Ergebnis<T> = Result<T, Fehler>;
