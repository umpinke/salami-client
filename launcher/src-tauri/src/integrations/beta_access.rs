//! Beta-Updates nur für freigeschaltete Spieler.
//!
//! Wer Beta-Updates bekommen darf, steht auf dem Cape-Server (`GET /v1/beta/<uuid>` →
//! `{"beta": true}`; die Liste pflegt der Betreiber dort in `beta-testers.json`). Der Schalter
//! „Beta Updates“ in den Einstellungen wirkt nur, wenn der angemeldete Account freigeschaltet ist.
//! Die letzte Antwort merkt sich der Launcher, damit ein Tester offline nicht aus dem Kanal fällt;
//! ohne Antwort und ohne Merker gilt: keine Beta. Meldet der Server zusätzlich `"owner": true`,
//! fragt der Updater zuerst den Owner-Kanal (jeder Build sofort) – Tester bekommen ihn einmal am Tag.
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use log::{debug, info};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::config::{ProjectDirsExt, HTTP_CLIENT, LAUNCHER_DIRECTORY};
use crate::integrations::salami_capes;
use crate::state::state_manager::State;

#[derive(Serialize, Deserialize, Default, Clone, Copy, PartialEq, Debug)]
struct Access {
    #[serde(default)]
    beta: bool,
    #[serde(default)]
    owner: bool,
}

#[derive(Serialize, Deserialize, Default)]
struct Remembered {
    uuid: String,
    allowed: bool,
    #[serde(default)]
    owner: bool,
}

/// Zuletzt bekannte Antwort für den Updater (der fragt synchron beim Zusammenstellen der Adressen).
static OWNER: AtomicBool = AtomicBool::new(false);

/// Bekommt dieser Account den Owner-Kanal? Gilt erst nach [`allowed`]/[`effective`].
pub fn is_owner() -> bool {
    OWNER.load(Ordering::Relaxed)
}

fn file() -> PathBuf {
    LAUNCHER_DIRECTORY.meta_dir().join("beta-access.json")
}

fn remembered(uuid: &Uuid) -> Access {
    std::fs::read(file())
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Remembered>(&bytes).ok())
        .filter(|r| r.uuid == uuid.to_string())
        .map(|r| Access { beta: r.allowed, owner: r.allowed && r.owner })
        .unwrap_or_default()
}

/// Antwort des Servers lesen: nur ein ausdrückliches `true` schaltet frei, Owner nur mit Beta.
fn parse(body: &[u8]) -> Access {
    let value = serde_json::from_slice::<serde_json::Value>(body).unwrap_or_default();
    let flag = |key: &str| value.get(key).and_then(|b| b.as_bool()).unwrap_or(false);
    let beta = flag("beta");
    Access { beta, owner: beta && flag("owner") }
}

async fn ask(uuid: &Uuid) -> Option<Access> {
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
    let access = access().await;
    OWNER.store(access.owner, Ordering::Relaxed);
    access.beta
}

async fn access() -> Access {
    let Ok(state) = State::get().await else { return Access::default() };
    let Ok(Some(account)) = state.minecraft_account_manager_v2.get_active_account().await else {
        return Access::default();
    };
    let uuid = account.id;
    match ask(&uuid).await {
        Some(answer) => {
            let known = Remembered { uuid: uuid.to_string(), allowed: answer.beta, owner: answer.owner };
            if let Ok(json) = serde_json::to_vec(&known) {
                let _ = std::fs::create_dir_all(LAUNCHER_DIRECTORY.meta_dir());
                let _ = std::fs::write(file(), json);
            }
            answer
        }
        None => {
            let kept = remembered(&uuid);
            debug!("Beta access: server not reachable, using remembered answer ({kept:?})");
            kept
        }
    }
}

/// Der Beta-Schalter aus den Einstellungen, aber nur für freigeschaltete Spieler.
pub async fn effective(wanted: bool) -> bool {
    if !wanted {
        OWNER.store(false, Ordering::Relaxed);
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
    use super::{parse, Access};

    #[test]
    fn only_explicit_true_unlocks() {
        assert_eq!(parse(br#"{"beta":true}"#), Access { beta: true, owner: false });
        assert_eq!(parse(br#"{"beta":true,"owner":true}"#), Access { beta: true, owner: true });
        assert_eq!(parse(br#"{"beta":false,"owner":true}"#), Access::default(), "Owner nur mit Beta");
        assert_eq!(parse(br#"{"beta":"true"}"#), Access::default());
        assert_eq!(parse(br#"{"beta":1}"#), Access::default());
        assert_eq!(parse(br#"{}"#), Access::default());
        assert_eq!(parse(b"kaputt"), Access::default());
    }
}
