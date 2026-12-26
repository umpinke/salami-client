//! Der Aufnahmeprozess: hält die letzten Sekunden im Speicher und schreibt sie auf Wunsch als Clip.

use crate::fehler::Grund;
use crate::protokoll::{self, Auftrag, Befehl, Meldung};
use crate::quelle::{self, Bauen, Quelle, Zugang};
use crate::ring::Ring;
use crate::sichern::{sichern, Ziel};
use crate::strom::{Zeit, SEKUNDE};
use std::io::{self, BufReader};
use std::path::PathBuf;
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

pub const ARGUMENT: &str = "--salami-aufnahme";
/// So lange darf der Kodierer brauchen, bis das letzte Bild fertig ist.
const NACHLAUF: Duration = Duration::from_millis(700);
const TAKT: Duration = Duration::from_millis(50);
/// Mehr Arbeitsspeicher nimmt die Aufnahme dem Spiel nie weg.
const SPEICHER: usize = 768 << 20;

/// Gehört als Erstes in `main`: Ist das Programm als Aufnahmeprozess gestartet, kehrt der Aufruf nicht zurück.
pub fn aufruf() {
    if std::env::args_os().nth(1).is_some_and(|a| a == ARGUMENT) {
        std::process::exit(haupt());
    }
}

fn haupt() -> i32 {
    // Ein Thread, der still stirbt, ließe die Aufnahme stehen. Lieber ganz enden, der Launcher startet neu.
    let alt = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |p| {
        alt(p);
        std::process::exit(70);
    }));
    let mut ein = BufReader::new(io::stdin());
    let auftrag: Auftrag = match protokoll::empfangen(&mut ein) {
        Ok(Some(a)) => a,
        r => {
            eprintln!("Kein Auftrag: {r:?}");
            return 64;
        }
    };
    let (an, eingang) = channel();
    let befehle = an.clone();
    thread::spawn(move || {
        while let Ok(Some(b)) = protokoll::empfangen::<Befehl>(&mut ein) {
            if befehle.send(Eingang::Befehl(b)).is_err() {
                return;
            }
        }
        // Der Launcher ist weg.
        let _ = befehle.send(Eingang::Befehl(Befehl::Ende));
    });
    let mut melden = |m: Meldung| {
        // Hört niemand mehr zu, kommt gleich auch das Ende von der anderen Seite.
        let _ = protokoll::senden(&mut io::stdout().lock(), &m);
    };
    match lauf(&auftrag, an, &eingang, &mut melden, &quelle::oeffnen) {
        Ok(()) => 0,
        Err(grund) => {
            melden(Meldung::Fehler { grund });
            0
        }
    }
}

#[derive(Debug)]
pub enum Eingang {
    Befehl(Befehl),
    Zugang(Zugang),
    Gesichert(Result<PathBuf, Grund>),
}

struct Wunsch {
    bis: Zeit,
    spaetestens: Instant,
}

struct Lauf<'a> {
    auftrag: &'a Auftrag,
    ring: Ring,
    quelle: Box<dyn Quelle>,
    pause: bool,
    wunsch: Option<Wunsch>,
    schreiber: Option<JoinHandle<()>>,
    an: Sender<Eingang>,
    melden: &'a mut dyn FnMut(Meldung),
}

/// Läuft, bis das Spiel oder der Launcher weg ist. Angefangenes Speichern wird immer beendet.
pub fn lauf(
    a: &Auftrag,
    an: Sender<Eingang>,
    eingang: &std::sync::mpsc::Receiver<Eingang>,
    melden: &mut dyn FnMut(Meldung),
    bauen: &Bauen,
) -> Result<(), Grund> {
    let (roh, zugang) = channel();
    let weiter = an.clone();
    thread::spawn(move || {
        while let Ok(z) = zugang.recv() {
            if weiter.send(Eingang::Zugang(z)).is_err() {
                return;
            }
        }
    });
    let sekunden = a.vorher + a.nachher + 2;
    let erwartet = u64::from(a.bild.kbits + 400) * 125 * u64::from(sekunden) * 3 / 2;
    melden(match a.pause {
        true => Meldung::Pausiert,
        false => Meldung::Wartet,
    });
    let mut l = Lauf {
        ring: Ring::neu(
            i64::from(sekunden) * SEKUNDE,
            SPEICHER.min(erwartet as usize + (16 << 20)),
        ),
        quelle: bauen(a, roh)?,
        auftrag: a,
        pause: a.pause,
        wunsch: None,
        schreiber: None,
        an,
        melden,
    };
    let r = l.schleife(eingang);
    l.quelle.halt();
    l.abschluss(eingang);
    r
}

impl Lauf<'_> {
    fn schleife(&mut self, eingang: &std::sync::mpsc::Receiver<Eingang>) -> Result<(), Grund> {
        let mut puls = Instant::now();
        loop {
            match eingang.recv_timeout(TAKT) {
                Ok(Eingang::Befehl(Befehl::Ende)) | Err(RecvTimeoutError::Disconnected) => {
                    return Ok(())
                }
                Ok(Eingang::Befehl(Befehl::Speichern)) => self.speichern(),
                Ok(Eingang::Befehl(Befehl::Pause)) => self.pausieren(true),
                Ok(Eingang::Befehl(Befehl::Weiter)) => self.pausieren(false),
                Ok(Eingang::Gesichert(r)) => self.gesichert(r),
                Ok(Eingang::Zugang(Zugang::Weg)) => return Ok(()),
                Ok(Eingang::Zugang(Zugang::Fehler(g))) => return Err(g),
                Ok(Eingang::Zugang(z)) => self.zugang(z),
                Err(RecvTimeoutError::Timeout) => {}
            }
            self.faellig();
            if puls.elapsed() >= Duration::from_secs(1) {
                puls = Instant::now();
                let sekunden = (self.ring.dauer() / SEKUNDE) as u32;
                (self.melden)(Meldung::Lebt {
                    sekunden: sekunden.min(self.auftrag.vorher),
                });
            }
        }
    }

    fn zugang(&mut self, z: Zugang) {
        match z {
            Zugang::Laeuft { kodierer } => {
                if !self.pause {
                    (self.melden)(Meldung::Laeuft { kodierer });
                }
            }
            Zugang::Speichern => self.speichern(),
            Zugang::Umschalten => self.pausieren(!self.pause),
            Zugang::Hinweis(hinweis) => (self.melden)(Meldung::Hinweis { hinweis }),
            Zugang::Bildformat(f) => self.ring.bildformat(f),
            Zugang::Tonformat(s, f) => self.ring.tonformat(s, f),
            // Was beim Pausieren noch unterwegs war, zählt nicht mehr.
            _ if self.pause => {}
            Zugang::Bild(p) => self.ring.bild(p),
            Zugang::Ton(s, p) => self.ring.ton(s, p),
            Zugang::Kleinbild(k) => self.ring.kleinbild(k),
            Zugang::Weg | Zugang::Fehler(_) => {}
        }
    }

    /// Eine Pause heißt: Davon und von vorher will der Spieler nichts mehr im Clip haben.
    fn pausieren(&mut self, an: bool) {
        if an == self.pause {
            return;
        }
        if an {
            self.jetzt_schneiden();
        }
        self.pause = an;
        self.quelle.pausieren(an);
        self.ring.leeren();
        (self.melden)(match an {
            true => Meldung::Pausiert,
            false => Meldung::Laeuft {
                kodierer: String::new(),
            },
        });
    }

    fn speichern(&mut self) {
        // Zweimal gedrückt: Der erste Clip ist gleich da.
        if self.wunsch.is_some() || self.schreiber.is_some() {
            return;
        }
        if self.pause || self.ring.dauer() < SEKUNDE / 2 {
            let grund = if self.pause {
                Grund::Pausiert
            } else {
                Grund::Leer
            };
            return self.nicht(grund);
        }
        let nachher = self.auftrag.nachher;
        self.wunsch = Some(Wunsch {
            bis: self.quelle.jetzt() + i64::from(nachher) * SEKUNDE,
            spaetestens: Instant::now() + Duration::from_secs(nachher.into()) + NACHLAUF,
        });
        (self.melden)(Meldung::Speichert);
    }

    fn faellig(&mut self) {
        let Some(w) = &self.wunsch else { return };
        let da = self.ring.neuestes_bild().is_some_and(|b| b >= w.bis);
        if da || Instant::now() >= w.spaetestens {
            self.jetzt_schneiden();
        }
    }

    /// Schreibt den offenen Wunsch mit dem, was da ist.
    fn jetzt_schneiden(&mut self) {
        let Some(w) = self.wunsch.take() else { return };
        let bis = w.bis.min(self.ring.neueste() + 1);
        let vorher = i64::from(self.auftrag.vorher + self.auftrag.nachher) * SEKUNDE;
        let Some(a) = self.ring.ausschnitt(w.bis - vorher, bis) else {
            return self.nicht(Grund::Leer);
        };
        let ziel = Ziel {
            ordner: self.auftrag.ordner.clone(),
            angaben: self.auftrag.angaben.clone(),
            spiel: self.auftrag.spiel.clone(),
            spieler: self.auftrag.spieler.clone(),
        };
        let an = self.an.clone();
        self.schreiber = Some(thread::spawn(move || {
            let _ = an.send(Eingang::Gesichert(sichern(&a, &ziel)));
        }));
    }

    fn gesichert(&mut self, r: Result<PathBuf, Grund>) {
        self.schreiber = None;
        match r {
            Ok(datei) => {
                let fenster = self.quelle.fenster();
                (self.melden)(Meldung::Gespeichert { datei, fenster });
            }
            Err(grund) => self.nicht(grund),
        }
    }

    fn nicht(&mut self, grund: Grund) {
        let fenster = self.quelle.fenster();
        (self.melden)(Meldung::NichtGespeichert { grund, fenster });
    }

    fn abschluss(&mut self, eingang: &std::sync::mpsc::Receiver<Eingang>) {
        // Letzte Bilder, die schon unterwegs waren
        if self.wunsch.is_some() {
            while let Ok(e) = eingang.recv_timeout(TAKT) {
                match e {
                    Eingang::Zugang(z @ (Zugang::Bild(_) | Zugang::Ton(..))) => self.zugang(z),
                    Eingang::Gesichert(r) => self.gesichert(r),
                    _ => {}
                }
            }
        }
        // Erst der laufende Clip, dann der offene Wunsch
        self.warten(eingang);
        self.jetzt_schneiden();
        self.warten(eingang);
    }

    fn warten(&mut self, eingang: &std::sync::mpsc::Receiver<Eingang>) {
        while self.schreiber.is_some() {
            match eingang.recv() {
                Ok(Eingang::Gesichert(r)) => self.gesichert(r),
                Ok(_) => {}
                Err(_) => return,
            }
        }
    }
}
