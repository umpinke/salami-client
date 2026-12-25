//! Dateien, die der Spieler auf das Fenster zieht oder im Dialog wählt: erkennen und ins Profil übernehmen.

use crate::{App, Ergebnis, Fehler, Vorgang};
use salami_daten::modell::InhaltArt;
use salami_inhalte::bestand;
use salami_inhalte::metadaten::{zipart, Zipart};
use salami_welten::welten;
use serde::Serialize;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use uuid::Uuid;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Dateiart {
    Modpack,
    Welt,
    /// PNG in Skin-Größe
    Skin,
    Bild,
    /// MP4 oder WebM
    Clip,
    Unbekannt,
    #[serde(untagged)]
    Inhalt(InhaltArt),
}

/// Schaut in die Datei; kann bei großen Archiven kurz dauern.
pub fn erkennen(pfad: &Path) -> Dateiart {
    let Ok(m) = fs::metadata(pfad) else {
        return Dateiart::Unbekannt;
    };
    if m.is_dir() {
        return match hat_welt(pfad) {
            true => Dateiart::Welt,
            false => Dateiart::Unbekannt,
        };
    }
    // Eine Leitung oder ein Gerät würde beim Öffnen hängen bleiben.
    if !m.is_file() {
        return Dateiart::Unbekannt;
    }
    let mut kopf = [0; 24];
    let gelesen = File::open(pfad).and_then(|mut d| d.read(&mut kopf));
    let kopf = &kopf[..gelesen.unwrap_or(0)];
    if let Some(rest) = kopf.strip_prefix(b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR") {
        return match rest {
            [0, 0, 0, 64, 0, 0, 0, 32 | 64] => Dateiart::Skin,
            _ => Dateiart::Bild,
        };
    }
    let bild = [&b"\xff\xd8\xff"[..], b"GIF87a", b"GIF89a"];
    if bild.iter().any(|b| kopf.starts_with(b))
        || kopf.starts_with(b"RIFF") && kopf.get(8..12) == Some(b"WEBP")
    {
        return Dateiart::Bild;
    }
    if kopf.get(4..8) == Some(b"ftyp") || kopf.starts_with(b"\x1a\x45\xdf\xa3") {
        return Dateiart::Clip;
    }
    match zipart(pfad) {
        Some(Zipart::Modpack) => Dateiart::Modpack,
        Some(Zipart::Welt) => Dateiart::Welt,
        Some(Zipart::Inhalt(a)) => Dateiart::Inhalt(a),
        None => Dateiart::Unbekannt,
    }
}

/// Die Welt selbst oder ein Ordner darum; tiefer sucht erst der Import.
fn hat_welt(o: &Path) -> bool {
    let welt = |o: &Path| o.join("level.dat").is_file();
    welt(o) || {
        let unten = fs::read_dir(o).into_iter().flatten().flatten().take(500);
        unten.into_iter().any(|e| welt(&e.path()))
    }
}

/// Vermutung, solange die Datei nur über dem Fenster schwebt. `None`: noch unklar.
pub fn vermuten(name: &str, ordner: bool) -> Option<Dateiart> {
    let endung = name.rsplit_once('.').map(|(_, e)| e.to_lowercase());
    match endung.as_deref() {
        _ if ordner => None,
        Some("jar") => Some(Dateiart::Inhalt(InhaltArt::Mod)),
        Some("salamipack" | "noriskpack" | "mrpack") => Some(Dateiart::Modpack),
        Some("jpg" | "jpeg" | "gif" | "webp") => Some(Dateiart::Bild),
        Some("mp4" | "webm") => Some(Dateiart::Clip),
        Some("zip" | "png") => None,
        _ => Some(Dateiart::Unbekannt),
    }
}

#[derive(Clone, Debug)]
pub struct Uebernommen {
    pub art: Dateiart,
    /// Ordner der neuen Welt
    pub welt: Option<String>,
    pub fehler: Option<Fehler>,
}

impl App {
    /// Übernimmt Mods, Pakete und Welten. Scheitert eine Datei, gehen die anderen trotzdem.
    pub async fn dateien_uebernehmen(
        &self,
        profil: Uuid,
        dateien: Vec<PathBuf>,
        v: &Vorgang,
        melden: impl Fn(u64, u64) + Send + 'static,
    ) -> Ergebnis<Vec<Uebernommen>> {
        let (app, v) = (self.clone(), v.clone());
        crate::im_hintergrund(move || {
            let p = app.daten.profil(profil)?;
            if let Some(pfad) = app.daten.ordner.vermisst(&p) {
                return Err(Fehler::OrdnerFehlt { pfad });
            }
            let ordner = app.daten.ordner.spielordner(&p)?;
            let eine = |quelle: PathBuf| {
                let art = erkennen(&quelle);
                let r = v
                    .weiter()
                    .and_then(|()| einsortieren(&quelle, art, &ordner, &v, &melden));
                let (welt, fehler) = match r {
                    Ok(w) => (w, None),
                    Err(f) => (None, Some(f)),
                };
                Uebernommen { art, welt, fehler }
            };
            Ok(dateien.into_iter().map(eine).collect())
        })
        .await
    }
}

fn einsortieren(
    quelle: &Path,
    art: Dateiart,
    ordner: &Path,
    v: &Vorgang,
    melden: &dyn Fn(u64, u64),
) -> Ergebnis<Option<String>> {
    match art {
        Dateiart::Welt => {
            let lauf = salami_welten::Lauf {
                abbruch: &v.abbruch,
                melden,
            };
            Ok(Some(welten::importieren(quelle, ordner, lauf)?.ordner))
        }
        Dateiart::Modpack | Dateiart::Skin | Dateiart::Bild | Dateiart::Clip => {
            Err(Fehler::GehoertNichtInsProfil {
                name: quelle
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into(),
            })
        }
        // Bei Unbekanntem liefert das den passenden Fehler.
        Dateiart::Inhalt(_) | Dateiart::Unbekannt => {
            bestand::hinzufuegen(quelle, ordner)?;
            Ok(None)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testfeld::Feld;
    use std::io::Write;
    use std::sync::Arc;

    fn zip(pfad: &Path, dateien: &[(&str, &[u8])]) {
        let mut z = zip::ZipWriter::new(File::create(pfad).unwrap());
        for (name, inhalt) in dateien {
            z.start_file(*name, zip::write::SimpleFileOptions::default())
                .unwrap();
            z.write_all(inhalt).unwrap();
        }
        z.finish().unwrap();
    }

    fn png(b: u8, h: u8) -> Vec<u8> {
        [
            &b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR"[..],
            &[0, 0, 0, b, 0, 0, 0, h],
            b"rest",
        ]
        .concat()
    }

    /// Kleinste `level.dat`, die der Import als Welt anerkennt: gepacktes NBT mit leerem `Data`
    fn level() -> Vec<u8> {
        let nbt = b"\x0a\0\0\x0a\0\x04Data\x08\0\x09LevelName\0\x01W\0\0";
        let mut gz = flate2::write::GzEncoder::new(vec![], Default::default());
        gz.write_all(nbt).unwrap();
        gz.finish().unwrap()
    }

    #[test]
    fn vermutung_und_form() {
        let v = |n| vermuten(n, false);
        assert_eq!(v("A.JAR"), Some(Dateiart::Inhalt(InhaltArt::Mod)));
        assert_eq!(v("a.SalamiPack"), Some(Dateiart::Modpack));
        assert_eq!((v("a.zip"), v("a.png")), (None, None));
        assert_eq!(v("a.exe"), Some(Dateiart::Unbekannt));
        assert_eq!(vermuten("a.jar", true), None);
        let j = |a: Dateiart| serde_json::to_value(a).unwrap();
        assert_eq!(
            j(Dateiart::Inhalt(InhaltArt::Ressourcenpaket)),
            "ressourcenpaket"
        );
        assert_eq!(j(Dateiart::Unbekannt), "unbekannt");
    }

    #[tokio::test]
    async fn jede_datei_an_ihren_platz() {
        let f = Feld::neu().await;
        let (id, ordner) = f.profil("A");
        let q = f.o.path().join("quelle");
        fs::create_dir_all(q.join("Weltordner")).unwrap();
        fs::write(q.join("Weltordner/level.dat"), level()).unwrap();
        zip(&q.join("mod.jar"), &[("fabric.mod.json", br#"{"id":"m"}"#)]);
        zip(
            &q.join("paket.zip"),
            &[("pack.mcmeta", b"{}"), ("assets/x", b"")],
        );
        zip(
            &q.join("daten.zip"),
            &[("pack.mcmeta", b"{}"), ("data/x", b"")],
        );
        zip(&q.join("schatten.zip"), &[("shaders/x", b"")]);
        zip(&q.join("welt.zip"), &[("Insel/level.dat", &level())]);
        zip(&q.join("pack.zip"), &[("manifest.json", b"{}")]);
        zip(&q.join("boese.zip"), &[("../level.dat", &level())]);
        fs::write(q.join("skin.png"), png(64, 64)).unwrap();
        fs::write(q.join("bild.png"), png(65, 64)).unwrap();
        fs::write(q.join("text.txt"), "x").unwrap();
        fs::create_dir_all(q.join("leer")).unwrap();
        let namen = [
            "mod.jar",
            "paket.zip",
            "daten.zip",
            "schatten.zip",
            "welt.zip",
            "Weltordner",
            "pack.zip",
            "skin.png",
            "bild.png",
            "text.txt",
            "leer",
            "boese.zip",
            "fehlt.jar",
            "mod.jar",
        ];
        let pfade = namen.iter().map(|n| q.join(n)).collect();
        let v = Vorgang::neu(Arc::new(|_| {}));
        let l = f
            .app
            .dateien_uebernehmen(id, pfade, &v, |_, _| {})
            .await
            .unwrap();
        let codes: Vec<_> = l
            .iter()
            .map(|u| u.fehler.as_ref().map_or("ok", |f| f.code()))
            .collect();
        assert_eq!(codes[..6], ["ok"; 6], "{l:?}");
        assert_eq!(codes[6..9], ["falsches_ziel"; 3]);
        assert_eq!(codes[13], "schon_da");
        assert!(codes[9..13].iter().all(|c| *c != "ok"), "{codes:?}");
        assert_eq!(l[4].welt.as_deref(), Some("Insel"));
        for da in [
            "custom_mods/mod.jar",
            "resourcepacks/paket.zip",
            "datapacks/daten.zip",
            "shaderpacks/schatten.zip",
            "saves/Insel/level.dat",
            "saves/Weltordner/level.dat",
        ] {
            assert!(ordner.join(da).is_file(), "{da}");
        }
        assert_eq!(fs::read_dir(ordner.join("saves")).unwrap().count(), 2);
        assert!(
            !ordner.join("level.dat").exists()
                && !ordner.parent().unwrap().join("level.dat").exists()
        );

        v.abbruch.cancel();
        let l = f
            .app
            .dateien_uebernehmen(id, vec![q.join("bild.png")], &v, |_, _| {})
            .await
            .unwrap();
        assert!(l[0].fehler.as_ref().unwrap().ist_abbruch());
    }
}
