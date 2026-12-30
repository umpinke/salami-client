//! Handy-App, Quests und Online-Zahl

use super::P;
use crate::fehler::{Fehler, R};
use salami_dienste::app::{Appstand, Geraet, Kopplung};
use salami_dienste::quests::Queststand;

#[tauri::command]
pub async fn app_stand(p: P<'_>) -> R<Appstand> {
    Ok(p.app().await?.salami.app_stand())
}

#[tauri::command]
pub async fn app_koppeln(p: P<'_>) -> R<Kopplung> {
    Ok(p.app().await?.salami.app_koppeln().await?)
}

#[tauri::command]
pub async fn app_koppeln_beenden(p: P<'_>) -> R<()> {
    p.app().await?.salami.app_koppeln_beenden();
    Ok(())
}

#[tauri::command]
pub async fn app_geraete(p: P<'_>) -> R<Vec<Geraet>> {
    Ok(p.app().await?.salami.app_geraete().await?)
}

#[tauri::command]
pub async fn app_geraet_trennen(p: P<'_>, geraet: String) -> R<()> {
    Ok(p.app().await?.salami.app_geraet_trennen(geraet).await?)
}

#[tauri::command]
pub async fn app_alles_loeschen(p: P<'_>) -> R<()> {
    Ok(p.app().await?.salami.app_alles_loeschen().await?)
}

#[tauri::command]
pub async fn quests_lesen(p: P<'_>, neu: bool) -> R<Queststand<Fehler>> {
    let q = p.app().await?.salami.quests_lesen(neu).await?;
    Ok(q.mit_fehler(Fehler::from))
}

#[tauri::command]
pub async fn quests_schalten(p: P<'_>, an: bool) -> R<()> {
    Ok(p.app().await?.salami.quests_schalten(an).await?)
}

#[tauri::command]
pub async fn quest_abholen(p: P<'_>, quest: String) -> R<Queststand<Fehler>> {
    let q = p.app().await?.salami.quest_abholen(quest).await?;
    Ok(q.mit_fehler(Fehler::from))
}

#[tauri::command]
pub async fn shopteil_kaufen(
    p: P<'_>,
    teil: String,
    id: String,
    preis: u32,
) -> R<Queststand<Fehler>> {
    let app = p.app().await?;
    let q = app.salami.shopteil_kaufen(teil, id, preis).await?;
    Ok(q.mit_fehler(Fehler::from))
}

#[tauri::command]
pub async fn online_zahl(p: P<'_>) -> R<Option<u32>> {
    Ok(p.app().await?.salami.online_zahl())
}
