//! Was der Launcher von selbst neu bekommt: eigene Updates, die Salami-Mod, dazu die Anzeige in Discord.
//!
//! Kennt weder Tauri noch Oberfläche. Nichts hier darf den Start des Launchers oder eines Spiels verhindern:
//! Jeder Weg hat eine Frist, und nach einem Fehler gilt der letzte gute Stand.

pub mod discord;
mod fehler;
pub mod freigabe;
pub mod nachladen;
mod netz;
mod signatur;
pub mod update;

pub use fehler::Fehler;
pub use freigabe::{Freigabe, Freigaben};
pub use nachladen::{Modstand, Nachladen};
pub use netz::Netz;
pub use update::{Fristen, Haelt, Selbstupdate, Stand, Umgebung, Vorstart};

use semver::Version;
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub type Ergebnis<T> = Result<T, Fehler>;

/// So oft fragt der Launcher von selbst nach Updates, Mod und Freigaben.
pub const ABSTAND: Duration = Duration::from_secs(4 * 3600);

/// Öffentlicher Schlüssel der Launcher-Updates in der Form von Tauri. Darf sich nie ändern.
pub const UPDATE_SCHLUESSEL: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEVFNjEyRDc2M0QxNjI5NzAKUldSd0tSWTlkaTFoN3NBanZQNmZyVmpYTWZ2cnVHTWJFd3hXU05PcWhwUjhIV3pRZjFaeGVjVmcK";
/// Öffentlicher Schlüssel der Mod-Liste (Ed25519). Darf sich nie ändern.
pub const MOD_SCHLUESSEL: &str = "wJ6dgi5WzL+EXkMaDfyLnn3qXrW+GIPOJ/XRkTJLdkU=";
const GITHUB: &str = "https://github.com/umpinke/salami-client";
const CAPES: &str = "https://salami-client-zaehler.umpinke.de/capes";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Kanal {
    Normal,
    Beta,
    Owner,
}

/// Woher alles kommt und womit es unterschrieben sein muss
#[derive(Clone, Debug)]
pub struct Adressen {
    pub github: String,
    pub capes: String,
    pub update_schluessel: String,
    pub mod_schluessel: String,
}

impl Adressen {
    pub fn echt() -> Self {
        Self {
            github: GITHUB.into(),
            capes: CAPES.into(),
            update_schluessel: UPDATE_SCHLUESSEL.into(),
            mod_schluessel: MOD_SCHLUESSEL.into(),
        }
    }

    /// Der Entwicklungsbau fragt nie die echten Server. Zum Ausprobieren zeigt `SALAMI_NEUES` auf einen eigenen,
    /// `SALAMI_UPDATE_SCHLUESSEL` und `SALAMI_MOD_SCHLUESSEL` nennen dessen öffentliche Schlüssel, `SALAMI_DIENSTE`
    /// die Freigaben. Ein Release liest nichts davon.
    pub fn vom_bau() -> Option<Self> {
        if !cfg!(debug_assertions) {
            return Some(Self::echt());
        }
        let wert = |name| std::env::var(name).ok().filter(|w| !w.is_empty());
        let basis = wert("SALAMI_NEUES")?.trim_end_matches('/').to_owned();
        Some(Self {
            capes: format!(
                "{}/capes",
                wert("SALAMI_DIENSTE")
                    .as_deref()
                    .unwrap_or(&basis)
                    .trim_end_matches('/')
            ),
            github: basis,
            update_schluessel: wert("SALAMI_UPDATE_SCHLUESSEL").unwrap_or_default(),
            mod_schluessel: wert("SALAMI_MOD_SCHLUESSEL").unwrap_or_default(),
        })
    }

    pub fn launcher(&self, k: Kanal) -> String {
        let weg = match k {
            Kanal::Normal => "latest/download",
            Kanal::Beta => "download/beta",
            Kanal::Owner => "download/owner",
        };
        format!("{}/releases/{weg}/latest.json", self.github)
    }

    pub fn modliste(&self, beta: bool) -> String {
        let marke = if beta { "mod-beta" } else { "mod-latest" };
        format!(
            "{}/releases/download/{marke}/mod-manifest.json",
            self.github
        )
    }
}

/// Reihenfolge der Versionen; was hinter einem `+` steht, zählt nicht.
pub fn vergleichen(a: &Version, b: &Version) -> Ordering {
    a.cmp_precedence(b)
}

/// Versionen stehen mal mit und mal ohne `v` davor.
pub(crate) fn version(text: &str) -> Option<Version> {
    let t = text.trim();
    Version::parse(t.strip_prefix('v').unwrap_or(t)).ok()
}

/// Millisekunden seit 1970
pub fn jetzt() -> i64 {
    let seit = SystemTime::now().duration_since(UNIX_EPOCH);
    seit.map_or(0, |d| d.as_millis() as i64)
}

/// Liegt der Zeitpunkt höchstens so weit zurück? Einer in der Zukunft gilt nicht, die Uhr war dann verstellt.
pub(crate) fn frisch(zeitpunkt: i64, hoechstens: Duration) -> bool {
    (0..=hoechstens.as_millis() as i64).contains(&(jetzt() - zeitpunkt))
}

pub(crate) fn offen<T>(m: &std::sync::Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

pub(crate) async fn blockierend<T: Send + 'static>(
    arbeit: impl FnOnce() -> Ergebnis<T> + Send + 'static,
) -> Ergebnis<T> {
    let fertig = tokio::task::spawn_blocking(arbeit).await;
    fertig.map_err(|e| Fehler::Einbau {
        grund: e.to_string(),
    })?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn feste_adressen() {
        let a = Adressen::echt();
        let b = "https://github.com/umpinke/salami-client/releases";
        for (k, weg) in [
            (Kanal::Normal, "latest/download/latest.json"),
            (Kanal::Beta, "download/beta/latest.json"),
            (Kanal::Owner, "download/owner/latest.json"),
        ] {
            assert_eq!(a.launcher(k), format!("{b}/{weg}"));
        }
        for (beta, weg) in [(false, "mod-latest"), (true, "mod-beta")] {
            assert_eq!(
                a.modliste(beta),
                format!("{b}/download/{weg}/mod-manifest.json")
            );
        }
    }

    #[test]
    fn reihenfolge() {
        let v = |t| version(t).unwrap();
        let l = [
            "3.0.0",
            "v3.0.1-beta.2",
            "3.0.1-beta.10",
            "3.0.1-owner.1",
            "3.0.1",
        ];
        for p in l.windows(2) {
            assert_eq!(vergleichen(&v(p[0]), &v(p[1])), Ordering::Less, "{p:?}");
        }
        assert_eq!(
            vergleichen(&v("2.1.7+1.21.11"), &v("2.1.7+26.4")),
            Ordering::Equal
        );
        assert!(version("neu").is_none());
    }

    #[test]
    fn verstellte_uhr() {
        assert!(frisch(jetzt() - 1000, ABSTAND));
        assert!(!frisch(
            jetzt() - ABSTAND.as_millis() as i64 - 1000,
            ABSTAND
        ));
        assert!(!frisch(jetzt() + 60_000, ABSTAND));
    }
}
