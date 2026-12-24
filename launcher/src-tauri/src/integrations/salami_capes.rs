//! Salami Capes: eigene Capes (PNG im Minecraft-Cape-Layout) und die Auswahl, die beim
//! Spielstart als `-Dsalami.cape=…` an salami-core geht.
//!
//! Die Bilder liegen lokal im Launcher-Ordner (`salami_capes/`). Mit anderen Salami-Spielern
//! teilt salami-core das gewählte Cape über den Cape-Server (`branding::CAPE_SERVER_URL`,
//! Code in `server/capes/`); eigene Bilder sehen andere erst nach Freigabe durch einen Admin.
//! Der Launcher fragt dort den Prüfstatus ab ([`review_status`]) und reicht neue eigene Capes
//! gleich zur Prüfung ein ([`submit_for_review`]), nicht erst wenn man damit spielt.
//!
//! Freigegebene Capes anderer Spieler zeigt die Galerie ([`gallery`]). Jeder kann sie zu den
//! eigenen Capes holen ([`adopt_gallery_cape`]) und tragen – die Cape-ID hängt nur an den
//! Pixeln, das Bild ist also schon geprüft und sofort für alle sichtbar. Verstößt eins gegen
//! die Cape-Regeln, kann man es melden ([`report_cape`]); ab einigen Meldungen versteckt der
//! Cape-Server es, bis ein Admin entscheidet.
//!
//! Hüte, Gürtel, Flügel, Buddys und Emotes sind Listen auf dem Cape-Server ([`cosmetics_catalog`]). Der Shop zeigt sie,
//! damit Neues dort ohne Launcher-Update erscheint.

use crate::config::{ProjectDirsExt, HTTP_CLIENT, LAUNCHER_DIRECTORY};
use crate::error::{AppError, Result};
use base64::Engine;
use image::{GenericImageView, ImageFormat};
use once_cell::sync::Lazy;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use uuid::Uuid;

/// Mitgelieferte Capes (Dateinamen in salami-core und `launcher/public/capes`).
/// Reihenfolge der Galerie. Alle sind in der
/// Mod gemalt und animiert (`capes/art` in salami-core).
pub const BUILTIN_CAPES: [&str; 2] = ["neon", "prism"];
/// Capes, die es nicht mehr gibt. Wer eins gewählt hatte, trägt die Vorgabe.
const RETIRED_CAPES: [&str; 10] =
    ["salami", "pepperoni", "board", "aurora", "magma", "galaxy", "sakura", "storm", "dragon", "winter"];
pub const BUILTIN_PREFIX: &str = "builtin:";
/// Capes aus Special Quests und die Belohnung, die sie brauchen (wie `BUILTIN_REWARDS` im
/// Cape-Server). Ohne die Belohnung lehnt der Cape-Server sie ab und das Spiel zeigt das Neon-Cape.
/// Zurzeit braucht keins eine.
pub const BUILTIN_REWARDS: [(&str, &str); 0] = [];
const DEFAULT_SELECTION: &str = "builtin:neon";
const STORE_FILE: &str = "capes.json";
/// Vorlage zum Selbermalen (erzeugt von `branding/generate_capes.py`).
pub const TEMPLATE_PNG: &[u8] = include_bytes!("../../assets/salami_cape_template.png");
const MAX_WIDTH: u32 = 2048;
const MAX_NAME_CHARS: usize = 40;
const MOJANG_JOIN_URL: &str = "https://sessionserver.mojang.com/session/minecraft/join";
/// Nach einem Einreichversuch (offline, Tageslimit …) so lange nicht erneut versuchen.
const SUBMIT_RETRY: Duration = Duration::from_secs(10 * 60);
/// Unterordner von `salami_capes/` für zwischengespeicherte Galerie-Bilder.
const GALLERY_DIR: &str = "gallery";
/// Größte Bilddatei aus der Galerie (wie auf dem Cape-Server).
const MAX_GALLERY_PNG: usize = 4 * 1024 * 1024;

/// share_id → letzter Einreichversuch in diesem Launcher-Lauf.
static SUBMIT_ATTEMPTS: Lazy<Mutex<HashMap<String, Instant>>> = Lazy::new(Default::default);

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct StoredCape {
    pub id: String,
    pub name: String,
    pub created: String,
}

/// Inhalt von `capes.json`. `selected`: `builtin:<name>`, die ID eines eigenen Capes
/// oder `None` = kein Cape.
#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct CapeStore {
    pub selected: Option<String>,
    #[serde(default)]
    pub capes: Vec<StoredCape>,
}

impl Default for CapeStore {
    fn default() -> Self {
        Self { selected: Some(DEFAULT_SELECTION.to_string()), capes: Vec::new() }
    }
}

/// Eigenes Cape fürs Frontend, Bild als Data-URL.
#[derive(Serialize, Debug, Clone)]
pub struct CapeView {
    pub id: String,
    pub name: String,
    pub created: String,
    pub image: String,
    /// ID des Bildes auf dem Cape-Server ([`share_id`]), für den Prüfstatus.
    pub share_id: String,
}

/// Prüfstatus eines eigenen Capes auf dem Cape-Server.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct CapeReview {
    /// `pending`, `approved` oder `rejected`.
    pub status: String,
    /// Begründung des Admins bei `rejected`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

/// Freigegebenes Cape aus der Galerie des Cape-Servers, das jeder selbst tragen darf.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GalleryCape {
    /// ID des Bildes auf dem Cape-Server ([`share_id`]).
    pub id: String,
    /// Zeitpunkt der Freigabe (ISO 8601).
    pub approved_at: String,
    /// So viele Salami-Spieler tragen es gerade.
    #[serde(default)]
    pub wearers: u32,
    /// Offizielles Cape vom Salami-Server (dort `official-capes.json`) – steht vorn in der Galerie.
    #[serde(default)]
    pub official: bool,
    /// Anzeigenamen je Sprache (`en_us`, `de_de` …); nur offizielle Capes haben welche.
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    pub names: HashMap<String, String>,
}

#[derive(Serialize, Debug)]
pub struct CapeOverview {
    pub selected: Option<String>,
    pub builtin: Vec<String>,
    pub capes: Vec<CapeView>,
}

pub fn capes_dir() -> PathBuf {
    LAUNCHER_DIRECTORY.root_dir().join("salami_capes")
}

/// Datei neben `capes.json`: was der Spieler trägt (Hüte, Körper-Cosmetics, Flügel, Buddys). Launcher und Mod
/// schreiben sie beide (`LauncherCosmetics` in der Mod) – wer zuletzt ändert, gilt.
const WORN_FILE: &str = "cosmetics.json";
const BUDDY_PLACES: &[&str] = &["hand", "shoulder", "head", "follow"];
/// So viel trägt man höchstens zugleich, wie auf dem Cape-Server (`MAX_WORN` in `server.mjs`).
const MAX_HATS: usize = 3;
const MAX_BELTS: usize = 4;
const MAX_BUDDIES: usize = 3;

/// Ein Buddy und wo er ist.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct WornBuddy {
    pub id: String,
    pub place: String,
}

/// Getragene Cosmetics. Es gelten die Listen; die einzelnen Felder daneben tragen für ältere Versionen das erste
/// Teil. Fehlt eine Liste, hat eine ältere Version die Datei geschrieben, dann gilt das einzelne Feld ([`Worn::read`]).
/// Welche Teile sich vertragen (Plätze im Katalog), entscheidet das Frontend.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Worn {
    /// Erster Hut, leer = keiner.
    #[serde(default)]
    pub hat: String,
    /// Erster Buddy, leer = keiner.
    #[serde(default)]
    pub buddy: String,
    /// Platz des ersten Buddys.
    #[serde(default = "default_place")]
    pub place: String,
    /// `None`: die Datei nennt keinen Gürtel (ältere Mod oder Launcher). Dann bleibt das Feld auch beim
    /// Schreiben weg – die Mod lässt den Gürtel in dem Fall, wie er ist, statt ihn abzulegen.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub belt: Option<String>,
    /// Flügel, `None` wie beim Gürtel: nicht genannt, also unverändert lassen.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wings: Option<String>,
    /// Nach dem Lesen immer gesetzt.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hats: Option<Vec<String>>,
    /// `None` wie bei `belt`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub belts: Option<Vec<String>>,
    /// Nach dem Lesen immer gesetzt.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub buddies: Option<Vec<WornBuddy>>,
}

fn default_place() -> String {
    "shoulder".to_string()
}

impl Default for Worn {
    fn default() -> Self {
        Self {
            hat: String::new(),
            buddy: String::new(),
            place: default_place(),
            belt: None,
            wings: None,
            hats: Some(Vec::new()),
            belts: None,
            buddies: Some(Vec::new()),
        }
    }
}

impl Worn {
    /// Liest die Datei und ergänzt fehlende Listen aus den einzelnen Feldern.
    fn read(bytes: &[u8]) -> Option<Self> {
        let mut worn: Self = serde_json::from_slice(bytes).ok()?;
        let one = |id: &str| if id.is_empty() { Vec::new() } else { vec![id.to_string()] };
        if worn.hats.is_none() {
            worn.hats = Some(one(&worn.hat));
        }
        if worn.belts.is_none() {
            worn.belts = worn.belt.as_deref().map(one);
        }
        if worn.buddies.is_none() {
            let place = worn.place.clone();
            worn.buddies = Some(one(&worn.buddy).into_iter().map(|id| WornBuddy { id, place: place.clone() }).collect());
        }
        worn.fill_single_fields();
        worn.is_valid().then_some(worn)
    }

    /// Die einzelnen Felder nennen das erste Teil jeder Liste.
    fn fill_single_fields(&mut self) {
        self.hat = self.hats.iter().flatten().next().cloned().unwrap_or_default();
        self.belt = self.belts.as_ref().map(|belts| belts.first().cloned().unwrap_or_default());
        // ohne Buddy bleibt der Platz stehen: dort fängt der nächste an
        match self.buddies.iter().flatten().next().cloned() {
            Some(first) => {
                self.buddy = first.id;
                self.place = first.place;
            }
            None => self.buddy = String::new(),
        }
    }

    fn is_valid(&self) -> bool {
        let hats: Vec<&str> = self.hats.iter().flatten().map(String::as_str).collect();
        let belts: Vec<&str> = self.belts.iter().flatten().map(String::as_str).collect();
        let buddies: Vec<&str> = self.buddies.iter().flatten().map(|buddy| buddy.id.as_str()).collect();
        let places: Vec<&str> = self.buddies.iter().flatten().map(|buddy| buddy.place.as_str()).collect();
        let is_list = |ids: &[&str], max: usize| {
            ids.len() <= max && all_different(ids) && ids.iter().all(|id| !id.is_empty() && is_valid_cosmetic_id(id))
        };
        is_list(&hats, MAX_HATS)
            && is_list(&belts, MAX_BELTS)
            && is_list(&buddies, MAX_BUDDIES)
            && all_different(&places)
            && places.iter().all(|place| BUDDY_PLACES.contains(place))
            && BUDDY_PLACES.contains(&self.place.as_str())
            && self.wings.as_deref().map_or(true, is_valid_cosmetic_id)
    }
}

fn all_different(values: &[&str]) -> bool {
    values.iter().enumerate().all(|(index, value)| !values[..index].contains(value))
}

/// Namen aus dem Katalog: Kleinbuchstaben, Ziffern, Unterstrich (wie in der Mod, höchstens 24 Zeichen).
fn is_valid_cosmetic_id(id: &str) -> bool {
    id.len() <= 24 && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
}

pub fn worn(dir: &Path) -> Worn {
    std::fs::read(dir.join(WORN_FILE)).ok().and_then(|bytes| Worn::read(&bytes)).unwrap_or_default()
}

/// Was [`set_worn`] ändern soll: `None` lässt es, wie es ist, eine leere Liste (bei Flügeln ein leerer Name) legt ab.
#[derive(Debug, Default)]
pub struct WornChange {
    pub hats: Option<Vec<String>>,
    pub belts: Option<Vec<String>>,
    pub wings: Option<String>,
    pub buddies: Option<Vec<WornBuddy>>,
}

pub fn set_worn(dir: &Path, change: WornChange) -> Result<Worn> {
    let mut next = worn(dir);
    if change.hats.is_some() {
        next.hats = change.hats;
    }
    if change.belts.is_some() {
        next.belts = change.belts;
    }
    if change.wings.is_some() {
        next.wings = change.wings;
    }
    if change.buddies.is_some() {
        next.buddies = change.buddies;
    }
    next.fill_single_fields();
    if !next.is_valid() {
        return Err(AppError::Other("Unbekanntes Cosmetic".into()));
    }
    std::fs::create_dir_all(dir)?;
    let tmp = dir.join(format!("{WORN_FILE}.tmp"));
    std::fs::write(&tmp, serde_json::to_vec_pretty(&next)?)?;
    std::fs::rename(tmp, dir.join(WORN_FILE))?;
    Ok(next)
}

/// IDs sind UUIDs; alles andere (z. B. `..\\`) darf nie zu einem Pfad werden.
fn is_valid_cape_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn png_path(dir: &Path, id: &str) -> PathBuf {
    dir.join(format!("{id}.png"))
}

impl CapeStore {
    pub fn load(dir: &Path) -> CapeStore {
        let mut store: CapeStore = std::fs::read(dir.join(STORE_FILE))
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        let retired = store.selected.as_deref().and_then(|s| s.strip_prefix(BUILTIN_PREFIX)).is_some_and(|n| RETIRED_CAPES.contains(&n));
        if retired {
            store.selected = Some(DEFAULT_SELECTION.to_string());
        }
        store
    }

    fn save(&self, dir: &Path) -> Result<()> {
        std::fs::create_dir_all(dir)?;
        let tmp = dir.join(format!("{STORE_FILE}.tmp"));
        std::fs::write(&tmp, serde_json::to_vec_pretty(self)?)?;
        std::fs::rename(tmp, dir.join(STORE_FILE))?;
        Ok(())
    }

    fn find(&self, id: &str) -> Option<&StoredCape> {
        self.capes.iter().find(|c| c.id == id)
    }
}

/// Prüft ein Bild auf Cape-Format (Breite = 2 × Höhe, 64 bis 2048 px, Vielfaches von 64)
/// und speichert es neu als PNG – ohne Metadaten.
pub fn normalize_cape_png(bytes: &[u8]) -> Result<Vec<u8>> {
    let image = image::load_from_memory(bytes)
        .map_err(|e| AppError::Other(format!("Bild konnte nicht gelesen werden: {e}")))?;
    let (w, h) = image.dimensions();
    if w != h * 2 || w < 64 || w > MAX_WIDTH || w % 64 != 0 {
        return Err(AppError::Other(format!(
            "Kein Cape-Format: {w}x{h}. Erlaubt sind 64x32, 128x64 … bis {MAX_WIDTH}x{} (Breite = 2 × Höhe).",
            MAX_WIDTH / 2
        )));
    }
    let mut out = Cursor::new(Vec::new());
    image
        .to_rgba8()
        .write_to(&mut out, ImageFormat::Png)
        .map_err(|e| AppError::Other(format!("PNG konnte nicht geschrieben werden: {e}")))?;
    Ok(out.into_inner())
}

fn clean_name(name: &str) -> String {
    let trimmed: String = name.trim().chars().take(MAX_NAME_CHARS).collect();
    if trimmed.is_empty() { "Mein Cape".to_string() } else { trimmed }
}

/// Cape-ID wie auf dem Cape-Server (`server/capes/png.mjs`): SHA-256 über Breite, Höhe
/// (je 4 Byte Big Endian) und die RGBA-Pixel. Hängt nur am Bildinhalt, nicht an der Datei.
pub fn share_id(png: &[u8]) -> Option<String> {
    let image = image::load_from_memory(png).ok()?.to_rgba8();
    let mut hasher = Sha256::new();
    hasher.update(image.width().to_be_bytes());
    hasher.update(image.height().to_be_bytes());
    hasher.update(image.as_raw());
    Some(hex::encode(hasher.finalize()))
}

fn view(dir: &Path, cape: &StoredCape) -> Option<CapeView> {
    let bytes = std::fs::read(png_path(dir, &cape.id)).ok()?;
    Some(CapeView {
        id: cape.id.clone(),
        name: cape.name.clone(),
        created: cape.created.clone(),
        share_id: share_id(&bytes).unwrap_or_default(),
        image: format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)),
    })
}

pub fn overview(dir: &Path) -> CapeOverview {
    let store = CapeStore::load(dir);
    CapeOverview {
        selected: store.selected.clone(),
        builtin: BUILTIN_CAPES.iter().map(|s| s.to_string()).collect(),
        capes: store.capes.iter().filter_map(|c| view(dir, c)).collect(),
    }
}

/// Neues Cape anlegen (`id = None`) oder ein vorhandenes ersetzen.
pub fn save_cape(dir: &Path, id: Option<&str>, name: &str, bytes: &[u8]) -> Result<CapeView> {
    let png = normalize_cape_png(bytes)?;
    let mut store = CapeStore::load(dir);
    std::fs::create_dir_all(dir)?;
    let cape = match id.and_then(|id| store.capes.iter_mut().find(|c| c.id == id)) {
        Some(existing) => {
            existing.name = clean_name(name);
            existing.clone()
        }
        None => {
            let cape = StoredCape {
                id: uuid::Uuid::new_v4().to_string(),
                name: clean_name(name),
                created: chrono::Utc::now().to_rfc3339(),
            };
            store.capes.push(cape.clone());
            cape
        }
    };
    if !is_valid_cape_id(&cape.id) {
        return Err(AppError::Other(format!("Ungültige Cape-ID: {}", cape.id)));
    }
    std::fs::write(png_path(dir, &cape.id), png)?;
    store.save(dir)?;
    view(dir, &cape).ok_or_else(|| AppError::Other("Cape wurde nicht gespeichert".into()))
}

pub fn rename_cape(dir: &Path, id: &str, name: &str) -> Result<()> {
    let mut store = CapeStore::load(dir);
    let cape = store
        .capes
        .iter_mut()
        .find(|c| c.id == id)
        .ok_or_else(|| AppError::Other(format!("Cape {id} nicht gefunden")))?;
    cape.name = clean_name(name);
    store.save(dir)
}

pub fn delete_cape(dir: &Path, id: &str) -> Result<()> {
    // Salami: nur gespeicherte Capes mit sauberer ID – die ID wird Teil eines Dateinamens
    if !is_valid_cape_id(id) {
        return Err(AppError::Other(format!("Ungültige Cape-ID: {id}")));
    }
    let mut store = CapeStore::load(dir);
    if store.find(id).is_none() {
        return Err(AppError::Other(format!("Cape {id} nicht gefunden")));
    }
    store.capes.retain(|c| c.id != id);
    if store.selected.as_deref() == Some(id) {
        store.selected = Some(DEFAULT_SELECTION.to_string());
    }
    let _ = std::fs::remove_file(png_path(dir, id));
    store.save(dir)
}

/// Auswahl setzen: `builtin:<name>`, ID eines eigenen Capes oder `None` (kein Cape).
pub fn select(dir: &Path, selection: Option<&str>) -> Result<()> {
    if let Some(sel) = selection {
        let valid = match sel.strip_prefix(BUILTIN_PREFIX) {
            Some(name) => BUILTIN_CAPES.contains(&name),
            None => CapeStore::load(dir).find(sel).is_some(),
        };
        if !valid {
            return Err(AppError::Other(format!("Unbekanntes Cape: {sel}")));
        }
    }
    let mut store = CapeStore::load(dir);
    store.selected = selection.map(str::to_string);
    store.save(dir)
}

/// Adresse des Cape-Servers. In Debug-Builds überschreibbar per `SALAMI_CAPES_URL`
/// (zum Testen gegen einen lokalen Server).
pub fn server_url() -> Option<String> {
    #[cfg(debug_assertions)]
    if let Ok(url) = std::env::var("SALAMI_CAPES_URL") {
        if !url.is_empty() {
            return Some(url.trim_end_matches('/').to_string());
        }
    }
    crate::branding::CAPE_SERVER_URL.map(|url| url.trim_end_matches('/').to_string())
}

#[derive(Deserialize)]
struct StatusResponse {
    status: HashMap<String, CapeReview>,
}

/// Prüfstatus dieser Cape-IDs ([`share_id`]). Fehlt eine ID, wurde das Bild noch nie
/// eingereicht (das macht [`submit_for_review`] oder salami-core beim Spielen mit dem Cape).
pub async fn review_status(ids: &[String]) -> Result<HashMap<String, CapeReview>> {
    let Some(base) = server_url() else {
        return Ok(HashMap::new());
    };
    let ids: Vec<&String> = ids.iter().filter(|id| id.len() == 64).take(100).collect();
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let response = HTTP_CLIENT
        .post(format!("{base}/v1/capes/status"))
        .timeout(Duration::from_secs(10))
        .json(&serde_json::json!({ "ids": ids }))
        .send()
        .await
        .map_err(|e| AppError::Other(format!("Cape-Server nicht erreichbar: {e}")))?;
    if !response.status().is_success() {
        return Err(AppError::Other(format!("Cape-Server antwortet mit {}", response.status())));
    }
    let body: StatusResponse = response
        .json()
        .await
        .map_err(|e| AppError::Other(format!("Antwort des Cape-Servers unlesbar: {e}")))?;
    Ok(body.status)
}

/// Eigene Capes (share_id, PNG) aus `ids`, die laut `known` noch nie eingereicht wurden und
/// keinen frischen Versuch hinter sich haben. Der Versuch wird sofort vermerkt, damit
/// gleichzeitige Aufrufe nichts doppelt einreichen.
pub fn take_unsubmitted(
    dir: &Path,
    ids: &[String],
    known: &HashMap<String, CapeReview>,
) -> Vec<(String, Vec<u8>)> {
    let now = Instant::now();
    let mut attempts = SUBMIT_ATTEMPTS.lock().unwrap_or_else(|e| e.into_inner());
    let mut due: Vec<(String, Vec<u8>)> = Vec::new();
    for cape in CapeStore::load(dir).capes {
        let Ok(png) = std::fs::read(png_path(dir, &cape.id)) else {
            continue;
        };
        let Some(id) = share_id(&png) else {
            continue;
        };
        let recently_tried = attempts.get(&id).is_some_and(|at| now.duration_since(*at) < SUBMIT_RETRY);
        if !ids.contains(&id) || known.contains_key(&id) || recently_tried || due.iter().any(|(d, _)| *d == id) {
            continue;
        }
        attempts.insert(id.clone(), now);
        due.push((id, png));
    }
    due
}

#[derive(Deserialize)]
struct Challenge {
    #[serde(rename = "serverId")]
    server_id: String,
}

#[derive(Deserialize)]
struct ServerError {
    error: String,
}

async fn cape_server_json<T: DeserializeOwned>(response: reqwest::Response) -> Result<T> {
    let status = response.status();
    if !status.is_success() {
        let message = match response.json::<ServerError>().await {
            Ok(body) => body.error,
            Err(_) => status.to_string(),
        };
        return Err(AppError::Other(format!("Cape-Server: {message}")));
    }
    response
        .json()
        .await
        .map_err(|e| AppError::Other(format!("Antwort des Cape-Servers unlesbar: {e}")))
}

/// Belohnung, die ein mitgeliefertes Cape braucht.
pub fn builtin_reward(name: &str) -> Option<&'static str> {
    BUILTIN_REWARDS.iter().find(|(cape, _)| *cape == name).map(|(_, reward)| *reward)
}

/// Freischaltungen aus Special Quests (`GET /v1/rewards`, öffentlich).
#[derive(Serialize, Deserialize, Debug, Clone, Default)]
pub struct Rewards {
    #[serde(default)]
    pub rewards: Vec<String>,
    /// Cape → nötige Belohnung.
    #[serde(default)]
    pub capes: HashMap<String, String>,
}

pub async fn rewards(player: Uuid) -> Result<Rewards> {
    let base = server_url().ok_or_else(|| AppError::Other("Kein Cape-Server eingerichtet".into()))?;
    let response = HTTP_CLIENT
        .get(format!("{base}/v1/rewards"))
        .query(&[("uuid", player.to_string())])
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .map_err(cape_server_down)?;
    if !response.status().is_success() {
        return Err(AppError::Other(format!("Cape-Server antwortet mit {}", response.status())));
    }
    let mut rewards: Rewards = response
        .json()
        .await
        .map_err(|e| AppError::Other(format!("Antwort vom Cape-Server unlesbar: {e}")))?;
    rewards.rewards.retain(|r| r.len() <= 24 && r.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_'));
    for (cape, reward) in BUILTIN_REWARDS {
        rewards.capes.entry(cape.to_string()).or_insert_with(|| reward.to_string());
    }
    Ok(rewards)
}

fn cape_server_down(e: reqwest::Error) -> AppError {
    AppError::Other(format!("Cape-Server nicht erreichbar: {e}"))
}

/// Ist `server_id` eine Salami-Anmeldung (`salami-` + 32…64 Kleinbuchstaben-Hex)? Ein echter
/// Minecraft-Server meldet nie so eine serverId an (dort ist sie ein SHA-1-Hex mit höchstens
/// einem `-` davor). Nur solche IDs meldet der Launcher bei Mojang an – sonst könnte ein
/// übernommener Cape-/Sync-Server den Launcher die Anmeldung für einen fremden Minecraft-Server
/// unterschreiben lassen und sich damit dort als dieser Spieler ausgeben.
pub(crate) fn is_salami_server_id(server_id: &str) -> bool {
    let Some(hex) = server_id.strip_prefix("salami-") else {
        return false;
    };
    (32..=64).contains(&hex.len()) && hex.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// Lehnt eine serverId ab, die keine Salami-Anmeldung ist ([`is_salami_server_id`]).
pub(crate) fn require_salami_server_id(server_id: &str) -> Result<()> {
    if is_salami_server_id(server_id) {
        Ok(())
    } else {
        Err(AppError::Other(
            "Der Server hat eine ungültige Anmelde-ID geschickt – aus Sicherheitsgründen wird sie nicht bei Mojang angemeldet".into(),
        ))
    }
}

/// Anmeldung beim Cape-Server wie beim Betreten eines Minecraft-Servers: der Launcher meldet
/// eine serverId bei Mojang an, der Cape-Server fragt dort nach. Das Zugangstoken geht nur an
/// Mojang. → serverId für die eigentliche Anfrage (nur einmal verwendbar)
pub(crate) async fn authenticate(base: &str, player_id: Uuid, access_token: &str) -> Result<String> {
    let challenge: Challenge = cape_server_json(
        HTTP_CLIENT
            .post(format!("{base}/v1/auth/challenge"))
            .timeout(Duration::from_secs(10))
            .send()
            .await
            .map_err(cape_server_down)?,
    )
    .await?;
    // Nur Salami-Anmeldungen unterschreiben, nie die eines echten Minecraft-Servers
    require_salami_server_id(&challenge.server_id)?;

    let joined = HTTP_CLIENT
        .post(MOJANG_JOIN_URL)
        .timeout(Duration::from_secs(10))
        .json(&serde_json::json!({
            "accessToken": access_token,
            "selectedProfile": player_id.simple().to_string(),
            "serverId": challenge.server_id,
        }))
        .send()
        .await
        .map_err(|e| AppError::Other(format!("Mojang nicht erreichbar: {e}")))?;
    if !joined.status().is_success() {
        return Err(AppError::Other(format!("Anmeldung bei Mojang fehlgeschlagen ({})", joined.status())));
    }
    Ok(challenge.server_id)
}

/// Reicht ein eigenes Cape zur Prüfung ein, ohne das getragene Cape zu ändern
/// (Anmeldung siehe [`authenticate`]).
pub async fn submit_for_review(
    player_id: Uuid,
    player_name: &str,
    access_token: &str,
    png: &[u8],
) -> Result<CapeReview> {
    let base = server_url().ok_or_else(|| AppError::Other("Kein Cape-Server eingerichtet".into()))?;
    let server_id = authenticate(&base, player_id, access_token).await?;
    cape_server_json(
        HTTP_CLIENT
            .post(format!("{base}/v1/capes/submit"))
            .timeout(Duration::from_secs(30))
            // Anmeldung zusätzlich im Kopf: der Server prüft den Spieler, bevor er das große Bild
            // liest (ältere Server lesen name/serverId weiter aus dem JSON)
            .header("X-Salami-Name", player_name)
            .header("X-Salami-Server-Id", server_id.as_str())
            .json(&serde_json::json!({
                "name": player_name,
                "serverId": server_id,
                "png": base64::engine::general_purpose::STANDARD.encode(png),
            }))
            .send()
            .await
            .map_err(cape_server_down)?,
    )
    .await
}

/// Gründe für Meldungen, wie `REPORT_REASONS` in `server/capes/server.mjs`.
pub const REPORT_REASONS: [&str; 5] = ["logo", "hate", "sexual", "person", "other"];
const MAX_REPORT_NOTE_CHARS: usize = 200;

#[derive(Deserialize)]
struct ReportResponse {
    status: String,
}

/// Meldet ein freigegebenes Cape aus der Galerie, das gegen die Cape-Regeln verstößt
/// (Anmeldung siehe [`authenticate`]). → `reported` oder `already_reported`
pub async fn report_cape(
    player_id: Uuid,
    player_name: &str,
    access_token: &str,
    id: &str,
    reason: &str,
    note: &str,
) -> Result<String> {
    if !is_share_id(id) {
        return Err(AppError::Other(format!("Ungültige Cape-ID: {id}")));
    }
    if !REPORT_REASONS.contains(&reason) {
        return Err(AppError::Other(format!("Unbekannter Grund: {reason}")));
    }
    let note: String = note.trim().chars().take(MAX_REPORT_NOTE_CHARS).collect();
    let base = server_url().ok_or_else(|| AppError::Other("Kein Cape-Server eingerichtet".into()))?;
    let server_id = authenticate(&base, player_id, access_token).await?;
    let body: ReportResponse = cape_server_json(
        HTTP_CLIENT
            .post(format!("{base}/v1/capes/report"))
            .timeout(Duration::from_secs(10))
            .json(&serde_json::json!({
                "name": player_name,
                "serverId": server_id,
                "id": id,
                "reason": reason,
                "note": note,
            }))
            .send()
            .await
            .map_err(cape_server_down)?,
    )
    .await?;
    Ok(body.status)
}

/// Cape-IDs des Servers: 64 Hex-Zeichen (SHA-256). Alles andere wird nie Teil von URL oder Pfad.
pub fn is_share_id(id: &str) -> bool {
    id.len() == 64 && id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn gallery_png_path(dir: &Path, id: &str) -> PathBuf {
    dir.join(GALLERY_DIR).join(format!("{id}.png"))
}

#[derive(Deserialize)]
struct GalleryResponse {
    capes: Vec<GalleryCape>,
}

/// Galerie: alle freigegebenen eigenen Capes auf dem Cape-Server, neueste zuerst.
pub async fn gallery() -> Result<Vec<GalleryCape>> {
    let Some(base) = server_url() else {
        return Ok(Vec::new());
    };
    // Exklusive Capes zeigt der Server nur ihren Besitzern – dafür muss er wissen, wer fragt.
    let me = match crate::state::state_manager::State::get().await {
        Ok(state) => match state.minecraft_account_manager_v2.get_active_account().await {
            Ok(Some(account)) => format!("?uuid={}", account.id),
            _ => String::new(),
        },
        Err(_) => String::new(),
    };
    let response = HTTP_CLIENT
        .get(format!("{base}/v1/capes/gallery{me}"))
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .map_err(|e| AppError::Other(format!("Cape-Server nicht erreichbar: {e}")))?;
    let body: GalleryResponse = cape_server_json(response).await?;
    Ok(body.capes.into_iter().filter(|c| is_share_id(&c.id)).collect())
}

/// Entfernt zwischengespeicherte Galerie-Bilder, die nicht mehr in der Galerie sind
/// (z. B. wieder gesperrt). Eigene Capes liegen woanders und bleiben unberührt.
pub fn prune_gallery_cache(dir: &Path, keep: &[GalleryCape]) {
    let Ok(entries) = std::fs::read_dir(dir.join(GALLERY_DIR)) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let id = name.to_str().and_then(|n| n.strip_suffix(".png"));
        if !id.is_some_and(|id| keep.iter().any(|c| c.id == id)) {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

/// Bild eines Galerie-Capes, zwischengespeichert in `salami_capes/gallery/`. Die ID ist ein
/// Hash über die Pixel – jedes Bild wird dagegen geprüft, bevor es benutzt wird.
pub async fn gallery_image(dir: &Path, id: &str) -> Result<Vec<u8>> {
    if !is_share_id(id) {
        return Err(AppError::Other(format!("Ungültige Cape-ID: {id}")));
    }
    let cached = gallery_png_path(dir, id);
    if let Ok(bytes) = std::fs::read(&cached) {
        if share_id(&bytes).as_deref() == Some(id) {
            return Ok(bytes);
        }
    }
    let base = server_url().ok_or_else(|| AppError::Other("Kein Cape-Server eingerichtet".into()))?;
    let response = HTTP_CLIENT
        .get(format!("{base}/v1/capes/img/{id}.png"))
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| AppError::Other(format!("Cape-Server nicht erreichbar: {e}")))?;
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Err(AppError::Other("Das Cape ist nicht mehr freigegeben".into()));
    }
    if !response.status().is_success() {
        return Err(AppError::Other(format!("Cape-Server antwortet mit {}", response.status())));
    }
    if response.content_length().is_some_and(|len| len > MAX_GALLERY_PNG as u64) {
        return Err(AppError::Other("Bild vom Cape-Server ist zu groß".into()));
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|e| AppError::Other(format!("Bild vom Cape-Server unvollständig: {e}")))?;
    if bytes.len() > MAX_GALLERY_PNG {
        return Err(AppError::Other("Bild vom Cape-Server ist zu groß".into()));
    }
    if share_id(&bytes).as_deref() != Some(id) {
        return Err(AppError::Other("Bild vom Cape-Server passt nicht zur Cape-ID".into()));
    }
    std::fs::create_dir_all(dir.join(GALLERY_DIR))?;
    let tmp = cached.with_extension("png.tmp");
    std::fs::write(&tmp, &bytes)?;
    std::fs::rename(&tmp, &cached)?;
    Ok(bytes.to_vec())
}

/// Eigenes Cape mit genau diesen Pixeln, falls schon vorhanden.
fn own_cape_with_share_id(dir: &Path, id: &str) -> Option<CapeView> {
    CapeStore::load(dir).capes.iter().filter_map(|c| view(dir, c)).find(|v| v.share_id == id)
}

/// Holt ein Galerie-Cape zu den eigenen Capes – oder liefert das eigene Cape, das schon
/// dieselben Pixel hat. Ausgewählt wird es danach wie jedes eigene Cape.
pub async fn adopt_gallery_cape(dir: &Path, id: &str, name: &str) -> Result<CapeView> {
    if !is_share_id(id) {
        return Err(AppError::Other(format!("Ungültige Cape-ID: {id}")));
    }
    if let Some(existing) = own_cape_with_share_id(dir, id) {
        return Ok(existing);
    }
    let png = gallery_image(dir, id).await?;
    save_cape(dir, None, name, &png)
}

/// Kataloge des Cape-Servers, die der Shop zeigt (`/v1/<name>/catalog`).
pub const COSMETIC_CATALOGS: [&str; 6] = ["hats", "belts", "wings", "buddies", "emotes", "bundles"];
/// Größer wird kein Katalog (der Server begrenzt Anzahl und Umfang der Einträge); auch `hats` mit Texturen
/// bleibt mit rund 150 KB weit darunter.
const MAX_CATALOG_BYTES: usize = 1024 * 1024;

/// Katalog `hats`, `belts`, `wings`, `buddies`, `emotes` oder `bundles`, so wie ihn der Cape-Server ausliefert
/// (`{"version": "…", "hats": […]}`). Die Einträge prüft das Frontend; ist der Server nicht
/// erreichbar, zeigt es die Liste, die im Launcher steckt.
pub async fn cosmetics_catalog(kind: &str) -> Result<serde_json::Value> {
    if !COSMETIC_CATALOGS.contains(&kind) {
        return Err(AppError::Other(format!("Unbekannter Katalog: {kind}")));
    }
    let base = server_url().ok_or_else(|| AppError::Other("Kein Cape-Server eingerichtet".into()))?;
    let response = HTTP_CLIENT
        .get(format!("{base}/v1/{kind}/catalog"))
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .map_err(cape_server_down)?;
    if !response.status().is_success() {
        return Err(AppError::Other(format!("Cape-Server antwortet mit {}", response.status())));
    }
    if response.content_length().is_some_and(|len| len > MAX_CATALOG_BYTES as u64) {
        return Err(AppError::Other("Katalog vom Cape-Server ist zu groß".into()));
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|e| AppError::Other(format!("Katalog vom Cape-Server unvollständig: {e}")))?;
    parse_catalog(kind, &bytes)
}

/// Liest einen Katalog und prüft, dass die Liste `kind` darin steht.
fn parse_catalog(kind: &str, bytes: &[u8]) -> Result<serde_json::Value> {
    if bytes.len() > MAX_CATALOG_BYTES {
        return Err(AppError::Other("Katalog vom Cape-Server ist zu groß".into()));
    }
    let catalog: serde_json::Value = serde_json::from_slice(bytes)
        .map_err(|e| AppError::Other(format!("Katalog vom Cape-Server unlesbar: {e}")))?;
    if !catalog.get(kind).is_some_and(serde_json::Value::is_array) {
        return Err(AppError::Other(format!("Katalog vom Cape-Server ohne Liste „{kind}“")));
    }
    Ok(catalog)
}

/// Wert für `-Dsalami.cape`: `none`, `builtin:<name>` oder der Pfad zur PNG-Datei.
pub fn launch_arg(dir: &Path) -> String {
    let store = CapeStore::load(dir);
    match store.selected.as_deref() {
        None => "none".to_string(),
        Some(sel) if sel.starts_with(BUILTIN_PREFIX) => sel.to_string(),
        Some(id) => {
            let path = png_path(dir, id);
            if store.find(id).is_some() && path.is_file() {
                path.display().to_string()
            } else {
                DEFAULT_SELECTION.to_string()
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn wear_hats(ids: &[&str]) -> WornChange {
        WornChange { hats: Some(names(ids)), ..Default::default() }
    }

    fn wear_belts(ids: &[&str]) -> WornChange {
        WornChange { belts: Some(names(ids)), ..Default::default() }
    }

    fn wear_wings(id: &str) -> WornChange {
        WornChange { wings: Some(id.to_string()), ..Default::default() }
    }

    fn wear_buddies(buddies: &[(&str, &str)]) -> WornChange {
        WornChange { buddies: Some(buddies_at(buddies)), ..Default::default() }
    }

    fn names(ids: &[&str]) -> Vec<String> {
        ids.iter().map(|id| id.to_string()).collect()
    }

    fn buddies_at(buddies: &[(&str, &str)]) -> Vec<WornBuddy> {
        buddies.iter().map(|(id, place)| WornBuddy { id: id.to_string(), place: place.to_string() }).collect()
    }

    #[test]
    fn worn_cosmetics_are_validated_and_kept() {
        let dir = temp_dir("worn");
        assert_eq!(worn(&dir), Worn::default());
        let next = set_worn(&dir, wear_hats(&["snapback"])).unwrap();
        assert_eq!(next.hats, Some(names(&["snapback"])));
        let next = set_worn(&dir, wear_buddies(&[("drone_buddy", "head")])).unwrap();
        assert_eq!((next.hat.as_str(), next.buddy.as_str(), next.place.as_str()), ("snapback", "drone_buddy", "head"));
        assert!(set_worn(&dir, wear_hats(&["../x"])).is_err());
        assert!(set_worn(&dir, wear_hats(&[""])).is_err());
        assert!(set_worn(&dir, wear_buddies(&[("drone_buddy", "moon")])).is_err());
        let next = set_worn(&dir, wear_hats(&[])).unwrap();
        assert_eq!((next.hat.as_str(), next.hats), ("", Some(Vec::new())));
        assert_eq!(worn(&dir).buddies, Some(buddies_at(&[("drone_buddy", "head")])));
        std::fs::write(dir.join(WORN_FILE), "{kaputt").unwrap();
        assert_eq!(worn(&dir), Worn::default());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn several_pieces_are_worn_at_once() {
        let dir = temp_dir("worn-many");
        set_worn(&dir, wear_hats(&["beanie", "shades", "neon_halo"])).unwrap();
        set_worn(&dir, wear_belts(&["scarf", "backpack", "katana", "dino_tail"])).unwrap();
        let buddies = [("drone_buddy", "shoulder"), ("dino_buddy", "follow"), ("salami_pal", "hand")];
        set_worn(&dir, wear_buddies(&buddies)).unwrap();
        // alles bleibt nebeneinander, die einzelnen Felder nennen für ältere Versionen das erste Teil
        let now = worn(&dir);
        assert_eq!(now.hats, Some(names(&["beanie", "shades", "neon_halo"])));
        assert_eq!(now.belts, Some(names(&["scarf", "backpack", "katana", "dino_tail"])));
        assert_eq!(now.buddies, Some(buddies_at(&buddies)));
        assert_eq!((now.hat.as_str(), now.belt.as_deref()), ("beanie", Some("scarf")));
        assert_eq!((now.buddy.as_str(), now.place.as_str()), ("drone_buddy", "shoulder"));
        // genau eines ablegen: der nächste Hut rückt nach
        let next = set_worn(&dir, wear_hats(&["shades", "neon_halo"])).unwrap();
        assert_eq!((next.hat.as_str(), next.belt.as_deref()), ("shades", Some("scarf")));
        // zu viele, doppelte Teile und zwei Buddys am selben Platz gehen nicht, und nichts davon steht in der Datei
        assert!(set_worn(&dir, wear_hats(&["a", "b", "c", "d"])).is_err());
        assert!(set_worn(&dir, wear_belts(&["a", "b", "c", "d", "e"])).is_err());
        assert!(set_worn(&dir, wear_buddies(&[("a", "hand"), ("b", "head"), ("c", "follow"), ("d", "shoulder")])).is_err());
        assert!(set_worn(&dir, wear_hats(&["shades", "shades"])).is_err());
        assert!(set_worn(&dir, wear_buddies(&[("drone_buddy", "hand"), ("dino_buddy", "hand")])).is_err());
        assert_eq!(worn(&dir), next);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn single_fields_count_when_the_lists_are_missing() {
        let dir = temp_dir("worn-old");
        std::fs::create_dir_all(&dir).unwrap();
        // eine ältere Version schreibt nur die einzelnen Felder: daraus werden Listen mit einem Teil
        let old = r#"{"hat":"beanie","buddy":"drone_buddy","place":"follow","belt":"katana","wings":""}"#;
        std::fs::write(dir.join(WORN_FILE), old).unwrap();
        let now = worn(&dir);
        assert_eq!(now.hats, Some(names(&["beanie"])));
        assert_eq!(now.belts, Some(names(&["katana"])));
        assert_eq!(now.buddies, Some(buddies_at(&[("drone_buddy", "follow")])));
        // mit Liste zählt das einzelne Feld nicht, auch wenn es etwas anderes nennt
        let both = r#"{"hat":"beanie","hats":["snapback","shades"],"buddy":"","place":"head","belt":"katana","belts":[]}"#;
        std::fs::write(dir.join(WORN_FILE), both).unwrap();
        let now = worn(&dir);
        assert_eq!((now.hat.as_str(), now.hats), ("snapback", Some(names(&["snapback", "shades"]))));
        assert_eq!((now.belt.as_deref(), now.belts), (Some(""), Some(Vec::new())));
        assert_eq!((now.place.as_str(), now.buddies), ("head", Some(Vec::new())));
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("salami-capes-{}-{}", tag, std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    fn png(w: u32, h: u32) -> Vec<u8> {
        let mut out = Cursor::new(Vec::new());
        image::RgbaImage::from_pixel(w, h, image::Rgba([178, 58, 58, 255]))
            .write_to(&mut out, ImageFormat::Png)
            .unwrap();
        out.into_inner()
    }

    #[test]
    fn signs_only_salami_server_ids() {
        let ok32 = format!("salami-{}", "0123456789abcdef".repeat(2));
        let ok64 = format!("salami-{}", "0123456789abcdef".repeat(4));
        assert!(is_salami_server_id(&ok32));
        assert!(is_salami_server_id(&ok64));
        assert!(require_salami_server_id(&ok32).is_ok());
        for bad in [
            // so sieht die serverId eines echten Minecraft-Servers aus
            "-7c9d5b0044c130109a5d7b5fb5c317c02b4e28c1".to_string(),
            "4ed1f46bbe04bc756bcb17c0c7ce3e4632f06a48".to_string(),
            String::new(),
            "salami-".to_string(),
            format!("salami-{}", "a".repeat(31)),
            format!("salami-{}", "a".repeat(65)),
            format!("salami-{}", "A".repeat(32)),
            format!("Salami-{}", "a".repeat(32)),
            format!("salami-{}g", "a".repeat(32)),
            format!(" salami-{}", "a".repeat(32)),
            format!("salami-{}\n", "a".repeat(32)),
            format!("x-salami-{}", "a".repeat(32)),
        ] {
            assert!(!is_salami_server_id(&bad), "{bad:?}");
            assert!(require_salami_server_id(&bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn accepts_cape_layouts_only() {
        assert!(normalize_cape_png(&png(64, 32)).is_ok());
        assert!(normalize_cape_png(&png(512, 256)).is_ok());
        assert!(normalize_cape_png(&png(64, 64)).is_err()); // Skin, kein Cape
        assert!(normalize_cape_png(&png(100, 50)).is_err()); // kein Vielfaches von 64
        assert!(normalize_cape_png(b"kein bild").is_err());
    }

    #[test]
    fn share_id_depends_on_pixels_only() {
        let a = share_id(&png(64, 32)).unwrap();
        assert_eq!(a.len(), 64);
        // gleiche Pixel, anders kodiert (RGB statt RGBA) → gleiche ID
        let mut rgb = Cursor::new(Vec::new());
        image::RgbImage::from_pixel(64, 32, image::Rgb([178, 58, 58]))
            .write_to(&mut rgb, ImageFormat::Png)
            .unwrap();
        assert_eq!(share_id(&rgb.into_inner()).unwrap(), a);
        assert_ne!(share_id(&png(128, 64)).unwrap(), a);
        // gleiche Rechnung wie server/capes/png.mjs (capeId) für 64x32 einfarbig rgba(178,58,58,255)
        assert_eq!(a, "866fdf3660b57ee457c5fa997f35d0cc495c72eaa03d02427b05f85a8779364d");
    }

    #[test]
    fn worn_belt_stays_unknown_until_someone_names_it() {
        let dir = temp_dir("worn-belt");
        std::fs::create_dir_all(&dir).unwrap();
        // Datei einer älteren Mod: kein Gürtel genannt, und beim Schreiben kommt auch keiner dazu
        std::fs::write(dir.join(WORN_FILE), r#"{"hat":"beanie","buddy":"","place":"head"}"#).unwrap();
        assert_eq!((worn(&dir).belt, worn(&dir).belts), (None, None));
        assert_eq!(set_worn(&dir, wear_hats(&["snapback"])).unwrap().belts, None);
        assert!(!std::fs::read_to_string(dir.join(WORN_FILE)).unwrap().contains("belt"));
        // angelegt: bleibt neben Hut und Buddy, bis er abgelegt wird
        assert_eq!(set_worn(&dir, wear_belts(&["katana"])).unwrap().belt.as_deref(), Some("katana"));
        let next = set_worn(&dir, wear_hats(&[])).unwrap();
        assert_eq!((next.hat.as_str(), next.belt.as_deref()), ("", Some("katana")));
        assert!(set_worn(&dir, wear_belts(&["../x"])).is_err());
        // abgelegt steht ausdrücklich in der Datei, damit das Spiel ihn auch abnimmt
        assert_eq!(set_worn(&dir, wear_belts(&[])).unwrap().belt.as_deref(), Some(""));
        assert_eq!((worn(&dir).belt.as_deref(), worn(&dir).belts), (Some(""), Some(Vec::new())));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn worn_wings_have_their_own_slot() {
        let dir = temp_dir("worn-wings");
        std::fs::create_dir_all(&dir).unwrap();
        // Datei einer Mod, die Gürtel, aber noch keine Flügel kennt
        std::fs::write(dir.join(WORN_FILE), r#"{"hat":"beanie","buddy":"","place":"head","belt":"katana"}"#).unwrap();
        assert_eq!(worn(&dir).wings, None);
        assert_eq!(set_worn(&dir, wear_hats(&["snapback"])).unwrap().wings, None);
        assert!(!std::fs::read_to_string(dir.join(WORN_FILE)).unwrap().contains("wings"));
        // angelegt: neben Hut und Gürtel, bis sie abgelegt werden
        let next = set_worn(&dir, wear_wings("cloud_wings")).unwrap();
        assert_eq!((next.belt.as_deref(), next.wings.as_deref()), (Some("katana"), Some("cloud_wings")));
        let next = set_worn(&dir, wear_belts(&[])).unwrap();
        assert_eq!((next.hat.as_str(), next.wings.as_deref()), ("snapback", Some("cloud_wings")));
        assert!(set_worn(&dir, wear_wings("../x")).is_err());
        // abgelegt steht ausdrücklich in der Datei, damit das Spiel sie auch abnimmt
        assert_eq!(set_worn(&dir, wear_wings("")).unwrap().wings.as_deref(), Some(""));
        assert_eq!(worn(&dir).wings.as_deref(), Some(""));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn catalog_needs_its_list() {
        let hats = br#"{"version":"abc","hats":[{"id":"beanie"}]}"#;
        assert_eq!(parse_catalog("hats", hats).unwrap()["hats"][0]["id"], "beanie");
        // die Liste der anderen Sorte, keine Liste, kein JSON
        assert!(parse_catalog("emotes", hats).is_err());
        assert!(parse_catalog("hats", br#"{"hats":"beanie"}"#).is_err());
        assert!(parse_catalog("hats", b"<html>404</html>").is_err());
        assert!(parse_catalog("hats", &vec![b' '; MAX_CATALOG_BYTES + 1]).is_err());
        // Buddys haben ihre eigene Liste – ein Hut-Katalog ist keiner
        let buddies = br#"{"version":"abc","buddies":[{"id":"drone_buddy"}]}"#;
        assert_eq!(parse_catalog("buddies", buddies).unwrap()["buddies"][0]["id"], "drone_buddy");
        assert!(parse_catalog("buddies", hats).is_err());
        let belts = br#"{"version":"abc","belts":[{"id":"katana"}]}"#;
        assert_eq!(parse_catalog("belts", belts).unwrap()["belts"][0]["id"], "katana");
        let wings = br#"{"version":"abc","wings":[{"id":"cloud_wings"}]}"#;
        assert_eq!(parse_catalog("wings", wings).unwrap()["wings"][0]["id"], "cloud_wings");
        // ein leerer Katalog ist gültig, der eines anderen Platzes nicht
        assert!(parse_catalog("wings", br#"{"wings":[]}"#).is_ok());
        assert!(parse_catalog("wings", belts).is_err());
    }

    #[test]
    fn shop_asks_only_for_known_catalogs() {
        assert_eq!(COSMETIC_CATALOGS, ["hats", "belts", "wings", "buddies", "emotes", "bundles"]);
        // alles andere lehnt cosmetics_catalog ab, bevor es den Server fragt
        assert!(!COSMETIC_CATALOGS.contains(&"capes"));
        assert!(!COSMETIC_CATALOGS.contains(&"../admin"));
    }

    #[test]
    fn template_has_cape_layout() {
        assert!(normalize_cape_png(TEMPLATE_PNG).is_ok());
    }

    #[test]
    fn default_selection_is_neon() {
        let dir = temp_dir("default");
        assert_eq!(launch_arg(&dir), "builtin:neon");
    }

    #[test]
    fn own_cape_lifecycle() {
        let dir = temp_dir("lifecycle");
        let cape = save_cape(&dir, None, "  Meins  ", &png(64, 32)).unwrap();
        assert_eq!(cape.name, "Meins");
        assert!(cape.image.starts_with("data:image/png;base64,"));

        select(&dir, Some(&cape.id)).unwrap();
        assert_eq!(launch_arg(&dir), png_path(&dir, &cape.id).display().to_string());

        save_cape(&dir, Some(&cape.id), "Neu", &png(128, 64)).unwrap();
        assert_eq!(overview(&dir).capes.len(), 1);
        rename_cape(&dir, &cape.id, "Umbenannt").unwrap();
        assert_eq!(overview(&dir).capes[0].name, "Umbenannt");

        delete_cape(&dir, &cape.id).unwrap();
        assert!(overview(&dir).capes.is_empty());
        assert_eq!(launch_arg(&dir), "builtin:neon");
    }

    #[test]
    fn selection_is_validated() {
        let dir = temp_dir("select");
        assert!(select(&dir, Some("builtin:prism")).is_ok());
        assert_eq!(launch_arg(&dir), "builtin:prism");
        assert!(select(&dir, Some("builtin:gibtsnicht")).is_err());
        assert!(select(&dir, Some("unbekannte-id")).is_err());
        select(&dir, None).unwrap();
        assert_eq!(launch_arg(&dir), "none");
    }

    #[test]
    fn retired_capes_become_the_default() {
        let dir = temp_dir("retired");
        std::fs::create_dir_all(&dir).unwrap();
        for name in RETIRED_CAPES {
            std::fs::write(dir.join(STORE_FILE), format!(r#"{{"selected":"builtin:{name}","capes":[]}}"#)).unwrap();
            assert_eq!(launch_arg(&dir), "builtin:neon");
            assert!(select(&dir, Some(&format!("builtin:{name}"))).is_err());
        }
    }

    #[test]
    fn share_ids_are_validated() {
        assert!(is_share_id(&"0a".repeat(32)));
        assert!(!is_share_id(&"A".repeat(64))); // Server liefert nur Kleinbuchstaben
        assert!(!is_share_id(&"a".repeat(63)));
        assert!(!is_share_id(&format!("..\\{}", "a".repeat(61))));
    }

    #[tokio::test]
    async fn adopting_a_known_cape_reuses_the_own_one() {
        let dir = temp_dir("adopt");
        let own = save_cape(&dir, None, "Schon da", &png(64, 32)).unwrap();
        // Gleiche Pixel wie ein eigenes Cape → kein Download, kein zweiter Eintrag
        let adopted = adopt_gallery_cape(&dir, &own.share_id, "Community-Cape").await.unwrap();
        assert_eq!(adopted.id, own.id);
        assert_eq!(overview(&dir).capes.len(), 1);
        assert!(adopt_gallery_cape(&dir, "../../capes", "x").await.is_err());
    }

    #[tokio::test]
    async fn gallery_cache_is_checked_and_pruned() {
        let dir = temp_dir("gallery");
        let bytes = png(128, 64);
        let id = share_id(&bytes).unwrap();
        std::fs::create_dir_all(dir.join(GALLERY_DIR)).unwrap();
        std::fs::write(gallery_png_path(&dir, &id), &bytes).unwrap();
        // aus dem Zwischenspeicher, ohne Cape-Server
        assert_eq!(gallery_image(&dir, &id).await.unwrap(), bytes);

        let stale = "f".repeat(64);
        std::fs::write(gallery_png_path(&dir, &stale), &bytes).unwrap();
        let keep = vec![GalleryCape {
            id: id.clone(),
            approved_at: "2026-11-04T00:00:00Z".into(),
            wearers: 0,
            official: false,
            names: HashMap::new(),
        }];
        prune_gallery_cache(&dir, &keep);
        assert!(gallery_png_path(&dir, &id).is_file());
        assert!(!gallery_png_path(&dir, &stale).exists());
    }

    #[test]
    fn new_capes_are_submitted_once() {
        let dir = temp_dir("submit");
        let new = save_cape(&dir, None, "Neu", &png(256, 128)).unwrap();
        let known = save_cape(&dir, None, "Bekannt", &png(512, 256)).unwrap();
        let ids = vec![new.share_id.clone(), known.share_id.clone()];
        let status = HashMap::from([(known.share_id.clone(), CapeReview { status: "pending".into(), reason: None })]);

        let due = take_unsubmitted(&dir, &ids, &status);
        assert_eq!(due.len(), 1);
        assert_eq!(due[0].0, new.share_id);
        assert_eq!(share_id(&due[0].1).as_deref(), Some(new.share_id.as_str()));

        // gerade versucht → nicht gleich nochmal; nicht angefragte Capes nie
        save_cape(&dir, None, "Nicht angefragt", &png(128, 64)).unwrap();
        assert!(take_unsubmitted(&dir, &ids, &status).is_empty());
    }
}
