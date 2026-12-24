//! Modlader allgemein: Arten, Versionen je Minecraft-Version, Auflösen von „empfohlen“.

use crate::manifest::vergleichen;
use crate::pfade::name_pruefen;
use crate::{Ergebnis, Fehler, Kern};
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::fmt;
use std::path::PathBuf;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Laderart {
    Fabric,
    Quilt,
    NeoForge,
    Forge,
}

impl Laderart {
    pub fn name(self) -> &'static str {
        match self {
            Self::Fabric => "Fabric",
            Self::Quilt => "Quilt",
            Self::NeoForge => "NeoForge",
            Self::Forge => "Forge",
        }
    }

    /// Anfang der Ordnernamen unter `versions/`
    fn kennung(self) -> &'static str {
        match self {
            Self::Fabric => "fabric-loader",
            Self::Quilt => "quilt-loader",
            Self::NeoForge => "neoforge",
            Self::Forge => "forge",
        }
    }

    /// Fabric und Quilt nehmen Mods aus einer Liste, die anderen nur aus dem Ordner `mods`.
    pub fn mit_modliste(self) -> bool {
        matches!(self, Self::Fabric | Self::Quilt)
    }
}

/// Ein Lader in fester Version, z. B. „Forge 47.4.10“.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Modlader {
    pub art: Laderart,
    pub version: String,
}

impl fmt::Display for Modlader {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} {}", self.art.name(), self.version)
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Laderwahl {
    /// Neueste empfohlene oder stabile Version, sonst die neueste; offline die neueste installierte.
    Empfohlen,
    Fest(String),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Laderwunsch {
    pub art: Laderart,
    pub wahl: Laderwahl,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Laderversion {
    pub version: String,
    /// Bei Forge: vom Projekt empfohlen
    pub stabil: bool,
}

/// Wie [`vergleichen`], aber Vorabversionen liegen vor ihrer fertigen Fassung.
fn reihenfolge(a: &str, b: &str) -> Ordering {
    let teile = |v| -> (&str, bool) {
        let v: &str = v;
        v.split_once('-').map_or((v, true), |t| (t.0, false))
    };
    let ((za, fa), (zb, fb)) = (teile(a), teile(b));
    vergleichen(za, zb)
        .then(fa.cmp(&fb))
        .then(vergleichen(a, b))
}

impl Kern {
    /// Versionen für diese Minecraft-Version, neueste zuerst.
    pub async fn lader_versionen(
        &self,
        art: Laderart,
        minecraft: &str,
    ) -> Ergebnis<Vec<Laderversion>> {
        name_pruefen(minecraft)?;
        let mut liste = match art {
            Laderart::Fabric | Laderart::Quilt => self.meta_versionen(art, minecraft).await?,
            Laderart::NeoForge => self.neoforge_versionen(minecraft).await?,
            Laderart::Forge => self.forge_versionen(minecraft).await?,
        };
        // Die Namen landen in Pfaden und Adressen.
        liste.retain(|v| name_pruefen(&v.version).is_ok());
        if liste.is_empty() {
            return Err(Fehler::LaderFehlt {
                art,
                minecraft: minecraft.into(),
            });
        }
        liste.sort_by(|a, b| reihenfolge(&b.version, &a.version));
        Ok(liste)
    }

    pub async fn lader_aufloesen(&self, minecraft: &str, w: &Laderwunsch) -> Ergebnis<Modlader> {
        let art = w.art;
        let version = match &w.wahl {
            Laderwahl::Fest(v) => {
                // Manche Quellen nennen die Minecraft-Version mit: 1.8.9-11.15.1.2318-1.8.9
                let v = v.strip_prefix(&format!("{minecraft}-")).unwrap_or(v);
                let v = v.strip_suffix(&format!("-{minecraft}")).unwrap_or(v);
                name_pruefen(v)?.to_owned()
            }
            Laderwahl::Empfohlen => match self.lader_versionen(art, minecraft).await {
                Ok(l) => l.iter().find(|v| v.stabil).unwrap_or(&l[0]).version.clone(),
                Err(e) if e.ist_netz() => {
                    self.lader_installiert(art, minecraft)
                        .ok_or(Fehler::LaderOffline {
                            art,
                            minecraft: minecraft.into(),
                        })?
                }
                Err(e) => return Err(e),
            },
        };
        Ok(Modlader { art, version })
    }

    /// Datei, die einen installierten Lader beschreibt. Sie entsteht als Letztes.
    pub(crate) fn lader_datei(&self, l: &Modlader, minecraft: &str) -> PathBuf {
        let id = format!("{}-{}-{minecraft}", l.art.kennung(), l.version);
        self.ordner.version(&id).join(format!("{id}.json"))
    }

    /// Neueste schon installierte Version.
    fn lader_installiert(&self, art: Laderart, minecraft: &str) -> Option<String> {
        let (anfang, ende) = (format!("{}-", art.kennung()), format!("-{minecraft}"));
        std::fs::read_dir(self.ordner.versionen())
            .ok()?
            .flatten()
            .filter_map(|e| {
                let name = e.file_name().into_string().ok()?;
                let version = name.strip_prefix(&anfang)?.strip_suffix(&ende)?;
                e.path()
                    .join(format!("{name}.json"))
                    .is_file()
                    .then(|| version.to_owned())
            })
            .max_by(|a, b| reihenfolge(a, b))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vorabversionen_liegen_vor_der_fertigen() {
        let mut v = ["0.20.0-beta.9", "0.20.0", "0.19.4", "0.20.0-beta.10"];
        v.sort_by(|a, b| reihenfolge(b, a));
        assert_eq!(v, ["0.20.0", "0.20.0-beta.10", "0.20.0-beta.9", "0.19.4"]);
    }
}
