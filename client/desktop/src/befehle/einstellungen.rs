use super::{blockierend, mischen, P};
use crate::fehler::R;
use crate::programm::still;
use salami_core::lader::{Laderart, Laderversion};
use salami_core::versionen::Versionsliste;
use salami_daten::einstellungen::Einstellungen;
use salami_daten::modell::Lader;
use serde_json::{Map, Value};

/// Ohne `custom_game_directory` und alles, was der Launcher selbst führt.
const FELDER: &[&str] = &[
    "auto_check_updates",
    "check_beta_channel",
    "concurrent_downloads",
    "concurrent_io_limit",
    "enable_discord_presence",
    "profile_grouping_criterion",
    "open_logs_after_starting",
    "hide_on_process_start",
    "global_memory_settings",
    "global_custom_jvm_args",
    "use_browser_based_login",
    "log_level",
    "salami_theme",
    "salami_look",
    "salami_app_sync",
    "salami_app_clips",
    "prefer_high_performance_gpu",
];
const BEFEHLE: (&str, &[&str]) = ("hooks", &["pre_launch", "wrapper", "post_exit"]);

#[tauri::command]
pub async fn einstellungen_lesen(p: P<'_>) -> R<Einstellungen> {
    let e = p.app().await?.einstellungen;
    blockierend(move || Ok(e.laden()?.werte)).await
}

#[tauri::command]
pub async fn einstellungen_aendern(p: P<'_>, aenderung: Map<String, Value>) -> R<Einstellungen> {
    let app = p.app().await?;
    let datei = app.einstellungen.clone();
    let neu = move |e: &Einstellungen| mischen(e, &aenderung, FELDER, BEFEHLE);
    neu(&datei.laden()?.werte)?;
    let werte = p
        .bestaetigt(|b| {
            let (datei, neu) = (datei.clone(), neu.clone());
            async move {
                let setzen = |e: &mut Einstellungen| {
                    if let Ok(n) = neu(e) {
                        *e = n;
                    }
                };
                Ok(datei.aendern(b.as_ref(), setzen)?)
            }
        })
        .await?;
    salami_app_kern::logbuch::stufe_setzen(&werte.log_level);
    if !werte.salami_app_sync || !werte.salami_app_clips {
        app.salami.clips_abbrechen();
    }
    app.salami.anstossen();
    p.senden("einstellungen_geaendert", ());
    Ok(werte)
}

#[tauri::command]
pub async fn minecraft_versionen(p: P<'_>) -> R<Versionsliste> {
    let kern = p.app().await?.kern(&still());
    Ok(kern.versionsliste().await?)
}

#[tauri::command]
pub async fn lader_versionen(p: P<'_>, lader: Lader, minecraft: String) -> R<Vec<Laderversion>> {
    let art = match lader {
        Lader::Vanilla => return Ok(vec![]),
        Lader::Fabric => Laderart::Fabric,
        Lader::Quilt => Laderart::Quilt,
        Lader::Forge => Laderart::Forge,
        Lader::NeoForge => Laderart::NeoForge,
    };
    let kern = p.app().await?.kern(&still());
    Ok(kern.lader_versionen(art, &minecraft).await?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn heikles_nur_ueber_eigene_wege() {
        let e = Einstellungen::default();
        let m = |a: Value| mischen(&e, a.as_object().unwrap(), FELDER, BEFEHLE);
        let neu = m(json!({"hooks": {"wrapper": "gamemoderun"}, "salami_theme": true})).unwrap();
        assert_eq!(neu.hooks.wrapper.as_deref(), Some("gamemoderun"));
        assert_eq!(neu.salami_theme, Some(true));
        assert!(!neu.risiken().is_empty(), "verlangt die native Rückfrage");
        for boese in [
            json!({"custom_game_directory": "/x"}),
            json!({"is_experimental": true}),
            json!({"hooks": {"anderes": "x"}}),
            json!({"concurrent_downloads": "viele"}),
        ] {
            assert!(m(boese.clone()).is_err(), "{boese}");
        }
    }
}
