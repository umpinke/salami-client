use crate::error::{AppError, Result};
use std::collections::HashMap;
use std::future::Future;
use std::path::PathBuf;

use base64::prelude::{BASE64_STANDARD, BASE64_URL_SAFE_NO_PAD};
use base64::Engine;

use chrono::{DateTime, Duration, Utc};
use log::debug;
use log::error;
use log::info;
use log::trace;
use log::warn;
use p256::ecdsa::signature::Signer;
use p256::ecdsa::{Signature, SigningKey, VerifyingKey};
use p256::pkcs8::{DecodePrivateKey, EncodePrivateKey, LineEnding};
use rand::rngs::OsRng;
use rand::Rng;
use reqwest::header::HeaderMap;
use reqwest::Response;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::Digest;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tokio::fs;
use tokio::sync::{oneshot, Mutex, RwLock};
use uuid::Uuid;
use axum::{
    extract::Query,
    response::Html,
    routing::get,
    Router,
};
use tokio::net::TcpListener;

use crate::config::{ProjectDirsExt, HTTP_CLIENT, LAUNCHER_DIRECTORY};
use crate::state::event_state::{EventPayload, EventType};
use crate::state::state_manager::State;
use crate::utils::file_utils::write_atomic;

/// Represents the authentication flow used to create an account
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub enum AuthFlow {
    /// SISU/Device flow (Xbox app style authentication)
    #[default]
    Sisu,
    /// Direct OAuth flow (browser-based login, AuthMe style)
    Direct,
}

/// Gespeicherter Minecraft-Account. Ältere Dateien enthalten noch `norisk_credentials` und
/// `ignore_child_protection_warning` (NoRisk-Token-Login); serde ignoriert diese Felder beim Lesen.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Credentials {
    pub id: Uuid,
    pub username: String,
    pub access_token: String,
    pub refresh_token: String,
    pub expires: DateTime<Utc>,
    pub active: bool,
    /// The authentication flow used to create this account (optional for backwards compatibility)
    #[serde(default)]
    pub auth_flow: Option<AuthFlow>,
    /// Absolute expiry of the *Minecraft* access_token (distinct from `expires`, the Microsoft OAuth
    /// token). `None` for accounts from older launcher versions → treated as stale to refresh once.
    #[serde(default)]
    pub mc_access_token_expires: Option<DateTime<Utc>>,
    /// Nur für ältere Launcher bis 1.5.0: Die verlangen das Feld `norisk_credentials` beim
    /// Einlesen und verwerfen sonst alle Accounts (z. B. nach einer manuellen Neuinstallation
    /// von 1.5.0). Geschrieben wird immer der leere Wert, gelesen wird es nie.
    #[serde(rename = "norisk_credentials", skip_deserializing)]
    legacy_credentials: LegacyCredentials,
}

/// Leerer Platzhalter für `Credentials::legacy_credentials`.
#[derive(Serialize, Debug, Clone, Default)]
struct LegacyCredentials {
    production: Option<()>,
    experimental: Option<()>,
}

#[derive(Debug, Clone, Copy)]
pub enum MinecraftAuthStep {
    GetDeviceToken,
    SisuAuthenticate,
    GetOAuthToken,
    RefreshOAuthToken,
    SisuAuthorize,
    /// Xbox-Benutzertoken ohne Geräteanmeldung (user.auth.xboxlive.com, RPS)
    XboxUserToken,
    XstsAuthorize,
    MinecraftToken,
    MinecraftEntitlements,
    MinecraftProfile,
}

#[derive(thiserror::Error, Debug)]
pub enum MinecraftAuthenticationError {
    #[error("Error reading public key during generation")]
    ReadingPublicKey,
    #[error("Failed to serialize private key to PEM: {0}")]
    PEMSerialize(#[from] p256::pkcs8::Error),
    #[error("Failed to serialize body to JSON during step {step:?}: {source}")]
    SerializeBody {
        step: MinecraftAuthStep,
        #[source]
        source: serde_json::Error,
    },
    #[error(
        "Failed to deserialize response to JSON during step {step:?}: {source}. Status Code: {status_code} Body: {}",
        masked_body(.raw)
    )]
    DeserializeResponse {
        step: MinecraftAuthStep,
        raw: String,
        #[source]
        source: serde_json::Error,
        status_code: reqwest::StatusCode,
    },
    #[error("Request failed during step {step:?}: {}", request_error_text(.source))]
    Request {
        step: MinecraftAuthStep,
        #[source]
        source: reqwest::Error,
    },
    #[error("Error creating signed request buffer {step:?}: {source}")]
    ConstructingSignedRequest {
        step: MinecraftAuthStep,
        #[source]
        source: std::io::Error,
    },
    #[error("Error reading XBOX Session ID header")]
    NoSessionId,
    #[error("Error reading user hash")]
    NoUserHash,
    #[error("This Microsoft account does not have a Minecraft Java Edition license. You may only have Bedrock Edition.")]
    NoMinecraftLicense,
    #[error("{0}")]
    XboxError(String),
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct SaveDeviceToken {
    pub id: String,
    pub private_key: String,
    pub x: String,
    pub y: String,
    pub token: DeviceToken,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct MinecraftLoginFlow {
    pub verifier: String,
    pub challenge: String,
    /// SISU-Sitzung; `None`, wenn die Anmeldung ohne Xbox-Geräteanmeldung läuft (siehe
    /// [`device_route_failed`]).
    pub session_id: Option<String>,
    pub redirect_uri: String,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct DirectOAuthFlow {
    pub verifier: String,
    pub challenge: String,
    pub state: String,
    pub redirect_uri: String,
    pub authorize_url: String,
}

/// Salami: Antwort-Rohdaten nur geschwärzt und gekürzt in Fehlermeldungen – die gehen bis in
/// die Oberfläche.
fn masked_body(raw: &str) -> String {
    let masked = crate::utils::security_utils::mask_sensitive_data(raw);
    match masked.char_indices().nth(300) {
        Some((cut, _)) => format!("{}...", &masked[..cut]),
        None => masked,
    }
}

/// Salami: Die Ursachen unter einem reqwest-Fehler, von außen nach innen und ohne Wiederholungen.
/// reqwest selbst meldet nur „error sending request for url (…)“ – ob eine Firewall, der
/// Namensdienst oder ein Zertifikat schuld war, steht erst in dieser Kette.
fn request_error_causes(err: &reqwest::Error) -> Vec<String> {
    let mut causes: Vec<String> = Vec::new();
    let mut current = std::error::Error::source(err);
    while let Some(cause) = current {
        let text = cause.to_string();
        if !text.is_empty() && !causes.iter().any(|known| known.contains(&text)) {
            causes.push(text);
        }
        current = cause.source();
    }
    causes
}

/// Salami: reqwest-Meldung samt aller Ursachen in einer Zeile.
fn request_error_text(err: &reqwest::Error) -> String {
    let mut text = err.to_string();
    for cause in request_error_causes(err) {
        text.push_str(": ");
        text.push_str(&cause);
    }
    text
}

/// Salami: Woran eine Anfrage beim Anmelden gescheitert ist – damit die Meldung sagen kann,
/// was zu tun ist, statt nur „error sending request“.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NetworkProblem {
    /// Eine Firewall oder ein Virenschutz verbietet dem Launcher die Verbindung.
    Blocked,
    /// Der Servername ließ sich nicht auflösen (kein Internet, DNS-Filter, VPN).
    Dns,
    Timeout,
    /// Die Gegenseite oder etwas dazwischen hat die Verbindung abgelehnt oder getrennt.
    Refused,
    /// Die sichere Verbindung kam nicht zustande (Uhrzeit, HTTPS-Prüfung, Zertifikat).
    Certificate,
    Other,
}

impl NetworkProblem {
    pub fn key(self) -> &'static str {
        match self {
            Self::Blocked => "blocked",
            Self::Dns => "dns",
            Self::Timeout => "timeout",
            Self::Refused => "refused",
            Self::Certificate => "certificate",
            Self::Other => "other",
        }
    }
}

/// Windows-Fehlernummern: Socketfehler (WSA…) und HRESULTs von Schannel, das unter Windows die
/// HTTPS-Verbindungen aufbaut.
fn problem_from_os_code(code: i32) -> Option<NetworkProblem> {
    match code {
        10013 => Some(NetworkProblem::Blocked),
        11001..=11004 => Some(NetworkProblem::Dns),
        10060 => Some(NetworkProblem::Timeout),
        10050..=10054 | 10061 | 10064 | 10065 => Some(NetworkProblem::Refused),
        // HRESULT der Bereiche „Security“ (SEC_E_…, CRYPT_E_…) und „Cert“ (CERT_E_…)
        code if code < 0 && matches!(((code as u32) >> 16) & 0x1FFF, 9 | 11) => {
            Some(NetworkProblem::Certificate)
        }
        _ => None,
    }
}

/// „… (os error 10013)“ → 10013. Schannel-Fehler stecken nur als Text in der Kette.
fn os_code_in_text(text: &str) -> Option<i32> {
    let start = text.rfind("(os error ")? + "(os error ".len();
    let rest = &text[start..];
    rest[..rest.find(')')?].trim().parse().ok()
}

pub fn classify_request_error(err: &reqwest::Error) -> NetworkProblem {
    if err.is_timeout() {
        return NetworkProblem::Timeout;
    }
    let mut current = std::error::Error::source(err);
    while let Some(cause) = current {
        let text = cause.to_string().to_ascii_lowercase();
        if let Some(problem) = os_code_in_text(&text).and_then(problem_from_os_code) {
            return problem;
        }
        if let Some(io) = cause.downcast_ref::<std::io::Error>() {
            if let Some(problem) = io.raw_os_error().and_then(problem_from_os_code) {
                return problem;
            }
            match io.kind() {
                std::io::ErrorKind::PermissionDenied => return NetworkProblem::Blocked,
                std::io::ErrorKind::TimedOut => return NetworkProblem::Timeout,
                std::io::ErrorKind::ConnectionRefused
                | std::io::ErrorKind::ConnectionReset
                | std::io::ErrorKind::ConnectionAborted => return NetworkProblem::Refused,
                _ => {}
            }
        }
        if text.contains("dns error")
            || text.contains("failed to lookup address")
            || text.contains("no such host")
            || text.contains("name or service not known")
        {
            return NetworkProblem::Dns;
        }
        if text.contains("certificate")
            || text.contains("revocation")
            || text.contains("handshake")
            || text.contains("tls")
            || text.contains("ssl")
        {
            return NetworkProblem::Certificate;
        }
        current = cause.source();
    }
    NetworkProblem::Other
}

/// Salami: Für die Oberfläche – Problemart, Server und die innerste (meist aussagekräftigste)
/// Ursache, z. B. „No such host is known. (os error 11001)“.
pub fn request_error_summary(err: &reqwest::Error) -> (NetworkProblem, String, String) {
    let host = err
        .url()
        .and_then(|url| url.host_str())
        .unwrap_or_default()
        .to_string();
    let cause = request_error_causes(err)
        .pop()
        .unwrap_or_else(|| err.to_string());
    (classify_request_error(err), host, cause)
}

/// Salami: Manche Netze (Schul-, Jugendschutz- und Firmenfilter) sperren die Xbox-Geräteanmeldung
/// (device.auth.xboxlive.com, sisu.xboxlive.com), lassen die eigentliche Xbox-Anmeldung aber
/// durch. Dann meldet sich der Launcher ohne Geräte-Token an (siehe [`route_without_device`]).
/// Gemerkt wird das bis zum Neustart, damit nicht jede Erneuerung erst am gesperrten Server
/// hängen bleibt.
static DEVICE_ROUTE_BLOCKED: AtomicBool = AtomicBool::new(false);

/// Wie die Anmeldung im Launcher-Fenster läuft.
#[derive(Debug)]
pub enum EmbeddedLogin {
    /// Anmeldeseite von login.live.com mit Rückleitung auf oauth20_desktop.srf – über die
    /// Xbox-Geräteanmeldung (SISU) oder, wenn nur sie gesperrt ist, ohne sie.
    Live(MinecraftLoginFlow),
    /// Geräteanmeldung gesperrt: Anmeldung über login.microsoftonline.com wie beim Browser-Login
    /// (Rückleitung an den lokalen Server), nur im Launcher-Fenster.
    Direct,
}

/// Weg ohne Geräteanmeldung, siehe [`route_without_device`].
#[derive(Debug, PartialEq, Eq)]
enum RouteWithoutDevice {
    Direct,
    Live,
}

/// Wie lange die Prüfung vor dem Weg ohne Geräteanmeldung auf jeden Server wartet.
const ROUTE_CHECK_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(12);

fn device_route_blocked() -> bool {
    DEVICE_ROUTE_BLOCKED.load(Ordering::Relaxed)
}

/// Ob ein Fehler aus der Xbox-Geräteanmeldung stammt (Geräte-Token, SISU) – dann geht es ohne sie
/// weiter. Fehler der übrigen Schritte betreffen beide Wege gleich.
pub fn device_route_failed(err: &AppError) -> bool {
    use MinecraftAuthenticationError as E;
    let AppError::MinecraftAuthenticationError(err) = err else {
        return false;
    };
    let step = match err {
        E::Request { step, .. }
        | E::DeserializeResponse { step, .. }
        | E::SerializeBody { step, .. }
        | E::ConstructingSignedRequest { step, .. } => *step,
        // Geräteschlüssel und SISU-Sitzung gibt es nur auf diesem Weg
        E::NoSessionId | E::ReadingPublicKey | E::PEMSerialize(_) => return true,
        _ => return false,
    };
    matches!(
        step,
        MinecraftAuthStep::GetDeviceToken
            | MinecraftAuthStep::SisuAuthenticate
            | MinecraftAuthStep::SisuAuthorize
    )
}

fn note_device_route_failure(err: &AppError) {
    warn!("[Auth Flow] Xbox device login unavailable, continuing without it: {}", err);
    DEVICE_ROUTE_BLOCKED.store(true, Ordering::Relaxed);
}

/// Anmeldeseite für den Weg ohne Geräteanmeldung: dieselbe Client-ID, derselbe Umfang und
/// dieselbe Rückleitung wie über SISU, nur direkt bei login.live.com angefragt.
fn login_url_without_device(challenge: &str, state: &str) -> Result<String> {
    let mut url = url::Url::parse(LIVE_AUTHORIZE_URL)
        .map_err(|e| AppError::Other(format!("Failed to parse authorize URL: {}", e)))?;
    url.query_pairs_mut()
        .append_pair("client_id", MICROSOFT_CLIENT_ID)
        .append_pair("response_type", "code")
        .append_pair("scope", REQUESTED_SCOPE)
        .append_pair("redirect_uri", AUTH_REPLY_URL)
        .append_pair("code_challenge", challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", state)
        .append_pair("prompt", "select_account");
    Ok(url.to_string())
}

/// Welcher Weg ohne Geräteanmeldung in diesem Netz durchkommt. Geprüft werden die Server, mit denen
/// der Launcher selbst spricht (die Anmeldeseite lädt das Fenster wie ein Browser):
/// - **Direct** (bevorzugt): Token von login.microsoftonline.com, dann user.auth.xboxlive.com mit
///   „d=“ – derselbe Weg wie der Browser-Login, der in Filternetzen nachweislich durchkommt, in
///   denen der Launcher login.live.com nicht erreicht.
/// - **Live**: Token von login.live.com, dann user.auth.xboxlive.com mit „t=“ – falls nur
///   login.microsoftonline.com gesperrt ist.
///
/// Sonst sagt die Meldung gleich, welcher Server gesperrt ist, statt dass sich ein Fenster mit
/// einer Fehlerseite öffnet oder die Anmeldung erst nach dem Passwort scheitert. Jede HTTP-Antwort
/// des Servers selbst zählt als erreichbar; ein Versuch, kurze Wartezeit, alles gleichzeitig.
async fn route_without_device() -> Result<RouteWithoutDevice> {
    // Ohne Weiterleitungen: Eine Umleitung auf eine andere (vielleicht gesperrte) Seite soll nicht
    // als gesperrter Anmeldeserver zählen.
    let client = crate::config::http_client_builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(ROUTE_CHECK_TIMEOUT)
        .build()
        .map_err(|e| AppError::Other(format!("Failed to build HTTP client: {e}")))?;
    let reach = |url: &'static str, step: MinecraftAuthStep| {
        let request = client.get(url);
        async move {
            request
                .send()
                .await
                .map(|_| ())
                .map_err(|source| AppError::from(MinecraftAuthenticationError::Request { source, step }))
        }
    };
    let (identity, live, xbox) = tokio::join!(
        reach(DIRECT_OAUTH_TOKEN_URL, MinecraftAuthStep::GetOAuthToken),
        reach("https://login.live.com/oauth20_token.srf", MinecraftAuthStep::GetOAuthToken),
        reach("https://user.auth.xboxlive.com/user/authenticate", MinecraftAuthStep::XboxUserToken),
    );
    xbox?;
    match (identity, live) {
        (Ok(()), _) => Ok(RouteWithoutDevice::Direct),
        (Err(identity), Ok(())) => {
            warn!("[Auth Flow] login.microsoftonline.com unreachable, signing in via login.live.com: {identity}");
            Ok(RouteWithoutDevice::Live)
        }
        (Err(identity), Err(live)) => {
            warn!("[Auth Flow] login.live.com unreachable as well: {live}");
            Err(identity)
        }
    }
}

/// XSTS-Token für ein Microsoft-Token von login.live.com: über die Geräteanmeldung (SISU), wenn
/// ein Geräte-Token da ist und sie durchkommt, sonst ohne sie.
async fn live_token_to_xsts(
    access_token: &str,
    session_id: Option<&str>,
    device: Option<(DeviceTokenKey, DeviceToken, DateTime<Utc>)>,
) -> Result<DeviceToken> {
    if let Some((key, token, current_date)) = device {
        let via_sisu = async {
            info!("[Auth Flow] Authorizing with SISU");
            let authorized =
                sisu_authorize(session_id, access_token, &token.token, &key, current_date).await?;
            info!("[Auth Flow] Authorizing with XSTS");
            xsts_authorize(authorized.value, &token.token, &key, authorized.date).await
        }
        .await;
        match via_sisu {
            Ok(xsts) => return Ok(xsts.value),
            Err(err) if device_route_failed(&err) => note_device_route_failure(&err),
            Err(err) => return Err(err),
        }
    }
    info!("[Auth Flow] Authorizing with Xbox Live without the device login");
    // „t=“: Token einer Xbox-Titel-Client-ID von login.live.com (Azure-Apps nehmen „d=“)
    let user_token = xbox_user_token(&format!("t={access_token}")).await?;
    xsts_authorize_direct(user_token).await
}

fn publish_log_redactions(accounts: &[Credentials]) {
    let pairs: Vec<(String, String)> = accounts
        .iter()
        .map(|account| (account.username.clone(), account.id.to_string()))
        .collect();
    crate::utils::security_utils::set_known_accounts(&pairs);
}

#[derive(Clone)]
pub struct MinecraftAuthStore {
    accounts: Arc<RwLock<Vec<Credentials>>>,
    store_path: PathBuf,
    token: Arc<RwLock<Option<SaveDeviceToken>>>,
    save_lock: Arc<Mutex<()>>,
    /// Stick-Modus: Schlüssel aus dem Stick-Passwort, sobald entsperrt oder festgelegt.
    stick_key: Arc<RwLock<Option<crate::utils::secret_store::stick::StickKey>>>,
    /// Stick-Modus: noch gesperrte Account-Datei (wartet auf das Passwort). Solange sie
    /// gesperrt ist, wird nichts gespeichert, damit sie nicht überschrieben wird.
    stick_locked: Arc<RwLock<Option<String>>>,
}

/// Zustand der Account-Datei im Stick-Modus, für die Oberfläche.
#[derive(Clone, Debug, Serialize)]
pub struct StickAccountState {
    /// Account-Datei wartet auf das Stick-Passwort.
    pub locked: bool,
    /// Ein Passwort ist festgelegt (Accounts werden auf dem Stick gespeichert).
    pub has_password: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct AccountStore {
    accounts: Vec<Credentials>,
    token: Option<SaveDeviceToken>,
}

impl MinecraftAuthStore {
    pub async fn new() -> Result<Self> {
        // Create accounts directory if it doesn't exist
        let accounts_path = LAUNCHER_DIRECTORY.root_dir();
        if !accounts_path.exists() {
            std::fs::create_dir_all(&accounts_path)?;
        }

        let store_path = accounts_path.join("accounts.json");
        let manager = Self {
            accounts: Arc::new(RwLock::new(Vec::new())),
            store_path: store_path,
            token: Arc::new(RwLock::new(None)),
            save_lock: Arc::new(Mutex::new(())),
            stick_key: Arc::new(RwLock::new(None)),
            stick_locked: Arc::new(RwLock::new(None)),
        };

        manager.load().await?;
        Ok(manager)
    }

    pub async fn load(&self) -> Result<()> {
        trace!("[Storage] Starting load operation");

        if self.store_path.try_exists()? {
            trace!(
                "[Storage] Account file exists at: {}",
                self.store_path.display()
            );
            let data = fs::read_to_string(&self.store_path).await?;
            trace!(
                "[Storage] Successfully read data, length: {} bytes",
                data.len()
            );

            // Salami: Auf dem USB-Stick mit Stick-Passwort verschlüsselt – erst nach dem
            // Entsperren (`stick_unlock`) laden.
            if crate::utils::secret_store::stick::is_stick_file(&data) {
                info!("[Storage] Account file on the USB stick is locked until the stick password is entered");
                *self.stick_locked.write().await = Some(data);
                return Ok(());
            }

            // Salami: Login-Daten liegen per Windows DPAPI verschlüsselt; alte Klartext-Dateien
            // werden unten sofort verschlüsselt neu geschrieben.
            let (json, was_plain) = match crate::utils::secret_store::open(&data) {
                Ok(crate::utils::secret_store::Opened::Protected(plain)) => (plain, false),
                Ok(crate::utils::secret_store::Opened::Plain) => (data, true),
                Err(e) => {
                    // Nicht entschlüsselbar (anderer PC/Windows-Benutzer): beiseitelegen statt
                    // überschreiben, mit leeren Accounts starten.
                    let aside = self.store_path.with_extension(format!(
                        "json.unreadable-{}",
                        Utc::now().format("%Y%m%d%H%M%S")
                    ));
                    error!(
                        "[Storage] Account file cannot be decrypted on this Windows account ({}). Moved to {} – please sign in again.",
                        e,
                        aside.display()
                    );
                    let _ = fs::rename(&self.store_path, &aside).await;
                    return Ok(());
                }
            };

            let store: AccountStore = match serde_json::from_str(&json) {
                Ok(store) => store,
                Err(e) => {
                    error!(
                        "[Storage] Failed to deserialize account data: {}. The accounts.json file appears to be corrupted. Resetting to empty state.",
                        e
                    );

                    // Create new empty store - no backup needed as corrupted data is useless
                    AccountStore {
                        accounts: Vec::new(),
                        token: None,
                    }
                }
            };

            let account_count = store.accounts.len();
            let has_device_token = store.token.is_some();
            let mut accounts = self.accounts.write().await;
            *accounts = store.accounts;
            publish_log_redactions(&accounts);

            // Also restore saved device token
            {
                let mut token_guard = self.token.write().await;
                *token_guard = store.token;
            }
            info!(
                "[Storage] Loaded {} accounts (device token: {})",
                account_count,
                if has_device_token { "yes" } else { "no" }
            );
            drop(accounts);
            if was_plain && cfg!(windows) && !crate::portable::is_portable() {
                match self.save().await {
                    Ok(()) => info!("[Storage] Account file is now encrypted for this Windows account"),
                    Err(e) => error!("[Storage] Could not encrypt the account file: {}", e),
                }
            }
        } else {
            info!("[Storage] No account file found, starting with empty accounts");
        }

        Ok(())
    }

    async fn save(&self) -> Result<()> {
        // Serialize saves so concurrent callers can't interleave writes to accounts.json
        let _save_guard = self.save_lock.lock().await;
        debug!("[Storage] Starting save operation");

        let store = {
            let accounts = self.accounts.read().await;
            let device_token = self.token.read().await;
            AccountStore {
                accounts: accounts.clone(),
                token: device_token.clone(),
            }
        };
        publish_log_redactions(&store.accounts);
        debug!(
            "[Storage] Saving AccountStore with {} accounts to: {}",
            store.accounts.len(),
            self.store_path.display()
        );

        let data = if crate::portable::is_portable() {
            // Stick: nie mit DPAPI (geht am nächsten PC nicht auf) und nie im Klartext.
            if self.stick_locked.read().await.is_some() {
                warn!("[Storage] Stick account file is still locked – not saving");
                return Ok(());
            }
            match self.stick_key.read().await.as_ref() {
                Some(key) => key.seal(&serde_json::to_string(&store)?)?,
                None => {
                    info!("[Storage] No stick password yet – accounts are kept in memory only");
                    return Ok(());
                }
            }
        } else {
            crate::utils::secret_store::seal(&serde_json::to_string(&store)?)?
        };
        write_atomic(&self.store_path, data).await?;

        debug!("[Storage] Save operation completed successfully");
        Ok(())
    }

    async fn refresh_and_get_device_token(
        &self,
        current_date: DateTime<Utc>,
        force_generate: bool,
    ) -> Result<(DeviceTokenKey, DeviceToken, DateTime<Utc>, bool)> {
        info!("refresh_and_get_device_token");

        // Prefer reusing the existing key unless explicitly forced to generate a new one
        if !force_generate {
            // Read current saved device token/key once
            let saved = {
                let current_token = self.token.read().await;
                current_token.clone()
            };

            if let Some(saved_token) = saved {
                // Parse existing private key and construct the key material
                let private_key = SigningKey::from_pkcs8_pem(&saved_token.private_key)
                    .map_err(|err| MinecraftAuthenticationError::PEMSerialize(err))?;

                let key = DeviceTokenKey {
                    id: saved_token.id.clone(),
                    key: private_key,
                    x: saved_token.x.clone(),
                    y: saved_token.y.clone(),
                };

                // If the cached token is still valid, return it directly without a refresh call
                if saved_token.token.not_after > current_date {
                    return Ok((key, saved_token.token.clone(), current_date, false));
                }

                // Otherwise, request a fresh device token using the same key
                let res = device_token(&key, current_date).await?;

                // Update only the token in storage (keep the same key)
                {
                    let mut token_guard = self.token.write().await;
                    if let Some(stored) = token_guard.as_mut() {
                        stored.token = res.value.clone();
                    }
                }
                self.save().await?;

                // false indicates we reused the existing key
                return Ok((key, res.value, res.date, false));
            }
        }

        // No existing key or forced generation: create a new key and token
        let key = generate_key()?;
        let res = device_token(&key, current_date).await?;

        let new_token = SaveDeviceToken {
            id: key.id.clone(),
            private_key: key
                .key
                .to_pkcs8_pem(LineEnding::default())
                .map_err(|err| MinecraftAuthenticationError::PEMSerialize(err))?
                .to_string(),
            x: key.x.clone(),
            y: key.y.clone(),
            token: res.value.clone(),
        };

        {
            let mut token = self.token.write().await;
            *token = Some(new_token);
        }

        self.save().await?;
        // true indicates a new key was generated
        Ok((key, res.value, res.date, true))
    }

    /// Starts a direct OAuth2 flow (for Flatpak/localhost redirect)
    /// This uses the direct OAuth2 endpoint instead of SISU
    pub async fn login_begin_direct_oauth(&self, redirect_uri: &str) -> Result<DirectOAuthFlow> {
        info!("[Direct OAuth Flow] Starting direct OAuth2 login");
        
        // Generate OAuth challenge
        let verifier = generate_oauth_challenge();
        let mut hasher = sha2::Sha256::new();
        hasher.update(&verifier);
        let result = hasher.finalize();
        let challenge = BASE64_URL_SAFE_NO_PAD.encode(result);
        
        // Generate state
        let state = generate_oauth_challenge();
        
        // Build authorization URL
        let mut authorize_url = url::Url::parse(DIRECT_OAUTH_AUTHORIZE_URL)
            .map_err(|e| AppError::Other(format!("Failed to parse authorize URL: {}", e)))?;
        
        authorize_url.query_pairs_mut()
            .append_pair("client_id", DIRECT_OAUTH_CLIENT_ID)
            .append_pair("response_type", "code")
            .append_pair("redirect_uri", redirect_uri)
            .append_pair("scope", "XboxLive.signin offline_access")
            .append_pair("code_challenge", &challenge)
            .append_pair("code_challenge_method", "S256")
            .append_pair("state", &state)
            .append_pair("prompt", "select_account");
        
        info!("[Direct OAuth Flow] Generated authorization URL");
        
        Ok(DirectOAuthFlow {
            verifier,
            challenge,
            state,
            redirect_uri: redirect_uri.to_string(),
            authorize_url: authorize_url.to_string(),
        })
    }

    pub async fn login_begin(&self, redirect_uri: Option<&str>) -> Result<EmbeddedLogin> {
        info!("[Auth Flow] Starting login_begin process");
        if !device_route_blocked() {
            match self.login_begin_sisu(redirect_uri).await {
                Ok(flow) => return Ok(EmbeddedLogin::Live(flow)),
                // Die Wege ohne Geräteanmeldung haben ihre eigene, feste Rückleitung
                Err(err) if redirect_uri.is_none() && device_route_failed(&err) => {
                    note_device_route_failure(&err)
                }
                Err(err) => return Err(err),
            }
        }

        if route_without_device().await? == RouteWithoutDevice::Direct {
            info!("[Auth Flow] Signing in via login.microsoftonline.com, without the Xbox device login");
            return Ok(EmbeddedLogin::Direct);
        }
        info!("[Auth Flow] Signing in via login.live.com, without the Xbox device login");
        let verifier = generate_oauth_challenge();
        let challenge = BASE64_URL_SAFE_NO_PAD.encode(sha2::Sha256::digest(&verifier));
        let redirect_uri = login_url_without_device(&challenge, &generate_oauth_challenge())?;
        Ok(EmbeddedLogin::Live(MinecraftLoginFlow {
            verifier,
            challenge,
            session_id: None,
            redirect_uri,
        }))
    }

    async fn login_begin_sisu(&self, redirect_uri: Option<&str>) -> Result<MinecraftLoginFlow> {
        info!("[Auth Flow] Initializing device token refresh");
        let (key, token, current_date, valid_date) =
            self.refresh_and_get_device_token(Utc::now(), false).await?;

        info!("[Auth Flow] Generating OAuth challenge");
        let verifier = generate_oauth_challenge();
        let mut hasher = sha2::Sha256::new();
        hasher.update(&verifier);
        let result = hasher.finalize();
        let challenge = BASE64_URL_SAFE_NO_PAD.encode(result);

        match sisu_authenticate(&token.token, &challenge, &key, current_date, redirect_uri).await {
            Ok((session_id, redirect_uri)) => {
                info!("[Auth Flow] SISU authentication successful");
                info!(
                    "[Auth Flow] Session ID generated: {}",
                    crate::utils::security_utils::mask_identifier(&session_id)
                );
                Ok(MinecraftLoginFlow {
                    verifier,
                    challenge,
                    session_id: Some(session_id),
                    redirect_uri: redirect_uri.value.msa_oauth_redirect,
                })
            }
            Err(err) => {
                info!("[Auth Flow] SISU authentication failed: {:?}", err);
                if !valid_date {
                    info!("[Auth Flow] Retrying with new device token due to invalid date");
                    let (key, token, current_date, _) =
                        self.refresh_and_get_device_token(Utc::now(), false).await?;

                    info!("[Auth Flow] Regenerating OAuth challenge for retry");
                    let verifier = generate_oauth_challenge();
                    let mut hasher = sha2::Sha256::new();
                    hasher.update(&verifier);
                    let result = hasher.finalize();
                    let challenge = BASE64_URL_SAFE_NO_PAD.encode(result);

                    info!("[Auth Flow] Retrying SISU authentication");
                    let (session_id, redirect_uri) =
                        sisu_authenticate(&token.token, &challenge, &key, current_date, redirect_uri).await?;

                    info!(
                        "[Auth Flow] Retry successful - New session ID: {}",
                        crate::utils::security_utils::mask_identifier(&session_id)
                    );
                    Ok(MinecraftLoginFlow {
                        verifier,
                        challenge,
                        session_id: Some(session_id),
                        redirect_uri: redirect_uri.value.msa_oauth_redirect,
                    })
                } else {
                    info!("[Auth Flow] Authentication failed and no retry possible");
                    Err(err)
                }
            }
        }
    }

    /// Helper method to emit login progress events
    async fn emit_login_progress_event(
        state: &Arc<crate::state::State>,
        event_id: Uuid,
        event_type: crate::state::event_state::EventType,
        message: &str,
        progress: Option<f64>,
    ) -> Result<()> {
        state.emit_event(crate::state::event_state::EventPayload {
            event_id,
            event_type,
            target_id: None,
            message: message.to_string(),
            progress,
            error: None,
        }).await
    }

    /// Helper method to emit login error events
    fn emit_login_error_event(
        state: &Arc<crate::state::State>,
        event_id: Uuid,
        error_message: String,
    ) {
        let state_clone = Arc::clone(state);
        tokio::spawn(async move {
            let _ = state_clone.emit_event(crate::state::event_state::EventPayload {
                event_id,
                event_type: crate::state::event_state::EventType::Error,
                target_id: None,
                message: error_message.clone(),
                progress: None,
                error: Some(error_message),
            }).await;
        });
    }

    /// Completes the direct OAuth2 flow (for Flatpak/localhost redirect)
    pub async fn login_finish_direct_oauth(&self, code: &str, flow: DirectOAuthFlow) -> Result<Credentials> {
        self.login_finish_direct_oauth_with_events(code, flow, Uuid::new_v4()).await
    }

    /// Completes the direct OAuth2 flow with event emission (for Flatpak/localhost redirect)
    pub async fn login_finish_direct_oauth_with_events(&self, code: &str, flow: DirectOAuthFlow, event_id: Uuid) -> Result<Credentials> {
        info!("[Direct OAuth Flow] Starting login_finish_direct_oauth");
        let state = crate::state::State::get().await?;
        
        // Exchange code for access token
        info!("[Direct OAuth Flow] Exchanging code for access token");
        let oauth_token = direct_oauth_token(code, &flow.verifier, &flow.redirect_uri).await
            .map_err(|e| {
                Self::emit_login_error_event(&state, event_id, format!("Failed to exchange authorization code: {}", e));
                e
            })?;
        
        // Exchange Microsoft access token for Xbox token (RPS method, no SISU)
        info!("[Direct OAuth Flow] Exchanging Microsoft token for Xbox token");
        Self::emit_login_progress_event(
            &state,
            event_id,
            crate::state::event_state::EventType::AccountLoginExchangingXboxToken,
            "Exchanging Microsoft token for Xbox token",
            Some(50.0),
        ).await?;
        let xbox_token = xbox_user_token(&format!("d={}", oauth_token.value.access_token)).await
            .map_err(|e| {
                Self::emit_login_error_event(&state, event_id, format!("Failed to authenticate with Xbox: {}", e));
                e
            })?;
        
        // Exchange Xbox token for XSTS token
        info!("[Direct OAuth Flow] Exchanging Xbox token for XSTS token");
        Self::emit_login_progress_event(
            &state,
            event_id,
            crate::state::event_state::EventType::AccountLoginExchangingXstsToken,
            "Exchanging Xbox token for XSTS token",
            Some(60.0),
        ).await?;
        let xsts_token = xsts_authorize_direct(xbox_token).await
            .map_err(|e| {
                Self::emit_login_error_event(&state, event_id, format!("Failed to authorize XSTS token: {}", e));
                e
            })?;
        
        // Get Minecraft token
        info!("[Direct OAuth Flow] Getting Minecraft token");
        Self::emit_login_progress_event(
            &state,
            event_id,
            crate::state::event_state::EventType::AccountLoginGettingMinecraftToken,
            "Getting Minecraft access token",
            Some(70.0),
        ).await?;
        let minecraft_token = minecraft_token(xsts_token).await
            .map_err(|e| {
                Self::emit_login_error_event(&state, event_id, format!("Failed to get Minecraft token: {}", e));
                e
            })?;
        
        // Check entitlements
        info!("[Direct OAuth Flow] Checking Minecraft entitlements");
        Self::emit_login_progress_event(
            &state,
            event_id,
            crate::state::event_state::EventType::AccountLoginCheckingEntitlements,
            "Checking Minecraft entitlements",
            Some(80.0),
        ).await?;
        minecraft_entitlements(&minecraft_token.access_token).await
            .map_err(|e| {
                Self::emit_login_error_event(&state, event_id, format!("Failed to check Minecraft entitlements: {}", e));
                e
            })?;
        
        // Get profile
        info!("[Direct OAuth Flow] Fetching Minecraft profile");
        Self::emit_login_progress_event(
            &state,
            event_id,
            crate::state::event_state::EventType::AccountLoginFetchingProfile,
            "Fetching Minecraft profile",
            Some(90.0),
        ).await?;
        let profile = minecraft_profile(&minecraft_token.access_token).await
            .map_err(|e| {
                Self::emit_login_error_event(&state, event_id, format!("Failed to fetch Minecraft profile: {}", e));
                e
            })?;
        info!(
            "[Direct OAuth Flow] Profile retrieved - ID: {:?}, Name: {}",
            profile.id, profile.name
        );
        
        let profile_id = profile.id.unwrap_or_default();

        let credentials = Credentials {
            id: profile_id,
            active: true,
            username: profile.name,
            access_token: minecraft_token.access_token,
            refresh_token: oauth_token.value.refresh_token,
            expires: oauth_token.date + Duration::seconds(oauth_token.value.expires_in as i64),
            auth_flow: Some(AuthFlow::Direct),
            mc_access_token_expires: Some(mc_token_expiry(minecraft_token.expires_in)),
            legacy_credentials: LegacyCredentials::default(),
        };

        self.update_or_insert(credentials.clone()).await?;
        info!("[Direct OAuth Flow] Login process completed successfully (auth_flow: Direct)");
        
        Ok(credentials)
    }

    pub async fn login_finish(&self, code: &str, flow: MinecraftLoginFlow) -> Result<Credentials> {
        info!("[Auth Flow] Starting login_finish process");
        let device = match flow.session_id {
            Some(_) if !device_route_blocked() => {
                info!("[Auth Flow] Refreshing device token");
                match self.refresh_and_get_device_token(Utc::now(), false).await {
                    Ok((key, token, _, _)) => Some((key, token)),
                    Err(err) if device_route_failed(&err) => {
                        note_device_route_failure(&err);
                        None
                    }
                    Err(err) => return Err(err),
                }
            }
            _ => None,
        };

        info!("[Auth Flow] Getting OAuth token");
        let oauth_token = oauth_token(code, &flow.verifier).await?;

        // Der Code gilt für beide Wege: Scheitert die Geräteanmeldung erst jetzt, geht es ohne
        // sie weiter, statt dass sich der Spieler noch einmal anmelden muss.
        let xbox_token = live_token_to_xsts(
            &oauth_token.value.access_token,
            flow.session_id.as_deref(),
            device.map(|(key, token)| (key, token, oauth_token.date)),
        )
        .await?;

        info!("[Auth Flow] Getting Minecraft token");
        let minecraft_token = minecraft_token(xbox_token).await?;

        info!("[Auth Flow] Checking Minecraft entitlements");
        minecraft_entitlements(&minecraft_token.access_token).await?;

        info!("[Auth Flow] Fetching Minecraft profile");
        let profile = minecraft_profile(&minecraft_token.access_token).await?;
        info!(
            "[Auth Flow] Profile retrieved - ID: {:?}, Name: {}",
            profile.id, profile.name
        );

        let profile_id = profile.id.unwrap_or_default();
        info!("[Auth Flow] Using profile ID: {}", profile_id);

        let credentials = Credentials {
            id: profile_id,
            active: true,
            username: profile.name,
            access_token: minecraft_token.access_token,
            refresh_token: oauth_token.value.refresh_token,
            expires: oauth_token.date + Duration::seconds(oauth_token.value.expires_in as i64),
            auth_flow: Some(AuthFlow::Sisu),
            mc_access_token_expires: Some(mc_token_expiry(minecraft_token.expires_in)),
            legacy_credentials: LegacyCredentials::default(),
        };

        info!(
            "[Auth Flow] Updating/inserting credentials for account: {}",
            credentials.username
        );
        self.update_or_insert(credentials.clone()).await?;
        info!("[Auth Flow] Login process completed successfully (auth_flow: Sisu)");

        Ok(credentials)
    }

    async fn refresh_token(&self, creds: &Credentials) -> Result<Option<Credentials>> {
        info!(
            "[Token Refresh] Starting token refresh for account: {} (auth_flow: {:?})",
            creds.username, creds.auth_flow
        );
        let cred_id = creds.id;
        let profile_name = creds.username.clone();

        // Use the stored auth_flow to determine which refresh method to use
        // For backwards compatibility, None defaults to trying Direct first, then SISU
        match creds.auth_flow {
            Some(AuthFlow::Direct) => {
                info!("[Token Refresh] Using Direct OAuth flow");
                self.refresh_token_direct(creds, cred_id, profile_name).await
            }
            Some(AuthFlow::Sisu) => {
                info!("[Token Refresh] Using SISU flow");
                self.refresh_token_sisu(creds, cred_id, profile_name).await
            }
            None => {
                // Backwards compatibility: try SISU first (default), then Direct
                info!("[Token Refresh] No auth_flow stored, trying SISU first (default)...");
                match self.refresh_token_sisu(creds, cred_id, profile_name.clone()).await {
                    Ok(result) => Ok(result),
                    Err(sisu_err) => {
                        if let Some(reason) = keep_cached_credentials_reason(&sisu_err) {
                            info!("[Token Refresh] SISU flow failed ({}); skipping Direct fallback", reason);
                            return Err(sisu_err);
                        }
                        info!("[Token Refresh] SISU flow failed: {:?}, trying Direct...", sisu_err);
                        self.refresh_token_direct(creds, cred_id, profile_name).await
                    }
                }
            }
        }
    }

    /// Refresh token using Direct OAuth flow (browser-based login)
    async fn refresh_token_direct(&self, creds: &Credentials, cred_id: Uuid, profile_name: String) -> Result<Option<Credentials>> {
        info!("[Token Refresh] Getting OAuth refresh token (Direct flow)");
        let oauth_token = oauth_refresh_direct(&creds.refresh_token).await?;

        info!("[Token Refresh] Getting Xbox token (direct via RPS)");
        let xbox_token = xbox_user_token(&format!("d={}", oauth_token.value.access_token)).await?;

        info!("[Token Refresh] Authorizing with XSTS (direct)");
        let xsts_token = xsts_authorize_direct(xbox_token).await?;

        info!("[Token Refresh] Getting Minecraft token");
        let minecraft_token = minecraft_token(xsts_token).await?;

        info!("[Token Refresh] Creating new credentials");
        let val = Credentials {
            id: cred_id,
            username: profile_name,
            access_token: minecraft_token.access_token,
            refresh_token: oauth_token.value.refresh_token,
            expires: oauth_token.date + Duration::seconds(oauth_token.value.expires_in as i64),
            active: creds.active,
            auth_flow: Some(AuthFlow::Direct),
            mc_access_token_expires: Some(mc_token_expiry(minecraft_token.expires_in)),
            legacy_credentials: LegacyCredentials::default(),
        };

        info!("[Token Refresh] Updating account in storage");
        self.update_or_insert(val.clone()).await?;
        info!("[Token Refresh] Token refresh completed successfully (Direct flow)");

        Ok(Some(val))
    }

    /// Refresh token using SISU flow (device flow)
    async fn refresh_token_sisu(&self, creds: &Credentials, cred_id: Uuid, profile_name: String) -> Result<Option<Credentials>> {
        info!("[Token Refresh] Getting OAuth refresh token (SISU flow)");
        let oauth_token = oauth_refresh(&creds.refresh_token).await?;

        let device = if device_route_blocked() {
            None
        } else {
            info!("[Token Refresh] Refreshing device token");
            match self.refresh_and_get_device_token(oauth_token.date, false).await {
                Ok((key, token, current_date, _)) => Some((key, token, current_date)),
                Err(err) if device_route_failed(&err) => {
                    note_device_route_failure(&err);
                    None
                }
                Err(err) => return Err(err),
            }
        };

        let xbox_token =
            live_token_to_xsts(&oauth_token.value.access_token, None, device).await?;

        info!("[Token Refresh] Getting Minecraft token");
        let minecraft_token = minecraft_token(xbox_token).await?;

        info!("[Token Refresh] Creating new credentials");
        let val = Credentials {
            id: cred_id,
            username: profile_name,
            access_token: minecraft_token.access_token,
            refresh_token: oauth_token.value.refresh_token,
            expires: oauth_token.date + Duration::seconds(oauth_token.value.expires_in as i64),
            active: creds.active,
            auth_flow: Some(AuthFlow::Sisu),
            mc_access_token_expires: Some(mc_token_expiry(minecraft_token.expires_in)),
            legacy_credentials: LegacyCredentials::default(),
        };

        info!("[Token Refresh] Updating account in storage");
        self.update_or_insert(val.clone()).await?;
        info!("[Token Refresh] Token refresh completed successfully (SISU flow)");

        Ok(Some(val))
    }

    pub async fn get_account_by_id(&self, id: Uuid) -> Result<Option<Credentials>> {
        let accounts = self.accounts.read().await;
        Ok(accounts.iter().find(|acc| acc.id == id).cloned())
    }

    /// Gets an account by ID and refreshes its tokens if necessary.
    ///
    /// This method retrieves an account by its ID, refreshes the Microsoft/Minecraft token
    /// if needed, updates the account in storage, and returns the refreshed credentials.
    ///
    /// # Arguments
    /// * `id` - The UUID of the account to retrieve
    ///
    /// # Returns
    /// * `Ok(Some(Credentials))` - The refreshed account credentials
    /// * `Ok(None)` - Account not found
    /// * `Err` - Error during retrieval or refresh
    pub async fn get_account_by_id_with_refresh(
        &self,
        id: Uuid,
    ) -> Result<Option<Credentials>> {
        info!(
            "[Account Manager] Getting account by ID with refresh: {}",
            id
        );

        // Get the account from storage
        let account = self.get_account_by_id(id).await?;

        if let Some(creds) = account {
            info!(
                "[Account Manager] Found account: {}. Refreshing tokens.",
                creds.username
            );

            // Refresh tokens if needed
            let updated_account = self
                .update_norisk_and_microsoft_token(&creds)
                .await?;

            if let Some(updated) = updated_account {
                // Update account in storage after refresh
                {
                    debug!("[Account Manager] Acquiring write lock to update account");
                    let mut accounts = self.accounts.write().await;
                    debug!("[Account Manager] Successfully acquired write lock");
                    if let Some(existing) = accounts.iter_mut().find(|acc| acc.id == updated.id) {
                        debug!("[Account Manager] Updating account in list");
                        *existing = updated.clone();
                    }
                    debug!("[Account Manager] Releasing write lock");
                } // Write-Lock wird hier freigegeben

                debug!("[Account Manager] Saving updated account");
                self.save().await?;
                debug!("[Account Manager] Successfully saved account");

                Ok(Some(updated))
            } else {
                debug!("[Account Manager] Token refresh returned None, using original credentials");
                Ok(Some(creds))
            }
        } else {
            info!("[Account Manager] Account with ID {} not found", id);
            Ok(None)
        }
    }

    pub async fn update_or_insert(&self, credentials: Credentials) -> Result<()> {
        debug!("[Account Manager] Starting account update/insert operation");
        debug!("[Account Manager] Account ID: {}", credentials.id);
        debug!("[Account Manager] Username: {}", credentials.username);

        {
            let mut accounts = self.accounts.write().await;

            // If new credentials are active, deactivate all other accounts first
            if credentials.active {
                debug!("[Account Manager] New account is active, deactivating all other accounts");
                for account in accounts.iter_mut() {
                    account.active = false;
                }
            }

            // Wenn der Account existiert, aktualisiere ihn
            if let Some(existing) = accounts.iter_mut().find(|acc| acc.id == credentials.id) {
                debug!("[Account Manager] Found existing account, updating credentials");
                *existing = credentials;
                info!("[Account Manager] Account successfully updated");
            } else {
                // Wenn der Account nicht existiert, füge ihn hinzu
                debug!("[Account Manager] No existing account found, creating new account");
                accounts.push(credentials);
                info!("[Account Manager] New account successfully created");
            }
        } // Write-Lock wird hier automatisch freigegeben

        debug!("[Account Manager] Saving account changes to storage");
        self.save().await?;
        debug!("[Account Manager] Account changes successfully saved");

        Ok(())
    }

    /// Erneuert das Microsoft-/Minecraft-Token, wenn es bald abläuft. `Ok(None)` heißt:
    /// nichts geändert, die gespeicherten Daten gelten weiter. (Der Name stammt noch aus der
    /// Zeit mit NoRisk-Token; das gibt es nicht mehr.)
    pub async fn update_norisk_and_microsoft_token(
        &self,
        creds: &Credentials,
    ) -> Result<Option<Credentials>> {
        trace!(
            "[Token Check] Starting token validation check for user: {}",
            creds.username
        );
        trace!(
            "[Token Check] Microsoft token expires at: {}",
            creds.expires
        );

        // Refresh on the Minecraft token's own expiry (12h buffer, Prism-style); None = legacy
        // account → refresh once to populate the field.
        let mc_stale = match creds.mc_access_token_expires {
            Some(exp) => exp <= Utc::now() + Duration::hours(12),
            None => true,
        };
        if mc_stale {
            info!("[Token Check] Minecraft token stale or nearing expiry, initiating proactive refresh");
            let old_credentials = creds.clone();

            let res = self.refresh_token(&old_credentials).await;

            match res {
                Ok(Some(refreshed)) => {
                    info!("[Token Check] Successfully refreshed Microsoft token");
                    Ok(Some(refreshed))
                }
                Ok(None) => {
                    info!("[Token Check] Failed to refresh Microsoft token - No credentials found");
                    Err(AppError::NoCredentialsError)
                }
                Err(err) => {
                    if let Some(reason) = keep_cached_credentials_reason(&err) {
                        info!(
                            "[Token Check] {} during refresh, using cached credentials",
                            reason
                        );
                        if is_offline_error(&err) {
                            emit_offline_mode(&creds.username).await;
                        }
                        return Ok(None);
                    }
                    info!("[Token Check] Error during token refresh: {:?}", err);
                    Err(err)
                }
            }
        } else {
            debug!("[Token Check] Microsoft token valid until {}", creds.expires);
            // Nothing changed — signal callers to skip the redundant save
            Ok(None)
        }
    }

    pub async fn get_active_account(&self) -> Result<Option<Credentials>> {
        trace!("[Account Manager] Starting get_active_account process");

        // Zuerst nur lesen um den aktiven Account zu finden
        let active_account = {
            trace!("[Account Manager] Acquiring read lock to find active account");
            let accounts = self.accounts.read().await;
            trace!("[Account Manager] Successfully acquired read lock");
            let account = accounts.iter().find(|acc| acc.active).cloned();
            trace!(
                "[Account Manager] Active account found: {}",
                account.is_some()
            );
            account
        };

        if let Some(account) = active_account {
            trace!(
                "[Account Manager] Refreshing credentials for active account: {}",
                account.username
            );
            // Refresh credentials if needed
            let updated_account = self
                .update_norisk_and_microsoft_token(&account)
                .await?;

            if let Some(updated) = updated_account {
                // Aktualisiere den Account in der Liste
                {
                    debug!("[Account Manager] Acquiring write lock to update account");
                    let mut accounts = self.accounts.write().await;
                    debug!("[Account Manager] Successfully acquired write lock");
                    if let Some(existing) = accounts.iter_mut().find(|acc| acc.id == updated.id) {
                        debug!("[Account Manager] Updating account in list");
                        *existing = updated.clone();
                    }
                    debug!("[Account Manager] Releasing write lock");
                } // Write-Lock wird hier freigegeben

                debug!("[Account Manager] Saving updated account");
                self.save().await?;
                debug!("[Account Manager] Successfully saved account");

                Ok(Some(updated))
            } else {
                Ok(Some(account))
            }
        } else {
            debug!("[Account Manager] No active account found, checking for any accounts");

            // Wenn kein Account aktiv ist, aber Accounts existieren, setze den ersten als aktiv
            let first_account = {
                let mut accounts = self.accounts.write().await;
                if let Some(first_account) = accounts.first_mut() {
                    info!(
                        "[Account Manager] Setting first account as active: {}",
                        first_account.username
                    );
                    first_account.active = true;
                    Some(first_account.clone())
                } else {
                    None
                }
            }; // Write-Lock wird hier freigegeben

            if let Some(account) = first_account {
                debug!("[Account Manager] Saving changes");
                self.save().await?;
                debug!("[Account Manager] Successfully saved changes");
                Ok(Some(account))
            } else {
                info!("[Account Manager] No accounts found at all");
                Ok(None)
            }
        }
    }

    pub async fn remove_account(&self, id: Uuid) -> Result<()> {
        debug!("[Account Manager] Starting account removal for ID: {}", id);

        {
            debug!("[Account Manager] Acquiring write lock for account removal");
            let mut accounts = self.accounts.write().await;
            debug!("[Account Manager] Successfully acquired write lock");

            let initial_count = accounts.len();
            accounts.retain(|acc| acc.id != id);
            let final_count = accounts.len();

            if initial_count == final_count {
                info!("[Account Manager] Warning: No account found with ID {}", id);
            } else {
                info!("[Account Manager] Successfully removed account");
            }
            debug!("[Account Manager] Releasing write lock");
        } // Write-Lock wird hier freigegeben

        debug!("[Account Manager] Saving changes after account removal");
        self.save().await?;
        debug!("[Account Manager] Successfully saved changes");

        Ok(())
    }

    /// Stick-Modus: Zustand der Account-Datei.
    pub async fn stick_state(&self) -> StickAccountState {
        StickAccountState {
            locked: self.stick_locked.read().await.is_some(),
            has_password: self.stick_key.read().await.is_some(),
        }
    }

    /// Stick-Modus: Account-Datei mit dem Stick-Passwort öffnen.
    pub async fn stick_unlock(&self, password: String) -> Result<()> {
        let Some(data) = self.stick_locked.read().await.clone() else {
            return Ok(());
        };
        let (json, key) = tokio::task::spawn_blocking(move || {
            crate::utils::secret_store::stick::open(&data, &password)
        })
        .await
        .map_err(|e| AppError::Other(format!("Unlock failed: {e}")))??;
        let store: AccountStore = serde_json::from_str(&json)?;
        {
            let mut accounts = self.accounts.write().await;
            *accounts = store.accounts;
            publish_log_redactions(&accounts);
        }
        *self.token.write().await = store.token;
        *self.stick_key.write().await = Some(key);
        *self.stick_locked.write().await = None;
        info!("[Storage] Stick account file unlocked");
        Ok(())
    }

    /// Stick-Modus: neues Passwort festlegen (ersetzt eine noch gesperrte Datei, z. B. bei
    /// vergessenem Passwort – die alten Accounts sind dann weg) und speichern.
    pub async fn stick_set_password(&self, password: String) -> Result<()> {
        let key = tokio::task::spawn_blocking(move || {
            crate::utils::secret_store::stick::StickKey::new(&password)
        })
        .await
        .map_err(|e| AppError::Other(format!("Password failed: {e}")))??;
        *self.stick_key.write().await = Some(key);
        *self.stick_locked.write().await = None;
        self.save().await
    }

    /// Alle Accounts samt Gerätetoken, verschlüsselt mit `password` – für einen neuen Stick.
    pub async fn export_for_stick(&self, password: String) -> Result<String> {
        let store = AccountStore {
            accounts: self.accounts.read().await.clone(),
            token: self.token.read().await.clone(),
        };
        let json = serde_json::to_string(&store)?;
        tokio::task::spawn_blocking(move || {
            let key = crate::utils::secret_store::stick::StickKey::new(&password)?;
            key.seal(&json)
        })
        .await
        .map_err(|e| AppError::Other(format!("Export failed: {e}")))?
    }

    pub async fn get_all_accounts(&self) -> Result<Vec<Credentials>> {
        trace!("[Account Manager] Starting get_all_accounts operation");

        trace!("[Account Manager] Acquiring read lock");
        let accounts = self.accounts.read().await;
        trace!("[Account Manager] Successfully acquired read lock");

        trace!("[Account Manager] Found {} accounts", accounts.len());
        let accounts_clone = accounts.clone();

        trace!("[Account Manager] Returning all accounts");
        Ok(accounts_clone)
    }

    pub async fn set_active_account(&self, account_id: Uuid) -> Result<()> {
        debug!("[Account Manager] Starting set_active_account operation");
        info!("[Account Manager] Setting account {} as active", account_id);

        {
            debug!("[Account Manager] Acquiring write lock");
            let mut accounts = self.accounts.write().await;
            debug!("[Account Manager] Successfully acquired write lock");

            // Set all accounts to inactive first
            debug!("[Account Manager] Deactivating all accounts");
            for account in accounts.iter_mut() {
                account.active = false;
            }

            // Find and set the specified account as active
            if let Some(account) = accounts.iter_mut().find(|acc| acc.id == account_id) {
                debug!("[Account Manager] Found account, setting as active");
                account.active = true;
            } else {
                info!("[Account Manager] Warning: Account not found");
                return Err(AppError::AccountError(format!(
                    "Account with ID {} not found",
                    account_id
                )));
            }

            debug!("[Account Manager] Releasing write lock");
        } // Write-Lock wird hier freigegeben

        debug!("[Account Manager] Saving changes");
        self.save().await?;
        debug!("[Account Manager] Successfully saved changes");

        Ok(())
    }
}

const MICROSOFT_CLIENT_ID: &str = "00000000402b5328";
const AUTH_REPLY_URL: &str = "https://login.live.com/oauth20_desktop.srf";
const LIVE_AUTHORIZE_URL: &str = "https://login.live.com/oauth20_authorize.srf";
const REQUESTED_SCOPE: &str = "service::user.auth.xboxlive.com::MBI_SSL";

// Alternative Client-ID for direct OAuth2 flow (supports localhost redirect)
const DIRECT_OAUTH_CLIENT_ID: &str = "e16699bb-2aa8-46da-b5e3-45cbcce29091";
const DIRECT_OAUTH_AUTHORIZE_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize";
const DIRECT_OAUTH_TOKEN_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/token";

const AUTH_REQUEST_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(20);

pub struct RequestWithDate<T> {
    pub date: DateTime<Utc>,
    pub value: T,
}

// flow steps
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "PascalCase")]
pub struct DeviceToken {
    pub issue_instant: DateTime<Utc>,
    pub not_after: DateTime<Utc>,
    pub token: String,
    pub display_claims: HashMap<String, serde_json::Value>,
}

pub async fn device_token(
    key: &DeviceTokenKey,
    current_date: DateTime<Utc>,
) -> Result<RequestWithDate<DeviceToken>> {
    let res = send_signed_request(
        None,
        "https://device.auth.xboxlive.com/device/authenticate",
        "/device/authenticate",
        json!({
            "Properties": {
                "AuthMethod": "ProofOfPossession",
                "Id": format!("{{{}}}", key.id.to_uppercase()),
                "DeviceType": "Win32",
                "Version": "10.16.0",
                "ProofKey": {
                    "kty": "EC",
                    "x": key.x,
                    "y": key.y,
                    "crv": "P-256",
                    "alg": "ES256",
                    "use": "sig"
                }
            },
            "RelyingParty": "http://auth.xboxlive.com",
            "TokenType": "JWT"

        }),
        key,
        MinecraftAuthStep::GetDeviceToken,
        current_date,
    )
    .await?;

    Ok(RequestWithDate {
        date: res.current_date,
        value: res.body,
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct RedirectUri {
    pub msa_oauth_redirect: String,
}

async fn sisu_authenticate(
    token: &str,
    challenge: &str,
    key: &DeviceTokenKey,
    current_date: DateTime<Utc>,
    redirect_uri: Option<&str>,
) -> Result<(String, RequestWithDate<RedirectUri>)> {
    let redirect_uri_value = redirect_uri.unwrap_or(AUTH_REPLY_URL);
    let res = send_signed_request::<RedirectUri>(
        None,
        "https://sisu.xboxlive.com/authenticate",
        "/authenticate",
        json!({
          "AppId": MICROSOFT_CLIENT_ID,
          "DeviceToken": token,
          "Offers": [
            REQUESTED_SCOPE
          ],
          "Query": {
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "state": generate_oauth_challenge(),
            "prompt": "select_account"
          },
          "RedirectUri": redirect_uri_value,
          "Sandbox": "RETAIL",
          "TokenType": "code",
          "TitleId": "1794566092",
        }),
        key,
        MinecraftAuthStep::SisuAuthenticate,
        current_date,
    )
    .await?;

    let session_id = res
        .headers
        .get("X-SessionId")
        .and_then(|x| x.to_str().ok())
        .ok_or_else(|| MinecraftAuthenticationError::NoSessionId)?
        .to_string();

    Ok((
        session_id,
        RequestWithDate {
            date: res.current_date,
            value: res.body,
        },
    ))
}

#[derive(Deserialize)]
struct OAuthToken {
    // pub token_type: String,
    pub expires_in: u64,
    // pub scope: String,
    pub access_token: String,
    pub refresh_token: String,
    // pub user_id: String,
    // pub foci: String,
}

async fn oauth_token(code: &str, verifier: &str) -> Result<RequestWithDate<OAuthToken>> {
    let mut query = HashMap::new();
    query.insert("client_id", "00000000402b5328");
    query.insert("code", code);
    query.insert("code_verifier", verifier);
    query.insert("grant_type", "authorization_code");
    query.insert("redirect_uri", AUTH_REPLY_URL);
    query.insert("scope", REQUESTED_SCOPE);

    let res = auth_retry(|| {
        HTTP_CLIENT
            .post("https://login.live.com/oauth20_token.srf")
            .header("Accept", "application/json")
            .timeout(AUTH_REQUEST_TIMEOUT)
            .form(&query)
            .send()
    })
    .await
    .map_err(|source| MinecraftAuthenticationError::Request {
        source,
        step: MinecraftAuthStep::GetOAuthToken,
    })?;

    let status = res.status();
    let current_date = get_date_header(res.headers());
    let text = res
        .text()
        .await
        .map_err(|source| MinecraftAuthenticationError::Request {
            source,
            step: MinecraftAuthStep::GetOAuthToken,
        })?;

    let body = serde_json::from_str(&text).map_err(|source| {
        MinecraftAuthenticationError::DeserializeResponse {
            source,
            raw: text,
            step: MinecraftAuthStep::GetOAuthToken,
            status_code: status,
        }
    })?;

    Ok(RequestWithDate {
        date: current_date,
        value: body,
    })
}

/// Direct OAuth2 token exchange (for localhost redirect)
async fn direct_oauth_token(
    code: &str,
    verifier: &str,
    redirect_uri: &str,
) -> Result<RequestWithDate<OAuthToken>> {
    let mut query = HashMap::new();
    query.insert("client_id", DIRECT_OAUTH_CLIENT_ID);
    query.insert("code", code);
    query.insert("code_verifier", verifier);
    query.insert("grant_type", "authorization_code");
    query.insert("redirect_uri", redirect_uri);

    let res = auth_retry(|| {
        HTTP_CLIENT
            .post(DIRECT_OAUTH_TOKEN_URL)
            .header("Accept", "application/json")
            .timeout(AUTH_REQUEST_TIMEOUT)
            .form(&query)
            .send()
    })
    .await
    .map_err(|source| MinecraftAuthenticationError::Request {
        source,
        step: MinecraftAuthStep::GetOAuthToken,
    })?;

    let status = res.status();
    let current_date = get_date_header(res.headers());
    let text = res
        .text()
        .await
        .map_err(|source| MinecraftAuthenticationError::Request {
            source,
            step: MinecraftAuthStep::GetOAuthToken,
        })?;

    let body = serde_json::from_str(&text).map_err(|source| {
        MinecraftAuthenticationError::DeserializeResponse {
            source,
            raw: text,
            step: MinecraftAuthStep::GetOAuthToken,
            status_code: status,
        }
    })?;

    Ok(RequestWithDate {
        date: current_date,
        value: body,
    })
}

/// Xbox authentication using RPS method (direct, no SISU). `rps_ticket` is the Microsoft access
/// token with its prefix: "d=" for the Azure app of the browser login, "t=" for login.live.com.
async fn xbox_user_token(rps_ticket: &str) -> Result<String> {
    let res = auth_retry(|| {
        HTTP_CLIENT
            .post("https://user.auth.xboxlive.com/user/authenticate")
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
            .timeout(AUTH_REQUEST_TIMEOUT)
            .json(&json!({
                "Properties": {
                    "AuthMethod": "RPS",
                    "SiteName": "user.auth.xboxlive.com",
                    "RpsTicket": rps_ticket
                },
                "RelyingParty": "http://auth.xboxlive.com",
                "TokenType": "JWT"
            }))
            .send()
    })
    .await
    .map_err(|source| MinecraftAuthenticationError::Request {
        source,
        step: MinecraftAuthStep::XboxUserToken,
    })?;

    let status = res.status();
    let text = res
        .text()
        .await
        .map_err(|source| MinecraftAuthenticationError::Request {
            source,
            step: MinecraftAuthStep::XboxUserToken,
        })?;

    let json: serde_json::Value = serde_json::from_str(&text).map_err(|source| {
        MinecraftAuthenticationError::DeserializeResponse {
            source,
            raw: text.clone(),
            step: MinecraftAuthStep::XboxUserToken,
            status_code: status,
        }
    })?;

    json.get("Token")
        .and_then(|t| t.as_str())
        .map(|s| s.to_string())
        .ok_or_else(|| {
            AppError::MinecraftAuthenticationError(
                MinecraftAuthenticationError::DeserializeResponse {
                    source: serde_json::Error::io(std::io::Error::new(
                        std::io::ErrorKind::InvalidData,
                        "Missing Token field in Xbox authentication response",
                    )),
                    raw: text,
                    step: MinecraftAuthStep::XboxUserToken,
                    status_code: status,
                }
            )
        })
}

/// XSTS authorization (direct, no device token)
/// Xbox error response structure for XSTS authorization failures
#[derive(Deserialize, Debug)]
#[allow(non_snake_case)]
struct XboxErrorResponse {
    XErr: Option<u64>,
    Message: Option<String>,
    Redirect: Option<String>,
}

/// Converts Xbox error codes to user-friendly messages
fn xbox_error_to_message(xerr: u64, redirect: Option<&str>) -> String {
    match xerr {
        2148916233 => "This Microsoft account doesn't have an Xbox account. Please create one at xbox.com or sign in to the Xbox app first.".to_string(),
        2148916235 => "This is a child account that needs parental approval. Please have a parent approve Xbox Live access.".to_string(),
        2148916236 | 2148916237 => "Xbox Live is not available in your country/region or adult verification is required.".to_string(),
        2148916238 => "This is a child account. Child accounts cannot access Minecraft without parental setup.".to_string(),
        _ => format!(
            "Xbox authentication failed (Error code: {}). {}",
            xerr,
            redirect.map(|r| format!("Please visit: {}", r)).unwrap_or_default()
        ),
    }
}

async fn xsts_authorize_direct(xbox_token: String) -> Result<DeviceToken> {
    let res = auth_retry(|| {
        HTTP_CLIENT
            .post("https://xsts.auth.xboxlive.com/xsts/authorize")
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
            .timeout(AUTH_REQUEST_TIMEOUT)
            .json(&json!({
                "Properties": {
                    "SandboxId": "RETAIL",
                    "UserTokens": [xbox_token]
                },
                "RelyingParty": "rp://api.minecraftservices.com/",
                "TokenType": "JWT"
            }))
            .send()
    })
    .await
    .map_err(|source| MinecraftAuthenticationError::Request {
        source,
        step: MinecraftAuthStep::XstsAuthorize,
    })?;

    let status = res.status();
    let _current_date = get_date_header(res.headers());
    let text = res
        .text()
        .await
        .map_err(|source| MinecraftAuthenticationError::Request {
            source,
            step: MinecraftAuthStep::XstsAuthorize,
        })?;

    // Check for Xbox error response (401 Unauthorized with XErr code)
    if status == reqwest::StatusCode::UNAUTHORIZED {
        if let Ok(xbox_error) = serde_json::from_str::<XboxErrorResponse>(&text) {
            if let Some(xerr) = xbox_error.XErr {
                let message = xbox_error_to_message(xerr, xbox_error.Redirect.as_deref());
                info!("Xbox authentication error: XErr={}, Message={:?}", xerr, xbox_error.Message);
                return Err(MinecraftAuthenticationError::XboxError(message).into());
            }
        }
    }

    let body: DeviceToken = serde_json::from_str(&text).map_err(|source| {
        MinecraftAuthenticationError::DeserializeResponse {
            source,
            raw: text,
            step: MinecraftAuthStep::XstsAuthorize,
            status_code: status,
        }
    })?;

    Ok(body)
}

async fn oauth_refresh(refresh_token: &str) -> Result<RequestWithDate<OAuthToken>> {
    let mut query = HashMap::new();
    query.insert("client_id", "00000000402b5328");
    query.insert("refresh_token", refresh_token);
    query.insert("grant_type", "refresh_token");
    query.insert("redirect_uri", AUTH_REPLY_URL);
    query.insert("scope", REQUESTED_SCOPE);

    let res = auth_retry(|| {
        HTTP_CLIENT
            .post("https://login.live.com/oauth20_token.srf")
            .header("Accept", "application/json")
            .timeout(AUTH_REQUEST_TIMEOUT)
            .form(&query)
            .send()
    })
    .await
    .map_err(|source| MinecraftAuthenticationError::Request {
        source,
        step: MinecraftAuthStep::RefreshOAuthToken,
    })?;

    let status = res.status();
    let current_date = get_date_header(res.headers());
    let text = res
        .text()
        .await
        .map_err(|source| MinecraftAuthenticationError::Request {
            source,
            step: MinecraftAuthStep::RefreshOAuthToken,
        })?;

    let body = serde_json::from_str(&text).map_err(|source| {
        MinecraftAuthenticationError::DeserializeResponse {
            source,
            raw: text,
            step: MinecraftAuthStep::RefreshOAuthToken,
            status_code: status,
        }
    })?;

    Ok(RequestWithDate {
        date: current_date,
        value: body,
    })
}

/// Refresh OAuth token for accounts created with browser-based login (Direct OAuth flow)
/// Uses the same client_id and token URL as the browser login
async fn oauth_refresh_direct(refresh_token: &str) -> Result<RequestWithDate<OAuthToken>> {
    let mut query = HashMap::new();
    query.insert("client_id", DIRECT_OAUTH_CLIENT_ID);
    query.insert("refresh_token", refresh_token);
    query.insert("grant_type", "refresh_token");
    query.insert("scope", "XboxLive.signin offline_access");

    let res = auth_retry(|| {
        HTTP_CLIENT
            .post(DIRECT_OAUTH_TOKEN_URL)
            .header("Accept", "application/json")
            .timeout(AUTH_REQUEST_TIMEOUT)
            .form(&query)
            .send()
    })
    .await
    .map_err(|source| MinecraftAuthenticationError::Request {
        source,
        step: MinecraftAuthStep::RefreshOAuthToken,
    })?;

    let status = res.status();
    let current_date = get_date_header(res.headers());
    let text = res
        .text()
        .await
        .map_err(|source| MinecraftAuthenticationError::Request {
            source,
            step: MinecraftAuthStep::RefreshOAuthToken,
        })?;

    let body = serde_json::from_str(&text).map_err(|source| {
        MinecraftAuthenticationError::DeserializeResponse {
            source,
            raw: text,
            step: MinecraftAuthStep::RefreshOAuthToken,
            status_code: status,
        }
    })?;

    Ok(RequestWithDate {
        date: current_date,
        value: body,
    })
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "PascalCase")]
struct SisuAuthorize {
    // pub authorization_token: DeviceToken,
    // pub device_token: String,
    // pub sandbox: String,
    pub title_token: DeviceToken,
    pub user_token: DeviceToken,
    // pub web_page: String,
}

async fn sisu_authorize(
    session_id: Option<&str>,
    access_token: &str,
    device_token: &str,
    key: &DeviceTokenKey,
    current_date: DateTime<Utc>,
) -> Result<RequestWithDate<SisuAuthorize>> {
    let res = send_signed_request(
        None,
        "https://sisu.xboxlive.com/authorize",
        "/authorize",
        json!({
            "AccessToken": format!("t={access_token}"),
            "AppId": "00000000402b5328",
            "DeviceToken": device_token,
            "ProofKey": {
                "kty": "EC",
                "x": key.x,
                "y": key.y,
                "crv": "P-256",
                "alg": "ES256",
                "use": "sig"
            },
            "Sandbox": "RETAIL",
            "SessionId": session_id,
            "SiteName": "user.auth.xboxlive.com",
            "RelyingParty": "http://xboxlive.com",
            "UseModernGamertag": true
        }),
        key,
        MinecraftAuthStep::SisuAuthorize,
        current_date,
    )
    .await?;

    Ok(RequestWithDate {
        date: res.current_date,
        value: res.body,
    })
}

async fn xsts_authorize(
    authorize: SisuAuthorize,
    device_token: &str,
    key: &DeviceTokenKey,
    current_date: DateTime<Utc>,
) -> Result<RequestWithDate<DeviceToken>> {
    let res = send_signed_request(
        None,
        "https://xsts.auth.xboxlive.com/xsts/authorize",
        "/xsts/authorize",
        json!({
            "RelyingParty": "rp://api.minecraftservices.com/",
            "TokenType": "JWT",
            "Properties": {
                "SandboxId": "RETAIL",
                "UserTokens": [authorize.user_token.token],
                "DeviceToken": device_token,
                "TitleToken": authorize.title_token.token,
            },
        }),
        key,
        MinecraftAuthStep::XstsAuthorize,
        current_date,
    )
    .await?;

    Ok(RequestWithDate {
        date: res.current_date,
        value: res.body,
    })
}

#[derive(Deserialize)]
struct MinecraftToken {
    // pub username: String,
    pub access_token: String,
    // pub token_type: String,
    /// Lifetime of the Minecraft access token in seconds (~86400). Tracked so the refresh
    /// guard keys on the *Minecraft* token rather than the Microsoft OAuth token.
    #[serde(default)]
    pub expires_in: u64,
}

/// Absolute expiry for a freshly minted Minecraft access token. Mirrors Prism's
/// `currentTime + expires_in`, with a defensive 24h fallback when the field is absent (0).
pub(crate) fn mc_token_expiry(expires_in: u64) -> DateTime<Utc> {
    let secs = if expires_in == 0 { 24 * 3600 } else { expires_in as i64 };
    Utc::now() + Duration::seconds(secs)
}

async fn minecraft_token(
    token: DeviceToken,
) -> std::result::Result<MinecraftToken, MinecraftAuthenticationError> {
    let uhs = token
        .display_claims
        .get("xui")
        .and_then(|x| x.get(0))
        .and_then(|x| x.get("uhs"))
        .and_then(|x| x.as_str().map(String::from))
        .ok_or_else(|| MinecraftAuthenticationError::NoUserHash)?;

    let token = token.token;

    let res = auth_retry(|| {
        HTTP_CLIENT
            .post("https://api.minecraftservices.com/launcher/login")
            .header("Accept", "application/json")
            .timeout(AUTH_REQUEST_TIMEOUT)
            .json(&json!({
                "platform": "PC_LAUNCHER",
                "xtoken": format!("XBL3.0 x={uhs};{token}"),
            }))
            .send()
    })
    .await
    .map_err(|source| MinecraftAuthenticationError::Request {
        source,
        step: MinecraftAuthStep::MinecraftToken,
    })?;

    let status = res.status();
    let text = res
        .text()
        .await
        .map_err(|source| MinecraftAuthenticationError::Request {
            source,
            step: MinecraftAuthStep::MinecraftToken,
        })?;

    serde_json::from_str(&text).map_err(|source| {
        MinecraftAuthenticationError::DeserializeResponse {
            source,
            raw: text,
            step: MinecraftAuthStep::MinecraftToken,
            status_code: status,
        }
    })
}

#[derive(Deserialize, Debug)]
struct MinecraftProfile {
    pub id: Option<Uuid>,
    pub name: String,
}

async fn minecraft_profile(
    token: &str,
) -> std::result::Result<MinecraftProfile, MinecraftAuthenticationError> {
    let res = auth_retry(|| {
        HTTP_CLIENT
            .get("https://api.minecraftservices.com/minecraft/profile")
            .header("Accept", "application/json")
            .timeout(AUTH_REQUEST_TIMEOUT)
            .bearer_auth(token)
            .send()
    })
    .await
    .map_err(|source| MinecraftAuthenticationError::Request {
        source,
        step: MinecraftAuthStep::MinecraftProfile,
    })?;

    let status = res.status();
    let text = res
        .text()
        .await
        .map_err(|source| MinecraftAuthenticationError::Request {
            source,
            step: MinecraftAuthStep::MinecraftProfile,
        })?;

    serde_json::from_str(&text).map_err(|source| {
        MinecraftAuthenticationError::DeserializeResponse {
            source,
            raw: text,
            step: MinecraftAuthStep::MinecraftProfile,
            status_code: status,
        }
    })
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct MinecraftEntitlements {
    #[serde(default)]
    items: Vec<EntitlementItem>,
}

#[derive(Deserialize, Debug)]
struct EntitlementItem {
    name: String,
}

async fn minecraft_entitlements(
    token: &str,
) -> std::result::Result<MinecraftEntitlements, MinecraftAuthenticationError> {
    let res = auth_retry(|| {
        HTTP_CLIENT
            .get(format!(
                "https://api.minecraftservices.com/entitlements/license?requestId={}",
                Uuid::new_v4()
            ))
            .header("Accept", "application/json")
            .timeout(AUTH_REQUEST_TIMEOUT)
            .bearer_auth(token)
            .send()
    })
    .await
    .map_err(|source| MinecraftAuthenticationError::Request {
        source,
        step: MinecraftAuthStep::MinecraftEntitlements,
    })?;

    let status = res.status();
    let text = res
        .text()
        .await
        .map_err(|source| MinecraftAuthenticationError::Request {
            source,
            step: MinecraftAuthStep::MinecraftEntitlements,
        })?;

    let entitlements: MinecraftEntitlements = serde_json::from_str(&text).map_err(|source| {
        MinecraftAuthenticationError::DeserializeResponse {
            source,
            raw: text,
            step: MinecraftAuthStep::MinecraftEntitlements,
            status_code: status,
        }
    })?;

    // Check if the account has a Minecraft Java Edition license
    // Valid license items are "product_minecraft" or "game_minecraft"
    let has_java_license = entitlements.items.iter().any(|item| {
        item.name == "product_minecraft" || item.name == "game_minecraft"
    });

    if !has_java_license {
        info!("No Minecraft Java license found. Entitlements: {:?}", entitlements.items);
        return Err(MinecraftAuthenticationError::NoMinecraftLicense);
    }

    Ok(entitlements)
}

pub fn keep_cached_credentials_reason(err: &AppError) -> Option<&'static str> {
    match err {
        AppError::MinecraftAuthenticationError(MinecraftAuthenticationError::Request {
            source,
            ..
        }) => {
            if source.is_connect() {
                Some("Connection error")
            } else if source.is_timeout() {
                Some("Timeout")
            } else {
                None
            }
        }
        AppError::MinecraftAuthenticationError(
            MinecraftAuthenticationError::DeserializeResponse { status_code, .. },
        ) => {
            if status_code.as_u16() == 429 || status_code.is_server_error() {
                Some("Transient outage")
            } else if status_code.is_success() {
                Some("Unparseable response on a success status")
            } else {
                None
            }
        }
        _ => None,
    }
}

pub fn is_offline_error(err: &AppError) -> bool {
    matches!(
        err,
        AppError::MinecraftAuthenticationError(MinecraftAuthenticationError::Request {
            source,
            ..
        }) if source.is_connect() || source.is_timeout()
    )
}

async fn emit_offline_mode(username: &str) {
    let Ok(state) = State::get().await else {
        return;
    };
    let payload = EventPayload {
        event_id: uuid::Uuid::new_v4(),
        event_type: EventType::OfflineMode,
        target_id: None,
        message: String::from(username),
        progress: None,
        error: None,
    };
    if let Err(e) = state.emit_event(payload).await {
        error!("[Token Check] Failed to emit offline-mode event: {}", e);
    }
}

// auth utils
async fn auth_retry<F>(
    reqwest_request: impl Fn() -> F,
) -> std::result::Result<reqwest::Response, reqwest::Error>
where
    F: Future<Output = std::result::Result<Response, reqwest::Error>>,
{
    const RETRY_COUNT: usize = 5; // Does command 9 times
    const RETRY_WAIT: std::time::Duration = std::time::Duration::from_millis(250);
    const RETRY_BUDGET: std::time::Duration = std::time::Duration::from_secs(15);

    let start = std::time::Instant::now();
    let mut resp = reqwest_request().await;
    for i in 0..RETRY_COUNT {
        match &resp {
            Ok(_) => {
                break;
            }
            Err(err) => {
                if !(err.is_connect() || err.is_timeout()) {
                    break;
                }
                if i >= RETRY_COUNT - 1 {
                    break;
                }
                if start.elapsed() >= RETRY_BUDGET {
                    info!(
                        "Request still failing after {:?} of retries; treating as unreachable.",
                        start.elapsed()
                    );
                    break;
                }
                info!("Request failed with connect error, retrying...",);
                tokio::time::sleep(RETRY_WAIT).await;
                resp = reqwest_request().await;
            }
        }
    }

    resp
}

pub struct DeviceTokenKey {
    pub id: String,
    pub key: SigningKey,
    pub x: String,
    pub y: String,
}

fn generate_key() -> Result<DeviceTokenKey> {
    let id = Uuid::new_v4().to_string().to_uppercase();

    let signing_key = SigningKey::random(&mut OsRng);
    let public_key = VerifyingKey::from(&signing_key);

    let encoded_point = public_key.to_encoded_point(false);

    Ok(DeviceTokenKey {
        id,
        key: signing_key,
        x: BASE64_URL_SAFE_NO_PAD.encode(
            encoded_point
                .x()
                .ok_or_else(|| MinecraftAuthenticationError::ReadingPublicKey)?,
        ),
        y: BASE64_URL_SAFE_NO_PAD.encode(
            encoded_point
                .y()
                .ok_or_else(|| MinecraftAuthenticationError::ReadingPublicKey)?,
        ),
    })
}

struct SignedRequestResponse<T> {
    pub headers: HeaderMap,
    pub current_date: DateTime<Utc>,
    pub body: T,
}

async fn send_signed_request<T: DeserializeOwned>(
    authorization: Option<&str>,
    url: &str,
    url_path: &str,
    raw_body: serde_json::Value,
    key: &DeviceTokenKey,
    step: MinecraftAuthStep,
    current_date: DateTime<Utc>,
) -> Result<SignedRequestResponse<T>> {
    let auth = authorization.map_or(Vec::new(), |v| v.as_bytes().to_vec());

    let body = serde_json::to_vec(&raw_body)
        .map_err(|source| MinecraftAuthenticationError::SerializeBody { source, step })?;
    let time: u128 = { ((current_date.timestamp() as u128) + 11644473600) * 10000000 };

    let mut buffer = Vec::new();
    buffer.extend_from_slice(&1_u32.to_be_bytes()[..]);
    buffer.push(0_u8);
    buffer.extend_from_slice(&(time as u64).to_be_bytes()[..]);
    buffer.push(0_u8);
    buffer.extend_from_slice("POST".as_bytes());
    buffer.push(0_u8);
    buffer.extend_from_slice(url_path.as_bytes());
    buffer.push(0_u8);
    buffer.extend_from_slice(&auth);
    buffer.push(0_u8);
    buffer.extend_from_slice(&body);
    buffer.push(0_u8);

    let ecdsa_sig: Signature = key.key.sign(&buffer);

    let mut sig_buffer = Vec::new();
    sig_buffer.extend_from_slice(&1_i32.to_be_bytes()[..]);
    sig_buffer.extend_from_slice(&(time as u64).to_be_bytes()[..]);
    sig_buffer.extend_from_slice(&ecdsa_sig.r().to_bytes());
    sig_buffer.extend_from_slice(&ecdsa_sig.s().to_bytes());

    let signature = BASE64_STANDARD.encode(&sig_buffer);

    let res = auth_retry(|| {
        let mut request = HTTP_CLIENT
            .post(url)
            .header("Content-Type", "application/json; charset=utf-8")
            .header("Accept", "application/json")
            .header("Signature", &signature)
            .timeout(AUTH_REQUEST_TIMEOUT);

        if url != "https://sisu.xboxlive.com/authorize" {
            request = request.header("x-xbl-contract-version", "1");
        }

        if let Some(auth) = authorization {
            request = request.header("Authorization", auth);
        }

        request.body(body.clone()).send()
    })
    .await
    .map_err(|source| MinecraftAuthenticationError::Request { source, step })?;

    let status = res.status();
    let headers = res.headers().clone();

    let current_date = get_date_header(&headers);

    let text = res
        .text()
        .await
        .map_err(|source| MinecraftAuthenticationError::Request { source, step })?;

    // Handle empty response body from Microsoft (status 400 with empty body)
    if text.trim().is_empty() {
        return Err(AppError::MinecraftAuthenticationError(MinecraftAuthenticationError::DeserializeResponse {
            source: serde_json::Error::io(std::io::Error::new(std::io::ErrorKind::UnexpectedEof, "Empty response body")),
            raw: text,
            step,
            status_code: status,
        }));
    }

    // Check for Xbox error response (401 Unauthorized with XErr code)
    if status == reqwest::StatusCode::UNAUTHORIZED {
        if let Ok(xbox_error) = serde_json::from_str::<XboxErrorResponse>(&text) {
            if let Some(xerr) = xbox_error.XErr {
                let message = xbox_error_to_message(xerr, xbox_error.Redirect.as_deref());
                info!("Xbox authentication error in signed request: XErr={}, Message={:?}", xerr, xbox_error.Message);
                return Err(AppError::MinecraftAuthenticationError(MinecraftAuthenticationError::XboxError(message)));
            }
        }
    }

    let body = serde_json::from_str(&text).map_err(|source| {
        MinecraftAuthenticationError::DeserializeResponse {
            source,
            raw: text,
            step,
            status_code: status,
        }
    })?;
    Ok(SignedRequestResponse {
        headers,
        current_date,
        body,
    })
}

fn get_date_header(headers: &HeaderMap) -> DateTime<Utc> {
    headers
        .get(reqwest::header::DATE)
        .and_then(|x| x.to_str().ok())
        .and_then(|x| DateTime::parse_from_rfc2822(x).ok())
        .map_or(Utc::now(), |x| x.with_timezone(&Utc))
}

fn generate_oauth_challenge() -> String {
    let mut rng = rand::thread_rng();

    let bytes: Vec<u8> = (0..64).map(|_| rng.gen::<u8>()).collect();
    bytes.iter().map(|byte| format!("{:02x}", byte)).collect()
}

/// Salami: Belegt den Login-Port sofort auf 127.0.0.1 und (falls IPv6 da ist) auf [::1] und hält
/// ihn, bis der Login fertig ist. Ist der Port auf [::1] schon von einem anderen Programm belegt,
/// wird ein anderer Port genommen – sonst könnte dieses Programm die Antwort für „localhost“
/// abfangen.
pub async fn bind_oauth_listeners(start_port: u16) -> Result<(u16, Vec<TcpListener>)> {
    for port in start_port..=start_port.saturating_add(100) {
        let Ok(v4) = TcpListener::bind(("127.0.0.1", port)).await else {
            continue;
        };
        match TcpListener::bind(("::1", port)).await {
            Ok(v6) => return Ok((port, vec![v4, v6])),
            Err(e) if e.kind() == std::io::ErrorKind::AddrInUse => continue,
            Err(_) => return Ok((port, vec![v4])),
        }
    }
    Err(AppError::Other(
        "No free local port for the browser login".to_string(),
    ))
}

/// Starts a local HTTP server to listen for OAuth callback.
/// Returns a oneshot receiver that will receive the authorization code when the callback is received.
/// Only callbacks carrying `expected_state` are accepted; anything else is answered with the error
/// page and ignored, so a foreign request can neither inject a code nor abort the login.
pub async fn start_oauth_callback_server(
    listeners: Vec<TcpListener>,
    expected_state: String,
    success_html: String,
    error_html: String,
) -> Result<(tokio::task::JoinHandle<Result<()>>, oneshot::Receiver<Result<String>>)> {
    info!("[OAuth Server] Starting callback server on {} listener(s)", listeners.len());

    let (tx, rx) = oneshot::channel();
    let tx_shared = Arc::new(tokio::sync::Mutex::new(Some(tx)));
    let success_html_shared = Arc::new(success_html);
    let error_html_shared = Arc::new(error_html);
    let expected_state = Arc::new(expected_state);

    let app = Router::new().route(
        "/callback",
        get({
            let tx_shared = tx_shared.clone();
            let success_html_shared = success_html_shared.clone();
            let error_html_shared = error_html_shared.clone();
            let expected_state = expected_state.clone();
            move |Query(params): Query<HashMap<String, String>>| {
                let tx_shared = tx_shared.clone();
                let success_html_shared = success_html_shared.clone();
                let error_html_shared = error_html_shared.clone();
                let expected_state = expected_state.clone();
                async move {
                    let state_ok = params
                        .get("state")
                        .map_or(false, |s| constant_time_eq(s.as_bytes(), expected_state.as_bytes()));
                    if !state_ok {
                        log::warn!("[OAuth Server] Ignoring callback with missing or wrong state");
                        return Html(error_html_shared.as_str().to_string());
                    }
                    if let Some(code) = params.get("code") {
                        info!("[OAuth Server] Received authorization code");
                        if let Some(tx) = tx_shared.lock().await.take() {
                            let _ = tx.send(Ok(code.clone()));
                        }
                        Html(success_html_shared.as_str().to_string())
                    } else if let Some(error) = params.get("error") {
                        let error_description = params
                            .get("error_description")
                            .map(|s| s.as_str())
                            .unwrap_or("Unknown error");
                        error!(
                            "[OAuth Server] Received error: {} - {}",
                            error, error_description
                        );
                        if let Some(tx) = tx_shared.lock().await.take() {
                            let _ = tx.send(Err(AppError::AccountError(format!(
                                "OAuth error: {} - {}",
                                error, error_description
                            ))));
                        }
                        Html(error_html_shared.as_str().to_string())
                    } else {
                        error!("[OAuth Server] Received callback without code or error");
                        if let Some(tx) = tx_shared.lock().await.take() {
                            let _ = tx.send(Err(AppError::AccountError(
                                "No authorization code received".to_string(),
                            )));
                        }
                        Html(error_html_shared.as_str().to_string())
                    }
                }
            }
        }),
    );

    for listener in &listeners {
        if let Ok(addr) = listener.local_addr() {
            info!("[OAuth Server] Listening on http://{}", addr);
        }
    }

    // Aborting this handle drops the JoinSet, which stops every listener task.
    let handle = tokio::spawn(async move {
        let mut servers = tokio::task::JoinSet::new();
        for listener in listeners {
            let app = app.clone();
            servers.spawn(async move { axum::serve(listener, app).await });
        }
        while let Some(result) = servers.join_next().await {
            if let Ok(Err(e)) = result {
                return Err(AppError::Other(format!("Server error: {}", e)));
            }
        }
        Ok(())
    });

    Ok((handle, rx))
}

/// Vergleich ohne frühen Abbruch (State-Wert soll nicht per Zeitmessung erratbar sein).
fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

#[cfg(test)]
mod oauth_server_tests {
    use super::*;

    #[tokio::test]
    async fn callback_needs_the_flow_state() {
        let (port, listeners) = bind_oauth_listeners(41785).await.unwrap();
        let (handle, mut rx) = start_oauth_callback_server(
            listeners,
            "expected-state".to_string(),
            "ok".to_string(),
            "error".to_string(),
        )
        .await
        .unwrap();
        let client = reqwest::Client::new();
        let base = format!("http://127.0.0.1:{port}/callback");

        // Fremde Anfragen: weder Code noch Abbruch werden angenommen
        let _ = client.get(format!("{base}?code=evil&state=wrong")).send().await.unwrap();
        let _ = client.get(format!("{base}?error=access_denied")).send().await.unwrap();
        assert!(rx.try_recv().is_err(), "foreign callback was accepted");

        let body = client
            .get(format!("{base}?code=good&state=expected-state"))
            .send()
            .await
            .unwrap()
            .text()
            .await
            .unwrap();
        assert_eq!(body, "ok");
        assert_eq!(rx.await.unwrap().unwrap(), "good");
        handle.abort();
    }
}

#[cfg(test)]
mod device_route_tests {
    use super::*;

    async fn refused(step: MinecraftAuthStep) -> AppError {
        let port = {
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            listener.local_addr().unwrap().port()
        };
        let source = reqwest::Client::new()
            .get(format!("http://127.0.0.1:{port}/"))
            .send()
            .await
            .unwrap_err();
        MinecraftAuthenticationError::Request { step, source }.into()
    }

    #[tokio::test]
    async fn only_device_steps_switch_the_route() {
        for step in [
            MinecraftAuthStep::GetDeviceToken,
            MinecraftAuthStep::SisuAuthenticate,
            MinecraftAuthStep::SisuAuthorize,
        ] {
            assert!(device_route_failed(&refused(step).await), "{step:?}");
        }
        for step in [
            MinecraftAuthStep::GetOAuthToken,
            MinecraftAuthStep::RefreshOAuthToken,
            MinecraftAuthStep::XboxUserToken,
            MinecraftAuthStep::XstsAuthorize,
            MinecraftAuthStep::MinecraftToken,
        ] {
            assert!(!device_route_failed(&refused(step).await), "{step:?}");
        }
        assert!(device_route_failed(&MinecraftAuthenticationError::NoSessionId.into()));
        assert!(!device_route_failed(&MinecraftAuthenticationError::NoMinecraftLicense.into()));
        assert!(!device_route_failed(&MinecraftAuthenticationError::XboxError("x".into()).into()));
        assert!(!device_route_failed(&AppError::Other("x".into())));
    }

    #[test]
    fn login_url_without_device_keeps_client_and_redirect() {
        let url = url::Url::parse(&login_url_without_device("chal", "st").unwrap()).unwrap();
        assert_eq!(url.host_str(), Some("login.live.com"));
        let query: HashMap<_, _> = url.query_pairs().into_owned().collect();
        assert_eq!(query["client_id"], MICROSOFT_CLIENT_ID);
        assert_eq!(query["scope"], REQUESTED_SCOPE);
        assert_eq!(query["redirect_uri"], AUTH_REPLY_URL);
        assert_eq!(query["response_type"], "code");
        assert_eq!(query["code_challenge"], "chal");
        assert_eq!(query["code_challenge_method"], "S256");
        assert_eq!(query["state"], "st");
    }

    /// Spielt einen Schulfilter nach, der die Xbox-Geräteanmeldung per DNS sperrt. Geht ins Netz
    /// (Microsoft und Xbox, ohne Kontodaten), deshalb nur auf Abruf:
    /// `cargo test device_route -- --ignored`
    fn block_hosts(extra: &str) {
        let mut hosts = String::from("device.auth.xboxlive.com,sisu.xboxlive.com");
        if !extra.is_empty() {
            hosts.push(',');
            hosts.push_str(extra);
        }
        std::env::set_var("SALAMI_TEST_BLOCKED_HOSTS", hosts);
    }

    /// Spielt Schulfilter nach, die die Xbox-Geräteanmeldung (und mehr) per DNS sperren. Geht ins
    /// Netz (Microsoft und Xbox, ohne Kontodaten), deshalb nur auf Abruf:
    /// `cargo test device_route -- --ignored`
    #[tokio::test]
    #[ignore]
    async fn blocked_device_login_falls_back() {
        let store = MinecraftAuthStore {
            accounts: Arc::new(RwLock::new(Vec::new())),
            store_path: std::env::temp_dir()
                .join(format!("salami-device-route-{}.json", Uuid::new_v4())),
            token: Arc::new(RwLock::new(None)),
            save_lock: Arc::new(Mutex::new(())),
            stick_key: Arc::new(RwLock::new(None)),
            stick_locked: Arc::new(RwLock::new(None)),
        };

        // Nur die Geräteanmeldung gesperrt: über login.microsoftonline.com wie der Browser-Login
        block_hosts("");
        let route = store.login_begin(None).await.unwrap();
        assert!(matches!(route, EmbeddedLogin::Direct), "{route:?}");
        assert!(device_route_blocked());
        assert!(!store.store_path.exists(), "nothing may be saved without a device token");

        // Die Anmeldeseite dafür lädt (im Login-Fenster, Rückleitung an den lokalen Server)
        let flow = store
            .login_begin_direct_oauth("http://localhost:25585/callback")
            .await
            .unwrap();
        let page = HTTP_CLIENT.get(&flow.authorize_url).send().await.unwrap();
        assert!(page.status().is_success(), "{}", page.status());

        // Wie im Netz, in dem 1.8.9 scheiterte: login.live.com antwortet dem Launcher nicht
        block_hosts("login.live.com");
        let route = store.login_begin(None).await.unwrap();
        assert!(matches!(route, EmbeddedLogin::Direct), "{route:?}");

        // Nur login.microsoftonline.com gesperrt: über login.live.com
        block_hosts("login.microsoftonline.com");
        let EmbeddedLogin::Live(flow) = store.login_begin(None).await.unwrap() else {
            panic!("expected the login.live.com route");
        };
        assert!(flow.session_id.is_none());
        assert!(flow.redirect_uri.starts_with(LIVE_AUTHORIZE_URL), "{}", flow.redirect_uri);
        let page = HTTP_CLIENT.get(&flow.redirect_uri).send().await.unwrap();
        assert!(page.status().is_success(), "{}", page.status());

        // Beide Anmeldeserver gesperrt: Die Meldung nennt den Server
        block_hosts("login.microsoftonline.com,login.live.com");
        let err = store.login_begin(None).await.unwrap_err();
        assert!(err.to_string().contains("login.microsoftonline.com"), "{err}");

        // Xbox gesperrt: Da hilft kein Weg
        block_hosts("user.auth.xboxlive.com");
        let err = store.login_begin(None).await.unwrap_err();
        assert!(err.to_string().contains("user.auth.xboxlive.com"), "{err}");

        // Und die Erneuerung bestehender Konten überspringt die Geräteanmeldung jetzt gleich
        block_hosts("");
        let err = live_token_to_xsts("not-a-token", None, None).await.unwrap_err();
        assert!(!device_route_failed(&err), "{err}");
        println!("without device, a bad token ends at: {err}");
    }
}

#[cfg(test)]
mod network_error_tests {
    use super::*;

    fn login_error(source: reqwest::Error) -> String {
        AppError::MinecraftAuthenticationError(MinecraftAuthenticationError::Request {
            step: MinecraftAuthStep::GetDeviceToken,
            source,
        })
        .to_string()
    }

    #[test]
    fn os_codes_from_windows() {
        assert_eq!(os_code_in_text("tcp connect error: forbidden. (os error 10013)"), Some(10013));
        assert_eq!(os_code_in_text("bad message (os error -2146893018)"), Some(-2146893018));
        assert_eq!(os_code_in_text("no code here"), None);
        assert_eq!(problem_from_os_code(10013), Some(NetworkProblem::Blocked));
        assert_eq!(problem_from_os_code(11001), Some(NetworkProblem::Dns));
        assert_eq!(problem_from_os_code(10060), Some(NetworkProblem::Timeout));
        assert_eq!(problem_from_os_code(10054), Some(NetworkProblem::Refused));
        // SEC_E_UNTRUSTED_ROOT, CRYPT_E_REVOCATION_OFFLINE, CERT_E_EXPIRED
        assert_eq!(problem_from_os_code(0x80090325u32 as i32), Some(NetworkProblem::Certificate));
        assert_eq!(problem_from_os_code(0x80092013u32 as i32), Some(NetworkProblem::Certificate));
        assert_eq!(problem_from_os_code(0x800B0101u32 as i32), Some(NetworkProblem::Certificate));
        assert_eq!(problem_from_os_code(0x80004005u32 as i32), None);
    }

    #[tokio::test]
    async fn refused_connection_names_its_cause() {
        let port = {
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            listener.local_addr().unwrap().port()
        };
        let err = HTTP_CLIENT
            .get(format!("https://127.0.0.1:{port}/device/authenticate"))
            .send()
            .await
            .unwrap_err();
        let (problem, host, cause) = request_error_summary(&err);
        assert_eq!(problem, NetworkProblem::Refused, "{cause}");
        assert_eq!(host, "127.0.0.1");
        let message = login_error(err);
        assert!(message.contains("error sending request"), "{message}");
        assert!(message.contains(&cause), "cause missing in: {message}");
        println!("refused: {message}");
    }

    #[tokio::test]
    async fn unresolvable_host_is_a_dns_problem() {
        // Gesperrte Hosts scheitern schon in der Namensauflösung, ohne dass etwas ins Netz geht
        let err = HTTP_CLIENT.get("https://api.norisk.gg/").send().await.unwrap_err();
        let (problem, host, cause) = request_error_summary(&err);
        assert_eq!(problem, NetworkProblem::Dns, "{cause}");
        assert_eq!(host, "api.norisk.gg");
        assert!(cause.contains("blocked"), "{cause}");
        println!("dns: {}", login_error(err));
    }

    #[tokio::test]
    async fn broken_tls_is_a_certificate_problem() {
        // Ein Server, der auf HTTPS mit Klartext antwortet – wie ein Proxy oder Netzwerkfilter
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = tokio::spawn(async move {
            use tokio::io::{AsyncReadExt, AsyncWriteExt};
            if let Ok((mut socket, _)) = listener.accept().await {
                let mut buf = [0u8; 1024];
                let _ = socket.read(&mut buf).await;
                let _ = socket.write_all(b"HTTP/1.1 400 Bad Request\r\n\r\n").await;
            }
        });
        let err = HTTP_CLIENT
            .get(format!("https://127.0.0.1:{port}/"))
            .send()
            .await
            .unwrap_err();
        let (problem, _, cause) = request_error_summary(&err);
        if cfg!(windows) {
            assert_eq!(problem, NetworkProblem::Certificate, "{cause}");
        }
        println!("tls: {}", login_error(err));
        server.abort();
    }
}
