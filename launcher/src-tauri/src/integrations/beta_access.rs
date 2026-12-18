//! Beta-Updates nur für freigeschaltete Spieler.
//!
//! Wer Beta-Updates bekommen darf, steht auf dem Cape-Server (`GET /v1/beta/<uuid>` →
//! `{"beta": true}`; die Liste pflegt der Betreiber dort in `beta-testers.json`). Der Schalter
//! „Beta Updates“ in den Einstellungen wirkt nur, wenn der angemeldete Account freigeschaltet ist.
//! Die letzte Antwort merkt sich der Launcher, damit ein Tester offline nicht aus dem Kanal fällt;
//! ohne Antwort und ohne Merker gilt: keine Beta.
use std::path::PathBuf;
use std::time::Duration;

use log::{debug, info};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::config::{ProjectDirsExt, HTTP_CLIENT, LAUNCHER_DIRECTORY};
use crate::integrations::salami_capes;
use crate::state::state_manager::State;

#[derive(Serialize, Deserialize, Default)]
struct Remembered {
    uuid: String,
    allowed: bool,
}

fn file() -> PathBuf {
    LAUNCHER_DIRECTORY.meta_dir().join("beta-access.json")
}

fn remembered(uuid: &Uuid) -> bool {
    std::fs::read(file())
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Remembered>(&bytes).ok())
        .is_some_and(|r| r.allowed && r.uuid == uuid.to_string())
}

/// Antwort des Servers lesen: nur ein ausdrückliches `"beta": true` schaltet frei.
fn parse(body: &[u8]) -> bool {
    serde_json::from_slice::<serde_json::Value>(body)
        .ok()
        .and_then(|v| v.get("beta").and_then(|b| b.as_bool()))
        .unwrap_or(false)
}

async fn ask(uuid: &Uuid) -> Option<bool> {
    let base = salami_capes::server_url()?;
    let response = HTTP_CLIENT
        .get(format!("{base}/v1/beta/{uuid}"))
        .timeout(Duration::from_secs(6))
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    if response.content_length().is_some_and(|len| len > 1024) {
        return None;
    }
    let bytes = response.bytes().await.ok()?;
    Some(parse(&bytes))
}

/// Darf der angemeldete Account Beta-Updates bekommen?
pub async fn allowed() -> bool {
    let Ok(state) = State::get().await else { return false };
    let Ok(Some(account)) = state.minecraft_account_manager_v2.get_active_account().await else {
        return false;
    };
    let uuid = account.id;
    match ask(&uuid).await {
        Some(answer) => {
            let known = Remembered { uuid: uuid.to_string(), allowed: answer };
            if let Ok(json) = serde_json::to_vec(&known) {
                let _ = std::fs::create_dir_all(LAUNCHER_DIRECTORY.meta_dir());
                let _ = std::fs::write(file(), json);
            }
            answer
        }
        None => {
            let kept = remembered(&uuid);
            debug!("Beta access: server not reachable, using remembered answer ({kept})");
            kept
        }
    }
}

/// Der Beta-Schalter aus den Einstellungen, aber nur für freigeschaltete Spieler.
pub async fn effective(wanted: bool) -> bool {
    if !wanted {
        return false;
    }
    let ok = allowed().await;
    if !ok {
        info!("Beta updates are switched on, but this account is not a beta tester – using the normal channel.");
    }
    ok
}

#[cfg(test)]
mod tests {
    use super::parse;

    #[test]
    fn only_explicit_true_unlocks() {
        assert!(parse(br#"{"beta":true}"#));
        assert!(!parse(br#"{"beta":false}"#));
        assert!(!parse(br#"{"beta":"true"}"#));
        assert!(!parse(br#"{"beta":1}"#));
        assert!(!parse(br#"{}"#));
        assert!(!parse(b"kaputt"));
    }
}
