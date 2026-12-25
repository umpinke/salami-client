//! Profile als `.salamipack` oder `.mrpack` weitergeben.

use crate::archiv::pfad_pruefen;
use crate::beschaffen::{pruefsumme, Zwischen};
use crate::bestand::AUS;
use crate::einbau::dateien_in;
use crate::modpack::{im_hintergrund, launcherdatei, Format};
use crate::plan::herkunft;
use crate::plattform::{Dienste, Plattform, Spur, Version};
use crate::{Ergebnis, Fehler};
use salami_core::Fehler as Kern;
use salami_daten::modell::{Inhalt, InhaltArt, Lader, Quelle};
use salami_daten::Kopierstand;
use serde_json::{json, Map, Value};
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use zip::write::SimpleFileOptions;
use zip::ZipWriter;

pub struct Export<'a> {
    /// `Salamipack` oder `Mrpack`
    pub format: Format,
    pub name: &'a str,
    pub version: &'a str,
    pub beschreibung: Option<&'a str>,
    pub minecraft: &'a str,
    pub lader: Lader,
    /// Für `.mrpack` nötig, sobald ein Loader benutzt wird.
    pub lader_version: Option<&'a str>,
    pub inhalte: &'a [Inhalt],
    pub spielordner: &'a Path,
    /// Ausgewählte Dateien und Ordner, relativ zum Spielordner, z. B. `config`
    pub auswahl: &'a [String],
}

pub type Packmelder = Arc<dyn Fn(Kopierstand) + Send + Sync>;

impl Dienste {
    /// Schreibt das Pack nach `ziel` und liefert, was nicht hineinkonnte.
    pub async fn exportieren(
        &self,
        e: &Export<'_>,
        ziel: &Path,
        melden: Packmelder,
    ) -> Ergebnis<Vec<String>> {
        let mut ausgelassen = vec![];
        let (name, inhalt) = match e.format {
            Format::Mrpack => (
                "modrinth.index.json",
                self.index(e, &mut ausgelassen).await?,
            ),
            Format::Salamipack | Format::Geteilt => ("profile.json", beschreibung(e)),
            Format::CurseForge => {
                return Err(Kern::Eingabe {
                    grund: (
                        "CurseForge-Packs werden nur gelesen.",
                        "CurseForge packs can only be read.",
                    )
                        .into(),
                }
                .into())
            }
        };
        let mut dateien = vec![];
        // Dateien verwalteter Pakete stehen schon in der Beschreibung.
        let mut verwaltet = HashSet::new();
        for i in e.inhalte {
            verwaltet.extend(self.pfad(i, e.spielordner)?);
        }
        for a in e.auswahl {
            let a = pfad_pruefen(a.trim_end_matches('/'))?;
            let pfad = e.spielordner.join(&a);
            let Ok(meta) = fs::symlink_metadata(&pfad) else {
                continue;
            };
            let l = if meta.is_dir() {
                dateien_in(&pfad)?
                    .into_iter()
                    .map(|d| format!("{a}/{d}"))
                    .collect()
            } else if meta.is_file() {
                vec![a]
            } else {
                // Verknüpfte Ordner gehören nicht nur diesem Profil.
                ausgelassen.push(a);
                continue;
            };
            for d in l {
                let pfad = e.spielordner.join(&d);
                if launcherdatei(&d) || verwaltet.contains(&pfad) {
                    continue;
                }
                if pfad_pruefen(&d).is_ok_and(|p| p == d) {
                    dateien.push((d, pfad));
                } else {
                    ausgelassen.push(d);
                }
            }
        }
        dateien.sort();
        dateien.dedup();
        let (ziel, abbruch) = (ziel.to_owned(), self.lader.abbruch.clone());
        im_hintergrund(move || {
            let zwischen = Zwischen::neben(&ziel)?;
            let abgebrochen = || abbruch.is_cancelled();
            packen(
                &zwischen.pfad,
                name,
                &inhalt,
                &dateien,
                abgebrochen,
                &*melden,
            )?;
            fs::rename(&zwischen.pfad, &ziel).map_err(|f| Fehler::datei(&ziel, f))
        })
        .await?;
        Ok(ausgelassen)
    }

    async fn index(&self, e: &Export<'_>, ausgelassen: &mut Vec<String>) -> Ergebnis<Value> {
        let mut noetig = json!({"minecraft": e.minecraft});
        let schluessel = match e.lader {
            Lader::Vanilla => None,
            Lader::Fabric => Some("fabric-loader"),
            Lader::Quilt => Some("quilt-loader"),
            Lader::Forge => Some("forge"),
            Lader::NeoForge => Some("neoforge"),
        };
        if let Some(s) = schluessel {
            noetig[s] = e.lader_version.map(Value::from).ok_or_else(|| {
                Fehler::from(Kern::Eingabe {
                    grund: (
                        "Die Version des Modloaders fehlt.",
                        "The mod loader version is missing.",
                    )
                        .into(),
                })
            })?;
        }
        // Mit Prüfsumme findet Modrinth auch Dateien, die von CurseForge kamen.
        let spuren: Vec<Spur> = e
            .inhalte
            .iter()
            .filter_map(|i| match &i.source {
                Quelle::Modrinth { file_hash_sha1, .. }
                | Quelle::CurseForge { file_hash_sha1, .. } => file_hash_sha1.clone(),
                _ => None,
            })
            .map(|sha1| Spur {
                sha1,
                fingerabdruck: 0,
            })
            .collect();
        let mut versionen: Vec<Version> = match &spuren[..] {
            [] => vec![],
            s => crate::modrinth::erkennen(&self.modrinth, s)
                .await?
                .into_iter()
                .flatten()
                .collect(),
        };
        let ohne_summe: Vec<String> = e
            .inhalte
            .iter()
            .filter(|i| pruefsumme(&i.source).is_none())
            .filter_map(herkunft)
            .filter(|(s, _)| s.0 == Plattform::Modrinth)
            .map(|(_, v)| v)
            .collect();
        versionen.extend(
            self.versionen_nach_id(Plattform::Modrinth, &ohne_summe)
                .await?,
        );
        let mut dateien = vec![];
        for i in e.inhalte {
            let v = versionen.iter().find(|v| match &i.source {
                Quelle::Modrinth {
                    file_hash_sha1: None,
                    version_id,
                    ..
                } => v.id == *version_id,
                Quelle::Modrinth { file_hash_sha1, .. }
                | Quelle::CurseForge { file_hash_sha1, .. } => {
                    file_hash_sha1.is_some() && v.datei.sha1 == *file_hash_sha1
                }
                _ => false,
            });
            let datei = v.map(|v| &v.datei);
            let (Some(d), Some(name)) = (datei, i.dateiname()) else {
                let titel = i.display_name.as_deref().or(i.dateiname());
                ausgelassen.push(titel.unwrap_or("?").into());
                continue;
            };
            let ordner = match i.kind {
                InhaltArt::Mod => "mods",
                art => crate::bestand::ordner_fuer(art),
            };
            let aus = if i.enabled { "" } else { AUS };
            dateien.push(json!({
                "path": format!("{ordner}/{name}{aus}"),
                "hashes": {"sha1": d.sha1, "sha512": d.sha512},
                "downloads": [d.url],
                "fileSize": d.groesse,
            }));
        }
        let mut index = json!({
            "formatVersion": 1,
            "game": "minecraft",
            "versionId": e.version,
            "name": e.name,
            "files": dateien,
            "dependencies": noetig,
        });
        if let Some(b) = e.beschreibung {
            index["summary"] = b.into();
        }
        Ok(index)
    }
}

/// Nur was zum Nachbauen nötig ist: keine Kennungen, Konten, Pfade oder Einstellungen.
pub fn beschreibung(e: &Export) -> Value {
    let eintraege = |mods: bool| -> Vec<Value> {
        e.inhalte
            .iter()
            .filter(|i| (i.kind == InhaltArt::Mod) == mods)
            .map(|i| {
                let mut i = i.clone();
                i.modpack_origin = None;
                i.weitere = Map::new();
                let mut j = json!(i);
                // Der alte Launcher liest diese Nummern bei Mods nur als Text.
                if let (true, Quelle::CurseForge { .. }) = (mods, &i.source) {
                    for feld in ["project_id", "file_id"] {
                        j["source"][feld] = j["source"][feld].to_string().into();
                    }
                }
                j
            })
            .collect()
    };
    json!({
        "name": e.name,
        "game_version": e.minecraft,
        "loader": e.lader,
        "loader_version": e.lader_version,
        "description": e.beschreibung,
        "mods": eintraege(true),
        "contents": eintraege(false),
    })
}

/// Ein fremdes geteiltes Profil als Pack, damit es dieselben Prüfungen durchläuft
pub fn geteilt_packen(ziel: &Path, name: &str, mut profil: Map<String, Value>) -> Ergebnis<()> {
    profil.insert("name".into(), name.into());
    let inhalt = Value::Object(profil);
    packen(ziel, "profile.json", &inhalt, &[], || false, &|_| {})
}

fn packen(
    ziel: &Path,
    name: &str,
    beschreibung: &Value,
    dateien: &[(String, PathBuf)],
    abgebrochen: impl Fn() -> bool,
    melden: &dyn Fn(Kopierstand),
) -> Ergebnis<()> {
    let fehler = |e: &dyn std::fmt::Display| Fehler::datei(ziel, e);
    let datei = File::create_new(ziel).map_err(|e| fehler(&e))?;
    let mut zip = ZipWriter::new(BufWriter::new(datei));
    let wie = SimpleFileOptions::default();
    zip.start_file(name, wie).map_err(|e| fehler(&e))?;
    let json = serde_json::to_vec_pretty(beschreibung).expect("nur einfache Werte");
    zip.write_all(&json).map_err(|e| fehler(&e))?;
    let groesse = |(_, q): &(String, PathBuf)| fs::metadata(q).map_or(0, |m| m.len());
    let mut stand = Kopierstand {
        dateien_gesamt: dateien.len(),
        bytes_gesamt: dateien.iter().map(groesse).sum(),
        ..Default::default()
    };
    let mut stueck = vec![0; 256 << 10];
    for (pfad, quelle) in dateien {
        let mut q = File::open(quelle).map_err(|e| Fehler::datei(quelle, e))?;
        let gross = q.metadata().is_ok_and(|m| m.len() > 3 << 30);
        zip.start_file(format!("overrides/{pfad}"), wie.large_file(gross))
            .map_err(|e| fehler(&e))?;
        loop {
            if abgebrochen() {
                return Err(Kern::Abgebrochen.into());
            }
            let n = q.read(&mut stueck).map_err(|e| Fehler::datei(quelle, e))?;
            if n == 0 {
                break;
            }
            zip.write_all(&stueck[..n]).map_err(|e| fehler(&e))?;
            stand.bytes += n as u64;
            melden(stand);
        }
        stand.dateien += 1;
        melden(stand);
    }
    let mut puffer = zip.finish().map_err(|e| fehler(&e))?;
    puffer.flush().map_err(|e| fehler(&e))?;
    puffer.get_ref().sync_data().map_err(|e| fehler(&e))
}
