//! Salami: Profile per Code teilen (`server/capes/shares.mjs`, README „Profile teilen“).
//!
//! Geteilt wird nur eine Beschreibung des Profils: Minecraft-Version, Loader und die Mods von
//! Modrinth und CurseForge. Dateien (eigene Jars, Welten, Einstellungen) gehen nie auf den Server –
//! so kann über einen Code niemand Programme verteilen, und nichts Persönliches kommt mit.
//!
//! Beim Einlösen wird daraus ein `.salamipack` mit genau einer `profile.json`. Den Rest macht der
//! normale Import: Vorschau, Prüfung der Download-Adressen (`import_safety`) und Rückfrage.
//!
//! Angemeldet wird mit dem Token der Freunde ([`salami_friends::call`]); die Freunde-Funktion muss
//! dafür nicht eingeschaltet sein.

use std::io::Write;
use std::path::{Path, PathBuf};

use log::info;
use reqwest::Method;
use serde::Serialize;
use serde_json::{json, Map, Value};
use uuid::Uuid;

use crate::config::{ProjectDirsExt, LAUNCHER_DIRECTORY};
use crate::error::{AppError, Result};
use crate::integrations::salami_friends::call;
use crate::state::profile_state::{ModSource, Profile};
use crate::state::state_manager::State;
use crate::utils::import_safety::mod_label;

const KIND: &str = "profile";

/// Was beim Teilen mitkommt und was nicht.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShareContents {
    pub mod_count: usize,
    /// Mods ohne Modrinth/CurseForge (eigene Dateien, fremde Adressen) – sie fehlen beim anderen.
    pub skipped: Vec<String>,
}

/// Ein eingelöster Code, bereit für die Import-Vorschau.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedShare {
    pub file_path: String,
    pub name: String,
    pub from: String,
}

fn dir() -> PathBuf {
    LAUNCHER_DIRECTORY.root_dir().join("salami_shares")
}

/// Beschreibung des Profils, Feld für Feld aufgebaut: Neues in [`Profile`] kommt damit nie
/// versehentlich mit (Konto, Pfade, Java, Startargumente, Spielzeit …).
fn describe(profile: &Profile) -> Result<(Value, ShareContents)> {
    let to_value = |e| AppError::Json(e);
    let mut mods = Vec::new();
    let mut skipped = Vec::new();
    for entry in &profile.mods {
        if !matches!(entry.source, ModSource::Modrinth { .. } | ModSource::CurseForge { .. }) {
            skipped.push(mod_label(entry));
            continue;
        }
        mods.push(json!({
            "source": serde_json::to_value(&entry.source).map_err(to_value)?,
            "enabled": entry.enabled,
            "display_name": entry.display_name,
            "version": entry.version,
            "game_versions": entry.game_versions,
            "associated_loader": entry.associated_loader,
            "updates_enabled": entry.updates_enabled,
            "force_include_versions": entry.force_include_versions,
        }));
    }
    // Selbst festgelegte Loader-Version statt der automatischen
    let settings = &profile.settings;
    let loader_version = settings
        .overwrite_loader_version
        .as_ref()
        .filter(|version| settings.use_overwrite_loader_version && !version.is_empty())
        .or(profile.loader_version.as_ref());
    let contents = ShareContents { mod_count: mods.len(), skipped };
    let data = json!({
        "name": profile.name,
        "path": sanitize_filename::sanitize(&profile.name),
        "game_version": profile.game_version,
        "loader": profile.loader,
        "loader_version": loader_version,
        "mods": mods,
        "selected_norisk_pack_id": profile.selected_norisk_pack_id,
        "disabled_norisk_mods_detailed": serde_json::to_value(&profile.disabled_norisk_mods_detailed).map_err(to_value)?,
    });
    Ok((data, contents))
}

async fn load(profile_id: Uuid) -> Result<Profile> {
    State::get().await?.profile_manager.get_profile(profile_id).await
}

pub async fn contents(profile_id: Uuid) -> Result<ShareContents> {
    Ok(describe(&load(profile_id).await?)?.1)
}

/// Neuer Code. `access`: `everyone`, `friends` oder `people` (dann mit Minecraft-Namen).
pub async fn create(profile_id: Uuid, access: &str, people: &[String]) -> Result<Value> {
    let profile = load(profile_id).await?;
    let (data, contents) = describe(&profile)?;
    let body = json!({ "kind": KIND, "name": profile.name, "access": access, "people": people, "data": data });
    let share = call(Method::POST, "/v1/shares", &[], Some(body)).await?;
    info!("[Shares] Shared profile {} ({} mods, access: {})", profile_id, contents.mod_count, access);
    Ok(share)
}

/// Eigene Codes (nur Launcher-Profile; die Einstellungs-Profile verwaltet das Spiel).
pub async fn list() -> Result<Value> {
    let mut body = call(Method::GET, "/v1/shares", &[], None).await?;
    if let Some(shares) = body.get_mut("shares").and_then(Value::as_array_mut) {
        shares.retain(|s| s.get("kind").and_then(Value::as_str) == Some(KIND));
    }
    Ok(body)
}

pub async fn update(code: &str, access: &str, people: &[String]) -> Result<Value> {
    call(Method::POST, "/v1/shares/update", &[], Some(json!({ "code": code, "access": access, "people": people }))).await
}

pub async fn delete(code: &str) -> Result<Value> {
    call(Method::POST, "/v1/shares/delete", &[], Some(json!({ "code": code }))).await
}

/// Löst einen Code ein und legt das Profil als Pack-Datei für den normalen Import ab.
pub async fn open(code: &str) -> Result<OpenedShare> {
    let body = call(Method::POST, "/v1/shares/open", &[], Some(json!({ "code": code.trim(), "kind": KIND }))).await?;
    let text = |value: Option<&Value>| value.and_then(Value::as_str).unwrap_or_default().to_string();
    let name = text(body.get("name"));
    let from = text(body.get("from").and_then(|f| f.get("name")));
    let data = body
        .get("data")
        .and_then(Value::as_object)
        .ok_or_else(|| AppError::Other("Der Code enthält kein lesbares Profil".into()))?;
    let json = serde_json::to_vec_pretty(&imported(data)).map_err(AppError::Json)?;

    let folder = dir();
    // Reste früherer Codes: der Import arbeitet auf einer eigenen Kopie, hier wird nichts mehr gebraucht
    let _ = tokio::fs::remove_dir_all(&folder).await;
    tokio::fs::create_dir_all(&folder).await.map_err(AppError::Io)?;
    let mut stem: String = sanitize_filename::sanitize(&name).trim_matches(['.', ' ']).chars().take(48).collect();
    if stem.is_empty() {
        stem = "profil".into();
    }
    let file = folder.join(format!("{stem}.salamipack"));
    let target = file.clone();
    tokio::task::spawn_blocking(move || write_pack(&target, &json))
        .await
        .map_err(|e| AppError::Other(format!("Profil konnte nicht abgelegt werden: {e}")))??;
    // Der Launcher hat die Datei selbst geschrieben – der Import soll nicht nach dem Pfad fragen
    crate::utils::user_paths::remember(&file);
    info!("[Shares] Opened a shared profile");
    Ok(OpenedShare { file_path: file.to_string_lossy().into_owned(), name, from })
}

/// Nur die bekannten Felder übernehmen; alles andere aus dem Netz fällt weg. Ob Mods und Adressen
/// in Ordnung sind, prüft danach der Import wie bei jeder fremden Pack-Datei.
fn imported(data: &Map<String, Value>) -> Value {
    const FIELDS: [&str; 8] = [
        "name",
        "path",
        "game_version",
        "loader",
        "loader_version",
        "mods",
        "selected_norisk_pack_id",
        "disabled_norisk_mods_detailed",
    ];
    let mut out: Map<String, Value> =
        FIELDS.iter().filter_map(|key| data.get(*key).map(|value| (key.to_string(), value.clone()))).collect();
    if let Some(mods) = out.get_mut("mods").and_then(Value::as_array_mut) {
        mods.retain(|m| matches!(m.pointer("/source/type").and_then(Value::as_str), Some("modrinth" | "curse_forge")));
    }
    Value::Object(out)
}

fn write_pack(file: &Path, json: &[u8]) -> Result<()> {
    let zip_error = |e: zip::result::ZipError| AppError::Other(format!("Profil konnte nicht abgelegt werden: {e}"));
    let mut zip = zip::ZipWriter::new(std::fs::File::create(file).map_err(AppError::Io)?);
    zip.start_file("profile.json", zip::write::SimpleFileOptions::default()).map_err(zip_error)?;
    zip.write_all(json).map_err(AppError::Io)?;
    zip.finish().map_err(zip_error)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::utils::import_safety::parse_untrusted_profile;

    fn profile() -> Profile {
        serde_json::from_value(json!({
            "name": "PvP: Mein Profil",
            "path": "C:/Users/leo/PvP",
            "game_version": "1.21.11",
            "loader": "fabric",
            "loader_version": "0.19.5",
            "settings": { "java_path": "C:/Users/leo/java.exe", "memory": { "min": 1024, "max": 4096 },
                "use_overwrite_loader_version": true, "overwrite_loader_version": "0.18.4" },
            "preferred_account_id": "a1723f38-dbe0-4138-bc3e-5950fac96da2",
            "playtime_seconds": 4711,
            "description": "geheim",
            "selected_norisk_pack_id": "salami",
            "mods": [
                {
                    "enabled": false, "display_name": "Sodium", "updates_enabled": true,
                    "source": { "type": "modrinth", "project_id": "AANobbMI", "version_id": "tFw0iWAk", "file_name": "sodium.jar",
                        "download_url": "https://cdn.modrinth.com/data/AANobbMI/versions/tFw0iWAk/sodium.jar", "file_hash_sha1": "da39a3ee5e6b4b0d3255bfef95601890afd80709" }
                },
                { "enabled": true, "display_name": "Meine Mod", "source": { "type": "local", "file_name": "meine.jar" } },
                { "enabled": true, "display_name": null, "source": { "type": "url", "url": "https://example.org/x.jar", "file_name": "x.jar" } }
            ]
        }))
        .expect("Testprofil")
    }

    #[test]
    fn shares_only_mods_from_known_sites_and_nothing_personal() {
        let (data, contents) = describe(&profile()).unwrap();
        assert_eq!(contents.mod_count, 1);
        assert_eq!(contents.skipped, ["Meine Mod", "x.jar"]);
        let text = data.to_string();
        for secret in ["leo", "a1723f38", "4711", "geheim", "example.org", "meine.jar"] {
            assert!(!text.contains(secret), "{secret} darf nicht mitgehen: {text}");
        }
    }

    /// Hin und zurück: was der eine teilt, liest der Import des anderen ohne Beanstandung.
    #[test]
    fn shared_profile_passes_the_import_check() {
        let (data, _) = describe(&profile()).unwrap();
        let (read, report) = parse_untrusted_profile(&imported(data.as_object().unwrap()).to_string()).unwrap();
        assert!(report.is_clean(), "{report:?}");
        assert_eq!((read.name.as_str(), read.game_version.as_str()), ("PvP: Mein Profil", "1.21.11"));
        assert_eq!(read.loader_version.as_deref(), Some("0.18.4"));
        assert_eq!(read.mods.len(), 1);
        assert!(!read.mods[0].enabled);
        assert_eq!(read.selected_norisk_pack_id.as_deref(), Some("salami"));
    }

    /// Fremde Felder und andere Quellen kommen nicht durch, auch wenn der Server sie liefert.
    #[test]
    fn drops_unknown_fields_and_other_sources() {
        let evil = json!({
            "name": "x", "game_version": "1.21.11", "loader": "fabric",
            "settings": { "custom_jvm_args": "-javaagent:evil.jar" },
            "mods": [
                { "enabled": true, "source": { "type": "url", "url": "https://evil.example/x.jar" } },
                { "enabled": true, "source": { "type": "maven", "coordinates": "a:b:c" } },
                { "enabled": true }
            ]
        });
        let out = imported(evil.as_object().unwrap());
        assert!(out.get("settings").is_none());
        assert_eq!(out["mods"].as_array().unwrap().len(), 0);
    }

    #[test]
    fn writes_a_readable_pack() {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("x.salamipack");
        write_pack(&file, b"{\"name\":\"x\"}").unwrap();
        let mut zip = zip::ZipArchive::new(std::fs::File::open(&file).unwrap()).unwrap();
        assert_eq!(zip.len(), 1);
        let mut text = String::new();
        std::io::Read::read_to_string(&mut zip.by_name("profile.json").unwrap(), &mut text).unwrap();
        assert_eq!(text, "{\"name\":\"x\"}");
    }
}
