//! Salami: das Titelbild-Panorama von Minecraft für den Look „Panorama“. Die sechs Seiten des
//! Würfels liegen in der Client-Jar (`assets/minecraft/textures/gui/title/background/panorama_N.png`).
//! Der Launcher liefert sie nicht mit, sondern holt sie aus der Jar, die schon auf dem Rechner liegt,
//! und legt sie im Launcher-Ordner ab (der ist für die Anzeige freigegeben).

use crate::config::{ProjectDirsExt, LAUNCHER_DIRECTORY};
use crate::error::CommandError;
use log::{info, warn};
use std::io::Read;
use std::path::{Path, PathBuf};

const FACES: usize = 6;
const FACE_PATH: &str = "assets/minecraft/textures/gui/title/background/panorama_";
/// Größte Seite, die wir auspacken (Schutz gegen kaputte oder fremde Jars).
const MAX_FACE_BYTES: u64 = 16 * 1024 * 1024;

/// Nur harmlose Versionsnamen landen in einem Pfad (kein `..`, keine Trenner).
fn safe_version(version: &str) -> bool {
    !version.is_empty()
        && version.len() <= 64
        && !version.contains("..")
        && version
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '+' | ' '))
}

fn client_jar(version: &str) -> PathBuf {
    LAUNCHER_DIRECTORY
        .meta_dir()
        .join("versions")
        .join(version)
        .join(format!("{}.jar", version))
}

/// Alle vorhandenen Client-Jars, die neueste (zuletzt geändert) zuerst.
fn installed_versions() -> Vec<String> {
    let dir = LAUNCHER_DIRECTORY.meta_dir().join("versions");
    let Ok(entries) = std::fs::read_dir(&dir) else {
        return Vec::new();
    };
    let mut found: Vec<(std::time::SystemTime, String)> = entries
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().to_string();
            if !safe_version(&name) {
                return None;
            }
            let jar = client_jar(&name);
            let modified = std::fs::metadata(&jar).and_then(|m| m.modified()).ok()?;
            Some((modified, name))
        })
        .collect();
    found.sort_by(|a, b| b.0.cmp(&a.0));
    found.into_iter().map(|(_, name)| name).collect()
}

fn cache_dir(version: &str) -> PathBuf {
    LAUNCHER_DIRECTORY
        .root_dir()
        .join("cache")
        .join("panorama")
        .join(version)
}

fn face_files(dir: &Path) -> Vec<PathBuf> {
    (0..FACES).map(|i| dir.join(format!("panorama_{}.png", i))).collect()
}

/// Packt die sechs Seiten aus der Jar in `dir`. false, wenn die Jar fehlt oder keine hat.
fn extract(jar: &Path, dir: &Path) -> bool {
    let Ok(file) = std::fs::File::open(jar) else {
        return false;
    };
    let Ok(mut archive) = zip::ZipArchive::new(std::io::BufReader::new(file)) else {
        return false;
    };
    let mut faces: Vec<Vec<u8>> = Vec::with_capacity(FACES);
    for i in 0..FACES {
        let Ok(mut entry) = archive.by_name(&format!("{}{}.png", FACE_PATH, i)) else {
            return false;
        };
        if entry.size() > MAX_FACE_BYTES {
            return false;
        }
        let mut bytes = Vec::with_capacity(entry.size() as usize);
        if entry.read_to_end(&mut bytes).is_err() {
            return false;
        }
        faces.push(bytes);
    }
    if std::fs::create_dir_all(dir).is_err() {
        return false;
    }
    for (path, bytes) in face_files(dir).iter().zip(faces) {
        if let Err(e) = std::fs::write(path, bytes) {
            warn!("[Panorama] Could not write {}: {}", path.display(), e);
            return false;
        }
    }
    true
}

fn panorama_for(version: &str) -> Option<Vec<String>> {
    let dir = cache_dir(version);
    let files = face_files(&dir);
    if !files.iter().all(|f| f.is_file()) && !extract(&client_jar(version), &dir) {
        return None;
    }
    Some(files.iter().map(|f| f.to_string_lossy().to_string()).collect())
}

/// Die sechs Seiten des Titelbild-Panoramas (Pfade, Reihenfolge wie im Spiel: 0 vorne, 1 rechts,
/// 2 hinten, 3 links, 4 oben, 5 unten). Erst die gewünschte Version, sonst die zuletzt geladene;
/// `None`, solange noch keine Minecraft-Version heruntergeladen ist.
#[tauri::command]
pub async fn get_minecraft_panorama(minecraft_version: Option<String>) -> Result<Option<Vec<String>>, CommandError> {
    let result = tokio::task::spawn_blocking(move || {
        if let Some(version) = minecraft_version.as_deref().filter(|v| safe_version(v)) {
            if let Some(faces) = panorama_for(version) {
                return Some(faces);
            }
        }
        installed_versions().iter().find_map(|version| panorama_for(version))
    })
    .await
    .unwrap_or(None);
    if result.is_none() {
        info!("[Panorama] No Minecraft panorama available yet");
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::safe_version;

    #[test]
    fn only_plain_version_names() {
        assert!(safe_version("1.21.11"));
        assert!(safe_version("25w14a"));
        assert!(safe_version("1.20.1-forge"));
        assert!(!safe_version(""));
        assert!(!safe_version("../secrets"));
        assert!(!safe_version("a/b"));
        assert!(!safe_version("a\\b"));
    }
}
