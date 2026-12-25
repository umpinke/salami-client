//! Freunde, Chat und Anrufe

use super::programm::datei;
use super::{blockierend, spielordner, P};
use crate::fehler::{t, Fehler, R};
use crate::programm::{dateiname, Laufender, Programm};
use crate::rueckfrage::{als_pfad, ergebnis};
use crate::vorgang::ABSTAND;
use salami_daten::ordner::ordnername;
use salami_dienste::freunde::{Angefragt, Freundestand, Nachricht, Ticket};
use salami_dienste::medien::Melder;
use salami_welten::{screenshots, Arme};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Instant;
use uuid::Uuid;

type Stand = Freundestand<Fehler>;

#[tauri::command]
pub async fn freunde_stand(p: P<'_>) -> R<Stand> {
    let s = p.app().await?.salami.freunde_stand();
    Ok(s.mit_fehler(Fehler::from))
}

#[tauri::command]
pub async fn freunde_schalten(p: P<'_>, an: bool) -> R<Stand> {
    let s = p.app().await?.salami.freunde_schalten(an).await?;
    if !an {
        p.mikrofon.sperren();
    }
    Ok(s.mit_fehler(Fehler::from))
}

#[tauri::command]
pub async fn freunde_anrufe_schalten(p: P<'_>, an: bool) -> R<Stand> {
    let s = p.app().await?.salami.freunde_anrufe_schalten(an).await?;
    Ok(s.mit_fehler(Fehler::from))
}

#[tauri::command]
pub async fn freunde_verbinden(p: P<'_>) -> R<()> {
    Ok(p.app().await?.salami.freunde_verbinden()?)
}

#[tauri::command]
pub async fn freund_anfragen(p: P<'_>, name: String) -> R<Angefragt> {
    Ok(p.app().await?.salami.freund_anfragen(name).await?)
}

#[tauri::command]
pub async fn freund_annehmen(p: P<'_>, spieler: Uuid) -> R<()> {
    Ok(p.app().await?.salami.freund_annehmen(spieler).await?)
}

#[tauri::command]
pub async fn freund_ablehnen(p: P<'_>, spieler: Uuid) -> R<()> {
    Ok(p.app().await?.salami.freund_ablehnen(spieler).await?)
}

#[tauri::command]
pub async fn freund_entfernen(p: P<'_>, spieler: Uuid) -> R<()> {
    Ok(p.app().await?.salami.freund_entfernen(spieler).await?)
}

#[derive(Serialize)]
pub struct Fremdskin {
    skin: Option<String>,
    arme: Arme,
}

#[tauri::command]
pub async fn freund_skin(p: P<'_>, spieler: Uuid) -> R<Fremdskin> {
    let (skin, arme) = p.skins.fremder(spieler).await?;
    Ok(Fremdskin { skin, arme })
}

#[tauri::command]
pub async fn chat_lesen(p: P<'_>, spieler: Uuid) -> R<Vec<Nachricht>> {
    Ok(p.app().await?.salami.chat_lesen(spieler).await?)
}

#[tauri::command]
pub async fn chat_gelesen(p: P<'_>, spieler: Uuid) -> R<()> {
    Ok(p.app().await?.salami.chat_gelesen(spieler).await?)
}

#[tauri::command]
pub async fn chat_senden(p: P<'_>, spieler: Uuid, text: String) -> R<Nachricht> {
    Ok(p.app().await?.salami.chat_senden(spieler, text).await?)
}

#[derive(Deserialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Anhangquelle {
    Datei { datei: Uuid },
    Screenshot { profil: Uuid, name: String },
}

/// Meldet Bytes als `uebertragung`, den letzten Stand immer.
fn melder(p: &Arc<Programm>, vorgang: Uuid) -> Melder {
    let (p, zuletzt) = (p.clone(), Mutex::new(None::<Instant>));
    Arc::new(move |bytes, bytes_gesamt| {
        {
            let mut z = zuletzt.lock().unwrap_or_else(|e| e.into_inner());
            if bytes < bytes_gesamt && z.is_some_and(|z| z.elapsed() < ABSTAND) {
                return;
            }
            *z = Some(Instant::now());
        }
        let daten =
            serde_json::json!({ "vorgang": vorgang, "bytes": bytes, "bytes_gesamt": bytes_gesamt });
        p.senden("uebertragung", daten);
    })
}

#[tauri::command]
pub async fn chat_anhang_senden(
    p: P<'_>,
    spieler: Uuid,
    anhang: Anhangquelle,
    vorgang: Uuid,
) -> R<Nachricht> {
    let app = p.app().await?;
    let v = p.vorgang(vorgang)?;
    let pfad = match anhang {
        Anhangquelle::Datei { datei: d } => datei(&p, d)?,
        Anhangquelle::Screenshot { profil, name } => {
            let o = spielordner(&app, profil).await?;
            blockierend(move || Ok(screenshots::finden(&o, &name)?.pfad)).await?
        }
    };
    let (name, m) = (dateiname(&pfad), melder(&p, vorgang));
    let s = &app.salami;
    Ok(
        s.chat_anhang_senden(spieler, pfad, name, v.abbruch.clone(), m)
            .await?,
    )
}

#[tauri::command]
pub async fn chat_anhang_laden(p: P<'_>, anhang: String, vorgang: Uuid) -> R<()> {
    let app = p.app().await?;
    let v: Laufender = p.vorgang(vorgang)?;
    let m = melder(&p, vorgang);
    let r = app.salami.chat_anhang_laden(anhang, v.abbruch.clone(), m);
    r.await?;
    Ok(())
}

/// Der Absender bestimmt den Namen, die Endung bestimmt der Inhalt.
fn speichername(name: &str, pfad: &Path) -> (String, String) {
    let endung = pfad.extension().unwrap_or_default().to_string_lossy();
    let stamm = Path::new(name).file_stem().unwrap_or_default();
    let stamm = ordnername(&stamm.to_string_lossy());
    (format!("{stamm}.{endung}"), endung.into_owned())
}

#[tauri::command]
pub async fn chat_anhang_speichern(p: P<'_>, anhang: String, vorgang: Uuid) -> R<Option<String>> {
    let app = p.app().await?;
    let pfad = {
        let v = p.vorgang(vorgang)?;
        let m = melder(&p, vorgang);
        let r = app
            .salami
            .chat_anhang_laden(anhang.clone(), v.abbruch.clone(), m);
        r.await?
    };
    let (vorschlag, endung) = speichername(&app.salami.anhang_name(&anhang, &pfad), &pfad);
    let d = p
        .dateidialog(t("Anhang speichern", "Save attachment"))
        .set_file_name(vorschlag)
        .add_filter(endung.to_uppercase(), &[&endung]);
    let Some(ziel) = ergebnis(|s| d.save_file(s)).await.and_then(als_pfad) else {
        return Ok(None);
    };
    let ziel = super::mit_endung(ziel, &endung);
    let name = dateiname(&ziel);
    blockierend(move || {
        let bytes = std::fs::read(&pfad).map_err(|e| salami_core::Fehler::datei(&pfad, e))?;
        Ok(salami_core::datei::schreiben(&ziel, &bytes)?)
    })
    .await?;
    Ok(Some(name))
}

#[tauri::command]
pub async fn anruf_ticket(p: P<'_>) -> R<Ticket> {
    Ok(p.app().await?.salami.anruf_ticket().await?)
}

#[tauri::command]
pub async fn anruf_ablehnen(p: P<'_>, anruf: String) -> R<()> {
    Ok(p.app().await?.salami.anruf_ablehnen(anruf).await?)
}

#[tauri::command]
pub async fn anruf_mikrofon(p: P<'_>, anruf: Option<String>) -> R<()> {
    let Some(anruf) = anruf else {
        p.mikrofon.sperren();
        return Ok(());
    };
    let app = p.app().await?;
    app.salami.mikrofon_erlaubt(&anruf)?;
    p.mikrofon.erlauben();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn name_vom_absender_ist_harmlos() {
        let s = |n: &str| speichername(n, Path::new("/x/0a.png")).0;
        assert_eq!(s("Bild 1.jpg"), "Bild 1.png");
        for boese in [
            "rechnung.exe",
            "../../.bashrc",
            "C:\\x\\y.bat",
            "",
            "...",
            "a/b",
        ] {
            let n = s(boese);
            assert!(n.ends_with(".png") && n.len() > 4, "{boese}: {n}");
            assert!(
                !n.contains(['/', '\\', ':']) && !n.starts_with('.'),
                "{boese}: {n}"
            );
        }
    }
}
