//! Startet den Aufnahmeprozess, hört ihm zu und startet ihn nach einem Absturz neu. Gehört dem Launcher.

use crate::bibliothek;
use crate::fehler::{Grund, Hinweis};
use crate::protokoll::{self, Auftrag, Befehl, Meldung, Rechteck};
use serde::Serialize;
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Stand {
    /// Es läuft kein Spiel, das aufgenommen wird.
    Aus,
    /// Das Spiel startet, ein Fenster hat es noch nicht.
    Wartet,
    Laeuft {
        sekunden: u32,
    },
    Pausiert,
    Fehler {
        grund: Grund,
    },
}

/// Was der Launcher weitergibt
#[derive(Clone, Debug, PartialEq)]
pub enum Neues {
    Stand(Stand),
    Speichert,
    Gespeichert {
        datei: PathBuf,
        fenster: Option<Rechteck>,
    },
    NichtGespeichert {
        grund: Grund,
        fenster: Option<Rechteck>,
    },
    Hinweis(Hinweis),
}

#[derive(Clone, Copy, Debug)]
pub struct Geduld {
    /// So lange darf der Prozess schweigen; er meldet sich jede Sekunde.
    pub stille: Duration,
    /// Pause vor dem Neustart
    pub neustart: Duration,
    /// So viele Abstürze in dieser Zeit, dann ist Schluss.
    pub abstuerze: usize,
    pub zeitraum: Duration,
    /// So lange darf er nach „Ende“ noch schreiben.
    pub ende: Duration,
}

impl Default for Geduld {
    fn default() -> Self {
        Self {
            stille: Duration::from_secs(20),
            neustart: Duration::from_secs(2),
            abstuerze: 3,
            zeitraum: Duration::from_secs(300),
            ende: Duration::from_secs(30),
        }
    }
}

type Programm = dyn Fn() -> Command + Send + Sync;
type Hoerer = dyn Fn(Neues) + Send + Sync;

pub struct Aufseher {
    innen: Mutex<Innen>,
    leer: Condvar,
    programm: Box<Programm>,
    melden: Box<Hoerer>,
    geduld: Geduld,
}

struct Innen {
    stand: Stand,
    laeuft: bool,
    ende: Option<Instant>,
    ein: Option<ChildStdin>,
    /// Gilt über Abstürze, neue Einstellungen und Spiele hinweg, bis der Spieler weitermacht.
    pause: bool,
    /// Pause ist gewünscht, der Prozess hat sie noch nicht bestätigt. Was er vorher meldete, hebt sie nicht auf.
    pause_unterwegs: bool,
}

fn offen<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

enum Ausgang {
    /// Das Spiel ist zu Ende oder wir haben Schluss gemacht.
    Fertig,
    Gescheitert(Grund),
    Absturz,
}

impl Aufseher {
    /// `programm` liefert den fertigen Aufruf samt [`crate::prozess::ARGUMENT`]. `melden` wird aus einem eigenen Thread
    /// gerufen.
    pub fn neu(
        programm: impl Fn() -> Command + Send + Sync + 'static,
        melden: impl Fn(Neues) + Send + Sync + 'static,
        geduld: Geduld,
    ) -> Arc<Self> {
        Arc::new(Self {
            innen: Mutex::new(Innen {
                stand: Stand::Aus,
                laeuft: false,
                ende: None,
                ein: None,
                pause: false,
                pause_unterwegs: false,
            }),
            leer: Condvar::new(),
            programm: Box::new(programm),
            melden: Box::new(melden),
            geduld,
        })
    }

    pub fn stand(&self) -> Stand {
        offen(&self.innen).stand.clone()
    }

    /// `false`, wenn schon aufgenommen wird
    pub fn starten(self: &Arc<Self>, a: Auftrag) -> bool {
        let mut i = offen(&self.innen);
        if i.laeuft {
            return false;
        }
        i.laeuft = true;
        i.ende = None;
        drop(i);
        let s = self.clone();
        thread::spawn(move || {
            let stand = s.betreuen(&a);
            let mut i = offen(&s.innen);
            i.laeuft = false;
            i.ein = None;
            drop(i);
            s.setzen(stand);
            s.leer.notify_all();
        });
        true
    }

    /// `false`, wenn gerade niemand zuhört
    pub fn befehl(&self, b: Befehl) -> bool {
        let mut i = offen(&self.innen);
        if b == Befehl::Ende && i.laeuft {
            i.ende
                .get_or_insert_with(|| Instant::now() + self.geduld.ende);
        }
        let pause = match b {
            Befehl::Pause => Some(true),
            Befehl::Weiter => Some(false),
            _ => None,
        };
        if let Some(an) = pause.filter(|_| i.laeuft) {
            i.pause = an;
            i.pause_unterwegs = an;
        }
        let Some(ein) = &mut i.ein else {
            // Der nächste Prozess beginnt damit.
            return i.laeuft && pause.is_some();
        };
        protokoll::senden(ein, &b).is_ok() || pause.is_some()
    }

    /// Macht Schluss und wartet, bis der letzte Clip geschrieben ist.
    pub fn beenden(&self, hoechstens: Duration) {
        self.befehl(Befehl::Ende);
        let i = offen(&self.innen);
        let _ = self.leer.wait_timeout_while(i, hoechstens, |i| i.laeuft);
    }

    fn setzen(&self, stand: Stand) {
        let mut i = offen(&self.innen);
        if i.stand != stand {
            i.stand = stand.clone();
            drop(i);
            (self.melden)(Neues::Stand(stand));
        }
    }

    fn soll_enden(&self) -> bool {
        offen(&self.innen).ende.is_some()
    }

    fn betreuen(&self, a: &Auftrag) -> Stand {
        let mut abstuerze: Vec<Instant> = vec![];
        loop {
            if self.soll_enden() {
                return Stand::Aus;
            }
            let pause = offen(&self.innen).pause;
            self.setzen(if pause {
                Stand::Pausiert
            } else {
                Stand::Wartet
            });
            let ausgang = self.ein_lauf(a);
            offen(&self.innen).ein = None;
            bibliothek::angefangenes_weg(&a.ordner);
            match ausgang {
                Ausgang::Fertig => return Stand::Aus,
                Ausgang::Gescheitert(grund) => return Stand::Fehler { grund },
                Ausgang::Absturz => {
                    log::warn!("Aufnahmeprozess abgestürzt");
                    abstuerze.retain(|t| t.elapsed() < self.geduld.zeitraum);
                    abstuerze.push(Instant::now());
                    if abstuerze.len() >= self.geduld.abstuerze {
                        return Stand::Fehler {
                            grund: Grund::Abgestuerzt,
                        };
                    }
                    thread::sleep(self.geduld.neustart);
                }
            }
        }
    }

    fn ein_lauf(&self, a: &Auftrag) -> Ausgang {
        let mut c = (self.programm)();
        c.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut kind = match c.spawn() {
            Ok(k) => k,
            Err(e) => {
                log::error!("Aufnahmeprozess startet nicht: {e}");
                return Ausgang::Absturz;
            }
        };
        let r = self.zuhoeren(&mut kind, a);
        // Nach dem Ende der Ausgabe ist er ohnehin fertig; hängt er, hilft nur das.
        let _ = kind.kill();
        let _ = kind.wait();
        r
    }

    fn zuhoeren(&self, kind: &mut Child, a: &Auftrag) -> Ausgang {
        let (Some(mut ein), Some(aus), Some(fehler)) =
            (kind.stdin.take(), kind.stdout.take(), kind.stderr.take())
        else {
            return Ausgang::Absturz;
        };
        thread::spawn(move || {
            for z in BufReader::new(fehler)
                .lines()
                .map_while(Result::ok)
                .take(500)
            {
                log::warn!("Aufnahme: {}", z.chars().take(500).collect::<String>());
            }
        });
        let pause = offen(&self.innen).pause;
        let auftrag = Auftrag { pause, ..a.clone() };
        if protokoll::senden(&mut ein, &auftrag).is_err() {
            return Ausgang::Absturz;
        }
        {
            let mut i = offen(&self.innen);
            // Zwischen Start und hier kann das Ende gewünscht worden sein.
            if i.ende.is_some() {
                let _ = protokoll::senden(&mut ein, &Befehl::Ende);
            }
            if i.pause != pause {
                let b = if i.pause {
                    Befehl::Pause
                } else {
                    Befehl::Weiter
                };
                let _ = protokoll::senden(&mut ein, &b);
            }
            i.ein = Some(ein);
        }
        let (an, meldungen) = channel();
        thread::spawn(move || {
            let mut aus = BufReader::new(aus);
            while let Ok(Some(m)) = protokoll::empfangen::<Meldung>(&mut aus) {
                if an.send(m).is_err() {
                    return;
                }
            }
        });
        let mut zuletzt = Instant::now();
        let mut speichert = false;
        let ausgang = loop {
            match meldungen.recv_timeout(Duration::from_millis(200)) {
                Ok(Meldung::Fehler { grund }) => break Ausgang::Gescheitert(grund),
                Ok(m) => {
                    zuletzt = Instant::now();
                    self.meldung(m, &mut speichert);
                }
                Err(RecvTimeoutError::Disconnected) => break self.warum(kind),
                Err(RecvTimeoutError::Timeout) => {}
            }
            // Beim Beenden kommt kein Lebenszeichen mehr, dafür gilt die eigene Frist.
            let ende = offen(&self.innen).ende;
            let zu_lange = match ende {
                Some(e) => Instant::now() > e,
                None => zuletzt.elapsed() > self.geduld.stille,
            };
            if zu_lange {
                break match ende {
                    Some(_) => Ausgang::Fertig,
                    None => Ausgang::Absturz,
                };
            }
        };
        if speichert {
            let grund = match ausgang {
                Ausgang::Gescheitert(g) => g,
                _ => Grund::Abgestuerzt,
            };
            (self.melden)(Neues::NichtGespeichert {
                grund,
                fenster: None,
            });
        }
        ausgang
    }

    /// Ordentlich zu Ende oder abgestürzt?
    fn warum(&self, kind: &mut Child) -> Ausgang {
        let bis = Instant::now() + Duration::from_secs(2);
        while Instant::now() < bis {
            match kind.try_wait() {
                Ok(Some(s)) if s.success() => return Ausgang::Fertig,
                Ok(Some(_)) | Err(_) => break,
                Ok(None) => thread::sleep(Duration::from_millis(10)),
            }
        }
        match self.soll_enden() {
            true => Ausgang::Fertig,
            false => Ausgang::Absturz,
        }
    }

    fn meldung(&self, m: Meldung, speichert: &mut bool) {
        match m {
            Meldung::Lebt { sekunden } => {
                if matches!(self.stand(), Stand::Laeuft { .. }) {
                    self.setzen(Stand::Laeuft { sekunden });
                }
            }
            Meldung::Wartet => self.setzen(Stand::Wartet),
            Meldung::Laeuft { kodierer } => {
                if !kodierer.is_empty() {
                    log::info!("Aufnahme läuft mit {kodierer}");
                }
                let mut i = offen(&self.innen);
                i.pause &= i.pause_unterwegs;
                drop(i);
                self.setzen(Stand::Laeuft { sekunden: 0 });
            }
            Meldung::Pausiert => {
                let mut i = offen(&self.innen);
                (i.pause, i.pause_unterwegs) = (true, false);
                drop(i);
                self.setzen(Stand::Pausiert);
            }
            Meldung::Speichert => {
                *speichert = true;
                (self.melden)(Neues::Speichert);
            }
            Meldung::Gespeichert { datei, fenster } => {
                *speichert = false;
                (self.melden)(Neues::Gespeichert { datei, fenster });
            }
            Meldung::NichtGespeichert { grund, fenster } => {
                *speichert = false;
                (self.melden)(Neues::NichtGespeichert { grund, fenster });
            }
            Meldung::Hinweis { hinweis } => (self.melden)(Neues::Hinweis(hinweis)),
            Meldung::Fehler { .. } => {}
        }
    }
}
