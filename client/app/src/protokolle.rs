//! Protokolldateien eines Profils: Minecrafts eigene, Absturzberichte und die Ausgabe früherer Läufe.

use crate::{im_hintergrund, App, Ergebnis};
use salami_core::abschnitt::{self, Abschnitt};
use salami_core::protokoll::Schwaerzer;
use salami_core::Fehler as Kernfehler;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use uuid::Uuid;

/// So lange nach der letzten Änderung gilt eine Datei als noch in Arbeit.
const FRISCH: Duration = Duration::from_secs(5);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Protokollart {
    /// `latest.log`
    Aktuell,
    Aelter,
    Absturz,
    /// Vom Launcher mitgeschriebene Ausgabe
    Lauf,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Protokolldatei {
    /// Kennung für alle anderen Aufrufe, kein Pfad
    pub datei: String,
    pub name: String,
    pub art: Protokollart,
    pub bytes: u64,
    pub gepackt: bool,
    /// Unix-Millisekunden
    pub geaendert: i64,
}

type Fund = (Protokolldatei, PathBuf);

fn ansehen(datei: String, name: String, art: Protokollart, pfad: PathBuf) -> Option<Fund> {
    // Folgt keiner Verknüpfung.
    let m = fs::symlink_metadata(&pfad).ok().filter(|m| m.is_file())?;
    let geaendert = m.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
    let eintrag = Protokolldatei {
        gepackt: name.ends_with(".gz") || pfad.extension().is_some_and(|e| e == "gz"),
        datei,
        name,
        art,
        bytes: m.len(),
        geaendert: geaendert.as_millis() as i64,
    };
    Some((eintrag, pfad))
}

fn ist_java_absturz(name: &str) -> bool {
    name.starts_with("hs_err_") && name.ends_with(".log")
}

/// Einträge eines Ordners, sofern er nicht über eine Verknüpfung aus dem Spielordner herausführt.
fn dateien(spielordner: &Path, unter: &str) -> Vec<(String, PathBuf)> {
    let ordner = spielordner.join(unter);
    let drin = match (ordner.canonicalize(), spielordner.canonicalize()) {
        (Ok(o), Ok(s)) => o.starts_with(s),
        _ => false,
    };
    if !drin {
        return vec![];
    }
    let eintraege = fs::read_dir(&ordner).into_iter().flatten().flatten();
    eintraege
        .filter_map(|e| Some((e.file_name().into_string().ok()?, e.path())))
        .collect()
}

fn im_spielordner(o: &Path) -> Vec<Fund> {
    let mut l = vec![];
    for (name, pfad) in dateien(o, "logs") {
        let art = match name.as_str() {
            "latest.log" => Protokollart::Aktuell,
            n if n.ends_with(".log") || n.ends_with(".log.gz") => Protokollart::Aelter,
            _ => continue,
        };
        l.extend(ansehen(format!("logs/{name}"), name, art, pfad));
    }
    for (name, pfad) in dateien(o, "crash-reports") {
        if name.ends_with(".txt") || name.ends_with(".log") {
            let datei = format!("crash-reports/{name}");
            l.extend(ansehen(datei, name, Protokollart::Absturz, pfad));
        }
    }
    for (name, pfad) in dateien(o, "") {
        if ist_java_absturz(&name) {
            l.extend(ansehen(name.clone(), name, Protokollart::Absturz, pfad));
        }
    }
    l
}

impl App {
    fn protokollfunde(&self, profil: Uuid) -> Ergebnis<Vec<Fund>> {
        let p = self.daten.profil(profil)?;
        let mut l = im_spielordner(&self.daten.ordner.spielordner(&p)?);
        let wer = profil.to_string();
        for lauf in self.kern.laeufe().into_iter().filter(|l| l.profil == wer) {
            let Ok(ordner) = self.kern.laufordner(&lauf.id) else {
                continue;
            };
            if let Ok(pfad) = self.kern.protokolldatei(&lauf.id) {
                let datei = format!("laeufe/{}", lauf.id);
                l.extend(ansehen(datei, lauf.id.clone(), Protokollart::Lauf, pfad));
            }
            for (name, pfad) in dateien(&ordner, "") {
                if ist_java_absturz(&name) {
                    let datei = format!("laeufe/{}/{name}", lauf.id);
                    l.extend(ansehen(datei, name, Protokollart::Absturz, pfad));
                }
            }
        }
        l.sort_by(|(a, _), (b, _)| (b.geaendert, &a.datei).cmp(&(a.geaendert, &b.datei)));
        Ok(l)
    }

    /// Neueste zuerst
    pub async fn protokolle(&self, profil: Uuid) -> Ergebnis<Vec<Protokolldatei>> {
        let app = self.clone();
        im_hintergrund(move || {
            let l = app.protokollfunde(profil)?;
            Ok(l.into_iter().map(|(d, _)| d).collect())
        })
        .await
    }

    /// Nur was wirklich in der Liste steht; eine erfundene Kennung erreicht keine Datei.
    pub async fn protokollpfad(
        &self,
        profil: Uuid,
        datei: String,
    ) -> Ergebnis<(PathBuf, Protokolldatei)> {
        let app = self.clone();
        im_hintergrund(move || {
            let l = app.protokollfunde(profil)?;
            let gefunden = l.into_iter().find(|(d, _)| d.datei == datei);
            let (d, pfad) = gefunden.ok_or(Kernfehler::Eingabe {
                grund: (format!("Protokoll „{datei}“"), format!("log “{datei}”")).into(),
            })?;
            Ok((pfad, d))
        })
        .await
    }

    /// Liest stückweise, siehe [`abschnitt::lesen`]; Zugangsdaten und Benutzername fehlen.
    pub async fn protokolldatei_lesen(
        &self,
        profil: Uuid,
        datei: String,
        marke: i64,
        menge: usize,
    ) -> Ergebnis<Abschnitt> {
        let (pfad, d) = self.protokollpfad(profil, datei).await?;
        let alter = Duration::from_millis(d.geaendert.max(0) as u64);
        let frisch = SystemTime::now()
            .duration_since(UNIX_EPOCH + alter)
            .is_ok_and(|a| a < FRISCH);
        let offen = frisch && matches!(d.art, Protokollart::Aktuell | Protokollart::Lauf);
        im_hintergrund(move || {
            let mut a = abschnitt::lesen(&pfad, marke, menge, offen)
                .map_err(|e| Kernfehler::datei(&pfad, e))?;
            a.text = Schwaerzer::neu(vec![]).text(&a.text);
            Ok(a)
        })
        .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testfeld::Feld;
    use std::io::Write;

    #[tokio::test]
    async fn liste_und_lesen() {
        let f = Feld::neu().await;
        let (id, o) = f.profil("A");
        assert_eq!(f.app.protokolle(id).await.unwrap(), []);
        for u in ["logs/telemetry", "crash-reports"] {
            fs::create_dir_all(o.join(u)).unwrap();
        }
        let geheim = "token: 0123456789abcdef0123456789";
        fs::write(o.join("logs/latest.log"), format!("eins\n{geheim}\nhalb")).unwrap();
        let d = fs::File::create(o.join("logs/2026-12-01-1.log.gz")).unwrap();
        let mut gz = flate2::write::GzEncoder::new(d, Default::default());
        gz.write_all(b"alt\nzwei\n").unwrap();
        gz.finish().unwrap();
        fs::write(o.join("logs/notiz.md"), "x").unwrap();
        fs::write(o.join("crash-reports/c.txt"), "Absturz").unwrap();
        fs::write(o.join("hs_err_pid7.log"), "Java").unwrap();
        fs::write(o.join("options.txt"), "x").unwrap();
        let lauf = f.lauf("20261224-1", id, 5, "Lauf\n");
        fs::write(lauf.join("hs_err_9.log"), "Java").unwrap();
        fs::write(lauf.join("mods.txt"), "x").unwrap();
        f.lauf("20261224-2", Uuid::new_v4(), 6, "fremd\n");

        let l = f.app.protokolle(id).await.unwrap();
        let mut namen: Vec<_> = l.iter().map(|d| (d.datei.as_str(), d.art)).collect();
        namen.sort_by_key(|n| n.0);
        use Protokollart::*;
        assert_eq!(
            namen,
            [
                ("crash-reports/c.txt", Absturz),
                ("hs_err_pid7.log", Absturz),
                ("laeufe/20261224-1", Lauf),
                ("laeufe/20261224-1/hs_err_9.log", Absturz),
                ("logs/2026-12-01-1.log.gz", Aelter),
                ("logs/latest.log", Aktuell),
            ]
        );
        let lesen = |datei: &str| f.app.protokolldatei_lesen(id, datei.into(), 0, 1000);
        let a = lesen("logs/latest.log").await.unwrap();
        assert_eq!(a.text, "eins\ntoken: <geheim>\n", "halbe Zeile wartet");
        assert_eq!(
            lesen("logs/2026-12-01-1.log.gz").await.unwrap().text,
            "alt\nzwei\n"
        );
        assert_eq!(lesen("crash-reports/c.txt").await.unwrap().text, "Absturz");
        assert_eq!(lesen("laeufe/20261224-1").await.unwrap().text, "Lauf\n");
        for boese in [
            "",
            "options.txt",
            "logs/../options.txt",
            "logs/notiz.md",
            "logs/telemetry",
            "../A/logs/latest.log",
            "/etc/passwd",
            "logs\\latest.log",
            "laeufe/20261224-2",
            "laeufe/20261224-1/mods.txt",
            "laeufe/../../launcher_config.json",
        ] {
            assert!(lesen(boese).await.is_err(), "{boese}");
            let r = f.app.datei_hochladen(id, boese.into()).await;
            assert!(r.is_err(), "{boese}");
        }
        assert!(f.app.protokolle(Uuid::new_v4()).await.is_err());
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn keine_verknuepfung_hinaus() {
        use std::os::unix::fs::symlink;
        let f = Feld::neu().await;
        let (id, o) = f.profil("A");
        let fremd = f.o.path().join("fremd");
        fs::create_dir_all(&fremd).unwrap();
        fs::write(fremd.join("geheim.txt"), "x").unwrap();
        symlink(&fremd, o.join("crash-reports")).unwrap();
        fs::create_dir_all(o.join("logs")).unwrap();
        symlink(fremd.join("geheim.txt"), o.join("logs/latest.log")).unwrap();
        assert_eq!(f.app.protokolle(id).await.unwrap(), []);
        for d in ["crash-reports/geheim.txt", "logs/latest.log"] {
            assert!(f.app.protokollpfad(id, d.into()).await.is_err());
        }
    }
}
