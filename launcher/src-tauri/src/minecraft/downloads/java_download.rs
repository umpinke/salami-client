use crate::config::HTTP_CLIENT;
use crate::error::{AppError, Result};
use crate::minecraft::dto::{JavaDistribution, ZuluApiResponse};
use crate::state::State;
use crate::utils::download_utils::{DownloadConfig, DownloadUtils};
use crate::utils::system_info::{Architecture, OperatingSystem, ARCHITECTURE, OS};
use async_zip::tokio::read::seek::ZipFileReader;
use flate2::read::GzDecoder;
use futures::future::try_join_all;
use log::{debug, error, info};
use std::io::Cursor;
use std::path::{Path, PathBuf};
use tar::Archive;
use tokio::fs;
use tokio::io::BufReader;
use tokio_util::compat::FuturesAsyncReadCompatExt;

const JAVA_DIR: &str = "java";

// Legacy Java component that requires x86_64 Java on ARM64 Macs
const LEGACY_JAVA_COMPONENT: &str = "jre-legacy";

/// Salami: erste Versionen mit behobener Base64-Lücke (CVE-2026-114938). Ältere lädt der Launcher neu.
fn first_safe_version(major: u32) -> Option<&'static [u32]> {
    match major {
        17 => Some(&[17, 0, 21, 1]),
        21 => Some(&[21, 0, 13, 1]),
        25 => Some(&[25, 0, 5, 1]),
        _ => None,
    }
}

/// „21.0.13.1“ → [21, 0, 13, 1]; das alte „1.8.0_292“ → [8, 0, 292]. Zusätze wie „-ea“ oder „+7“ zählen nicht.
fn parse_version(text: &str) -> Option<Vec<u32>> {
    let numbers = text.split(['-', '+']).next()?;
    let mut parts = numbers
        .split(['.', '_'])
        .map(|part| part.parse::<u32>().ok())
        .collect::<Option<Vec<_>>>()?;
    if parts.len() > 1 && parts[0] == 1 {
        parts.remove(0);
    }
    Some(parts)
}

/// Version aus der Datei `release`, die jedes Java neben seinem `bin`-Ordner hat.
pub async fn installed_java_version(java_binary: &Path) -> Option<Vec<u32>> {
    let home = java_binary.parent()?.parent()?;
    let release = fs::read_to_string(home.join("release")).await.ok()?;
    let line = release.lines().find_map(|l| l.trim().strip_prefix("JAVA_VERSION="))?;
    parse_version(line.trim().trim_matches('"'))
}

/// Bekannt und zu alt? Lässt sich die Version nicht lesen, bleibt es beim vorhandenen Java (der Schutzschalter gilt trotzdem).
fn is_outdated(version: Option<&[u32]>) -> bool {
    let Some(version) = version else { return false };
    version
        .first()
        .and_then(|major| first_safe_version(*major))
        .is_some_and(|safe| version < safe)
}

/// Schaltet den betroffenen Code in jedem Java ab 11 ab, auch in einem selbst gewählten. Java 8 kennt die Option nicht und
/// würde damit nicht starten.
pub fn base64_guard(version: Option<&[u32]>, required_major: u32) -> Option<&'static str> {
    let major = version.and_then(|v| v.first().copied()).unwrap_or(required_major);
    (major >= 11).then_some("-XX:-UseBASE64Intrinsics")
}

pub struct JavaDownloadService {
    base_path: PathBuf,
}

impl JavaDownloadService {
    pub fn new() -> Self {
        let base_path = crate::config::standard_meta_dir().join(JAVA_DIR);
        Self {
            base_path,
        }
    }

    // Check if we need to use x86_64 Java based on the Java component
    pub fn needs_x86_64_java(&self, java_component: Option<&str>) -> bool {
        // Only needed on Apple Silicon Macs
        if !cfg!(target_os = "macos") || ARCHITECTURE != Architecture::AARCH64 {
            return false;
        }

        // Check if this is a legacy Java component
        match java_component {
            Some(component) if component == LEGACY_JAVA_COMPONENT => {
                info!("⚠️ Legacy Java component '{}' detected on Apple Silicon. Will use x86_64 Java for compatibility.", component);
                true
            }
            _ => false,
        }
    }

    pub async fn get_or_download_java(
        &self,
        version: u32,
        distribution: &JavaDistribution,
        java_component: Option<&str>,
    ) -> Result<PathBuf> {
        info!("Checking Java version: {}", version);

        // Handle architecture override for legacy Java component on ARM64 Mac
        let force_x86_64 = self.needs_x86_64_java(java_component);

        // Check if Java is already downloaded
        if let Ok(java_binary) = self
            .find_java_binary(distribution, &version, force_x86_64)
            .await
        {
            let installed = installed_java_version(&java_binary).await;
            if !is_outdated(installed.as_deref()) {
                info!("Found existing Java installation at: {:?}", java_binary);
                return Ok(java_binary);
            }
            // Salami: Das alte Java bleibt liegen – ein laufendes Spiel könnte es noch benutzen
            info!("Java {:?} has a known security issue, updating", installed);
            return match self.update_java(version, distribution, force_x86_64).await {
                Ok(updated) => Ok(updated),
                Err(e) => {
                    log::warn!("Java update failed, using the existing one this time: {}", e);
                    Ok(java_binary)
                }
            };
        }

        // Download and setup Java
        info!("Downloading Java {}...", version);
        self.download_java(version, distribution, force_x86_64)
            .await?;

        // Find and return Java binary
        self.find_java_binary(distribution, &version, force_x86_64)
            .await
    }

    fn runtime_dir(&self, distribution: &JavaDistribution, version: u32, force_x86_64: bool) -> PathBuf {
        let arch_suffix = if force_x86_64 { "_x86_64" } else { "" };
        self.base_path
            .join(format!("{}_{}{}", distribution.get_name(), version, arch_suffix))
    }

    /// Ordner fürs erneuerte Java, z. B. `zulu_21-21.0.13.1`. Er entsteht erst durch Umbenennen, ist also immer vollständig.
    fn updated_dir(&self, distribution: &JavaDistribution, version: u32, force_x86_64: bool) -> Option<PathBuf> {
        let safe = first_safe_version(version)?;
        let safe = safe.iter().map(u32::to_string).collect::<Vec<_>>().join(".");
        let mut name = self
            .runtime_dir(distribution, version, force_x86_64)
            .into_os_string();
        name.push(format!("-{safe}"));
        Some(name.into())
    }

    async fn update_java(
        &self,
        version: u32,
        distribution: &JavaDistribution,
        force_x86_64: bool,
    ) -> Result<PathBuf> {
        let target = self
            .updated_dir(distribution, version, force_x86_64)
            .ok_or_else(|| AppError::JavaDownload(format!("No update known for Java {}", version)))?;
        if !target.exists() {
            let staging = self.base_path.join(format!("update-{}", uuid::Uuid::new_v4()));
            let result = async {
                self.download_java_to(version, distribution, force_x86_64, &staging).await?;
                let binary = self.find_java_binary_in(&staging).await?;
                let fresh = installed_java_version(&binary).await;
                if fresh.is_none() || is_outdated(fresh.as_deref()) {
                    return Err(AppError::JavaDownload(format!("Downloaded Java is not newer: {:?}", fresh)));
                }
                // Zwei Starts gleichzeitig: Der erste gewinnt, der zweite nimmt dessen Ordner
                if let Err(e) = fs::rename(&staging, &target).await {
                    if !target.exists() {
                        return Err(e.into());
                    }
                }
                Ok(())
            }
            .await;
            let _ = fs::remove_dir_all(&staging).await;
            result?;
        }
        self.find_java_binary_in(&target).await
    }

    pub async fn download_java(
        &self,
        version: u32,
        distribution: &JavaDistribution,
        force_x86_64: bool,
    ) -> Result<PathBuf> {
        let version_dir = self.runtime_dir(distribution, version, force_x86_64);
        self.download_java_to(version, distribution, force_x86_64, &version_dir).await?;
        Ok(version_dir)
    }

    async fn download_java_to(
        &self,
        version: u32,
        distribution: &JavaDistribution,
        force_x86_64: bool,
        version_dir: &PathBuf,
    ) -> Result<()> {
        let arch_suffix = if force_x86_64 { "_x86_64" } else { "" };
        info!(
            "Downloading Java {} for distribution: {}{}",
            version,
            distribution.get_name(),
            arch_suffix
        );

        // Get the initial URL
        let initial_url = distribution.get_url(&version, force_x86_64)?;
        info!("Java Download URL: {}", initial_url);

        // For Zulu, we need to make an extra API call to get the actual download URL
        let mut expected_sha256: Option<String> = None;
        let download_url = if distribution.requires_api_response() {
            info!("Fetching actual download URL from Zulu API...");
            let response = HTTP_CLIENT
                .get(&initial_url)
                .header("Accept", "application/json")
                .send()
                .await
                .map_err(|e| AppError::JavaDownload(format!("Failed to fetch Zulu API: {}", e)))?;

            if !response.status().is_success() {
                return Err(AppError::JavaDownload(format!(
                    "Zulu API returned error status: {}",
                    response.status()
                )));
            }

            // Parse the JSON response
            let zulu_response: ZuluApiResponse = response.json().await.map_err(|e| {
                AppError::JavaDownload(format!("Failed to parse Zulu API response: {}", e))
            })?;

            info!("Actual download URL: {}", zulu_response.url);
            // Salami: nur https vom Azul-CDN, Prüfsumme aus der API übernehmen
            let host_ok = url::Url::parse(&zulu_response.url)
                .ok()
                .filter(|u| u.scheme() == "https")
                .and_then(|u| u.host_str().map(|h| h.eq_ignore_ascii_case("cdn.azul.com")))
                .unwrap_or(false);
            if !host_ok {
                return Err(AppError::JavaDownload(format!(
                    "Unexpected Java download location: {}",
                    zulu_response.url
                )));
            }
            expected_sha256 = zulu_response
                .sha256_hash
                .filter(|h| h.len() == 64 && h.chars().all(|c| c.is_ascii_hexdigit()));
            zulu_response.url
        } else {
            initial_url
        };

        fs::create_dir_all(version_dir).await?;

        // Save the downloaded file
        let archive_path = version_dir.join(format!("java.{}", OS.get_archive_type()?));

        // Download Java archive using the centralized utility (fixes issue #1203)
        let mut config = DownloadConfig::new()
            .with_streaming(true)  // Java archives are large files
            .with_retries(3)  // Built-in retry logic for network issues
            .with_force_overwrite(true);  // Always download fresh Java
        if let Some(sha256) = expected_sha256 {
            config = config.with_sha256(sha256);
        }

        DownloadUtils::download_file(&download_url, &archive_path, config)
            .await
            .map_err(|e| AppError::JavaDownload(format!("Failed to download Java archive: {}", e)))?;

        // Extract the archive
        self.extract_java_archive(&archive_path, version_dir)
            .await?;

        // Clean up the archive
        fs::remove_file(&archive_path).await?;

        Ok(())
    }

    async fn extract_java_archive(
        &self,
        archive_path: &PathBuf,
        target_dir: &PathBuf,
    ) -> Result<()> {
        info!(
            "Extracting Java archive: {:?} to {:?}",
            archive_path, target_dir
        );

        match OS {
            OperatingSystem::WINDOWS => {
                let state = State::get().await?;
                let io_semaphore = state.io_semaphore.clone();

                // Initial open for listing entries and determining root_dir
                let file_for_listing = tokio::fs::File::open(archive_path).await.map_err(|e| {
                    error!(
                        "Failed to open Java ZIP for listing {:?}: {}",
                        archive_path, e
                    );
                    AppError::JavaDownload(format!("ZIP Open error for listing: {}", e))
                })?;
                let mut buf_reader_listing = BufReader::new(file_for_listing);
                let zip_lister = ZipFileReader::with_tokio(&mut buf_reader_listing)
                    .await
                    .map_err(|e| {
                        error!("Failed to read Java ZIP for listing: {}", e);
                        AppError::JavaDownload(format!("ZIP Read error for listing: {}", e))
                    })?;

                let entries_meta = zip_lister
                    .file()
                    .entries()
                    .iter()
                    .enumerate()
                    .map(|(idx, e)| {
                        let filename = e.filename().as_str().unwrap_or("").to_string();
                        let is_dir = e.dir().unwrap_or(false);
                        let uncompressed_size = e.uncompressed_size();
                        (idx, filename, is_dir, uncompressed_size)
                    })
                    .collect::<Vec<_>>();

                // Determine the common root directory from the collected metadata
                let mut root_dir_prefix: Option<String> = None;
                for (_, path_str, is_dir, _) in &entries_meta {
                    if *is_dir && path_str.chars().filter(|&c| c == '/').count() == 1 {
                        root_dir_prefix = Some(path_str.clone());
                        debug!(
                            "Detected Java archive root directory: {:?}",
                            root_dir_prefix
                        );
                        break;
                    }
                }
                // Drop the lister and its file handle, we have the metadata needed.
                drop(zip_lister);
                drop(buf_reader_listing);

                let mut extraction_tasks = Vec::new();

                for (original_entry_index, full_path_str, is_entry_dir, entry_size) in entries_meta
                {
                    // Calculate the path relative to target_dir, stripping the root_dir_prefix if present
                    let relative_path_str = if let Some(ref root) = root_dir_prefix {
                        if full_path_str.starts_with(root) && full_path_str != *root {
                            full_path_str[root.len()..].to_string()
                        } else if full_path_str == *root {
                            continue; // Skip the root directory entry itself
                        } else {
                            full_path_str.to_string() // Should not happen if root_dir_prefix is determined correctly
                        }
                    } else {
                        full_path_str.to_string()
                    };

                    if relative_path_str.is_empty() {
                        continue;
                    }

                    // Salami: Zip-Slip verhindern
                    let Some(final_dest_path) =
                        crate::utils::import_safety::safe_archive_join(&target_dir, &relative_path_str)
                    else {
                        log::warn!("Skipping unsafe Java archive entry: {}", full_path_str);
                        continue;
                    };

                    let task_archive_path = archive_path.clone();
                    let task_io_semaphore = io_semaphore.clone();
                    let task_final_dest_path = final_dest_path.clone();
                    // original_entry_index is already defined from the loop

                    if is_entry_dir {
                        extraction_tasks.push(tokio::spawn(async move {
                            let _permit = task_io_semaphore.acquire().await.map_err(|e| {
                                error!(
                                    "Java Task: Failed to acquire semaphore for dir {}: {}",
                                    task_final_dest_path.display(),
                                    e
                                );
                                AppError::JavaDownload(format!(
                                    "Semaphore error for dir {}: {}",
                                    task_final_dest_path.display(),
                                    e
                                ))
                            })?;
                            if !task_final_dest_path.exists() {
                                debug!("Java Task: Creating directory: {:?}", task_final_dest_path);
                                fs::create_dir_all(&task_final_dest_path)
                                    .await
                                    .map_err(|e| {
                                        error!(
                                            "Java Task: Failed to create dir {:?}: {}",
                                            task_final_dest_path, e
                                        );
                                        AppError::JavaDownload(format!("Create dir error: {}", e))
                                    })?;
                            }
                            Ok::<(), AppError>(())
                        }));
                    } else {
                        info!(
                            "Java Task: Queueing concurrent streaming for '{}' -> {:?} (Size: {} bytes)",
                            full_path_str, task_final_dest_path, entry_size
                        );
                        extraction_tasks.push(tokio::spawn(async move {
                            let _permit = task_io_semaphore.acquire().await.map_err(|e| {
                                error!(
                                    "Java Task: Failed to acquire semaphore for '{}': {}",
                                    task_final_dest_path.display(),
                                    e
                                );
                                AppError::JavaDownload(format!(
                                    "Semaphore error for '{}': {}",
                                    task_final_dest_path.display(),
                                    e
                                ))
                            })?;

                            if let Some(parent) = task_final_dest_path.parent() {
                                if !parent.exists() {
                                    fs::create_dir_all(parent).await.map_err(|e| {
                                        error!(
                                            "Java Task: Failed to create parent for '{}': {}",
                                            task_final_dest_path.display(),
                                            e
                                        );
                                        AppError::JavaDownload(format!(
                                            "Create parent error: {}",
                                            e
                                        ))
                                    })?;
                                }
                            }

                            let task_file = tokio::fs::File::open(&task_archive_path)
                                .await
                                .map_err(|e| {
                                    error!(
                                        "Java Task: Failed to open archive {:?}: {}",
                                        task_archive_path, e
                                    );
                                    AppError::JavaDownload(format!("ZIP Open error in task: {}", e))
                                })?;
                            let mut task_buf_reader = BufReader::new(task_file);
                            let mut task_zip_reader =
                                ZipFileReader::with_tokio(&mut task_buf_reader)
                                    .await
                                    .map_err(|e| {
                                        error!(
                                            "Java Task: Failed to read archive as ZIP for '{}': {}",
                                            task_final_dest_path.display(),
                                            e
                                        );
                                        AppError::JavaDownload(format!(
                                            "ZIP Read error in task for {}: {}",
                                            task_final_dest_path.display(),
                                            e
                                        ))
                                    })?;

                            let entry_reader_futures = task_zip_reader
                                .reader_without_entry(original_entry_index)
                                .await
                                .map_err(|e| {
                                    error!(
                                    "Java Task: Failed to get entry reader for '{}' (index {}): {}",
                                    task_final_dest_path.display(), original_entry_index, e
                                );
                                    AppError::JavaDownload(format!(
                                        "Entry reader error for {}: {}",
                                        task_final_dest_path.display(),
                                        e
                                    ))
                                })?;
                            let mut entry_reader_tokio = entry_reader_futures.compat();

                            let mut file_writer =
                                fs::File::create(&task_final_dest_path).await.map_err(|e| {
                                    error!(
                                        "Java Task: Failed to create dest file {:?}: {}",
                                        task_final_dest_path, e
                                    );
                                    AppError::JavaDownload(format!("File create error: {}", e))
                                })?;

                            let bytes_copied =
                                tokio::io::copy(&mut entry_reader_tokio, &mut file_writer)
                                    .await
                                    .map_err(|e| {
                                        error!(
                                            "Java Task: Failed to stream for '{}' to {:?}: {}",
                                            task_final_dest_path.display(),
                                            task_final_dest_path,
                                            e
                                        );
                                        AppError::JavaDownload(format!(
                                            "Streaming copy error: {}",
                                            e
                                        ))
                                    })?;

                            debug!(
                                "Java Task: Streamed {} bytes for: {}",
                                bytes_copied,
                                task_final_dest_path.display()
                            );
                            Ok::<(), AppError>(())
                        }));
                    }
                }

                if !extraction_tasks.is_empty() {
                    info!(
                        "Java Task: Waiting for {} extraction tasks to complete...",
                        extraction_tasks.len()
                    );
                    let results = try_join_all(extraction_tasks).await.map_err(|e| {
                        error!("Error joining Java extraction tasks: {}", e);
                        AppError::JavaDownload(format!("Java extraction tasks panicked: {}", e))
                    })?;

                    for result in results {
                        result?;
                    }
                    info!("Java Task: Successfully extracted all queued Java files.");
                } else {
                    info!("Java Task: No files found or queued for extraction.");
                }
            }
            OperatingSystem::LINUX | OperatingSystem::OSX => {
                // Read the entire archive into memory
                let bytes = fs::read(archive_path).await?;
                let cursor = Cursor::new(bytes);
                let gz = GzDecoder::new(cursor);
                let mut archive = Archive::new(gz);

                // First, find the root directory name
                let mut root_dir = String::new();

                for entry in archive.entries()? {
                    let entry = entry?;
                    let path = entry.path()?;

                    if path.components().count() == 1 {
                        if let Some(name) = path
                            .components()
                            .next()
                            .and_then(|c| c.as_os_str().to_str())
                        {
                            root_dir = name.to_string();
                            break;
                        }
                    }
                }

                // Re-read the archive since we consumed it
                let bytes = fs::read(archive_path).await?;
                let cursor = Cursor::new(bytes);
                let gz = GzDecoder::new(cursor);
                let mut archive = Archive::new(gz);

                // Process entries, skipping the root directory
                for entry_result in archive.entries()? {
                    let mut entry = entry_result?;
                    let path = entry.path()?.to_path_buf();

                    // Skip the root directory itself
                    if path.to_string_lossy() == root_dir {
                        continue;
                    }

                    // Create the path without the root directory
                    let relative_path = if let Ok(rel_path) = path.strip_prefix(&root_dir) {
                        rel_path.to_path_buf()
                    } else {
                        // If stripping fails, just use the original path
                        path
                    };

                    // Skip empty paths
                    if relative_path.as_os_str().is_empty() {
                        continue;
                    }

                    // Salami: kein Zip-Slip, keine Hardlinks, Symlinks nur innerhalb des Ordners
                    let Some(target_path) =
                        crate::utils::import_safety::safe_archive_join(target_dir, &relative_path)
                    else {
                        log::warn!("Skipping unsafe Java archive entry: {:?}", relative_path);
                        continue;
                    };
                    let entry_type = entry.header().entry_type();
                    if entry_type.is_hard_link() {
                        log::warn!("Skipping hard link in Java archive: {:?}", relative_path);
                        continue;
                    }
                    if entry_type.is_symlink() {
                        let link_ok = entry
                            .link_name()
                            .ok()
                            .flatten()
                            .map(|target| {
                                let parent = relative_path.parent().unwrap_or(std::path::Path::new(""));
                                crate::utils::import_safety::relative_link_stays_inside(parent, &target)
                            })
                            .unwrap_or(false);
                        if !link_ok {
                            log::warn!("Skipping symlink leaving the Java folder: {:?}", relative_path);
                            continue;
                        }
                    }

                    // Create parent directories
                    if let Some(parent) = target_path.parent() {
                        std::fs::create_dir_all(parent)?;
                    }

                    entry.unpack(&target_path)?;
                }
            }
            _ => return Err(AppError::JavaDownload("Unsupported OS".to_string())),
        }

        info!("Finished Java archive extraction.");
        Ok(())
    }

    pub async fn find_java_binary(
        &self,
        distribution: &JavaDistribution,
        version: &u32,
        force_x86_64: bool,
    ) -> Result<PathBuf> {
        debug!(
            "Attempting to find Java binary for distribution: {}, version: {}, force_x86_64: {}",
            distribution.get_name(),
            version,
            force_x86_64
        );
        self.find_java_binary_in(&self.runtime_dir(distribution, *version, force_x86_64)).await
    }

    async fn find_java_binary_in(&self, runtime_path: &PathBuf) -> Result<PathBuf> {
        // Now that we extract directly to the target directory without the root folder,
        // we should look for the Java binary directly in standard locations
        let java_binary_paths = match OS {
            OperatingSystem::WINDOWS => vec![
                runtime_path.join("bin").join("javaw.exe"),
                runtime_path.join("jre").join("bin").join("javaw.exe"),
            ],
            OperatingSystem::OSX => vec![
                runtime_path
                    .join("Contents")
                    .join("Home")
                    .join("bin")
                    .join("java"),
                runtime_path.join("bin").join("java"),
                runtime_path.join("jre").join("bin").join("java"),
            ],
            _ => vec![
                runtime_path.join("bin").join("java"),
                runtime_path.join("jre").join("bin").join("java"),
            ],
        };

        // Try all possible paths
        for java_binary in java_binary_paths {
            debug!("Checking for Java binary at: {:?}", java_binary);
            if java_binary.exists() {
                // Check if the binary has execution permissions on linux and macOS
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;

                    let metadata = fs::metadata(&java_binary).await?;

                    if !metadata.permissions().mode() & 0o111 != 0 {
                        // try to change permissions
                        let mut permissions = metadata.permissions();
                        permissions.set_mode(0o111);
                        fs::set_permissions(&java_binary, permissions).await?;
                    }
                }

                debug!("Found Java binary at: {:?}", java_binary);
                return Ok(java_binary);
            }
        }

        debug!(
            "Java binary not found in standard locations in {:?}. Attempting recursive search.",
            runtime_path
        );
        // If we couldn't find a binary in the expected locations, let's scan the directory recursively
        self.find_java_binary_recursive(runtime_path).await
    }

    // Helper method to recursively find Java binary
    async fn find_java_binary_recursive(&self, dir: &PathBuf) -> Result<PathBuf> {
        let binary_name = match OS {
            OperatingSystem::WINDOWS => "javaw.exe",
            _ => "java",
        };
        debug!(
            "Starting recursive search for '{}' in directory: {:?}",
            binary_name, dir
        );

        let mut dirs_to_search = vec![dir.clone()];

        while let Some(current_dir) = dirs_to_search.pop() {
            debug!("Recursively searching in: {:?}", current_dir);
            if let Ok(mut entries) = fs::read_dir(&current_dir).await {
                while let Ok(Some(entry)) = entries.next_entry().await {
                    let path = entry.path();

                    if path.is_dir() {
                        dirs_to_search.push(path);
                    } else if path.file_name().and_then(|n| n.to_str()) == Some(binary_name) {
                        debug!("Found Java binary recursively at: {:?}", path);
                        // Found the Java binary
                        #[cfg(unix)]
                        {
                            use std::os::unix::fs::PermissionsExt;
                            let metadata = fs::metadata(&path).await?;
                            if metadata.permissions().mode() & 0o111 == 0 {
                                let mut permissions = metadata.permissions();
                                permissions.set_mode(metadata.permissions().mode() | 0o111);
                                fs::set_permissions(&path, permissions).await?;
                            }
                        }
                        return Ok(path);
                    }
                }
            }
        }

        error!(
            "Failed to find Java binary ('{}') recursively in directory: {:?}",
            binary_name, dir
        );
        Err(AppError::JavaDownload(
            "Failed to find Java binary".to_string(),
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions() {
        assert_eq!(parse_version("21.0.13.1"), Some(vec![21, 0, 13, 1]));
        assert_eq!(parse_version("1.8.0_292"), Some(vec![8, 0, 292]));
        assert_eq!(parse_version("26-ea"), Some(vec![26]));
        assert_eq!(parse_version("abc"), None);
        for old in ["17.0.21", "17.0.9", "21.0.13", "21", "25.0.5", "25"] {
            assert!(is_outdated(parse_version(old).as_deref()), "{old}");
        }
        for fine in ["17.0.21.1", "17.0.22", "21.0.13.1", "21.0.14", "25.0.5.1", "25.1", "26.0.1", "1.8.0_292"] {
            assert!(!is_outdated(parse_version(fine).as_deref()), "{fine}");
        }
        assert!(!is_outdated(None));
    }

    #[test]
    fn guard_never_reaches_java_8() {
        assert_eq!(base64_guard(Some(&[8, 0, 292]), 8), None);
        assert_eq!(base64_guard(None, 8), None);
        assert!(base64_guard(Some(&[21, 0, 13, 1]), 21).is_some());
        assert!(base64_guard(Some(&[17, 0, 9]), 8).is_some());
        assert!(base64_guard(None, 25).is_some());
    }

    fn fake_java(dir: &Path, version: &str) {
        let name = if OS == OperatingSystem::WINDOWS { "javaw.exe" } else { "java" };
        std::fs::create_dir_all(dir.join("bin")).unwrap();
        std::fs::write(dir.join("bin").join(name), "").unwrap();
        std::fs::write(dir.join("release"), format!("JAVA_VERSION=\"{version}\"\n")).unwrap();
    }

    #[tokio::test]
    async fn finished_update_is_used_instead_of_the_old_one() {
        let base = std::env::temp_dir().join(format!("salami-java-{}", uuid::Uuid::new_v4()));
        let service = JavaDownloadService { base_path: base.clone() };
        let zulu = JavaDistribution::Zulu;
        fake_java(&service.runtime_dir(&zulu, 21, false), "21.0.5");
        let updated = service.updated_dir(&zulu, 21, false).unwrap();
        fake_java(&updated, "21.0.13.1");
        let java = service.get_or_download_java(21, &zulu, None).await.unwrap();
        assert!(java.starts_with(&updated), "{java:?}");
        assert_eq!(installed_java_version(&java).await, Some(vec![21, 0, 13, 1]));

        fake_java(&service.runtime_dir(&zulu, 17, false), "17.0.21.1");
        let java = service.get_or_download_java(17, &zulu, None).await.unwrap();
        assert!(java.starts_with(service.runtime_dir(&zulu, 17, false)));
        std::fs::remove_dir_all(base).unwrap();
    }

    /// Lädt wirklich herunter: `cargo test java_update_online -- --ignored`
    #[tokio::test]
    #[ignore]
    async fn java_update_online() {
        let base = std::env::temp_dir().join(format!("salami-java-{}", uuid::Uuid::new_v4()));
        let service = JavaDownloadService { base_path: base.clone() };
        fake_java(&service.runtime_dir(&JavaDistribution::Zulu, 21, false), "21.0.5");
        let java = service.get_or_download_java(21, &JavaDistribution::Zulu, None).await.unwrap();
        assert!(java.starts_with(service.updated_dir(&JavaDistribution::Zulu, 21, false).unwrap()), "{java:?}");
        assert!(!is_outdated(installed_java_version(&java).await.as_deref()));
        assert_eq!(std::fs::read_dir(&base).unwrap().count(), 2);
        std::fs::remove_dir_all(base).unwrap();
    }
}
