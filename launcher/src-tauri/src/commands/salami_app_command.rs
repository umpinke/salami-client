//! Befehle für die Kopplung mit der Salami-App fürs Handy (siehe `integrations::salami_app`).

use crate::error::{AppError, CommandError};
use crate::integrations::salami_app::{self, AppStatus, DeviceList, PairCode, QuestBoard, QuestOverview};
use crate::integrations::salami_capes;
use crate::state::state_manager::State;
use log::info;
use uuid::Uuid;

type CommandResult<T> = Result<T, CommandError>;

/// Aktives Minecraft-Konto – Kopplung und Geräte gehören immer zu einem Konto.
async fn active_account() -> Result<(Uuid, String), AppError> {
    let state = State::get().await?;
    let account = state
        .minecraft_account_manager_v2
        .get_active_account()
        .await?
        .ok_or_else(|| AppError::Other("Bitte im Launcher mit einem Minecraft-Konto anmelden".into()))?;
    Ok((account.id, account.username))
}

#[tauri::command]
pub async fn salami_app_status() -> CommandResult<AppStatus> {
    Ok(salami_app::status().await)
}

/// Neuer Kopplungscode (6 Ziffern, 10 min) samt QR-Code. Salami: Hochgeladen wird erst, wenn
/// die Geräteliste (`salami_app_devices`, das Fenster fragt sie alle paar Sekunden ab) das erste
/// gekoppelte Handy zeigt – dann holt der Launcher alles nach.
#[tauri::command]
pub async fn salami_app_pair_code() -> CommandResult<PairCode> {
    let (account, name) = active_account().await?;
    let code = salami_app::pair_code(account).await?;
    info!("[Salami-App] pairing code created for {}", name);
    Ok(code)
}

#[tauri::command]
pub async fn salami_app_devices() -> CommandResult<DeviceList> {
    let (account, _) = active_account().await?;
    Ok(salami_app::devices(account).await?)
}

#[tauri::command]
pub async fn salami_app_remove_device(id: String) -> CommandResult<()> {
    let (account, _) = active_account().await?;
    salami_app::remove_device(account, &id).await?;
    info!("[Salami-App] device removed");
    Ok(())
}

/// Alle Handys und alle anderen PCs vom aktiven Konto abmelden.
#[tauri::command]
pub async fn salami_app_sign_out_everywhere() -> CommandResult<()> {
    let (account, _) = active_account().await?;
    salami_app::sign_out_everywhere(account).await?;
    info!("[Salami-App] signed out everywhere else");
    Ok(())
}

/// „Daten löschen“: alles auf dem Sync-Server löschen und den Sync ausschalten, damit nicht
/// gleich wieder Daten entstehen. → Anzahl der Konten, deren Daten gelöscht wurden
#[tauri::command]
pub async fn salami_app_delete_data() -> CommandResult<usize> {
    let active = active_account().await.ok().map(|(id, _)| id);
    let deleted = salami_app::delete_all_data(active).await?;
    let state = State::get().await?;
    let mut config = state.config_manager.get_config().await;
    if config.salami_app_sync {
        config.salami_app_sync = false;
        state.config_manager.set_config(config).await?;
    }
    Ok(deleted)
}

/// Special Quests (z. B. Weihnachten) fürs aktive Konto. Ohne gekoppeltes Handy fragt der
/// Launcher den Sync-Server nicht, sondern zählt die Spielzeit selbst.
#[tauri::command]
pub async fn salami_quests() -> CommandResult<QuestOverview> {
    let (account, _) = active_account().await?;
    let owned = salami_capes::rewards(account).await.ok().map(|r| r.rewards);
    Ok(salami_app::special_quests(account, owned).await)
}

/// Special Quest abholen. `upload`: der Spieler hat zugestimmt, dass seine Spielzeit im Zeitraum
/// dafür an den Sync-Server geht (nötig ohne gekoppeltes Handy).
#[tauri::command]
pub async fn salami_quest_claim(id: String, upload: bool) -> CommandResult<QuestOverview> {
    let (account, name) = active_account().await?;
    salami_app::claim_special_quest(account, &id, upload).await?;
    info!("[Salami-App] quest {} claimed for {}", id, name);
    let owned = salami_capes::rewards(account).await.ok().map(|r| r.rewards);
    Ok(salami_app::special_quests(account, owned).await)
}

/// Alle Quests (täglich, wöchentlich, Erfolge, Special) mit Punkten und Stufe – dieselben wie in der App.
#[tauri::command]
pub async fn salami_quest_board() -> CommandResult<QuestBoard> {
    let (account, _) = active_account().await?;
    Ok(salami_app::quest_board(account).await?)
}

/// Quests im Launcher ein- oder ausschalten. Ein: der Spieler hat zugestimmt, dass seine Spielzeit
/// auch ohne Handy an den Salami-Server geht.
#[tauri::command]
pub async fn salami_quest_board_enable(enabled: bool) -> CommandResult<QuestBoard> {
    let (account, _) = active_account().await?;
    Ok(salami_app::set_quests_enabled(account, enabled).await?)
}

#[tauri::command]
pub async fn salami_quest_board_claim(id: String) -> CommandResult<QuestBoard> {
    let (account, _) = active_account().await?;
    Ok(salami_app::claim_quest(account, &id).await?)
}
