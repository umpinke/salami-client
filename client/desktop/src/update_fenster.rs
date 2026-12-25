//! Kleines Fenster vor dem Hauptfenster. Es zeigt nur: keine Rechte, keine Befehle, der Stand wird hineingeschoben.
//!
//! Wichtigste Regel: Das Hauptfenster kommt in jedem Fall, auch wenn hier alles schiefgeht.

use crate::fehler::{t, Fehler};
use crate::fenster;
use crate::programm::Programm;
use crate::update::{neustarten, von_selbst};
use salami_neues::{Selbstupdate, Stand, Vorstart};
use std::future::Future;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::window::Color;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tokio::sync::Notify;

const UPDATE: &str = "update";
/// So lange steht ein Fehler da, bevor es weitergeht.
const LESEN: Duration = Duration::from_millis(1800);
/// Über allen Fristen zusammen. Greift nur, wenn sich trotzdem etwas verklemmt.
const NOTBREMSE: Duration = Duration::from_secs(300);

fn bauen(p: &Arc<Programm>, daten: Option<PathBuf>, zu: Arc<Notify>) -> tauri::Result<()> {
    let q = p.clone();
    let mut b = WebviewWindowBuilder::new(&p.griff, UPDATE, WebviewUrl::App("update.html".into()))
        .title(t("Salami Client: Update", "Salami Client: update"))
        .inner_size(325.0, 400.0)
        .center()
        .decorations(false)
        .resizable(false)
        .maximizable(false)
        // Erst zeigen, wenn etwas zu sehen ist. Geht es schneller, blitzt kein leeres Fenster auf.
        .visible(false)
        .background_color(Color(0x15, 0x10, 0x0f, 0xff))
        .on_navigation(fenster::eigene_seite)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_page_load(move |f, geladen| {
            if matches!(geladen.event(), PageLoadEvent::Finished) {
                zeigen(&q.griff, &q.neues.stand());
                let _ = f.show();
            }
        });
    if let Some(o) = daten {
        b = b.data_directory(o).incognito(crate::vomstick::fluechtig());
    }
    let f = b.build()?;
    let r = p.clone();
    f.on_window_event(move |e| match e {
        // Schließen heißt hier: nicht warten.
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            // Beim Einbauen wird nicht mehr abgebrochen; gleich startet das Programm neu.
            if !matches!(r.neues.stand(), Stand::Installiert { .. }) {
                zu.notify_one();
            }
        }
        WindowEvent::Destroyed => zu.notify_one(),
        _ => {}
    });
    Ok(())
}

/// Tut nichts, wenn das Fenster nicht da ist.
pub fn zeigen(griff: &AppHandle, stand: &Stand<Fehler>) {
    let Some(f) = griff.get_webview_window(UPDATE) else {
        return;
    };
    if let Ok(j) = serde_json::to_string(stand) {
        let _ = f.eval(format!("window.salamiUpdateStand?.({j})"));
    }
}

/// Öffnet erst das Update-Fenster und danach das Hauptfenster, oder gleich das Hauptfenster.
pub fn starten(p: &Arc<Programm>, daten: Option<PathBuf>) -> tauri::Result<()> {
    let u = match &p.neues.update {
        Ok(u) if von_selbst(&p.wurzel) => u.clone(),
        _ => return haupt(p, daten, false),
    };
    let zu = Arc::new(Notify::new());
    if let Err(e) = bauen(p, daten.clone(), zu.clone()) {
        log::error!("Update-Fenster: {e}");
        return haupt(p, daten, false);
    }
    let p = p.clone();
    tauri::async_runtime::spawn(async move {
        let q = p.clone();
        let vorher = tauri::async_runtime::spawn(async move { vorher(&q, &u).await });
        let halt = vorher.inner().abort_handle();
        if warten(vorher, zu, NOTBREMSE).await {
            return neustarten(&p).await;
        }
        // Sonst würde noch eingebaut, während der Spieler schon im Hauptfenster ist. Laden geht weiter.
        halt.abort();
        if let Err(e) = haupt(&p, daten, true) {
            log::error!("Hauptfenster: {e}");
            p.griff.exit(1);
        }
        // Erst danach, sonst gäbe es kurz gar kein Fenster.
        if let Some(f) = p.griff.get_webview_window(UPDATE) {
            let _ = f.destroy();
        }
    });
    Ok(())
}

/// `true`: Das Update ist eingebaut, neu starten statt öffnen. Alles andere, auch ein Absturz der Arbeit oder ein
/// geschlossenes Fenster, führt zum Hauptfenster.
async fn warten<E>(
    arbeit: impl Future<Output = Result<Vorstart, E>>,
    zu: Arc<Notify>,
    hoechstens: Duration,
) -> bool {
    tokio::select! {
        r = arbeit => matches!(r, Ok(Vorstart::Neustart)),
        _ = zu.notified() => false,
        _ = tokio::time::sleep(hoechstens) => false,
    }
}

async fn vorher(p: &Arc<Programm>, u: &Arc<Selbstupdate>) -> Vorstart {
    let v = p.neues.vor_dem_start(p, u).await;
    log::info!("Update vor dem Start: {v:?}");
    if v == Vorstart::ZeitAbgelaufen {
        zeigen(&p.griff, &Stand::ZeitAbgelaufen);
    }
    if matches!(v, Vorstart::Fehler | Vorstart::ZeitAbgelaufen) {
        tokio::time::sleep(LESEN).await;
    }
    v
}

fn haupt(p: &Arc<Programm>, daten: Option<PathBuf>, geprueft: bool) -> tauri::Result<()> {
    fenster::haupt_bauen(&p.griff, daten)?;
    p.hauptfenster_da();
    p.neues.betreiben(p, geprueft);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn hauptfenster_kommt_immer() {
        let lang = Duration::from_secs(60);
        let kurz = Duration::from_millis(20);
        let zu = || Arc::new(Notify::new());
        for v in [Vorstart::Weiter, Vorstart::Fehler, Vorstart::ZeitAbgelaufen] {
            assert!(!warten(async { Ok::<_, ()>(v) }, zu(), lang).await);
        }
        assert!(warten(async { Ok::<_, ()>(Vorstart::Neustart) }, zu(), lang).await);
        // Absturz in der Arbeit
        let kaputt = tokio::spawn(async { panic!("Test") });
        assert!(!warten(kaputt, zu(), lang).await);
        // Fenster geschlossen
        let geschlossen = zu();
        geschlossen.notify_one();
        let ewig = std::future::pending::<Result<Vorstart, ()>>();
        assert!(!warten(ewig, geschlossen, lang).await);
        // Alles hängt
        let ewig = std::future::pending::<Result<Vorstart, ()>>();
        assert!(!warten(ewig, zu(), kurz).await);
    }
}
