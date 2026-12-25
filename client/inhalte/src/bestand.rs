//! Was im Profil liegt: an und aus, löschen, eigene Dateien, Ladereihenfolge.

use crate::archiv::name_erlaubt;
use crate::metadaten::{art_erkennen, mod_lesen, Modangaben};
use crate::plattform::{Dienste, Version};
use crate::{Ergebnis, Fehler};
use salami_core::datei;
use salami_daten::modell::{Inhalt, InhaltArt};
use serde::Serialize;
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

/// Endung ausgeschalteter Dateien
pub(crate) const AUS: &str = ".disabled";
/// Eigene Mods des Spielers; `mods/` darf er auch benutzen.
pub const EIGENE_MODS: &str = "custom_mods";
pub(crate) const VERWALTET: &str = ".salami-managed-mods.json";

pub(crate) fn ordner_fuer(art: InhaltArt) -> &'static str {
    match art {
        InhaltArt::Mod => EIGENE_MODS,
        InhaltArt::Ressourcenpaket => "resourcepacks",
        InhaltArt::Shader => "shaderpacks",
        InhaltArt::Datenpaket => "datapacks",
    }
}

/// Datei, die der Spieler selbst hineingelegt hat. Pakete dürfen auch Ordner sein.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct EigeneDatei {
    pub pfad: PathBuf,
    /// Dateiname ohne die Endung für „aus“
    pub name: String,
    pub art: InhaltArt,
    pub an: bool,
    pub groesse: u64,
    pub angaben: Vec<Modangaben>,
}

impl Dienste {
    /// Schaltet einen Eintrag. Bei Paketen wird die Datei umbenannt, Mods brauchen nur den Schalter.
    pub fn schalten(&self, i: &mut Inhalt, spielordner: &Path, an: bool) -> Ergebnis<()> {
        if i.enabled == an {
            return Ok(());
        }
        let vorher = self.pfad(i, spielordner)?;
        i.enabled = an;
        if i.kind == InhaltArt::Mod {
            return Ok(());
        }
        let nachher = self.pfad(i, spielordner)?;
        if let (Some(v), Some(n)) = (vorher, nachher) {
            if v.exists() {
                if let Err(e) = umbenennen(&v, &n) {
                    i.enabled = !an;
                    return Err(e);
                }
            }
        }
        Ok(())
    }

    /// Verschiebt die Datei eines Eintrags in den Papierkorb und liefert ihren neuen Platz; den Eintrag
    /// selbst entfernt der Aufrufer. Mods bleiben im gemeinsamen Zwischenspeicher, weil andere Profile
    /// sie benutzen können.
    pub fn datei_loeschen(
        &self,
        i: &Inhalt,
        spielordner: &Path,
        papierkorb: &Path,
    ) -> Ergebnis<Option<PathBuf>> {
        match self.pfad(i, spielordner)? {
            Some(p) if i.kind != InhaltArt::Mod && p.exists() => {
                wegwerfen(&p, papierkorb).map(Some)
            }
            _ => Ok(None),
        }
    }

    /// Dateien, die zu keinem Eintrag gehören und nicht vom Launcher stammen.
    pub fn eigene_dateien(
        &self,
        spielordner: &Path,
        inhalte: &[Inhalt],
    ) -> Ergebnis<Vec<EigeneDatei>> {
        let mut bekannt: HashSet<PathBuf> = HashSet::new();
        for i in inhalte.iter().filter(|i| i.kind != InhaltArt::Mod) {
            bekannt.extend(self.pfad(i, spielordner)?);
        }
        let verwaltet = verwaltete_mods(&spielordner.join("mods"), spielordner);
        let mut l = vec![];
        for (ordner, art) in [
            (EIGENE_MODS, InhaltArt::Mod),
            ("mods", InhaltArt::Mod),
            ("resourcepacks", InhaltArt::Ressourcenpaket),
            ("shaderpacks", InhaltArt::Shader),
            ("datapacks", InhaltArt::Datenpaket),
        ] {
            let Ok(eintraege) = fs::read_dir(spielordner.join(ordner)) else {
                continue;
            };
            for pfad in eintraege.flatten().map(|e| e.path()) {
                let Some(ganz) = pfad.file_name().and_then(|n| n.to_str()) else {
                    continue;
                };
                let name = ganz.strip_suffix(AUS).unwrap_or(ganz);
                let Ok(meta) = fs::metadata(&pfad) else {
                    continue;
                };
                let endung = Path::new(name).extension().and_then(|e| e.to_str());
                let passt = match (art, meta.is_dir()) {
                    (InhaltArt::Mod, ordner) => !ordner && endung == Some("jar"),
                    (InhaltArt::Shader, true) => pfad.join("shaders").is_dir(),
                    (_, true) => pfad.join("pack.mcmeta").is_file(),
                    (_, false) => endung == Some("zip"),
                };
                if !passt
                    || name.starts_with('.')
                    || bekannt.contains(&pfad)
                    || ordner == "mods" && verwaltet.contains(name)
                {
                    continue;
                }
                l.push(EigeneDatei {
                    name: name.into(),
                    art,
                    an: name == ganz,
                    groesse: if meta.is_dir() { 0 } else { meta.len() },
                    angaben: match art {
                        InhaltArt::Mod => mod_lesen(&pfad).unwrap_or_default(),
                        _ => vec![],
                    },
                    pfad,
                });
            }
        }
        l.sort_by_key(|d| (d.art as u8, d.name.to_lowercase()));
        Ok(l)
    }

    /// Macht aus einer erkannten eigenen Datei einen Eintrag, der sich aktualisieren lässt.
    pub fn zuordnen(
        &self,
        d: &EigeneDatei,
        v: &Version,
        titel: &str,
        spielordner: &Path,
    ) -> Ergebnis<Inhalt> {
        let mut i = v.inhalt(d.art, titel)?;
        i.enabled = d.an;
        if d.art != InhaltArt::Mod {
            i.file_name = Some(d.name.clone());
        }
        if let Some(ziel) = self.pfad(&i, spielordner)?.filter(|z| *z != d.pfad) {
            datei::kopieren(&d.pfad, &ziel)?;
            entfernen(&d.pfad)?;
        }
        Ok(i)
    }
}

/// So viele Mods hat der Spieler selbst hineingelegt, ohne sie zu öffnen
pub fn eigene_modzahl(spielordner: &Path) -> usize {
    let verwaltet = verwaltete_mods(&spielordner.join("mods"), spielordner);
    let zaehlen = |ordner: &str| {
        let Ok(l) = fs::read_dir(spielordner.join(ordner)) else {
            return 0;
        };
        l.flatten()
            .filter(|e| {
                let ganz = e.file_name();
                let name = ganz.to_string_lossy();
                let name = name.strip_suffix(AUS).unwrap_or(&name);
                name.ends_with(".jar")
                    && !name.starts_with('.')
                    && !(ordner == "mods" && verwaltet.contains(name))
                    && e.path().is_file()
            })
            .count()
    };
    zaehlen(EIGENE_MODS) + zaehlen("mods")
}

/// Der alte Launcher merkt sich so, welche Forge-Mods er selbst nach `mods/` gelegt hat.
fn verwaltete_mods(mods: &Path, spielordner: &Path) -> HashSet<String> {
    fn sammeln(w: &Value, ziel: &mut HashSet<String>) {
        match w {
            Value::String(s) => {
                let name = s.rsplit(['/', '\\']).next().unwrap_or(s);
                ziel.insert(name.trim_end_matches(AUS).into());
            }
            Value::Array(l) => l.iter().for_each(|w| sammeln(w, ziel)),
            Value::Object(o) => o.iter().for_each(|(k, w)| {
                sammeln(&Value::String(k.clone()), ziel);
                sammeln(w, ziel);
            }),
            _ => {}
        }
    }
    let mut namen = HashSet::new();
    for ordner in [mods, spielordner] {
        let j = fs::read(ordner.join(VERWALTET)).ok();
        if let Some(j) = j.and_then(|d| serde_json::from_slice(&d).ok()) {
            sammeln(&j, &mut namen);
        }
    }
    namen
}

/// Schaltet eine eigene Datei um und liefert ihren neuen Pfad.
pub fn eigene_schalten(d: &EigeneDatei, an: bool) -> Ergebnis<PathBuf> {
    let neu = d
        .pfad
        .with_file_name(format!("{}{}", d.name, if an { "" } else { AUS }));
    if neu != d.pfad {
        umbenennen(&d.pfad, &neu)?;
    }
    Ok(neu)
}

/// Verschiebt eine eigene Datei (oder einen Paketordner) in den Papierkorb und liefert ihren neuen Platz.
pub fn eigene_loeschen(d: &EigeneDatei, papierkorb: &Path) -> Ergebnis<PathBuf> {
    wegwerfen(&d.pfad, papierkorb)
}

/// Holt zurück, was in den Papierkorb kam. Liegt am alten Platz wieder etwas, bleibt beides, wo es ist.
pub fn zurueckholen(abgelegt: &Path, alt: &Path) -> Ergebnis<()> {
    if alt.symlink_metadata().is_ok() {
        return Err(Fehler::SchonDa {
            name: alt.file_name().unwrap_or_default().to_string_lossy().into(),
        });
    }
    if let Some(o) = alt.parent() {
        fs::create_dir_all(o).map_err(|e| Fehler::datei(o, e))?;
    }
    verschieben(abgelegt, alt)
}

/// Überschreibt nichts, was schon im Papierkorb liegt. Von einem anderen Datenträger lassen sich nur
/// Dateien verschieben, keine Ordner.
fn wegwerfen(pfad: &Path, papierkorb: &Path) -> Ergebnis<PathBuf> {
    fs::create_dir_all(papierkorb).map_err(|e| Fehler::datei(papierkorb, e))?;
    let name = pfad.file_name().unwrap_or_default().to_string_lossy();
    let ziel = (1..)
        .map(|n| match n {
            1 => papierkorb.join(&*name),
            n => papierkorb.join(format!("{n} {name}")),
        })
        .find(|z| z.symlink_metadata().is_err())
        .expect("irgendeine Nummer ist frei");
    verschieben(pfad, &ziel)?;
    Ok(ziel)
}

fn verschieben(pfad: &Path, ziel: &Path) -> Ergebnis<()> {
    match fs::rename(pfad, ziel) {
        Err(e) if e.kind() == ErrorKind::CrossesDevices && pfad.is_file() => {
            datei::kopieren(pfad, ziel)?;
            entfernen(pfad)
        }
        r => r.map_err(|e| Fehler::datei(pfad, e)),
    }
}

/// Kopiert eine vom Spieler gewählte Datei an die passende Stelle des Profils.
pub fn hinzufuegen(quelle: &Path, spielordner: &Path) -> Ergebnis<PathBuf> {
    let art = art_erkennen(quelle)?;
    let name = quelle
        .file_name()
        .and_then(|n| n.to_str())
        .filter(|n| name_erlaubt(n) && quelle.is_file())
        .ok_or_else(|| Fehler::UnbekannteDatei {
            datei: quelle.display().to_string(),
        })?;
    let ordner = spielordner.join(ordner_fuer(art));
    let ziel = ordner.join(name);
    if ziel.exists() || ordner.join(format!("{name}{AUS}")).exists() {
        return Err(Fehler::SchonDa { name: name.into() });
    }
    datei::kopieren(quelle, &ziel)?;
    Ok(ziel)
}

fn umbenennen(von: &Path, nach: &Path) -> Ergebnis<()> {
    if nach.exists() {
        return Err(Fehler::SchonDa {
            name: nach
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into(),
        });
    }
    fs::rename(von, nach).map_err(|e| Fehler::datei(von, e))
}

fn entfernen(pfad: &Path) -> Ergebnis<()> {
    let r = if pfad.is_dir() && !pfad.is_symlink() {
        fs::remove_dir_all(pfad)
    } else {
        fs::remove_file(pfad)
    };
    r.map_err(|e| Fehler::datei(pfad, e))
}

/// Ladereihenfolge: eigene Dateien vor Profil-Mods vor Salami-Pack. Jede Mod nur einmal, der erste Fund
/// gewinnt. Dateien ohne lesbare Angaben bleiben immer drin.
pub fn ladeliste(eigene: &[PathBuf], profil: &[PathBuf], pack: &[PathBuf]) -> Vec<PathBuf> {
    let mut gesehen: HashSet<String> = HashSet::new();
    [eigene, profil, pack]
        .concat()
        .into_iter()
        .filter(|p| {
            let ids: HashSet<String> = mod_lesen(p)
                .unwrap_or_default()
                .into_iter()
                .map(|m| m.id)
                .collect();
            if ids.iter().any(|i| gesehen.contains(i)) {
                return false;
            }
            gesehen.extend(ids);
            true
        })
        .collect()
}
