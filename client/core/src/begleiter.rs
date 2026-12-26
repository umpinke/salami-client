//! Kleiner Hilfsprozess zwischen Launcher und Spiel. Er ist dasselbe Programm mit einem
//! Sonderargument, läuft ohne den Launcher weiter, schwärzt und schreibt das Protokoll und hält
//! fest, wie das Spiel endete. Der Auftrag samt Token kommt über die Standardeingabe.

use crate::argumente::argumentdatei;
use crate::java::JAVA_UMGEBUNG;
use crate::lauf::{Ende, Endegrund, Lauf, BEENDEN, PROTOKOLL};
use crate::protokoll::{Schreiber, Schwaerzer, Zeilenleser};
use crate::system::{ohne_appimage, Prozessmarke};
use crate::{Ergebnis, Fehler, Grund};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, ExitStatus, Stdio};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};

const ARGUMENT: &str = "--salami-begleiter";
const ZEILE_HOECHSTENS: u64 = 1 << 20;

/// Enthält den Zugangstoken, deshalb ohne `Debug`.
#[derive(Serialize, Deserialize)]
pub(crate) struct Begleitauftrag {
    pub laufordner: PathBuf,
    /// Nur für dieses eine Spiel und nur für den Spieler lesbar; verschwindet danach.
    #[serde(default)]
    pub geheimordner: Option<PathBuf>,
    pub programm: PathBuf,
    pub huelle: Vec<String>,
    pub danach: Vec<String>,
    pub argumente: Vec<String>,
    /// Argumente über eine Datei übergeben: hält den Token aus der Prozessliste.
    pub ueber_datei: bool,
    pub umgebung: Vec<(String, String)>,
    pub geheim: Vec<String>,
    pub lauf: Lauf,
}

/// Als Erstes in `main` aufrufen. Kehrt nur zurück, wenn dies ein normaler Programmstart ist.
pub fn aufruf() {
    if std::env::args_os().nth(1).is_some_and(|a| a == ARGUMENT) {
        let ok = begleiten();
        std::process::exit(if ok { 0 } else { 1 });
    }
}

/// Startet den Begleiter und wartet auf seine Bestätigung, dass das Spiel läuft.
pub(crate) fn starten(programm: Option<&Path>, auftrag: &Begleitauftrag) -> Ergebnis<Lauf> {
    let fehler = |grund: Grund| Fehler::Start { grund };
    let programm = match programm {
        Some(p) => p.to_owned(),
        // Der eingehängte Inhalt eines AppImage verschwindet mit dem Launcher, die Datei selbst nicht.
        None => match std::env::var_os("APPIMAGE") {
            Some(p) => p.into(),
            None => std::env::current_exe().map_err(|e| fehler(e.to_string().into()))?,
        },
    };
    let mut befehl = Command::new(programm);
    befehl
        .arg(ARGUMENT)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
        befehl.creation_flags(0x0000_0008 | 0x0000_0200);
    }
    let mut kind = befehl.spawn().map_err(|e| fehler(e.to_string().into()))?;
    let daten = serde_json::to_vec(auftrag).expect("Auftrag ist JSON");
    let gesendet = kind.stdin.take().unwrap().write_all(&daten);
    let mut antwort = String::new();
    let gelesen = BufReader::new(kind.stdout.take().unwrap()).read_line(&mut antwort);
    // Fertige Begleiter abholen, solange der Launcher läuft (sonst bleiben Zombies).
    std::thread::spawn(move || kind.wait());
    gesendet
        .and(gelesen)
        .map_err(|e| fehler(e.to_string().into()))?;
    match antwort.trim_end().split_once(' ') {
        Some(("ok", lauf)) => serde_json::from_str(lauf).map_err(|e| fehler(e.to_string().into())),
        Some((_, grund)) => Err(fehler(grund.into())),
        None => Err(fehler(
            (
                "der Hilfsprozess antwortet nicht",
                "the helper process does not respond",
            )
                .into(),
        )),
    }
}

fn begleiten() -> bool {
    #[cfg(unix)]
    let _ = rustix::process::setsid();
    let mut raus = std::io::stdout();
    let mut eingabe = vec![];
    let auftrag = std::io::stdin()
        .read_to_end(&mut eingabe)
        .ok()
        .and_then(|_| serde_json::from_slice::<Begleitauftrag>(&eingabe).ok());
    let Some(auftrag) = auftrag else {
        let _ = writeln!(raus, "fehler unlesbarer Auftrag");
        return false;
    };
    let melden = |lauf: &Lauf| {
        let json = serde_json::to_string(lauf).expect("Lauf ist JSON");
        let _ = writeln!(std::io::stdout(), "ok {json}");
        let _ = std::io::stdout().flush();
    };
    match spielen(auftrag, melden) {
        Ok(()) => true,
        Err(e) => {
            let _ = writeln!(raus, "fehler {}", e.to_string().replace('\n', " "));
            false
        }
    }
}

fn spielen(a: Begleitauftrag, gestartet: impl FnOnce(&Lauf)) -> std::io::Result<()> {
    let geheim = Arc::new(Schwaerzer::neu(a.geheim));
    let schreiber = Arc::new(Mutex::new(Schreiber::neu(a.laufordner.join(PROTOKOLL))?));
    let geheimordner = a.geheimordner.map(Geheimordner::neu).transpose()?;
    let geheimort = geheimordner.as_ref().map_or(&a.laufordner, |g| &g.0);
    let argdatei = Arc::new(Argumentdatei(geheimort.join("argumente.txt")));
    let mut lauf = a.lauf;

    let mut befehl = match a.huelle.split_first() {
        None => Command::new(&a.programm),
        Some((huelle, rest)) => {
            let mut b = Command::new(huelle);
            b.args(rest).arg(&a.programm);
            // Eigene Prozessgruppe, damit „Beenden“ auch Java hinter der Hülle erreicht.
            #[cfg(unix)]
            std::os::unix::process::CommandExt::process_group(&mut b, 0);
            b
        }
    };
    ohne_appimage(&mut befehl);
    if a.ueber_datei {
        argdatei.anlegen(&argumentdatei(&a.argumente))?;
        befehl.arg(format!("@{}", argdatei.0.display()));
    } else {
        befehl.args(&a.argumente);
    }
    befehl
        .current_dir(&lauf.spielordner)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for name in JAVA_UMGEBUNG {
        befehl.env_remove(name);
    }
    befehl.envs(a.umgebung);
    let beginn = (Instant::now(), SystemTime::now());
    let mut kind = befehl.spawn()?;

    lauf.spiel = Prozessmarke::von(kind.id());
    lauf.begleiter = Prozessmarke::von(std::process::id());
    if let Err(e) = lauf.speichern(&a.laufordner) {
        let _ = kind.kill();
        let _ = kind.wait();
        return Err(std::io::Error::other(e.to_string()));
    }
    gestartet(&lauf);

    let (fertig, warten) = mpsc::channel();
    let quellen: [Box<dyn Read + Send>; 2] = [
        Box::new(kind.stdout.take().unwrap()),
        Box::new(kind.stderr.take().unwrap()),
    ];
    for quelle in quellen {
        let (geheim, schreiber, argdatei, fertig) = (
            geheim.clone(),
            schreiber.clone(),
            argdatei.clone(),
            fertig.clone(),
        );
        std::thread::spawn(move || {
            mitschreiben(quelle, &geheim, &schreiber, &argdatei);
            let _ = fertig.send(());
        });
    }
    let spaetestens = argdatei.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(20));
        spaetestens.weg();
    });

    let status = kind.wait()?;
    // Vom Spiel geöffnete Programme (Browser) können die Ausgabe offen halten: nicht ewig warten.
    for _ in 0..2 {
        let _ = warten.recv_timeout(Duration::from_secs(2));
    }
    argdatei.weg();
    for log in ["logs/latest.log", "logs/debug.log"] {
        geheim.datei(&lauf.spielordner.join(log));
    }
    let java_absturz = lauf
        .spiel
        .as_ref()
        .map(|s| geheimort.join(format!("hs_err_{}.log", s.pid)))
        .filter(|p| p.is_file());
    if let Some(p) = &java_absturz {
        geheim.datei(p);
    }
    // Geschwärzt darf der Bericht zu den anderen.
    let java_absturz = java_absturz.and_then(|p| {
        let ziel = a.laufordner.join(p.file_name()?);
        (p == ziel || fs::copy(&p, &ziel).is_ok()).then_some(ziel)
    });
    drop(geheimordner);
    let bericht = java_absturz.or_else(|| neuer_bericht(&lauf.spielordner, beginn.1));
    lauf.ende = Some(auswerten(
        status,
        beginn.0.elapsed().as_secs(),
        a.laufordner.join(BEENDEN).exists(),
        bericht,
    ));
    let gespeichert = lauf.speichern(&a.laufordner);
    if let Some((programm, rest)) = a.danach.split_first() {
        let start = ohne_appimage(&mut Command::new(programm))
            .args(rest)
            .current_dir(&lauf.spielordner)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
        if let Err(e) = start {
            let _ = schreiber
                .lock()
                .unwrap()
                .zeile(&format!("[Salami] Befehl nach dem Spiel: {e}"));
        }
    }
    gespeichert.map_err(|e| std::io::Error::other(e.to_string()))
}

fn auswerten(
    status: ExitStatus,
    dauer_sekunden: u64,
    gewollt: bool,
    bericht: Option<PathBuf>,
) -> Ende {
    #[cfg(unix)]
    let signal = std::os::unix::process::ExitStatusExt::signal(&status);
    #[cfg(not(unix))]
    let signal = None;
    // Java endet nach SIGTERM/SIGINT/SIGHUP geordnet mit 128 + Signal.
    let geordnet =
        matches!(status.code(), Some(129 | 130 | 143)) || matches!(signal, Some(1 | 2 | 15));
    let grund = if gewollt || geordnet && bericht.is_none() {
        Endegrund::Beendet
    } else if bericht.is_some() || !status.success() {
        Endegrund::Absturz { bericht }
    } else {
        Endegrund::Normal
    };
    Ende {
        dauer_sekunden,
        code: status.code(),
        signal,
        grund,
    }
}

/// Neuester Absturzbericht, der seit dem Start entstanden ist.
fn neuer_bericht(spielordner: &Path, seit: SystemTime) -> Option<PathBuf> {
    fs::read_dir(spielordner.join("crash-reports"))
        .ok()?
        .flatten()
        .filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path())))
        .filter(|(zeit, _)| *zeit >= seit)
        .max()
        .map(|(_, p)| p)
}

fn mitschreiben(
    quelle: Box<dyn Read + Send>,
    geheim: &Schwaerzer,
    raus: &Mutex<Schreiber>,
    argdatei: &Argumentdatei,
) {
    let mut quelle = BufReader::new(quelle);
    let mut leser = Zeilenleser::default();
    let schreiben = |text: Option<String>| {
        if let Some(t) = text {
            // Ein voller Datenträger darf das Spiel nicht anhalten: weiterlesen, Zeile verlieren.
            let _ = raus.lock().unwrap().zeile(&geheim.text(&t));
        }
    };
    let mut zeile = vec![];
    loop {
        zeile.clear();
        match (&mut quelle)
            .take(ZEILE_HOECHSTENS)
            .read_until(b'\n', &mut zeile)
        {
            Ok(0) | Err(_) => break,
            Ok(_) => {}
        }
        argdatei.weg();
        let text = String::from_utf8_lossy(&zeile);
        schreiben(leser.zeile(text.trim_end_matches(['\r', '\n'])));
    }
    schreiben(leser.rest());
}

struct Geheimordner(PathBuf);

impl Geheimordner {
    fn neu(pfad: PathBuf) -> std::io::Result<Self> {
        #[cfg_attr(not(unix), allow(unused_mut))]
        let mut o = fs::DirBuilder::new();
        #[cfg(unix)]
        std::os::unix::fs::DirBuilderExt::mode(&mut o, 0o700);
        o.create(&pfad)?;
        Ok(Self(pfad))
    }
}

impl Drop for Geheimordner {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// Java liest die Datei beim Start; danach muss sie sofort weg, denn der Token steht darin.
struct Argumentdatei(PathBuf);

impl Argumentdatei {
    fn anlegen(&self, inhalt: &str) -> std::io::Result<()> {
        let mut optionen = fs::OpenOptions::new();
        optionen.write(true).create_new(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut optionen, 0o600);
        optionen.open(&self.0)?.write_all(inhalt.as_bytes())
    }

    fn weg(&self) {
        let _ = fs::remove_file(&self.0);
    }
}

impl Drop for Argumentdatei {
    fn drop(&mut self) {
        self.weg();
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::process::ExitStatusExt;

    #[test]
    fn endegruende() {
        let g = |roh, gewollt, bericht: Option<&str>| {
            auswerten(
                ExitStatus::from_raw(roh),
                1,
                gewollt,
                bericht.map(Into::into),
            )
            .grund
        };
        assert_eq!(g(0, false, None), Endegrund::Normal);
        assert_eq!(g(1 << 8, false, None), Endegrund::Absturz { bericht: None });
        assert_eq!(g(143 << 8, false, None), Endegrund::Beendet);
        assert_eq!(g(9, true, None), Endegrund::Beendet);
        assert_eq!(g(9, false, None), Endegrund::Absturz { bericht: None });
        assert!(matches!(
            g(0, false, Some("/c.txt")),
            Endegrund::Absturz { bericht: Some(_) }
        ));
    }
}
