//! Das Programm rund um den Kern: Fenster, Brücke zur Oberfläche, native Rückfragen.
//!
//! Dünn halten: Was ohne Fenster geht, gehört nach `app`.

// Jeder Fehler geht sofort als JSON hinaus, seine Größe spielt keine Rolle.
#![allow(clippy::result_large_err)]

mod ablage;
mod aussen;
mod befehle;
pub mod befehlsliste;
mod bild;
mod clips;
mod dienstbild;
mod fehler;
mod fenster;
mod klopfen;
mod mikrofon;
mod ordner;
mod programm;
mod rueckfrage;
mod update;
mod update_fenster;
mod vomstick;
mod vorgang;

use aussen::Aufruf;
use dienstbild::Bereich;
use programm::Programm;
use std::path::Path;
use std::sync::Arc;
use tauri::http::{header, HeaderMap, HeaderValue, Response, StatusCode, Uri};
use tauri::utils::config::Csp;
use tauri::{AppHandle, Manager, RunEvent};

/// Kehrt erst am Ende des Programms zurück. Vorher muss `begleiter::aufruf` gelaufen sein.
pub fn starten() {
    let args: Vec<String> = std::env::args_os()
        .skip(1)
        .map(|a| a.to_string_lossy().into_owned())
        .collect();
    let deutsch = sys_locale::get_locale().is_some_and(|l| l.to_lowercase().starts_with("de"));
    if !deutsch {
        fehler::sprache_setzen(salami_core::Sprache::Englisch);
    }
    match aussen::lesen(&args, Path::new("")) {
        Ok(Aufruf::Version) => return println!("Salami Client {}", env!("CARGO_PKG_VERSION")),
        Ok(Aufruf::Hilfe) => return println!("{}", aussen::HILFE),
        _ => {}
    }
    // Vor allem, was etwas auf dem Rechner ablegen könnte.
    let stick = vomstick::Vomstick::hier();
    let wurzel = match stick
        .as_ref()
        .map_or_else(ordner::daten, |s| Ok(s.ort.daten.clone()))
    {
        Ok(w) => w,
        Err(grund) => {
            eprintln!("{grund}");
            std::process::exit(2);
        }
    };
    let mut kontext = tauri::generate_context!();
    if cfg!(debug_assertions) {
        // Sonst teilt sich der Testlauf Fensterspeicher und Einzelinstanz mit dem echten Launcher.
        kontext.config_mut().identifier += ".entwicklung";
        if let Some(Csp::DirectiveMap(csp)) = &mut kontext.config_mut().app.security.csp {
            // Anrufe am Prüfstand
            if let Some(q) = csp.get_mut("connect-src") {
                q.push("ws://127.0.0.1:*");
            }
        }
    }
    if let Some(s) = &stick {
        // Neben dem installierten Launcher ein eigenes Programm
        kontext.config_mut().identifier += &s.kennung();
    }
    let ergebnis = tauri::Builder::default()
        // Muss das erste Plugin sein: Ein zweites Programm soll nichts anderes mehr tun.
        .plugin(tauri_plugin_single_instance::init(|app, args, ordner| {
            if let Some(p) = app.try_state::<Arc<Programm>>() {
                p.nach_vorn();
                p.aufgerufen(args.get(1..).unwrap_or_default(), Path::new(&ordner));
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        // Nur der Einbau; suchen und laden macht `neues`. Die Befehle des Plugins sind für kein Fenster frei.
        .plugin(tauri_plugin_updater::Builder::new().build())
        .register_asynchronous_uri_scheme_protocol("salami-bild", |k, anfrage, antworten| {
            let app = k.app_handle().clone();
            let erlaubt = k.webview_label() == fenster::HAUPT;
            tauri::async_runtime::spawn(async move {
                if erlaubt && clips::gemeint(anfrage.uri()) {
                    return antworten.respond(clips::antwort(&app, &anfrage).await);
                }
                let bild = match erlaubt {
                    true => bild_holen(&app, anfrage.uri()).await,
                    false => None,
                };
                antworten.respond(bildantwort(bild, anfrage.headers()));
            });
        })
        .invoke_handler(befehlsliste::empfaenger())
        .on_window_event(fenster::ereignis)
        .setup(move |app| {
            salami_app_kern::logbuch::einrichten(&wurzel);
            log::info!(
                "Salami Client {} auf {} {}",
                env!("CARGO_PKG_VERSION"),
                std::env::consts::OS,
                std::env::consts::ARCH
            );
            let griff = app.handle().clone();
            let beilagen = ordner::beilagen(&griff)?;
            let fensterdaten = match &stick {
                Some(s) => Some(s.umgebung.ablage.join("fenster")),
                None => cfg!(debug_assertions).then(|| wurzel.join("fensterspeicher")),
            };
            let programm = Programm::neu(griff.clone(), wurzel.clone(), beilagen, stick);
            let programm = Arc::new(programm.map_err(|f| f.titel)?);
            app.manage(programm.clone());
            programm.aufgerufen(&args, &std::env::current_dir().unwrap_or_default());
            update_fenster::starten(&programm, fensterdaten)?;
            Ok(())
        })
        .build(kontext);
    match ergebnis {
        Ok(app) => app.run(ablauf),
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(1);
        }
    }
}

/// macOS reicht geöffnete Dateien und Links nicht über die Befehlszeile, sondern hier herein.
fn ablauf(app: &AppHandle, e: RunEvent) {
    // Verschwindet das Update-Fenster, ist kurz gar keins da. Das ist noch kein Ende.
    if let RunEvent::ExitRequested {
        code: None, api, ..
    } = &e
    {
        if let Some(p) = app.try_state::<Arc<Programm>>() {
            if p.ohne_hauptfenster() {
                api.prevent_exit();
            }
        }
    }
    if let RunEvent::Exit = &e {
        if let Some(p) = app.try_state::<Arc<Programm>>() {
            p.clips.beenden();
            let ende = p.abmelden();
            let frist = std::time::Duration::from_secs(3);
            let _ =
                tauri::async_runtime::block_on(async { tokio::time::timeout(frist, ende).await });
            if let Some(s) = &p.stick {
                s.ende();
            }
        }
    }
    #[cfg(target_os = "macos")]
    if let RunEvent::Opened { urls } = e {
        let Some(p) = app.try_state::<Arc<Programm>>() else {
            return;
        };
        p.nach_vorn();
        for u in urls {
            if let Some(d) = u.to_file_path().ok().and_then(|d| aussen::paket(&d)) {
                p.paket_melden(d);
            } else if u.scheme() == "salami" {
                p.aufgerufen(&[u.to_string()], Path::new(""));
            }
        }
    }
}

async fn bild_holen(app: &AppHandle, adresse: &Uri) -> Option<(&'static str, Vec<u8>)> {
    let programm = app.try_state::<Arc<Programm>>()?.inner().clone();
    let app = programm.app().await.ok()?;
    if let Some(d) = dienstbild::lesen(adresse.path(), adresse.query()) {
        let g = dienstbild::holen(&app, d).await?;
        return Some((g.art, g.bytes));
    }
    if let Some(marke) = adresse.path().strip_prefix("/datei/") {
        let pfad = programm.dateien.holen(marke.parse().ok()?).ok()?;
        let lesen = tauri::async_runtime::spawn_blocking(move || bild::gewaehlte(&pfad));
        return lesen.await.ok()?;
    }
    let (daten, pfad) = (app.daten, adresse.path().to_owned());
    let lesen = tauri::async_runtime::spawn_blocking(move || bild::ausliefern(&daten, &pfad));
    lesen.await.ok()?
}

/// Leere Antwort mit den Kopfzeilen, die für alles hier gelten
fn grundantwort(anfrage: &HeaderMap) -> Response<Vec<u8>> {
    let mut r = Response::new(vec![]);
    let kopf = |w: &'static str| HeaderValue::from_static(w);
    r.headers_mut()
        .insert(header::X_CONTENT_TYPE_OPTIONS, kopf("nosniff"));
    r.headers_mut()
        .insert(header::CACHE_CONTROL, kopf("no-cache"));
    // Ohne das bleiben Leinwand und 3D-Figur leer. Eine fremde Seite bekommt es nie.
    let herkunft = anfrage.get(header::ORIGIN);
    let eigene = |h: &&HeaderValue| {
        let u = h.to_str().ok().and_then(|h| url::Url::parse(h).ok());
        u.is_some_and(|u| fenster::eigene_seite(&u))
    };
    if let Some(h) = herkunft.filter(eigene) {
        r.headers_mut()
            .insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, h.clone());
        r.headers_mut().insert(header::VARY, kopf("Origin"));
    }
    r
}

fn bildantwort(bild: Option<(&'static str, Vec<u8>)>, anfrage: &HeaderMap) -> Response<Vec<u8>> {
    let mut r = grundantwort(anfrage);
    let kopf = |w: &'static str| HeaderValue::from_static(w);
    match bild {
        Some((art, mut bytes)) => {
            r.headers_mut().insert(header::CONTENT_TYPE, kopf(art));
            // Clips spielt die Oberfläche in Stücken ab.
            r.headers_mut().insert(header::ACCEPT_RANGES, kopf("bytes"));
            let gewuenscht = anfrage.get(header::RANGE).and_then(|b| b.to_str().ok());
            let laenge = bytes.len();
            let welcher = match dienstbild::bereich(gewuenscht, laenge) {
                Bereich::Alles => None,
                Bereich::Teil(ab, bis) => {
                    bytes.truncate(bis + 1);
                    bytes.drain(..ab);
                    *r.status_mut() = StatusCode::PARTIAL_CONTENT;
                    Some(format!("bytes {ab}-{bis}/{laenge}"))
                }
                Bereich::Ungueltig => {
                    bytes.clear();
                    *r.status_mut() = StatusCode::RANGE_NOT_SATISFIABLE;
                    Some(format!("bytes */{laenge}"))
                }
            };
            if let Some(w) = welcher.and_then(|w| HeaderValue::from_str(&w).ok()) {
                r.headers_mut().insert(header::CONTENT_RANGE, w);
            }
            *r.body_mut() = bytes;
        }
        None => *r.status_mut() = StatusCode::NOT_FOUND,
    }
    r
}
