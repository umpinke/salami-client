//! Befehle für Rust Beta (siehe `integrations::rust_beta`).

use crate::error::{AppError, CommandError};
use crate::integrations::rust_beta::{self, RustBetaStatus};
use crate::state::state_manager::State;
use tauri_plugin_opener::OpenerExt;

type CommandResult<T> = Result<T, CommandError>;

#[tauri::command]
pub async fn rust_beta_status() -> CommandResult<RustBetaStatus> {
    Ok(rust_beta::status())
}

/// Installiert/aktualisiert und bereitet vor, was fehlt, und startet Minecraft in Rust.
/// Den Fortschritt meldet das Event `rust_beta_progress`, Start und Ende `rust_beta_started`/`rust_beta_exited`.
#[tauri::command]
pub async fn rust_beta_play() -> CommandResult<()> {
    Ok(rust_beta::play().await?)
}

/// Ordner mit Welten und Einstellungen von Minecraft in Rust öffnen.
#[tauri::command]
pub async fn rust_beta_open_folder() -> CommandResult<()> {
    let dir = rust_beta::game_dir();
    std::fs::create_dir_all(&dir).map_err(AppError::Io)?;
    let state = State::get().await?;
    let app = state
        .event_state
        .app_handle()
        .ok_or_else(|| AppError::Other("Kein Fenster".into()))?;
    app.opener()
        .open_path(dir.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| AppError::Other(e.to_string()))?;
    Ok(())
}
