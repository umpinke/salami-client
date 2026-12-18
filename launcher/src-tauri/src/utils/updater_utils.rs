use crate::config::HTTP_CONNECT_TIMEOUT;
use crate::error::{AppError, Result as AppResult};
use log::{debug, error, info, trace, warn};
use serde::Serialize;
use std::sync::Mutex;
use std::time::Instant;
use tauri::{AppHandle, Emitter, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_updater::UpdaterExt;
use tokio::time::Duration;

const UPDATE_CHECK_TIMEOUT: Duration = Duration::from_secs(20);
const UPDATE_CHECK_CACHE_TTL: Duration = Duration::from_secs(60);

struct CachedUpdateCheck {
    checked_at: Instant,
    is_beta_channel: bool,
    result: Option<UpdateInfo>,
}

static LAST_UPDATE_CHECK: Mutex<Option<CachedUpdateCheck>> = Mutex::new(None);

fn cached_update_check(is_beta_channel: bool) -> Option<Option<UpdateInfo>> {
    let guard = LAST_UPDATE_CHECK.lock().ok()?;
    let cached = guard.as_ref()?;
    if cached.is_beta_channel != is_beta_channel
        || cached.checked_at.elapsed() > UPDATE_CHECK_CACHE_TTL
    {
        return None;
    }
    Some(cached.result.clone())
}

fn remember_update_check(is_beta_channel: bool, result: Option<UpdateInfo>) {
    if let Ok(mut guard) = LAST_UPDATE_CHECK.lock() {
        *guard = Some(CachedUpdateCheck {
            checked_at: Instant::now(),
            is_beta_channel,
            result,
        });
    }
}

/// Checks if the application is running inside a Flatpak environment.
///
/// Flatpak sets the environment variable FLATPAK_ID to the application ID of the running app.
///
/// # Returns
///
/// * `bool` - `true` if running in Flatpak, `false` otherwise.
pub fn is_flatpak() -> bool {
    let is_flatpak = std::env::var("FLATPAK_ID").is_ok();

    if is_flatpak {
        info!("Flatpak environment detected (FLATPAK_ID environment variable is set).");
    } else {
        trace!("Not running in Flatpak environment (FLATPAK_ID environment variable not found).");
    }

    is_flatpak
}

/// Salami: Endet die Adresse auf `.json`, ist sie ein statisches Manifest (z. B. `latest.json`
/// im neuesten GitHub-Release) und wird unverändert benutzt. Sonst der dynamische
/// Update-Server im NoRisk-Schema `{base}/{target}/{arch}/{current_version}`.
fn update_manifest_url(base: &str, platform_specific_target: &str) -> String {
    if base.ends_with(".json") {
        base.to_string()
    } else {
        format!(
            "{}/{}/{{{{arch}}}}/{{{{current_version}}}}",
            base, platform_specific_target
        )
    }
}

/// Update-Adressen für den Kanal aus `branding.rs`, in Abfrage-Reihenfolge (leer = Updater aus).
/// Der Beta-Kanal fragt zuerst die Beta-Updatedatei ab und fällt auf die normale zurück, falls
/// sie fehlt oder nicht erreichbar ist (der Tauri-Updater probiert die Adressen der Reihe nach).
fn configured_update_bases(is_beta_channel: bool) -> Vec<&'static str> {
    let owner = if is_beta_channel && crate::integrations::beta_access::is_owner() {
        crate::branding::UPDATE_BASE_URL_OWNER
    } else {
        None
    };
    // Owner: zuerst der Owner-Kanal (jeder Build), dann wie alle Beta-Tester
    owner
        .into_iter()
        .chain(pick_update_bases(
            is_beta_channel,
            crate::branding::UPDATE_BASE_URL,
            crate::branding::UPDATE_BASE_URL_BETA,
        ))
        .collect()
}

fn pick_update_bases(
    is_beta_channel: bool,
    stable: Option<&'static str>,
    beta: Option<&'static str>,
) -> Vec<&'static str> {
    let beta = if is_beta_channel { beta } else { None };
    beta.into_iter().chain(stable).collect()
}

/// Salami: Eintrag in `latest.json` für Linux-Installationen aus dem .deb-Paket. Tauri liest
/// sonst `linux-x86_64` – dort steht das AppImage, das ein .deb-Launcher nicht einspielen kann.
/// `release.mjs` schreibt das .deb deshalb zusätzlich unter `linux-x86_64-deb`.
fn deb_manifest_target() -> Option<String> {
    if cfg!(target_os = "linux") && std::env::var_os("APPIMAGE").is_none() {
        tauri_plugin_updater::target().map(|target| format!("{target}-deb"))
    } else {
        None
    }
}

/// Checks if an update is available and returns detailed information including the updater instance.
/// This version provides all necessary information to proceed with download/installation without redundancy.
///
/// # Arguments
///
/// * `app_handle` - The Tauri AppHandle.
/// * `is_beta_channel` - `true` to check the beta channel, `false` for stable.
///
/// # Returns
///
/// * `Result<Option<UpdateCheckResult>>` - Detailed update information with updater instance, or None if up to date.
pub async fn check_update_available_detailed(
    app_handle: &AppHandle,
    is_beta_channel: bool,
) -> AppResult<Option<UpdateCheckResult>> {
    let current_version = app_handle.package_info().version.to_string();
    let channel = if is_beta_channel { "Beta" } else { "Stable" };

    trace!(
        "Checking for available updates (detailed) (Current: {}). Channel: {}",
        current_version, channel
    );

    // Salami: Update-Endpoints kommen aus branding.rs; ohne Endpoint ist der Updater aus.
    let bases = configured_update_bases(is_beta_channel);
    if bases.is_empty() {
        debug!("Updater disabled: no update endpoint configured in branding.rs");
        return Ok(None);
    }

    let mut platform_specific_target = "{{target}}".to_string(); // Default: Tauri replaces {{target}}

    if cfg!(target_os = "linux") {
        if std::env::var("APPIMAGE").is_ok() {
            info!("Linux AppImage detected. Updater will use default target for manifest URL.");
            // platform_specific_target remains "{{target}}" for AppImage
        } else {
            // Not an AppImage, assume .deb or similar package manager context.
            let deb_target_identifier = "debian";
            info!(
                "Linux non-AppImage (e.g., .deb) detected. Modifying manifest URL to use target: {}",
                deb_target_identifier
            );
            platform_specific_target = deb_target_identifier.to_string();
        }
    }

    // Construct the final update URLs (in order: beta first, then stable)
    let mut update_urls = Vec::with_capacity(bases.len());
    for base in bases {
        let update_url_str = update_manifest_url(base, &platform_specific_target);
        trace!("Using update endpoint template: {}", update_url_str);
        update_urls.push(update_url_str.parse().map_err(|e| {
            AppError::Other(format!("Failed to parse update URL '{}': {}", update_url_str, e))
        })?);
    }

    let mut updater_builder = app_handle.updater_builder()
        .configure_client(|c| c.connect_timeout(HTTP_CONNECT_TIMEOUT))
        .endpoints(update_urls)
        .map_err(|e| AppError::Other(format!("Failed to set updater endpoints: {}", e)))?;
    if let Some(target) = deb_manifest_target() {
        updater_builder = updater_builder.target(target);
    }

    let updater = updater_builder
        .build()
        .map_err(|e| AppError::Other(format!("Failed to build updater: {}", e)))?;

    trace!("Updater built successfully. Checking for updates...");

    let check_result = tokio::time::timeout(UPDATE_CHECK_TIMEOUT, updater.check())
        .await
        .map_err(|_| {
            AppError::Other(format!(
                "Update check timed out after {:?}",
                UPDATE_CHECK_TIMEOUT
            ))
        })?;

    match check_result {
        Ok(Some(update)) => {
            let update_info = UpdateInfo {
                version: update.version.clone(),
                date: update.date.map(|d| format!("{}", d)),
                body: update.body.clone(),
                download_url: None, // TODO: Convert update.download_url to String
            };

            info!(
                "Update check: {} available (current {}, {} channel, released {:?})",
                update.version,
                current_version,
                channel,
                update.date
            );
            remember_update_check(is_beta_channel, Some(update_info.clone()));

            let result = UpdateCheckResult {
                update_info,
                updater,
                update,
            };

            Ok(Some(result))
        }
        Ok(None) => {
            info!(
                "Update check: up to date ({}, {} channel)",
                current_version, channel
            );
            remember_update_check(is_beta_channel, None);
            Ok(None)
        }
        Err(e) => {
            error!("Error during update check for {} channel: {}", channel, e);
            Err(AppError::Other(format!("Update check error: {}", e)))
        }
    }
}

/// Checks if an update is available without downloading or installing it.
///
/// This function performs the same update check logic as `check_for_updates` but only
/// returns information about available updates without triggering any downloads.
/// This is a lightweight version that only returns UpdateInfo.
///
/// # Arguments
///
/// * `app_handle` - The Tauri AppHandle.
/// * `is_beta_channel` - `true` to check the beta channel, `false` for stable.
///
/// # Returns
///
/// * `Result<Option<UpdateInfo>>` - Information about the available update, or None if up to date.
pub async fn check_update_available(
    app_handle: &AppHandle,
    is_beta_channel: bool,
) -> AppResult<Option<UpdateInfo>> {
    if let Some(cached) = cached_update_check(is_beta_channel) {
        debug!("Update check: serving cached result");
        return Ok(cached);
    }
    // Use the detailed version but only return the UpdateInfo part
    match check_update_available_detailed(app_handle, is_beta_channel).await? {
        Some(result) => Ok(Some(result.update_info)),
        None => Ok(None),
    }
}

// Define the payload structure for updater status events
#[derive(Clone, Serialize)] // Add derive macros
struct UpdaterStatusPayload {
    message: String,
    status: String, // Use String for simplicity, map specific statuses when emitting
    progress: Option<u64>,
    total: Option<u64>,
    chunk: Option<u64>,
}

// Structure to hold available update information
#[derive(Clone, Debug, Serialize)]
pub struct UpdateInfo {
    pub version: String,
    pub date: Option<String>,
    pub body: Option<String>,
    pub download_url: Option<String>,
}

// Structure to hold update information along with the updater instance
pub struct UpdateCheckResult {
    pub update_info: UpdateInfo,
    pub updater: tauri_plugin_updater::Updater,
    pub update: tauri_plugin_updater::Update,
}

// Helper function to emit status updates
pub fn emit_status(
    app_handle: &AppHandle,
    status: &str,
    message: String,
    progress_info: Option<(u64, u64)>,
) {
    let payload = UpdaterStatusPayload {
        message,
        status: status.to_string(),
        progress: progress_info.map(|(chunk, total)| chunk * 100 / total.max(1)),
        total: progress_info.map(|(_, total)| total),
        chunk: progress_info.map(|(chunk, _)| chunk),
    };
    if let Err(e) = app_handle.emit("updater_status", payload) {
        error!("Failed to emit updater status event: {}", e);
    }
}

/// Creates and configures the dedicated updater window.
///
/// # Arguments
///
/// * `app_handle` - The Tauri AppHandle.
///
/// # Returns
///
/// * `Result<WebviewWindow>` - The created Tauri webview window instance or an error.
pub async fn create_updater_window(app_handle: &AppHandle) -> tauri::Result<WebviewWindow> {
    trace!("Creating updater window...");
    let window = WebviewWindowBuilder::new(
        app_handle,
        "updater",                              // Unique label
        WebviewUrl::App("updater.html".into()), // Load local HTML file
    )
    .title(format!("{} · Update", crate::branding::PRODUCT_NAME))
    .inner_size(325.0, 400.0)
    .resizable(false)
    .center()
    .decorations(false) // Optional: remove window chrome
    .skip_taskbar(false) // Optional: hide from taskbar
    .always_on_top(false) // Keep updater visible
    .visible(false) // Start hidden, show when needed
    .build()?;

    trace!("Updater window created successfully (label: 'updater').");
    Ok(window)
}

/// Downloads and installs an available update, then restarts the application.
/// This is a public version of handle_update for use in commands.
///
/// # Arguments
///
/// * `app_handle` - The Tauri AppHandle.
/// * `is_beta_channel` - `true` to check the beta channel, `false` for stable.
///
/// # Returns
///
/// * `Result<(), AppError>` - Ok if update was successful, Error otherwise.
pub async fn download_and_install_update(
    app_handle: &AppHandle,
    is_beta_channel: bool,
) -> AppResult<()> {
    info!("Starting manual update download and installation process...");

    // Check for available updates with detailed information
    match check_update_available_detailed(app_handle, is_beta_channel).await? {
        Some(update_check_result) => {
            info!("Update available: {}. Proceeding with download...", update_check_result.update_info.version);

            // Use the update object directly from the check result
            handle_update(update_check_result.update, app_handle.clone()).await
        }
        None => {
            info!("No update available to download");
            Err(AppError::Other("No update available".to_string()))
        }
    }
}

/// Versucht, ein gefundenes Update herunterzuladen, zu installieren und ggf. die App neu zu starten.
async fn handle_update(
    update: tauri_plugin_updater::Update,
    app_handle: AppHandle,
) -> AppResult<()> {
    info!("Attempting to automatically download and install update...");
    emit_status(
        &app_handle,
        "pending",
        "Update found, preparing download...".to_string(),
        None,
    );

    // --- Debug Delay 1 ---
    #[cfg(debug_assertions)]
    {
        info!("DEBUG: Pausing after 'pending' status...");
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
    // --- End Debug Delay ---

    let app_handle_progress = app_handle.clone();
    let mut total_downloaded: u64 = 0; // Track total downloaded bytes

    // Define closures for download progress and finish
    let on_chunk = move |chunk_length: usize, content_length: Option<u64>| {
        let chunk_u64 = chunk_length as u64;
        total_downloaded += chunk_u64; // Accumulate downloaded bytes
        let total_u64_opt = content_length;

        if let Some(total_u64) = total_u64_opt {
            // Use total_downloaded for the message and progress calculation
            let msg = format!(
                "Downloading update: {} / {} bytes",
                total_downloaded, total_u64
            );
            // Log the cumulative progress
            info!("{}", msg);
            // Pass the cumulative total_downloaded to emit_status
            emit_status(
                &app_handle_progress,
                "downloading",
                msg,
                Some((total_downloaded, total_u64)),
            );
        } else {
            // Handle download without total size known
            let msg = format!("Downloading update: {} bytes", total_downloaded); // Show accumulated bytes
            info!("{}", msg);
            let payload = UpdaterStatusPayload {
                message: msg,
                status: "downloading".to_string(),
                progress: None, // No percentage available
                total: None,
                chunk: Some(total_downloaded), // Send accumulated bytes
            };
            if let Err(e) = app_handle_progress.emit("updater_status", payload) {
                error!("Failed to emit updater status event (no total): {}", e);
            }
        }
    };
    let on_download_finish = || {
        info!("Download complete. Preparing installation...");
    };

    // --- Step 1: Download the update ---
    info!("Starting update download...");
    let bytes = update
        .download(on_chunk, on_download_finish) // Use the download method
        .await
        .map_err(|e| {
            error!("Update download failed: {}", e);
            // Convert updater::Error to AppError::Other for download step
            AppError::Other(format!("Updater download error: {}", e))
        })?;
    info!(
        "Update download finished successfully ({} bytes).",
        bytes.len()
    );

    // Salami: Die Versionsnummer in latest.json ist nicht unterschrieben, der Dateiname in der
    // Signatur schon. Passen beide nicht zusammen, schiebt jemand eine alte Version als Update unter.
    if !signed_for_version(&update.signature, &update.version) {
        error!("Signature does not belong to version {}", update.version);
        return Err(AppError::Other(
            "The update does not belong to the announced version".to_string(),
        ));
    }

    // --- Debug Delay 2 ---
    #[cfg(debug_assertions)]
    {
        info!("DEBUG: Pausing after download completed...");
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
    // --- End Debug Delay ---

    // --- Step 2: Install the update ---
    // This block can be commented out for testing to prevent actual installation
    /* START INSTALL BLOCK */
    info!("Starting update installation...");
    update
        .install(bytes) // Use the install method with the downloaded bytes
        .map_err(|e| {
            error!("Update installation failed: {}", e);
            // Convert updater::Error to AppError::Other for install step
            AppError::Other(format!("Updater install error: {}", e))
        })?;
    // Simulate install time if commented out
    #[cfg(debug_assertions)]
    if true {
        // Change to check if install block IS commented out if needed
        info!("DEBUG: Simulating installation time...");
        tokio::time::sleep(Duration::from_secs(2)).await;
        info!("DEBUG: Simulated installation finished.");
    } else {
        info!("DEBUG: Installation block active (no extra delay added here).");
    }
    // Remove the line below if install block is active
    info!("Skipping actual installation (commented out).");
    /* END INSTALL BLOCK */

    // Emit final statuses after successful install (or after download if install is commented out)
    emit_status(
        &app_handle,
        "installing",
        "Installation complete.".to_string(),
        None,
    );
    emit_status(
        &app_handle,
        "finished",
        "Update installed successfully!".to_string(),
        None,
    );

    #[cfg(not(target_os = "windows"))]
    {
        info!("Attempting to restart the application (non-Windows)...");
        app_handle.restart();
    }

    Ok(())
}

/// Prüft auf Anwendungsupdates für den spezifizierten Kanal.
///
/// # Arguments
///
/// * `app_handle` - The Tauri AppHandle.
/// * `is_beta_channel` - `true` to check the beta channel, `false` for stable.
/// * `updater_window` - An optional WebviewWindow handle to show the updater window.
pub async fn check_for_updates(
    app_handle: AppHandle,
    is_beta_channel: bool,
    updater_window: Option<WebviewWindow>,
) {
    let current_version = app_handle.package_info().version.to_string();
    let channel = if is_beta_channel { "Beta" } else { "Stable" };
    let final_status: String;
    let final_message: String;

    info!(
        "Checking for updates (Current: {}). Channel: {}",
        current_version, channel
    );
    emit_status(
        &app_handle,
        "checking",
        format!("Checking for {} updates...", channel),
        None,
    );

    // Salami: Update-Endpoints kommen aus branding.rs; ohne Endpoint ist der Updater aus.
    let bases = configured_update_bases(is_beta_channel);
    if bases.is_empty() {
        info!("Updater disabled: no update endpoint configured in branding.rs");
        emit_status(&app_handle, "uptodate", "Application is up to date.".to_string(), None);
        emit_status(&app_handle, "close", "Application is up to date.".to_string(), None);
        return;
    }

    let mut platform_specific_target = "{{target}}".to_string(); // Default: Tauri replaces {{target}}

    if cfg!(target_os = "linux") {
        if std::env::var("APPIMAGE").is_ok() {
            info!("Linux AppImage detected. Updater will use default target for manifest URL.");
            // platform_specific_target remains "{{target}}" for AppImage
        } else {
            // Not an AppImage, assume .deb or similar package manager context.
            // The server must be configured to serve a .deb manifest for this specific target string.
            // IMPORTANT: "debian" is a placeholder. Confirm with your backend/server team
            // what target string they expect for .deb packages (e.g., "debian", "linux-deb").
            let deb_target_identifier = "debian";
            info!(
                "Linux non-AppImage (e.g., .deb) detected. Modifying manifest URL to use target: {}",
                deb_target_identifier
            );
            platform_specific_target = deb_target_identifier.to_string();
        }
    }

    // Construct the final update URL string
    // Tauri will replace {{arch}} and {{current_version}}.
    // {{target}} will also be replaced by Tauri *if* platform_specific_target is "{{target}}".
    // Otherwise, our specific target (e.g., "debian") is used directly.
    let mut update_urls = Vec::with_capacity(bases.len());
    for base in bases {
        let update_url_str = update_manifest_url(base, &platform_specific_target);
        info!("Using update endpoint template: {}", update_url_str);
        match update_url_str.parse() {
            Ok(url) => update_urls.push(url),
            Err(e) => {
                error!("Failed to parse update URL '{}': {}", update_url_str, e);
                final_status = "error".to_string();
                final_message = format!("Failed to parse update URL: {}", e);
                emit_status(&app_handle, &final_status, final_message.clone(), None);
                emit_status(&app_handle, "close", final_message.clone(), None);
                return;
            }
        }
    }

    let updater_result = app_handle
        .updater_builder()
        .configure_client(|c| c.connect_timeout(HTTP_CONNECT_TIMEOUT))
        .endpoints(update_urls)
        .map(|builder| match deb_manifest_target() {
            Some(target) => builder.target(target),
            None => builder,
        });

    let updater = match updater_result {
        Ok(builder) => match builder.build() {
            Ok(updater) => updater,
            Err(e) => {
                error!("Failed to build updater: {}", e);
                final_status = "error".to_string();
                final_message = format!("Failed to build updater: {}", e);
                emit_status(&app_handle, &final_status, final_message.clone(), None);
                emit_status(&app_handle, "close", final_message.clone(), None);
                return;
            }
        },
        Err(e) => {
            error!("Failed to set updater endpoints: {}", e);
            final_status = "error".to_string();
            final_message = format!("Failed to set updater endpoints: {}", e);
            emit_status(&app_handle, &final_status, final_message.clone(), None);
            emit_status(&app_handle, "close", final_message.clone(), None);
            return;
        }
    };

    info!("Updater built successfully. Checking for updates...");

    let check_result = match tokio::time::timeout(UPDATE_CHECK_TIMEOUT, updater.check()).await {
        Ok(result) => result,
        Err(_) => {
            warn!(
                "Update check for {} channel timed out after {:?}. Continuing without updating.",
                channel, UPDATE_CHECK_TIMEOUT
            );
            emit_status(
                &app_handle,
                "close",
                "Update check timed out. Starting without update.".to_string(),
                None,
            );
            return;
        }
    };

    match check_result {
        Ok(Some(update)) => {
            let update_version = update.version.clone();
            info!(
                "Update available: Version {}, Released: {:?}, Body:\n{}",
                update.version,
                update.date,
                update.body.as_deref().unwrap_or_default()
            );

            if let Some(win) = &updater_window {
                info!("Update found. Showing updater window...");
                if let Err(e) = win.show() {
                    error!("Failed to show updater window: {}", e);
                }
            } else {
                warn!("Update found, but no updater window handle available to show.");
            }

            emit_status(
                &app_handle,
                "pending",
                format!("Update {} found!", update_version),
                None,
            );

            match handle_update(update, app_handle.clone()).await {
                Ok(_) => {
                    final_status = "finished".to_string();
                    final_message = "Update successful.".to_string();
                }
                Err(e) => {
                    final_status = "error".to_string();
                    final_message = format!("Update download/install failed: {}", e);
                    emit_status(&app_handle, &final_status, final_message.clone(), None);
                }
            }
        }
        Ok(None) => {
            info!("No update available for the {} channel.", channel);
            final_status = "uptodate".to_string();
            final_message = "Application is up to date.".to_string();
            emit_status(&app_handle, &final_status, final_message.clone(), None);
        }
        Err(e) => {
            error!("Error during update check for {} channel: {}", channel, e);
            final_status = "error".to_string();
            final_message = format!("Update check error: {}", e);
            emit_status(&app_handle, &final_status, final_message.clone(), None);
        }
    }

    //TODO: Remove this line when the updater is fully implemented
    emit_status(&app_handle, "close", final_message.clone(), None);
    trace!(
        "Update check process fully completed (Status: {}). Final Message: {}",
        final_status, final_message
    );
}

#[cfg(test)]
mod update_manifest_tests {
    use super::{pick_update_bases, update_manifest_url};

    #[test]
    fn beta_channel_asks_beta_first_then_stable() {
        let stable = Some("https://example.org/latest.json");
        assert_eq!(pick_update_bases(true, stable, None), vec!["https://example.org/latest.json"]);
        assert_eq!(pick_update_bases(true, stable, Some("beta")), vec!["beta", "https://example.org/latest.json"]);
        assert_eq!(pick_update_bases(false, stable, Some("beta")), vec!["https://example.org/latest.json"]);
        assert!(pick_update_bases(false, None, Some("beta")).is_empty());
    }

    #[test]
    fn static_manifest_is_used_as_is() {
        let url = "https://github.com/x/salami-client/releases/latest/download/latest.json";
        assert_eq!(update_manifest_url(url, "{{target}}"), url);
    }

    #[test]
    fn dynamic_server_gets_target_arch_and_version() {
        assert_eq!(
            update_manifest_url("https://updates.example.org", "{{target}}"),
            "https://updates.example.org/{{target}}/{{arch}}/{{current_version}}"
        );
    }
}

/// Nennt der (mit unterschriebene) Kommentar der Update-Signatur genau diese Version, z. B.
/// `file:Salami-Client_2.1.1_x64-setup.exe`? Die Signatur selbst prüft der Updater beim Download.
fn signed_for_version(signature: &str, version: &str) -> bool {
    use base64::Engine;
    let Some(text) = base64::engine::general_purpose::STANDARD
        .decode(signature.trim())
        .ok()
        .and_then(|bytes| String::from_utf8(bytes).ok())
    else {
        return false;
    };
    // Nur Zeile 3 ist unterschrieben, Zeile 1 („untrusted comment“) nicht
    text.lines()
        .nth(2)
        .and_then(|line| line.strip_prefix("trusted comment:"))
        .and_then(|comment| comment.split_once("file:"))
        .is_some_and(|(_, file)| file.contains(&format!("_{}_", version)))
}

#[cfg(test)]
mod signed_version_tests {
    use super::signed_for_version;
    use base64::Engine;

    fn signature(first: &str, file: &str) -> String {
        base64::engine::general_purpose::STANDARD.encode(format!(
            "untrusted comment: {first}\nRUabc\ntrusted comment: timestamp:1797417643\tfile:{file}\nxyz\n"
        ))
    }

    #[test]
    fn version_must_match_the_signed_file_name() {
        let ok = signature("x", "Salami-Client_2.1.1_x64-setup.exe");
        assert!(signed_for_version(&ok, "2.1.1"));
        assert!(!signed_for_version(&ok, "2.1.10"));
        assert!(!signed_for_version(&ok, "9.9.9"));
        let beta = signature("x", "Salami-Client_2.1.2-beta.1_Linux.AppImage");
        assert!(signed_for_version(&beta, "2.1.2-beta.1"));
        assert!(!signed_for_version(&beta, "2.1.2"));
        let forged = signature("file:Salami-Client_9.9.9_x64-setup.exe", "Salami-Client_1.0.0_x64-setup.exe");
        assert!(!signed_for_version(&forged, "9.9.9"));
        assert!(!signed_for_version("kein base64!", "2.1.1"));
    }
}
