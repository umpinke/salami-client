//! Befehle für den Freunde-Reiter des Launchers (siehe `integrations::salami_friends`).
//! Antworten des Servers gehen unverändert als JSON an die Oberfläche.

use crate::error::CommandError;
use crate::integrations::salami_friends::{self, FriendsState};
use log::info;
use serde_json::Value;
use std::path::Path;

type CommandResult<T> = Result<T, CommandError>;

#[tauri::command]
pub async fn salami_friends_state() -> CommandResult<FriendsState> {
    Ok(salami_friends::state().await)
}

/// Freunde ein- oder ausschalten. Ein: anmelden und online gehen; aus: Verbindung trennen.
#[tauri::command]
pub async fn salami_friends_set_enabled(enabled: bool) -> CommandResult<FriendsState> {
    info!("Friends {}", if enabled { "enabled" } else { "disabled" });
    salami_friends::set_enabled(enabled)?;
    Ok(salami_friends::state().await)
}

/// Live-Verbindung neu aufbauen, z. B. nach einem Account-Wechsel.
#[tauri::command]
pub async fn salami_friends_reconnect() -> CommandResult<()> {
    if salami_friends::state().await.enabled {
        salami_friends::connect();
    }
    Ok(())
}

/// Freunde (mit Online-Status), offene Anfragen und Ungelesen-Zähler.
#[tauri::command]
pub async fn salami_friends_overview() -> CommandResult<Value> {
    Ok(salami_friends::overview().await?)
}

/// Freundesanfrage per Minecraft-Name.
#[tauri::command]
pub async fn salami_friends_request(name: String) -> CommandResult<Value> {
    Ok(salami_friends::request(&name).await?)
}

/// `action`: `accept`, `deny` (auch: eigene Anfrage zurückziehen) oder `remove`.
#[tauri::command]
pub async fn salami_friends_respond(action: String, uuid: String) -> CommandResult<Value> {
    Ok(salami_friends::respond(&action, &uuid).await?)
}

/// Verlauf mit einem Freund; setzt den Ungelesen-Zähler zurück.
#[tauri::command]
pub async fn salami_friends_messages(with: String) -> CommandResult<Value> {
    Ok(salami_friends::messages(&with).await?)
}

#[tauri::command]
pub async fn salami_friends_send(to: String, text: String) -> CommandResult<Value> {
    Ok(salami_friends::send(&to, &text).await?)
}

#[tauri::command]
pub async fn salami_friends_read(with: String) -> CommandResult<()> {
    salami_friends::mark_read(&with).await?;
    Ok(())
}

/// Bild oder Clip von der Festplatte an einen Freund schicken.
#[tauri::command]
pub async fn salami_friends_send_file(
    app: tauri::AppHandle,
    to: String,
    path: String,
) -> CommandResult<Value> {
    // Salami: nur eine Datei, die der Nutzer gewählt/hereingezogen hat oder die der Launcher ohnehin
    // anzeigt (Screenshots, Clips) – sonst nativ nachfragen, bevor sie den PC verlässt
    crate::utils::user_paths::require_readable_choice(
        &app,
        Path::new(&path),
        "Der Launcher soll diese Datei an einen Freund schicken (sie wird hochgeladen):\nThe launcher will send this file to a friend (it will be uploaded):",
    )
    .await?;
    Ok(salami_friends::send_file(&to, Path::new(&path)).await?)
}

/// Bild oder Clip aus einem Gespräch laden. → Pfad der Datei im Launcher-Ordner
#[tauri::command]
pub async fn salami_friends_media(id: String, mime: String) -> CommandResult<String> {
    Ok(salami_friends::media_file(&id, &mime).await?.display().to_string())
}

/// „Anrufe annehmen“ an oder aus (siehe `docs/CALLS.md`).
#[tauri::command]
pub async fn salami_friends_set_accept_calls(accept: bool) -> CommandResult<FriendsState> {
    info!("Friend calls {}", if accept { "accepted" } else { "not accepted" });
    salami_friends::set_accept_calls(accept)?;
    Ok(salami_friends::state().await)
}

/// Einmal-Ticket und Adresse für den Anruf-WebSocket: `{ ticket, url }`. Das Token bleibt im Backend.
#[tauri::command]
pub async fn salami_friends_call_ticket() -> CommandResult<Value> {
    Ok(salami_friends::call_ticket().await?)
}

/// Die Oberfläche meldet, ob sie telefonieren kann; davon hängt `calls=1` der Live-Verbindung ab.
#[tauri::command]
pub fn salami_friends_calls_capable(capable: bool) {
    salami_friends::set_calls_capable(capable);
}

/// Mikrofon-Freigabe für den angenommenen Anruf (Linux: ohne sie lehnt das Fenster jede Anfrage ab).
/// Absichtlich synchron, damit „an“ und „aus“ in der Reihenfolge des Aufrufs ankommen.
#[tauri::command]
pub fn salami_friends_call_mic(allowed: bool) {
    salami_friends::set_mic_allowed(allowed);
}

/// Klingelnden Anruf ablehnen.
#[tauri::command]
pub async fn salami_friends_call_decline(call_id: String) -> CommandResult<()> {
    salami_friends::call_decline(&call_id).await?;
    Ok(())
}
