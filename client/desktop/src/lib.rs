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
mod fehler;
mod fenster;
mod ordner;
mod programm;
mod rueckfrage;
mod vorgang;

use aussen::Aufruf;
use programm::Programm;
use std::path::Path;
use std::sync::Arc;
use tauri::http::{header, Response, StatusCode};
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
    let wurzel = match ordner::daten() {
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
        .register_asynchronous_uri_scheme_protocol("salami-bild", |k, anfrage, antworten| {
            let app = k.app_handle().clone();
            let erlaubt = k.webview_label() == fenster::HAUPT;
            tauri::async_runtime::spawn(async move {
                let bild = match erlaubt {
                    true => bild_holen(&app, anfrage.uri().path()).await,
                    false => None,
                };
                antworten.respond(bildantwort(bild));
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
            let programm = Programm::neu(griff.clone(), wurzel.clone(), beilagen);
            let programm = Arc::new(programm.map_err(|f| f.titel)?);
            app.manage(programm.clone());
            let fensterdaten = cfg!(debug_assertions).then(|| wurzel.join("fensterspeicher"));
            fenster::haupt_bauen(&griff, fensterdaten)?;
            programm.aufgerufen(&args, &std::env::current_dir().unwrap_or_default());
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
#[cfg_attr(not(target_os = "macos"), allow(unused_variables))]
fn ablauf(app: &AppHandle, e: RunEvent) {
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

async fn bild_holen(app: &AppHandle, pfad: &str) -> Option<(&'static str, Vec<u8>)> {
    let programm = app.try_state::<Arc<Programm>>()?.inner().clone();
    let daten = programm.app().await.ok()?.daten;
    let pfad = pfad.to_owned();
    let lesen = tauri::async_runtime::spawn_blocking(move || bild::ausliefern(&daten, &pfad));
    lesen.await.ok()?
}

fn bildantwort(bild: Option<(&'static str, Vec<u8>)>) -> Response<Vec<u8>> {
    let mut r = Response::new(vec![]);
    let kopf = |w: &'static str| header::HeaderValue::from_static(w);
    r.headers_mut()
        .insert(header::X_CONTENT_TYPE_OPTIONS, kopf("nosniff"));
    r.headers_mut()
        .insert(header::CACHE_CONTROL, kopf("no-cache"));
    match bild {
        Some((art, bytes)) => {
            r.headers_mut().insert(header::CONTENT_TYPE, kopf(art));
            *r.body_mut() = bytes;
        }
        None => *r.status_mut() = StatusCode::NOT_FOUND,
    }
    r
}
