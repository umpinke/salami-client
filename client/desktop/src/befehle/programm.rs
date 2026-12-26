use super::{blockierend, P};
use crate::aussen::netzpfad;
use crate::bild;
use crate::fehler::{sprache, sprache_setzen as sprache_merken, t, Fehler, R};
use crate::fenster::{self, Datei, Zustand};
use crate::programm::{dateiname, Aussen, Offen, Programm};
use crate::rueckfrage::{als_pfad, ergebnis};
use salami_app_kern::Dateiart;
use salami_core::Sprache;
use salami_daten::einstellungen::Einstellungsdatei;
use salami_daten::uebernahme::Bericht;
use salami_daten::{Daten, Datenordner};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::WebviewWindow;
use tauri_plugin_clipboard_manager::ClipboardExt;
use uuid::Uuid;

#[derive(Serialize)]
pub struct Programmstart {
    version: &'static str,
    system: &'static str,
    entwicklung: bool,
    sprache: &'static str,
    arbeitsspeicher: u32,
    curseforge: bool,
    anmeldung_moeglich: bool,
    uebernahme: Bericht,
    neue_konten: usize,
    fehler: Vec<Fehler>,
    kaputte_einstellungen: Option<PathBuf>,
    kaputte_konten: Vec<PathBuf>,
}

fn startbericht(o: Offen) -> Programmstart {
    let plattformen = salami_inhalte::Adressen::default();
    let b = &o.oeffnung;
    Programmstart {
        version: env!("CARGO_PKG_VERSION"),
        system: std::env::consts::OS,
        entwicklung: cfg!(debug_assertions),
        sprache: match sprache() {
            Sprache::Deutsch => "de",
            Sprache::Englisch => "en",
        },
        arbeitsspeicher: salami_app_kern::arbeitsspeicher(),
        curseforge: plattformen.curseforge_schluessel.is_some(),
        anmeldung_moeglich: salami_auth::Einstellungen::vom_bau().client_id.is_some(),
        uebernahme: b.uebernahme.clone(),
        neue_konten: b.konten,
        fehler: b.fehler.iter().cloned().map(Into::into).collect(),
        kaputte_einstellungen: b.kaputte_einstellungen.clone(),
        kaputte_konten: o.app.konten.beiseitegelegte_dateien(),
    }
}

#[tauri::command]
pub async fn programm_start(p: P<'_>) -> R<Programmstart> {
    p.geoeffnet().await.map(startbericht)
}

#[tauri::command]
pub async fn programm_erneut_oeffnen(p: P<'_>) -> R<Programmstart> {
    p.ruhe().await?;
    p.neu_oeffnen().await.map(startbericht)
}

/// Unabhängig vom geöffneten Kern, denn gebraucht wird sie auch, wenn der sich nicht öffnen lässt.
fn einstellungsdatei(p: &Programm) -> Einstellungsdatei {
    Einstellungsdatei::neu(&p.wurzel, Some(salami_app_kern::arbeitsspeicher()))
}

#[derive(Serialize)]
pub struct Zurueckgesetzt {
    programm: Programmstart,
    /// So viele Profile kamen aus der letzten Sicherung zurück; fehlt ohne Sicherung.
    profile: Option<usize>,
}

/// Legt die kaputte Datenbank beiseite und lädt gleich die letzte Sicherung, mit einer einzigen Rückfrage.
#[tauri::command]
pub async fn datenbank_zuruecksetzen(p: P<'_>) -> R<Zurueckgesetzt> {
    // Eine gesunde Datenbank setzt niemand zurück.
    match p.geoeffnet().await {
        Ok(o) => {
            return Ok(Zurueckgesetzt {
                programm: startbericht(o),
                profile: None,
            })
        }
        Err(f) if f.code == "datenbank_kaputt" => {}
        Err(f) => return Err(f),
    }
    let ja = p
        .fragen(
            t("Letzte Sicherung laden?", "Load the latest backup?"),
            t(
                "Die beschädigte Datei wird beiseitegelegt. Deine Profile kommen aus der letzten Sicherung zurück, wenn es eine gibt. Welten und Mods bleiben in ihren Ordnern.",
                "The damaged file is set aside. Your profiles come back from the latest backup, if there is one. Worlds and mods stay in their folders.",
            ),
            t("Sicherung laden", "Load backup"),
        )
        .await?;
    if !ja {
        return Err(Fehler::abgelehnt(vec![]));
    }
    let mut zu = p.ruhig().await?;
    // Während der Frage kann ein anderer Weg sie geöffnet haben.
    if !matches!(&*zu, Some(Ok(_))) {
        let (datei, wurzel) = (einstellungsdatei(&p), p.wurzel.clone());
        blockierend(move || {
            let verlegt = datei.laden()?.werte.custom_game_directory;
            Daten::zuruecksetzen(Datenordner::neu(wurzel, verlegt.as_deref())?)?;
            Ok(())
        })
        .await?;
        *zu = None;
    }
    drop(zu);
    let o = p.geoeffnet().await?;
    let app = o.app.clone();
    let mut programm = startbericht(o);
    let mut profile = None;
    // Ab hier ist der Launcher wieder offen. Scheitert es, geht es später in den Einstellungen.
    match app.lesen(|d| d.neueste_sicherung_laden()).await {
        Ok(w) => profile = w.map(|w| w.profile),
        Err(f) => programm.fehler.push(f.into()),
    }
    Ok(Zurueckgesetzt { programm, profile })
}

#[tauri::command]
pub async fn spieldaten_verlegen(p: P<'_>, vorgabe: bool) -> R<Option<Programmstart>> {
    p.ruhe().await?;
    let ziel = if vorgabe {
        None
    } else {
        let titel = t("Ordner für die Spieldaten", "Folder for the game data");
        match p.ordner_waehlen(titel).await {
            Some(o) => Some(o),
            None => return Ok(None),
        }
    };
    p.bestaetigt(|b| {
        let (datei, ziel, p) = (einstellungsdatei(&p), ziel.clone(), &p);
        async move {
            // Seit der Ordnerwahl kann ein Spiel gestartet sein. Bis alles zu ist, kommt keins mehr dazu.
            let laeuft = |_| salami_app_kern::Fehler::SpielLaeuft;
            let mut zu = p.ruhig().await.map_err(laeuft)?;
            datei.aendern(b.as_ref(), |e| e.custom_game_directory = ziel)?;
            Programm::schliessen_in(&mut zu, p.stick.is_some()).await;
            Ok(())
        }
    })
    .await?;
    let o = p.geoeffnet().await?;
    for e in ["profile_geaendert", "einstellungen_geaendert"] {
        p.senden(e, ());
    }
    Ok(Some(startbericht(o)))
}

#[tauri::command]
pub async fn sprache_setzen(sprache: String) -> R<()> {
    match sprache.as_str() {
        "de" => sprache_merken(Sprache::Deutsch),
        "en" => sprache_merken(Sprache::Englisch),
        _ => return Err(Fehler::eingabe(sprache)),
    }
    Ok(())
}

#[tauri::command]
pub async fn vorgang_abbrechen(p: P<'_>, vorgang: Uuid) -> R<()> {
    p.vorgaenge.abbrechen(vorgang);
    Ok(())
}

fn sicherer_link(url: &str) -> R<url::Url> {
    let u = url::Url::parse(url).ok();
    u.filter(|u| u.scheme() == "https" && u.username().is_empty() && u.password().is_none())
        .ok_or_else(|| Fehler::eingabe("Link"))
}

#[tauri::command]
pub async fn link_oeffnen(url: String) -> R<()> {
    let url = sicherer_link(&url)?;
    blockierend(move || crate::vomstick::browser(url.as_str()).map_err(Fehler::system)).await
}

#[tauri::command]
pub async fn text_kopieren(p: P<'_>, text: String) -> R<()> {
    p.griff.clipboard().write_text(text).map_err(Fehler::system)
}

#[derive(Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Zweck {
    Modpack,
    Inhalt,
    Welt,
    Weltordner,
    Skin,
    Bild,
    Launcherordner,
    Cape,
    /// Bild oder Clip für einen Freund
    Chat,
}

#[tauri::command]
pub async fn datei_waehlen(p: P<'_>, zweck: Zweck) -> R<Vec<Datei>> {
    let (titel, art, endungen): (_, _, &[&str]) = match zweck {
        Zweck::Modpack => (
            t("Modpack öffnen", "Open modpack"),
            "Modpack",
            &["salamipack", "noriskpack", "mrpack", "zip"],
        ),
        Zweck::Inhalt => (
            t("Dateien hinzufügen", "Add files"),
            "Mods, Packs",
            &["jar", "zip"],
        ),
        Zweck::Welt => (t("Welt importieren", "Import world"), "ZIP", &["zip"]),
        Zweck::Skin => (t("Skin auswählen", "Choose skin"), "PNG", &["png"]),
        Zweck::Bild => (
            t("Bild auswählen", "Choose picture"),
            "PNG, JPG, GIF, WebP",
            &["png", "jpg", "jpeg", "gif", "webp"],
        ),
        Zweck::Cape => (t("Cape auswählen", "Choose cape"), "PNG", &["png"]),
        Zweck::Chat => (
            t("Bild oder Clip senden", "Send picture or clip"),
            "PNG, JPG, WebP, MP4, WebM",
            &["png", "jpg", "jpeg", "webp", "mp4", "webm"],
        ),
        Zweck::Weltordner => (t("Weltordner auswählen", "Choose world folder"), "", &[]),
        Zweck::Launcherordner => (
            t(
                "Ordner des anderen Launchers",
                "Folder of the other launcher",
            ),
            "",
            &[],
        ),
    };
    let ordner = endungen.is_empty();
    let d = p.dateidialog(titel);
    let gewaehlt = if ordner {
        ergebnis(|s| d.pick_folder(s)).await.map(|o| vec![o])
    } else {
        let d = d.add_filter(art, endungen);
        match zweck {
            Zweck::Inhalt => ergebnis(|s| d.pick_files(s)).await,
            _ => ergebnis(|s| d.pick_file(s)).await.map(|f| vec![f]),
        }
    };
    let gewaehlt = gewaehlt.unwrap_or_default().into_iter();
    let pfade = gewaehlt.filter_map(als_pfad).filter(|p| !netzpfad(p));
    let (programm, pfade) = (p.inner().clone(), pfade.collect::<Vec<_>>());
    blockierend(move || {
        let eintrag = |pfad| fenster::merken(&programm, pfad);
        Ok(pfade.into_iter().map(eintrag).collect())
    })
    .await
}

/// Kopiertes Bild als PNG im eigenen Ordner; `None`: In der Zwischenablage liegt keins.
#[tauri::command]
pub async fn zwischenablage_bild(p: P<'_>) -> R<Option<Datei>> {
    let ordner = p.app().await?.daten.ordner.meta.join("zwischenablage");
    let programm = p.inner().clone();
    blockierend(move || {
        let Ok(b) = programm.griff.clipboard().read_image() else {
            return Ok(None);
        };
        let name = chrono::Local::now().format("Bild %Y-%m-%d %H.%M.%S%.3f.png");
        let ziel = ordner.join(name.to_string());
        salami_welten::screenshots::rohes_ablegen(&ziel, b.rgba(), b.width(), b.height())?;
        Ok(Some(fenster::merken(&programm, ziel)))
    })
    .await
}

#[derive(Serialize)]
pub struct Uebernommen {
    datei: Uuid,
    name: String,
    art: Dateiart,
    welt: Option<String>,
    fehler: Option<Fehler>,
}

#[tauri::command]
pub async fn dateien_uebernehmen(
    p: P<'_>,
    profil: Uuid,
    dateien: Vec<Uuid>,
    vorgang: Uuid,
) -> R<Vec<Uebernommen>> {
    if dateien.len() > fenster::ABGELEGT_HOECHSTENS {
        return Err(Fehler::eingabe(t("Zu viele Dateien", "Too many files")));
    }
    let pfade = dateien
        .iter()
        .map(|d| datei(&p, *d))
        .collect::<R<Vec<_>>>()?;
    let namen: Vec<String> = pfade.iter().map(|p| dateiname(p)).collect();
    let v = p.vorgang(vorgang)?;
    let app = p.app().await?;
    let l = app
        .dateien_uebernehmen(profil, pfade, &v, v.bytes())
        .await?;
    p.senden("inhalte_geaendert", serde_json::json!({ "profil": profil }));
    let zeile = |((datei, name), u): ((Uuid, String), salami_app_kern::Uebernommen)| Uebernommen {
        datei,
        name,
        art: u.art,
        welt: u.welt,
        fehler: u.fehler.map(Into::into),
    };
    Ok(dateien.into_iter().zip(namen).zip(l).map(zeile).collect())
}

/// Eigenes Hintergrundbild des Launchers
#[derive(Serialize)]
pub struct Hintergrund {
    fassung: String,
}

#[tauri::command]
pub async fn hintergrund_lesen(p: P<'_>) -> R<Option<Hintergrund>> {
    let wurzel = p.wurzel.clone();
    blockierend(move || Ok(bild::hintergrund(&wurzel).map(|(fassung, _)| Hintergrund { fassung })))
        .await
}

#[tauri::command]
pub async fn hintergrund_setzen(p: P<'_>, datei: Option<Uuid>) -> R<Option<Hintergrund>> {
    let quelle = datei.map(|d| self::datei(&p, d)).transpose()?;
    let wurzel = p.wurzel.clone();
    blockierend(move || {
        let fassung = bild::hintergrund_setzen(&wurzel, quelle.as_deref())?;
        Ok(fassung.map(|fassung| Hintergrund { fassung }))
    })
    .await
}

#[tauri::command]
pub async fn aussen_abholen(p: P<'_>) -> R<Vec<Aussen>> {
    Ok(Programm::aussen_abholen(&p))
}

#[tauri::command]
pub async fn fenster_zustand(window: WebviewWindow) -> R<Zustand> {
    Ok(fenster::zustand(&window))
}

#[tauri::command]
pub async fn fenster_minimieren(window: WebviewWindow) -> R<()> {
    window.minimize().map_err(Fehler::system)
}

/// Für die Titelleiste neben einem offenen Dialog, wo `data-tauri-drag-region` nicht greift.
#[tauri::command]
pub async fn fenster_ziehen(window: WebviewWindow) -> R<()> {
    window.start_dragging().map_err(Fehler::system)
}

#[tauri::command]
pub async fn fenster_maximieren(window: WebviewWindow) -> R<()> {
    match window.is_maximized() {
        Ok(true) => window.unmaximize(),
        _ => window.maximize(),
    }
    .map_err(Fehler::system)
}

#[tauri::command]
pub async fn fenster_schliessen(window: WebviewWindow, sofort: bool) -> R<()> {
    // `close` fragt erst nach, wenn noch etwas läuft.
    if sofort {
        window.destroy()
    } else {
        window.close()
    }
    .map_err(Fehler::system)
}

#[tauri::command]
pub async fn fenster_zoom(window: WebviewWindow, faktor: f64) -> R<()> {
    if !faktor.is_finite() {
        return Err(Fehler::eingabe("Zoom"));
    }
    window
        .set_zoom(crate::fenster::zoom(&window, faktor))
        .map_err(Fehler::system)
}

/// Für andere Befehle: die Datei zu einer Kennung
pub fn datei(p: &Arc<Programm>, marke: Uuid) -> R<PathBuf> {
    p.dateien.holen(marke)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nur_https() {
        assert!(sicherer_link("https://modrinth.com/mod/sodium").is_ok());
        for boese in [
            "http://modrinth.com",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "https://modrinth.com@boese.de/",
            "ms-settings:",
            "/bin/sh",
            "",
        ] {
            assert!(sicherer_link(boese).is_err(), "{boese}");
        }
    }
}
