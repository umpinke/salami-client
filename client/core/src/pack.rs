//! Salami-Pack: eine flache Liste aus Mod, Quelle und passenden Versionen.
//! Format und Beispiel: `pack/salami.json`.

use crate::argumente::mindestens;
use crate::datei::{self, im_hintergrund, Pruefsumme};
use crate::laden::Auftrag;
use crate::pfade::relativ;
use crate::{Ergebnis, Fehler, Kern, Schritt};
use serde::Deserialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};

pub const FORMAT: u32 = 1;

#[derive(Clone, Debug, Deserialize)]
pub struct Pack {
    pub format: u32,
    pub id: String,
    pub name: String,
    pub mods: Vec<Packmod>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Packmod {
    pub id: String,
    pub name: String,
    /// Andere Mods des Packs, ohne die diese nicht läuft.
    #[serde(default)]
    pub braucht: Vec<String>,
    pub dateien: Vec<Packdatei>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Packdatei {
    /// Genaue Versionen oder ein Zweig: `26.4.x` passt auf 26.4, 26.4.1, …
    pub minecraft: Vec<String>,
    /// Mindestversion des Fabric-Loaders
    #[serde(default)]
    pub fabric_ab: Option<String>,
    pub datei: String,
    pub quelle: Quelle,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Quelle {
    /// Liegt dem Launcher bei.
    Mitgeliefert,
    Url {
        url: String,
        sha512: String,
        groesse: u64,
    },
}

impl Packdatei {
    pub fn passt(&self, minecraft: &str) -> bool {
        self.minecraft.iter().any(|v| match v.strip_suffix(".x") {
            Some(zweig) => minecraft
                .strip_prefix(zweig)
                .is_some_and(|rest| rest.is_empty() || rest.starts_with('.')),
            None => v == minecraft,
        })
    }
}

impl Pack {
    pub fn lesen(json: &[u8]) -> Ergebnis<Self> {
        let fehler = |grund: String| Fehler::Manifest {
            grund: grund.into(),
        };
        let pack: Self = serde_json::from_slice(json).map_err(|e| fehler(format!("Pack: {e}")))?;
        if pack.format != FORMAT {
            return Err(fehler(format!("Pack {}", pack.format)));
        }
        for d in pack.mods.iter().flat_map(|m| &m.dateien) {
            if relativ(&d.datei)?.components().count() != 1 || !d.datei.ends_with(".jar") {
                return Err(fehler(format!("Pack: {}", d.datei)));
            }
        }
        Ok(pack)
    }

    /// Das mit dem Launcher gebaute Pack.
    pub fn eingebaut() -> Self {
        Self::lesen(include_bytes!("../pack/salami.json")).expect("eingebautes Pack ist gültig")
    }

    /// Dateien für diese Version. Fehlt eine benötigte Mod oder ist sie abgeschaltet, fällt
    /// auch die weg, die sie braucht.
    pub fn auswahl(
        &self,
        minecraft: &str,
        fabric: &str,
        aus: &HashSet<String>,
    ) -> Ergebnis<Vec<&Packdatei>> {
        let mut da: Vec<(&Packmod, &Packdatei)> = self
            .mods
            .iter()
            .filter(|m| !aus.contains(&m.id))
            .filter_map(|m| Some((m, m.dateien.iter().find(|d| d.passt(minecraft))?)))
            .collect();
        loop {
            let ids: HashSet<_> = da.iter().map(|(m, _)| m.id.clone()).collect();
            let vorher = da.len();
            da.retain(|(m, _)| m.braucht.iter().all(|b| ids.contains(b)));
            if da.len() == vorher {
                break;
            }
        }
        for (m, d) in &da {
            if let Some(ab) = d.fabric_ab.as_ref().filter(|ab| !mindestens(fabric, ab)) {
                return Err(Fehler::FabricZuAlt {
                    mod_name: m.name.clone(),
                    noetig: ab.clone(),
                });
            }
        }
        Ok(da.into_iter().map(|(_, d)| d).collect())
    }
}

impl Kern {
    /// Wo die Datei liegt, wenn sie schon da ist. Lädt nichts.
    pub fn pack_datei(&self, d: &Packdatei, beilagen: &Path) -> Option<PathBuf> {
        let pfad = match &d.quelle {
            Quelle::Url { sha512, .. } => {
                let kurz = relativ(sha512.get(..32)?).ok()?;
                self.ordner.mods().join(kurz).join(&d.datei)
            }
            Quelle::Mitgeliefert => beilagen.join(&d.datei),
        };
        pfad.is_file().then_some(pfad)
    }

    /// Holt die Mods in den Zwischenspeicher (Ordner nach Prüfsumme) und liefert ihre Pfade.
    /// `beilagen` ist der Ordner mit den mitgelieferten Mods.
    pub async fn pack_mods(
        &self,
        dateien: &[&Packdatei],
        beilagen: &Path,
    ) -> Ergebnis<Vec<PathBuf>> {
        let mut pfade = vec![];
        let mut auftraege = vec![];
        for d in dateien {
            let ziel = |sha512: &str| {
                let kurz = relativ(sha512.get(..32).unwrap_or_default())?;
                Ok::<_, Fehler>(self.ordner.mods().join(kurz).join(&d.datei))
            };
            match &d.quelle {
                Quelle::Url {
                    url,
                    sha512,
                    groesse,
                } => {
                    let ziel = ziel(sha512)?;
                    auftraege.push(Auftrag {
                        url: url.clone(),
                        ziel: ziel.clone(),
                        summe: Some(Pruefsumme::Sha512(sha512.clone())),
                        groesse: Some(*groesse),
                        gruendlich: true,
                    });
                    pfade.push(ziel);
                }
                // Kopieren, damit ein Launcher-Update keinem laufenden Spiel die Datei wegnimmt.
                Quelle::Mitgeliefert => {
                    let quelle = beilagen.join(&d.datei);
                    if !quelle.is_file() {
                        return Err(Fehler::BeilageFehlt {
                            datei: d.datei.clone(),
                        });
                    }
                    let von = quelle.clone();
                    let summe = im_hintergrund(move || datei::sha512_datei(&von)).await?;
                    let ziel = ziel(&summe)?;
                    let nach = ziel.clone();
                    im_hintergrund(move || {
                        if datei::stimmt(&nach, None, Some(&Pruefsumme::Sha512(summe)), true) {
                            return Ok(());
                        }
                        datei::kopieren(&quelle, &nach)
                    })
                    .await?;
                    pfade.push(ziel);
                }
            }
        }
        self.lader.alle(Schritt::Mods, auftraege).await?;
        Ok(pfade)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eingebautes_pack_fuer_1_21_11() {
        let p = Pack::eingebaut();
        let namen = |mc: &str, aus: &[&str]| -> Vec<String> {
            let aus = aus.iter().map(|s| s.to_string()).collect();
            p.auswahl(mc, "0.20.1", &aus)
                .unwrap()
                .iter()
                .map(|d| d.datei.clone())
                .collect()
        };
        assert_eq!(namen("1.21.11", &[]).len(), 19);
        assert_eq!(namen("1.8.9", &[]).len(), 0);
        let ohne_api = namen("1.21.11", &["fabric-api"]);
        assert!(
            !ohne_api.iter().any(|n| n.starts_with("salami")),
            "Salami braucht Fabric API"
        );
        assert!(matches!(
            p.auswahl("1.21.11", "0.18.0", &HashSet::new()),
            Err(Fehler::FabricZuAlt { .. })
        ));
    }

    #[test]
    fn zweige() {
        let d = |v: &str| Packdatei {
            minecraft: vec![v.into()],
            fabric_ab: None,
            datei: "a.jar".into(),
            quelle: Quelle::Mitgeliefert,
        };
        assert!(d("26.4.x").passt("26.4") && d("26.4.x").passt("26.4.1"));
        assert!(!d("26.4.x").passt("26.40") && !d("1.21.1").passt("1.21.11"));
    }

    #[test]
    fn boeser_dateiname() {
        let json = br#"{"format":1,"id":"x","name":"x","mods":[{"id":"a","name":"a","dateien":[
            {"minecraft":["1"],"datei":"../a.jar","quelle":{"art":"mitgeliefert"}}]}]}"#;
        assert!(Pack::lesen(json).is_err());
    }

    #[tokio::test]
    async fn fehlende_beilage_wird_benannt() {
        let t = tempfile::tempdir().unwrap();
        let ordner = crate::Ordner::neu(t.path()).unwrap();
        let kern = Kern::neu(ordner, std::sync::Arc::new(|_| {}), crate::Abbruch::new()).unwrap();
        let d = Packdatei {
            minecraft: vec!["1.21.11".into()],
            fabric_ab: None,
            datei: "salami.jar".into(),
            quelle: Quelle::Mitgeliefert,
        };
        let f = kern.pack_mods(&[&d], &t.path().join("weg")).await;
        assert!(matches!(f, Err(Fehler::BeilageFehlt { datei }) if datei == "salami.jar"));
    }
}
