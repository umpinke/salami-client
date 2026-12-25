//! Was aus der Aufnahme herauskommt: fertig kodierte Bilder und Töne mit Zeiten auf einer gemeinsamen Uhr.

use std::sync::Arc;

/// Mikrosekunden auf der Uhr der Aufnahme. Ihr Nullpunkt ist beliebig, Bild und Ton haben denselben.
pub type Zeit = i64;

pub const SEKUNDE: Zeit = 1_000_000;

/// H.264
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Bildformat {
    pub breite: u32,
    pub hoehe: u32,
    /// Ohne Startcode und Länge
    pub sps: Vec<u8>,
    pub pps: Vec<u8>,
}

/// AAC-LC
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Tonformat {
    pub rate: u32,
    pub kanaele: u16,
    /// `AudioSpecificConfig`
    pub asc: Vec<u8>,
}

/// Die Mischung steht in der Datei zuerst, denn die meisten Programme spielen nur die erste Tonspur. Die zweite gibt
/// es nur mit Mikrofon: Damit lässt es sich beim Schneiden wieder weglassen.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Tonspur {
    Mischung = 0,
    NurSpiel = 1,
}

pub const TONSPUREN: [Tonspur; 2] = [Tonspur::Mischung, Tonspur::NurSpiel];

/// Ein kodiertes Bild (mit Längen vor den Einheiten) oder ein AAC-Block. Bilder kommen in Anzeigereihenfolge.
#[derive(Clone, Debug, PartialEq)]
pub struct Paket {
    pub zeit: Zeit,
    /// Hier darf die Wiedergabe beginnen; bei Ton immer.
    pub schluessel: bool,
    /// Lautester Ton im Block, 0 bis 255; bei Bildern 0
    pub pegel: u8,
    pub daten: Arc<[u8]>,
}

/// Kleines Bild für Vorschau und Filmstreifen, schon als JPEG
#[derive(Clone, Debug, PartialEq)]
pub struct Kleinbild {
    pub zeit: Zeit,
    pub jpeg: Arc<[u8]>,
}
