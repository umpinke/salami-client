//! Die letzten Sekunden im Arbeitsspeicher. Auf der Platte liegt nichts, bis der Spieler speichert.

use crate::strom::{Bildformat, Kleinbild, Paket, Tonformat, Tonspur, Zeit, SEKUNDE, TONSPUREN};
use std::collections::VecDeque;

/// Liegt das letzte Schlüsselbild höchstens so weit vor dem Wunsch, beginnt der Clip einfach dort.
const FRUEHER: Zeit = SEKUNDE * 5 / 2;

pub struct Ring {
    laenge: Zeit,
    hoechstens: usize,
    bytes: usize,
    bildformat: Option<Bildformat>,
    bilder: VecDeque<Paket>,
    ton: [Tonring; 2],
    kleine: VecDeque<Kleinbild>,
}

#[derive(Default)]
struct Tonring {
    format: Option<Tonformat>,
    pakete: VecDeque<Paket>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Ton {
    pub spur: Tonspur,
    pub format: Tonformat,
    pub pakete: Vec<Paket>,
}

/// Alles für einen Clip. Billig, denn die Pakete werden geteilt.
#[derive(Clone, Debug, PartialEq)]
pub struct Ausschnitt {
    pub bildformat: Bildformat,
    /// Beginnt mit einem Schlüsselbild, das auch vor `ab` liegen kann.
    pub bilder: Vec<Paket>,
    pub ton: Vec<Ton>,
    pub kleine: Vec<Kleinbild>,
    pub ab: Zeit,
    pub bis: Zeit,
}

impl Ausschnitt {
    pub fn bytes(&self) -> u64 {
        let ton = self.ton.iter().flat_map(|t| &t.pakete);
        let summe: usize = self.bilder.iter().chain(ton).map(|p| p.daten.len()).sum();
        summe as u64
    }
}

impl Ring {
    /// `hoechstens`: Bytes für Bild und Ton; lieber wird der Clip kürzer, als dass dem Spiel der Speicher fehlt.
    pub fn neu(laenge: Zeit, hoechstens: usize) -> Self {
        Self {
            laenge,
            hoechstens,
            bytes: 0,
            bildformat: None,
            bilder: VecDeque::new(),
            ton: Default::default(),
            kleine: VecDeque::new(),
        }
    }

    /// In einer Datei kann nur ein Format stehen: Mit einem neuen beginnt der Ring von vorn.
    pub fn bildformat(&mut self, f: Bildformat) {
        if self.bildformat.as_ref() != Some(&f) {
            self.leeren();
            self.bildformat = Some(f);
        }
    }

    pub fn tonformat(&mut self, spur: Tonspur, f: Tonformat) {
        let t = &mut self.ton[spur as usize];
        if t.format.as_ref() != Some(&f) {
            self.bytes -= summe(&t.pakete);
            t.pakete.clear();
            t.format = Some(f);
        }
    }

    pub fn leeren(&mut self) {
        self.bilder.clear();
        self.ton.iter_mut().for_each(|t| t.pakete.clear());
        self.kleine.clear();
        self.bytes = 0;
    }

    pub fn bild(&mut self, p: Paket) {
        // Ohne Schlüsselbild davor wäre es nicht zu lesen.
        if self.bildformat.is_none() || (self.bilder.is_empty() && !p.schluessel) {
            return;
        }
        dazu(&mut self.bilder, &mut self.bytes, p);
        self.kuerzen();
    }

    pub fn ton(&mut self, spur: Tonspur, p: Paket) {
        let t = &mut self.ton[spur as usize];
        if t.format.is_none() {
            return;
        }
        dazu(&mut t.pakete, &mut self.bytes, p);
        self.kuerzen();
    }

    pub fn kleinbild(&mut self, k: Kleinbild) {
        self.kleine.push_back(k);
        while self.kleine.len() > 1 && self.kleine[1].zeit < self.neueste() - self.laenge {
            self.kleine.pop_front();
        }
    }

    /// Zeit des Neuesten; 0, solange nichts da ist.
    pub fn neueste(&self) -> Zeit {
        let enden = self.ton.iter().map(|t| t.pakete.back());
        let alle = enden.chain([self.bilder.back()]).flatten();
        alle.map(|p| p.zeit).max().unwrap_or(0)
    }

    /// Zeit des neuesten Bildes
    pub fn neuestes_bild(&self) -> Option<Zeit> {
        self.bilder.back().map(|p| p.zeit)
    }

    /// Wie viel gerade zu speichern wäre
    pub fn dauer(&self) -> Zeit {
        let Some(erstes) = self.bilder.front().map(|p| p.zeit) else {
            return 0;
        };
        (self.neueste() - erstes).clamp(0, self.laenge)
    }

    #[cfg(test)]
    pub fn bytes(&self) -> usize {
        self.bytes
    }

    fn kuerzen(&mut self) {
        let ab = self.neueste() - self.laenge;
        while let Some(zweites) = self.zweiter_schluessel() {
            if self.bilder[zweites].zeit > ab && self.bytes <= self.hoechstens {
                break;
            }
            for p in self.bilder.drain(..zweites) {
                self.bytes -= p.daten.len();
            }
        }
        // Der Kodierer liefert keine Schlüsselbilder mehr: von vorn, statt immer weiter zu wachsen.
        if self.bytes > self.hoechstens {
            self.leeren();
        }
        // So weit kann der Clip vor dem Wunsch beginnen.
        let ab = self.bilder.front().map_or(ab, |p| p.zeit.max(ab - FRUEHER));
        for t in &mut self.ton {
            while t.pakete.get(1).is_some_and(|p| p.zeit <= ab) {
                self.bytes -= t.pakete.pop_front().map_or(0, |p| p.daten.len());
            }
        }
    }

    fn zweiter_schluessel(&self) -> Option<usize> {
        let nach_dem_ersten = self.bilder.iter().enumerate().skip(1);
        nach_dem_ersten
            .into_iter()
            .find(|(_, p)| p.schluessel)
            .map(|(i, _)| i)
    }

    /// `None`, wenn aus dieser Zeit kein Bild da ist
    pub fn ausschnitt(&self, ab: Zeit, bis: Zeit) -> Option<Ausschnitt> {
        let bildformat = self.bildformat.clone()?;
        let ende = self.bilder.partition_point(|p| p.zeit < bis);
        let vorher = self.bilder.partition_point(|p| p.zeit <= ab).min(ende);
        let start = (0..vorher).rev().find(|i| self.bilder[*i].schluessel);
        let start = start.or_else(|| (0..ende).find(|i| self.bilder[*i].schluessel))?;
        let bilder: Vec<_> = self.bilder.range(start..ende).cloned().collect();
        let erstes = bilder.first()?.zeit;
        // Meist beginnt der Clip am Schlüsselbild: Das kann jedes Programm genau abspielen. Nur nach langem
        // Stillstand (Fenster war minimiert) wird innerhalb der Gruppe begonnen.
        let ab = match ab - erstes {
            d if d > FRUEHER => ab,
            _ => erstes,
        };
        let ton = TONSPUREN.iter().filter_map(|&spur| {
            let t = &self.ton[spur as usize];
            let von = t.pakete.partition_point(|p| p.zeit <= ab).max(1) - 1;
            let nach = t.pakete.partition_point(|p| p.zeit < bis).max(von);
            let pakete: Vec<_> = t.pakete.range(von..nach).cloned().collect();
            (!pakete.is_empty()).then_some(())?;
            Some(Ton {
                spur,
                format: t.format.clone()?,
                pakete,
            })
        });
        let kleine = self.kleine.iter().filter(|k| k.zeit >= ab && k.zeit < bis);
        Some(Ausschnitt {
            ton: ton.collect(),
            kleine: kleine.cloned().collect(),
            bildformat,
            bilder,
            ab,
            bis,
        })
    }
}

fn summe(l: &VecDeque<Paket>) -> usize {
    l.iter().map(|p| p.daten.len()).sum()
}

fn dazu(l: &mut VecDeque<Paket>, bytes: &mut usize, mut p: Paket) {
    // Ein Kodierer, der zweimal dieselbe Zeit nennt, soll die Datei nicht kaputt machen.
    if let Some(letztes) = l.back() {
        p.zeit = p.zeit.max(letztes.zeit + 1);
    }
    *bytes += p.daten.len();
    l.push_back(p);
}

#[cfg(test)]
mod tests {
    use super::*;

    const BILD: Zeit = SEKUNDE / 50;

    fn format() -> Bildformat {
        Bildformat {
            breite: 64,
            hoehe: 64,
            sps: vec![0x67, 1, 2, 3],
            pps: vec![0x68],
        }
    }

    fn p(zeit: Zeit, schluessel: bool, bytes: usize) -> Paket {
        Paket {
            zeit,
            schluessel,
            pegel: 0,
            daten: vec![0; bytes].into(),
        }
    }

    fn ring(sekunden: i64, hoechstens: usize) -> Ring {
        let mut r = Ring::neu(sekunden * SEKUNDE, hoechstens);
        r.bildformat(format());
        let ton = Tonformat {
            rate: 48000,
            kanaele: 2,
            asc: vec![0x11, 0x90],
        };
        r.tonformat(Tonspur::Mischung, ton);
        r
    }

    /// 50 Bilder je Sekunde, jede Sekunde ein Schlüsselbild
    fn fuellen(r: &mut Ring, ab: Zeit, bilder: i64) {
        for i in 0..bilder {
            r.bild(p(ab + i * BILD, i % 50 == 0, 100));
            r.ton(Tonspur::Mischung, p(ab + i * BILD, true, 10));
        }
    }

    #[test]
    fn haelt_genug_und_nicht_mehr() {
        let mut r = ring(3, 1 << 30);
        r.bild(p(0, false, 100));
        r.ton(Tonspur::Mischung, p(9 * SEKUNDE, true, 0));
        assert_eq!((r.bytes(), r.dauer()), (0, 0), "ohne Schlüsselbild nichts");
        r.leeren();
        fuellen(&mut r, 7 * SEKUNDE, 50 * 20);
        let erstes = r.bilder.front().unwrap();
        assert!(erstes.schluessel);
        let alter = r.neueste() - erstes.zeit;
        assert!((3 * SEKUNDE..=4 * SEKUNDE).contains(&alter), "{alter}");
        assert_eq!(r.dauer(), 3 * SEKUNDE);
        let da: usize = r.bilder.iter().map(|p| p.daten.len()).sum();
        assert_eq!(r.bytes(), da + summe(&r.ton[0].pakete));
        assert!(r.ton[0].pakete.len() <= r.bilder.len());
    }

    #[test]
    fn ausschnitt_beginnt_am_schluesselbild() {
        let mut r = ring(5, 1 << 30);
        fuellen(&mut r, 0, 50 * 10);
        let bis = r.neueste() + 1;
        let a = r.ausschnitt(bis - 5 * SEKUNDE, bis).unwrap();
        assert!(a.bilder[0].schluessel);
        assert_eq!(a.ab, a.bilder[0].zeit);
        assert!(a.ab <= bis - 5 * SEKUNDE && a.ab > bis - 6 * SEKUNDE);
        assert!(a.ton[0].pakete[0].zeit <= a.ab);
        assert_eq!(a.ton.len(), 1, "Spur ohne Format fehlt");
        // Mehr gewünscht als da: ab dem ersten
        let a = r.ausschnitt(bis - 500 * SEKUNDE, bis).unwrap();
        assert_eq!(a.ab, r.bilder[0].zeit);
        assert!(r.ausschnitt(bis - SEKUNDE, r.bilder[0].zeit).is_none());
        // Das Kürzen ändert schon Entnommenes nicht.
        let vorher = a.clone();
        fuellen(&mut r, 100 * SEKUNDE, 500);
        assert_eq!(a, vorher);
    }

    #[test]
    fn nach_langem_stillstand_wird_genau_geschnitten() {
        let mut r = ring(5, 1 << 30);
        r.bild(p(0, true, 100));
        r.bild(p(BILD, false, 100));
        for i in 0..100 * 50 {
            r.ton(Tonspur::Mischung, p(i * BILD, true, 10));
        }
        let bis = r.neueste() + 1;
        let a = r.ausschnitt(bis - 5 * SEKUNDE, bis).unwrap();
        assert_eq!((a.bilder.len(), a.ab), (2, bis - 5 * SEKUNDE));
        assert!(a.ton[0].pakete[0].zeit <= a.ab);
        assert!(a.ton[0].pakete.len() <= 252);
        assert!(r.ton[0].pakete.len() < 8 * 50, "Ton wächst nicht ohne Bild");
    }

    #[test]
    fn speicher_bleibt_begrenzt() {
        let mut r = ring(60, 60_000);
        fuellen(&mut r, 0, 50 * 60);
        assert!(r.bytes() <= 60_000);
        assert!(r.dauer() >= 8 * SEKUNDE);
        // Nie wieder ein Schlüsselbild
        let mut r = ring(60, 60_000);
        for i in 0..5000 {
            r.bild(p(i * BILD, i == 0, 100));
            assert!(r.bytes() <= 60_000);
        }
    }

    #[test]
    fn neues_format_und_wirre_zeiten() {
        let mut r = ring(5, 1 << 30);
        r.bild(p(1000, true, 1));
        r.bild(p(1000, false, 1));
        r.bild(p(10, false, 1));
        let zeiten: Vec<_> = r.bilder.iter().map(|p| p.zeit).collect();
        assert_eq!(zeiten, [1000, 1001, 1002]);
        r.bildformat(format());
        assert_eq!(r.bilder.len(), 3, "dasselbe Format ändert nichts");
        r.bildformat(Bildformat {
            breite: 128,
            ..format()
        });
        assert_eq!((r.bilder.len(), r.bytes()), (0, 0));
        assert!(r.ausschnitt(0, 9999).is_none());
    }
}
