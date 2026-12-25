//! Welche Mods beim nächsten Start laufen, wer wen braucht und was das Salami-Paket ersetzt.

use crate::start::{passt, titel};
use crate::{im_hintergrund, inhalte::still, App, Ergebnis};
use salami_core::pack::{Packdatei, Packmod};
use salami_daten::modell::{InhaltArt, Lader, Profil};
use salami_inhalte::metadaten::{bezug, mod_lesen, Bezug};
use salami_inhalte::plattform::passende_lader;
use serde::Serialize;
use std::collections::{BTreeSet, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::SystemTime;
use uuid::Uuid;

/// Wo sich eine Mod schalten lässt
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "ort", rename_all = "snake_case")]
pub enum Modort {
    Inhalt { id: Uuid },
    Eigene { kennung: String },
    Paket { id: String },
}

/// Eine eingeschaltete, vorhandene Mod
#[derive(Clone, Debug)]
pub struct Mod {
    pub name: String,
    pub ort: Modort,
    pub pfad: PathBuf,
    pub bezug: Bezug,
}

/// Diese Mod des Pakets kommt nicht zum Zug, weil der Spieler dieselbe selbst hat.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Ersetzt {
    pub paket: String,
    pub eintrag: Modort,
}

impl App {
    /// Eingeschaltete Mods des Spielers mit Datei, eigene zuerst (so lädt sie auch der Start)
    fn spielermods(&self, p: &Profil) -> Ergebnis<Vec<(String, Modort, PathBuf)>> {
        let dienste = self.dienste(&still())?;
        let ordner = self.daten.ordner.spielordner(p)?;
        let liste = self.daten.inhalte(p.id)?.inhalte;
        let lader = passende_lader(p.loader);
        let mut raus = vec![];
        for d in dienste.eigene_dateien(&ordner, &liste)? {
            let geht = d.angaben.is_empty() || d.angaben.iter().any(|a| lader.contains(&a.lader));
            if d.art != InhaltArt::Mod || !d.an || !geht {
                continue;
            }
            let rest = d.pfad.strip_prefix(&ordner).unwrap_or(&d.pfad);
            let kennung = rest.to_string_lossy().replace('\\', "/");
            let name = d.angaben.first().map(|a| a.name.clone());
            raus.push((name.unwrap_or(d.name), Modort::Eigene { kennung }, d.pfad));
        }
        for i in &liste {
            if i.kind != InhaltArt::Mod || !i.enabled || !passt(i, p) {
                continue;
            }
            if let Some(pfad) = dienste.pfad(i, &ordner)?.filter(|p| p.is_file()) {
                raus.push((titel(i), Modort::Inhalt { id: i.id }, pfad));
            }
        }
        Ok(raus)
    }

    /// Mods des Salami-Pakets, die in diesem Profil an sind
    fn paketmods(&self, p: &Profil) -> Vec<(&Packmod, &Packdatei)> {
        if !p.client_pack || p.loader != Lader::Fabric {
            return vec![];
        }
        let aus: HashSet<String> = p
            .disabled_pack_mods
            .iter()
            .filter(|m| m.game_version == p.game_version && m.loader == p.loader)
            .map(|m| m.mod_id.clone())
            .collect();
        // Auf die Loader-Version kommt es hier nicht an.
        let an = self.pack.auswahl(&p.game_version, "999", &aus);
        let an: HashSet<_> = an.unwrap_or_default().iter().map(|d| &d.datei).collect();
        let datei = |m: &'_ Packmod| m.dateien.iter().position(|d| d.passt(&p.game_version));
        self.pack
            .mods
            .iter()
            .filter_map(|m| Some((m, &m.dateien[datei(m)?])))
            .filter(|(_, d)| an.contains(&d.datei))
            .collect()
    }

    /// Alles, was beim Start geladen würde und schon auf der Platte liegt
    pub(crate) fn aktive_mods(&self, id: Uuid) -> Ergebnis<Vec<Mod>> {
        let p = self.daten.profil(id)?;
        let lader = passende_lader(p.loader);
        let mut alle = self.spielermods(&p)?;
        for (m, d) in self.paketmods(&p) {
            if let Some(pfad) = self.kern.pack_datei(d, &self.beilagen) {
                alle.push((m.name.clone(), Modort::Paket { id: m.id.clone() }, pfad));
            }
        }
        let mut gesehen: HashSet<String> = HashSet::new();
        let mods = alle.into_iter().map(|(name, ort, pfad)| Mod {
            bezug: gelesen(&pfad, lader).1.clone(),
            name,
            ort,
            pfad,
        });
        // Doppelte lädt der Start nur einmal, siehe `ladeliste`.
        Ok(mods
            .filter(|m| {
                let haupt = &gelesen(&m.pfad, lader).0;
                let neu = !haupt.iter().any(|id| gesehen.contains(id));
                gesehen.extend(haupt.iter().cloned());
                neu
            })
            .collect())
    }

    /// Eingeschaltete Mods, denen ohne die genannten etwas fehlen würde. Leer auch, wenn sich eine Datei
    /// nicht lesen lässt oder noch nie geladen wurde.
    pub async fn gebraucht_von(&self, id: Uuid, weg: Vec<Modort>) -> Ergebnis<Vec<String>> {
        let app = self.clone();
        im_hintergrund(move || {
            let p = app.daten.profil(id)?;
            let paket = app.paketmods(&p).into_iter().map(|(m, _)| m.id.clone());
            let paket = paket
                .filter(|id| !weg.contains(&Modort::Paket { id: id.clone() }))
                .collect();
            Ok(betroffene(&app.aktive_mods(id)?, &weg, &paket))
        })
        .await
    }

    /// Mods des Salami-Pakets, an deren Stelle eine des Spielers läuft
    pub async fn paket_ersetzt(&self, id: Uuid) -> Ergebnis<Vec<Ersetzt>> {
        let app = self.clone();
        im_hintergrund(move || {
            let p = app.daten.profil(id)?;
            let paket = app.paketmods(&p);
            if paket.is_empty() {
                return Ok(vec![]);
            }
            let lader = passende_lader(p.loader);
            let ids = |pfad: &PathBuf| gelesen(pfad, lader).0.clone();
            let spieler: Vec<_> = app
                .spielermods(&p)?
                .into_iter()
                .map(|(_, ort, pfad)| (ort, ids(&pfad)))
                .collect();
            let mut raus = vec![];
            for (m, d) in paket {
                let mut eigene = app
                    .kern
                    .pack_datei(d, &app.beilagen)
                    .map_or(vec![], |p| ids(&p));
                if eigene.is_empty() {
                    eigene.push(m.id.clone());
                }
                let treffer = spieler
                    .iter()
                    .find(|(_, l)| l.iter().any(|i| eigene.contains(i)));
                if let Some((ort, _)) = treffer {
                    raus.push(Ersetzt {
                        paket: m.id.clone(),
                        eintrag: ort.clone(),
                    });
                }
            }
            Ok(raus)
        })
        .await
    }
}

type Gelesen = Arc<(Vec<String>, Bezug)>;

/// Eigene IDs und Bezüge einer Mod-Datei. Gemerkt, denn gefragt wird bei jedem Klick auf einen Schalter.
fn gelesen(pfad: &Path, lader: &[Lader]) -> Gelesen {
    type Marke = (PathBuf, Option<SystemTime>, u64, Vec<Lader>);
    static M: Mutex<Option<HashMap<Marke, Gelesen>>> = Mutex::new(None);
    let m = pfad.metadata().ok();
    let marke = (
        pfad.to_owned(),
        m.as_ref().and_then(|m| m.modified().ok()),
        m.map_or(0, |m| m.len()),
        lader.to_vec(),
    );
    let offen = || M.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(g) = offen().as_ref().and_then(|t| t.get(&marke)) {
        return g.clone();
    }
    let ids = mod_lesen(pfad).unwrap_or_default();
    let ids = ids.into_iter().map(|a| a.id).collect();
    let g = Arc::new((ids, bezug(pfad, lader)));
    let mut t = offen();
    let t = t.get_or_insert_default();
    if t.len() > 5000 {
        t.clear();
    }
    t.insert(marke, g.clone());
    g
}

/// `paket`: Kennungen, die das Salami-Paket einspringen lässt, sobald die Mod des Spielers aus ist
fn betroffene(mods: &[Mod], weg: &[Modort], paket: &BTreeSet<String>) -> Vec<String> {
    let (gehen, bleiben): (Vec<&Mod>, Vec<&Mod>) = mods.iter().partition(|m| weg.contains(&m.ort));
    let noch_da: BTreeSet<&String> = bleiben
        .iter()
        .flat_map(|m| &m.bezug.ids)
        .chain(paket)
        .collect();
    let fehlt: BTreeSet<&String> = gehen
        .iter()
        .filter(|m| !m.bezug.ids.iter().any(|i| paket.contains(i)))
        .flat_map(|m| &m.bezug.ids)
        .filter(|i| !noch_da.contains(i))
        .collect();
    let mut namen: Vec<String> = bleiben
        .iter()
        .filter(|m| m.bezug.braucht.iter().any(|b| fehlt.contains(b)))
        .map(|m| m.name.clone())
        .collect();
    namen.sort();
    namen.dedup();
    namen
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testfeld::Feld;
    use std::io::Write;

    fn jar(pfad: PathBuf, json: &str) {
        std::fs::create_dir_all(pfad.parent().unwrap()).unwrap();
        let mut z = zip::ZipWriter::new(std::fs::File::create(pfad).unwrap());
        let opt = zip::write::SimpleFileOptions::default();
        z.start_file("fabric.mod.json", opt).unwrap();
        z.write_all(json.as_bytes()).unwrap();
        z.finish().unwrap();
    }
    fn eigene(k: &str) -> Modort {
        Modort::Eigene { kennung: k.into() }
    }

    #[tokio::test]
    async fn wer_braucht_wen() {
        let f = Feld::neu().await;
        let (id, o) = f.profil("a");
        jar(
            o.join("mods/bib.jar"),
            r#"{"id":"bib","provides":["altebib"]}"#,
        );
        jar(
            o.join("mods/karte.jar"),
            r#"{"id":"karte","name":"Karte","depends":{"altebib":"*"}}"#,
        );
        jar(
            o.join("mods/aus.jar.disabled"),
            r#"{"id":"aus","name":"Aus","depends":{"bib":"*"}}"#,
        );
        jar(
            o.join("mods/forge.jar"),
            r#"{"id":"egal","name":"Egal","depends":{"minecraft":"*"}}"#,
        );
        let weg = |k: &str| f.app.gebraucht_von(id, vec![eigene(k)]);
        assert_eq!(weg("mods/bib.jar").await.unwrap(), ["Karte"]);
        assert!(weg("mods/karte.jar").await.unwrap().is_empty());
        // Beide zusammen: Es bleibt niemand, dem etwas fehlt.
        let beide = vec![eigene("mods/bib.jar"), eigene("mods/karte.jar")];
        assert!(f.app.gebraucht_von(id, beide).await.unwrap().is_empty());
        // Eine zweite Quelle springt ein.
        jar(o.join("custom_mods/bib2.jar"), r#"{"id":"altebib"}"#);
        assert!(weg("mods/bib.jar").await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn eigene_statt_paket() {
        let f = Feld::neu().await;
        let (id, o) = f.profil("a");
        f.app
            .lesen(move |d| {
                d.aendern(id, None, |p| {
                    p.client_pack = true;
                    p.game_version = "1.21.11".into();
                })
            })
            .await
            .unwrap();
        jar(o.join("mods/api.jar"), r#"{"id":"fabric-api"}"#);
        jar(
            o.join("mods/karte.jar"),
            r#"{"id":"karte","depends":{"fabric-api":"*"}}"#,
        );
        let e = f.app.paket_ersetzt(id).await.unwrap();
        assert_eq!(e.len(), 1);
        assert_eq!(
            (e[0].paket.as_str(), &e[0].eintrag),
            ("fabric-api", &eigene("mods/api.jar"))
        );
        // Ohne die eigene gilt wieder die des Pakets, also fehlt niemandem etwas.
        let weg = vec![eigene("mods/api.jar")];
        assert!(f.app.gebraucht_von(id, weg).await.unwrap().is_empty());
    }
}
