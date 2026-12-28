use crate::integrations::curseforge::CURSEFORGE_FINGERPRINT_BATCH;
use crate::integrations::mod_lookup::MODRINTH_HASH_BATCH;
use log::warn;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

const MAX_LISTED_EXECUTABLE_FILES: usize = 40;

const SCRIPT_EXTENSIONS: &[&str] = &["js", "zs", "groovy", "lua", "py", "rhai", "kts", "ts", "mjs", "cjs", "ktx", "gvy", "gy", "gsh", "clj", "rb"];

const NATIVE_EXTENSIONS: &[&str] = &[
    "exe", "bat", "cmd", "com", "scr", "msi", "ps1", "psm1", "vbs", "vbe", "wsf", "wsh",
    "jse", "hta", "lnk", "url", "reg", "cpl", "msc", "pif", "scf", "sh", "bash", "command", "dll",
    "so", "dylib", "app", "jar", "jnlp", "desktop", "appimage",
    // Salami: Java-Code ohne .jar – alte Forge-Versionen laden Ordner unter `mods/` mit losen
    // .class-Dateien als Mod, LiteLoader lädt .litemod
    "class", "litemod", "jmod",
];

/// Salami: Weitere Wege zu Java-Code, die nicht an der Endung zu erkennen sind. `lower` ist der
/// kanonische Pfad unterhalb des Spielordners.
/// - `mods/…/mod_list.json`: Forge bis 1.12 lädt die dort genannten Dateien, egal wo sie liegen und
///   wie sie heißen.
/// - `coremods/*.zip`: eigener Code-Ordner sehr alter Forge-Versionen (.zip unter `mods/` wird
///   stattdessen per Hash geprüft).
fn is_loader_side_door(lower: &str) -> bool {
    let plain = without_disabled(lower);
    (plain.starts_with("mods/") && plain.ends_with("/mod_list.json"))
        || (plain.starts_with("coremods/") && plain.ends_with(".zip"))
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum UnknownReason {
    NoHash,
    NotOnPlatform,
    BundledFile,
    LocalSource,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct UnknownContent {
    pub name: String,
    pub reason: UnknownReason,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProvenanceReport {
    pub verified_count: usize,
    pub unknown: Vec<UnknownContent>,
    pub incomplete: bool,
}

impl ProvenanceReport {
    pub fn push_unknown(&mut self, name: impl Into<String>, reason: UnknownReason) {
        self.unknown.push(UnknownContent {
            name: name.into(),
            reason,
        });
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct ExecutableContentReport {
    pub scripts: Vec<String>,
    pub natives: Vec<String>,
    pub script_count: usize,
    pub native_count: usize,
    pub truncated: bool,
}

impl ExecutableContentReport {
    /// Salami: zweiten Bericht (z. B. Manifest-Downloads) hinzunehmen.
    pub fn merge(&mut self, other: ExecutableContentReport) {
        self.script_count += other.script_count;
        self.native_count += other.native_count;
        self.truncated |= other.truncated;
        self.scripts.extend(other.scripts);
        self.natives.extend(other.natives);
        if self.scripts.len() > MAX_LISTED_EXECUTABLE_FILES || self.natives.len() > MAX_LISTED_EXECUTABLE_FILES {
            self.truncated = true;
        }
        self.scripts.truncate(MAX_LISTED_EXECUTABLE_FILES);
        self.natives.truncate(MAX_LISTED_EXECUTABLE_FILES);
    }
}

/// Programm, Skriptdatei des Betriebssystems, Verknüpfung oder Java-Archiv (auch abgeschaltet)?
pub fn is_program_file(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    without_disabled(&lower)
        .rsplit_once('.')
        .is_some_and(|(_, extension)| NATIVE_EXTENSIONS.contains(&extension))
}

/// Salami: Name ohne (auch mehrfaches) `.disabled` – abgeschaltete Dateien lassen sich später mit
/// einem Klick einschalten und werden deshalb genauso geprüft.
pub fn without_disabled(lower: &str) -> &str {
    let mut name = lower;
    while let Some(rest) = name.strip_suffix(".disabled") {
        name = rest;
    }
    name
}

pub fn classify_executable_entries<I>(names: I, override_prefixes: &[&str]) -> ExecutableContentReport
where
    I: IntoIterator<Item = String>,
{
    let lowered_prefixes: Vec<String> = override_prefixes
        .iter()
        .map(|prefix| prefix.to_ascii_lowercase())
        .collect();

    let mut report = ExecutableContentReport::default();

    for name in names {
        // Salami: nur `/` am Ende ist ein Ordner – genau wie beim Entpacken. Einen Namen mit `\` am
        // Ende legt der Entpacker als Datei an, er muss also auch geprüft werden.
        if name.ends_with('/') {
            continue;
        }
        // Salami: dieselben Pfadregeln wie beim Entpacken – was dort abgelehnt wird, landet nie
        // auf der Platte; alles andere wird unter genau diesem Namen geprüft.
        let Some(lower) = crate::utils::import_safety::canonical_pack_key(&name) else {
            continue;
        };
        let Some(prefix) = lowered_prefixes
            .iter()
            .find(|prefix| lower.starts_with(prefix.as_str()))
        else {
            continue;
        };

        if is_loader_side_door(&lower[prefix.len()..]) {
            report.natives.push(name);
            continue;
        }

        let Some(extension) = without_disabled(&lower).rsplit_once('.').map(|(_, ext)| ext) else {
            continue;
        };
        let in_mods_dir = lower.starts_with(&format!("{}mods/", prefix));

        if NATIVE_EXTENSIONS.contains(&extension) {
            if extension == "jar" && in_mods_dir {
                continue;
            }
            report.natives.push(name);
        } else if SCRIPT_EXTENSIONS.contains(&extension) {
            report.scripts.push(name);
        }
    }

    report.scripts.sort();
    report.natives.sort();
    report.script_count = report.scripts.len();
    report.native_count = report.natives.len();

    if report.scripts.len() > MAX_LISTED_EXECUTABLE_FILES {
        report.scripts.truncate(MAX_LISTED_EXECUTABLE_FILES);
        report.truncated = true;
    }
    if report.natives.len() > MAX_LISTED_EXECUTABLE_FILES {
        report.natives.truncate(MAX_LISTED_EXECUTABLE_FILES);
        report.truncated = true;
    }

    report
}

pub async fn classify_by_modrinth_hash(
    items: Vec<(String, String)>,
    unknown_reason: UnknownReason,
    report: &mut ProvenanceReport,
) {
    if items.is_empty() {
        return;
    }

    for chunk in items.chunks(MODRINTH_HASH_BATCH) {
        let hashes: Vec<String> = chunk.iter().map(|(_, hash)| hash.clone()).collect();
        match crate::integrations::modrinth::get_versions_by_hashes(hashes, "sha1").await {
            Ok(found) => {
                let known: HashSet<String> = found.keys().map(|k| k.to_lowercase()).collect();
                for (name, hash) in chunk {
                    if known.contains(hash) {
                        report.verified_count += 1;
                    } else {
                        report.push_unknown(name.clone(), unknown_reason);
                    }
                }
            }
            Err(e) => {
                warn!("Modrinth provenance lookup failed: {}", e);
                report.incomplete = true;
            }
        }
    }
}

/// Salami: Warum ein CurseForge-Eintrag nicht als geprüft gilt (`None` = geprüft). Der Fingerabdruck hat
/// nur 32 Bit und lässt sich nachbauen – er beweist allein nichts. Das Pack muss eine SHA1 nennen (gegen
/// die auch der Download geprüft wird), und CurseForge muss genau diese SHA1 zum Fingerabdruck kennen.
/// `platform`: SHA1-Summen von CurseForge zu diesem Fingerabdruck, `None` = dort unbekannt.
fn curseforge_doubt(platform: Option<&[String]>, claimed: Option<&str>) -> Option<UnknownReason> {
    let Some(platform) = platform else {
        return Some(UnknownReason::NotOnPlatform);
    };
    let Some(claimed) = claimed.map(str::trim).filter(|sha1| !sha1.is_empty()) else {
        return Some(UnknownReason::NoHash);
    };
    let known = platform.iter().any(|real| real.eq_ignore_ascii_case(claimed));
    (!known).then_some(UnknownReason::NotOnPlatform)
}

pub async fn classify_by_curseforge_fingerprint(
    items: Vec<(String, u64, Option<String>)>,
    report: &mut ProvenanceReport,
) {
    if items.is_empty() {
        return;
    }

    for chunk in items.chunks(CURSEFORGE_FINGERPRINT_BATCH) {
        let prints: Vec<u64> = chunk.iter().map(|(_, print, _)| *print).collect();
        match crate::integrations::curseforge::fingerprints_known(prints).await {
            Ok(known) => {
                for (name, print, sha1) in chunk {
                    match curseforge_doubt(known.get(print).map(Vec::as_slice), sha1.as_deref()) {
                        None => report.verified_count += 1,
                        Some(reason) => report.push_unknown(name.clone(), reason),
                    }
                }
            }
            Err(e) => {
                warn!("CurseForge provenance lookup failed: {}", e);
                report.incomplete = true;
            }
        }
    }
}

#[cfg(test)]
mod hidden_content_tests {
    use super::*;

    fn natives(names: &[&str]) -> usize {
        classify_executable_entries(names.iter().map(|n| n.to_string()), &["overrides/"]).native_count
    }

    #[test]
    fn tricks_with_names_are_still_reported() {
        assert_eq!(natives(&["overrides/custom_mods/evil.jar\\"]), 1);
        assert_eq!(natives(&["overrides/custom_mods/evil.jar.disabled"]), 1);
        assert_eq!(natives(&["overrides/java.exe.disabled.DISABLED"]), 1);
        assert_eq!(natives(&["overrides/config/", "overrides/config/a.toml", "overrides/mods/a.jar"]), 0);
        let scripts = classify_executable_entries(["overrides/kubejs/server_scripts/a.ts".to_string()], &["overrides/"]);
        assert_eq!(scripts.script_count, 1);
        assert!(is_program_file("start.BAT.disabled") && !is_program_file("options.txt"));
    }

    #[test]
    fn code_without_a_jar_is_reported() {
        for name in [
            "overrides/mods/x/Evil.class",
            "overrides/Mods/evil.jar/Evil.CLASS",
            "overrides/mods/Evil.class.disabled",
            "overrides/config/a/Evil.class",
            "overrides/mods/x.litemod",
            "overrides/mods/mod_list.json",
            "overrides/mods/1.12.2/mod_list.json",
            "overrides/coremods/x.zip",
        ] {
            assert_eq!(natives(&[name]), 1, "{name}");
        }
        // Gewöhnlicher Inhalt bleibt ohne Rückfrage
        assert_eq!(
            natives(&[
                "overrides/mods/a.jar",
                "overrides/mods/1.12.2/a.zip",
                "overrides/mods/x/readme.txt",
                "overrides/config/mod_list.json",
                "overrides/config/classes.json",
                "overrides/resourcepacks/a.zip",
            ]),
            0
        );
    }

    #[test]
    fn a_curseforge_fingerprint_alone_proves_nothing() {
        let real = vec!["da39a3ee5e6b4b0d3255bfef95601890afd80709".to_string()];
        assert_eq!(curseforge_doubt(Some(&real), Some("DA39A3EE5E6B4B0D3255BFEF95601890AFD80709")), None);
        assert_eq!(curseforge_doubt(Some(&real), None), Some(UnknownReason::NoHash));
        assert_eq!(curseforge_doubt(Some(&real), Some(" ")), Some(UnknownReason::NoHash));
        assert_eq!(curseforge_doubt(Some(&real), Some(&"0".repeat(40))), Some(UnknownReason::NotOnPlatform));
        // CurseForge kennt den Fingerabdruck, nennt aber keine SHA1
        assert_eq!(curseforge_doubt(Some(&[]), Some(&real[0])), Some(UnknownReason::NotOnPlatform));
        assert_eq!(curseforge_doubt(None, Some(&real[0])), Some(UnknownReason::NotOnPlatform));
    }
}
