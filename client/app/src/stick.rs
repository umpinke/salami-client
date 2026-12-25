//! Was beim Spielen vom Stick anders ist: nichts auf dem fremden Rechner lassen, kein Token auf den Stick.

use crate::Ergebnis;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug)]
pub struct VomStick {
    /// Ordner auf dem Rechner, wenn möglich nur im Arbeitsspeicher. Hier liegt kurz das Token, sonst nichts.
    pub geheimordner: PathBuf,
    /// Ersatz für den Ordner des Benutzers; manche Mods legen dort etwas ab.
    pub heim: PathBuf,
    pub temp: PathBuf,
}

impl VomStick {
    pub(crate) fn umgebung(&self) -> Vec<(String, String)> {
        let temp = self.temp.display().to_string();
        let namen: &[&str] = if cfg!(windows) {
            &["TEMP", "TMP"]
        } else {
            &["TMPDIR"]
        };
        namen
            .iter()
            .map(|n| (n.to_string(), temp.clone()))
            .collect()
    }

    pub(crate) fn java(&self, programm: &Path) -> Ergebnis<Vec<String>> {
        for o in [&self.heim, &self.temp] {
            std::fs::create_dir_all(o).map_err(|e| salami_core::Fehler::datei(o, e))?;
        }
        let mut raus = vec![
            format!("-Duser.home={}", self.heim.display()),
            format!("-Djava.io.tmpdir={}", self.temp.display()),
            // Sonst entsteht je Lauf eine Datei im Temp-Ordner des Rechners.
            "-XX:-UsePerfData".into(),
        ];
        // Unter Linux auf FAT32: Das Hilfsprogramm von Java ist dort nicht ausführbar.
        if cfg!(target_os = "linux") && programm.extension().is_some() {
            raus.push("-Djdk.lang.Process.launchMechanism=VFORK".into());
        }
        Ok(raus)
    }
}
