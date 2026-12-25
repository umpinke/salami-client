//! Native Bibliotheken alter Art: Jars, deren .so/.dll/.dylib in einen Ordner ausgepackt werden.
//! Die neue Art liegt einfach im Klassenpfad, die Spielbibliotheken packen sie selbst aus.

use crate::datei::Zwischendatei;
use crate::{Ergebnis, Fehler};
use std::fs::{self, File};
use std::path::{Path, PathBuf};

const ENDUNGEN: [&str; 4] = ["so", "dll", "dylib", "jnilib"];

/// Packt alle Jars flach nach `ziel` und merkt sich das über eine Datei `.fertig`.
pub fn auspacken(jars: &[(PathBuf, Vec<String>)], ziel: &Path) -> Ergebnis<()> {
    let fertig = ziel.join(".fertig");
    if fertig.exists() {
        return Ok(());
    }
    // Neuere Versionen erwarten diese Unterordner für ihre eigenen Auspackstellen.
    for unter in ["java", "jna", "lwjgl", "netty"] {
        let o = ziel.join(unter);
        fs::create_dir_all(&o).map_err(|e| Fehler::datei(&o, e))?;
    }
    for (jar, ohne) in jars {
        let kaputt = |e: zip::result::ZipError| Fehler::archiv(jar, e);
        let datei = File::open(jar).map_err(|e| Fehler::datei(jar, e))?;
        let mut archiv = zip::ZipArchive::new(datei).map_err(kaputt)?;
        for i in 0..archiv.len() {
            let mut eintrag = archiv.by_index(i).map_err(kaputt)?;
            let innen = eintrag.name().to_owned();
            if ohne.iter().any(|o| innen.starts_with(o.as_str())) {
                continue;
            }
            // Nur der Dateiname zählt, damit kann kein Eintrag den Ordner verlassen.
            let name = innen.rsplit(['/', '\\']).next().unwrap_or_default();
            let endung = name.rsplit_once('.').map_or("", |t| t.1);
            if name.contains(':') || !ENDUNGEN.contains(&endung) {
                continue;
            }
            let ziel = ziel.join(name);
            let zwischen = Zwischendatei::fuer(&ziel)?;
            File::create(&zwischen.pfad)
                .and_then(|mut raus| std::io::copy(&mut eintrag, &mut raus))
                .map_err(|e| Fehler::datei(&ziel, e))?;
            zwischen.fertig()?;
        }
    }
    fs::write(&fertig, "").map_err(|e| Fehler::datei(&fertig, e))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    #[test]
    fn packt_nur_bibliotheken_und_nie_nach_aussen() {
        let o = tempfile::tempdir().unwrap();
        let jar = o.path().join("n.jar");
        let mut z = zip::ZipWriter::new(File::create(&jar).unwrap());
        for name in [
            "liblwjgl.so",
            "linux/x64/libb.so",
            "META-INF/x.so",
            "../../boese.so",
            "lies.txt",
        ] {
            z.start_file(name, SimpleFileOptions::default()).unwrap();
            z.write_all(b"x").unwrap();
        }
        z.finish().unwrap();
        let ziel = o.path().join("a/b/natives");
        auspacken(&[(jar, vec!["META-INF/".into()])], &ziel).unwrap();
        for da in ["liblwjgl.so", "libb.so", "boese.so", "jna", ".fertig"] {
            assert!(ziel.join(da).exists(), "{da}");
        }
        assert!(!ziel.join("x.so").exists() && !ziel.join("lies.txt").exists());
        assert!(!o.path().join("boese.so").exists() && !o.path().join("a/boese.so").exists());
    }
}
