//! Welten, Serverliste, Serverstatus, Screenshots und Skins.
//!
//! Alles, was nur Dateien anfasst, blockiert kurz (Kopieren und Importieren länger): aus der Oberfläche in einem
//! Hintergrundfaden aufrufen. [`abfrage`] und die Netzaufrufe von [`Skins`] sind asynchron und brauchen Tokio;
//! abgebrochen werden sie, indem man sie fallen lässt.

pub mod abfrage;
mod archiv;
mod bild;
mod datei;
mod fehler;
mod mojang;
pub mod nbt;
pub mod screenshots;
pub mod serverliste;
mod skins;
mod sperre;
pub mod text;
pub mod welten;

pub use fehler::Fehler;
pub use mojang::{Adressen, Aussehen, Cape, Skinquelle};
pub use skins::{Arme, Sammlung, Skin, Skins};

pub type Ergebnis<T> = Result<T, Fehler>;

/// Abbruch und Fortschritt (erledigte und gesamte Bytes) für lange Vorgänge.
#[derive(Clone, Copy)]
pub struct Lauf<'a> {
    pub abbruch: &'a salami_core::Abbruch,
    pub melden: &'a dyn Fn(u64, u64),
}
