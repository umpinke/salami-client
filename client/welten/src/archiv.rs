//! ZIP-Dateien mit Welten: erst das ganze Verzeichnis prüfen, dann erst entpacken.

use crate::datei::strom;
use crate::{Ergebnis, Fehler, Lauf};
use salami_core::Grund;
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{BufReader, Read, Seek};
use std::path::{Path, PathBuf};
use zip::ZipArchive;

const EINTRAEGE: usize = 200_000;
const GESAMT: u64 = 64 << 30;
/// Ab dieser Größe zählt das Verhältnis von entpackt zu gepackt; darunter sind leere Regionen normal.
const VERDACHT_AB: u64 = 256 << 20;
const VERHAELTNIS: u64 = 200;

pub(crate) struct Archiv<R: Read + Seek> {
    zip: ZipArchive<R>,
    quelle: PathBuf,
    pub dateien: Vec<Eintrag>,
}

#[derive(Clone, Debug)]
pub(crate) struct Eintrag {
    nummer: usize,
    /// Geprüfter relativer Pfad mit `/`
    pub pfad: String,
    pub groesse: u64,
}

fn unsicher(grund: impl Into<Grund>) -> Fehler {
    Fehler::Unsicher {
        grund: grund.into(),
    }
}

/// Bedeutet auf Windows, macOS und Linux dasselbe und verlässt den Zielordner nie.
fn pfad_pruefen(roh: &str) -> Ergebnis<String> {
    let pfad = roh.replace('\\', "/");
    let gut = pfad.len() <= 1000 && pfad.split('/').all(name_erlaubt);
    if gut {
        Ok(pfad)
    } else {
        Err(unsicher((format!("Pfad {roh:?}"), format!("path {roh:?}"))))
    }
}

fn name_erlaubt(name: &str) -> bool {
    // Windows macht aus diesen Namen Geräte, auch mit Endung.
    let stamm = name.split('.').next().unwrap_or_default();
    let stamm = stamm.trim_end().to_uppercase();
    let geraet = matches!(
        stamm.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
    ) || ["COM", "LPT"].iter().any(|g| {
        stamm
            .strip_prefix(g)
            .is_some_and(|z| z.chars().count() == 1 && z.contains(|c| "0123456789¹²³".contains(c)))
    });
    !name.is_empty()
        && name.len() <= 255
        && !geraet
        && !name.ends_with(['.', ' '])
        && !name
            .chars()
            .any(|c| c.is_control() || "<>:\"/\\|?*".contains(c))
}

impl Archiv<BufReader<File>> {
    pub fn oeffnen(pfad: &Path) -> Ergebnis<Self> {
        let datei = File::open(pfad).map_err(|e| Fehler::datei(pfad, e))?;
        let laenge = datei.metadata().map_err(|e| Fehler::datei(pfad, e))?.len();
        Self::pruefen(BufReader::new(datei), laenge, pfad)
    }
}

impl<R: Read + Seek> Archiv<R> {
    fn pruefen(quelle: R, laenge: u64, pfad: &Path) -> Ergebnis<Self> {
        let kaputt = |e| Fehler::archiv(pfad, e);
        let mut zip = ZipArchive::new(quelle).map_err(kaputt)?;
        if zip.len() > EINTRAEGE {
            return Err(unsicher(("zu viele Dateien", "too many files")));
        }
        let mut dateien = vec![];
        let mut gesehen = HashSet::new();
        let (mut entpackt, mut gepackt) = (0u64, 0u64);
        for nummer in 0..zip.len() {
            let e = zip.by_index_raw(nummer).map_err(kaputt)?;
            let ordner = e.is_dir();
            let pfad = pfad_pruefen(e.name().trim_end_matches(['/', '\\']))?;
            // Nur echte Dateien und Ordner: keine Verknüpfungen, Geräte, Leitungen.
            let art = e.unix_mode().unwrap_or(0) & 0o170_000;
            if !matches!(
                (art, ordner),
                (0, _) | (0o100_000, false) | (0o040_000, true)
            ) {
                return Err(unsicher((
                    format!("Verknüpfung oder Sonderdatei {pfad:?}"),
                    format!("link or special file {pfad:?}"),
                )));
            }
            if ordner {
                continue;
            }
            entpackt = entpackt.saturating_add(e.size());
            gepackt = gepackt.saturating_add(e.compressed_size());
            if entpackt > GESAMT {
                return Err(unsicher(("entpackt zu groß", "too large when extracted")));
            }
            if !gesehen.insert(pfad.to_lowercase()) {
                return Err(unsicher((
                    format!("doppelter Pfad {pfad:?}"),
                    format!("duplicate path {pfad:?}"),
                )));
            }
            dateien.push(Eintrag {
                nummer,
                pfad,
                groesse: e.size(),
            });
        }
        // Mehr gepackte Bytes als die Datei hat: Einträge überlappen sich.
        if gepackt > laenge || entpackt > VERDACHT_AB && entpackt / VERHAELTNIS > gepackt {
            return Err(unsicher(("Zip-Bombe", "zip bomb")));
        }
        Ok(Self {
            zip,
            quelle: pfad.into(),
            dateien,
        })
    }

    /// Schreibt in eine neue Datei; Vorhandenes wird nie überschrieben.
    pub fn entpacken(
        &mut self,
        e: &Eintrag,
        ziel: &Path,
        lauf: Lauf,
        melden: &dyn Fn(u64),
    ) -> Ergebnis<()> {
        let ordner = ziel.parent().unwrap_or(Path::new("."));
        fs::create_dir_all(ordner).map_err(|f| Fehler::datei(ordner, f))?;
        let quelle = self
            .zip
            .by_index(e.nummer)
            .map_err(|f| Fehler::archiv(&self.quelle, f))?;
        // Die Angabe im Verzeichnis kann lügen, deshalb zählt, was wirklich herauskommt.
        let n = strom(quelle.take(e.groesse + 1), &self.quelle, ziel, lauf, &|n| {
            melden(n.min(e.groesse))
        })?;
        if n != e.groesse {
            return Err(unsicher((
                format!("falsche Größenangabe bei {:?}", e.pfad),
                format!("wrong size given for {:?}", e.pfad),
            )));
        }
        Ok(())
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::io::{Cursor, Write};
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    pub fn zip(dateien: &[(&str, &[u8])]) -> Vec<u8> {
        let mut z = ZipWriter::new(Cursor::new(vec![]));
        for (name, inhalt) in dateien {
            z.start_file(*name, SimpleFileOptions::default()).unwrap();
            z.write_all(inhalt).unwrap();
        }
        z.finish().unwrap().into_inner()
    }

    fn pruefen(daten: Vec<u8>) -> Ergebnis<Archiv<Cursor<Vec<u8>>>> {
        let n = daten.len() as u64;
        Archiv::pruefen(Cursor::new(daten), n, Path::new("x.zip"))
    }

    fn ist_unsicher(daten: Vec<u8>) -> bool {
        matches!(pruefen(daten), Err(Fehler::Unsicher { .. }))
    }

    #[test]
    fn pfade() {
        for p in [
            "../a",
            "a/../../b",
            "/etc/x",
            "C:/x",
            "C:x",
            "a//b",
            "./a",
            "..\\a",
            "\\\\srv\\x",
            "con",
            "a/NUL.txt",
            "Com1.dat",
            "aux .txt",
            "a.",
            "a ",
            "a\u{0}b",
            "a\nb",
            "a?b",
            "",
        ] {
            assert!(pfad_pruefen(p).is_err(), "{p:?}");
        }
        for p in [
            "region/r.-1.0.mca",
            ".hidden",
            "ä b/c",
            "groups/x",
            "_x",
            " x",
            "com10",
            "a/__MACOSX",
        ] {
            assert!(pfad_pruefen(p).is_ok(), "{p:?}");
        }
        assert!(ist_unsicher(zip(&[("a/../../b", b"x")])));
    }

    #[test]
    fn verknuepfung_und_doppelte() {
        let mut z = ZipWriter::new(Cursor::new(vec![]));
        z.add_symlink("welt/region", "/etc", SimpleFileOptions::default())
            .unwrap();
        assert!(ist_unsicher(z.finish().unwrap().into_inner()));
        assert!(ist_unsicher(zip(&[("a/B", b"1"), ("a/b", b"2")])));
        assert!(matches!(pruefen(b"<html>".into()), Err(Fehler::Kern(_))));
    }

    /// Größe an Stelle 24 des Verzeichniseintrags gefälscht.
    fn mit_groesse(mut daten: Vec<u8>, falsch: u32) -> Vec<u8> {
        let i = daten.windows(4).position(|w| w == b"PK\x01\x02").unwrap();
        daten[i + 24..i + 28].copy_from_slice(&falsch.to_le_bytes());
        daten
    }

    #[test]
    fn bomben_und_gelogene_groessen() {
        let ehrlich = zip(&[("a", &[7; 1000])]);
        assert!(ist_unsicher(mit_groesse(ehrlich.clone(), 300 << 20)));
        let t = tempfile::tempdir().unwrap();
        let abbruch = salami_core::Abbruch::new();
        let lauf = Lauf {
            abbruch: &abbruch,
            melden: &|_, _| {},
        };
        for falsch in [3, 5000] {
            let mut a = pruefen(mit_groesse(ehrlich.clone(), falsch)).unwrap();
            let e = a.dateien[0].clone();
            let ziel = t.path().join(falsch.to_string());
            assert!(a.entpacken(&e, &ziel, lauf, &|_| {}).is_err(), "{falsch}");
        }
    }
}
