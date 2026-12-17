//! USB-Stick: Launcher samt Einstellungen, Profilen, Modpacks, Java und (mit Passwort) Account
//! in einen Ordner kopieren, der an jedem Windows-PC per Doppelklick auf die exe startet.
//! Siehe `crate::portable` für die Seite, die den Stick wieder liest.

use crate::config::{ProjectDirsExt, LAUNCHER_DIRECTORY};
use crate::error::{AppError, CommandError};
use crate::minecraft::auth::minecraft_auth::StickAccountState;
use crate::portable;
use crate::state::state_manager::State;
use log::{info, warn};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

type CommandResult<T> = Result<T, CommandError>;

/// Ordner, den der Export auf dem Stick anlegt.
const STICK_FOLDER: &str = "Salami Client";
const PROGRESS_EVENT: &str = "portable-export-progress";

/// Wird nicht mitkopiert (oberste Ebene des Launcher-Ordners): Protokolle, Zwischenspeicher,
/// Clips (oft viele GB), alte Exporte und die Account-Datei – die kommt verschlüsselt extra.
const SKIP_TOP_LEVEL: &[&str] = &["logs", "cache", "clips", "exports", "webview", "trash", portable::DATA_DIR,
    // Salami: Anmeldungen von Freunde-Chat und Handy-App – unverschlüsselt haben sie auf einem
    // Stick, der verloren gehen kann, nichts zu suchen. Am Stick meldet man sich neu an.
    "salami_friends", "salami_app.json"];

#[derive(Serialize, Clone)]
pub struct PortableStatus {
    pub portable: bool,
    /// Datenordner auf dem Stick (nur im Stick-Modus).
    pub data_dir: Option<String>,
    pub accounts: StickAccountState,
}

#[derive(Serialize, Clone)]
struct ExportProgress {
    copied_bytes: u64,
    total_bytes: u64,
    file: String,
}

#[derive(Serialize, Clone)]
pub struct ExportResult {
    pub folder: String,
    pub exe: String,
    pub files: u64,
    pub bytes: u64,
    pub with_account: bool,
}

#[tauri::command]
pub async fn portable_status() -> CommandResult<PortableStatus> {
    let state = State::get().await?;
    Ok(PortableStatus {
        portable: portable::is_portable(),
        data_dir: portable::root().map(|p| p.display().to_string()),
        accounts: state.minecraft_account_manager_v2.stick_state().await,
    })
}

#[tauri::command]
pub async fn portable_unlock(password: String) -> CommandResult<()> {
    let state = State::get().await?;
    state.minecraft_account_manager_v2.stick_unlock(password).await?;
    Ok(())
}

#[tauri::command]
pub async fn portable_set_password(password: String) -> CommandResult<()> {
    if !portable::is_portable() {
        return Err(AppError::Other("Nur im Stick-Modus".into()).into());
    }
    let state = State::get().await?;
    state.minecraft_account_manager_v2.stick_set_password(password).await?;
    Ok(())
}

/// Eine Kopieraufgabe: Ordner `from` nach `to`, oberste Ebene ohne `skip`.
struct Job {
    from: PathBuf,
    to: PathBuf,
    skip: Vec<String>,
}

#[tauri::command]
pub async fn portable_export(
    app: AppHandle,
    target_dir: String,
    password: Option<String>,
) -> CommandResult<ExportResult> {
    let chosen = PathBuf::from(target_dir.trim());
    // Salami: Zielordner nur, wenn der Nutzer ihn gewählt hat (der Export enthält das Konto)
    crate::utils::user_paths::require_user_choice(
        &app,
        &chosen,
        "Der Launcher soll sich mit allen Profilen in diesen Ordner kopieren (mit Passwort auch das Konto):\nThe launcher will copy itself and all profiles to this folder (with a password also the account):",
    )
    .await?;
    let target = chosen.join(STICK_FOLDER);
    let data = target.join(portable::DATA_DIR);
    let root = LAUNCHER_DIRECTORY.root_dir();

    if !target.parent().is_some_and(Path::is_dir) {
        return Err(AppError::Other("Der Zielordner existiert nicht".into()).into());
    }
    if inside(&data, &root) || inside(&root, &data) {
        return Err(AppError::Other(
            "Das ist der Ordner, aus dem der Launcher gerade läuft – bitte einen anderen Stick wählen".into(),
        )
        .into());
    }

    let state = State::get().await?;
    let config = state.config_manager.get_config().await;

    // Account zuerst: Ein falsches/zu kurzes Passwort soll abbrechen, bevor GB kopiert werden.
    let accounts = match password.filter(|p| !p.is_empty()) {
        Some(pw) => Some(state.minecraft_account_manager_v2.export_for_stick(pw).await?),
        None => None,
    };

    let mut jobs = vec![Job {
        from: root.clone(),
        to: data.clone(),
        skip: SKIP_TOP_LEVEL.iter().map(|s| s.to_string()).collect(),
    }];
    // Eigener Spielordner (Einstellungen → Erweitert): dort liegen Profile und Spieldateien.
    if let Some(custom) = config.custom_game_directory.clone().filter(|d| d.is_dir()) {
        jobs.push(Job { from: custom.join("profiles"), to: portable::data_dir(&data).join("profiles"), skip: vec![] });
        jobs.push(Job { from: custom, to: data.join("meta"), skip: vec!["profiles".into()] });
    }

    let exe = std::env::current_exe().map_err(AppError::Io)?;
    let exe_dir = exe.parent().map(Path::to_path_buf).unwrap_or_default();
    let exe_name = exe.file_name().map(|n| n.to_os_string()).unwrap_or_default();

    let app_for_copy = app.clone();
    let target_for_copy = target.clone();
    let (files, bytes) = tokio::task::spawn_blocking(move || -> std::io::Result<(u64, u64)> {
        std::fs::create_dir_all(&data)?;
        let mut copier = Copier::new(app_for_copy);
        for job in &jobs {
            copier.total_bytes += size_of(&job.from, &job.skip);
        }
        copy_program(&exe, &exe_dir, &target_for_copy)?;
        for job in &jobs {
            copier.copy_dir(&job.from, &job.to, &job.skip)?;
        }
        copier.emit(true);
        Ok((copier.files, copier.copied_bytes))
    })
    .await
    .map_err(|e| AppError::Other(format!("Export failed: {e}")))?
    .map_err(|e| AppError::Other(format!("Kopieren auf den Stick fehlgeschlagen: {e}")))?;

    let data = target.join(portable::DATA_DIR);
    fix_config(&data.join("launcher_config.json"))?;
    let with_account = accounts.is_some();
    match accounts {
        Some(sealed) => std::fs::write(data.join("accounts.json"), sealed).map_err(AppError::Io)?,
        // Ohne Account: eine Account-Datei von einem früheren Export auf demselben Stick löschen,
        // sonst fragt der Stick beim Start weiter nach dem alten Passwort.
        None => remove_old_accounts(&data).map_err(AppError::Io)?,
    }
    remove_old_sessions(&data);
    std::fs::write(target.join(portable::MARKER_FILE), marker_text(&exe_name.to_string_lossy()))
        .map_err(AppError::Io)?;

    info!(
        "[Portable] Stick written to {} ({} files, {} MB, account: {})",
        target.display(),
        files,
        bytes / 1_000_000,
        with_account
    );
    Ok(ExportResult {
        folder: target.display().to_string(),
        exe: target.join(&exe_name).display().to_string(),
        files,
        bytes,
        with_account,
    })
}

fn inside(path: &Path, dir: &Path) -> bool {
    let canon = |p: &Path| std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    // `data` gibt es vor dem Export evtl. noch nicht – dann den Elternordner vergleichen.
    let path = if path.exists() { canon(path) } else { path.parent().map(canon).unwrap_or_default().join(path.file_name().unwrap_or_default()) };
    path.starts_with(canon(dir))
}

/// Die exe und was Windows-Installer daneben legt (Aufnahme-Programm, DLLs, mitgelieferte Mods).
/// Auf anderen Systemen nur die exe – dort liegt sie z. B. in /usr/bin zwischen fremden Dateien.
fn copy_program(exe: &Path, exe_dir: &Path, target: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(target)?;
    if !cfg!(windows) {
        std::fs::copy(exe, target.join(exe.file_name().unwrap_or_default()))?;
        return Ok(());
    }
    for entry in std::fs::read_dir(exe_dir)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().to_string();
        let kind = entry.file_type()?;
        let lower = name.to_lowercase();
        if kind.is_file() && !lower.starts_with("uninstall") && name != portable::MARKER_FILE {
            std::fs::copy(entry.path(), target.join(&name))?;
        } else if kind.is_dir() && lower == "mods" {
            copy_plain(&entry.path(), &target.join(&name))?;
        }
    }
    Ok(())
}

fn copy_plain(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        if kind.is_dir() {
            copy_plain(&entry.path(), &to.join(entry.file_name()))?;
        } else if kind.is_file() {
            std::fs::copy(entry.path(), to.join(entry.file_name()))?;
        }
    }
    Ok(())
}

/// Account-Dateien (`accounts.json`, `accounts.json.*`) im Datenordner des Sticks löschen.
fn remove_old_accounts(data: &Path) -> std::io::Result<()> {
    let Ok(entries) = std::fs::read_dir(data) else {
        return Ok(());
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if (name == "accounts.json" || name.starts_with("accounts.json.")) && entry.path().is_file() {
            std::fs::remove_file(entry.path())?;
            info!("[Portable] Removed old account file {} from the stick", name);
        }
    }
    Ok(())
}

/// Salami: Frühere Versionen haben die Anmeldungen von Freunde-Chat und Handy-App mitkopiert.
fn remove_old_sessions(data: &Path) {
    let _ = std::fs::remove_file(data.join("salami_app.json"));
    let _ = std::fs::remove_dir_all(data.join("salami_friends"));
}

fn skipped(name: &str, skip: &[String]) -> bool {
    skip.iter().any(|s| s.eq_ignore_ascii_case(name))
        || name == "accounts.json"
        || name.starts_with("accounts.json.")
}

fn size_of(dir: &Path, skip: &[String]) -> u64 {
    let Ok(entries) = std::fs::read_dir(dir) else { return 0 };
    let mut total = 0;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if skipped(&name, skip) {
            continue;
        }
        let Ok(kind) = entry.file_type() else { continue };
        if kind.is_dir() {
            total += size_of(&entry.path(), &[]);
        } else if kind.is_file() {
            total += entry.metadata().map(|m| m.len()).unwrap_or(0);
        }
    }
    total
}

struct Copier {
    app: AppHandle,
    total_bytes: u64,
    copied_bytes: u64,
    files: u64,
    last_emit: Instant,
    current: String,
}

impl Copier {
    fn new(app: AppHandle) -> Self {
        Self { app, total_bytes: 0, copied_bytes: 0, files: 0, last_emit: Instant::now(), current: String::new() }
    }

    fn emit(&mut self, force: bool) {
        if !force && self.last_emit.elapsed() < Duration::from_millis(200) {
            return;
        }
        self.last_emit = Instant::now();
        let _ = self.app.emit(
            PROGRESS_EVENT,
            ExportProgress {
                copied_bytes: self.copied_bytes,
                total_bytes: self.total_bytes.max(self.copied_bytes),
                file: self.current.clone(),
            },
        );
    }

    /// Kopiert rekursiv. Verknüpfungen (Junctions/Symlinks, z. B. geteilte Pack-Ordner) werden
    /// übersprungen – der Launcher legt sie auf dem Stick selbst neu an, und ihr Ziel liegt oft
    /// außerhalb. Unveränderte Dateien (gleiche Größe, nicht älter) bleiben stehen, damit ein
    /// zweiter Export auf denselben Stick schnell geht.
    fn copy_dir(&mut self, from: &Path, to: &Path, skip: &[String]) -> std::io::Result<()> {
        let entries = match std::fs::read_dir(from) {
            Ok(entries) => entries,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => return Err(e),
        };
        std::fs::create_dir_all(to)?;
        for entry in entries {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().to_string();
            if skipped(&name, skip) {
                continue;
            }
            let kind = entry.file_type()?;
            let src = entry.path();
            let dst = to.join(entry.file_name());
            if kind.is_symlink() {
                warn!("[Portable] Skipping link {}", src.display());
            } else if kind.is_dir() {
                self.copy_dir(&src, &dst, &[])?;
            } else if kind.is_file() {
                let meta = entry.metadata()?;
                self.current = name;
                if !unchanged(&meta, &dst) {
                    if let Err(e) = std::fs::copy(&src, &dst) {
                        // Gerade geöffnete Dateien (z. B. Logs eines laufenden Spiels) nicht
                        // den ganzen Export abbrechen lassen.
                        if e.kind() == std::io::ErrorKind::StorageFull {
                            return Err(std::io::Error::new(e.kind(), "Der Stick ist voll"));
                        }
                        warn!("[Portable] Could not copy {}: {}", src.display(), e);
                    }
                }
                self.copied_bytes += meta.len();
                self.files += 1;
                self.emit(false);
            }
        }
        Ok(())
    }
}

fn unchanged(src: &std::fs::Metadata, dst: &Path) -> bool {
    let Ok(old) = std::fs::metadata(dst) else { return false };
    match (src.modified(), old.modified()) {
        (Ok(a), Ok(b)) => old.len() == src.len() && b >= a,
        _ => false,
    }
}

/// Pfade, die auf den alten PC zeigen, aus den kopierten Einstellungen nehmen.
fn fix_config(path: &Path) -> Result<(), AppError> {
    let Ok(text) = std::fs::read_to_string(path) else { return Ok(()) };
    let mut config: serde_json::Value = serde_json::from_str(&text)?;
    if let Some(obj) = config.as_object_mut() {
        obj.insert("custom_game_directory".into(), serde_json::Value::Null);
        if let Some(clips) = obj.get_mut("clips").and_then(|c| c.as_object_mut()) {
            clips.insert("output_dir".into(), serde_json::Value::Null);
        }
    }
    std::fs::write(path, serde_json::to_string_pretty(&config)?)?;
    Ok(())
}

fn marker_text(exe_name: &str) -> String {
    format!(
        "Salami Client – Stick-Version\r\n\
         \r\n\
         Starten: Doppelklick auf \"{exe_name}\".\r\n\
         Alle Einstellungen, Profile, Modpacks und Java liegen im Ordner \"{data}\" daneben;\r\n\
         auf dem PC wird nichts installiert.\r\n\
         \r\n\
         Diese Datei nicht löschen – ohne sie startet der Launcher als normale Installation.\r\n\
         \r\n\
         Zurück auf einen PC mit installiertem Salami Client:\r\n\
         1. Salami Client dort schließen.\r\n\
         2. Win + R, %APPDATA%\\salamiclient\\SalamiClient eingeben, Enter.\r\n\
         3. Den Inhalt von \"{data}\" hineinziehen und \"Dateien ersetzen\" wählen –\r\n\
            aber ohne accounts.json und den Ordner webview.\r\n\
         4. Launcher starten und einmal neu mit Microsoft anmelden.\r\n",
        data = portable::DATA_DIR
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths_of_the_old_pc_are_removed_from_the_config() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("launcher_config.json");
        std::fs::write(
            &path,
            r#"{"custom_game_directory":"D:\\Spiele","clips":{"output_dir":"D:\\Clips","fps":60},"theme":"x"}"#,
        )
        .unwrap();
        fix_config(&path).unwrap();
        let config: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert!(config["custom_game_directory"].is_null());
        assert!(config["clips"]["output_dir"].is_null());
        assert_eq!(config["clips"]["fps"], 60);
        assert_eq!(config["theme"], "x");
    }

    #[test]
    fn the_account_file_is_never_copied_in_plain() {
        assert!(skipped("accounts.json", &[]));
        assert!(skipped("accounts.json.unreadable-2026", &[]));
        assert!(skipped("Logs", &["logs".into()]));
        assert!(!skipped("launcher_config.json", &[]));
    }

    #[test]
    fn export_without_account_removes_an_old_account_file() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("accounts.json"), "alt").unwrap();
        std::fs::write(dir.path().join("accounts.json.tmp"), "alt").unwrap();
        std::fs::write(dir.path().join("launcher_config.json"), "{}").unwrap();
        remove_old_accounts(dir.path()).unwrap();
        assert!(!dir.path().join("accounts.json").exists());
        assert!(!dir.path().join("accounts.json.tmp").exists());
        assert!(dir.path().join("launcher_config.json").exists());
        // fehlender Ordner ist kein Fehler
        remove_old_accounts(&dir.path().join("gibtsnicht")).unwrap();
    }
}
