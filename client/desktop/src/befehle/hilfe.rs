//! Protokolle, „Log für Hilfe“, Aufräumen und die Ordner des Launchers.

use super::spiel::STUECK;
use super::{blockierend, P};
use crate::bild::ordner_oeffnen;
use crate::fehler::{t, Fehler, R};
use crate::programm::{dateiname, Programm};
use crate::rueckfrage::{als_pfad, ergebnis};
use salami_app_kern::aufraeumen::Menge;
use salami_app_kern::{logbuch, Aufraeumart, Posten, Protokolldatei};
use salami_core::abschnitt::{self, Abschnitt};
use serde::Deserialize;
use std::fs;
use std::io::ErrorKind;
use std::path::PathBuf;
use tauri_plugin_clipboard_manager::ClipboardExt;
use uuid::Uuid;

#[tauri::command]
pub async fn protokolle_liste(p: P<'_>, profil: Uuid) -> R<Vec<Protokolldatei>> {
    Ok(p.app().await?.protokolle(profil).await?)
}

#[tauri::command]
pub async fn protokoll_lesen(
    p: P<'_>,
    profil: Uuid,
    datei: String,
    marke: i64,
    menge: usize,
) -> R<Abschnitt> {
    let app = p.app().await?;
    let menge = menge.min(STUECK);
    Ok(app
        .protokolldatei_lesen(profil, datei, marke, menge)
        .await?)
}

#[tauri::command]
pub async fn protokoll_hochladen(p: P<'_>, profil: Uuid, datei: String) -> R<String> {
    Ok(p.app().await?.datei_hochladen(profil, datei).await?)
}

#[tauri::command]
pub async fn protokoll_ordner_oeffnen(p: P<'_>, profil: Uuid, datei: String) -> R<()> {
    let (mut pfad, _) = p.app().await?.protokollpfad(profil, datei).await?;
    pfad.pop();
    blockierend(move || ordner_oeffnen(pfad)).await
}

/// Geht auch, wenn sich die Daten nicht öffnen lassen; gerade dann wird es gebraucht.
#[tauri::command]
pub async fn launcher_protokoll(p: P<'_>, marke: i64, menge: usize) -> R<Abschnitt> {
    let pfad = logbuch::pfad(&p.wurzel);
    blockierend(
        move || match abschnitt::lesen(&pfad, marke, menge.min(STUECK), true) {
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(Abschnitt::default()),
            r => r.map_err(Fehler::system),
        },
    )
    .await
}

#[tauri::command]
pub async fn fehler_melden(text: String) -> R<()> {
    let text: String = text.chars().take(8000).collect();
    log::error!("Oberfläche: {text}");
    Ok(())
}

async fn hilfetext(p: &std::sync::Arc<Programm>, lauf: Option<String>) -> R<String> {
    let app = p.app().await.ok();
    let wurzel = p.wurzel.clone();
    let kopf = format!(
        "Version: {}{}",
        env!("CARGO_PKG_VERSION"),
        if cfg!(debug_assertions) {
            " (Entwicklung)"
        } else {
            ""
        }
    );
    blockierend(move || {
        let text = salami_app_kern::hilfetext(&wurzel, app.as_ref(), lauf.as_deref(), &kopf)?;
        Ok(text)
    })
    .await
}

#[tauri::command]
pub async fn hilfe_speichern(p: P<'_>, lauf: Option<String>) -> R<Option<String>> {
    let text = hilfetext(&p, lauf).await?;
    let d = p
        .dateidialog(t("Log für Hilfe speichern", "Save log for help"))
        .set_file_name("salami-hilfe.txt")
        .add_filter("Text", &["txt"]);
    let Some(ziel) = ergebnis(|s| d.save_file(s)).await.and_then(als_pfad) else {
        return Ok(None);
    };
    // Nicht jeder Dialog hängt die Endung selbst an.
    let ziel = match ziel.extension() {
        Some(e) if e.eq_ignore_ascii_case("txt") => ziel,
        _ => PathBuf::from(format!("{}.txt", ziel.display())),
    };
    let name = dateiname(&ziel);
    blockierend(move || Ok(salami_core::datei::schreiben(&ziel, text.as_bytes())?)).await?;
    Ok(Some(name))
}

#[tauri::command]
pub async fn hilfe_kopieren(p: P<'_>, lauf: Option<String>) -> R<usize> {
    let text = hilfetext(&p, lauf).await?;
    let zeichen = text.chars().count();
    let ablage = p.griff.clipboard();
    ablage.write_text(text).map_err(Fehler::system)?;
    Ok(zeichen)
}

#[tauri::command]
pub async fn aufraeumen_pruefen(p: P<'_>) -> R<Vec<Posten>> {
    Ok(p.app().await?.aufraeumen_pruefen().await?)
}

#[tauri::command]
pub async fn aufraeumen(p: P<'_>, arten: Vec<Aufraeumart>) -> R<Menge> {
    p.ruhe().await?;
    let app = p.app().await?;
    p.java_anhalten();
    let frei = app.aufraeumen(arten).await?;
    p.senden("laeufe_geaendert", ());
    Ok(frei)
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Launcherordner {
    Daten,
    Spieldaten,
    Protokolle,
    /// Gelöschte Welten, Screenshots und Pakete; Profile haben ihren eigenen Papierkorb.
    Papierkorb,
}

#[tauri::command]
pub async fn launcher_ordner_oeffnen(p: P<'_>, ordner: Launcherordner) -> R<()> {
    let ziel = match ordner {
        Launcherordner::Daten => p.wurzel.clone(),
        Launcherordner::Protokolle => p.wurzel.join("logs"),
        Launcherordner::Papierkorb => p.app().await?.papierkorb(),
        Launcherordner::Spieldaten => {
            let app = p.app().await?;
            let verlegt = app.einstellungen.laden()?.werte.custom_game_directory;
            verlegt.unwrap_or_else(|| p.wurzel.clone())
        }
    };
    blockierend(move || {
        // Nie den verlegten Ordner anlegen: Fehlt er, ist vielleicht nur der Datenträger nicht da.
        if let Launcherordner::Protokolle | Launcherordner::Papierkorb = ordner {
            let _ = fs::create_dir_all(&ziel);
        }
        ordner_oeffnen(ziel)
    })
    .await
}
