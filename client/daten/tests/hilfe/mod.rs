#![allow(dead_code)]

use salami_daten::modell::{Lader, Profil};
use salami_daten::{Daten, Datenordner};
use std::fs;
use std::path::{Path, PathBuf};
use tempfile::TempDir;

pub struct Feld {
    pub temp: TempDir,
    pub ordner: Datenordner,
}

impl Feld {
    pub fn neu() -> Self {
        let temp = tempfile::tempdir().unwrap();
        let wurzel = temp.path().join("Jörgs Daten");
        fs::create_dir_all(wurzel.join("profiles")).unwrap();
        fs::create_dir_all(wurzel.join("meta")).unwrap();
        Self {
            ordner: Datenordner::neu(wurzel, None).unwrap(),
            temp,
        }
    }
    pub fn daten(&self) -> Daten {
        Daten::oeffnen(self.ordner.clone()).unwrap()
    }
    pub fn profile(&self, teil: &str) -> PathBuf {
        self.ordner.profile.join(teil)
    }
    pub fn meta(&self, teil: &str) -> PathBuf {
        self.ordner.meta.join(teil)
    }
}

pub fn datei(pfad: &Path, text: &str) {
    fs::create_dir_all(pfad.parent().unwrap()).unwrap();
    fs::write(pfad, text).unwrap();
}

pub fn lesen(pfad: impl AsRef<Path>) -> String {
    fs::read_to_string(pfad).unwrap()
}

pub fn profil(name: &str) -> Profil {
    Profil::neu(name, "1.21.11", Lader::Fabric)
}

/// Namen im Ordner, sortiert.
pub fn namen(pfad: impl AsRef<Path>) -> Vec<String> {
    let mut raus: Vec<_> = fs::read_dir(pfad)
        .unwrap()
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .collect();
    raus.sort();
    raus
}

#[cfg(unix)]
pub fn link(ziel: &Path, link: &Path) {
    std::os::unix::fs::symlink(ziel, link).unwrap();
}
