//! Platz schaffen. Jeder Posten nennt feste eigene Orte; Welten, Profile, Mods und Papierkorb gehören nie dazu.

use crate::laeufe::VERBUCHT;
use crate::{im_hintergrund, App, Ergebnis, Fehler};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

const WARTEN: Duration = Duration::from_secs(3);
const LAEUFE_BEHALTEN: usize = 5;
/// Jüngeres könnte einem zweiten Programm gehören.
const TAG: Duration = Duration::from_secs(86_400);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Aufraeumart {
    /// Vorschaubilder der Screenshots
    Zwischenspeicher,
    /// Bibliotheken, die der nächste Start neu entpackt
    Entpacktes,
    /// Protokolle früherer Läufe
    Laeufe,
    /// Abgebrochene Downloads und Installationen
    Reste,
}

pub const ARTEN: [Aufraeumart; 4] = [
    Aufraeumart::Zwischenspeicher,
    Aufraeumart::Entpacktes,
    Aufraeumart::Laeufe,
    Aufraeumart::Reste,
];

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Menge {
    pub dateien: u64,
    pub bytes: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct Posten {
    pub art: Aufraeumart,
    #[serde(flatten)]
    pub menge: Menge,
}

/// Einträge eines echten Ordners; ist er selbst eine Verknüpfung, zählt nichts darin.
fn eintraege(ordner: &Path) -> Vec<PathBuf> {
    if !fs::symlink_metadata(ordner).is_ok_and(|m| m.is_dir()) {
        return vec![];
    }
    let l = fs::read_dir(ordner).into_iter().flatten().flatten();
    l.map(|e| e.path()).collect()
}

fn alt(p: &Path) -> bool {
    let zeit = fs::symlink_metadata(p).and_then(|m| m.modified()).ok();
    zeit.and_then(|z| z.elapsed().ok()).is_some_and(|a| a > TAG)
}

fn menge(p: &Path) -> Menge {
    match fs::symlink_metadata(p) {
        Ok(m) if m.is_dir() => eintraege(p).iter().fold(Menge::default(), |s, e| {
            let m = menge(e);
            Menge {
                dateien: s.dateien + m.dateien,
                bytes: s.bytes + m.bytes,
            }
        }),
        Ok(m) => Menge {
            dateien: 1,
            bytes: if m.is_file() { m.len() } else { 0 },
        },
        Err(_) => Menge::default(),
    }
}

/// `.salami-<Prozess>-<Nummer>.tmp`, siehe `salami_core::datei`
fn zwischendateien(ordner: &Path, raus: &mut Vec<PathBuf>) {
    for p in eintraege(ordner) {
        let name = p.file_name().unwrap_or_default().to_string_lossy();
        if fs::symlink_metadata(&p).is_ok_and(|m| m.is_dir()) {
            zwischendateien(&p, raus);
        } else if name.starts_with(".salami-") && name.ends_with(".tmp") && alt(&p) {
            raus.push(p);
        }
    }
}

impl App {
    fn loeschbar(&self, art: Aufraeumart) -> Vec<PathBuf> {
        let o = &self.kern.ordner;
        match art {
            Aufraeumart::Zwischenspeicher => {
                eintraege(&self.daten.ordner.meta.join("screenshot_cache"))
            }
            Aufraeumart::Entpacktes => {
                let mut l = eintraege(&o.natives());
                l.retain(|p| p.join(".fertig").is_file());
                l
            }
            Aufraeumart::Laeufe => {
                let beendet = self.kern.laeufe().into_iter().filter(|l| !l.laeuft());
                beendet
                    .skip(LAEUFE_BEHALTEN)
                    .filter_map(|l| self.kern.laufordner(&l.id).ok())
                    // Sonst ginge die Spielzeit dieses Laufs verloren.
                    .filter(|o| o.join(VERBUCHT).is_file())
                    .collect()
            }
            Aufraeumart::Reste => {
                let mut l = vec![];
                for ordner in [
                    o.versionen(),
                    o.bibliotheken(),
                    o.assets(),
                    o.mods(),
                    o.java(),
                ] {
                    zwischendateien(&ordner, &mut l);
                }
                l.extend(
                    eintraege(&o.meta.join("installer"))
                        .into_iter()
                        .filter(|p| alt(p)),
                );
                let halb = |p: &PathBuf| {
                    let e = p.extension().unwrap_or_default().to_string_lossy();
                    ["gz", "zip", "neu"].contains(&&*e) && alt(p)
                };
                for p in eintraege(&o.java()) {
                    l.extend(eintraege(&p).into_iter().filter(|p| p.is_dir() && halb(p)));
                    if p.is_file() && halb(&p) {
                        l.push(p);
                    }
                }
                l
            }
        }
    }

    fn posten(&self, art: Aufraeumart) -> Menge {
        self.loeschbar(art).iter().fold(Menge::default(), |s, p| {
            let m = menge(p);
            Menge {
                dateien: s.dateien + m.dateien,
                bytes: s.bytes + m.bytes,
            }
        })
    }

    pub async fn aufraeumen_pruefen(&self) -> Ergebnis<Vec<Posten>> {
        let app = self.clone();
        im_hintergrund(move || {
            let posten = |art| Posten {
                art,
                menge: app.posten(art),
            };
            Ok(ARTEN.map(posten).into())
        })
        .await
    }

    /// Liefert, was wirklich frei wurde. Solange aufgeräumt wird, wartet jeder Start.
    pub async fn aufraeumen(&self, arten: Vec<Aufraeumart>) -> Ergebnis<Menge> {
        // Eine gerade angehaltene Java-Aktualisierung braucht einen Moment.
        let sperre = tokio::time::timeout(WARTEN, self.java.clone().write_owned()).await;
        let sperre = sperre.map_err(|_| Fehler::SpielLaeuft)?;
        let app = self.clone();
        im_hintergrund(move || {
            let _allein = sperre;
            app.nichts_laeuft()?;
            let mut frei = Menge::default();
            for art in ARTEN.into_iter().filter(|a| arten.contains(a)) {
                for p in app.loeschbar(art) {
                    let vorher = menge(&p);
                    // Verknüpfungen verschwinden, ihre Ziele bleiben. Was klemmt, bleibt eben liegen.
                    let _ = match fs::symlink_metadata(&p) {
                        Ok(m) if m.is_dir() => fs::remove_dir_all(&p),
                        _ => fs::remove_file(&p),
                    };
                    let rest = menge(&p);
                    frei.dateien += vorher.dateien.saturating_sub(rest.dateien);
                    frei.bytes += vorher.bytes.saturating_sub(rest.bytes);
                }
            }
            log::info!("Aufgeräumt: {} Dateien, {} Bytes", frei.dateien, frei.bytes);
            Ok(frei)
        })
        .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testfeld::Feld;
    use std::time::SystemTime;

    fn datei(p: &Path, text: &str, alt: bool) {
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, text).unwrap();
        if alt {
            let d = fs::File::options().write(true).open(p).unwrap();
            d.set_modified(SystemTime::now() - TAG * 2).unwrap();
        }
    }

    #[tokio::test]
    async fn nur_was_weg_darf() {
        let f = Feld::neu().await;
        let (id, o) = f.profil("A");
        let meta = f.app.kern.ordner.meta.clone();
        let bleibt = [
            o.join("saves/w/level.dat"),
            o.join("custom_mods/a.jar"),
            o.join("screenshots/.salami-1-1.tmp"),
            meta.join("trash/x"),
            meta.join("mod_cache/ab/mod.jar"),
            meta.join("libraries/a.jar"),
            meta.join("natives/fremd/x.so"),
            meta.join("java/adoptium-21/x64/lib/src.zip"),
            meta.join("sync_packs/p/master/saves/level.dat"),
        ];
        for p in &bleibt {
            datei(p, "x", true);
        }
        let jung = meta.join("libraries/.salami-1-2.tmp");
        datei(&jung, "x", false);
        let weg = [
            meta.join("screenshot_cache/a.jpg"),
            meta.join("natives/1.8.9-x/.fertig"),
            meta.join("libraries/tief/.salami-1-3.tmp"),
            meta.join("java/jre.tar.gz"),
        ];
        for p in &weg {
            datei(p, "1234", true);
        }
        #[cfg(unix)]
        std::os::unix::fs::symlink(o.join("saves"), meta.join("screenshot_cache/link")).unwrap();
        let laeufe: Vec<_> = (0..8)
            .map(|i| f.lauf(&format!("l{i}"), id, i, "x"))
            .collect();
        fs::remove_file(laeufe[1].join(VERBUCHT)).unwrap();

        let vorher = f.app.aufraeumen_pruefen().await.unwrap();
        assert!(vorher.iter().all(|p| p.menge.dateien > 0), "{vorher:?}");
        let nur = f.app.aufraeumen(vec![Aufraeumart::Reste]).await.unwrap();
        assert_eq!(nur, vorher[3].menge);
        assert_eq!(
            nur,
            Menge {
                dateien: 2,
                bytes: 8
            }
        );
        assert!(weg[0].exists(), "nur das Gewählte");
        f.app.aufraeumen(ARTEN.into()).await.unwrap();
        for p in &weg {
            assert!(!p.exists(), "{}", p.display());
        }
        for p in bleibt.iter().chain([&jung]) {
            assert!(p.exists(), "{}", p.display());
        }
        let da: Vec<_> = laeufe.iter().map(|l| l.exists()).collect();
        assert_eq!(da, [false, true, false, true, true, true, true, true]);
        let nachher = f.app.aufraeumen_pruefen().await.unwrap();
        assert!(nachher.iter().all(|p| p.menge == Menge::default()));
    }

    #[tokio::test]
    async fn nie_waehrend_etwas_laeuft() {
        let f = Feld::neu().await;
        let (id, _) = f.profil("A");
        let _start = f.app.java.read().await;
        let r = f.app.aufraeumen(ARTEN.into()).await;
        assert!(matches!(r, Err(Fehler::SpielLaeuft)));
        drop(_start);
        let o = f.lauf("laeuft", id, 1, "x");
        let mut l = f.app.kern.lauf("laeuft").unwrap();
        l.ende = None;
        l.spiel = salami_core::system::Prozessmarke::von(std::process::id());
        fs::write(o.join("lauf.json"), serde_json::to_vec(&l).unwrap()).unwrap();
        let r = f.app.aufraeumen(ARTEN.into()).await;
        assert!(matches!(r, Err(Fehler::SpielLaeuft)));
    }
}
