//! Windows: Bilder mit Windows Graphics Capture, Ton mit WASAPI, kodiert von Media Foundation.
//!
//! Übersetzt geprüft, aber nie ausgeführt: siehe clips-pruefplan.md.

mod bild;
mod kodierer;
mod tasten;
mod ton;

use crate::fehler::Grund;
use crate::protokoll::{Auftrag, Rechteck};
use crate::quelle::{Quelle, Zugang};
use crate::strom::Zeit;
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering::Relaxed};
use std::sync::mpsc::Sender;
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use windows::core::BOOL;
use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::Graphics::Gdi::ClientToScreen;
use windows::Win32::Media::MediaFoundation::{MFShutdown, MFStartup, MFSTARTUP_FULL, MF_VERSION};
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};
use windows::Win32::System::Performance::{QueryPerformanceCounter, QueryPerformanceFrequency};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetClientRect, GetWindow, GetWindowLongW, GetWindowThreadProcessId, IsIconic,
    IsWindowVisible, GWL_EXSTYLE, GW_OWNER, WS_EX_TOOLWINDOW,
};

/// Was die Threads teilen
struct Gemeinsam {
    pub auftrag: Auftrag,
    pub halt: AtomicBool,
    pub pause: AtomicBool,
    /// Fenster des Spiels, 0 solange keines da ist
    pub fenster: AtomicIsize,
}

impl Gemeinsam {
    pub fn halt(&self) -> bool {
        self.halt.load(Relaxed)
    }
    pub fn pause(&self) -> bool {
        self.pause.load(Relaxed)
    }
}

struct Windows {
    g: Arc<Gemeinsam>,
    faeden: Vec<JoinHandle<()>>,
}

pub fn oeffnen(a: &Auftrag, an: Sender<Zugang>) -> Result<Box<dyn Quelle>, Grund> {
    use windows::Graphics::Capture::GraphicsCaptureSession;
    if !GraphicsCaptureSession::IsSupported().unwrap_or(false) {
        return Err(Grund::ZuAlt);
    }
    // Maße in echten Bildpunkten, egal wie weit Windows die Anzeige vergrößert.
    unsafe {
        use windows::Win32::UI::WindowsAndMessaging::SetProcessDPIAware;
        let _ = SetProcessDPIAware();
    }
    let g = Arc::new(Gemeinsam {
        auftrag: a.clone(),
        halt: AtomicBool::new(false),
        pause: AtomicBool::new(a.pause),
        fenster: AtomicIsize::new(0),
    });
    let mut faeden = vec![];
    let mut starten = |arbeit: fn(&Gemeinsam, &Sender<Zugang>)| {
        let (g, an) = (g.clone(), an.clone());
        faeden.push(thread::spawn(move || {
            let _da = System::neu();
            arbeit(&g, &an);
        }));
    };
    starten(bild::arbeiten);
    if a.spielton || a.mikrofon {
        starten(ton::arbeiten);
    }
    if a.taste_speichern.is_some() || a.taste_umschalten.is_some() {
        starten(tasten::arbeiten);
    }
    Ok(Box::new(Windows { g, faeden }))
}

impl Quelle for Windows {
    fn jetzt(&self) -> Zeit {
        jetzt()
    }
    fn pausieren(&mut self, an: bool) {
        self.g.pause.store(an, Relaxed);
    }
    fn fenster(&self) -> Option<Rechteck> {
        let f = fenster_von(self.g.fenster.load(Relaxed))?;
        if unsafe { IsIconic(f) }.as_bool() {
            return None;
        }
        let r = innen(f)?;
        Some(Rechteck {
            x: r.left,
            y: r.top,
            breite: (r.right - r.left).max(0) as u32,
            hoehe: (r.bottom - r.top).max(0) as u32,
        })
    }
    fn halt(&mut self) {
        self.g.halt.store(true, Relaxed);
        for f in self.faeden.drain(..) {
            let _ = f.join();
        }
    }
}

/// COM und Media Foundation, je Thread einmal
struct System;

impl System {
    fn neu() -> Self {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let _ = MFStartup(MF_VERSION, MFSTARTUP_FULL);
        }
        Self
    }
}

impl Drop for System {
    fn drop(&mut self) {
        unsafe {
            let _ = MFShutdown();
            CoUninitialize();
        }
    }
}

/// Mikrosekunden auf der Uhr, nach der auch die Bilder und Töne gestempelt sind
fn jetzt() -> Zeit {
    let (mut stand, mut takt) = (0i64, 0i64);
    unsafe {
        // Beides kann seit Windows XP nicht mehr fehlschlagen.
        let _ = QueryPerformanceCounter(&mut stand);
        let _ = QueryPerformanceFrequency(&mut takt);
    }
    (i128::from(stand) * 1_000_000 / i128::from(takt.max(1))) as Zeit
}

fn fenster_von(wert: isize) -> Option<HWND> {
    (wert != 0).then_some(HWND(wert as *mut _))
}

/// Innenfläche des Fensters auf dem Bildschirm, ohne Rahmen und Titelzeile
fn innen(f: HWND) -> Option<RECT> {
    let (mut r, mut p) = (RECT::default(), POINT::default());
    unsafe {
        GetClientRect(f, &mut r).ok()?;
        ClientToScreen(f, &mut p).as_bool().then_some(())?;
    }
    Some(RECT {
        left: p.x,
        top: p.y,
        right: p.x + r.right,
        bottom: p.y + r.bottom,
    })
}

struct Suche {
    pid: u32,
    bestes: Option<(i64, HWND)>,
}

/// Das größte sichtbare Hauptfenster des Spiels. Fenster anderer Prozesse kommen nie in Frage.
fn spielfenster(pid: u32) -> Option<HWND> {
    unsafe extern "system" fn je_fenster(f: HWND, s: LPARAM) -> BOOL {
        let s = unsafe { &mut *(s.0 as *mut Suche) };
        let mut wem = 0;
        unsafe { GetWindowThreadProcessId(f, Some(&mut wem)) };
        if wem == s.pid && unsafe { ist_hauptfenster(f) } {
            let mut r = RECT::default();
            let _ = unsafe { GetClientRect(f, &mut r) };
            let flaeche = i64::from(r.right) * i64::from(r.bottom);
            if r.right >= 200 && r.bottom >= 150 && s.bestes.is_none_or(|b| b.0 < flaeche) {
                s.bestes = Some((flaeche, f));
            }
        }
        true.into()
    }
    let mut s = Suche { pid, bestes: None };
    unsafe {
        let _ = EnumWindows(Some(je_fenster), LPARAM(&raw mut s as isize));
    }
    s.bestes.map(|b| b.1)
}

unsafe fn ist_hauptfenster(f: HWND) -> bool {
    let mut verdeckt = 0u32;
    let _ = unsafe { DwmGetWindowAttribute(f, DWMWA_CLOAKED, (&raw mut verdeckt).cast(), 4) };
    let stil = unsafe { GetWindowLongW(f, GWL_EXSTYLE) } as u32;
    unsafe { IsWindowVisible(f) }.as_bool()
        && unsafe { GetWindow(f, GW_OWNER) }.is_err()
        && stil & WS_EX_TOOLWINDOW.0 == 0
        && verdeckt == 0
}
