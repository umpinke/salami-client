//! Instanzen aus anderen Launchern übernehmen: Prism, MultiMC, Modrinth-App, CurseForge-App, ATLauncher.
//!
//! Ablauf: [`suchen`] oder [`suchen_in`], dann [`vorschau`], dann [`importieren`]. Das Original wird nur gelesen.
//! Java-Pfad, Java-Argumente und Befehle der Instanz liest dieses Paket gar nicht erst.
//! Außer [`importieren`] blockieren alle Aufrufe; aus der Oberfläche in einem Hintergrundfaden aufrufen.

mod atlauncher;
mod curseforge;
mod fehler;
mod herkunft;
mod lesen;
mod modrinth;
mod prism;
mod suche;
mod uebernahme;
mod umfang;
mod vorschau;

pub use fehler::Fehler;
pub use suche::{suchen, suchen_in};
pub use uebernahme::{importieren, Auswahl, Fortschritt, Import, Melder, Schritt};
pub use umfang::{Ausgelassen, Bereich, Grund};
pub use vorschau::{vorschau, Groesse, Vorschau, Warnung};

use salami_daten::modell::{Lader, Speicher};
use serde::Serialize;
use std::path::PathBuf;

pub type Ergebnis<T> = Result<T, Fehler>;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Launcher {
    Prism,
    MultiMc,
    Modrinth,
    CurseForge,
    AtLauncher,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Laderangabe {
    /// Ohne Version nennt die Instanz keine brauchbare; dann gilt die empfohlene.
    Bekannt {
        lader: Lader,
        version: Option<String>,
    },
    /// Der Spieler muss einen Lader wählen, siehe [`Auswahl::lader`].
    Unbekannt { name: String },
}

/// Gefundene Instanz. Vorschau und Import arbeiten mit genau diesen Angaben.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Instanz {
    pub launcher: Launcher,
    pub name: String,
    pub ordner: PathBuf,
    /// Hier liegen Welten, Mods und `options.txt`.
    pub spielordner: PathBuf,
    /// Fehlt, wenn die Angaben dazu fehlen oder unlesbar sind; siehe [`Auswahl::minecraft`].
    pub minecraft: Option<String>,
    pub lader: Laderangabe,
    /// Eigener Arbeitsspeicher der Instanz, schon auf brauchbare Grenzen gebracht.
    pub speicher: Option<Speicher>,
    /// Die Beschreibungsdatei war nicht lesbar.
    pub kaputt: bool,
    /// Zusätze, die der Salami-Launcher nicht nachbauen kann, z. B. LiteLoader oder veränderte Spieldateien.
    pub besonderheiten: Vec<String>,
}
