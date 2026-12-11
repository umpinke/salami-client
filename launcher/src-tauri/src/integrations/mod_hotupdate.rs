//! Mod-Updates ohne Launcher-Release („Hot-Update“ von salami-core).
//!
//! Der Launcher fragt beim Start und vor jedem Spielstart (höchstens alle [`CHECK_INTERVAL`]) ein
//! signiertes Mod-Manifest im festen GitHub-Release `mod-latest` ab (Beta-Kanal zusätzlich
//! `mod-beta`), erstellt von `launcher/scripts/release-mod.mjs`. Das Manifest nennt je Jar
//! (`salami-core-<build>.jar`) die Download-Adresse, SHA-256, Größe und die Mindest-Launcherversion.
//!
//! Angenommen wird ein Manifest nur, wenn
//! - die Ed25519-Signatur zum Schlüssel in [`crate::branding::MOD_MANIFEST_PUBKEY`] passt,
//! - es für den abgefragten Kanal ausgestellt ist und
//! - seine `sequence` nicht kleiner ist als die zuletzt angenommene dieses Kanals (Downgrade-Schutz:
//!   ein altes, korrekt signiertes Manifest lässt sich nicht erneut unterschieben).
//!
//! Eine Jar landet nur nach geprüftem SHA-256 im Cache (`<meta>/mod_hotupdate/jars/<sha256>.jar`).
//! Beim Spielstart ersetzt sie die mitgelieferte Jar nur, wenn sie noch einmal den Hash besteht, der
//! Launcher neu genug ist und ihre Version neuer ist als die der mitgelieferten Jar. Bei jedem Fehler
//! (offline, kaputtes Manifest, falscher Hash …) gilt still die zuletzt geprüfte bzw. die
//! mitgelieferte Jar – der Spielstart wird nie blockiert.

use crate::config::{ProjectDirsExt, HTTP_CLIENT, LAUNCHER_DIRECTORY};
use base64::Engine;
use log::{debug, info, warn};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::cmp::Ordering;
use std::collections::BTreeMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Wird vor die Nutzdaten gesetzt, bevor signiert wird – so passt eine Signatur nie auf etwas
/// anderes als ein Mod-Manifest dieses Formats.
pub const SIGNING_CONTEXT: &[u8] = b"salami-mod-manifest-v1\n";
const FORMAT: u32 = 1;
/// Abstand zwischen zwei Abfragen vor dem Spielstart.
const CHECK_INTERVAL: Duration = Duration::from_secs(10 * 60);
/// So lange wartet der Spielstart höchstens auf die Abfrage, dann läuft sie im Hintergrund weiter.
const LAUNCH_WAIT: Duration = Duration::from_secs(8);
const FETCH_TIMEOUT: Duration = Duration::from_secs(15);
const JAR_TIMEOUT: Duration = Duration::from_secs(120);
const MAX_MANIFEST_BYTES: usize = 256 * 1024;
const MAX_JAR_BYTES: u64 = 64 * 1024 * 1024;

pub const CHANNEL_STABLE: &str = "stable";
pub const CHANNEL_BETA: &str = "beta";

// ---------------------------------------------------------------------------------------------
// Manifest

#[derive(Deserialize)]
struct SignedManifest {
    /// Das eigentliche Manifest als JSON-Text – genau diese Bytes sind signiert.
    payload: String,
    /// Ed25519-Signatur über `SIGNING_CONTEXT + payload`, Base64.
    signature: String,
}

#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
pub struct ModManifest {
    pub format: u32,
    pub channel: String,
    /// Steigt mit jeder Veröffentlichung (Millisekunden seit 1970 beim Signieren).
    pub sequence: u64,
    /// Version der Jars, z. B. `1.9.3.2` (Launcher-Version + laufende Nummer). `None` nur ohne Jars
    /// (ein leeres Manifest schaltet alle Mod-Updates ab: alle spielen wieder die mitgelieferte Jar).
    #[serde(default)]
    pub mod_version: Option<String>,
    pub min_launcher: String,
    #[serde(default)]
    pub published_at: Option<String>,
    /// Schlüssel = Stonecutter-Build (`26.1.2`), wie im Dateinamen `salami-core-<build>.jar`.
    #[serde(default)]
    pub jars: BTreeMap<String, ManifestJar>,
}

#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
pub struct ManifestJar {
    pub file: String,
    pub url: String,
    pub sha256: String,
    pub size: u64,
    /// Überschreibt `min_launcher` des Manifests für diese Jar.
    #[serde(default)]
    pub min_launcher: Option<String>,
    /// Nur zur Info: Minecraft-Versionen, auf denen die Jar läuft.
    #[serde(default)]
    pub minecraft: Vec<String>,
}

impl ManifestJar {
    fn min_launcher<'a>(&'a self, manifest: &'a ModManifest) -> &'a str {
        self.min_launcher.as_deref().unwrap_or(&manifest.min_launcher)
    }
}

#[derive(Debug, PartialEq)]
pub enum ManifestError {
    NoKey,
    Malformed(String),
    BadSignature,
    WrongFormat(u32),
    WrongChannel { expected: String, found: String },
    Downgrade { last: u64, found: u64 },
    InvalidJar(String),
}

impl std::fmt::Display for ManifestError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NoKey => write!(f, "no public key configured"),
            Self::Malformed(e) => write!(f, "malformed manifest: {e}"),
            Self::BadSignature => write!(f, "signature does not match"),
            Self::WrongFormat(v) => write!(f, "unsupported manifest format {v}"),
            Self::WrongChannel { expected, found } => write!(f, "manifest is for channel '{found}', expected '{expected}'"),
            Self::Downgrade { last, found } => write!(f, "sequence {found} is older than accepted {last}"),
            Self::InvalidJar(e) => write!(f, "invalid jar entry: {e}"),
        }
    }
}

/// Prüft Signatur, Format, Kanal, Downgrade und die Jar-Einträge. Liefert das Manifest nur, wenn alles stimmt.
pub fn verify_manifest(
    raw: &[u8],
    pubkey_b64: &str,
    expected_channel: &str,
    last_sequence: Option<u64>,
) -> Result<ModManifest, ManifestError> {
    let b64 = base64::engine::general_purpose::STANDARD;
    let pubkey = b64.decode(pubkey_b64.trim()).map_err(|_| ManifestError::NoKey)?;
    if pubkey.len() != 32 {
        return Err(ManifestError::NoKey);
    }
    if raw.len() > MAX_MANIFEST_BYTES {
        return Err(ManifestError::Malformed("too large".into()));
    }
    let signed: SignedManifest =
        serde_json::from_slice(raw).map_err(|e| ManifestError::Malformed(e.to_string()))?;
    let signature = b64.decode(signed.signature.trim()).map_err(|_| ManifestError::BadSignature)?;
    let mut message = Vec::with_capacity(SIGNING_CONTEXT.len() + signed.payload.len());
    message.extend_from_slice(SIGNING_CONTEXT);
    message.extend_from_slice(signed.payload.as_bytes());
    ring::signature::UnparsedPublicKey::new(&ring::signature::ED25519, &pubkey)
        .verify(&message, &signature)
        .map_err(|_| ManifestError::BadSignature)?;

    // Ab hier ist der Inhalt echt – trotzdem streng prüfen, er bestimmt Dateinamen und Adressen.
    let manifest: ModManifest =
        serde_json::from_str(&signed.payload).map_err(|e| ManifestError::Malformed(e.to_string()))?;
    if manifest.format != FORMAT {
        return Err(ManifestError::WrongFormat(manifest.format));
    }
    if manifest.channel != expected_channel {
        return Err(ManifestError::WrongChannel { expected: expected_channel.into(), found: manifest.channel });
    }
    if let Some(last) = last_sequence {
        if manifest.sequence < last {
            return Err(ManifestError::Downgrade { last, found: manifest.sequence });
        }
    }
    if parse_version(&manifest.min_launcher).is_none() {
        return Err(ManifestError::Malformed(format!("min_launcher '{}'", manifest.min_launcher)));
    }
    if !manifest.jars.is_empty() {
        match manifest.mod_version.as_deref() {
            Some(v) if parse_version(v).is_some() => {}
            other => return Err(ManifestError::Malformed(format!("mod_version {other:?}"))),
        }
    }
    for (build, jar) in &manifest.jars {
        if jar.file != format!("salami-core-{build}.jar") || !is_safe_jar_name(&jar.file) {
            return Err(ManifestError::InvalidJar(format!("file name '{}'", jar.file)));
        }
        if !jar.url.starts_with("https://") {
            return Err(ManifestError::InvalidJar(format!("url '{}'", jar.url)));
        }
        if jar.sha256.len() != 64 || !jar.sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(ManifestError::InvalidJar(format!("sha256 of '{}'", jar.file)));
        }
        if jar.size == 0 || jar.size > MAX_JAR_BYTES {
            return Err(ManifestError::InvalidJar(format!("size of '{}'", jar.file)));
        }
        if let Some(min) = &jar.min_launcher {
            if parse_version(min).is_none() {
                return Err(ManifestError::InvalidJar(format!("min_launcher '{min}'")));
            }
        }
    }
    Ok(manifest)
}

fn is_safe_jar_name(name: &str) -> bool {
    name.strip_prefix("salami-core-")
        .and_then(|rest| rest.strip_suffix(".jar"))
        .is_some_and(|build| {
            !build.is_empty()
                && !build.starts_with('.')
                && build.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
                && !build.contains("..")
        })
}

// ---------------------------------------------------------------------------------------------
// Versionen

/// Version wie `1.9.3`, `1.9.3.2` (Mod-Update), `1.9.4-beta.1` oder `1.9.4-beta.1.2`; Build-Teil
/// (`+26.3`) zählt nicht. Der Zahlenteil darf beliebig lang sein (fehlende Stellen = 0), sonst
/// gelten die Semver-Regeln für den Vorab-Teil (`1.9.4-beta.1` < `1.9.4`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModVersion {
    core: Vec<u64>,
    pre: Vec<String>,
}

pub fn parse_version(raw: &str) -> Option<ModVersion> {
    let raw = raw.trim();
    let without_build = raw.split('+').next()?;
    let (core, pre) = match without_build.split_once('-') {
        Some((c, p)) => (c, Some(p)),
        None => (without_build, None),
    };
    let core = core.split('.').map(|p| p.parse::<u64>().ok()).collect::<Option<Vec<_>>>()?;
    if core.is_empty() {
        return None;
    }
    let pre = match pre {
        Some(p) => {
            let parts: Vec<String> = p.split('.').map(str::to_string).collect();
            if parts.iter().any(|s| s.is_empty()) {
                return None;
            }
            parts
        }
        None => Vec::new(),
    };
    Some(ModVersion { core, pre })
}

impl Ord for ModVersion {
    fn cmp(&self, other: &Self) -> Ordering {
        let len = self.core.len().max(other.core.len());
        for i in 0..len {
            let a = self.core.get(i).copied().unwrap_or(0);
            let b = other.core.get(i).copied().unwrap_or(0);
            if a != b {
                return a.cmp(&b);
            }
        }
        match (self.pre.is_empty(), other.pre.is_empty()) {
            (true, true) => return Ordering::Equal,
            (true, false) => return Ordering::Greater,
            (false, true) => return Ordering::Less,
            _ => {}
        }
        for i in 0..self.pre.len().max(other.pre.len()) {
            let (Some(a), Some(b)) = (self.pre.get(i), other.pre.get(i)) else {
                return self.pre.len().cmp(&other.pre.len());
            };
            let ord = match (a.parse::<u64>(), b.parse::<u64>()) {
                (Ok(x), Ok(y)) => x.cmp(&y),
                (Ok(_), Err(_)) => Ordering::Less,
                (Err(_), Ok(_)) => Ordering::Greater,
                _ => a.cmp(b),
            };
            if ord != Ordering::Equal {
                return ord;
            }
        }
        Ordering::Equal
    }
}

impl PartialOrd for ModVersion {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

/// `true`, wenn `a` neuer ist als `b`. Unlesbare Versionen sind nie neuer.
pub fn is_newer(a: &str, b: &str) -> bool {
    matches!((parse_version(a), parse_version(b)), (Some(x), Some(y)) if x > y)
}

/// `true`, wenn der Launcher `launcher` die Mindestversion `min` erfüllt.
pub fn launcher_satisfies(launcher: &str, min: &str) -> bool {
    matches!((parse_version(launcher), parse_version(min)), (Some(x), Some(y)) if x >= y)
}

#[derive(Debug, PartialEq)]
pub enum JarDecision {
    Use,
    LauncherTooOld,
    NotNewer,
}

/// Darf eine Jar mit `mod_version` auf diesem Launcher statt der mitgelieferten (`bundled_version`) laufen?
pub fn decide(mod_version: &str, min_launcher: &str, launcher_version: &str, bundled_version: Option<&str>) -> JarDecision {
    if !launcher_satisfies(launcher_version, min_launcher) {
        return JarDecision::LauncherTooOld;
    }
    // Unbekannte mitgelieferte Version: Sie ist so alt wie der Launcher (bundle-salami-core.mjs).
    let bundled = bundled_version.unwrap_or(launcher_version);
    if !is_newer(mod_version, bundled) {
        return JarDecision::NotNewer;
    }
    JarDecision::Use
}

// ---------------------------------------------------------------------------------------------
// Zustand auf der Platte

#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
struct HotState {
    /// Zuletzt angenommene `sequence` je Kanal (Downgrade-Schutz).
    #[serde(default)]
    sequences: BTreeMap<String, u64>,
    /// Ob beim letzten Abgleich der Beta-Kanal an war.
    #[serde(default)]
    beta: bool,
    /// Geprüfte Jars, Schlüssel = Dateiname (`salami-core-26.3.jar`).
    #[serde(default)]
    jars: BTreeMap<String, ActiveJar>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct ActiveJar {
    mod_version: String,
    sha256: String,
    size: u64,
    min_launcher: String,
    channel: String,
    sequence: u64,
}

fn base_dir() -> PathBuf {
    LAUNCHER_DIRECTORY.meta_dir().join("mod_hotupdate")
}

fn state_file(dir: &Path) -> PathBuf {
    dir.join("state.json")
}

fn jar_path(dir: &Path, sha256: &str) -> PathBuf {
    dir.join("jars").join(format!("{}.jar", sha256.to_ascii_lowercase()))
}

fn load_state(dir: &Path) -> HotState {
    std::fs::read(state_file(dir))
        .ok()
        .and_then(|raw| serde_json::from_slice(&raw).ok())
        .unwrap_or_default()
}

fn save_state(dir: &Path, state: &HotState) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    let tmp = dir.join("state.json.tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(state)?)?;
    std::fs::rename(&tmp, state_file(dir))
}

fn sha256_hex(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

fn file_sha256(path: &Path) -> Option<String> {
    let mut file = std::fs::File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Some(hex::encode(hasher.finalize()))
}

/// Version aus `fabric.mod.json` einer Jar (z. B. `1.9.3+26.3`).
pub fn jar_mod_version(path: &Path) -> Option<String> {
    let file = std::fs::File::open(path).ok()?;
    let mut zip = zip::ZipArchive::new(file).ok()?;
    let mut entry = zip.by_name("fabric.mod.json").ok()?;
    let mut text = String::new();
    entry.by_ref().take(1024 * 1024).read_to_string(&mut text).ok()?;
    let json: serde_json::Value = serde_json::from_str(&text).ok()?;
    json.get("version")?.as_str().map(str::to_string)
}

fn hot_updates_active() -> bool {
    // Im Entwickler-Build zählt der frische Dev-Build (gradlew installDev), außer man will es testen.
    crate::branding::MOD_MANIFEST_PUBKEY.is_some()
        && (!cfg!(debug_assertions) || std::env::var_os("SALAMI_MOD_HOTUPDATE").is_some())
}

// ---------------------------------------------------------------------------------------------
// Spielstart: welche Jar?

/// Liefert die geprüfte Jar aus dem Mod-Update-Cache für `file_name`, wenn sie die mitgelieferte
/// Jar `bundled` ersetzen darf; sonst `None` (dann gilt `bundled`).
pub fn hot_jar_for(file_name: &str, bundled: &Path) -> Option<PathBuf> {
    if !hot_updates_active() || !is_safe_jar_name(file_name) {
        return None;
    }
    let bundled_version = jar_mod_version(bundled);
    pick_cached_jar(&base_dir(), file_name, env!("CARGO_PKG_VERSION"), bundled_version.as_deref())
}

fn pick_cached_jar(dir: &Path, file_name: &str, launcher_version: &str, bundled_version: Option<&str>) -> Option<PathBuf> {
    let state = load_state(dir);
    let entry = state.jars.get(file_name)?;
    if entry.channel == CHANNEL_BETA && !state.beta {
        return None;
    }
    match decide(&entry.mod_version, &entry.min_launcher, launcher_version, bundled_version) {
        JarDecision::Use => {}
        other => {
            debug!("Mod update {} {} not used: {:?}", file_name, entry.mod_version, other);
            return None;
        }
    }
    let path = jar_path(dir, &entry.sha256);
    if file_sha256(&path).as_deref() != Some(entry.sha256.to_ascii_lowercase().as_str()) {
        warn!("Mod update {} failed its hash check – using the bundled jar", file_name);
        return None;
    }
    info!("Using mod update {} {} (bundled: {})", file_name, entry.mod_version, bundled_version.unwrap_or("?"));
    Some(path)
}

// ---------------------------------------------------------------------------------------------
// Abgleich mit GitHub

struct LastCheck {
    at: Instant,
    beta: bool,
}

static LAST_CHECK: Mutex<Option<LastCheck>> = Mutex::new(None);
static CHECK_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

fn manifest_url(channel: &str) -> Option<&'static str> {
    match channel {
        CHANNEL_BETA => crate::branding::MOD_MANIFEST_URL_BETA,
        _ => crate::branding::MOD_MANIFEST_URL,
    }
}

/// Beim Launcher-Start: im Hintergrund abgleichen.
pub fn start(beta: bool, auto_update: bool) {
    if !hot_updates_active() || !auto_update {
        return;
    }
    tauri::async_runtime::spawn(async move {
        refresh(beta, true).await;
    });
}

/// Vor dem Spielstart: abgleichen, wenn der letzte Abgleich länger her ist (oder der Kanal
/// gewechselt hat), aber höchstens [`LAUNCH_WAIT`] darauf warten. Danach läuft er im Hintergrund
/// weiter und gilt ab dem nächsten Start.
pub async fn refresh_before_launch(beta: bool, auto_update: bool) {
    if !hot_updates_active() {
        return;
    }
    if !auto_update {
        // Nichts abfragen – aber den Kanal trotzdem anwenden (Beta aus ⇒ keine Beta-Jar mehr).
        let _ = tokio::task::spawn_blocking(move || apply_channel_offline(&base_dir(), beta)).await;
        return;
    }
    let handle = tauri::async_runtime::spawn(async move { refresh(beta, false).await });
    if tokio::time::timeout(LAUNCH_WAIT, handle).await.is_err() {
        info!("Mod update check still running – starting with the last verified jars");
    }
}

fn apply_channel_offline(dir: &Path, beta: bool) {
    let mut state = load_state(dir);
    if state.beta != beta {
        state.beta = beta;
        if !beta {
            state.jars.retain(|_, jar| jar.channel != CHANNEL_BETA);
        }
        let _ = save_state(dir, &state);
    }
}

async fn refresh(beta: bool, force: bool) {
    let _guard = CHECK_LOCK.lock().await;
    if !force {
        if let Ok(last) = LAST_CHECK.lock() {
            if let Some(last) = last.as_ref() {
                if last.beta == beta && last.at.elapsed() < CHECK_INTERVAL {
                    return;
                }
            }
        }
    }
    let Some(pubkey) = crate::branding::MOD_MANIFEST_PUBKEY else { return };
    let dir = base_dir();
    let mut state = load_state(&dir);
    let channels: &[&str] = if beta { &[CHANNEL_BETA, CHANNEL_STABLE] } else { &[CHANNEL_STABLE] };

    let mut fetched: Vec<(String, Option<ModManifest>)> = Vec::new();
    for &channel in channels {
        let manifest = match manifest_url(channel) {
            Some(url) => match fetch(url).await {
                Ok(raw) => match verify_manifest(&raw, pubkey, channel, state.sequences.get(channel).copied()) {
                    Ok(m) => Some(m),
                    Err(e) => {
                        warn!("Mod manifest ({channel}) rejected: {e}");
                        None
                    }
                },
                Err(e) => {
                    info!("Mod manifest ({channel}) not available: {e}");
                    None
                }
            },
            None => None,
        };
        fetched.push((channel.to_string(), manifest));
    }

    let launcher_version = env!("CARGO_PKG_VERSION");
    let (mut next, wanted) = plan(&state, beta, &fetched, launcher_version, &|file| {
        bundled_version_of(file)
    });

    for (file, (jar, entry)) in wanted {
        if file_sha256(&jar_path(&dir, &entry.sha256)).as_deref() == Some(entry.sha256.as_str()) {
            next.jars.insert(file, entry);
            continue;
        }
        match download_jar(&dir, &jar).await {
            Ok(()) => {
                info!("Mod update {} {} downloaded", file, entry.mod_version);
                next.jars.insert(file, entry);
            }
            Err(e) => {
                warn!("Mod update {} could not be downloaded: {}", file, e);
                // Zuletzt geprüfte Jar behalten, falls sie noch passt
                if let Some(previous) = state.jars.get(&file) {
                    if previous.channel != CHANNEL_BETA || beta {
                        next.jars.insert(file, previous.clone());
                    }
                }
            }
        }
    }

    if next != state {
        if let Err(e) = save_state(&dir, &next) {
            warn!("Could not save mod update state: {e}");
        } else {
            cleanup_jars(&dir, &next);
        }
    }
    state = next;
    debug!("Mod update state: {} jar(s)", state.jars.len());
    if let Ok(mut last) = LAST_CHECK.lock() {
        *last = Some(LastCheck { at: Instant::now(), beta });
    }
}

/// Plant den neuen Zustand: welche Jars gelten und welche (noch) geladen werden müssen.
/// `fetched` = je abgefragtem Kanal das geprüfte Manifest oder `None` (Fehler/offline – dann
/// bleiben die zuletzt geprüften Jars dieses Kanals).
fn plan(
    state: &HotState,
    beta: bool,
    fetched: &[(String, Option<ModManifest>)],
    launcher_version: &str,
    bundled_version: &dyn Fn(&str) -> Option<String>,
) -> (HotState, BTreeMap<String, (ManifestJar, ActiveJar)>) {
    let mut next = HotState { sequences: state.sequences.clone(), beta, jars: BTreeMap::new() };
    // Kandidaten je Datei: (Version, Jar, Eintrag); `None` als Jar = schon geprüft, nichts zu laden
    let mut candidates: BTreeMap<String, Vec<(Option<ManifestJar>, ActiveJar)>> = BTreeMap::new();
    for (channel, manifest) in fetched {
        match manifest {
            Some(m) => {
                next.sequences.insert(channel.clone(), m.sequence);
                let Some(mod_version) = m.mod_version.as_deref() else { continue };
                for jar in m.jars.values() {
                    let entry = ActiveJar {
                        mod_version: mod_version.to_string(),
                        sha256: jar.sha256.to_ascii_lowercase(),
                        size: jar.size,
                        min_launcher: jar.min_launcher(m).to_string(),
                        channel: channel.clone(),
                        sequence: m.sequence,
                    };
                    candidates.entry(jar.file.clone()).or_default().push((Some(jar.clone()), entry));
                }
            }
            None => {
                for (file, jar) in state.jars.iter().filter(|(_, j)| &j.channel == channel) {
                    candidates.entry(file.clone()).or_default().push((None, jar.clone()));
                }
            }
        }
    }

    let mut wanted = BTreeMap::new();
    for (file, list) in candidates {
        let bundled = bundled_version(&file);
        let best = list
            .into_iter()
            .filter(|(_, e)| decide(&e.mod_version, &e.min_launcher, launcher_version, bundled.as_deref()) == JarDecision::Use)
            .max_by(|(_, a), (_, b)| {
                parse_version(&a.mod_version).cmp(&parse_version(&b.mod_version)).then(a.sequence.cmp(&b.sequence))
            });
        match best {
            Some((Some(jar), entry)) => {
                wanted.insert(file, (jar, entry));
            }
            Some((None, entry)) => {
                next.jars.insert(file, entry);
            }
            None => {}
        }
    }
    (next, wanted)
}

fn bundled_version_of(file: &str) -> Option<String> {
    let path = crate::minecraft::downloads::norisk_pack_downloader::bundled_jar_path(file)?;
    jar_mod_version(&path)
}

async fn fetch(url: &str) -> Result<Vec<u8>, String> {
    let response = HTTP_CLIENT
        .get(url)
        .timeout(FETCH_TIMEOUT)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status()));
    }
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() > MAX_MANIFEST_BYTES {
        return Err("manifest too large".into());
    }
    Ok(bytes.to_vec())
}

async fn download_jar(dir: &Path, jar: &ManifestJar) -> Result<(), String> {
    let response = HTTP_CLIENT
        .get(&jar.url)
        .timeout(JAR_TIMEOUT)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status()));
    }
    if response.content_length().is_some_and(|len| len > MAX_JAR_BYTES) {
        return Err("jar too large".into());
    }
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;
    store_verified_jar(dir, jar, &bytes)
}

/// Legt die Jar nur ab, wenn Größe und SHA-256 zum (signierten) Manifest passen.
fn store_verified_jar(dir: &Path, jar: &ManifestJar, bytes: &[u8]) -> Result<(), String> {
    if bytes.len() as u64 != jar.size {
        return Err(format!("size {} != {}", bytes.len(), jar.size));
    }
    let actual = sha256_hex(bytes);
    if !actual.eq_ignore_ascii_case(&jar.sha256) {
        return Err(format!("sha256 mismatch ({actual})"));
    }
    let target = jar_path(dir, &jar.sha256);
    let parent = target.parent().ok_or("no parent")?;
    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let tmp = target.with_extension("jar.part");
    std::fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &target).map_err(|e| e.to_string())
}

/// Löscht Jars im Cache, auf die der Zustand nicht mehr zeigt.
fn cleanup_jars(dir: &Path, state: &HotState) {
    let Ok(entries) = std::fs::read_dir(dir.join("jars")) else { return };
    let keep: Vec<PathBuf> = state.jars.values().map(|j| jar_path(dir, &j.sha256)).collect();
    for entry in entries.flatten() {
        let path = entry.path();
        if !keep.contains(&path) {
            let _ = std::fs::remove_file(&path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Nur für Tests: fester Ed25519-Schlüssel (RFC 8032, Testvektor 1) – nie für echte Manifeste.
    const TEST_SEED: [u8; 32] = [
        0x9d, 0x61, 0xb1, 0x9d, 0xef, 0xfd, 0x5a, 0x60, 0xba, 0x84, 0x4a, 0xf4, 0x92, 0xec, 0x2c, 0xc4, 0x44, 0x49,
        0xc5, 0x69, 0x7b, 0x32, 0x69, 0x19, 0x70, 0x3b, 0xac, 0x03, 0x1c, 0xae, 0x7f, 0x60,
    ];
    const OTHER_SEED: [u8; 32] = [7u8; 32];

    fn keypair(seed: &[u8; 32]) -> ring::signature::Ed25519KeyPair {
        ring::signature::Ed25519KeyPair::from_seed_unchecked(seed).unwrap()
    }

    fn pubkey_b64(seed: &[u8; 32]) -> String {
        use ring::signature::KeyPair;
        base64::engine::general_purpose::STANDARD.encode(keypair(seed).public_key().as_ref())
    }

    fn sign(seed: &[u8; 32], payload: &str) -> Vec<u8> {
        let mut message = SIGNING_CONTEXT.to_vec();
        message.extend_from_slice(payload.as_bytes());
        let signature = keypair(seed).sign(&message);
        serde_json::to_vec(&serde_json::json!({
            "payload": payload,
            "signature": base64::engine::general_purpose::STANDARD.encode(signature.as_ref()),
        }))
        .unwrap()
    }

    fn sample(channel: &str, sequence: u64, sha256: &str) -> ModManifest {
        let mut jars = BTreeMap::new();
        jars.insert(
            "26.3".to_string(),
            ManifestJar {
                file: "salami-core-26.3.jar".into(),
                url: "https://github.com/umpinke/salami-client/releases/download/mod-1.9.3.1/salami-core-26.3.jar".into(),
                sha256: sha256.into(),
                size: 5,
                min_launcher: None,
                minecraft: vec!["26.3".into()],
            },
        );
        ModManifest {
            format: 1,
            channel: channel.into(),
            sequence,
            mod_version: Some("1.9.3.1".into()),
            min_launcher: "1.9.3".into(),
            published_at: None,
            jars,
        }
    }

    fn signed(seed: &[u8; 32], manifest: &ModManifest) -> Vec<u8> {
        sign(seed, &serde_json::to_string(manifest).unwrap())
    }

    const HELLO_SHA: &str = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"; // "hello"

    #[test]
    fn accepts_valid_manifest() {
        let m = sample("stable", 10, HELLO_SHA);
        let got = verify_manifest(&signed(&TEST_SEED, &m), &pubkey_b64(&TEST_SEED), "stable", Some(10)).unwrap();
        assert_eq!(got, m);
    }

    #[test]
    fn rejects_foreign_signature() {
        let m = sample("stable", 10, HELLO_SHA);
        let raw = signed(&OTHER_SEED, &m);
        assert_eq!(verify_manifest(&raw, &pubkey_b64(&TEST_SEED), "stable", None), Err(ManifestError::BadSignature));
    }

    #[test]
    fn rejects_tampered_payload() {
        let m = sample("stable", 10, HELLO_SHA);
        let raw = String::from_utf8(signed(&TEST_SEED, &m)).unwrap().replace("1.9.3.1", "9.9.9.9");
        assert_eq!(
            verify_manifest(raw.as_bytes(), &pubkey_b64(&TEST_SEED), "stable", None),
            Err(ManifestError::BadSignature)
        );
    }

    #[test]
    fn rejects_downgrade_and_wrong_channel() {
        let m = sample("stable", 10, HELLO_SHA);
        let raw = signed(&TEST_SEED, &m);
        let key = pubkey_b64(&TEST_SEED);
        assert_eq!(verify_manifest(&raw, &key, "stable", Some(11)), Err(ManifestError::Downgrade { last: 11, found: 10 }));
        assert!(matches!(verify_manifest(&raw, &key, "beta", None), Err(ManifestError::WrongChannel { .. })));
    }

    #[test]
    fn rejects_unsafe_jar_entries() {
        let key = pubkey_b64(&TEST_SEED);
        let mut m = sample("stable", 1, HELLO_SHA);
        m.jars.get_mut("26.3").unwrap().file = "../evil.jar".into();
        assert!(matches!(verify_manifest(&signed(&TEST_SEED, &m), &key, "stable", None), Err(ManifestError::InvalidJar(_))));
        let mut m = sample("stable", 1, HELLO_SHA);
        m.jars.get_mut("26.3").unwrap().url = "http://example.com/x.jar".into();
        assert!(matches!(verify_manifest(&signed(&TEST_SEED, &m), &key, "stable", None), Err(ManifestError::InvalidJar(_))));
        let m = sample("stable", 1, "abc");
        assert!(matches!(verify_manifest(&signed(&TEST_SEED, &m), &key, "stable", None), Err(ManifestError::InvalidJar(_))));
    }

    #[test]
    fn verifies_manifest_signed_by_release_script() {
        // Erzeugt von launcher/scripts/mod-manifest.mjs mit dem RFC-8032-Testschlüssel (siehe mod-manifest.test.mjs)
        let raw = include_bytes!("../../fixtures/mod-manifest-test.json");
        let m = verify_manifest(raw, &pubkey_b64(&TEST_SEED), "stable", None).expect("node-signed manifest");
        assert_eq!(m.mod_version.as_deref(), Some("1.9.3.1"));
        assert_eq!(m.jars["26.3"].sha256, HELLO_SHA);
    }

    #[test]
    fn compares_versions() {
        assert!(is_newer("1.9.3.1", "1.9.3"));
        assert!(is_newer("1.9.3.1", "1.9.3+26.3"));
        assert!(is_newer("1.9.3.2", "1.9.3.1+26.3"));
        assert!(!is_newer("1.9.3.5", "1.9.4"));
        assert!(!is_newer("1.9.3", "1.9.3+26.3"));
        assert!(is_newer("1.9.4", "1.9.4-beta.2.7"));
        assert!(is_newer("1.9.4-beta.1.1", "1.9.4-beta.1"));
        assert!(is_newer("1.9.4-beta.2", "1.9.4-beta.1.3"));
        assert!(!is_newer("1.9.4-beta.1.1", "1.9.4"));
        assert!(!is_newer("kaputt", "1.0.0"));
        assert!(launcher_satisfies("1.9.3", "1.9.3"));
        assert!(launcher_satisfies("1.9.4", "1.9.3"));
        assert!(!launcher_satisfies("1.9.3-beta.1", "1.9.3"));
        assert!(!launcher_satisfies("1.9.2", "1.9.3"));
    }

    #[test]
    fn decides_by_launcher_and_bundled_version() {
        assert_eq!(decide("1.9.3.1", "1.9.3", "1.9.3", Some("1.9.3+26.3")), JarDecision::Use);
        assert_eq!(decide("1.9.3.1", "1.9.3", "1.9.2", Some("1.9.2+26.3")), JarDecision::LauncherTooOld);
        // Launcher-Release mit neuerer Mod: die mitgelieferte gewinnt
        assert_eq!(decide("1.9.3.1", "1.9.3", "1.9.4", Some("1.9.4+26.3")), JarDecision::NotNewer);
        // ohne lesbare mitgelieferte Jar: so alt wie der Launcher
        assert_eq!(decide("1.9.3.1", "1.9.3", "1.9.3", None), JarDecision::Use);
        assert_eq!(decide("1.9.3.1", "1.9.3", "1.9.4", None), JarDecision::NotNewer);
    }

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("salami-hotupdate-{}-{}", tag, std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn stores_jar_only_with_matching_hash() {
        let dir = temp_dir("store");
        let mut jar = sample("stable", 1, HELLO_SHA).jars["26.3"].clone();
        assert!(store_verified_jar(&dir, &jar, b"hellx").is_err());
        assert!(!jar_path(&dir, HELLO_SHA).exists());
        assert!(store_verified_jar(&dir, &jar, b"hello").is_ok());
        assert!(jar_path(&dir, HELLO_SHA).exists());
        jar.size = 6;
        assert!(store_verified_jar(&dir, &jar, b"hello").is_err());
    }

    fn active(version: &str, channel: &str, sha: &str) -> ActiveJar {
        ActiveJar {
            mod_version: version.into(),
            sha256: sha.into(),
            size: 5,
            min_launcher: "1.9.3".into(),
            channel: channel.into(),
            sequence: 1,
        }
    }

    #[test]
    fn launch_uses_cached_jar_only_when_verified_and_newer() {
        let dir = temp_dir("pick");
        let mut state = HotState::default();
        state.jars.insert("salami-core-26.3.jar".into(), active("1.9.3.1", "stable", HELLO_SHA));
        save_state(&dir, &state).unwrap();
        // Datei fehlt noch → mitgelieferte
        assert_eq!(pick_cached_jar(&dir, "salami-core-26.3.jar", "1.9.3", Some("1.9.3+26.3")), None);
        std::fs::create_dir_all(dir.join("jars")).unwrap();
        std::fs::write(jar_path(&dir, HELLO_SHA), b"hello").unwrap();
        assert_eq!(
            pick_cached_jar(&dir, "salami-core-26.3.jar", "1.9.3", Some("1.9.3+26.3")),
            Some(jar_path(&dir, HELLO_SHA))
        );
        // neuere mitgelieferte Jar, zu alter Launcher, andere Datei
        assert_eq!(pick_cached_jar(&dir, "salami-core-26.3.jar", "1.9.4", Some("1.9.4+26.3")), None);
        assert_eq!(pick_cached_jar(&dir, "salami-core-26.3.jar", "1.9.2", Some("1.9.2+26.3")), None);
        assert_eq!(pick_cached_jar(&dir, "salami-core-26.2.jar", "1.9.3", None), None);
        // Datei verändert → Hash falsch → mitgelieferte
        std::fs::write(jar_path(&dir, HELLO_SHA), b"evil!").unwrap();
        assert_eq!(pick_cached_jar(&dir, "salami-core-26.3.jar", "1.9.3", Some("1.9.3+26.3")), None);
    }

    #[test]
    fn plan_keeps_last_verified_jars_when_offline() {
        let mut state = HotState::default();
        state.sequences.insert("stable".into(), 5);
        state.jars.insert("salami-core-26.3.jar".into(), active("1.9.3.1", "stable", HELLO_SHA));
        let fetched = vec![("stable".to_string(), None)];
        let (next, wanted) = plan(&state, false, &fetched, "1.9.3", &|_| Some("1.9.3+26.3".into()));
        assert!(wanted.is_empty());
        assert_eq!(next.jars, state.jars);
        assert_eq!(next.sequences, state.sequences);
    }

    #[test]
    fn plan_prefers_newest_and_drops_beta_when_off() {
        let other_sha = "a".repeat(64);
        let mut state = HotState { beta: true, ..Default::default() };
        state.jars.insert("salami-core-26.3.jar".into(), active("1.9.3.4", "beta", &other_sha));
        // Beta aus: nur stable wird gefragt, die Beta-Jar fällt weg, die stabile wird geladen
        let fetched = vec![("stable".to_string(), Some(sample("stable", 20, HELLO_SHA)))];
        let (next, wanted) = plan(&state, false, &fetched, "1.9.3", &|_| Some("1.9.3+26.3".into()));
        assert!(next.jars.is_empty());
        assert_eq!(wanted["salami-core-26.3.jar"].1.mod_version, "1.9.3.1");
        assert_eq!(next.sequences["stable"], 20);
        // Beta an, Beta offline: die geprüfte Beta-Jar (neuer) gewinnt gegen die stabile
        let fetched = vec![("beta".to_string(), None), ("stable".to_string(), Some(sample("stable", 20, HELLO_SHA)))];
        let (next, wanted) = plan(&state, true, &fetched, "1.9.3", &|_| Some("1.9.3+26.3".into()));
        assert!(wanted.is_empty());
        assert_eq!(next.jars["salami-core-26.3.jar"].mod_version, "1.9.3.4");
        // Launcher-Release mit neuerer Mod: nichts wird geladen oder benutzt
        let (next, wanted) = plan(&state, false, &[("stable".to_string(), Some(sample("stable", 20, HELLO_SHA)))], "1.9.4", &|_| {
            Some("1.9.4+26.3".into())
        });
        assert!(wanted.is_empty() && next.jars.is_empty());
    }
}
