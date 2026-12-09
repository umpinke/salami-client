//! Rust Beta: Minecraft 26.3 als Neuschreibung in Rust spielen ([Horizon](https://playhorizon.dev) von
//! Ludovic Marie und den Horizon-Mitwirkenden, MIT/LGPL-3.0/GPL-3.0, kein Teil von Mojang). Der Launcher
//! holt den Build aus unserem Fork github.com/umpinke/salami-rust (Ersatz: Horizons Mirror
//! `dl.playhorizon.dev`), prüft ihn gegen dessen SHA256SUMS und bereitet ihn mit `horizon-prepare`
//! aus dem eigenen Vanilla 26.3 vor (Client-Jar, Server-Jar, Libraries, Assets und Java lädt der
//! Launcher wie bei jedem Start selbst). Gespielt wird mit dem aktiven Microsoft-Konto: Es bekommt
//! eine Session-Datei, die das Spiel einmal liest und dann löscht.
//!
//! Alles liegt unter `<meta>/rust-beta/`: `builds/<id>/` (das entpackte Spiel), `resources/<id>/`
//! (die vorbereiteten Dateien), `game/` (Welten, options.txt) und `home/` (Logs, Absturzberichte).

use crate::config::{ProjectDirsExt, HTTP_CLIENT, LAUNCHER_DIRECTORY};
use crate::error::{AppError, Result};
use crate::minecraft::api::mc_api::MinecraftApiService;
use crate::minecraft::downloads::java_download::JavaDownloadService;
use crate::minecraft::downloads::mc_assets_download::MinecraftAssetsDownloadService;
use crate::minecraft::downloads::mc_client_download::MinecraftClientDownloadService;
use crate::minecraft::downloads::mc_libraries_download::MinecraftLibrariesDownloadService;
use crate::minecraft::dto::JavaDistribution;
use crate::state::state_manager::State;
use crate::utils::download_utils::{DownloadConfig, DownloadUtils};
use log::{info, warn};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::Emitter;
use tokio::io::AsyncBufReadExt;

/// Die Minecraft-Version, die Horizon nachbaut (und aus der es seine Dateien vorbereitet).
pub const MC_VERSION: &str = "26.3";
/// Unsere eigenen Builds (Fork „Salami Rust“, gebaut von GitHub Actions) – zuerst gefragt.
const SALAMI_RUST_LATEST: &str = "https://api.github.com/repos/umpinke/salami-rust/releases/latest";
/// Horizons offizieller Mirror – nur noch Ersatz, wenn unser Repo nicht antwortet oder noch kein Release hat.
const HORIZON_RELEASES_URL: &str = "https://dl.playhorizon.dev/releases.json";
const HORIZON_NIGHTLY_TAG: &str = "nightly";

static BUSY: AtomicBool = AtomicBool::new(false);
static RUNNING: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Clone, Debug)]
pub struct RustBetaStatus {
    /// Gibt es einen Build für dieses System?
    pub supported: bool,
    /// Installierter Build (z. B. „Nightly 2026-11-22 · f1bb66f“)
    pub installed: Option<String>,
    pub busy: bool,
    pub running: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct RustBetaProgress {
    pub message: String,
    /// 0..1, `None` = unbestimmt
    pub fraction: Option<f64>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
struct Installed {
    id: String,
    name: String,
    sha256: String,
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    name: Option<String>,
    #[serde(default)]
    assets: Vec<ReleaseAsset>,
}

#[derive(Deserialize)]
struct ReleaseAsset {
    name: String,
    browser_download_url: String,
}

/// Name der Build-Datei für dieses System auf dem Mirror.
fn asset_name() -> Option<&'static str> {
    match (std::env::consts::OS, std::env::consts::ARCH) {
        ("windows", "x86_64") => Some("horizon-windows-x64.zip"),
        ("windows", "aarch64") => Some("horizon-windows-arm64.zip"),
        ("linux", "x86_64") => Some("horizon-linux-x86_64.tar.gz"),
        ("macos", "aarch64") => Some("horizon-macos-arm64.zip"),
        ("macos", "x86_64") => Some("horizon-macos-x64.zip"),
        _ => None,
    }
}

fn exe(name: &str) -> String {
    if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_string()
    }
}

fn base_dir() -> PathBuf {
    LAUNCHER_DIRECTORY.meta_dir().join("rust-beta")
}

fn installed_file() -> PathBuf {
    base_dir().join("installed.json")
}

fn read_installed() -> Option<Installed> {
    let text = std::fs::read_to_string(installed_file()).ok()?;
    let installed: Installed = serde_json::from_str(&text).ok()?;
    base_dir()
        .join("builds")
        .join(&installed.id)
        .join(exe("horizon-client"))
        .is_file()
        .then_some(installed)
}

pub fn status() -> RustBetaStatus {
    RustBetaStatus {
        supported: asset_name().is_some(),
        installed: read_installed().map(|i| i.name),
        busy: BUSY.load(Ordering::SeqCst),
        running: RUNNING.load(Ordering::SeqCst),
    }
}

async fn progress(message: impl Into<String>, fraction: Option<f64>) {
    let payload = RustBetaProgress { message: message.into(), fraction };
    info!("[Rust Beta] {}", payload.message);
    if let Ok(state) = State::get().await {
        if let Some(app) = state.event_state.app_handle() {
            let _ = app.emit("rust_beta_progress", payload);
        }
    }
}

async fn emit_simple(event: &str) {
    if let Ok(state) = State::get().await {
        if let Some(app) = state.event_state.app_handle() {
            let _ = app.emit(event, ());
        }
    }
}

/// Setzt BUSY zurück, egal wie `play` endet.
struct BusyGuard;
impl Drop for BusyGuard {
    fn drop(&mut self) {
        BUSY.store(false, Ordering::SeqCst);
    }
}

/// Installiert, aktualisiert und bereitet vor, was fehlt, und startet dann das Spiel.
pub async fn play() -> Result<()> {
    let state = State::get().await?;
    if !state.config_manager.get_config().await.rust_beta {
        return Err(AppError::Other("Rust Beta ist in den Einstellungen nicht eingeschaltet.".into()));
    }
    if RUNNING.load(Ordering::SeqCst) {
        return Err(AppError::Other("Minecraft in Rust läuft schon.".into()));
    }
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err(AppError::Other("Rust Beta wird gerade vorbereitet.".into()));
    }
    let _guard = BusyGuard;

    // Horizon braucht ein Konto, das Minecraft: Java Edition besitzt – wie jeder Start.
    let account = state
        .minecraft_account_manager_v2
        .get_active_account()
        .await?
        .ok_or_else(|| AppError::Other("Melde dich zuerst mit deinem Microsoft-Konto an.".into()))?;

    let installed = ensure_build().await?;
    let build_dir = base_dir().join("builds").join(&installed.id);
    let resources = base_dir().join("resources").join(&installed.id);

    if !is_prepared(&build_dir, &resources).await {
        prepare(&build_dir, &resources).await?;
    }

    progress("Minecraft in Rust startet …", None).await;
    launch(&build_dir, &resources, &account.username, &account.id.simple().to_string(), &account.access_token)?;
    Ok(())
}

/// Der aktuelle Nightly-Build: vom Mirror, wenn es einen neuen gibt, sonst der installierte.
async fn ensure_build() -> Result<Installed> {
    let asset = asset_name()
        .ok_or_else(|| AppError::Other("Für dieses System gibt es Minecraft in Rust nicht.".into()))?;
    let installed = read_installed();

    progress("Suche nach dem neuesten Rust-Build …", None).await;
    let latest = match latest_build(asset).await {
        Ok(latest) => latest,
        Err(e) => {
            if let Some(installed) = installed {
                warn!("[Rust Beta] Mirror nicht erreichbar, nehme den installierten Build: {e}");
                return Ok(installed);
            }
            return Err(e);
        }
    };
    let (url, name, sha256) = latest;
    if let Some(installed) = installed.filter(|i| i.sha256 == sha256) {
        return Ok(installed);
    }

    let id = sha256[..12].to_string();
    let builds = base_dir().join("builds");
    tokio::fs::create_dir_all(&builds).await?;
    let archive = builds.join(format!("{id}-{asset}"));
    progress(format!("Lade {name} …"), Some(0.0)).await;
    let last = std::sync::Arc::new(std::sync::Mutex::new(0u64));
    let config = DownloadConfig::new()
        .with_streaming(true)
        .with_retries(3)
        .with_force_overwrite(true)
        .with_progress_callback(move |done, total| {
            let Some(total) = total.filter(|t| *t > 0) else { return };
            let mut last = last.lock().unwrap();
            // nur alle ~2 % ein Event
            if done.saturating_sub(*last) * 50 < total && done < total {
                return;
            }
            *last = done;
            let fraction = done as f64 / total as f64;
            let message = format!("Lade Minecraft in Rust … {} / {} MB", done / 1_000_000, total / 1_000_000);
            tauri::async_runtime::spawn(progress(message, Some(fraction)));
        });
    DownloadUtils::download_file(&url, &archive, config).await?;

    progress("Prüfe den Download …", None).await;
    let digest = {
        let archive = archive.clone();
        tokio::task::spawn_blocking(move || sha256_file(&archive))
            .await
            .map_err(|e| AppError::Other(e.to_string()))??
    };
    if !digest.eq_ignore_ascii_case(&sha256) {
        let _ = tokio::fs::remove_file(&archive).await;
        return Err(AppError::Other(
            "Der Rust-Build ist beschädigt angekommen (Prüfsumme stimmt nicht). Bitte noch mal versuchen.".into(),
        ));
    }

    progress("Entpacke …", None).await;
    let target = builds.join(&id);
    {
        let (archive, target) = (archive.clone(), target.clone());
        tokio::task::spawn_blocking(move || extract(&archive, &target))
            .await
            .map_err(|e| AppError::Other(e.to_string()))??;
    }
    let _ = tokio::fs::remove_file(&archive).await;

    let installed = Installed { id: id.clone(), name, sha256 };
    std::fs::write(installed_file(), serde_json::to_string_pretty(&installed)?)?;

    // alte Builds und deren vorbereitete Dateien wegräumen
    for dir in [builds, base_dir().join("resources")] {
        if let Ok(entries) = std::fs::read_dir(&dir) {
            for entry in entries.flatten() {
                if entry.file_name().to_string_lossy() != id {
                    let _ = std::fs::remove_dir_all(entry.path());
                }
            }
        }
    }
    Ok(installed)
}

/// Adresse, Anzeigename und SHA-256 des neuesten Builds für `asset`: unser eigenes Release, sonst
/// Horizons Mirror.
async fn latest_build(asset: &str) -> Result<(String, String, String)> {
    match salami_rust_release().await.and_then(|r| r.ok_or_else(|| AppError::Other("kein Release".into()))) {
        Ok(release) => match build_of(release, asset).await {
            Ok(build) => return Ok(build),
            Err(e) => warn!("[Rust Beta] Salami-Rust-Release unbrauchbar, nehme Horizons Mirror: {e}"),
        },
        Err(e) => warn!("[Rust Beta] Salami Rust nicht erreichbar, nehme Horizons Mirror: {e}"),
    }
    let releases: Vec<Release> = HTTP_CLIENT
        .get(HORIZON_RELEASES_URL)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let nightly = releases
        .into_iter()
        .find(|r| r.tag_name == HORIZON_NIGHTLY_TAG)
        .ok_or_else(|| AppError::Other("Es gibt gerade keinen Rust-Build zum Herunterladen.".into()))?;
    build_of(nightly, asset).await
}

/// Das neueste Release von Salami Rust auf GitHub (`None`, wenn es noch keins gibt).
async fn salami_rust_release() -> Result<Option<Release>> {
    let response = HTTP_CLIENT
        .get(SALAMI_RUST_LATEST)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await?;
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    Ok(Some(response.error_for_status()?.json().await?))
}

/// Adresse, Name und SHA-256 (aus der SHA256SUMS des Releases) der Datei `asset` in `release`.
async fn build_of(release: Release, asset: &str) -> Result<(String, String, String)> {
    let find = |file: &str| release.assets.iter().find(|a| a.name == file).map(|a| a.browser_download_url.clone());
    let url = find(asset).ok_or_else(|| AppError::Other("Für dieses System gibt es gerade keinen Rust-Build.".into()))?;
    let sums_url = find("SHA256SUMS").ok_or_else(|| AppError::Other("Der Rust-Build hat keine Prüfsummen.".into()))?;
    let sums = HTTP_CLIENT.get(&sums_url).send().await?.error_for_status()?.text().await?;
    let sha256 = sha256_for(&sums, asset)
        .ok_or_else(|| AppError::Other("Für den Rust-Build fehlt die Prüfsumme.".into()))?;
    let name = release.name.unwrap_or_else(|| release.tag_name.clone());
    Ok((url, name, sha256))
}

/// Die Prüfsumme von `asset` aus einer SHA256SUMS-Datei (`<hash>  <datei>` bzw. `<hash> *<datei>`).
fn sha256_for(sums: &str, asset: &str) -> Option<String> {
    sums.lines()
        .filter_map(|line| line.split_once(char::is_whitespace))
        .find(|(_, file)| file.trim().trim_start_matches('*') == asset)
        .map(|(hash, _)| hash.trim().to_lowercase())
        .filter(|hash| hash.len() == 64 && hash.chars().all(|c| c.is_ascii_hexdigit()))
}

fn sha256_file(path: &Path) -> Result<String> {
    let mut file = std::fs::File::open(path)?;
    let mut hasher = Sha256::new();
    std::io::copy(&mut file, &mut hasher)?;
    Ok(hex::encode(hasher.finalize()))
}

/// Entpackt das Archiv nach `target` – ohne den obersten Ordner (`horizon-windows-x64/…`).
fn extract(archive: &Path, target: &Path) -> Result<()> {
    let partial = target.with_extension("partial");
    let _ = std::fs::remove_dir_all(&partial);
    std::fs::create_dir_all(&partial)?;
    let name = archive.to_string_lossy();
    if name.ends_with(".zip") {
        let mut zip = zip::ZipArchive::new(std::io::BufReader::new(std::fs::File::open(archive)?))
            .map_err(|e| AppError::Other(format!("Rust-Build lässt sich nicht öffnen: {e}")))?;
        for i in 0..zip.len() {
            let mut entry = zip.by_index(i).map_err(|e| AppError::Other(e.to_string()))?;
            // enclosed_name verhindert Pfade außerhalb des Zielordners
            let Some(path) = entry.enclosed_name() else { continue };
            let Some(relative) = strip_top(&path) else { continue };
            let out = partial.join(relative);
            if entry.is_dir() {
                std::fs::create_dir_all(&out)?;
                continue;
            }
            if let Some(parent) = out.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let mut file = std::fs::File::create(&out)?;
            std::io::copy(&mut entry, &mut file)?;
            #[cfg(unix)]
            if let Some(mode) = entry.unix_mode() {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(&out, std::fs::Permissions::from_mode(mode & 0o755));
            }
        }
    } else {
        let gz = flate2::read::GzDecoder::new(std::fs::File::open(archive)?);
        let mut tar = tar::Archive::new(gz);
        for entry in tar.entries()? {
            let mut entry = entry?;
            let path = entry.path()?.into_owned();
            if path.components().any(|c| !matches!(c, std::path::Component::Normal(_) | std::path::Component::CurDir)) {
                continue;
            }
            let Some(relative) = strip_top(&path) else { continue };
            let out = partial.join(relative);
            if let Some(parent) = out.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let kind = entry.header().entry_type();
            if kind.is_dir() {
                std::fs::create_dir_all(&out)?;
            } else if kind.is_file() {
                entry.unpack(&out)?;
            }
        }
    }
    #[cfg(unix)]
    for program in ["horizon-client", "horizon-prepare", "horizon-server", "horizon-ctl"] {
        use std::os::unix::fs::PermissionsExt;
        let path = partial.join(program);
        if path.is_file() {
            let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755));
        }
    }
    let _ = std::fs::remove_dir_all(target);
    std::fs::rename(&partial, target)?;
    Ok(())
}

fn strip_top(path: &Path) -> Option<PathBuf> {
    let mut parts = path.components();
    parts.next()?;
    let rest: PathBuf = parts.collect();
    (!rest.as_os_str().is_empty()).then_some(rest)
}

fn command(program: &Path) -> tokio::process::Command {
    #[allow(unused_mut)]
    let mut cmd = tokio::process::Command::new(program);
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

async fn is_prepared(build: &Path, resources: &Path) -> bool {
    if !resources.is_dir() {
        return false;
    }
    command(&build.join(exe("horizon-prepare")))
        .current_dir(build)
        .arg("--check")
        .arg("--root")
        .arg(build)
        .arg("--output")
        .arg(resources)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .await
        .is_ok_and(|s| s.success())
}

/// Lädt Vanilla 26.3 (wie jeder Start) und lässt `horizon-prepare` daraus Horizons Dateien bauen.
/// Fassung von Mojangs Versionsdatei, die der Build festlegt (aus seiner research-lock.json).
const PINNED_MANIFEST_SHA1: &str = "11f1aefe473eefba0af62e3286c33b692807b2eb";

async fn pinned_version_url(build: &Path) -> String {
    let sha1 = tokio::fs::read(build.join("research-lock.json"))
        .await
        .ok()
        .and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok())
        .and_then(|v| v["minecraft"]["manifest_sha1"].as_str().map(str::to_owned))
        .filter(|s| s.len() == 40 && s.chars().all(|c| c.is_ascii_hexdigit()))
        .unwrap_or_else(|| PINNED_MANIFEST_SHA1.to_owned());
    format!("https://piston-meta.mojang.com/v1/packages/{sha1}/{MC_VERSION}.json")
}

async fn prepare(build: &Path, resources: &Path) -> Result<()> {
    let state = State::get().await?;
    let concurrent = state.config_manager.get_config().await.concurrent_downloads;

    progress(format!("Lade Minecraft {MC_VERSION} …"), None).await;
    let api = MinecraftApiService::new();
    // Horizon nimmt nur die Versionsdatei an, die seine research-lock.json festlegt;
    // Mojangs Versionsliste kann schon auf eine neuere Fassung zeigen.
    let version_url = pinned_version_url(build).await;
    let meta = api.get_piston_meta(&version_url).await?;

    progress(format!("Installiere Java {} …", meta.java_version.major_version), None).await;
    let java = JavaDownloadService::new()
        .get_or_download_java(
            meta.java_version.major_version as u32,
            &JavaDistribution::Zulu,
            Some(&meta.java_version.component),
        )
        .await?;
    // …/bin/java → JAVA_HOME
    let java_home = java
        .parent()
        .and_then(Path::parent)
        .map(Path::to_path_buf)
        .ok_or_else(|| AppError::Other("Java-Ordner nicht gefunden".into()))?;

    progress("Lade Bibliotheken …", None).await;
    MinecraftLibrariesDownloadService::new()
        .with_concurrent_downloads(concurrent)
        .download_libraries(&meta.libraries)
        .await?;
    progress("Lade Texturen und Sounds …", None).await;
    MinecraftAssetsDownloadService::new()
        .with_concurrent_downloads(concurrent)
        .download_assets(&meta.asset_index)
        .await?;
    progress(format!("Lade Minecraft {MC_VERSION} …"), None).await;
    MinecraftClientDownloadService::new()
        .download_client(&meta.downloads.client, MC_VERSION)
        .await?;

    let vanilla = base_dir().join("vanilla");
    tokio::fs::create_dir_all(&vanilla).await?;
    let server = meta
        .downloads
        .server
        .as_ref()
        .ok_or_else(|| AppError::Other(format!("Minecraft {MC_VERSION} hat keine Server-Jar")))?;
    let server_jar = vanilla.join(format!("server-{MC_VERSION}.jar"));
    DownloadUtils::download_file(
        &server.url,
        &server_jar,
        DownloadConfig::new()
            .with_sha1(server.sha1.clone())
            .with_size(server.size as u64)
            .with_streaming(true)
            .with_retries(3),
    )
    .await?;
    // Die Versionsdatei so, wie Mojang sie ausliefert (horizon-prepare liest Libraries und Assets daraus).
    let version_json = vanilla.join(format!("{MC_VERSION}.json"));
    let raw = HTTP_CLIENT.get(&version_url).send().await?.error_for_status()?.bytes().await?;
    tokio::fs::write(&version_json, raw).await?;

    let meta_dir = LAUNCHER_DIRECTORY.meta_dir();
    let client_jar = meta_dir.join("versions").join(MC_VERSION).join(format!("{MC_VERSION}.jar"));

    progress("Bereite Minecraft in Rust vor (dauert beim ersten Mal ein paar Minuten) …", Some(0.0)).await;
    let mut child = command(&build.join(exe("horizon-prepare")))
        .current_dir(build)
        .args(["--prepare", "--complete", "--progress", "json"])
        .arg("--root")
        .arg(build)
        .arg("--output")
        .arg(resources)
        .arg("--server-jar")
        .arg(&server_jar)
        .arg("--version-json")
        .arg(&version_json)
        .arg("--client-jar")
        .arg(&client_jar)
        .arg("--libraries-dir")
        .arg(meta_dir.join("libraries"))
        .arg("--assets-dir")
        .arg(meta_dir.join("assets"))
        .arg("--java-home")
        .arg(&java_home)
        .env("JAVA_HOME", &java_home)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| AppError::Other(format!("horizon-prepare startet nicht: {e}")))?;

    let stderr = child.stderr.take();
    let stderr_task = tokio::spawn(async move {
        let mut text = String::new();
        if let Some(stderr) = stderr {
            let mut lines = tokio::io::BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                warn!("[Rust Beta] prepare: {line}");
                text = line;
            }
        }
        text
    });

    let mut last_error = None;
    if let Some(stdout) = child.stdout.take() {
        let mut lines = tokio::io::BufReader::new(stdout).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            let Ok(value) = serde_json::from_str::<serde_json::Value>(&line) else {
                info!("[Rust Beta] prepare: {line}");
                continue;
            };
            if let Some(f) = value.get("fraction").and_then(|f| f.as_f64()) {
                let f = f.clamp(0.0, 1.0);
                progress(format!("Bereite Minecraft in Rust vor … {:.0} %", f * 100.0), Some(f)).await;
            } else if let Some(message) = value.get("message").and_then(|m| m.as_str()) {
                info!("[Rust Beta] prepare: {message}");
            } else if let Some(error) = value.get("error").and_then(|m| m.as_str()) {
                last_error = Some(error.to_string());
            }
        }
    }
    let status = child.wait().await?;
    let stderr_text = stderr_task.await.unwrap_or_default();
    if !status.success() {
        let reason = last_error
            .or_else(|| (!stderr_text.is_empty()).then(|| stderr_text.trim_start_matches("error: ").to_string()))
            .unwrap_or_else(|| format!("Exit-Code {:?}", status.code()));
        return Err(AppError::Other(format!("Vorbereiten fehlgeschlagen: {reason}")));
    }
    Ok(())
}

/// Startet `horizon-client` mit dem aktiven Konto (Session-Datei, nur für den Spieler lesbar).
fn launch(build: &Path, resources: &Path, name: &str, uuid: &str, token: &str) -> Result<()> {
    let base = base_dir();
    let game = base.join("game");
    let home = base.join("home");
    let sessions = base.join("sessions");
    for dir in [&game, &home, &sessions] {
        std::fs::create_dir_all(dir)?;
    }
    // Reste von Starts, die nie angekommen sind
    if let Ok(entries) = std::fs::read_dir(&sessions) {
        for entry in entries.flatten() {
            let _ = std::fs::remove_file(entry.path());
        }
    }
    let session = sessions.join(format!("session-{}.json", uuid::Uuid::new_v4().simple()));
    let body = serde_json::json!({
        "name": name,
        "uuid": uuid,
        "access_token": token,
        "user_type": "msa",
    });
    {
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
        let mut file = options.open(&session)?;
        std::io::Write::write_all(&mut file, body.to_string().as_bytes())?;
    }

    let mut cmd = command(&build.join(exe("horizon-client")));
    cmd.current_dir(&game)
        .arg("--resources")
        .arg(resources)
        .arg("--session-file")
        .arg(&session)
        .arg("--game-dir")
        .arg(&game)
        .arg("--home")
        .arg(&home)
        .env("HORIZON_HOME", &home)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(false);
    let mut child = cmd
        .spawn()
        .map_err(|e| AppError::Other(format!("Minecraft in Rust startet nicht: {e}")))?;
    RUNNING.store(true, Ordering::SeqCst);
    tauri::async_runtime::spawn(async move {
        emit_simple("rust_beta_started").await;
        let status = child.wait().await;
        RUNNING.store(false, Ordering::SeqCst);
        let _ = std::fs::remove_file(&session);
        info!("[Rust Beta] Spiel beendet: {:?}", status.map(|s| s.code()));
        emit_simple("rust_beta_exited").await;
    });
    Ok(())
}

/// Ordner mit Welten und Logs von Minecraft in Rust öffnen.
pub fn game_dir() -> PathBuf {
    base_dir().join("game")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_the_archive_folder() {
        assert_eq!(strip_top(Path::new("horizon-windows-x64/horizon-client.exe")), Some(PathBuf::from("horizon-client.exe")));
        assert_eq!(strip_top(Path::new("horizon-windows-x64/")), None);
        assert_eq!(strip_top(Path::new("horizon-linux-x86_64/a/b")), Some(PathBuf::from("a/b")));
    }

    #[test]
    fn reads_checksums() {
        let sums = "55b17afb54469b2075951b6085d99e8410319af52eb7426c141decb8d168cf7b  horizon-linux-x86_64.tar.gz\n\
                    479c3b70c2a7f2b83b86489d6686d6ce5a9dad7334ac3349eb383c6d637adfe5 *horizon-windows-x64.zip\n";
        assert_eq!(sha256_for(sums, "horizon-windows-x64.zip").as_deref(), Some("479c3b70c2a7f2b83b86489d6686d6ce5a9dad7334ac3349eb383c6d637adfe5"));
        assert!(sha256_for(sums, "horizon-linux-x86_64.tar.gz").is_some());
        assert!(sha256_for(sums, "horizon-macos-arm64.zip").is_none());
    }

    #[test]
    fn every_desktop_has_a_build_name() {
        let name = asset_name();
        if cfg!(all(target_os = "linux", target_arch = "x86_64")) {
            assert_eq!(name, Some("horizon-linux-x86_64.tar.gz"));
        }
    }
}
