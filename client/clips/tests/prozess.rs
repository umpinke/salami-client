//! Launcher-Seite gegen echte Aufnahmeprozesse, mit künstlicher Bild- und Tonquelle

#![cfg(debug_assertions)]

use salami_clips::aufseher::{Aufseher, Geduld, Neues, Stand};
use salami_clips::protokoll::{Auftrag, Befehl};
use salami_clips::{prozess, Einstellungen, Grund, KUENSTLICH};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::mpsc::{channel, Receiver};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tempfile::TempDir;

struct Probe {
    t: TempDir,
    spiel: Child,
    a: Arc<Aufseher>,
    neues: Receiver<Neues>,
    auftrag: Auftrag,
}

impl Drop for Probe {
    fn drop(&mut self) {
        let _ = self.spiel.kill();
        let _ = self.spiel.wait();
        self.a.beenden(Duration::from_secs(10));
    }
}

fn aufruf(umgebung: &'static [(&'static str, &'static str)]) -> impl Fn() -> Command {
    move || {
        let mut c = Command::new(env!("CARGO_BIN_EXE_salami-aufnahme-probe"));
        c.arg(prozess::ARGUMENT)
            .env(KUENSTLICH, "1")
            .envs(umgebung.iter().copied());
        c
    }
}

fn starten(
    programm: impl Fn() -> Command + Send + Sync + 'static,
    aendern: impl Fn(&mut Auftrag, &Path),
) -> Probe {
    let t = TempDir::new().unwrap();
    let spiel = Command::new("sleep").arg("60").spawn().unwrap();
    let (an, neues) = channel();
    let geduld = Geduld {
        stille: Duration::from_secs(4),
        neustart: Duration::from_millis(100),
        ende: Duration::from_secs(8),
        ..Default::default()
    };
    let a = Aufseher::neu(programm, move |n| drop(an.send(n)), geduld);
    let e = Einstellungen::lesen(None);
    let mut auftrag = Auftrag {
        pid: spiel.id(),
        gestartet: 0,
        bild: e.bildwerte(),
        kodierer: "auto".into(),
        spielton: true,
        spiel_laut: 1.0,
        mikrofon: false,
        mikrofon_geraet: None,
        mikrofon_laut: 1.0,
        vorher: 5,
        nachher: 0,
        taste_speichern: None,
        taste_umschalten: None,
        ordner: t.path().join("clips"),
        angaben: t.path().join("clip-meta"),
        spiel: "Minecraft".into(),
        spieler: None,
        pause: false,
    };
    aendern(&mut auftrag, t.path());
    assert!(a.starten(auftrag.clone()));
    assert!(!a.starten(auftrag.clone()), "nur eine Aufnahme zugleich");
    Probe {
        t,
        spiel,
        a,
        neues,
        auftrag,
    }
}

impl Probe {
    fn bis<T>(&self, was: &str, f: impl Fn(&Neues) -> Option<T>) -> T {
        let ende = Instant::now() + Duration::from_secs(20);
        let mut gesehen = vec![];
        while let Ok(n) = self
            .neues
            .recv_timeout(ende.saturating_duration_since(Instant::now()))
        {
            if let Some(t) = f(&n) {
                return t;
            }
            gesehen.push(n);
        }
        panic!("{was} kam nicht: {gesehen:?}");
    }

    fn laeuft(&self, mindestens: u32) {
        self.bis("Laeuft", |n| match n {
            Neues::Stand(Stand::Laeuft { sekunden }) if *sekunden >= mindestens => Some(()),
            _ => None,
        });
    }

    fn gespeichert(&self) -> PathBuf {
        self.bis("Gespeichert", |n| match n {
            Neues::Gespeichert { datei, .. } => Some(datei.clone()),
            _ => None,
        })
    }

    fn nicht(&self) -> Grund {
        self.bis("NichtGespeichert", |n| match n {
            Neues::NichtGespeichert { grund, .. } => Some(*grund),
            _ => None,
        })
    }

    fn aus(&self) {
        self.bis("Aus", |n| (*n == Neues::Stand(Stand::Aus)).then_some(()));
    }
}

fn dauer(p: &Path) -> f64 {
    let r = Command::new("ffprobe")
        .args([
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "csv=p=0",
        ])
        .arg(p)
        .output()
        .unwrap();
    assert!(
        r.stderr.is_empty(),
        "{}",
        String::from_utf8_lossy(&r.stderr)
    );
    String::from_utf8(r.stdout).unwrap().trim().parse().unwrap()
}

#[test]
fn speichern_pausieren_beenden() {
    let p = starten(aufruf(&[]), |_, _| {});
    p.laeuft(2);
    assert!(p.a.befehl(Befehl::Speichern));
    // Doppelt gedrückt gibt nur einen Clip.
    p.a.befehl(Befehl::Speichern);
    let d = p.gespeichert();
    let s = dauer(&d);
    assert!((1.5..6.5).contains(&s), "{s}");
    p.a.befehl(Befehl::Pause);
    p.bis("Pausiert", |n| {
        (*n == Neues::Stand(Stand::Pausiert)).then_some(())
    });
    p.a.befehl(Befehl::Speichern);
    assert_eq!(p.nicht(), Grund::Pausiert);
    p.a.befehl(Befehl::Weiter);
    p.laeuft(1);
    p.a.befehl(Befehl::Speichern);
    let d = p.gespeichert();
    // Von vor der Pause ist nichts dabei.
    assert!(dauer(&d) < 4.0);
    p.a.beenden(Duration::from_secs(5));
    assert_eq!(p.a.stand(), Stand::Aus);
    assert_eq!(fs::read_dir(p.t.path().join("clips")).unwrap().count(), 2);
}

#[test]
fn spielende_mitten_im_speichern() {
    let mut p = starten(aufruf(&[]), |a, _| a.nachher = 30);
    p.laeuft(2);
    p.a.befehl(Befehl::Speichern);
    p.bis("Speichert", |n| (*n == Neues::Speichert).then_some(()));
    p.spiel.kill().unwrap();
    p.spiel.wait().unwrap();
    let d = p.gespeichert();
    assert!(dauer(&d) >= 1.5);
    p.aus();
}

#[test]
fn launcher_beendet_mitten_im_speichern() {
    let p = starten(aufruf(&[]), |a, _| a.nachher = 30);
    p.laeuft(2);
    p.a.befehl(Befehl::Speichern);
    p.a.beenden(Duration::from_secs(10));
    assert!(dauer(&p.gespeichert()) >= 1.5);
}

#[test]
fn absturz_wird_neu_gestartet_bis_es_reicht() {
    let p = starten(aufruf(&[("SALAMI_CLIPS_STURZ", "2600")]), |a, _| {
        a.nachher = 20
    });
    p.laeuft(1);
    p.a.befehl(Befehl::Speichern);
    assert_eq!(p.nicht(), Grund::Abgestuerzt);
    p.laeuft(0);
    let grund = p.bis("Fehler", |n| match n {
        Neues::Stand(Stand::Fehler { grund }) => Some(*grund),
        _ => None,
    });
    assert_eq!(grund, Grund::Abgestuerzt);
    assert!(!p.a.befehl(Befehl::Speichern));
}

#[test]
fn haengender_prozess_wird_beendet() {
    let haengt = || {
        let mut c = Command::new("sleep");
        c.arg("60");
        c
    };
    let p = starten(haengt, |_, _| {});
    let beginn = Instant::now();
    p.bis("Fehler", |n| match n {
        Neues::Stand(Stand::Fehler { .. }) => Some(()),
        _ => None,
    });
    assert!(beginn.elapsed() < Duration::from_secs(18));
}

#[test]
fn programm_fehlt() {
    let p = starten(|| Command::new("/gibt/es/nicht"), |_, _| {});
    p.bis("Fehler", |n| match n {
        Neues::Stand(Stand::Fehler { .. }) => Some(()),
        _ => None,
    });
}

#[test]
fn unbeschreibbarer_ordner() {
    let p = starten(aufruf(&[]), |a, t| {
        fs::write(t.join("sperre"), b"").unwrap();
        a.ordner = t.join("sperre/clips");
    });
    p.laeuft(1);
    p.a.befehl(Befehl::Speichern);
    assert_eq!(p.nicht(), Grund::Ordner);
    // Die Aufnahme geht weiter.
    p.laeuft(2);
}

#[test]
fn volle_platte() {
    let p = starten(aufruf(&[("SALAMI_CLIPS_FREI", "150000000")]), |_, _| {});
    p.laeuft(1);
    p.a.befehl(Befehl::Speichern);
    assert_eq!(p.nicht(), Grund::PlatteVoll);
    assert_eq!(fs::read_dir(p.t.path().join("clips")).unwrap().count(), 0);
}

/// Nichts nimmt mehr auf, solange niemand weitermacht.
fn bleibt_pausiert(p: &Probe, wie_lange: Duration) {
    let ende = Instant::now() + wie_lange;
    while let Ok(n) = p
        .neues
        .recv_timeout(ende.saturating_duration_since(Instant::now()))
    {
        assert!(
            !matches!(n, Neues::Stand(Stand::Laeuft { .. } | Stand::Wartet)),
            "{n:?}"
        );
    }
    assert_eq!(p.a.stand(), Stand::Pausiert);
}

#[test]
fn pause_uebersteht_den_absturz() {
    let p = starten(aufruf(&[("SALAMI_CLIPS_STURZ", "2600")]), |_, _| {});
    p.laeuft(1);
    assert!(p.a.befehl(Befehl::Pause));
    bis_pausiert(&p);
    // Der zweite Prozess stürzt nach 2,6 s auch ab, der dritte noch nicht.
    bleibt_pausiert(&p, Duration::from_secs(5));
    assert!(p.a.befehl(Befehl::Weiter));
    p.laeuft(0);
}

#[test]
fn pause_uebersteht_neue_einstellungen_und_spiele() {
    let p = starten(aufruf(&[]), |_, _| {});
    p.laeuft(1);
    p.a.befehl(Befehl::Pause);
    bis_pausiert(&p);
    p.a.beenden(Duration::from_secs(10));
    p.aus();
    assert!(!p.a.befehl(Befehl::Weiter), "niemand da");
    let mut anderes = p.auftrag.clone();
    anderes.vorher = 10;
    assert!(p.a.starten(anderes));
    bis_pausiert(&p);
    bleibt_pausiert(&p, Duration::from_secs(2));
    p.a.befehl(Befehl::Speichern);
    assert_eq!(p.nicht(), Grund::Pausiert);
    p.a.befehl(Befehl::Weiter);
    p.laeuft(1);
}

fn bis_pausiert(p: &Probe) {
    p.bis("Pausiert", |n| {
        (*n == Neues::Stand(Stand::Pausiert)).then_some(())
    });
}
