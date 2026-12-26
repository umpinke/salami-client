use super::P;
use crate::fehler::{Fehler, R};
use crate::update::{Beschaeftigt, Kanalstand, Modstand};
use salami_neues::discord::Zustand;
use salami_neues::update::Neuigkeiten;
use salami_neues::Stand;

#[tauri::command]
pub async fn update_stand(p: P<'_>) -> R<Stand<Fehler>> {
    Ok(p.neues.stand())
}

#[tauri::command]
pub async fn update_suchen(p: P<'_>) -> R<Stand<Fehler>> {
    p.neues.suchen(&p).await;
    Ok(p.neues.stand())
}

#[tauri::command]
pub async fn update_installieren(p: P<'_>) -> R<()> {
    p.neues.installieren(&p).await
}

#[tauri::command]
pub async fn beschaeftigt_melden(p: P<'_>, grund: Option<Beschaeftigt>) -> R<()> {
    p.neues.beschaeftigt.setzen(grund);
    // Der Knopf im Update-Fenster wartet nicht auf den nächsten Takt.
    if let Ok(u) = &p.neues.update {
        u.nachsehen().await;
    }
    Ok(())
}

#[tauri::command]
pub async fn update_neuigkeiten(p: P<'_>) -> R<Option<Neuigkeiten>> {
    Ok(p.neues.neuigkeiten())
}

#[tauri::command]
pub async fn kanal_stand(p: P<'_>) -> R<Kanalstand> {
    Ok(p.neues.kanalstand())
}

#[tauri::command]
pub async fn modstand_lesen(p: P<'_>) -> R<Modstand> {
    Ok(p.neues.modstand())
}

#[tauri::command]
pub async fn modstand_suchen(p: P<'_>) -> R<Modstand> {
    p.neues.mod_suchen(&p).await;
    Ok(p.neues.modstand())
}

#[tauri::command]
pub async fn discord_stand(p: P<'_>) -> R<Zustand> {
    Ok(p.neues.discord())
}
