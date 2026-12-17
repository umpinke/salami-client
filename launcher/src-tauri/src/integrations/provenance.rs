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
    "so", "dylib", "app", "jar", "jnlp",
];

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
                    // Salami: Der Fingerabdruck hat nur 32 Bit und lässt sich nachbauen. Nennt das Pack
                    // eine SHA1 (gegen die der Download geprüft wird), muss sie zu CurseForge passen.
                    let matches = known.get(print).is_some_and(|platform| match sha1 {
                        Some(claimed) if !platform.is_empty() => {
                            platform.iter().any(|real| real.eq_ignore_ascii_case(claimed))
                        }
                        _ => true,
                    });
                    if matches {
                        report.verified_count += 1;
                    } else {
                        report.push_unknown(name.clone(), UnknownReason::NotOnPlatform);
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
}
