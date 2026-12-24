//! Fabric und Quilt: beide liefern über einen Meta-Dienst gleicher Bauart ein fertiges Profil.

use crate::laden::json_lesen;
use crate::lader::{Laderart, Laderversion, Laderwahl, Laderwunsch, Modlader};
use crate::manifest::{Bibliothek, Manifest};
use crate::pfade::name_pruefen;
use crate::{datei, Ergebnis, Fehler, Kern};
use serde::Deserialize;
use std::time::Duration;

pub use crate::lader::{Laderversion as FabricVersion, Laderwahl as FabricWahl};

const MAVEN: &str = "https://maven.fabricmc.net/";

#[derive(Deserialize)]
struct Eintrag {
    loader: Loader,
}

#[derive(Deserialize)]
struct Loader {
    version: String,
    /// Fehlt bei Quilt; dort zählt der Name.
    stable: Option<bool>,
}

impl Kern {
    /// Fabric-Versionen für diese Minecraft-Version, neueste zuerst.
    pub async fn fabric_versionen(&self, minecraft: &str) -> Ergebnis<Vec<Laderversion>> {
        self.lader_versionen(Laderart::Fabric, minecraft).await
    }

    pub async fn fabric_aufloesen(&self, minecraft: &str, wahl: &Laderwahl) -> Ergebnis<String> {
        let wunsch = Laderwunsch {
            art: Laderart::Fabric,
            wahl: wahl.clone(),
        };
        Ok(self.lader_aufloesen(minecraft, &wunsch).await?.version)
    }

    pub(crate) async fn meta_versionen(
        &self,
        art: Laderart,
        minecraft: &str,
    ) -> Ergebnis<Vec<Laderversion>> {
        let url = self.meta_adresse(art, &[minecraft]);
        let name = match art {
            Laderart::Quilt => "quilt-loader.json",
            _ => "fabric-loader.json",
        };
        let speicher = self.ordner.version(minecraft).join(name);
        let geholt = self
            .lader
            .json_gemerkt::<Vec<Eintrag>>(&url, &speicher, Duration::from_secs(3600))
            .await;
        let liste = match geholt {
            Ok(l) => l,
            // Für unbekannte Versionen antworten die Dienste mit 400 oder 404 statt einer leeren Liste.
            Err(Fehler::NichtGefunden { .. }) => vec![],
            Err(e) => return Err(e),
        };
        Ok(liste
            .into_iter()
            .map(|e| Laderversion {
                stabil: e
                    .loader
                    .stable
                    .unwrap_or_else(|| !e.loader.version.contains('-')),
                version: e.loader.version,
            })
            .collect())
    }

    fn meta_adresse(&self, art: Laderart, teile: &[&str]) -> String {
        let dienst = match art {
            Laderart::Quilt => &self.adressen.quilt,
            _ => &self.adressen.fabric,
        };
        let mut url = format!("{dienst}/versions/loader");
        for t in teile {
            url.push('/');
            url.push_str(&t.replace(' ', "%20").replace('+', "%2B"));
        }
        url
    }

    /// Profil lesen oder holen. Fehlende Prüfsummen (Loader, Intermediary) werden einmal ergänzt.
    pub(crate) async fn meta_profil(&self, minecraft: &str, l: &Modlader) -> Ergebnis<Manifest> {
        name_pruefen(minecraft)?;
        name_pruefen(&l.version)?;
        let pfad = self.lader_datei(l, minecraft);
        let lokal = std::fs::read(&pfad)
            .ok()
            .and_then(|d| serde_json::from_slice::<Manifest>(&d).ok());
        let war_da = lokal.is_some();
        let mut profil = match lokal {
            Some(p) => p,
            None => {
                let teile = [minecraft, &l.version, "profile", "json"];
                let url = self.meta_adresse(l.art, &teile);
                let daten = self.lader.bytes(&url).await.map_err(|e| match e {
                    Fehler::NichtGefunden { .. } => Fehler::LaderVersionFehlt {
                        lader: l.clone(),
                        minecraft: minecraft.into(),
                    },
                    Fehler::Netz { .. } => Fehler::LaderOffline {
                        art: l.art,
                        minecraft: minecraft.into(),
                    },
                    e => e,
                })?;
                json_lesen(&url, &daten)?
            }
        };
        if profil.inherits_from.as_deref() != Some(minecraft) {
            return Err(Fehler::Manifest {
                grund: format!("{}-Profil „{}“", l.art.name(), profil.id),
            });
        }
        let ergaenzt = self
            .summen_ergaenzen(&mut profil.libraries, MAVEN, war_da)
            .await?;
        if ergaenzt || !war_da {
            let daten = serde_json::to_vec_pretty(&profil).expect("Manifest ist JSON");
            datei::schreiben(&pfad, &daten)?;
        }
        Ok(profil)
    }

    /// Holt fehlende Prüfsummen vom Maven-Dienst. War schon alles installiert, geht es offline auch ohne.
    pub(crate) async fn summen_ergaenzen(
        &self,
        bibliotheken: &mut [Bibliothek],
        maven: &str,
        war_da: bool,
    ) -> Ergebnis<bool> {
        let mut ergaenzt = false;
        for b in bibliotheken {
            if b.sha1.is_some() || b.downloads.is_some() {
                continue;
            }
            match self.pruefsumme(&b.maven_adresse(maven)?).await {
                Ok(summe) => {
                    b.sha1 = Some(summe);
                    ergaenzt = true;
                }
                Err(e) if war_da && e.ist_netz() => {}
                Err(e) => return Err(e),
            }
        }
        Ok(ergaenzt)
    }

    /// Die SHA-1, die Maven-Dienste neben jede Datei legen.
    pub(crate) async fn pruefsumme(&self, datei: &str) -> Ergebnis<String> {
        let url = format!("{datei}.sha1");
        let daten = self.lader.bytes(&url).await?;
        let summe = String::from_utf8_lossy(&daten).trim().to_owned();
        if summe.len() != 40 || !summe.bytes().all(|z| z.is_ascii_hexdigit()) {
            return Err(Fehler::Antwort {
                adresse: url,
                grund: "keine Prüfsumme".into(),
            });
        }
        Ok(summe)
    }
}
