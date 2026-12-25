//! Fremde ZIP-Dateien: erst alles prüfen, dann erst entpacken.

use crate::{Ergebnis, Fehler};
use salami_core::Grund;
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{BufReader, Read, Seek};
use std::path::Path;
use zip::ZipArchive;

pub(crate) struct Grenzen {
    pub eintraege: usize,
    pub einzeln: u64,
    pub gesamt: u64,
    /// Ab dieser Gesamtgröße zählt das Verhältnis von entpackt zu gepackt.
    pub verdacht_ab: u64,
    pub verhaeltnis: u64,
}

pub(crate) const PACK: Grenzen = Grenzen {
    eintraege: 100_000,
    einzeln: 2 << 30,
    gesamt: 8 << 30,
    verdacht_ab: 64 << 20,
    verhaeltnis: 100,
};

pub(crate) struct Archiv<R: Read + Seek> {
    zip: ZipArchive<R>,
    pub dateien: Vec<Eintrag>,
}

#[derive(Clone, Debug)]
pub(crate) struct Eintrag {
    nummer: usize,
    /// Geprüfter relativer Pfad mit `/`.
    pub pfad: String,
    pub groesse: u64,
}

fn unsicher(grund: impl Into<Grund>) -> Fehler {
    Fehler::PackUnsicher {
        grund: grund.into(),
    }
}

fn kaputt(e: impl std::fmt::Display) -> Fehler {
    Fehler::KeinPack {
        grund: e.to_string().into(),
    }
}

/// Relativer Pfad, der auf Windows, macOS und Linux dasselbe bedeutet und den Zielordner nie verlässt.
pub(crate) fn pfad_pruefen(roh: &str) -> Ergebnis<String> {
    let pfad = roh.replace('\\', "/");
    let gut = pfad.len() <= 1000 && pfad.split('/').all(name_erlaubt);
    if gut {
        Ok(pfad)
    } else {
        Err(unsicher((format!("Pfad {roh:?}"), format!("path {roh:?}"))))
    }
}

pub(crate) fn name_erlaubt(name: &str) -> bool {
    let stamm = name.split('.').next().unwrap_or_default();
    let stamm = stamm.trim_end().to_uppercase();
    let geraet = matches!(
        stamm.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
    ) || ["COM", "LPT"].iter().any(|g| {
        stamm.strip_prefix(g).is_some_and(|z| {
            let mut z = z.chars();
            matches!(z.next(), Some('0'..='9' | '¹' | '²' | '³')) && z.next().is_none()
        })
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
    pub fn oeffnen(pfad: &Path, grenzen: &Grenzen) -> Ergebnis<Self> {
        let datei = File::open(pfad).map_err(|e| Fehler::datei(pfad, e))?;
        let laenge = datei.metadata().map_err(|e| Fehler::datei(pfad, e))?.len();
        Self::pruefen(BufReader::new(datei), laenge, grenzen)
    }
}

impl<R: Read + Seek> Archiv<R> {
    fn pruefen(quelle: R, laenge: u64, grenzen: &Grenzen) -> Ergebnis<Self> {
        let mut zip = ZipArchive::new(quelle).map_err(kaputt)?;
        if zip.len() > grenzen.eintraege {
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
            if e.encrypted() {
                return Err(Fehler::KeinPack {
                    grund: ("mit Passwort geschützt", "protected by a password").into(),
                });
            }
            if ordner {
                continue;
            }
            entpackt = entpackt.saturating_add(e.size());
            gepackt = gepackt.saturating_add(e.compressed_size());
            if e.size() > grenzen.einzeln || entpackt > grenzen.gesamt {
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
        if gepackt > laenge
            || entpackt > grenzen.verdacht_ab && entpackt / grenzen.verhaeltnis > gepackt
        {
            return Err(unsicher(("Zip-Bombe", "zip bomb")));
        }
        for d in &dateien {
            let klein = d.pfad.to_lowercase();
            if klein
                .match_indices('/')
                .any(|(i, _)| gesehen.contains(&klein[..i]))
            {
                return Err(unsicher((
                    format!("{:?} ist Datei und Ordner", d.pfad),
                    format!("{:?} is both a file and a folder", d.pfad),
                )));
            }
        }
        Ok(Self { zip, dateien })
    }

    pub fn finden(&self, pfad: &str) -> Option<Eintrag> {
        self.dateien.iter().find(|d| d.pfad == pfad).cloned()
    }

    /// Ganzer Inhalt im Speicher; größer als `hoechstens` ist ein Fehler.
    pub fn lesen(&mut self, e: &Eintrag, hoechstens: u64) -> Ergebnis<Vec<u8>> {
        if e.groesse > hoechstens {
            return Err(unsicher((
                format!("{:?} ist zu groß", e.pfad),
                format!("{:?} is too large", e.pfad),
            )));
        }
        let mut daten = Vec::with_capacity(e.groesse as usize);
        self.strom(e, &mut daten)?;
        Ok(daten)
    }

    /// Nur die ersten Bytes, um Programme an ihrem Anfang zu erkennen.
    pub fn anfang(&mut self, e: &Eintrag) -> Ergebnis<[u8; 4]> {
        let mut puffer = [0; 4];
        let mut quelle = self.zip.by_index(e.nummer).map_err(kaputt)?;
        let mut n = 0;
        while n < 4 {
            match quelle.read(&mut puffer[n..]).map_err(kaputt)? {
                0 => break,
                m => n += m,
            }
        }
        Ok(puffer)
    }

    /// Schreibt in eine neue Datei; Vorhandenes wird nie überschrieben.
    pub fn entpacken(&mut self, e: &Eintrag, ziel: &Path) -> Ergebnis<()> {
        let ordner = ziel.parent().unwrap_or(Path::new("."));
        fs::create_dir_all(ordner).map_err(|f| Fehler::datei(ordner, f))?;
        let mut datei = File::create_new(ziel).map_err(|f| Fehler::datei(ziel, f))?;
        self.strom(e, &mut datei)
    }

    fn strom(&mut self, e: &Eintrag, ziel: &mut impl std::io::Write) -> Ergebnis<()> {
        let quelle = self.zip.by_index(e.nummer).map_err(kaputt)?;
        // Die Angabe im Verzeichnis kann lügen, deshalb zählt, was wirklich herauskommt.
        let n = std::io::copy(&mut quelle.take(e.groesse + 1), ziel).map_err(|f| {
            match f.raw_os_error() {
                Some(_) => Fehler::datei(Path::new(&e.pfad), f),
                None => kaputt(f),
            }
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

    fn pruefen(daten: Vec<u8>, g: &Grenzen) -> Ergebnis<Archiv<Cursor<Vec<u8>>>> {
        let n = daten.len() as u64;
        Archiv::pruefen(Cursor::new(daten), n, g)
    }

    fn unsicher(daten: Vec<u8>) -> bool {
        matches!(pruefen(daten, &PACK), Err(Fehler::PackUnsicher { .. }))
    }

    #[test]
    fn boese_pfade() {
        for p in [
            "../a",
            "a/../../b",
            "/etc/x",
            "C:/x",
            "C:x",
            "a//b",
            "./a",
            "a/.",
            "..\\a",
            "\\\\srv\\x",
            "con",
            "a/NUL.txt",
            "Com1.jar",
            "lpt¹",
            "aux .txt",
            "a.",
            "a ",
            "a\u{0}b",
            "a\nb",
            "a?b",
            "a:strom",
        ] {
            assert!(unsicher(zip(&[(p, b"x")])), "{p:?}");
        }
        for p in [
            "config/ä b.txt",
            "common/x",
            "com10",
            "mods/a+b [1.21].jar",
            ".hidden",
        ] {
            assert!(pfad_pruefen(p).is_ok(), "{p}");
        }
        assert_eq!(pfad_pruefen("a\\b").unwrap(), "a/b");
    }

    #[test]
    fn verknuepfung_doppelt_und_datei_als_ordner() {
        let mut z = ZipWriter::new(Cursor::new(vec![]));
        z.add_symlink("overrides/x", "/etc/passwd", SimpleFileOptions::default())
            .unwrap();
        assert!(unsicher(z.finish().unwrap().into_inner()));
        assert!(unsicher(zip(&[("a/B", b"1"), ("a/b", b"2")])));
        assert!(unsicher(zip(&[("a", b"1"), ("A/b", b"2")])));
    }

    #[test]
    fn bomben() {
        let nullen = vec![0; 1 << 20];
        let daten = zip(&[("a", &nullen), ("b", &nullen)]);
        let eng = |einzeln, gesamt, verdacht_ab, eintraege| Grenzen {
            eintraege,
            einzeln,
            gesamt,
            verdacht_ab,
            verhaeltnis: 100,
        };
        let geht = |g: Grenzen| pruefen(daten.clone(), &g).is_ok();
        assert!(geht(eng(1 << 20, 2 << 20, 4 << 20, 2)));
        assert!(!geht(eng(1 << 19, 2 << 20, 4 << 20, 2)));
        assert!(!geht(eng(1 << 20, 1 << 20, 4 << 20, 2)));
        assert!(!geht(eng(1 << 20, 2 << 20, 1 << 20, 2)));
        assert!(!geht(eng(1 << 20, 2 << 20, 4 << 20, 1)));
    }

    /// Größe im Verzeichnis gefälscht (steht dort an Stelle 24, die Prüfsumme bleibt).
    #[test]
    fn gelogene_groesse() {
        for falsch in [3u32, 5000] {
            let mut daten = zip(&[("a", &[7; 1000])]);
            let i = daten.windows(4).position(|w| w == b"PK\x01\x02").unwrap();
            daten[i + 24..i + 28].copy_from_slice(&falsch.to_le_bytes());
            let mut a = pruefen(daten, &PACK).unwrap();
            let e = a.dateien[0].clone();
            assert!(a.lesen(&e, 1 << 20).is_err(), "{falsch}");
        }
    }

    #[test]
    fn muell_ist_kein_pack() {
        assert!(matches!(
            pruefen(b"<html>".to_vec(), &PACK),
            Err(Fehler::KeinPack { .. })
        ));
    }
}
