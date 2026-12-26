//! macOS ab 15: Bilder und Ton mit ScreenCaptureKit, kodiert von VideoToolbox und AudioToolbox.
//!
//! Übersetzt geprüft, aber nie ausgeführt: siehe clips-pruefplan.md.

mod aufnahme;
mod kodierer;
mod tasten;

use crate::fehler::Grund;
use crate::protokoll::{Auftrag, Rechteck};
use crate::quelle::{Quelle, Zugang};
use crate::strom::{Zeit, SEKUNDE};
use objc2_core_graphics::{
    CGMainDisplayID, CGPreflightScreenCaptureAccess, CGRequestScreenCaptureAccess,
};
use objc2_core_media::{CMClock, CMTime};
use objc2_foundation::NSProcessInfo;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex, PoisonError};
use std::thread::{self, JoinHandle};

/// Was die Threads teilen
struct Gemeinsam {
    pub auftrag: Auftrag,
    pub an: Sender<Zugang>,
    pub halt: AtomicBool,
    pub pause: AtomicBool,
    pub fenster: Mutex<Option<Rechteck>>,
}

impl Gemeinsam {
    pub fn halt(&self) -> bool {
        self.halt.load(Relaxed)
    }
    pub fn pause(&self) -> bool {
        self.pause.load(Relaxed)
    }
    pub fn melden(&self, z: Zugang) {
        // Hört niemand mehr zu, kommt gleich das Ende.
        let _ = self.an.send(z);
    }
}

struct Mac {
    g: Arc<Gemeinsam>,
    faeden: Vec<JoinHandle<()>>,
}

pub fn oeffnen(a: &Auftrag, an: Sender<Zugang>) -> Result<Box<dyn Quelle>, Grund> {
    let system = NSProcessInfo::processInfo().operatingSystemVersion();
    if system.majorVersion < 15 {
        return Err(Grund::ZuAlt);
    }
    // Meldet diesen Prozess ohne Fenster beim Fensterdienst an, bevor er danach fragt.
    CGMainDisplayID();
    if !CGPreflightScreenCaptureAccess() {
        // Zeigt beim ersten Mal die Frage des Systems. Ein Ja gilt erst nach einem Neustart des Launchers.
        CGRequestScreenCaptureAccess();
        return Err(Grund::KeinRecht);
    }
    let g = Arc::new(Gemeinsam {
        auftrag: a.clone(),
        an,
        halt: AtomicBool::new(false),
        pause: AtomicBool::new(a.pause),
        fenster: Mutex::new(None),
    });
    let starten = |arbeit: fn(&Arc<Gemeinsam>)| {
        let g = g.clone();
        thread::spawn(move || arbeit(&g))
    };
    let faeden = vec![starten(aufnahme::arbeiten), starten(tasten::arbeiten)];
    Ok(Box::new(Mac { g, faeden }))
}

impl Quelle for Mac {
    fn jetzt(&self) -> Zeit {
        jetzt()
    }
    fn pausieren(&mut self, an: bool) {
        self.g.pause.store(an, Relaxed);
    }
    fn fenster(&self) -> Option<Rechteck> {
        *self
            .g
            .fenster
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }
    fn halt(&mut self) {
        self.g.halt.store(true, Relaxed);
        for f in self.faeden.drain(..) {
            let _ = f.join();
        }
    }
}

fn mikros(t: CMTime) -> Zeit {
    let (wert, mass) = (i128::from(t.value), i128::from(t.timescale.max(1)));
    (wert * i128::from(SEKUNDE) / mass) as Zeit
}

/// Dieselbe Uhr, nach der ScreenCaptureKit stempelt
fn jetzt() -> Zeit {
    mikros(unsafe { CMClock::host_time_clock().time() })
}
