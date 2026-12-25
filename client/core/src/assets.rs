use crate::datei::{self, im_hintergrund, Pruefsumme};
use crate::laden::Auftrag;
use crate::manifest::Verweis;
use crate::pfade::{name_pruefen, relativ};
use crate::{Ergebnis, Fehler, Kern, Schritt};
use serde::Deserialize;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, Deserialize)]
pub struct Assetliste {
    pub objects: BTreeMap<String, Objekt>,
    /// 1.6: Dateien zusätzlich unter ihrem Namen in `assets/virtual/<id>`.
    #[serde(default, rename = "virtual")]
    pub virtuell: bool,
    /// Bis 1.5: Dateien unter ihrem Namen im Spielordner `resources`.
    #[serde(default)]
    pub map_to_resources: bool,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Objekt {
    pub hash: String,
    pub size: u64,
}

impl Objekt {
    /// `ab/abcdef…`
    fn ort(&self) -> Ergebnis<String> {
        if self.hash.len() != 40 || !self.hash.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(Fehler::Manifest {
                grund: format!("Asset {}", self.hash).into(),
            });
        }
        Ok(format!("{}/{}", &self.hash[..2], self.hash))
    }
}

/// Fertig geladene Assets einer Version.
#[derive(Clone, Debug)]
pub struct Assets {
    pub id: String,
    pub liste: Assetliste,
}

impl Assets {
    /// Ordner für `${game_assets}`, das nur alte Versionen kennen.
    pub fn alter_ordner(&self, wurzel: &Path, spielordner: &Path) -> PathBuf {
        if self.liste.map_to_resources {
            spielordner.join("resources")
        } else {
            wurzel.join("virtual").join(&self.id)
        }
    }

    /// Stellt für alte Versionen die Dateien unter ihren echten Namen bereit.
    pub fn alt_bereitstellen(&self, wurzel: &Path, spielordner: &Path) -> Ergebnis<()> {
        if !self.liste.virtuell && !self.liste.map_to_resources {
            return Ok(());
        }
        let ziel = self.alter_ordner(wurzel, spielordner);
        for (name, objekt) in &self.liste.objects {
            let pfad = ziel.join(relativ(name)?);
            if !datei::stimmt(&pfad, Some(objekt.size), None, false) {
                datei::kopieren(&wurzel.join("objects").join(objekt.ort()?), &pfad)?;
            }
        }
        Ok(())
    }
}

impl Kern {
    pub(crate) async fn assets_laden(&self, index: &Verweis, gruendlich: bool) -> Ergebnis<Assets> {
        let id = name_pruefen(index.id.as_deref().unwrap_or("legacy"))?.to_owned();
        let wurzel = self.ordner.assets();
        let pfad = wurzel.join("indexes").join(format!("{id}.json"));
        let auftrag = Auftrag {
            url: index.url.clone(),
            ziel: pfad.clone(),
            summe: index.sha1.clone().map(Pruefsumme::Sha1),
            groesse: index.size,
            gruendlich: true,
        };
        self.lader.alle(Schritt::Assets, vec![auftrag]).await?;
        let basis = self.adressen.assets.trim_end_matches('/').to_owned();
        let (liste, auftraege) = im_hintergrund(move || {
            let daten = std::fs::read(&pfad).map_err(|e| Fehler::datei(&pfad, e))?;
            let liste: Assetliste =
                serde_json::from_slice(&daten).map_err(|e| Fehler::Manifest {
                    grund: e.to_string().into(),
                })?;
            let auftraege = liste
                .objects
                .values()
                .map(|o| {
                    let ort = o.ort()?;
                    Ok(Auftrag {
                        url: format!("{basis}/{ort}"),
                        ziel: wurzel.join("objects").join(ort),
                        summe: Some(Pruefsumme::Sha1(o.hash.clone())),
                        groesse: Some(o.size),
                        gruendlich,
                    })
                })
                .collect::<Ergebnis<Vec<_>>>()?;
            Ok((liste, auftraege))
        })
        .await?;
        self.lader.alle(Schritt::Assets, auftraege).await?;
        Ok(Assets { id, liste })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn alt(art: &str) -> (tempfile::TempDir, Assets) {
        let o = tempfile::tempdir().unwrap();
        let hash = "ab".repeat(20);
        let objekt = o.path().join("objects/ab").join(&hash);
        datei::schreiben(&objekt, b"ton").unwrap();
        let json =
            format!(r#"{{"{art}":true,"objects":{{"sound/a.ogg":{{"hash":"{hash}","size":3}}}}}}"#);
        let liste = serde_json::from_str(&json).unwrap();
        (
            o,
            Assets {
                id: "pre-1.6".into(),
                liste,
            },
        )
    }

    #[test]
    fn alte_formate() {
        let (o, a) = alt("map_to_resources");
        let spiel = o.path().join("spiel");
        a.alt_bereitstellen(o.path(), &spiel).unwrap();
        assert!(spiel.join("resources/sound/a.ogg").is_file());
        let (o, a) = alt("virtual");
        a.alt_bereitstellen(o.path(), &spiel).unwrap();
        assert!(o.path().join("virtual/pre-1.6/sound/a.ogg").is_file());
    }

    #[test]
    fn boeser_hash_wird_abgelehnt() {
        let o = Objekt {
            hash: "../x".into(),
            size: 1,
        };
        assert!(o.ort().is_err());
    }
}
