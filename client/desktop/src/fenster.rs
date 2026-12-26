//! Hauptfenster und Anmeldefenster.

use crate::fehler::t;
use crate::mikrofon;
use crate::programm::{dateiname, Programm};
use salami_app_kern::ablage::{self, Dateiart};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::window::Color;
use tauri::{
    AppHandle, DragDropEvent, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window,
    WindowEvent,
};
use url::Url;
use uuid::Uuid;

/// Steht auch in `capabilities/haupt.json`.
pub const HAUPT: &str = "haupt";
const ANMELDUNG: &str = "anmeldung";
pub const ABGELEGT_HOECHSTENS: usize = 100;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Zustand {
    pub maximiert: bool,
    pub fokus: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct Datei {
    pub datei: String,
    pub name: String,
    pub ordner: bool,
    /// `None`: noch unklar
    pub art: Option<Dateiart>,
}

/// Im Hauptfenster läuft nur die eigene Oberfläche.
pub fn eigene_seite(u: &Url) -> bool {
    match u.scheme() {
        "tauri" => u.host_str() == Some("localhost"),
        // So heißt dieselbe Adresse unter Windows.
        "http" => u.host_str() == Some("tauri.localhost"),
        _ => false,
    }
}

/// Anmeldeseiten nur verschlüsselt; die Antwort geht an den eigenen Rechner.
fn anmeldeseite(u: &Url) -> bool {
    match u.scheme() {
        "https" => true,
        "http" => matches!(u.host_str(), Some("localhost" | "127.0.0.1" | "[::1]")),
        s => s == "about",
    }
}

/// Fensterspeicher für ein weiteres Fenster; muss derselbe sein wie beim Hauptfenster.
pub fn daten(p: &Programm) -> Option<PathBuf> {
    match &p.stick {
        Some(s) => Some(s.umgebung.ablage.join("fenster")),
        None => cfg!(debug_assertions).then(|| p.wurzel.join("fensterspeicher")),
    }
}

/// Größe des Hauptfensters in Bildpunkten der Oberfläche
#[derive(Clone, Copy, Debug, PartialEq)]
struct Mass {
    innen: (f64, f64),
    mindestens: (f64, f64),
    /// So weit schrumpft die Oberfläche, damit sie auf einen kleinen Bildschirm passt.
    faktor: f64,
}

const INNEN: (f64, f64) = (1280.0, 800.0);
const MINDESTENS: (f64, f64) = (1080.0, 690.0);

/// `platz`: freie Fläche ohne Taskleiste, Dock und Menüleiste
fn mass(platz: Option<(f64, f64)>) -> Mass {
    // Unsinnige Angaben mancher Fenstersysteme zählen nicht.
    let (b, h) = platz
        .filter(|(b, h)| *b >= 400.0 && *h >= 300.0)
        .unwrap_or(INNEN);
    let kleiner = |m: (f64, f64)| (m.0.min(b), m.1.min(h));
    Mass {
        innen: kleiner(INNEN),
        mindestens: kleiner(MINDESTENS),
        faktor: (b / MINDESTENS.0).min(h / MINDESTENS.1).min(1.0),
    }
}

fn platz(m: Option<tauri::Monitor>) -> Option<(f64, f64)> {
    let m = m?;
    let g = m.work_area().size.to_logical::<f64>(m.scale_factor());
    Some((g.width, g.height))
}

/// Zoom des Spielers, auf kleinen Bildschirmen entsprechend kleiner
pub fn zoom(f: &WebviewWindow, faktor: f64) -> f64 {
    let m = mass(platz(f.current_monitor().ok().flatten()));
    (faktor.clamp(0.7, 1.5) * m.faktor).max(0.5)
}

pub fn haupt_bauen(app: &AppHandle, daten: Option<PathBuf>) -> tauri::Result<()> {
    let m = mass(platz(app.primary_monitor().ok().flatten()));
    let mut b = WebviewWindowBuilder::new(app, HAUPT, WebviewUrl::App("index.html".into()))
        .title("Salami Client")
        .inner_size(m.innen.0, m.innen.1)
        .min_inner_size(m.mindestens.0, m.mindestens.1)
        .center()
        .decorations(false)
        .resizable(true)
        .background_color(Color(0x15, 0x10, 0x0f, 0xff))
        .on_navigation(eigene_seite)
        .on_permission_request(mikrofon::antwort)
        .on_page_load(|f, l| {
            // Nach einem Neuladen weiß die Oberfläche nichts mehr von einem Anruf oder Ungespeichertem.
            if let (PageLoadEvent::Started, Some(p)) = (l.event(), f.try_state::<Arc<Programm>>()) {
                p.mikrofon.sperren();
                p.neues.beschaeftigt.setzen(None);
            }
        })
        .on_new_window(|_, _| NewWindowResponse::Deny);
    if let Some(o) = daten {
        b = b.data_directory(o).incognito(crate::vomstick::fluechtig());
    }
    mikrofon::einrichten(&b.build()?)
}

/// Öffnet die Microsoft-Seite. Schließt der Spieler das Fenster, ist die Anmeldung abgebrochen.
pub fn anmeldung_oeffnen(
    p: &Programm,
    adresse: &str,
    zu: impl Fn() + Send + 'static,
) -> std::io::Result<()> {
    fn falsch(e: impl std::fmt::Display) -> std::io::Error {
        std::io::Error::other(e.to_string())
    }
    let url = Url::parse(adresse).map_err(falsch)?;
    if url.scheme() != "https" {
        return Err(falsch("unverschlüsselte Anmeldeseite"));
    }
    anmeldung_schliessen(&p.griff);
    // Der Name eines gerade geschlossenen Fensters ist nicht sofort wieder frei.
    let name = format!("{ANMELDUNG}-{}", Uuid::new_v4().simple());
    let f = WebviewWindowBuilder::new(&p.griff, name, WebviewUrl::External(url))
        .title(t("Bei Microsoft anmelden", "Sign in with Microsoft"))
        .inner_size(520.0, 720.0)
        .center()
        // Ohne alte Cookies lässt sich auch ein zweites Konto anmelden.
        .incognito(true)
        .on_navigation(anmeldeseite)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build()
        .map_err(falsch)?;
    f.on_window_event(move |e| {
        if matches!(e, WindowEvent::Destroyed) {
            zu();
        }
    });
    Ok(())
}

pub fn anmeldung_schliessen(app: &AppHandle) {
    for (name, f) in app.webview_windows() {
        if name.starts_with(ANMELDUNG) {
            let _ = f.destroy();
        }
    }
}

pub fn zustand(f: &WebviewWindow) -> Zustand {
    Zustand {
        maximiert: f.is_maximized().unwrap_or(false),
        fokus: f.is_focused().unwrap_or(false),
    }
}

const ZWEITER_VERSUCH: Duration = Duration::from_secs(10);

pub fn ereignis(fenster: &Window, e: &WindowEvent) {
    static GEFRAGT: Mutex<Option<Instant>> = Mutex::new(None);
    static ZULETZT: Mutex<Option<Zustand>> = Mutex::new(None);
    if fenster.label() != HAUPT {
        return;
    }
    let app = fenster.app_handle();
    let Some(p) = app.try_state::<Arc<Programm>>() else {
        return;
    };
    match e {
        WindowEvent::CloseRequested { api, .. } if p.vorgaenge.laeuft_etwas() => {
            let mut gefragt = GEFRAGT.lock().unwrap_or_else(|e| e.into_inner());
            // Hängt die Oberfläche, schließt ein zweiter Versuch gleich danach trotzdem.
            if gefragt.is_none_or(|g| g.elapsed() > ZWEITER_VERSUCH) {
                *gefragt = Some(Instant::now());
                api.prevent_close();
                p.senden("fenster_geschlossen_verlangt", ());
            }
        }
        WindowEvent::Destroyed => app.exit(0),
        WindowEvent::Resized(_) | WindowEvent::Focused(_) => {
            let Some(f) = p.fenster() else { return };
            let jetzt = zustand(&f);
            let mut z = ZULETZT.lock().unwrap_or_else(|e| e.into_inner());
            if z.replace(jetzt) != Some(jetzt) {
                p.senden("fenster_geaendert", jetzt);
            }
        }
        WindowEvent::DragDrop(d) => abgelegt(&p, d),
        _ => {}
    }
}

fn abgelegt(p: &Arc<Programm>, d: &DragDropEvent) {
    let (art, pfade) = match d {
        DragDropEvent::Enter { paths, .. } => ("darueber", &paths[..]),
        DragDropEvent::Drop { paths, .. } => ("abgelegt", &paths[..]),
        DragDropEvent::Leave => ("weg", &[][..]),
        _ => return,
    };
    let pfade: Vec<PathBuf> = pfade
        .iter()
        .filter(|p| !crate::aussen::netzpfad(p))
        .take(ABGELEGT_HOECHSTENS)
        .cloned()
        .collect();
    let senden = move |p: &Programm, dateien: Vec<Datei>| {
        let daten = serde_json::json!({"art": art, "dateien": dateien});
        p.senden("ablage", daten);
    };
    // Eine Kennung bekommt nur, was der Spieler wirklich fallen lässt.
    if art != "abgelegt" {
        return senden(p, pfade.iter().map(|p| schwebend(p)).collect());
    }
    // In Archive zu schauen dauert; das Fenster soll dabei nicht stehen bleiben.
    let p = p.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let dateien = pfade.into_iter().map(|d| merken(&p, d)).collect();
        senden(&p, dateien);
    });
}

fn schwebend(pfad: &Path) -> Datei {
    let (name, ordner) = (dateiname(pfad), pfad.is_dir());
    Datei {
        datei: String::new(),
        art: ablage::vermuten(&name, ordner),
        name,
        ordner,
    }
}

/// Merkt sich die Datei und schaut nach, was sie ist. Blockiert kurz.
pub fn merken(p: &Programm, pfad: PathBuf) -> Datei {
    Datei {
        name: dateiname(&pfad),
        ordner: pfad.is_dir(),
        art: Some(ablage::erkennen(&pfad)),
        datei: p.dateien.merken(pfad).to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn passt_auf_kleine_bildschirme() {
        let gross = mass(Some((1920.0, 1040.0)));
        assert_eq!((gross.innen, gross.mindestens), (INNEN, MINDESTENS));
        assert_eq!(gross.faktor, 1.0);
        assert_eq!(mass(None), gross);
        assert_eq!(mass(Some((0.0, 0.0))), gross);
        // 1366 × 768 bei 125 %
        let klein = mass(Some((1093.0, 566.0)));
        assert_eq!(klein.innen, (1093.0, 566.0));
        assert_eq!(klein.mindestens, (1080.0, 566.0));
        assert!((klein.faktor - 566.0 / 690.0).abs() < 1e-9);
    }

    #[test]
    fn erlaubte_adressen() {
        let u = |a: &str| Url::parse(a).unwrap();
        for gut in ["tauri://localhost/", "http://tauri.localhost/index.html"] {
            assert!(eigene_seite(&u(gut)), "{gut}");
        }
        for boese in [
            "https://example.com/",
            "http://tauri.localhost.example.com/",
            "tauri://example/",
            "file:///etc/passwd",
            "data:text/html,x",
            "javascript:alert(1)",
        ] {
            assert!(!eigene_seite(&u(boese)), "{boese}");
        }
        for gut in [
            "https://login.live.com/x",
            "http://localhost:1234/?code=x",
            "http://127.0.0.1:1/",
        ] {
            assert!(anmeldeseite(&u(gut)), "{gut}");
        }
        for boese in [
            "http://login.live.com/",
            "tauri://localhost/",
            "http://tauri.localhost/",
            "file:///x",
        ] {
            assert!(!anmeldeseite(&u(boese)), "{boese}");
        }
    }
}
