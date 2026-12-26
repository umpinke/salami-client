use crate::{Ergebnis, Fehler};
use std::path::{Component, Path, PathBuf};

/// Ordner des Launchers. `meta` hält neu Ladbares, `logs` die Protokolle.
#[derive(Clone, Debug)]
pub struct Ordner {
    pub wurzel: PathBuf,
    pub meta: PathBuf,
    java: PathBuf,
}

impl Ordner {
    pub fn neu(wurzel: impl Into<PathBuf>) -> Ergebnis<Self> {
        let wurzel = wurzel.into();
        if !wurzel.is_absolute() {
            return Err(Fehler::Eingabe {
                grund: (
                    format!("„{}“ ist kein vollständiger Pfad.", wurzel.display()),
                    format!("“{}” is not a full path.", wurzel.display()),
                )
                    .into(),
            });
        }
        Ok(Self {
            meta: wurzel.join("meta"),
            java: wurzel.join("meta").join("java"),
            wurzel,
        })
    }

    /// Neu Ladbares liegt direkt in einem vom Spieler gewählten Ordner. Java bleibt am normalen Ort.
    pub fn verlegt(mut self, ziel: impl Into<PathBuf>) -> Self {
        self.meta = ziel.into();
        self
    }

    pub fn versionen(&self) -> PathBuf {
        self.meta.join("versions")
    }
    pub fn version(&self, id: &str) -> PathBuf {
        self.versionen().join(id)
    }
    pub fn bibliotheken(&self) -> PathBuf {
        self.meta.join("libraries")
    }
    pub fn assets(&self) -> PathBuf {
        self.meta.join("assets")
    }
    pub fn natives(&self) -> PathBuf {
        self.meta.join("natives")
    }
    pub fn java(&self) -> PathBuf {
        self.java.clone()
    }
    pub fn mods(&self) -> PathBuf {
        self.meta.join("mod_cache")
    }
    pub fn laeufe(&self) -> PathBuf {
        self.wurzel.join("logs").join("game")
    }
}

/// Prüft einen relativen Pfad aus einer fremden Quelle, damit er nie aus dem Zielordner ausbricht.
pub fn relativ(pfad: &str) -> Ergebnis<PathBuf> {
    let p = Path::new(pfad);
    let sauber = !pfad.is_empty()
        && !pfad.contains(['\\', ':', '\0'])
        && p.components().all(|t| matches!(t, Component::Normal(_)));
    if sauber {
        Ok(p.to_owned())
    } else {
        Err(Fehler::Manifest {
            grund: (
                format!("unerlaubter Pfad „{pfad}“"),
                format!("path “{pfad}” is not allowed"),
            )
                .into(),
        })
    }
}

/// Versionsnamen landen in Ordnernamen und Adressen.
pub fn name_pruefen(name: &str) -> Ergebnis<&str> {
    let ok = !name.is_empty()
        && name.len() <= 100
        && !name.starts_with('.')
        && !name.ends_with(['.', ' '])
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._+- ".contains(&b));
    if ok {
        Ok(name)
    } else {
        Err(Fehler::Eingabe {
            grund: (
                format!("„{name}“ ist kein gültiger Versionsname."),
                format!("“{name}” is not a valid version name."),
            )
                .into(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ausbruch_wird_abgelehnt() {
        for boese in ["../x", "a/../../x", "/etc/passwd", "C:\\x", "a\\..\\b", ""] {
            assert!(relativ(boese).is_err(), "{boese}");
        }
        assert_eq!(relativ("a/b.jar").unwrap(), Path::new("a/b.jar"));
    }

    #[test]
    fn namen() {
        for gut in ["1.21.11", "1.14 Pre-Release 1", "0.17.5+build.1"] {
            assert!(name_pruefen(gut).is_ok());
        }
        for boese in ["..", "a/b", "", "a\\b", "x."] {
            assert!(name_pruefen(boese).is_err());
        }
    }

    #[test]
    fn nur_vollstaendige_wurzel() {
        assert!(Ordner::neu("daten").is_err());
        let wurzel = Path::new(if cfg!(windows) {
            "C:/ä b"
        } else {
            "/tmp/ä b"
        });
        let o = Ordner::neu(wurzel).unwrap();
        assert_eq!(o.version("1.8.9"), wurzel.join("meta/versions/1.8.9"));
    }
}
