use crate::laden::json_lesen;
use crate::manifest::{vergleichen, Manifest};
use crate::pfade::name_pruefen;
use crate::{datei, Ergebnis, Fehler, Kern};
use serde::Deserialize;
use std::time::Duration;

const MAVEN: &str = "https://maven.fabricmc.net/";

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum FabricWahl {
    /// Neueste stabile Version, offline die neueste installierte.
    Empfohlen,
    Fest(String),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FabricVersion {
    pub version: String,
    pub stabil: bool,
}

#[derive(Deserialize)]
struct Eintrag {
    loader: Loader,
}

#[derive(Deserialize)]
struct Loader {
    version: String,
    stable: bool,
}

impl Kern {
    /// Fabric-Versionen für diese Minecraft-Version, neueste zuerst.
    pub async fn fabric_versionen(&self, minecraft: &str) -> Ergebnis<Vec<FabricVersion>> {
        name_pruefen(minecraft)?;
        let url = self.fabric_adresse(&[minecraft]);
        let speicher = self.ordner.version(minecraft).join("fabric-loader.json");
        let geholt = self
            .lader
            .json_gemerkt::<Vec<Eintrag>>(&url, &speicher, Duration::from_secs(3600))
            .await;
        let liste = match geholt {
            Ok(l) => l,
            // Für unbekannte Versionen antwortet der Dienst mit 400 statt einer leeren Liste.
            Err(Fehler::NichtGefunden { .. }) => vec![],
            Err(e) => return Err(e),
        };
        if liste.is_empty() {
            return Err(Fehler::FabricFehlt {
                minecraft: minecraft.into(),
            });
        }
        Ok(liste
            .into_iter()
            .map(|e| FabricVersion {
                version: e.loader.version,
                stabil: e.loader.stable,
            })
            .collect())
    }

    fn fabric_adresse(&self, teile: &[&str]) -> String {
        let mut url = format!("{}/versions/loader", self.adressen.fabric);
        for t in teile {
            url.push('/');
            url.push_str(&t.replace(' ', "%20").replace('+', "%2B"));
        }
        url
    }

    pub async fn fabric_aufloesen(&self, minecraft: &str, wahl: &FabricWahl) -> Ergebnis<String> {
        if let FabricWahl::Fest(v) = wahl {
            return Ok(name_pruefen(v)?.to_owned());
        }
        match self.fabric_versionen(minecraft).await {
            Ok(liste) => {
                let beste = liste.iter().find(|v| v.stabil).unwrap_or(&liste[0]);
                Ok(beste.version.clone())
            }
            Err(e) if e.ist_netz() => {
                self.fabric_installiert(minecraft)
                    .ok_or(Fehler::FabricOffline {
                        minecraft: minecraft.into(),
                    })
            }
            Err(e) => Err(e),
        }
    }

    /// Neueste schon installierte Version.
    fn fabric_installiert(&self, minecraft: &str) -> Option<String> {
        let ende = format!("-{minecraft}");
        std::fs::read_dir(self.ordner.versionen())
            .ok()?
            .flatten()
            .filter_map(|e| {
                let name = e.file_name().into_string().ok()?;
                let version = name.strip_prefix("fabric-loader-")?.strip_suffix(&ende)?;
                e.path()
                    .join(format!("{name}.json"))
                    .is_file()
                    .then(|| version.to_owned())
            })
            .max_by(|a, b| vergleichen(a, b))
    }

    /// Profil lesen oder holen. Fehlende Prüfsummen (Loader, Intermediary) werden einmal ergänzt.
    pub(crate) async fn fabric_profil(&self, minecraft: &str, loader: &str) -> Ergebnis<Manifest> {
        name_pruefen(minecraft)?;
        name_pruefen(loader)?;
        let id = format!("fabric-loader-{loader}-{minecraft}");
        let pfad = self.ordner.version(&id).join(format!("{id}.json"));
        let lokal = std::fs::read(&pfad)
            .ok()
            .and_then(|d| serde_json::from_slice::<Manifest>(&d).ok());
        let war_da = lokal.is_some();
        let mut profil = match lokal {
            Some(p) => p,
            None => {
                let url = self.fabric_adresse(&[minecraft, loader, "profile", "json"]);
                let daten = self.lader.bytes(&url).await.map_err(|e| match e {
                    Fehler::NichtGefunden { .. } => Fehler::FabricVersionFehlt {
                        minecraft: minecraft.into(),
                        loader: loader.into(),
                    },
                    Fehler::Netz { .. } => Fehler::FabricOffline {
                        minecraft: minecraft.into(),
                    },
                    e => e,
                })?;
                json_lesen(&url, &daten)?
            }
        };
        if profil.inherits_from.as_deref() != Some(minecraft) {
            return Err(Fehler::Manifest {
                grund: format!("Fabric-Profil „{}“", profil.id),
            });
        }
        let mut geaendert = !war_da;
        for b in &mut profil.libraries {
            if b.sha1.is_some() || b.downloads.is_some() {
                continue;
            }
            let url = format!("{}.sha1", b.maven_adresse(MAVEN)?);
            match self.lader.bytes(&url).await {
                Ok(d) => {
                    let summe = String::from_utf8_lossy(&d).trim().to_owned();
                    if summe.len() != 40 || !summe.bytes().all(|z| z.is_ascii_hexdigit()) {
                        return Err(Fehler::Antwort {
                            adresse: url,
                            grund: "keine Prüfsumme".into(),
                        });
                    }
                    b.sha1 = Some(summe);
                    geaendert = true;
                }
                // Offline und schon installiert: ohne Prüfsumme weiter.
                Err(e) if war_da && e.ist_netz() => {}
                Err(e) => return Err(e),
            }
        }
        if geaendert {
            let daten = serde_json::to_vec_pretty(&profil).expect("Manifest ist JSON");
            datei::schreiben(&pfad, &daten)?;
        }
        Ok(profil)
    }
}
