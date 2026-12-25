//! Bringt Spielton und Mikrofon auf eine Zeitachse. Beide liefern in unregelmäßigen Stücken und bei Stille oft gar
//! nichts; der AAC-Kodierer braucht aber lückenlose Blöcke.

use crate::strom::{Zeit, SEKUNDE};
use std::collections::VecDeque;

pub const RATE: u32 = 48_000;
/// Bilder je AAC-Block; „Bild“ heißt hier ein Wert je Kanal.
pub const BLOCK: usize = 1024;
/// So lange darf ein Stück auf sich warten lassen.
const NACHLAUF: Zeit = SEKUNDE / 5;
/// Kleine Abweichungen der Uhren: aneinanderhängen statt knacken.
const TOLERANZ: i64 = RATE as i64 / 50;
/// Mehr hebt niemand auf; danach stimmt etwas mit den Zeiten nicht.
const VORRAT: usize = RATE as usize * 10;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Tonquelle {
    Spiel = 0,
    Mikrofon = 1,
}

/// Stereo, abwechselnd links und rechts
#[derive(Clone, Debug, PartialEq)]
pub struct Tonblock {
    pub zeit: Zeit,
    pub mischung: Vec<i16>,
    pub nur_spiel: Vec<i16>,
}

struct Eingang {
    /// Nummer des ersten Bildes in `werte`
    ab: i64,
    werte: VecDeque<[f32; 2]>,
    laut: f32,
}

pub struct Mischer {
    beginn: Option<Zeit>,
    fertig: i64,
    quellen: [Eingang; 2],
}

impl Mischer {
    /// Lautstärken: 1 lässt alles, wie es ist.
    pub fn neu(spiel: f32, mikrofon: f32) -> Self {
        let e = |laut: f32| Eingang {
            ab: 0,
            werte: VecDeque::new(),
            laut: if laut.is_finite() {
                laut.clamp(0.0, 4.0)
            } else {
                1.0
            },
        };
        Self {
            beginn: None,
            fertig: 0,
            quellen: [e(spiel), e(mikrofon)],
        }
    }

    /// Legt den Anfang fest. Vorher wird nichts angenommen, danach gibt es lückenlos Blöcke.
    pub fn beginnen(&mut self, zeit: Zeit) {
        self.beginn.get_or_insert(zeit);
    }

    /// `werte`: Stereo mit 48 kHz, −1 bis 1. `zeit` gilt für den ersten Wert.
    pub fn dazu(&mut self, quelle: Tonquelle, zeit: Zeit, werte: &[f32]) {
        let Some(beginn) = self.beginn else { return };
        let fertig = self.fertig;
        let q = &mut self.quellen[quelle as usize];
        let soll = nummer(zeit - beginn);
        let ende = q.ab + q.werte.len() as i64;
        if q.werte.is_empty() {
            // Direkt im Anschluss an schon Ausgegebenes gilt dieselbe Nachsicht.
            q.ab = if (soll - ende).abs() <= TOLERANZ {
                ende
            } else {
                soll
            };
            q.ab = q.ab.max(fertig);
        } else if (soll - ende).abs() > TOLERANZ {
            while q.ab + (q.werte.len() as i64) < soll && q.werte.len() < VORRAT {
                q.werte.push_back([0.0; 2]);
            }
        }
        let ende = q.ab + q.werte.len() as i64;
        // Was schon Vergangenes doppelt erzählt, fällt weg.
        let doppelt = match ende - soll {
            d if d > TOLERANZ => d as usize,
            _ => 0,
        };
        for w in werte.as_chunks::<2>().0.iter().skip(doppelt) {
            if q.werte.len() >= VORRAT {
                break;
            }
            q.werte.push_back(*w);
        }
    }

    /// Alle Blöcke, zu denen nichts mehr kommt. `jetzt` ist die Uhr der Aufnahme.
    pub fn bloecke(&mut self, jetzt: Zeit) -> Vec<Tonblock> {
        self.bis(jetzt - NACHLAUF)
    }

    #[cfg(test)]
    /// Am Ende, ohne noch auf etwas zu warten
    pub fn rest(&mut self, jetzt: Zeit) -> Vec<Tonblock> {
        self.bis(jetzt)
    }

    fn bis(&mut self, bis: Zeit) -> Vec<Tonblock> {
        let Some(beginn) = self.beginn else {
            return vec![];
        };
        let ende = nummer(bis - beginn);
        let mut raus = vec![];
        // Der Rechner hat geschlafen: Die Lücke hört niemand, also überspringen statt sie mit Stille zu füllen.
        let luecke = ende - self.fertig - VORRAT as i64;
        if luecke > 0 {
            self.fertig += luecke / BLOCK as i64 * BLOCK as i64;
        }
        while self.fertig + BLOCK as i64 <= ende {
            let [spiel, mikrofon] = &mut self.quellen;
            let (mut mischung, mut nur_spiel) = (vec![], vec![]);
            for n in self.fertig..self.fertig + BLOCK as i64 {
                let (s, m) = (spiel.nehmen(n), mikrofon.nehmen(n));
                for k in 0..2 {
                    nur_spiel.push(ganz(s[k]));
                    mischung.push(ganz(s[k] + m[k]));
                }
            }
            raus.push(Tonblock {
                zeit: beginn + self.fertig * SEKUNDE / i64::from(RATE),
                mischung,
                nur_spiel,
            });
            self.fertig += BLOCK as i64;
        }
        raus
    }
}

impl Eingang {
    fn nehmen(&mut self, n: i64) -> [f32; 2] {
        while self.ab < n && self.werte.pop_front().is_some() {
            self.ab += 1;
        }
        if self.ab != n {
            return [0.0; 2];
        }
        match self.werte.pop_front() {
            Some(w) => {
                self.ab += 1;
                w.map(|x| x * self.laut)
            }
            None => [0.0; 2],
        }
    }
}

/// Bringt Ton mit beliebig vielen Kanälen und beliebiger Rate auf Stereo mit 48 kHz.
#[cfg(any(test, target_os = "macos"))]
pub fn angleichen(werte: &[f32], kanaele: usize, rate: u32) -> Vec<f32> {
    if kanaele == 0 || rate == 0 {
        return vec![];
    }
    let bilder: Vec<[f32; 2]> = werte
        .chunks_exact(kanaele)
        .map(|b| [b[0], b[usize::from(kanaele > 1)]])
        .collect();
    let Some(letztes) = bilder.last().copied() else {
        return vec![];
    };
    let anzahl = bilder.len() as u64 * u64::from(RATE) / u64::from(rate);
    let schritt = f64::from(rate) / f64::from(RATE);
    let wert = |i: u64| {
        let ort = i as f64 * schritt;
        let (n, rest) = (ort as usize, ort.fract() as f32);
        let a = bilder.get(n).copied().unwrap_or(letztes);
        let b = bilder.get(n + 1).copied().unwrap_or(letztes);
        [0, 1].map(|k| a[k] + (b[k] - a[k]) * rest)
    };
    (0..anzahl).flat_map(wert).collect()
}

fn nummer(z: Zeit) -> i64 {
    (z * i64::from(RATE) + SEKUNDE / 2).div_euclid(SEKUNDE)
}

/// Lautes wird ab 0,8 sanft gestaucht, statt hart abgeschnitten zu werden.
fn ganz(x: f32) -> i16 {
    const KNIE: f32 = 0.8;
    let x = if x.is_finite() { x } else { 0.0 };
    let b = x.abs();
    let b = match b > KNIE {
        true => KNIE + (1.0 - KNIE) * ((b - KNIE) / (1.0 - KNIE)).tanh(),
        false => b,
    };
    (b.copysign(x) * 32767.0) as i16
}

/// Lautester Wert, 0 bis 255
pub fn pegel(werte: &[i16]) -> u8 {
    let hoch = werte.iter().map(|w| w.unsigned_abs()).max().unwrap_or(0);
    (hoch / 128).min(255) as u8
}

#[cfg(test)]
mod tests {
    use super::*;

    fn stueck(wert: f32, bilder: usize) -> Vec<f32> {
        vec![wert; bilder * 2]
    }

    fn links(b: &[Tonblock]) -> Vec<i16> {
        b.iter()
            .flat_map(|b| b.mischung.iter().step_by(2).copied())
            .collect()
    }

    const MS: Zeit = 1000;

    #[test]
    fn stille_ohne_quelle_und_lueckenlose_zeiten() {
        let mut m = Mischer::neu(1.0, 1.0);
        assert!(m.bloecke(SEKUNDE).is_empty(), "noch nicht begonnen");
        m.beginnen(5 * SEKUNDE);
        let b = m.bloecke(6 * SEKUNDE + NACHLAUF);
        assert_eq!(b.len(), 48_000 / BLOCK);
        assert!(links(&b).iter().all(|w| *w == 0));
        for (i, b) in b.iter().enumerate() {
            let soll = 5 * SEKUNDE + (i * BLOCK) as i64 * SEKUNDE / 48_000;
            assert_eq!(b.zeit, soll);
        }
        assert!(
            m.bloecke(6 * SEKUNDE + NACHLAUF).is_empty(),
            "nichts doppelt"
        );
    }

    #[test]
    fn mischt_an_der_richtigen_stelle() {
        let mut m = Mischer::neu(1.0, 0.5);
        m.beginnen(0);
        // Spiel ab 0 ms, Mikrofon erst ab 100 ms
        m.dazu(Tonquelle::Spiel, 0, &stueck(0.25, 48_00 * 2));
        m.dazu(Tonquelle::Mikrofon, 100 * MS, &stueck(0.5, 48_00));
        let b = m.bloecke(SEKUNDE);
        let l = links(&b);
        let w = |x: f32| (x * 32767.0) as i16;
        assert_eq!((l[0], l[4799]), (w(0.25), w(0.25)));
        assert_eq!((l[4800], l[9599]), (w(0.5), w(0.5)));
        assert_eq!(l[9600], 0);
        assert_eq!(b[4].nur_spiel[1600], w(0.25), "ohne Mikrofon");
    }

    #[test]
    fn kleine_abweichungen_hoert_man_nicht() {
        let mut m = Mischer::neu(1.0, 1.0);
        m.beginnen(0);
        for i in 0..100 {
            let wackeln = [0, 3, -4, 7][i as usize % 4] * MS;
            m.dazu(Tonquelle::Spiel, i * 10 * MS + wackeln, &stueck(0.5, 480));
            // Auch wenn zwischendurch alles abgeholt ist
            if i % 10 == 9 {
                continue;
            }
        }
        let l = links(&m.rest(SEKUNDE));
        assert!(l.iter().all(|w| *w == l[0] && *w > 0));
    }

    #[test]
    fn echte_luecke_wird_still_und_verspaetetes_faellt_weg() {
        let mut m = Mischer::neu(1.0, 1.0);
        m.beginnen(0);
        m.dazu(Tonquelle::Spiel, 0, &stueck(0.5, 4800));
        m.dazu(Tonquelle::Spiel, 300 * MS, &stueck(0.5, 4800));
        // Dasselbe noch einmal
        m.dazu(Tonquelle::Spiel, 300 * MS, &stueck(0.9, 4800));
        let l = links(&m.rest(SEKUNDE));
        assert_eq!((l[4800], l[14_399]), (0, 0));
        assert_eq!((l[4799], l[14_400], l[19_199]), (16383, 16383, 16383));
        assert_eq!(l[19_200], 0);
        // Schon ausgegeben: kommt zu spät und verschiebt nichts.
        m.dazu(Tonquelle::Spiel, 500 * MS, &stueck(0.7, 48_000));
        let b = m.rest(1600 * MS);
        assert!(links(&b)[0] > 20_000);
        assert!(links(&b)[24_900..].iter().all(|w| *w == 0));
    }

    #[test]
    fn andere_raten_und_kanaele() {
        assert_eq!(
            angleichen(&[0.1, 0.2, 0.3, 0.4], 2, RATE),
            [0.1, 0.2, 0.3, 0.4]
        );
        assert_eq!(
            angleichen(&[0.0, 1.0], 1, 24_000),
            [0.0, 0.0, 0.5, 0.5, 1.0, 1.0, 1.0, 1.0]
        );
        assert_eq!(angleichen(&vec![0.5; 441 * 3], 3, 44_100).len(), 960);
        assert!(angleichen(&[], 1, 8000).is_empty() && angleichen(&[1.0], 0, 0).is_empty());
    }

    #[test]
    fn schlaf_und_unsinn() {
        let mut m = Mischer::neu(f32::NAN, 1.0);
        m.beginnen(0);
        m.dazu(Tonquelle::Spiel, 0, &[f32::NAN, f32::INFINITY, 9.0, -9.0]);
        let b = m.rest(SEKUNDE);
        assert_eq!(b[0].mischung[..4], [0, 0, 32767, -32767]);
        // Zehn Stunden Schlaf ergeben keine zehn Stunden Stille.
        let b = m.rest(36_000 * SEKUNDE);
        assert!(b.len() <= VORRAT / BLOCK + 1);
        let ende = b.last().unwrap().zeit;
        assert!((36_000 * SEKUNDE - ende) < SEKUNDE / 10);
        m.dazu(Tonquelle::Spiel, 40_000 * SEKUNDE, &stueck(0.1, 480));
        assert!(m.quellen[0].werte.len() <= VORRAT + 480);
    }
}
