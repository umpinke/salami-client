//! MP4 lesen und schreiben, soweit Clips es brauchen. Kodiert wird hier nichts, Bild und Ton gehen unverändert durch.

mod lesen;
mod schreiben;

pub use lesen::lesen;
pub use schreiben::schreiben;

use std::sync::Arc;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Art {
    Bild { breite: u32, hoehe: u32 },
    Ton,
}

/// Wo die Bytes einer Probe liegen
#[derive(Clone, Debug, PartialEq)]
pub enum Ort {
    Speicher(Arc<[u8]>),
    /// Ab hier in der Quelldatei
    Datei(u64),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Probe {
    pub ort: Ort,
    pub groesse: u32,
    /// In Schritten von `Spur::zeitmass`
    pub dauer: u32,
    /// Anzeigezeit minus Dekodierzeit
    pub versatz: i32,
    pub schluessel: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Spur {
    pub art: Art,
    pub zeitmass: u32,
    /// Beschreibung des Formats (`stsd`) samt Kopf; geht beim Schneiden unverändert mit.
    pub stsd: Vec<u8>,
    pub name: String,
    /// Andere Programme spielen nur eingeschaltete Spuren von selbst.
    pub an: bool,
    /// So viel vom Anfang wird übersprungen.
    pub beginn: u64,
    pub proben: Vec<Probe>,
}

impl Spur {
    /// In Sekunden, ohne den übersprungenen Anfang
    pub fn dauer(&self) -> f64 {
        let alles: u64 = self.proben.iter().map(|p| u64::from(p.dauer)).sum();
        alles.saturating_sub(self.beginn) as f64 / f64::from(self.zeitmass.max(1))
    }

    /// Anzeigezeiten in Sekunden, vom sichtbaren Anfang an
    pub fn zeiten(&self) -> impl Iterator<Item = (f64, &Probe)> {
        let mass = f64::from(self.zeitmass.max(1));
        let mut t = 0i64;
        self.proben.iter().map(move |p| {
            let zeit = t + i64::from(p.versatz) - self.beginn as i64;
            t += i64::from(p.dauer);
            (zeit as f64 / mass, p)
        })
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Film {
    pub spuren: Vec<Spur>,
}

impl Film {
    pub fn bild(&self) -> Option<&Spur> {
        self.spuren
            .iter()
            .find(|s| matches!(s.art, Art::Bild { .. }))
    }

    pub fn dauer(&self) -> f64 {
        self.spuren.iter().map(Spur::dauer).fold(0.0, f64::max)
    }
}
