//! Gemeinsame Typen. Nur Daten, kein Dateizugriff.
//!
//! Die Feldnamen in JSON sind die des alten Bestands und der `.salamipack`-Dateien, soweit es sie dort gibt.
//! Zeiten sind Unix-Millisekunden. `weitere` hält unbekannte Felder; nie wegwerfen.

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value};
use std::collections::BTreeMap;
use std::fmt;
use std::str::FromStr;
use uuid::Uuid;

pub type Weitere = Map<String, Value>;

/// Kennung des mitgelieferten Standardprofils. Bleibt für immer gleich.
pub const STANDARDPROFIL: Uuid = Uuid::from_u128(0x5a1a3100_c0de_4b1d_9a1a_5a1a3100bee5);

#[derive(
    Clone, Copy, Debug, Default, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize,
)]
#[serde(rename_all = "lowercase")]
pub enum Lader {
    #[default]
    Vanilla,
    Fabric,
    Quilt,
    Forge,
    NeoForge,
}

impl Lader {
    pub fn als_text(self) -> &'static str {
        match self {
            Self::Vanilla => "vanilla",
            Self::Fabric => "fabric",
            Self::Quilt => "quilt",
            Self::Forge => "forge",
            Self::NeoForge => "neoforge",
        }
    }
}

impl fmt::Display for Lader {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.als_text())
    }
}

impl FromStr for Lader {
    type Err = String;
    fn from_str(text: &str) -> Result<Self, String> {
        [
            Self::Vanilla,
            Self::Fabric,
            Self::Quilt,
            Self::Forge,
            Self::NeoForge,
        ]
        .into_iter()
        .find(|l| l.als_text().eq_ignore_ascii_case(text.trim()))
        .ok_or_else(|| format!("unbekannter Loader „{text}“"))
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Profil {
    pub id: Uuid,
    pub name: String,
    /// Eigener Ordner, mit `/` getrennt und relativ zum Profilordner. Beim Anlegen vergibt ihn die Datenbank.
    #[serde(default)]
    pub path: String,
    #[serde(default)]
    pub game_folder: Spielordner,
    pub game_version: String,
    pub loader: Lader,
    /// `None` heißt: automatisch die empfohlene.
    #[serde(default)]
    pub loader_version: Option<String>,
    #[serde(default)]
    pub created: i64,
    #[serde(default)]
    pub last_played: Option<i64>,
    #[serde(default)]
    pub playtime_seconds: u64,
    #[serde(default)]
    pub group: Option<String>,
    #[serde(default)]
    pub pinned: bool,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub preferred_account_id: Option<String>,
    #[serde(default)]
    pub is_standard_version: bool,
    /// Salami-Pack an?
    #[serde(default)]
    pub client_pack: bool,
    #[serde(default)]
    pub disabled_pack_mods: Vec<PackMod>,
    #[serde(default)]
    pub banner: Option<Bild>,
    #[serde(default)]
    pub background: Option<Bild>,
    #[serde(default)]
    pub modpack_info: Option<Modpack>,
    #[serde(default)]
    pub settings: ProfilEinstellungen,
    #[serde(flatten)]
    pub weitere: Weitere,
}

impl Profil {
    pub fn neu(name: &str, minecraft: &str, lader: Lader) -> Self {
        Self {
            id: Uuid::new_v4(),
            name: name.into(),
            path: String::new(),
            game_folder: Spielordner::Eigener,
            game_version: minecraft.into(),
            loader: lader,
            loader_version: None,
            created: chrono::Utc::now().timestamp_millis(),
            last_played: None,
            playtime_seconds: 0,
            group: None,
            pinned: false,
            description: None,
            preferred_account_id: None,
            is_standard_version: false,
            client_pack: false,
            disabled_pack_mods: vec![],
            banner: None,
            background: None,
            modpack_info: None,
            settings: Default::default(),
            weitere: Default::default(),
        }
    }

    pub fn wurde_gespielt(&self) -> bool {
        self.last_played.is_some() || self.playtime_seconds > 0
    }

    /// Für Standardprofile gelten Speicher und Java-Argumente der Launcher-Einstellungen.
    pub fn ist_standard(&self) -> bool {
        self.is_standard_version || self.id == STANDARDPROFIL
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Spielordner {
    /// `Profil::path`
    #[default]
    Eigener,
    /// Mit anderen Profilen geteilt; fester Pfad relativ zum Profilordner, z. B. `groups/freunde`.
    Gemeinsamer { path: String },
    /// Vollständiger Pfad außerhalb des Launchers. Nur mit Bestätigung.
    Fremder { path: String },
}

/// Eine im Salami-Pack abgeschaltete Mod.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PackMod {
    pub mod_id: String,
    pub game_version: String,
    pub loader: Lader,
}

/// Banner oder Hintergrund
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Bild {
    pub source: Bildquelle,
    #[serde(flatten)]
    pub weitere: Weitere,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Bildquelle {
    Url {
        url: String,
    },
    RelativePath {
        path: String,
    },
    RelativeProfile {
        path: String,
    },
    AbsolutePath {
        path: String,
    },
    Base64 {
        data: String,
        #[serde(default)]
        mime_type: Option<String>,
    },
    #[serde(untagged)]
    Unbekannt(Weitere),
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Modpack {
    pub source: Herkunft,
    #[serde(default)]
    pub file_hash: Option<String>,
    #[serde(flatten)]
    pub weitere: Weitere,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Herkunft {
    Modrinth {
        project_id: String,
        version_id: String,
    },
    CurseForge {
        #[serde(deserialize_with = "zahl")]
        project_id: u64,
        #[serde(deserialize_with = "zahl")]
        file_id: u64,
    },
    #[serde(untagged)]
    Unbekannt(Weitere),
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct ProfilEinstellungen {
    /// Fehlt: Vorgabe aus den Launcher-Einstellungen.
    #[serde(default)]
    pub memory: Option<Speicher>,
    /// Gilt nur mit `use_custom_java_path`.
    #[serde(default)]
    pub java_path: Option<String>,
    #[serde(default)]
    pub use_custom_java_path: bool,
    #[serde(default)]
    pub resolution: Option<Aufloesung>,
    #[serde(default)]
    pub fullscreen: bool,
    #[serde(default, deserialize_with = "liste")]
    pub extra_game_args: Vec<String>,
    /// Eine Zeile; zerlegen mit `salami_core::argumente::zerlegen`.
    #[serde(default)]
    pub custom_jvm_args: Option<String>,
    /// Mit Punkt ein Server, sonst eine Welt; siehe `salami_core::argumente::Direktstart::lesen`.
    #[serde(default)]
    pub quick_play_path: Option<String>,
    #[serde(flatten)]
    pub weitere: Weitere,
}

/// Arbeitsspeicher in MiB.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Speicher {
    pub min: u32,
    pub max: u32,
}

impl Speicher {
    /// Bringt die Werte auf brauchbare Grenzen; `ram` ist der Arbeitsspeicher des Rechners in MiB.
    pub fn begrenzt(self, ram: Option<u32>) -> Self {
        let max = self.max.clamp(512, ram.unwrap_or(u32::MAX).max(512));
        Self {
            min: self.min.clamp(128, max),
            max,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Aufloesung {
    pub width: u32,
    pub height: u32,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum InhaltArt {
    #[default]
    Mod,
    Ressourcenpaket,
    Shader,
    Datenpaket,
}

/// Mod oder Paket eines Profils.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Inhalt {
    pub id: Uuid,
    #[serde(default)]
    pub kind: InhaltArt,
    pub source: Quelle,
    /// Abweichender Dateiname; siehe [`Inhalt::dateiname`].
    #[serde(default, rename = "file_name_override")]
    pub file_name: Option<String>,
    #[serde(default)]
    pub display_name: Option<String>,
    #[serde(default)]
    pub version: Option<String>,
    #[serde(default, deserialize_with = "liste")]
    pub game_versions: Vec<String>,
    #[serde(default, rename = "associated_loader")]
    pub loader: Option<Lader>,
    #[serde(default = "ja")]
    pub enabled: bool,
    #[serde(default = "ja")]
    pub updates_enabled: bool,
    /// Kennung des Modpacks, aus dem der Eintrag stammt.
    #[serde(default)]
    pub modpack_origin: Option<String>,
    /// Minecraft-Versionen, für die der Spieler den Eintrag trotz fehlender Angabe will.
    #[serde(default, deserialize_with = "liste")]
    pub force_include_versions: Vec<String>,
    #[serde(flatten)]
    pub weitere: Weitere,
}

impl Inhalt {
    pub fn neu(kind: InhaltArt, source: Quelle) -> Self {
        Self {
            id: Uuid::new_v4(),
            kind,
            source,
            file_name: None,
            display_name: None,
            version: None,
            game_versions: vec![],
            loader: None,
            enabled: true,
            updates_enabled: true,
            modpack_origin: None,
            force_include_versions: vec![],
            weitere: Default::default(),
        }
    }

    pub fn dateiname(&self) -> Option<&str> {
        self.file_name.as_deref().or(match &self.source {
            Quelle::Local { file_name, .. }
            | Quelle::Url { file_name, .. }
            | Quelle::Modrinth { file_name, .. }
            | Quelle::CurseForge { file_name, .. } => Some(file_name),
            _ => None,
        })
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Quelle {
    Local {
        file_name: String,
        #[serde(flatten)]
        weitere: Weitere,
    },
    Url {
        url: String,
        file_name: String,
        #[serde(flatten)]
        weitere: Weitere,
    },
    Maven {
        coordinates: String,
        #[serde(default)]
        repository_url: Option<String>,
        #[serde(flatten)]
        weitere: Weitere,
    },
    Embedded {
        name: String,
        #[serde(flatten)]
        weitere: Weitere,
    },
    Modrinth {
        project_id: String,
        version_id: String,
        file_name: String,
        #[serde(default)]
        download_url: Option<String>,
        #[serde(default)]
        file_hash_sha1: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        file_hash_sha512: Option<String>,
        #[serde(flatten)]
        weitere: Weitere,
    },
    CurseForge {
        #[serde(deserialize_with = "zahl")]
        project_id: u64,
        #[serde(deserialize_with = "zahl")]
        file_id: u64,
        file_name: String,
        /// Fehlt, wenn der Autor Downloads außerhalb der Webseite sperrt.
        #[serde(default)]
        download_url: Option<String>,
        #[serde(default)]
        file_hash_sha1: Option<String>,
        #[serde(default)]
        file_fingerprint: Option<u64>,
        #[serde(flatten)]
        weitere: Weitere,
    },
    /// Art oder Form, die diese Fassung nicht kennt; bleibt erhalten.
    #[serde(untagged)]
    Unbekannt(Weitere),
}

/// Ordner, Dateien und Mods, die mehrere Profile teilen.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Gemeinsam {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default = "ja")]
    pub enabled: bool,
    #[serde(default)]
    pub sort_order: i64,
    #[serde(default)]
    pub targets: Vec<Ziel>,
    #[serde(default)]
    pub mods: Vec<GeteilteMod>,
    #[serde(flatten)]
    pub weitere: Weitere,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Ziel {
    pub id: String,
    /// Mit `/` getrennt, relativ zum Spielordner. Bei Mods leer oder ohne Bedeutung.
    #[serde(default)]
    pub path: String,
    #[serde(default = "ja")]
    pub enabled: bool,
    pub kind: ZielArt,
    /// Der echte Ordner liegt hier statt im Launcher. Nur mit Bestätigung.
    #[serde(default)]
    pub external_path: Option<String>,
    #[serde(flatten)]
    pub weitere: Weitere,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ZielArt {
    DirLink,
    FileMerge {
        format: Mischformat,
        #[serde(default = "nur_lokal")]
        local_keys: Vec<String>,
    },
    FileCopy,
    Mods,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mischformat {
    MinecraftOptions,
    PlainKeyValue,
}

/// Schlüssel aus `options.txt`, die normalerweise jedes Profil für sich behält.
pub fn nur_lokal() -> Vec<String> {
    vec!["resourcePacks".into(), "incompatibleResourcePacks".into()]
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GeteilteMod {
    pub id: String,
    pub data: Inhalt,
    /// Je Minecraft-Version eine feste Fassung oder aus.
    #[serde(default)]
    pub version_overrides: BTreeMap<String, Versionswahl>,
    #[serde(default)]
    pub icon_url: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Versionswahl {
    Pin { version_id: String },
    Disabled,
}

fn ja() -> bool {
    true
}

/// `null` zählt als leere Liste.
fn liste<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<String>, D::Error> {
    Ok(Option::deserialize(d)?.unwrap_or_default())
}

#[derive(Deserialize)]
#[serde(untagged)]
enum TextOder<T> {
    Anderes(T),
    Text(String),
}

/// Zahlen standen teils als Text in den Dateien.
fn zahl<'de, D: Deserializer<'de>>(d: D) -> Result<u64, D::Error> {
    match TextOder::deserialize(d)? {
        TextOder::Anderes(z) => Ok(z),
        TextOder::Text(t) => t.trim().parse().map_err(serde::de::Error::custom),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn unbekanntes_bleibt_erhalten() {
        let vorher = json!({
            "id": STANDARDPROFIL, "name": "Ä", "game_version": "1.21.11", "loader": "neoforge",
            "zukunft": {"a": [1]}, "settings": {"neu": 7, "custom_jvm_args": "-Xss2m \"-Da=b c\""},
        });
        let p: Profil = serde_json::from_value(vorher).unwrap();
        assert!(p.ist_standard());
        let nachher = serde_json::to_value(&p).unwrap();
        assert_eq!(nachher["zukunft"], json!({"a": [1]}));
        assert_eq!(nachher["settings"]["neu"], 7);
        assert_eq!(nachher["settings"]["custom_jvm_args"], "-Xss2m \"-Da=b c\"");
        assert_eq!(nachher["loader"], "neoforge");
        assert_eq!(serde_json::from_value::<Profil>(nachher).unwrap(), p);
    }

    #[test]
    fn quellen() {
        let lesen = |v: Value| serde_json::from_value::<Quelle>(v).unwrap();
        let q = lesen(
            json!({"type": "curse_forge", "project_id": "12", "file_id": 3, "file_name": "a.jar", "x": 1}),
        );
        let Quelle::CurseForge {
            project_id,
            weitere,
            ..
        } = &q
        else {
            panic!("{q:?}")
        };
        assert_eq!((*project_id, weitere["x"].as_i64()), (12, Some(1)));
        assert_eq!(serde_json::to_value(&q).unwrap()["type"], "curse_forge");
        let fremd = json!({"type": "gitlab", "pfad": "x"});
        let q = lesen(fremd.clone());
        assert!(matches!(q, Quelle::Unbekannt(_)));
        assert_eq!(serde_json::to_value(&q).unwrap(), fremd);
    }
}
