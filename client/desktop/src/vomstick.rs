//! Wenn der Launcher von einem Stick läuft: Zustand, Passwort im Speicher und was am Ende zu tun ist.

use crate::fehler::{t, Fehler, R};
use crate::programm::{offen, Programm, Zu};
use salami_app_kern::{Aufbau, VomStick};
use salami_auth::stick::{gesperrt, Befristet, OhnePasswort};
use salami_auth::{Geheim, Passwortschutz, Schutz};
use salami_stick::{Stick, Umgebung};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::{Arc, Mutex};

static VOM_STICK: AtomicBool = AtomicBool::new(false);

pub struct Vomstick {
    pub ort: Stick,
    pub umgebung: Umgebung,
    passwort: Passwort,
    beendet: AtomicBool,
}

/// Das Passwort im Speicher und wer damit gerade schreiben darf
#[derive(Default)]
struct Passwort {
    wort: Mutex<Option<Geheim>>,
    gilt: Mutex<Arc<AtomicBool>>,
}

impl Passwort {
    fn schutz(&self) -> Box<dyn Schutz> {
        self.beenden();
        let gilt = Arc::new(AtomicBool::new(true));
        *offen(&self.gilt) = gilt.clone();
        let innen: Box<dyn Schutz> = match offen(&self.wort).clone().map(Passwortschutz::neu) {
            Some(Ok(s)) => Box::new(s),
            _ => Box::new(OhnePasswort),
        };
        Box::new(Befristet { innen, gilt })
    }

    fn beenden(&self) {
        offen(&self.gilt).store(false, SeqCst);
    }
}

impl Vomstick {
    /// Lenkt gleich alles auf den Stick; muss deshalb vor jedem anderen Faden laufen.
    pub fn hier() -> Option<Self> {
        let ort = Stick::hier()?;
        VOM_STICK.store(true, SeqCst);
        Some(Self {
            umgebung: ort.umleiten(),
            ort,
            passwort: Passwort::default(),
            beendet: AtomicBool::new(false),
        })
    }

    pub fn kennung(&self) -> String {
        let mut h = DefaultHasher::new();
        self.ort.ordner.hash(&mut h);
        format!(".stick{:016x}", h.finish())
    }

    pub fn passwort(&self) -> Option<Geheim> {
        offen(&self.passwort.wort).clone()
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
        a.schutz = self.passwort.schutz();
        a.stick_passwort = self.passwort();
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
            *offen(&s.passwort.wort) = neu;
        }
    }

    /// Schließt den Launcher und hält ihn zu, solange der Rückgabewert lebt. Verweigert, wenn noch etwas läuft.
    pub async fn stick_zuhalten(&self) -> R<Zu<'_>> {
        let mut zu = self.ruhig().await?;
        Self::schliessen_in(&mut zu, true).await;
        if let Some(s) = &self.stick {
            s.passwort.beenden();
        }
        Ok(zu)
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

#[cfg(test)]
mod tests {
    use super::*;
    use salami_auth::{stick, Einstellungen, Kontenverwaltung};

    #[test]
    fn altes_passwort_schreibt_nach_dem_wechsel_nicht_mehr() {
        let t = tempfile::tempdir().unwrap();
        let (alt, neu) = (Geheim::neu("altes-wort"), Geheim::neu("neues-wort"));
        let p = Passwort::default();
        let konten = || Kontenverwaltung::neu(t.path(), p.schutz(), Einstellungen::neu(None));
        *offen(&p.wort) = Some(alt.clone());
        let vorher = konten();
        vorher.festschreiben().unwrap();
        p.beenden();
        // Etwas aus dem geschlossenen Launcher läuft noch, während gewechselt wird und danach.
        assert!(vorher.festschreiben().is_err());
        stick::wechseln(t.path(), &alt, &neu).unwrap();
        assert!(vorher.festschreiben().is_err() && vorher.konten().is_err());
        assert_eq!(stick::pruefen(t.path(), &neu), Ok(()));
        *offen(&p.wort) = Some(neu);
        let nachher = konten();
        nachher.festschreiben().unwrap();
        assert!(vorher.festschreiben().is_err());
        assert!(nachher.beiseitegelegte_dateien().is_empty());
    }
}
