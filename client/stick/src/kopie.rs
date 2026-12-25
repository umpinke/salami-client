//! Kopieren, danach vom Stick zurücklesen. Bei Abbruch oder Fehler verschwindet genau das, was dieser Lauf angelegt hat.

use crate::umfang::Datei;
use crate::{Ergebnis, Fehler};
use salami_core::Abbruch;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Stand {
    pub pruefen: bool,
    pub dateien: usize,
    pub dateien_gesamt: usize,
    pub bytes: u64,
    pub bytes_gesamt: u64,
}

struct Geschrieben {
    pfad: PathBuf,
    summe: String,
    groesse: u64,
}

pub(crate) struct Kopierer<'a> {
    abbruch: &'a Abbruch,
    melden: &'a (dyn Fn(Stand) + Sync),
    pub stand: Stand,
    geschrieben: Vec<Geschrieben>,
    /// In der Reihenfolge des Anlegens; `true`: Ordner
    angelegt: Vec<(PathBuf, bool)>,
}

impl<'a> Kopierer<'a> {
    pub fn neu(abbruch: &'a Abbruch, melden: &'a (dyn Fn(Stand) + Sync)) -> Self {
        Self {
            abbruch,
            melden,
            stand: Stand::default(),
            geschrieben: vec![],
            angelegt: vec![],
        }
    }

    fn weiter(&self) -> Ergebnis<()> {
        match self.abbruch.is_cancelled() {
            true => Err(salami_core::Fehler::Abgebrochen.into()),
            false => Ok(()),
        }
    }

    pub fn ordner(&mut self, pfad: &Path) -> Ergebnis<()> {
        if pfad.is_dir() {
            return Ok(());
        }
        if let Some(o) = pfad.parent() {
            self.ordner(o)?;
        }
        fs::create_dir(pfad).map_err(|e| Fehler::datei(pfad, e))?;
        self.angelegt.push((pfad.to_owned(), true));
        Ok(())
    }

    /// `nach` darf es noch nicht geben. Liefert die Prüfsumme.
    pub fn datei(&mut self, d: &Datei, ziel: &Path) -> Ergebnis<String> {
        let nach = ziel.join(&d.nach);
        let mut von = File::open(&d.von).map_err(|e| Fehler::datei(&d.von, e))?;
        let zeit = von.metadata().and_then(|m| m.modified()).ok();
        let summe = self.schreiben(&mut von, &d.von, &nach, zeit)?;
        Ok(summe)
    }

    pub fn text(&mut self, text: &str, nach: &Path) -> Ergebnis<String> {
        self.schreiben(&mut text.as_bytes(), nach, nach, None)
    }

    fn schreiben(
        &mut self,
        von: &mut dyn Read,
        von_pfad: &Path,
        nach: &Path,
        zeit: Option<std::time::SystemTime>,
    ) -> Ergebnis<String> {
        self.weiter()?;
        if let Some(o) = nach.parent() {
            self.ordner(o)?;
        }
        let raus = File::options().write(true).create_new(true).open(nach);
        let mut raus = raus.map_err(|e| Fehler::datei(nach, e))?;
        self.angelegt.push((nach.to_owned(), false));
        let (mut puffer, mut rechner, mut groesse) = (vec![0; 1 << 20], Sha256::new(), 0);
        loop {
            let n = von
                .read(&mut puffer)
                .map_err(|e| Fehler::datei(von_pfad, e))?;
            if n == 0 {
                break;
            }
            rechner.update(&puffer[..n]);
            raus.write_all(&puffer[..n])
                .map_err(|e| Fehler::datei(nach, e))?;
            groesse += n as u64;
            self.stand.bytes += n as u64;
            (self.melden)(self.stand);
            self.weiter()?;
        }
        if let Some(z) = zeit {
            let _ = raus.set_modified(z);
        }
        // Unter Linux geht am Ende alles auf einmal hinaus, das ist bei vielen kleinen Dateien viel schneller.
        if !cfg!(target_os = "linux") {
            raus.sync_all().map_err(|e| Fehler::datei(nach, e))?;
        }
        self.stand.dateien += 1;
        (self.melden)(self.stand);
        let summe = hex(rechner);
        self.geschrieben.push(Geschrieben {
            pfad: nach.to_owned(),
            summe: summe.clone(),
            groesse,
        });
        Ok(summe)
    }

    /// Liest alles vom Stick zurück, nicht aus dem Zwischenspeicher des Systems.
    pub fn pruefen(&mut self, ziel: &Path) -> Ergebnis<()> {
        sichern(ziel).map_err(|e| Fehler::datei(ziel, e))?;
        self.stand = Stand {
            pruefen: true,
            dateien_gesamt: self.geschrieben.len(),
            bytes_gesamt: self.geschrieben.iter().map(|g| g.groesse).sum(),
            ..Default::default()
        };
        for g in &self.geschrieben {
            self.weiter()?;
            let summe = summe(&g.pfad, |n| {
                self.stand.bytes += n;
                (self.melden)(self.stand);
                !self.abbruch.is_cancelled()
            });
            self.weiter()?;
            if summe.ok().as_ref() != Some(&g.summe) {
                let datei = g.pfad.strip_prefix(ziel).unwrap_or(&g.pfad);
                return Err(Fehler::Pruefung {
                    datei: datei.display().to_string(),
                });
            }
            self.stand.dateien += 1;
            (self.melden)(self.stand);
        }
        Ok(())
    }

    /// Ordner, in denen inzwischen etwas anderes liegt, bleiben stehen.
    pub fn aufraeumen(self) {
        for (pfad, ordner) in self.angelegt.iter().rev() {
            let _ = match ordner {
                true => fs::remove_dir(pfad),
                false => fs::remove_file(pfad),
            };
        }
    }
}

fn hex(r: Sha256) -> String {
    r.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// `weiter` bekommt die gelesenen Bytes und bricht mit `false` ab.
pub(crate) fn summe(pfad: &Path, mut weiter: impl FnMut(u64) -> bool) -> io::Result<String> {
    let mut d = File::open(pfad)?;
    #[cfg(target_os = "linux")]
    let _ = rustix::fs::fadvise(&d, 0, None, rustix::fs::Advice::DontNeed);
    let (mut puffer, mut rechner) = (vec![0; 1 << 20], Sha256::new());
    loop {
        let n = d.read(&mut puffer)?;
        if n == 0 {
            return Ok(hex(rechner));
        }
        rechner.update(&puffer[..n]);
        if !weiter(n as u64) {
            return Err(io::ErrorKind::Interrupted.into());
        }
    }
}

/// Wartet, bis alles wirklich auf dem Datenträger steht.
pub fn sichern(ort: &Path) -> io::Result<()> {
    #[cfg(target_os = "linux")]
    rustix::fs::syncfs(File::open(ort)?)?;
    #[cfg(all(unix, not(target_os = "linux")))]
    {
        let _ = ort;
        rustix::fs::sync();
    }
    // Windows schreibt auf Wechseldatenträger ohnehin sofort.
    #[cfg(not(unix))]
    let _ = ort;
    Ok(())
}

pub(crate) fn beschreibbar(ordner: &Path) -> io::Result<()> {
    let pfad = ordner.join(format!(".salami-probe-{}", std::process::id()));
    File::create(&pfad)?;
    fs::remove_file(&pfad)
}
