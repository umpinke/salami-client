//! Einmalige Übernahme des alten Bestands. Nur hier stehen die alten Namen.
//!
//! `app.db` wird kopiert und nur die Kopie gelesen. Alles landet in einer einzigen Transaktion; bricht sie ab,
//! fängt der nächste Versuch von vorne an. Spieldateien bleiben liegen.

use crate::datenbank::{als_json, angabe, aus_json, Daten};
use crate::einstellungen::passendes;
use crate::fehler::text;
use crate::gemeinsam::{self, kennung_pruefen};
use crate::modell::{
    Bild, Gemeinsam, GeteilteMod, Inhalt, InhaltArt, Lader, Modpack, PackMod, Profil,
    ProfilEinstellungen, Quelle, Spielordner, Versionswahl, Weitere, Ziel, STANDARDPROFIL,
};
use crate::ordner::{ist_ordner, vorhanden};
use crate::profile::{inhalte_ersetzen, profil_lesen, profil_speichern, standard_vorlage};
use crate::{jetzt, Datenordner, Ergebnis, Fehler, Text};
use rusqlite::types::ValueRef;
use rusqlite::{params, Connection};
use salami_core::pfade::relativ;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use uuid::Uuid;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Herkunft {
    /// Kein alter Launcher da.
    #[default]
    Nichts,
    Datenbank,
    /// Notfall ohne lesbare Datenbank
    ProfilesJson,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EintragArt {
    Profil,
    Inhalt,
    Gemeinsam,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Uebersprungen {
    pub art: EintragArt,
    pub name: String,
    pub grund: Text,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Bericht {
    pub herkunft: Herkunft,
    /// Namen der übernommenen Profile
    pub profile: Vec<String>,
    pub inhalte: usize,
    pub gemeinsame: usize,
    pub uebersprungen: Vec<Uebersprungen>,
    pub hinweise: Vec<Text>,
    /// Schon gespielte Profile, deren Ordner nicht da ist. Hier fehlen dem Spieler sonst scheinbar Welten.
    #[serde(default)]
    pub vermisst: Vec<Vermisst>,
    /// Sonst war der Bestand nicht ganz lesbar, und der nächste Aufruf versucht es noch einmal.
    pub vollstaendig: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Vermisst {
    pub id: Uuid,
    pub name: String,
    pub gesucht: PathBuf,
}

type Zeile = Map<String, Value>;
type Grund<T> = Result<T, Text>;

#[derive(Default)]
struct Bestand {
    profile: Vec<Zeile>,
    mods: HashMap<String, Vec<Zeile>>,
    pack_aus: HashMap<String, Vec<Zeile>>,
    gemeinsame: Vec<Zeile>,
    ziele: Vec<Zeile>,
    geteilte_mods: Vec<Zeile>,
    zuordnungen: Vec<Zeile>,
}

impl Daten {
    /// Übernimmt den alten Bestand. War das schon erledigt, kommt nur der Bericht von damals; mit `erneut` wird
    /// nachgeholt, was seitdem dazukam. Schon Übernommenes wird nie überschrieben und Gelöschtes nicht wiederbelebt.
    pub fn uebernehmen(&self, erneut: bool) -> Ergebnis<Bericht> {
        if !erneut {
            if let Some(b) = self.uebernahme_bericht()? {
                return Ok(b);
            }
        }
        let mut b = Bericht {
            vollstaendig: true,
            ..Default::default()
        };
        // Erst lesen: Läuft der alte Launcher noch, bleibt auch sein Ordner in Ruhe.
        let bestand = bestand_lesen(&self.ordner, &mut b)?;
        alte_ordner_verschieben(&self.ordner, &mut b);
        self.schreiben(|t| {
            if !erneut {
                if let Some(fertig) = angabe(t, "uebernahme")? {
                    return aus_json(&fertig);
                }
            }
            eintragen(&self.ordner, t, &bestand, &mut b)?;
            if b.vollstaendig {
                t.execute(
                    "INSERT OR REPLACE INTO angabe VALUES ('uebernahme', ?1)",
                    [als_json(&b)?],
                )?;
            }
            Ok(b)
        })
    }

    /// Bericht der erledigten Übernahme.
    pub fn uebernahme_bericht(&self) -> Ergebnis<Option<Bericht>> {
        angabe(&self.db(), "uebernahme")?
            .map(|b| aus_json(&b))
            .transpose()
    }
}

// ---- Lesen ----

fn bestand_lesen(ordner: &Datenordner, b: &mut Bericht) -> Ergebnis<Bestand> {
    let mut db_da = false;
    if vorhanden(&ordner.meta.join("app.db")) {
        db_da = true;
        match aus_datenbank(&ordner.meta, b)? {
            Some(bestand) if !bestand.profile.is_empty() => {
                b.herkunft = Herkunft::Datenbank;
                return Ok(bestand);
            }
            // Leer, und es gibt auch keine Profile aus der Zeit davor.
            Some(bestand) if !vorhanden(&ordner.wurzel.join("profiles.json")) => {
                b.herkunft = Herkunft::Datenbank;
                return Ok(bestand);
            }
            _ => {}
        }
    }
    for name in ["profiles.json", "profiles.json.migrated"] {
        let Ok(bytes) = fs::read(ordner.wurzel.join(name)) else {
            continue;
        };
        let bytes = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&bytes);
        let liste = match serde_json::from_slice(bytes) {
            Ok(Value::Array(l)) => l,
            Ok(Value::Object(mut o)) => match o.remove("profiles") {
                Some(Value::Array(l)) => l,
                _ => continue,
            },
            _ => {
                b.hinweise.push(text(
                    format!("„{name}“ ist beschädigt und wurde nicht gelesen."),
                    format!("“{name}” is damaged and was not read."),
                ));
                continue;
            }
        };
        b.herkunft = Herkunft::ProfilesJson;
        if db_da {
            b.hinweise.push(text(
                format!("Die alte Datenbank enthielt keine lesbaren Profile; der Stand kommt aus „{name}“ und kann älter sein."),
                format!("The old database had no readable profiles; the data comes from “{name}” and may be older."),
            ));
        }
        b.vollstaendig = true;
        return Ok(aus_liste(liste, b));
    }
    if db_da {
        b.vollstaendig = false;
        b.hinweise.push(text(
            "Die alten Profildaten sind nicht lesbar. Deine Spielordner sind noch da.",
            "The old profile data cannot be read. Your game folders are still there.",
        ));
    }
    Ok(Bestand::default())
}

/// Kopiert die Datenbank mit ihren Beidateien, ohne sie zu öffnen. `-shm` baut SQLite selbst neu auf.
fn kopieren(meta: &Path, nach: &Path) -> Ergebnis<()> {
    let dateien = ["app.db", "app.db-wal", "app.db-journal"];
    let stand = || {
        dateien.map(|d| {
            fs::metadata(meta.join(d))
                .ok()
                .map(|m| (m.len(), m.modified().ok()))
        })
    };
    for _ in 0..5 {
        let vorher = stand();
        for (d, da) in dateien.iter().zip(&vorher) {
            let ziel = nach.join(d);
            let _ = fs::remove_file(&ziel);
            if da.is_some() {
                let quelle = meta.join(d);
                match fs::copy(&quelle, &ziel) {
                    Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                        return Err(Fehler::datei(&quelle, e))
                    }
                    _ => {}
                }
            }
        }
        if stand() == vorher {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(300));
    }
    Err(Fehler::AlterLauncherLaeuft)
}

/// `None`, wenn sich gar nichts lesen lässt.
fn aus_datenbank(meta: &Path, b: &mut Bericht) -> Ergebnis<Option<Bestand>> {
    let zwischen = tempfile::Builder::new()
        .prefix(".uebernahme-")
        .tempdir_in(meta)
        .map_err(|e| Fehler::datei(meta, e))?;
    kopieren(meta, zwischen.path())?;
    let Ok(db) = Connection::open(zwischen.path().join("app.db")) else {
        return Ok(None);
    };
    let mut lesen = |tabelle: &str| {
        let mut zeilen = vec![];
        let ergebnis = tabelle_lesen(&db, tabelle, &mut zeilen);
        if ergebnis.is_err() {
            b.vollstaendig = false;
            b.hinweise.push(text(
                format!(
                    "Die alte Datenbank ist beschädigt; aus „{tabelle}“ waren {} Einträge lesbar.",
                    zeilen.len()
                ),
                format!(
                    "The old database is damaged; {} entries of “{tabelle}” were readable.",
                    zeilen.len()
                ),
            ));
        }
        (ergebnis == Ok(true))
            .then_some(())
            .or((!zeilen.is_empty()).then_some(()))?;
        Some(zeilen)
    };
    let Some(profile) = lesen("profiles") else {
        return Ok(None);
    };
    let mut hole = |t: &str| lesen(t).unwrap_or_default();
    Ok(Some(Bestand {
        profile,
        mods: je_profil(hole("profile_mods")),
        pack_aus: je_profil(hole("profile_disabled_norisk_mods")),
        gemeinsame: hole("sync_packs"),
        ziele: hole("sync_pack_targets"),
        geteilte_mods: hole("sync_pack_mods"),
        zuordnungen: hole("profile_sync_packs"),
    }))
}

/// Liest alle Spalten, die es gibt. `Ok(false)`: Die Tabelle fehlt. Bei einem Schaden bleibt, was bis dahin kam.
fn tabelle_lesen(db: &Connection, name: &str, raus: &mut Vec<Zeile>) -> rusqlite::Result<bool> {
    let da: bool = db.query_row(
        "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1)",
        [name],
        |z| z.get(0),
    )?;
    if !da {
        return Ok(false);
    }
    let mut abfrage = db.prepare(&format!("SELECT * FROM {name}"))?;
    let spalten: Vec<String> = abfrage
        .column_names()
        .iter()
        .map(|s| s.to_string())
        .collect();
    let mut zeilen = abfrage.query([])?;
    while let Some(z) = zeilen.next()? {
        let mut zeile = Zeile::new();
        for (i, spalte) in spalten.iter().enumerate() {
            let wert = match z.get_ref(i)? {
                ValueRef::Null => continue,
                ValueRef::Integer(n) => json!(n),
                ValueRef::Real(n) => json!(n),
                ValueRef::Text(t) | ValueRef::Blob(t) => json!(String::from_utf8_lossy(t)),
            };
            zeile.insert(spalte.clone(), wert);
        }
        raus.push(zeile);
    }
    let platz = |z: &Zeile| {
        ["ordinal", "sort_order"]
            .iter()
            .find_map(|s| z.get(*s)?.as_i64())
    };
    raus.sort_by_key(platz);
    Ok(true)
}

fn je_profil(zeilen: Vec<Zeile>) -> HashMap<String, Vec<Zeile>> {
    let mut raus: HashMap<_, Vec<_>> = HashMap::new();
    for z in zeilen {
        raus.entry(wort(&z, "profile_id").unwrap_or_default())
            .or_default()
            .push(z);
    }
    raus
}

/// Bringt die Einträge aus `profiles.json` in die Form der Tabellen.
fn aus_liste(liste: Vec<Value>, b: &mut Bericht) -> Bestand {
    let mut raus = Bestand::default();
    let objekte = |v: Option<Value>| match v {
        Some(Value::Array(l)) => l
            .into_iter()
            .filter_map(|v| match v {
                Value::Object(o) => Some(o),
                _ => None,
            })
            .collect(),
        _ => vec![],
    };
    for eintrag in liste {
        let Value::Object(mut p) = eintrag else {
            b.uebersprungen.push(Uebersprungen {
                art: EintragArt::Profil,
                name: "?".into(),
                grund: text("Der Eintrag ist beschädigt.", "The entry is damaged."),
            });
            continue;
        };
        let id = wort(&p, "id").unwrap_or_default();
        if let Some(g) = p.remove("group") {
            p.insert("group_name".into(), g);
        }
        raus.mods.insert(id.clone(), objekte(p.remove("mods")));
        raus.pack_aus.insert(
            id.clone(),
            objekte(p.remove("disabled_norisk_mods_detailed")),
        );
        if let Some(Value::Array(packs)) = p.remove("sync_pack_ids") {
            for (i, pack) in packs.into_iter().enumerate() {
                raus.zuordnungen.push(Map::from_iter([
                    ("profile_id".into(), json!(id)),
                    ("pack_id".into(), pack),
                    ("ordinal".into(), json!(i)),
                ]));
            }
        }
        raus.profile.push(p);
    }
    raus
}

// ---- Alte Ordner ----

/// `noriskclient/new` und `/legacy` ziehen nach `salamiclient/`, wo der Platz frei ist. Alles andere bleibt.
/// Es wird nur umbenannt.
fn alte_ordner_verschieben(ordner: &Datenordner, b: &mut Bericht) {
    let (alt, neu) = (
        ordner.profile.join("noriskclient"),
        ordner.profile.join("salamiclient"),
    );
    for name in ["new", "legacy"] {
        let (von, nach) = (alt.join(name), neu.join(name));
        if !vorhanden(&von) {
            continue;
        }
        // Hinter einer Verknüpfung gehört der Ordner nicht dem Launcher.
        let umgezogen = ist_ordner(&alt)
            && (!vorhanden(&neu) || ist_ordner(&neu))
            && !vorhanden(&nach)
            && fs::create_dir_all(&neu).is_ok()
            && fs::rename(&von, &nach).is_ok();
        if !umgezogen {
            b.hinweise.push(text(
                format!("Der alte Ordner „noriskclient/{name}“ bleibt, wo er ist, weil der neue Platz schon belegt oder nicht zugänglich ist."),
                format!("The old folder “noriskclient/{name}” stays where it is because the new place is taken or not accessible."),
            ));
        }
    }
    // Gelingt nur, wenn nichts übrig ist.
    let _ = fs::remove_dir(&alt);
}

// ---- Umwandeln ----

fn wort(z: &Zeile, feld: &str) -> Option<String> {
    match z.get(feld)? {
        Value::String(s) if !s.trim().is_empty() => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn ja(z: &Zeile, feld: &str, sonst: bool) -> bool {
    match z.get(feld) {
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64() != Some(0.0),
        _ => sonst,
    }
}

/// JSON steht in der Datenbank als Text, in `profiles.json` direkt. `Err`, wenn der Text kaputt ist.
fn teil(z: &Zeile, feld: &str) -> Result<Option<Value>, ()> {
    let wert = match z.get(feld) {
        Some(Value::String(s)) if s.trim().is_empty() => return Ok(None),
        Some(Value::String(s)) => serde_json::from_str(s).map_err(|_| ())?,
        Some(v) => v.clone(),
        None => return Ok(None),
    };
    Ok((!wert.is_null()).then_some(wert))
}

fn teil_als<T: DeserializeOwned>(z: &Zeile, feld: &str) -> Result<Option<T>, ()> {
    teil(z, feld)?
        .map(|v| serde_json::from_value(v).map_err(|_| ()))
        .transpose()
}

/// Nanosekunden aus der Datenbank oder RFC 3339 aus `profiles.json`, in Millisekunden.
fn zeit(z: &Zeile, feld: &str) -> Option<i64> {
    match z.get(feld)? {
        Value::Number(n) => Some(n.as_i64()? / 1_000_000),
        Value::String(s) => Some(
            chrono::DateTime::parse_from_rfc3339(s)
                .ok()?
                .timestamp_millis(),
        ),
        _ => None,
    }
}

/// Hebt übrige Spalten und den Inhalt von `extra` auf. Namen, die heute etwas anderes heißen, bekommen `alt_`.
fn rest(z: &Zeile, bekannt: &[&str], eigene: Value, hinweis: &mut bool) -> Weitere {
    let extra = match teil(z, "extra") {
        Ok(Some(Value::Object(o))) => o,
        Ok(None) => Map::new(),
        _ => {
            *hinweis = true;
            Map::from_iter([("extra_unlesbar".into(), z["extra"].clone())])
        }
    };
    let spalten = z
        .iter()
        .filter(|(k, _)| *k != "extra" && !bekannt.contains(&k.as_str()))
        .map(|(k, v)| {
            let v = match v {
                Value::String(s) if s.starts_with(['{', '[']) => {
                    serde_json::from_str(s).unwrap_or_else(|_| v.clone())
                }
                _ => v.clone(),
            };
            (k.clone(), v)
        });
    extra
        .into_iter()
        .chain(spalten)
        .map(|(k, v)| {
            let belegt = eigene.get(&k).is_some();
            (if belegt { format!("alt_{k}") } else { k }, v)
        })
        .collect()
}

const PROFILSPALTEN: &[&str] = &[
    "id",
    "name",
    "path",
    "game_version",
    "loader",
    "loader_version",
    "created",
    "last_played",
    "state",
    "selected_norisk_pack_id",
    "group_name",
    "use_shared_minecraft_folder",
    "is_standard_version",
    "description",
    "preferred_account_id",
    "playtime_seconds",
    "settings",
    "banner",
    "background",
    "modpack_info",
    "updated_at",
];

struct NeuesProfil {
    profil: Profil,
    /// Teile, die nicht lesbar waren und jetzt die Vorgabe haben.
    verloren: Vec<&'static str>,
}

fn profil_aus(ordner: &Datenordner, z: &Zeile, pack_aus: &[Zeile]) -> Grund<NeuesProfil> {
    let id = wort(z, "id")
        .and_then(|i| Uuid::parse_str(&i).ok())
        .ok_or_else(|| text("Die Kennung ist ungültig.", "The ID is invalid."))?;
    let version = wort(z, "game_version").ok_or_else(|| {
        text(
            "Die Minecraft-Version fehlt.",
            "The Minecraft version is missing.",
        )
    })?;
    let loader = wort(z, "loader").unwrap_or_default();
    let loader: Lader = loader.parse().map_err(|_| {
        text(
            format!("Der Modloader „{loader}“ ist unbekannt."),
            format!("The mod loader “{loader}” is unknown."),
        )
    })?;
    let mut p = Profil::neu(
        &wort(z, "name").unwrap_or("Profil".into()),
        &version,
        loader,
    );
    let mut verloren = vec![];
    p.id = id;
    p.created = zeit(z, "created").unwrap_or_else(jetzt);
    p.last_played = zeit(z, "last_played");
    p.playtime_seconds = z
        .get("playtime_seconds")
        .and_then(Value::as_u64)
        .unwrap_or(0);
    p.group = wort(z, "group_name");
    p.description = wort(z, "description");
    p.preferred_account_id = wort(z, "preferred_account_id");
    p.is_standard_version = ja(z, "is_standard_version", false) || id == STANDARDPROFIL;
    // Auch alte Pack-Kennungen gelten als Salami-Pack.
    p.client_pack = wort(z, "selected_norisk_pack_id").is_some();
    for m in pack_aus {
        let loader = wort(m, "loader").and_then(|l| l.parse().ok());
        let (Some(mod_id), Some(game_version), Some(loader)) =
            (wort(m, "mod_id"), wort(m, "game_version"), loader)
        else {
            continue;
        };
        let m = PackMod {
            mod_id,
            game_version,
            loader,
        };
        if !p.disabled_pack_mods.contains(&m) {
            p.disabled_pack_mods.push(m);
        }
    }
    let mut bild = |feld| {
        teil_als::<Bild>(z, feld).unwrap_or_else(|()| {
            verloren.push(feld);
            None
        })
    };
    (p.banner, p.background) = (bild("banner"), bild("background"));
    p.modpack_info = teil_als::<Modpack>(z, "modpack_info").unwrap_or_else(|()| {
        verloren.push("modpack_info");
        None
    });

    let einstellungen = match teil(z, "settings") {
        Ok(Some(Value::Object(o))) => o,
        Ok(None) => Map::new(),
        _ => {
            verloren.push("settings");
            Map::new()
        }
    };
    let sauber = passendes(&einstellungen, &|v| {
        ProfilEinstellungen::deserialize(Value::Object(v.clone())).is_ok()
    });
    if einstellungen
        .iter()
        .any(|(k, v)| !v.is_null() && sauber.get(k) != Some(v))
    {
        verloren.push("settings");
    }
    p.settings = serde_json::from_value(Value::Object(sauber)).unwrap_or_default();
    p.loader_version = loader_version(z, &mut p);
    if p.ist_standard() {
        // Galten dort nie, sondern die Werte der Launcher-Einstellungen.
        let e = &mut p.settings;
        for (name, wert) in [
            ("alt_memory", e.memory.take().map(|m| json!(m))),
            (
                "alt_custom_jvm_args",
                e.custom_jvm_args.take().map(|a| json!(a)),
            ),
        ] {
            e.weitere.extend(wert.map(|w| (name.into(), w)));
        }
    }

    let mut extra_kaputt = false;
    p.weitere = rest(
        z,
        PROFILSPALTEN,
        serde_json::to_value(&p).unwrap_or_default(),
        &mut extra_kaputt,
    );
    if extra_kaputt {
        verloren.push("extra");
    }
    ordner_setzen(ordner, z, &mut p)?;
    Ok(NeuesProfil {
        profil: p,
        verloren,
    })
}

/// Eine Wahl des Spielers gilt fest. Sonst bestimmt das Salami-Pack, und `loader_version` war nur ein Vorschlag.
fn loader_version(z: &Zeile, p: &mut Profil) -> Option<String> {
    let e = &mut p.settings.weitere;
    let eigene = ja(e, "use_overwrite_loader_version", false);
    let je_loader = e
        .get("overwrite_loader_versions")
        .and_then(Value::as_object)
        .filter(|l| !l.is_empty());
    let wahl = match je_loader {
        Some(l) => wort(l, p.loader.als_text()),
        None => wort(e, "overwrite_loader_version"),
    };
    e.remove("use_overwrite_loader_version");
    e.remove("overwrite_loader_version");
    if p.loader == Lader::Vanilla {
        return None;
    }
    let vom_pack = p.client_pack && p.modpack_info.is_none();
    wahl.filter(|_| eigene)
        .or_else(|| wort(z, "loader_version").filter(|_| !vom_pack))
}

/// `noriskclient/…`: der alte Ordner, falls er noch da ist, sonst derselbe Rest unter `salamiclient/`.
fn heutiger_pfad(ordner: &Datenordner, pfad: String) -> String {
    match pfad.strip_prefix("noriskclient/") {
        Some(rest) if !vorhanden(&ordner.profile.join(&pfad)) => format!("salamiclient/{rest}"),
        _ => pfad,
    }
}

fn ordner_setzen(ordner: &Datenordner, z: &Zeile, p: &mut Profil) -> Grund<()> {
    let roh = wort(z, "path").ok_or_else(|| text("Der Ordner fehlt.", "The folder is missing."))?;
    let innen = Path::new(&roh)
        .strip_prefix(&ordner.profile)
        .map_or(roh.clone(), |r| r.to_string_lossy().into_owned());
    if Path::new(&innen).is_absolute() {
        p.game_folder = Spielordner::Fremder { path: innen };
    } else {
        let pfad = if cfg!(windows) {
            innen.replace('\\', "/")
        } else {
            innen
        };
        relativ(&pfad).map_err(|_| {
            text(
                format!("Der Ordner „{pfad}“ ist ungültig."),
                format!("The folder “{pfad}” is invalid."),
            )
        })?;
        p.path = heutiger_pfad(ordner, pfad);
    }
    let geteilt = ja(z, "use_shared_minecraft_folder", false);
    if let Some(path) = p
        .group
        .as_deref()
        .filter(|_| geteilt)
        .and_then(|g| gruppenordner(ordner, g, &p.game_version))
    {
        p.game_folder = Spielordner::Gemeinsamer { path };
    }
    Ok(())
}

fn standardordner(ordner: &Datenordner) -> String {
    let neu = standard_vorlage().path;
    if vorhanden(&ordner.profile.join(&neu)) {
        return neu;
    }
    heutiger_pfad(ordner, neu.replace("salamiclient", "noriskclient"))
}

/// Der geteilte Ordner einer Gruppe; `None`: jedes Profil hat seinen eigenen.
fn gruppenordner(ordner: &Datenordner, gruppe: &str, version: &str) -> Option<String> {
    let klein = gruppe.to_lowercase();
    match klein.as_str() {
        "server" | "modpacks" => return None,
        "nrc" | "noriskclient" | "norisk client" => {
            let art = if vor_1_13(version) { "legacy" } else { "new" };
            let neu = format!("salamiclient/{art}");
            // Konnte der Ordner nicht umziehen, liegen die Welten noch am alten Ort.
            return Some(if vorhanden(&ordner.profile.join(&neu)) {
                neu
            } else {
                heutiger_pfad(ordner, format!("noriskclient/{art}"))
            });
        }
        _ => {}
    }
    let name = bereinigt(&klein)?;
    let gruppen = ordner.profile.join("groups");
    if vorhanden(&gruppen.join(&name)) {
        return Some(format!("groups/{name}"));
    }
    // Notlösung für Ordner, die von Hand oder auf einem anderen System anders geschrieben wurden.
    let anders = fs::read_dir(&gruppen)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| e.file_name().into_string().ok())
        .find(|n| n.to_lowercase() == name);
    Some(format!("groups/{}", anders.unwrap_or(name)))
}

/// Bildet Gruppenordner genau wie der alte Launcher; nicht mit `ordnername` für neue Profile verwechseln.
fn bereinigt(name: &str) -> Option<String> {
    let mut n: String = name
        .chars()
        .filter(|c| !c.is_control() && !"/?<>\\:*|\"".contains(*c))
        .collect();
    let stamm = n.split('.').next().unwrap_or("");
    let geraet = matches!(stamm, "con" | "prn" | "aux" | "nul")
        || ["com", "lpt"].iter().any(|g| {
            stamm
                .strip_prefix(g)
                .is_some_and(|r| r.len() == 1 && r.as_bytes()[0].is_ascii_digit())
        });
    if geraet {
        return None;
    }
    n.truncate(n.trim_end_matches(['.', ' ']).len());
    n.truncate(n.floor_char_boundary(255));
    (!n.is_empty()).then_some(n)
}

/// Ab 1.13 ist das Format der Einstellungen anders. Snapshots und 26.x zählen als neu.
fn vor_1_13(version: &str) -> bool {
    let mut teile = version.split(|c: char| !c.is_ascii_digit());
    let mut zahl = || teile.next().and_then(|t| t.parse::<u32>().ok());
    zahl() == Some(1) && zahl().is_some_and(|z| z < 13)
}

const MODSPALTEN: &[&str] = &[
    "profile_id",
    "id",
    "ordinal",
    "source",
    "source_type",
    "project_id",
    "version_id",
    "file_name",
    "enabled",
    "display_name",
    "version",
    "game_versions",
    "file_name_override",
    "associated_loader",
    "modpack_origin",
    "updates_enabled",
    "force_include_versions",
];

fn inhalt_aus(z: &Zeile) -> Grund<Inhalt> {
    let kaputt = || {
        text(
            "Die Herkunft der Mod ist nicht lesbar. Die Datei liegt noch im Mod-Ordner.",
            "The source of this mod is not readable. The file is still in the mods folder.",
        )
    };
    let quelle: Quelle = teil_als(z, "source").ok().flatten().ok_or_else(kaputt)?;
    let mut i = Inhalt::neu(InhaltArt::Mod, quelle);
    if let Some(id) = wort(z, "id").and_then(|i| Uuid::parse_str(&i).ok()) {
        i.id = id;
    }
    i.file_name = wort(z, "file_name_override").or_else(|| {
        let name = wort(z, "file_name")?;
        (i.dateiname() != Some(&name)).then_some(name)
    });
    i.display_name = wort(z, "display_name");
    i.version = wort(z, "version");
    i.game_versions = teil_als(z, "game_versions")
        .ok()
        .flatten()
        .unwrap_or_default();
    i.loader = wort(z, "associated_loader").and_then(|l| l.parse().ok());
    i.enabled = ja(z, "enabled", true);
    i.updates_enabled = ja(z, "updates_enabled", true);
    i.modpack_origin = wort(z, "modpack_origin");
    i.force_include_versions = teil_als(z, "force_include_versions")
        .ok()
        .flatten()
        .unwrap_or_default();
    let eigene = serde_json::to_value(&i).unwrap_or_default();
    i.weitere = rest(z, MODSPALTEN, eigene, &mut false);
    Ok(i)
}

fn gemeinsam_aus(z: &Zeile, bestand: &Bestand, b: &mut Bericht) -> Grund<Gemeinsam> {
    let id = wort(z, "id").unwrap_or_default();
    kennung_pruefen(&id).map_err(|_| text("Die Kennung ist ungültig.", "The ID is invalid."))?;
    let name = wort(z, "name").unwrap_or_else(|| id.clone());
    let mut auslassen = |was: String| {
        b.uebersprungen.push(Uebersprungen {
            art: EintragArt::Gemeinsam,
            name: format!("{name}: {was}"),
            grund: text("Der Eintrag ist beschädigt.", "The entry is damaged."),
        });
    };
    let gehoert = |t: &&Zeile| wort(t, "pack_id").as_ref() == Some(&id);
    let mut targets = vec![];
    for t in bestand.ziele.iter().filter(gehoert) {
        let path = wort(t, "path").unwrap_or_default();
        match (wort(t, "id"), teil_als(t, "kind")) {
            (Some(id), Ok(Some(kind))) => targets.push(Ziel {
                id,
                path,
                enabled: ja(t, "enabled", true),
                kind,
                external_path: wort(t, "external_path"),
                weitere: Default::default(),
            }),
            _ => auslassen(path),
        }
    }
    let mut mods = vec![];
    for m in bestand.geteilte_mods.iter().filter(gehoert) {
        let mod_id = wort(m, "mod_id").unwrap_or_default();
        let data = match teil(m, "data") {
            Ok(Some(Value::Object(o))) => inhalt_aus(&o).ok(),
            _ => None,
        };
        let Some(data) = data else {
            auslassen(mod_id);
            continue;
        };
        let wahl: Map<String, Value> = teil_als(m, "version_overrides")
            .ok()
            .flatten()
            .unwrap_or_default();
        mods.push(GeteilteMod {
            id: mod_id,
            data,
            version_overrides: wahl
                .into_iter()
                .filter_map(|(k, v)| Some((k, serde_json::from_value::<Versionswahl>(v).ok()?)))
                .collect(),
            icon_url: wort(m, "icon_url"),
        });
    }
    Ok(Gemeinsam {
        description: wort(z, "description"),
        enabled: ja(z, "enabled", true),
        sort_order: z.get("sort_order").and_then(Value::as_i64).unwrap_or(0),
        weitere: z
            .iter()
            .filter(|(k, _)| ["icon", "created", "updated"].contains(&k.as_str()))
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect(),
        id,
        name,
        targets,
        mods,
    })
}

// ---- Eintragen ----

fn eintragen(
    ordner: &Datenordner,
    db: &Connection,
    bestand: &Bestand,
    b: &mut Bericht,
) -> Ergebnis<()> {
    // Merkt sich, was je übernommen wurde; `false`, wenn es das schon war.
    let neu = |art: &str, id: &str| -> Ergebnis<bool> {
        Ok(db.execute(
            "INSERT OR IGNORE INTO uebernommen VALUES (?1, ?2)",
            [art, id],
        )? > 0)
    };
    let schon = || text("Schon übernommen.", "Already imported.");
    for z in &bestand.gemeinsame {
        let name = wort(z, "name")
            .or_else(|| wort(z, "id"))
            .unwrap_or("?".into());
        let grund = match gemeinsam_aus(z, bestand, b) {
            Ok(g) if neu("gemeinsam", &g.id)? => {
                gemeinsam::speichern(db, &g)?;
                b.gemeinsame += 1;
                continue;
            }
            Ok(_) => schon(),
            Err(grund) => grund,
        };
        b.uebersprungen.push(Uebersprungen {
            art: EintragArt::Gemeinsam,
            name,
            grund,
        });
    }
    for z in &bestand.profile {
        let id = wort(z, "id").unwrap_or_default();
        let name = wort(z, "name").unwrap_or("?".into());
        let leer = vec![];
        let pack_aus = bestand.pack_aus.get(&id).unwrap_or(&leer);
        let auslassen = |b: &mut Bericht, grund| {
            b.uebersprungen.push(Uebersprungen {
                art: EintragArt::Profil,
                name: name.clone(),
                grund,
            });
        };
        let NeuesProfil { profil, verloren } = match profil_aus(ordner, z, pack_aus) {
            Ok(p) => p,
            Err(grund) => {
                auslassen(b, grund);
                continue;
            }
        };
        let schon_da = !matches!(profil_lesen(db, profil.id), Err(Fehler::ProfilFehlt));
        if !neu("profil", &profil.id.to_string())? || schon_da {
            auslassen(b, schon());
            continue;
        }
        profil_speichern(db, &profil)?;
        if !verloren.is_empty() {
            let teile = verloren.join(", ");
            b.hinweise.push(text(
                format!(
                    "Bei „{name}“ waren Angaben nicht lesbar und haben jetzt die Vorgabe: {teile}."
                ),
                format!("Some values of “{name}” were not readable and were reset: {teile}."),
            ));
        }
        let mut inhalte: Vec<Inhalt> = vec![];
        for m in bestand.mods.get(&id).unwrap_or(&leer) {
            match inhalt_aus(m) {
                Ok(mut i) => {
                    if inhalte.iter().any(|a| a.id == i.id) {
                        i.id = Uuid::new_v4();
                    }
                    inhalte.push(i);
                }
                Err(grund) => {
                    let m = ["display_name", "file_name", "id"]
                        .iter()
                        .find_map(|f| wort(m, f));
                    b.uebersprungen.push(Uebersprungen {
                        art: EintragArt::Inhalt,
                        name: format!("{name}: {}", m.unwrap_or("?".into())),
                        grund,
                    });
                }
            }
        }
        inhalte_ersetzen(db, profil.id, &inhalte)?;
        b.inhalte += inhalte.len();
        for v in &bestand.zuordnungen {
            if wort(v, "profile_id").as_ref() != Some(&id) {
                continue;
            }
            db.execute(
                "INSERT OR IGNORE INTO zuordnung SELECT ?1, id, ?3 FROM gemeinsam WHERE id = ?2",
                params![
                    profil.id.to_string(),
                    wort(v, "pack_id"),
                    v.get("ordinal").and_then(Value::as_i64).unwrap_or(0)
                ],
            )?;
        }
        if let Some(gesucht) = ordner.vermisst(&profil) {
            b.vermisst.push(Vermisst {
                id: profil.id,
                name: profil.name.clone(),
                gesucht,
            });
        }
        b.profile.push(profil.name);
    }
    // Es kommt aus einer mitgelieferten Liste und steht nicht immer im alten Bestand.
    if b.vollstaendig && matches!(profil_lesen(db, STANDARDPROFIL), Err(Fehler::ProfilFehlt)) {
        let mut p = standard_vorlage();
        p.path = standardordner(ordner);
        profil_speichern(db, &p)?;
    }
    Ok(())
}
