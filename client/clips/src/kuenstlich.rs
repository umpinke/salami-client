//! Künstliche Bild- und Tonquelle für Tests und zum Ausprobieren unter Linux. Die Bilder sind echtes H.264 (jeder
//! Makroblock unverdichtet, dazwischen „wie vorher“), der Ton ist echtes, stilles AAC.

use crate::fehler::Grund;
use crate::h264;
use crate::mischer::{Mischer, Tonquelle, BLOCK, RATE};
use crate::protokoll::{Auftrag, Rechteck};
use crate::quelle::{Quelle, Zugang};
use crate::spiel;
use crate::strom::{Bildformat, Kleinbild, Paket, Tonformat, Tonspur, Zeit, SEKUNDE};
use crate::takt::{Bildtakt, Wahl};
use image::{Rgb, RgbImage};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::mpsc::Sender;
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

/// 160×96
const SPALTEN: u32 = 10;
const ZEILEN: u32 = 6;

#[derive(Default)]
struct Bits {
    b: Vec<u8>,
    n: usize,
}

impl Bits {
    fn bit(&mut self, an: bool) {
        if self.n.is_multiple_of(8) {
            self.b.push(0);
        }
        if an {
            *self.b.last_mut().expect("eben angelegt") |= 0x80 >> (self.n % 8);
        }
        self.n += 1;
    }
    fn zahl(&mut self, wert: u32, breite: u32) {
        (0..breite).rev().for_each(|i| self.bit(wert >> i & 1 == 1));
    }
    /// Exp-Golomb
    fn ue(&mut self, wert: u32) {
        let breite = 32 - (wert + 1).leading_zeros();
        self.zahl(0, breite - 1);
        self.zahl(wert + 1, breite);
    }
    fn rand(&mut self) {
        while !self.n.is_multiple_of(8) {
            self.bit(false);
        }
    }
    fn einheit(mut self, kopf: u8) -> Vec<u8> {
        self.bit(true);
        self.rand();
        let mut raus = vec![0, 0, 0, 1, kopf];
        let mut nullen = 0;
        for b in self.b {
            if nullen >= 2 && b <= 3 {
                raus.push(3);
                nullen = 0;
            }
            nullen = if b == 0 { nullen + 1 } else { 0 };
            raus.push(b);
        }
        raus
    }
}

fn kopf() -> Vec<u8> {
    let mut s = Bits::default();
    // Baseline, Stufe 3
    s.zahl(66, 8);
    s.zahl(0xc0, 8);
    s.zahl(30, 8);
    s.ue(0);
    // frame_num mit 16 Bit, Reihenfolge = Dekodierreihenfolge
    s.ue(12);
    s.ue(2);
    s.ue(1);
    s.bit(false);
    s.ue(SPALTEN - 1);
    s.ue(ZEILEN - 1);
    s.bit(true);
    s.bit(true);
    s.bit(false);
    s.bit(false);
    let mut p = Bits::default();
    p.ue(0);
    p.ue(0);
    p.bit(false);
    p.bit(false);
    p.ue(0);
    p.ue(0);
    p.ue(0);
    p.bit(false);
    p.zahl(0, 2);
    p.ue(0);
    p.ue(0);
    p.ue(0);
    p.bit(true);
    p.bit(false);
    p.bit(false);
    [s.einheit(0x67), p.einheit(0x68)].concat()
}

/// Ein Bild mit Startcodes, wie es ein Kodierer liefert. `folge`: Nummer seit dem letzten Schlüsselbild
fn bild(folge: u32, helligkeit: u8) -> Vec<u8> {
    let mut b = Bits::default();
    b.ue(0);
    b.ue(if folge == 0 { 7 } else { 5 });
    b.ue(0);
    b.zahl(folge, 16);
    if folge > 0 {
        // Alles wie im Bild davor
        b.bit(false);
        b.bit(false);
        b.bit(false);
        b.ue(0);
        b.ue(1);
        b.ue(SPALTEN * ZEILEN);
        return b.einheit(0x41);
    }
    b.ue(0);
    b.bit(false);
    b.bit(false);
    b.ue(0);
    b.ue(1);
    for m in 0..SPALTEN * ZEILEN {
        b.ue(25);
        b.rand();
        let y = helligkeit
            .wrapping_add((m % SPALTEN * 12) as u8)
            .clamp(16, 235);
        b.b.extend([y; 256]);
        b.b.extend([128; 128]);
        b.n += 384 * 8;
    }
    [kopf(), b.einheit(0x65)].concat()
}

/// Stilles AAC-LC in Stereo
const STILLE: [u8; 6] = [0x21, 0x10, 0x04, 0x60, 0x8c, 0x1c];

fn tonformat() -> Tonformat {
    Tonformat {
        rate: RATE,
        kanaele: 2,
        asc: vec![0x11, 0x90],
    }
}

fn paket(zeit: Zeit, schluessel: bool, daten: &[u8]) -> Paket {
    Paket {
        zeit,
        schluessel,
        pegel: 0,
        daten: daten.into(),
    }
}

/// Erzeugt alles, was eine Aufnahme liefern würde.
pub struct Erzeuger {
    takt: Bildtakt,
    folge: u32,
    mischer: Mischer,
    mikrofon: bool,
    begonnen: bool,
    klein: Option<Zeit>,
    ton_bis: Zeit,
}

impl Erzeuger {
    pub fn neu(je_sekunde: u32, mikrofon: bool) -> Self {
        Self {
            takt: Bildtakt::neu(je_sekunde),
            folge: 0,
            mischer: Mischer::neu(1.0, 1.0),
            mikrofon,
            begonnen: false,
            klein: None,
            ton_bis: 0,
        }
    }

    pub fn schritt(&mut self, zeit: Zeit, aus: &mut dyn FnMut(Zugang)) {
        if !self.begonnen {
            self.begonnen = true;
            aus(Zugang::Tonformat(Tonspur::Mischung, tonformat()));
            if self.mikrofon {
                aus(Zugang::Tonformat(Tonspur::NurSpiel, tonformat()));
            }
            self.mischer.beginnen(zeit);
            self.ton_bis = zeit;
        }
        let sekunde = zeit / SEKUNDE;
        let hell = (sekunde * 23 % 180) as u8 + 20;
        let wahl = self.takt.waehlen(zeit);
        if wahl != Wahl::Auslassen {
            self.folge = if wahl == Wahl::AlsSchluessel {
                0
            } else {
                self.folge + 1
            };
            let z = h264::zerlegen(&bild(self.folge, hell));
            if let Some((sps, pps)) = z.format {
                aus(Zugang::Bildformat(Bildformat {
                    breite: SPALTEN * 16,
                    hoehe: ZEILEN * 16,
                    sps,
                    pps,
                }));
            }
            aus(Zugang::Bild(paket(zeit, z.schluessel, &z.bild)));
        }
        if self.klein != Some(sekunde) {
            self.klein = Some(sekunde);
            let b = RgbImage::from_fn(480, 270, |x, _| Rgb([hell, (x / 2) as u8, 90]));
            let jpeg = crate::vorschau::jpeg(&b).into();
            aus(Zugang::Kleinbild(Kleinbild { zeit, jpeg }));
        }
        // Jede zweite Sekunde laut
        let menge = ((zeit - self.ton_bis) * i64::from(RATE) / SEKUNDE) as usize;
        let laut = if sekunde % 2 == 0 { 0.6 } else { 0.05 };
        self.mischer
            .dazu(Tonquelle::Spiel, self.ton_bis, &vec![laut; menge * 2]);
        if self.mikrofon {
            self.mischer
                .dazu(Tonquelle::Mikrofon, self.ton_bis, &vec![0.1; menge * 2]);
        }
        self.ton_bis = zeit;
        for b in self.mischer.bloecke(zeit) {
            debug_assert_eq!(b.mischung.len(), BLOCK * 2);
            let mut p = paket(b.zeit, true, &STILLE);
            p.pegel = crate::mischer::pegel(&b.mischung);
            aus(Zugang::Ton(Tonspur::Mischung, p.clone()));
            if self.mikrofon {
                aus(Zugang::Ton(Tonspur::NurSpiel, p));
            }
        }
    }
}

struct Kuenstlich {
    uhr: Instant,
    halt: Arc<AtomicBool>,
    pause: Arc<AtomicBool>,
    faden: Option<JoinHandle<()>>,
}

impl Quelle for Kuenstlich {
    fn jetzt(&self) -> Zeit {
        self.uhr.elapsed().as_micros() as Zeit
    }
    fn pausieren(&mut self, an: bool) {
        self.pause.store(an, Relaxed);
    }
    fn fenster(&self) -> Option<Rechteck> {
        Some(Rechteck {
            x: 100,
            y: 100,
            breite: 854,
            hoehe: 480,
        })
    }
    fn halt(&mut self) {
        self.halt.store(true, Relaxed);
        if let Some(f) = self.faden.take() {
            let _ = f.join();
        }
    }
}

/// Verhält sich wie die echte: Endet das Spiel, ist Schluss. Mit `SALAMI_CLIPS_STURZ=<ms>` stürzt sie ab.
pub fn oeffnen(a: &Auftrag, an: Sender<Zugang>) -> Result<Box<dyn Quelle>, Grund> {
    let (halt, pause) = (
        Arc::new(AtomicBool::new(false)),
        Arc::new(AtomicBool::new(a.pause)),
    );
    let uhr = Instant::now();
    let sturz = std::env::var("SALAMI_CLIPS_STURZ").ok();
    let sturz = sturz
        .and_then(|s| s.parse().ok())
        .map(Duration::from_millis);
    let (h, p, auftrag) = (halt.clone(), pause.clone(), a.clone());
    let mut e = Erzeuger::neu(a.bild.bilder, a.mikrofon);
    let faden = thread::spawn(move || {
        let _ = an.send(Zugang::Laeuft {
            kodierer: "künstlich".into(),
        });
        for i in 0u64.. {
            if h.load(Relaxed) {
                return;
            }
            if sturz.is_some_and(|s| uhr.elapsed() > s) {
                panic!("gewünschter Absturz");
            }
            if i % 20 == 0 && !spiel::laeuft(&auftrag) {
                let _ = an.send(Zugang::Weg);
                return;
            }
            if !p.load(Relaxed) {
                e.schritt(uhr.elapsed().as_micros() as Zeit, &mut |z| {
                    let _ = an.send(z);
                });
            }
            thread::sleep(Duration::from_millis(8));
        }
    });
    Ok(Box::new(Kuenstlich {
        uhr,
        halt,
        pause,
        faden: Some(faden),
    }))
}
