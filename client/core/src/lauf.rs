//! Ein Lauf ist ein gestartetes Spiel. Sein Ordner `logs/game/<id>` hält `lauf.json` und das
//! Protokoll; der Begleiter schreibt beides, der Launcher liest nur.

use crate::abschnitt::{self, Abschnitt};
use crate::lader::Modlader;
use crate::system::{self, Prozessmarke};
use crate::{datei, Ergebnis, Fehler, Kern};
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::time::Duration;

pub(crate) const PROTOKOLL: &str = "spiel.log";
/// Liegt im Laufordner, wenn der Spieler das Spiel über den Launcher beendet.
pub(crate) const BEENDEN: &str = "beenden";

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Lauf {
    pub id: String,
    pub profil: String,
    pub minecraft: String,
    #[serde(default)]
    pub lader: Option<Modlader>,
    pub spielordner: PathBuf,
    /// Unix-Millisekunden
    pub begonnen: i64,
    #[serde(default)]
    pub spiel: Option<Prozessmarke>,
    #[serde(default)]
    pub begleiter: Option<Prozessmarke>,
    #[serde(default)]
    pub ende: Option<Ende>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Ende {
    pub dauer_sekunden: u64,
    pub code: Option<i32>,
    pub signal: Option<i32>,
    pub grund: Endegrund,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Endegrund {
    /// Im Spiel beendet
    Normal,
    /// Über den Launcher oder vom System geordnet beendet
    Beendet,
    /// Mit Absturzbericht, falls es einen gibt
    Absturz { bericht: Option<PathBuf> },
}

impl Lauf {
    pub fn laeuft(&self) -> bool {
        self.ende.is_none()
            && (self.spiel.as_ref().is_some_and(Prozessmarke::lebt)
                || self.begleiter.as_ref().is_some_and(Prozessmarke::lebt))
    }

    pub(crate) fn lesen(ordner: &Path) -> Option<Self> {
        serde_json::from_slice(&fs::read(ordner.join("lauf.json")).ok()?).ok()
    }

    pub(crate) fn speichern(&self, ordner: &Path) -> Ergebnis<()> {
        let daten = serde_json::to_vec_pretty(self).expect("Lauf ist JSON");
        datei::schreiben(&ordner.join("lauf.json"), &daten)
    }

    pub fn speicher(&self) -> Option<u64> {
        system::speicher_von(self.spiel.as_ref()?.pid)
    }
}

impl Kern {
    pub fn laufordner(&self, id: &str) -> Ergebnis<PathBuf> {
        let ok = !id.is_empty() && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
        let ordner = self.ordner.laeufe().join(id);
        if ok && ordner.is_dir() {
            Ok(ordner)
        } else {
            Err(Fehler::LaufUnbekannt { id: id.into() })
        }
    }

    /// Alle aufgezeichneten Läufe, neueste zuerst.
    pub fn laeufe(&self) -> Vec<Lauf> {
        let mut alle: Vec<_> = fs::read_dir(self.ordner.laeufe())
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| Lauf::lesen(&e.path()))
            .collect();
        alle.sort_by_key(|l| std::cmp::Reverse(l.begonnen));
        alle
    }

    pub fn laufende(&self) -> Vec<Lauf> {
        self.laeufe().into_iter().filter(Lauf::laeuft).collect()
    }

    pub fn lauf(&self, id: &str) -> Ergebnis<Lauf> {
        Lauf::lesen(&self.laufordner(id)?).ok_or(Fehler::LaufUnbekannt { id: id.into() })
    }

    /// Wartet, bis das Spiel zu Ende ist. Der Begleiter schreibt den Grund.
    pub async fn warten(&self, id: &str) -> Ergebnis<Lauf> {
        loop {
            let l = self.lauf(id)?;
            if !l.laeuft() {
                // Zwischen Lesen und Prüfen kann der Begleiter fertig geworden sein.
                return self.lauf(id);
            }
            tokio::time::sleep(Duration::from_millis(500)).await;
        }
    }

    /// Bittet das Spiel um das Ende, damit es Welten speichern kann, und erzwingt es erst nach 20 Sekunden.
    pub async fn beenden(&self, id: &str) -> Ergebnis<()> {
        let ordner = self.laufordner(id)?;
        let lauf = self.lauf(id)?;
        let Some(marke) = lauf.spiel.filter(Prozessmarke::lebt) else {
            return Err(Fehler::LaufUnbekannt { id: id.into() });
        };
        datei::schreiben(&ordner.join(BEENDEN), b"")?;
        for (hart, sekunden) in [(false, 20), (true, 5)] {
            // Direkt vor jedem Signal prüfen: die Nummer könnte inzwischen neu vergeben sein.
            if !marke.lebt() {
                return Ok(());
            }
            // Noch kein Fenster da: Dann gibt es auch nichts zu speichern.
            if !system::beenden(marke.pid, hart) && !hart {
                continue;
            }
            for _ in 0..sekunden * 5 {
                if !marke.lebt() {
                    return Ok(());
                }
                tokio::time::sleep(Duration::from_millis(200)).await;
            }
        }
        Err(Fehler::Beenden)
    }

    /// Mitgeschriebene Ausgabe eines Laufs, nach dem Ende gepackt.
    pub fn protokolldatei(&self, id: &str) -> Ergebnis<PathBuf> {
        let ordner = self.laufordner(id)?;
        let pfad = ordner.join(PROTOKOLL);
        let gepackt = ordner.join(format!("{PROTOKOLL}.gz"));
        Ok(if pfad.is_file() || !gepackt.is_file() {
            pfad
        } else {
            gepackt
        })
    }

    /// Liest das Protokoll stückweise, siehe [`abschnitt::lesen`].
    pub fn protokoll(&self, id: &str, marke: i64, menge: usize) -> Ergebnis<Abschnitt> {
        let pfad = self.protokolldatei(id)?;
        // Zwischen Nachsehen und Öffnen kann es gerade gepackt worden sein.
        abschnitt::lesen(&pfad, marke, menge, true)
            .or_else(|_| {
                abschnitt::lesen(
                    &self.protokolldatei(id).unwrap_or(pfad.clone()),
                    marke,
                    menge,
                    true,
                )
            })
            .map_err(|e| Fehler::datei(&pfad, e))
    }

    /// Packt Protokolle beendeter Läufe und löscht die ältesten.
    pub fn laeufe_aufraeumen(&self, behalten: usize) {
        let fertige = self.laeufe().into_iter().filter(|l| !l.laeuft());
        for (i, l) in fertige.enumerate() {
            let Ok(ordner) = self.laufordner(&l.id) else {
                continue;
            };
            if i >= behalten {
                let _ = fs::remove_dir_all(ordner);
            } else {
                let _ = packen(&ordner.join(PROTOKOLL));
            }
        }
    }
}

fn packen(pfad: &Path) -> std::io::Result<()> {
    let mut quelle = File::open(pfad)?;
    let ziel = pfad.with_extension("log.gz");
    let mut gz = flate2::write::GzEncoder::new(File::create(&ziel)?, Default::default());
    std::io::copy(&mut quelle, &mut gz)?;
    gz.finish()?;
    fs::remove_file(pfad)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Abbruch, Ordner};
    use std::sync::Arc;

    fn kern(o: &Path) -> Kern {
        Kern::neu(Ordner::neu(o).unwrap(), Arc::new(|_| {}), Abbruch::new()).unwrap()
    }

    fn lauf(k: &Kern, id: &str, begonnen: i64, spiel: Option<Prozessmarke>) {
        let l = Lauf {
            id: id.into(),
            profil: "p".into(),
            minecraft: "1".into(),
            lader: None,
            spielordner: "/s".into(),
            begonnen,
            spiel,
            begleiter: None,
            ende: None,
        };
        let o = k.ordner.laeufe().join(id);
        l.speichern(&o).unwrap();
        fs::write(o.join(PROTOKOLL), "eins\nzwei\nhalb").unwrap();
    }

    #[tokio::test]
    async fn erkennt_nur_den_echten_prozess() {
        let o = tempfile::tempdir().unwrap();
        let k = kern(o.path());
        let ich = Prozessmarke::von(std::process::id()).unwrap();
        lauf(&k, "a", 1, Some(ich.clone()));
        lauf(
            &k,
            "b",
            2,
            Some(Prozessmarke {
                start: "alt".into(),
                ..ich
            }),
        );
        let ids: Vec<_> = k.laufende().into_iter().map(|l| l.id).collect();
        assert_eq!(ids, ["a"]);
        // Wiederverwendete Nummer: der fremde Prozess (hier dieser Test) bleibt unangetastet.
        assert!(k.beenden("b").await.is_err());
        assert!(k.beenden("../a").await.is_err());
    }

    #[test]
    fn protokoll_in_stuecken_und_gepackt() {
        let o = tempfile::tempdir().unwrap();
        let k = kern(o.path());
        lauf(&k, "a", 2, None);
        lauf(&k, "b", 1, None);
        let p = |marke, menge| {
            let a = k.protokoll("a", marke, menge).unwrap();
            (a.text, a.marke)
        };
        assert_eq!(p(0, 7), ("eins\n".into(), 5));
        assert_eq!(p(5, 100), ("zwei\n".into(), 10));
        assert_eq!(p(10, 100), (String::new(), 10));
        k.laeufe_aufraeumen(1);
        assert!(k.lauf("b").is_err(), "ältester Lauf gelöscht");
        assert!(!k.ordner.laeufe().join("a").join(PROTOKOLL).exists());
        assert_eq!(p(5, 100), ("zwei\n".into(), 10));
        assert!(k.protokoll("../a", 0, 100).is_err());
    }
}
