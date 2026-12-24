//! Hauptfenster und Anmeldefenster.

use crate::fehler::t;
use crate::programm::{dateiname, Programm};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::webview::NewWindowResponse;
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
}

/// Im Hauptfenster läuft nur die eigene Oberfläche.
fn eigene_seite(u: &Url) -> bool {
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

pub fn haupt_bauen(app: &AppHandle, daten: Option<std::path::PathBuf>) -> tauri::Result<()> {
    let mut b = WebviewWindowBuilder::new(app, HAUPT, WebviewUrl::App("index.html".into()))
        .title("Salami Client")
        .inner_size(1280.0, 800.0)
        .min_inner_size(1080.0, 690.0)
        .center()
        .decorations(false)
        .resizable(true)
        .background_color(Color(0x15, 0x10, 0x0f, 0xff))
        .on_navigation(eigene_seite)
        .on_new_window(|_, _| NewWindowResponse::Deny);
    if let Some(o) = daten {
        b = b.data_directory(o);
    }
    b.build().map(|_| ())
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

pub fn ereignis(fenster: &Window, e: &WindowEvent) {
    static GEFRAGT: AtomicBool = AtomicBool::new(false);
    static ZULETZT: Mutex<Option<Zustand>> = Mutex::new(None);
    if fenster.label() != HAUPT {
        return;
    }
    let app = fenster.app_handle();
    let Some(p) = app.try_state::<Arc<Programm>>() else {
        return;
    };
    match e {
        // Hängt die Oberfläche, schließt der zweite Versuch trotzdem.
        WindowEvent::CloseRequested { api, .. }
            if p.vorgaenge.laeuft_etwas() && !GEFRAGT.swap(true, Ordering::SeqCst) =>
        {
            api.prevent_close();
            p.senden("fenster_geschlossen_verlangt", ());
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
        WindowEvent::DragDrop(d) => ablage(&p, d),
        _ => {}
    }
}

fn ablage(p: &Programm, d: &DragDropEvent) {
    let (art, pfade) = match d {
        DragDropEvent::Enter { paths, .. } => ("darueber", &paths[..]),
        DragDropEvent::Drop { paths, .. } => ("abgelegt", &paths[..]),
        DragDropEvent::Leave => ("weg", &[][..]),
        _ => return,
    };
    let datei = |pfad: &std::path::PathBuf| Datei {
        name: dateiname(pfad),
        ordner: pfad.is_dir(),
        // Eine Kennung bekommt nur, was der Spieler wirklich fallen lässt.
        datei: match art {
            "abgelegt" => p.dateien.merken(pfad.clone()).to_string(),
            _ => String::new(),
        },
    };
    let dateien: Vec<Datei> = pfade
        .iter()
        .filter(|p| !crate::aussen::netzpfad(p))
        .take(100)
        .map(datei)
        .collect();
    p.senden(
        "ablage",
        serde_json::json!({"art": art, "dateien": dateien}),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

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
