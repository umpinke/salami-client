//! Aufnahme und laufende Spiele zusammenbringen, Clips ausliefern, Hinweis über dem Spiel.

use crate::befehle::blockierend;
use crate::dienstbild::{bereich, Bereich};
use crate::fehler::{t, R};
use crate::fenster;
use crate::programm::{offen, Programm};
use percent_encoding::percent_decode_str;
use salami_app_kern::App;
use salami_clips::aufseher::{Aufseher, Geduld, Neues, Stand};
use salami_clips::protokoll::{Auftrag, Befehl, Rechteck};
use salami_clips::{prozess, Grund, Hinweis};
use serde::Serialize;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::http::{header, HeaderValue, Request, Response, StatusCode, Uri};
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::window::Color;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

const FENSTER: &str = "hinweis";
/// Maße des Hinweises, ohne Vergrößerung durch das System
const MASSE: (f64, f64) = (320.0, 72.0);
const RAND: f64 = 20.0;
const ZEIGEN: Duration = Duration::from_millis(2800);
/// So viel eines Videos geht höchstens in eine Antwort.
const STUECK: u64 = 4 << 20;
/// Beim Beenden des Launchers wird ein angefangener Clip noch fertig geschrieben, auch wenn das länger dauert.
const ABSCHIED: Duration = Duration::from_secs(3);

pub struct Clips {
    aufseher: Arc<Aufseher>,
    aktiv: tokio::sync::Mutex<Option<Auftrag>>,
    lage: Mutex<Lage>,
    hinweis: AtomicU32,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
struct Lage {
    speichert: bool,
    hinweise: Vec<Hinweis>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Clipstand {
    verfuegbar: bool,
    stand: Stand,
    #[serde(flatten)]
    lage: Lage,
}

fn selbst() -> Command {
    let mut c = Command::new(std::env::current_exe().unwrap_or_default());
    c.arg(prozess::ARGUMENT);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        // Reicht der Prozessor nicht für beide, geht das Spiel vor.
        const BELOW_NORMAL_PRIORITY_CLASS: u32 = 0x0000_4000;
        c.creation_flags(CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS);
    }
    c
}

impl Clips {
    pub fn neu(griff: &AppHandle) -> Self {
        let griff = griff.clone();
        let melden = move |n| {
            if let Some(p) = griff.try_state::<Arc<Programm>>() {
                neues(p.inner(), n);
            }
        };
        Self {
            aufseher: Aufseher::neu(selbst, melden, Geduld::default()),
            aktiv: Default::default(),
            lage: Default::default(),
            hinweis: Default::default(),
        }
    }

    pub fn stand(&self) -> Clipstand {
        Clipstand {
            verfuegbar: salami_clips::verfuegbar(),
            stand: self.aufseher.stand(),
            lage: offen(&self.lage).clone(),
        }
    }

    pub fn befehl(&self, b: Befehl) -> bool {
        self.aufseher.befehl(b)
    }

    /// Bringt die Aufnahme dahin, wo sie nach Einstellungen und laufenden Spielen sein soll. `neu`: auch nach einem
    /// Fehler noch einmal versuchen
    pub async fn abgleichen(&self, app: &App, neu: bool) {
        if !salami_clips::verfuegbar() {
            return;
        }
        let mut aktiv = self.aktiv.lock().await;
        let soll = app.clip_auftrag().await.unwrap_or_else(|f| {
            log::warn!("Clips: {}", f.code());
            None
        });
        if *aktiv == soll && !neu {
            return;
        }
        let (a, auftrag) = (self.aufseher.clone(), soll.clone());
        let fertig = tauri::async_runtime::spawn_blocking(move || {
            a.beenden(Duration::from_secs(40));
            if let Some(auftrag) = auftrag {
                a.starten(auftrag);
            }
        });
        let _ = fertig.await;
        *aktiv = soll;
    }

    pub fn beenden(&self) {
        self.aufseher.beenden(ABSCHIED);
    }

    fn lage_aendern(&self, aenderung: impl FnOnce(&mut Lage)) {
        aenderung(&mut offen(&self.lage));
    }
}

/// Der Prozess des Spiels steht erst kurz nach dem Start fest.
pub fn verfolgen(p: &Arc<Programm>, app: &App, lauf: String) {
    if !salami_clips::verfuegbar() {
        return;
    }
    let (p, app) = (p.clone(), app.clone());
    tauri::async_runtime::spawn(async move {
        loop {
            p.clips.abgleichen(&app, false).await;
            let l = app.laufende().into_iter().find(|l| l.id == lauf);
            if l.is_none_or(|l| l.spiel.is_some()) {
                break;
            }
            tokio::time::sleep(Duration::from_secs(1)).await;
        }
        // Zwischen den beiden Blicken kann er dazugekommen sein.
        p.clips.abgleichen(&app, false).await;
    });
}

/// Kommt aus dem Thread des Aufsehers und darf dauern.
fn neues(p: &Arc<Programm>, n: Neues) {
    match n {
        Neues::Stand(s) => {
            if matches!(s, Stand::Aus | Stand::Wartet | Stand::Fehler { .. }) {
                p.clips.lage_aendern(|l| l.speichert = false);
            }
            if matches!(s, Stand::Aus | Stand::Wartet) {
                p.clips.lage_aendern(|l| l.hinweise.clear());
            }
            if let Stand::Fehler { grund } = &s {
                log::warn!("Aufnahme beendet: {grund:?}");
            }
        }
        Neues::Speichert => p.clips.lage_aendern(|l| l.speichert = true),
        Neues::Hinweis(h) => p.clips.lage_aendern(|l| {
            if !l.hinweise.contains(&h) {
                l.hinweise.push(h);
            }
        }),
        Neues::Gespeichert { datei, fenster } => {
            p.clips.lage_aendern(|l| l.speichert = false);
            let name = datei.file_stem().unwrap_or_default().to_string_lossy();
            hinweis(p, fenster, true, name.clone().into_owned());
            aufraeumen(p, &datei);
            p.senden("clip_gespeichert", name);
            p.senden("clips_geaendert", ());
        }
        Neues::NichtGespeichert { grund, fenster } => {
            p.clips.lage_aendern(|l| l.speichert = false);
            hinweis(p, fenster, false, warum(grund));
            p.senden("clip_nicht_gespeichert", grund);
        }
    }
    p.senden("clips_stand", p.clips.stand());
}

fn aufraeumen(p: &Arc<Programm>, neu: &Path) {
    let Some(o) = p.jetzt_offen() else { return };
    let weg = tauri::async_runtime::block_on(o.app.clips()).map(|(b, e)| match e.hoechstens() {
        Some(h) => b.grenze(h, Some(neu)).unwrap_or_default(),
        None => vec![],
    });
    let weg = weg.unwrap_or_default();
    if !weg.is_empty() {
        log::info!("Speichergrenze: {} Clips gelöscht", weg.len());
        p.senden("clips_verdraengt", weg.len());
    }
    o.app.salami.clips_anstossen();
}

fn warum(g: Grund) -> String {
    match g {
        Grund::PlatteVoll => t("Die Festplatte ist voll.", "The drive is full."),
        Grund::Ordner => t(
            "Der Clip-Ordner lässt sich nicht beschreiben.",
            "The clip folder cannot be written to.",
        ),
        Grund::Leer => t("Es ist noch nichts aufgenommen.", "Nothing recorded yet."),
        Grund::Pausiert => t("Die Aufnahme ist pausiert.", "Recording is paused."),
        _ => t("Schau in den Launcher.", "Check the launcher."),
    }
}

// ---- Hinweis über dem Spiel

/// Ein kleines Fenster, das weder Klicks noch Tasten annimmt. Es darf nichts, wie das Update-Fenster.
fn hinweis(p: &Arc<Programm>, wo: Option<Rechteck>, gut: bool, text: String) {
    let Some(wo) = wo else { return };
    let titel = match gut {
        true => t("Clip gespeichert", "Clip saved"),
        false => t("Clip nicht gespeichert", "Clip not saved"),
    };
    p.clips.hinweis.fetch_add(1, Ordering::SeqCst);
    let q = p.clone();
    let r = p.griff.run_on_main_thread(move || {
        let inhalt = serde_json::json!({ "gut": gut, "titel": titel, "text": text });
        if let Err(e) = hinweis_zeigen(&q, wo, inhalt.to_string()) {
            log::warn!("Hinweis: {e}");
        }
    });
    if let Err(e) = r {
        log::warn!("Hinweis: {e}");
    }
}

/// Räumt den gerade gezeigten Hinweis nach der Frist weg, außer es kam inzwischen ein neuer.
fn hinweis_weg(p: &Arc<Programm>, frist: Duration) {
    let nummer = p.clips.hinweis.load(Ordering::SeqCst);
    let p = p.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(frist).await;
        if p.clips.hinweis.load(Ordering::SeqCst) == nummer {
            if let Some(f) = p.griff.get_webview_window(FENSTER) {
                let _ = f.destroy();
            }
        }
    });
}

fn hinweis_zeigen(p: &Arc<Programm>, wo: Rechteck, inhalt: String) -> tauri::Result<()> {
    if let Some(f) = p.griff.get_webview_window(FENSTER) {
        // Lädt die Seite noch, zeigt sie gleich diesen, und die Zeit läuft erst ab dann.
        if f.is_visible()? {
            hinweis_weg(p, ZEIGEN);
        }
        return f.eval(format!(
            "window.salamiErster = {inhalt}; window.salamiHinweis?.(window.salamiErster)"
        ));
    }
    let q = p.clone();
    let seite = WebviewUrl::App("hinweis.html".into());
    let mut b = WebviewWindowBuilder::new(&p.griff, FENSTER, seite)
        .title("Salami Client")
        .inner_size(MASSE.0, MASSE.1)
        .decorations(false)
        .resizable(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false)
        .shadow(false)
        .visible(false)
        .background_color(Color(0x15, 0x10, 0x0f, 0xff))
        .on_navigation(fenster::eigene_seite)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .initialization_script(format!("window.salamiErster = {inhalt};"))
        .on_page_load(move |f, geladen| {
            if matches!(geladen.event(), PageLoadEvent::Finished) {
                let _ = f.show();
                hinweis_weg(&q, ZEIGEN);
                // GTK kennt das Fenster erst, wenn es zu sehen ist, und tao stürzt vorher daran ab.
                #[cfg(target_os = "linux")]
                let _ = f.set_ignore_cursor_events(true);
            }
        });
    if let Some(o) = fenster::daten(p) {
        b = b.data_directory(o).incognito(crate::vomstick::fluechtig());
    }
    let f = b.build()?;
    // Falls die Seite nie fertig wird
    hinweis_weg(p, ZEIGEN * 10);
    #[cfg(not(target_os = "linux"))]
    f.set_ignore_cursor_events(true)?;
    let mass = match cfg!(target_os = "macos") {
        // Dort sind die Maße des Spielfensters schon unvergrößert.
        true => 1.0,
        false => {
            let m = p.griff.monitor_from_point(wo.x.into(), wo.y.into())?;
            m.map_or(1.0, |m| m.scale_factor())
        }
    };
    let (x, y) = ecke(wo, mass);
    match cfg!(target_os = "macos") {
        true => f.set_position(tauri::LogicalPosition::new(x, y)),
        false => f.set_position(tauri::PhysicalPosition::new(x, y)),
    }
}

/// Oben rechts im Spielfenster, auch wenn das kleiner ist als der Hinweis
fn ecke(wo: Rechteck, mass: f64) -> (f64, f64) {
    let rechts = f64::from(wo.x) + f64::from(wo.breite) - (MASSE.0 + RAND) * mass;
    (
        rechts.max(wo.x.into()).round(),
        (f64::from(wo.y) + RAND * mass).round(),
    )
}

// ---- Ausliefern

enum Wunsch {
    Video(String),
    Titelbild(String),
    Streifen(String),
}

fn lesen(pfad: &str) -> Option<Wunsch> {
    let pfad = percent_decode_str(pfad.strip_prefix('/')?)
        .decode_utf8()
        .ok()?;
    let (art, id) = pfad.split_once('/')?;
    let gut = id.len() == 16 && id.bytes().all(|b| b.is_ascii_hexdigit());
    let id = gut.then(|| id.to_owned())?;
    match art {
        "clip" => Some(Wunsch::Video(id)),
        "clipbild" => Some(Wunsch::Titelbild(id)),
        "clipstreifen" => Some(Wunsch::Streifen(id)),
        _ => None,
    }
}

pub fn gemeint(adresse: &Uri) -> bool {
    lesen(adresse.path()).is_some()
}

struct Stueck {
    art: &'static str,
    bytes: Vec<u8>,
    ab: u64,
    laenge: u64,
}

/// Videos sind zu groß, um sie für jede Anfrage ganz zu lesen.
fn stueck(pfad: &Path, art: &'static str, wunsch: Option<&str>) -> Option<Result<Stueck, u64>> {
    let mut d = File::open(pfad).ok()?;
    let laenge = d.metadata().ok().filter(|m| m.is_file())?.len();
    let (ab, bis) = match bereich(wunsch, laenge as usize) {
        Bereich::Alles => (0, laenge.saturating_sub(1)),
        Bereich::Teil(ab, bis) => (ab as u64, bis as u64),
        Bereich::Ungueltig => return Some(Err(laenge)),
    };
    d.seek(SeekFrom::Start(ab)).ok()?;
    let mut bytes = vec![];
    d.take((bis + 1 - ab).min(STUECK))
        .read_to_end(&mut bytes)
        .ok()?;
    Some(Ok(Stueck {
        art,
        bytes,
        ab,
        laenge,
    }))
}

pub async fn antwort(app: &AppHandle, anfrage: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let mut r = crate::grundantwort(anfrage.headers());
    let bereich = anfrage.headers().get(header::RANGE);
    let bereich = bereich.and_then(|b| b.to_str().ok()).map(str::to_owned);
    let Some(s) = holen(app, anfrage.uri().path().to_owned(), bereich).await else {
        *r.status_mut() = StatusCode::NOT_FOUND;
        return r;
    };
    r.headers_mut()
        .insert(header::ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    let welcher = match &s {
        Ok(s) if (s.bytes.len() as u64) < s.laenge => {
            *r.status_mut() = StatusCode::PARTIAL_CONTENT;
            let bis = s.ab + (s.bytes.len() as u64).saturating_sub(1);
            Some(format!("bytes {}-{bis}/{}", s.ab, s.laenge))
        }
        Ok(_) => None,
        Err(laenge) => {
            *r.status_mut() = StatusCode::RANGE_NOT_SATISFIABLE;
            Some(format!("bytes */{laenge}"))
        }
    };
    if let Some(w) = welcher.and_then(|w| HeaderValue::from_str(&w).ok()) {
        r.headers_mut().insert(header::CONTENT_RANGE, w);
    }
    if let Ok(s) = s {
        r.headers_mut()
            .insert(header::CONTENT_TYPE, HeaderValue::from_static(s.art));
        *r.body_mut() = s.bytes;
    }
    r
}

async fn holen(
    app: &AppHandle,
    pfad: String,
    bereich: Option<String>,
) -> Option<Result<Stueck, u64>> {
    let p = app.try_state::<Arc<Programm>>()?.inner().clone();
    let (b, _) = p.app().await.ok()?.clips().await.ok()?;
    let arbeit = move || -> R<_> {
        let (pfad, video) = match lesen(&pfad) {
            Some(Wunsch::Video(id)) => (b.finden(&id)?, true),
            Some(Wunsch::Titelbild(id)) => (b.titelbild(&id)?, false),
            Some(Wunsch::Streifen(id)) => (b.streifen(&id)?, false),
            None => return Ok(None),
        };
        let endung = pfad.extension().unwrap_or_default().to_string_lossy();
        let art = match (video, endung.to_ascii_lowercase().as_str()) {
            (true, "webm") => "video/webm",
            (true, "mkv") => "video/x-matroska",
            (true, "mov") => "video/quicktime",
            (true, _) => "video/mp4",
            (false, "png") => "image/png",
            (false, "webp") => "image/webp",
            (false, _) => "image/jpeg",
        };
        Ok(stueck(&pfad, art, bereich.as_deref()))
    };
    blockierend(arbeit).await.ok()?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nur_kennungen() {
        for gut in ["/clip/0123456789abcdef", "/clipbild%2F0123456789abcdef"] {
            assert!(lesen(gut).is_some(), "{gut}");
        }
        for boese in [
            "/clip/../../etc/passwd",
            "/clip/0123456789abcde",
            "/clip/0123456789abcdeg",
            "/clip/0123456789abcdef/x",
            "/screenshot/0123456789abcdef",
            "/clip",
        ] {
            assert!(lesen(boese).is_none(), "{boese}");
        }
    }

    #[test]
    fn grosse_dateien_in_stuecken() {
        let t = tempfile::tempdir().unwrap();
        let pfad = t.path().join("a.mp4");
        let alles: Vec<u8> = (0..STUECK + 1000).map(|n| n as u8).collect();
        std::fs::write(&pfad, &alles).unwrap();
        let s = |b| stueck(&pfad, "video/mp4", b).unwrap();
        for b in [None, Some("bytes=0-")] {
            let s = s(b).ok().unwrap();
            assert_eq!((s.ab, s.bytes.len() as u64), (0, STUECK));
            assert_eq!(s.laenge, STUECK + 1000);
        }
        let ende = s(Some("bytes=-10")).ok().unwrap();
        assert_eq!(ende.bytes, alles[alles.len() - 10..]);
        assert_eq!(s(Some("bytes=5-7")).ok().unwrap().bytes, [5, 6, 7]);
        assert_eq!(s(Some("bytes=99999999-")).err(), Some(STUECK + 1000));
        std::fs::write(&pfad, "").unwrap();
        assert!(s(None).ok().unwrap().bytes.is_empty());
        assert!(stueck(t.path(), "video/mp4", None).is_none());
    }

    #[test]
    fn hinweis_bleibt_im_spielfenster() {
        let wo = |x, breite| Rechteck {
            x,
            y: 100,
            breite,
            hoehe: 720,
        };
        assert_eq!(ecke(wo(0, 1280), 1.0), (940.0, 120.0));
        assert_eq!(ecke(wo(-1920, 1920), 1.5), (-510.0, 130.0));
        assert_eq!(ecke(wo(50, 200), 1.0), (50.0, 120.0));
    }
}
