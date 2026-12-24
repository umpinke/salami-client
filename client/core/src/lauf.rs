//! Ein Lauf ist ein gestartetes Spiel. Sein Ordner `logs/game/<id>` hält `lauf.json` und das
//! Protokoll; der Begleiter schreibt beides, der Launcher liest nur.

use crate::lader::Modlader;
use crate::system::{self, Prozessmarke};
use crate::{datei, Ergebnis, Fehler, Kern};
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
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
    fn laufordner(&self, id: &str) -> Ergebnis<PathBuf> {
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

    /// Bittet das Spiel um das Ende und erzwingt es nach zehn Sekunden.
    pub async fn beenden(&self, id: &str) -> Ergebnis<()> {
        let ordner = self.laufordner(id)?;
        let lauf = self.lauf(id)?;
        let Some(marke) = lauf.spiel.filter(Prozessmarke::lebt) else {
            return Err(Fehler::LaufUnbekannt { id: id.into() });
        };
        datei::schreiben(&ordner.join(BEENDEN), b"")?;
        for (hart, sekunden) in [(false, 10), (true, 5)] {
            // Direkt vor jedem Signal prüfen: die Nummer könnte inzwischen neu vergeben sein.
            if !marke.lebt() {
                return Ok(());
            }
            system::beenden(marke.pid, hart);
            for _ in 0..sekunden * 5 {
                if !marke.lebt() {
                    return Ok(());
                }
                tokio::time::sleep(Duration::from_millis(200)).await;
            }
        }
        Err(Fehler::Beenden)
    }

    /// Liest das Protokoll ab einer Marke, höchstens `menge` Bytes und nur ganze Zeilen.
    /// Liefert Text und nächste Marke; so bleibt auch ein riesiges Protokoll flüssig.
    pub fn protokoll(&self, id: &str, marke: u64, menge: usize) -> Ergebnis<(String, u64)> {
        let ordner = self.laufordner(id)?;
        let pfad = ordner.join(PROTOKOLL);
        let gepackt = ordner.join(format!("{PROTOKOLL}.gz"));
        let lesen = || -> std::io::Result<Vec<u8>> {
            let mut daten = vec![];
            if let Ok(mut d) = File::open(&pfad) {
                d.seek(SeekFrom::Start(marke))?;
                d.take(menge as u64).read_to_end(&mut daten)?;
            } else {
                let mut d = flate2::read::GzDecoder::new(File::open(&gepackt)?);
                std::io::copy(&mut (&mut d).take(marke), &mut std::io::sink())?;
                d.take(menge as u64).read_to_end(&mut daten)?;
            }
            Ok(daten)
        };
        let mut daten = lesen().map_err(|e| Fehler::datei(&pfad, e))?;
        let voll = daten.len() == menge;
        match daten.iter().rposition(|b| *b == b'\n') {
            Some(i) => daten.truncate(i + 1),
            None if voll => {}
            None => daten.clear(),
        }
        let neu = marke + daten.len() as u64;
        Ok((String::from_utf8_lossy(&daten).into_owned(), neu))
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
        assert_eq!(k.protokoll("a", 0, 7).unwrap(), ("eins\n".into(), 5));
        assert_eq!(k.protokoll("a", 5, 100).unwrap(), ("zwei\n".into(), 10));
        assert_eq!(k.protokoll("a", 10, 100).unwrap(), (String::new(), 10));
        k.laeufe_aufraeumen(1);
        assert!(k.lauf("b").is_err(), "ältester Lauf gelöscht");
        assert!(!k.ordner.laeufe().join("a").join(PROTOKOLL).exists());
        assert_eq!(k.protokoll("a", 5, 100).unwrap(), ("zwei\n".into(), 10));
    }
}
