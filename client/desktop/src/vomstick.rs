//! Wenn der Launcher von einem Stick läuft: Zustand, Passwort im Speicher und was am Ende zu tun ist.

use crate::fehler::{t, Fehler, R};
use crate::programm::{offen, Programm};
use salami_app_kern::{Aufbau, VomStick};
use salami_auth::stick::{gesperrt, OhnePasswort};
use salami_auth::Geheim;
use salami_auth::Passwortschutz;
use salami_stick::{Stick, Umgebung};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::Mutex;

static VOM_STICK: AtomicBool = AtomicBool::new(false);

pub struct Vomstick {
    pub ort: Stick,
    pub umgebung: Umgebung,
    passwort: Mutex<Option<Geheim>>,
    beendet: AtomicBool,
}

impl Vomstick {
    /// Lenkt gleich alles auf den Stick; muss deshalb vor jedem anderen Faden laufen.
    pub fn hier() -> Option<Self> {
        let ort = Stick::hier()?;
        VOM_STICK.store(true, SeqCst);
        Some(Self {
            umgebung: ort.umleiten(),
            ort,
            passwort: Mutex::default(),
            beendet: AtomicBool::new(false),
        })
    }

    pub fn kennung(&self) -> String {
        let mut h = DefaultHasher::new();
        self.ort.ordner.hash(&mut h);
        format!(".stick{:016x}", h.finish())
    }

    pub fn passwort(&self) -> Option<Geheim> {
        offen(&self.passwort).clone()
    }

    pub fn da(&self) -> R<()> {
        match self.ort.da() {
            true => Ok(()),
            false => Err(salami_stick::Fehler::LaufwerkFehlt.into()),
        }
    }

    pub fn bereit(&self) -> R<()> {
        self.da()?;
        if self.beendet.load(SeqCst) {
            return Err(Fehler::neu(
                "stick_beendet",
                t("Der Launcher wird beendet.", "The launcher is closing."),
                t("Starte ihn neu.", "Start it again."),
            ));
        }
        match self.ort.schreibbar() {
            true => Ok(()),
            false => Err(salami_stick::Fehler::Schreibgeschuetzt.into()),
        }
    }

    /// Mit verschlossenen Konten geht nichts auf, auch nicht ohne sie: Sonst hielte der Launcher sie für kaputt.
    pub fn entsperrt(&self) -> R<()> {
        if self.passwort().is_none() && gesperrt(&self.ort.daten)? {
            return Err(Fehler::neu(
                "stick_gesperrt",
                t("Der Stick ist gesperrt.", "The stick is locked."),
                t("Gib dein Passwort ein.", "Enter your password."),
            ));
        }
        Ok(())
    }

    pub fn einrichten(&self, a: &mut Aufbau) {
        let geheim = self.passwort();
        a.schutz = match geheim.clone().map(Passwortschutz::neu) {
            Some(Ok(s)) => Box::new(s),
            _ => Box::new(OhnePasswort),
        };
        a.stick_passwort = geheim;
        a.stick = Some(VomStick {
            geheimordner: self.umgebung.geheimordner.clone(),
            heim: self.ort.daten.join("heim"),
            temp: self.umgebung.ablage.join("temp"),
        });
    }

    /// Ganz zuletzt, wenn niemand mehr schreibt
    pub fn ende(&self) {
        let _ = salami_stick::sichern(&self.ort.ordner);
        if let Some(o) = &self.umgebung.wegwerfen {
            let _ = std::fs::remove_dir_all(o);
        }
    }
}

impl Programm {
    pub fn stick_passwort(&self, neu: Option<Geheim>) {
        if let Some(s) = &self.stick {
            *offen(&s.passwort) = neu;
        }
    }

    pub fn stick_beendet(&self) {
        if let Some(s) = &self.stick {
            s.beendet.store(true, SeqCst);
        }
    }

    /// Vor der Anmeldung, nicht erst danach: Ohne Passwort ließe sich das Konto nicht speichern.
    pub fn stick_fuer_konten(&self) -> R<()> {
        match &self.stick {
            Some(s) if s.passwort().is_none() => Err(Fehler::neu(
                "stick_passwort_fehlt",
                t(
                    "Der Stick braucht zuerst ein Passwort.",
                    "The stick needs a password first.",
                ),
                t(
                    "Es schützt deine Konten, falls du den Stick verlierst.",
                    "It protects your accounts if you lose the stick.",
                ),
            )),
            _ => Ok(()),
        }
    }
}

/// macOS legt den Fensterspeicher immer beim Benutzer ab. Dann lieber gar keinen.
pub fn fluechtig() -> bool {
    cfg!(target_os = "macos") && VOM_STICK.load(SeqCst)
}

pub fn beilagen() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let o = exe.parent()?.join("beilagen");
    (VOM_STICK.load(SeqCst) && o.is_dir()).then_some(o)
}

/// Programme des Rechners bekommen dessen eigene Ordner zurück und lassen den Stick in Ruhe.
fn mit_system(ziel: &std::ffi::OsStr) -> io::Result<()> {
    let programm = match cfg!(target_os = "macos") {
        true => "open",
        false => "xdg-open",
    };
    let mut b = Command::new(programm);
    b.arg(ziel)
        .current_dir("/")
        .env_remove("LD_LIBRARY_PATH")
        .env_remove("LD_PRELOAD")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let mut kind = salami_stick::wie_vorher(&mut b).spawn()?;
    std::thread::spawn(move || kind.wait());
    Ok(())
}

pub fn browser(adresse: &str) -> io::Result<()> {
    match cfg!(unix) && VOM_STICK.load(SeqCst) {
        true => mit_system(adresse.as_ref()),
        false => salami_auth::standardbrowser(adresse),
    }
}

pub fn ordner_zeigen(ziel: &Path) -> io::Result<()> {
    match cfg!(unix) && VOM_STICK.load(SeqCst) {
        true => mit_system(ziel.as_os_str()),
        false => open::that_detached(ziel),
    }
}
