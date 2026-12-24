use super::programm::datei;
use super::{blockierend, P};
use crate::fehler::R;
use crate::programm::Programm;
use salami_core::konto::Geheim;
use salami_core::Abbruch;
use salami_welten::{Arme, Aussehen, Sammlung, Skin, Skinquelle};
use serde::Deserialize;
use std::sync::Arc;
use uuid::Uuid;

/// Kennung und Token des Kontos; `None` heißt: das aktive. Verlässt das Programm nur Richtung Mojang.
async fn token(p: &Arc<Programm>, konto: Option<Uuid>) -> R<(String, Geheim)> {
    let app = p.app().await?;
    let s = app
        .konto(&Abbruch::new(), move |k, a| k.spielstart(konto, a))
        .await?;
    Ok((s.id.to_string(), Geheim::neu(s.token.offenlegen())))
}

#[tauri::command]
pub async fn skins_liste(p: P<'_>) -> R<Sammlung> {
    let s = p.skins.clone();
    blockierend(move || Ok(s.sammlung()?)).await
}

#[derive(Deserialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Quelle {
    Datei { datei: Uuid },
    Adresse { adresse: String },
    Spieler { spieler: String },
}

#[tauri::command]
pub async fn skin_hinzufuegen(
    p: P<'_>,
    quelle: Quelle,
    name: Option<String>,
    arme: Option<Arme>,
) -> R<Skin> {
    let quelle = match quelle {
        Quelle::Datei { datei: d } => Skinquelle::Datei(datei(&p, d)?),
        Quelle::Adresse { adresse } => Skinquelle::Adresse(adresse),
        Quelle::Spieler { spieler } => Skinquelle::Spieler(spieler),
    };
    let neu = p.skins.hinzufuegen(&quelle, name.as_deref(), arme);
    Ok(neu.await?)
}

#[tauri::command]
pub async fn skin_aendern(p: P<'_>, skin: String, name: String, arme: Arme) -> R<()> {
    let s = p.skins.clone();
    blockierend(move || Ok(s.aendern(&skin, &name, arme)?)).await
}

#[tauri::command]
pub async fn skin_loeschen(p: P<'_>, skin: String) -> R<()> {
    let s = p.skins.clone();
    blockierend(move || Ok(s.loeschen(&skin)?)).await
}

#[tauri::command]
pub async fn skin_tragen(p: P<'_>, skin: String) -> R<Aussehen> {
    let (_, token) = token(&p, None).await?;
    Ok(p.skins.tragen(&token, &skin).await?)
}

#[tauri::command]
pub async fn cape_waehlen(p: P<'_>, cape: Option<String>) -> R<Aussehen> {
    let (_, token) = token(&p, None).await?;
    Ok(p.skins.cape_waehlen(&token, cape.as_deref()).await?)
}

#[tauri::command]
pub async fn aussehen(p: P<'_>, konto: Option<Uuid>) -> R<Aussehen> {
    let (id, token) = token(&p, konto).await?;
    Ok(p.skins.aussehen(&token, &id).await?)
}
