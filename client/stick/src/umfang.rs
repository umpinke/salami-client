//! Was ein Ordner auf dem Stick braucht und was davon dort nicht geht.

use crate::{Ergebnis, Fehler};
use salami_core::Abbruch;
use serde::Serialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use uuid::Uuid;

/// Die größte Datei auf FAT32
pub(crate) const FAT_GRENZE: u64 = u32::MAX as u64;
/// So viele Namen nennt die Oberfläche.
const NENNEN: usize = 20;

#[derive(Clone, Debug)]
pub(crate) struct Datei {
    pub von: PathBuf,
    /// Relativ zum Ziel
    pub nach: PathBuf,
    pub groesse: u64,
}

#[derive(Clone, Debug, Default)]
pub(crate) struct Baum {
    pub dateien: Vec<Datei>,
    pub ordner: Vec<PathBuf>,
    /// Geht auf keinem Stick: verbotener Name, zwei Namen nur in Groß- und Kleinschreibung verschieden, Kreis
    pub ausgelassen: Vec<PathBuf>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Profilumfang {
    pub id: Uuid,
    /// Belegter Platz auf dem Stick, großzügig gerechnet
    pub bytes: u64,
    /// Zu groß für FAT32
    pub zu_gross: Vec<String>,
    pub ausgelassen: Vec<String>,
}

impl Baum {
    /// Verknüpfungen werden zu echten Kopien, denn FAT und exFAT kennen keine.
    pub fn lesen(&mut self, von: &Path, nach: &Path, abbruch: &Abbruch) -> Ergebnis<()> {
        let mut oben = vec![];
        self.weiter(von, nach, abbruch, &mut oben)
    }

    fn weiter(
        &mut self,
        von: &Path,
        nach: &Path,
        abbruch: &Abbruch,
        oben: &mut Vec<PathBuf>,
    ) -> Ergebnis<()> {
        if abbruch.is_cancelled() {
            return Err(salami_core::Fehler::Abgebrochen.into());
        }
        let Ok(m) = std::fs::metadata(von) else {
            // Eine Verknüpfung ins Leere
            self.ausgelassen.push(nach.to_owned());
            return Ok(());
        };
        if m.is_file() {
            self.dateien.push(Datei {
                von: von.to_owned(),
                nach: nach.to_owned(),
                groesse: m.len(),
            });
            return Ok(());
        }
        let echt = von.canonicalize().map_err(|e| Fehler::datei(von, e))?;
        if !m.is_dir() || oben.contains(&echt) {
            self.ausgelassen.push(nach.to_owned());
            return Ok(());
        }
        oben.push(echt);
        self.ordner.push(nach.to_owned());
        let liste = std::fs::read_dir(von).and_then(|l| l.collect::<Result<Vec<_>, _>>());
        let mut liste = liste.map_err(|e| Fehler::datei(von, e))?;
        liste.sort_by_key(|e| e.file_name());
        let mut klein = HashSet::new();
        for e in liste {
            let name = e.file_name();
            // Das Spiel hält diese Datei fest; sie gehört nicht zur Welt.
            if name == "session.lock" {
                continue;
            }
            let ziel = nach.join(&name);
            let geht = name
                .to_str()
                .is_some_and(|n| name_geht(n) && klein.insert(n.to_lowercase()));
            match geht {
                true => self.weiter(&e.path(), &ziel, abbruch, oben)?,
                false => self.ausgelassen.push(ziel),
            }
        }
        oben.pop();
        Ok(())
    }

    /// Nimmt heraus, was FAT32 nicht fasst.
    pub fn fuer_fat(&mut self) {
        let (gross, rest) = std::mem::take(&mut self.dateien)
            .into_iter()
            .partition(|d| d.groesse > FAT_GRENZE);
        self.dateien = rest;
        self.ausgelassen
            .extend(Vec::<Datei>::into_iter(gross).map(|d| d.nach));
    }

    pub fn platz(&self, block: u64) -> u64 {
        let dateien: u64 = self.dateien.iter().map(|d| belegt(d.groesse, block)).sum();
        dateien + self.ordner.len() as u64 * block
    }

    pub fn als_umfang(&self, id: Uuid) -> Profilumfang {
        let gross = self.dateien.iter().filter(|d| d.groesse > FAT_GRENZE);
        Profilumfang {
            id,
            bytes: self.platz(32_768),
            zu_gross: namen(gross.map(|d| &d.nach)),
            ausgelassen: namen(self.ausgelassen.iter()),
        }
    }
}

pub(crate) fn namen<'a>(l: impl Iterator<Item = &'a PathBuf>) -> Vec<String> {
    l.take(NENNEN)
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .collect()
}

pub(crate) fn belegt(groesse: u64, block: u64) -> u64 {
    groesse.div_ceil(block) * block
}

/// Geht dieser Name unter FAT, exFAT und Windows?
fn name_geht(n: &str) -> bool {
    let stamm = n.split('.').next().unwrap_or_default().trim_end();
    let gross = stamm.to_uppercase();
    let geraet = matches!(gross.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || gross.len() == 4
            && (gross.starts_with("COM") || gross.starts_with("LPT"))
            && gross.ends_with(|c: char| ('1'..='9').contains(&c));
    !geraet
        && !n.ends_with(['.', ' '])
        && !n
            .chars()
            .any(|c| c.is_control() || "<>:\"|?*\\".contains(c))
        && n.encode_utf16().count() <= 255
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::fs;
    use std::os::unix::fs::symlink;

    #[test]
    fn was_ein_stick_nicht_kann() {
        let t = tempfile::tempdir().unwrap();
        let o = t.path().join("spiel");
        fs::create_dir_all(o.join("saves/Welt/region")).unwrap();
        for n in [
            "saves/Welt/session.lock",
            "saves/Welt/level.dat",
            "a:b.txt",
            "Aux.txt",
            "ende.",
            "Doppelt.txt",
            "doppelt.txt",
        ] {
            fs::write(o.join(n), n).unwrap();
        }
        // Geteilter Ordner woanders, ein Kreis und eine Verknüpfung ins Leere
        fs::create_dir_all(t.path().join("geteilt")).unwrap();
        fs::write(t.path().join("geteilt/s.txt"), "x").unwrap();
        symlink(t.path().join("geteilt"), o.join("screenshots")).unwrap();
        symlink(&o, o.join("saves/kreis")).unwrap();
        symlink("weg", o.join("leer")).unwrap();
        let gross = fs::File::create(o.join("clip.mp4")).unwrap();
        gross.set_len(FAT_GRENZE + 1).unwrap();

        let mut b = Baum::default();
        b.lesen(&o, Path::new("p"), &Abbruch::new()).unwrap();
        let da = namen(b.dateien.iter().map(|d| &d.nach));
        assert_eq!(
            da,
            [
                "p/Doppelt.txt",
                "p/clip.mp4",
                "p/saves/Welt/level.dat",
                "p/screenshots/s.txt"
            ]
        );
        let u = b.als_umfang(Uuid::nil());
        assert_eq!(u.zu_gross, ["p/clip.mp4"]);
        let mut raus = vec![
            "p/Aux.txt",
            "p/a:b.txt",
            "p/ende.",
            "p/leer",
            "p/saves/kreis",
        ];
        // Auf dem Mac sind beide Schreibweisen schon beim Anlegen dieselbe Datei.
        if !cfg!(target_os = "macos") {
            raus.insert(2, "p/doppelt.txt");
        }
        assert_eq!(u.ausgelassen, raus);
        b.fuer_fat();
        assert_eq!((b.dateien.len(), b.ausgelassen.len()), (3, raus.len() + 1));
        assert_eq!(b.platz(32_768), (3 + b.ordner.len() as u64) * 32_768);
        let ab = Abbruch::new();
        ab.cancel();
        assert!(Baum::default()
            .lesen(&o, Path::new("p"), &ab)
            .unwrap_err()
            .ist_abbruch());
    }
}
