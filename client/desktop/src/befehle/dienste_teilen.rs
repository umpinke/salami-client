//! Profile über einen Code teilen

use super::modpacks::{ansicht, Paket};
use super::P;
use crate::fehler::R;
use salami_app_kern::Teilumfang;
use salami_dienste::teilen::{Codeliste, Freigabe, Teilcode};
use salami_dienste::Spieler;
use serde::Serialize;
use uuid::Uuid;

#[tauri::command]
pub async fn teilen_vorschau(p: P<'_>, profil: Uuid) -> R<Teilumfang> {
    Ok(p.app().await?.teilen_vorschau(profil).await?)
}

#[tauri::command]
pub async fn teilen_erstellen(
    p: P<'_>,
    profil: Uuid,
    name: String,
    freigabe: Freigabe,
) -> R<Teilcode> {
    let app = p.app().await?;
    Ok(app.teilen_erstellen(profil, name, freigabe).await?)
}

#[tauri::command]
pub async fn teilen_liste(p: P<'_>) -> R<Codeliste> {
    Ok(p.app().await?.salami.teilen_liste().await?)
}

#[tauri::command]
pub async fn teilen_aendern(p: P<'_>, code: String, freigabe: Freigabe) -> R<Teilcode> {
    Ok(p.app().await?.salami.teilen_aendern(code, freigabe).await?)
}

#[tauri::command]
pub async fn teilen_loeschen(p: P<'_>, code: String) -> R<()> {
    Ok(p.app().await?.salami.teilen_loeschen(code).await?)
}

#[derive(Serialize)]
pub struct GeteiltesProfil {
    von: Spieler,
    paket: Paket,
}

#[tauri::command]
pub async fn teilen_einloesen(p: P<'_>, code: String, vorgang: Uuid) -> R<GeteiltesProfil> {
    let v = p.vorgang(vorgang)?;
    let (von, m) = p.app().await?.teilen_einloesen(code, &v).await?;
    Ok(GeteiltesProfil {
        von,
        paket: ansicht(&p, m),
    })
}
