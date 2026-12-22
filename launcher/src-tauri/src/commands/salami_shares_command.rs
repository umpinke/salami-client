//! Befehle zum Teilen von Profilen per Code (siehe `integrations::salami_shares`).

use crate::error::CommandError;
use crate::integrations::salami_shares::{self, OpenedShare, ShareContents};
use serde_json::Value;
use uuid::Uuid;

type CommandResult<T> = Result<T, CommandError>;

/// Wie viele Mods mitkommen und welche nicht.
#[tauri::command]
pub async fn salami_share_contents(profile_id: Uuid) -> CommandResult<ShareContents> {
    Ok(salami_shares::contents(profile_id).await?)
}

/// Neuer Code; `access`: `everyone`, `friends` oder `people` mit Minecraft-Namen.
#[tauri::command]
pub async fn salami_share_create(profile_id: Uuid, access: String, people: Vec<String>) -> CommandResult<Value> {
    Ok(salami_shares::create(profile_id, &access, &people).await?)
}

#[tauri::command]
pub async fn salami_share_list() -> CommandResult<Value> {
    Ok(salami_shares::list().await?)
}

#[tauri::command]
pub async fn salami_share_update(code: String, access: String, people: Vec<String>) -> CommandResult<Value> {
    Ok(salami_shares::update(&code, &access, &people).await?)
}

#[tauri::command]
pub async fn salami_share_delete(code: String) -> CommandResult<Value> {
    Ok(salami_shares::delete(&code).await?)
}

/// Code einlösen → Pack-Datei für die Import-Vorschau.
#[tauri::command]
pub async fn salami_share_open(code: String) -> CommandResult<OpenedShare> {
    Ok(salami_shares::open(&code).await?)
}
