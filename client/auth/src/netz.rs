//! HTTP mit begrenzter Wiederholung, Abbruch und Einordnung der Netzfehler.

use crate::fehler::{Ergebnis, Fehler, Netzgrund};
use serde_json::Value;
use std::net::{TcpStream, ToSocketAddrs};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};
use std::time::{Duration, Instant};
use ureq::tls::{RootCerts, TlsConfig};
use url::Url;
use zeroize::Zeroizing;

const TAKT: Duration = Duration::from_millis(40);
const HOECHSTGROESSE: u64 = 1024 * 1024;

/// Schalter zum Abbrechen; Kopien gehören zusammen.
#[derive(Clone, Debug, Default)]
pub struct Abbruch(Arc<AtomicBool>);

impl Abbruch {
    pub fn neu() -> Self {
        Self::default()
    }
    pub fn abbrechen(&self) {
        self.0.store(true, Ordering::SeqCst);
    }
    pub fn ist_abgebrochen(&self) -> bool {
        self.0.load(Ordering::SeqCst)
    }
    pub(crate) fn pruefen(&self) -> Ergebnis<()> {
        if self.ist_abgebrochen() {
            Err(Fehler::Abgebrochen)
        } else {
            Ok(())
        }
    }
    fn schlafen(&self, dauer: Duration) -> Ergebnis<()> {
        let ende = Instant::now() + dauer;
        loop {
            self.pruefen()?;
            let rest = ende.saturating_duration_since(Instant::now());
            if rest.is_zero() {
                return Ok(());
            }
            std::thread::sleep(rest.min(TAKT));
        }
    }
}

/// Zeitgrenzen für Anfragen und Wiederholungen.
#[derive(Clone, Debug)]
pub struct Zeiten {
    /// So lange darf ein stilles Erneuern (samt Wiederholungen) höchstens dauern; bei der Anmeldung je Schritt.
    pub gesamt: Duration,
    pub je_anfrage: Duration,
    pub erste_pause: Duration,
    /// Wartezeit beim Prüfen, ob überhaupt etwas erreichbar ist.
    pub probe: Duration,
}

impl Default for Zeiten {
    fn default() -> Self {
        Self {
            gesamt: Duration::from_secs(15),
            je_anfrage: Duration::from_secs(8),
            erste_pause: Duration::from_millis(500),
            probe: Duration::from_secs(2),
        }
    }
}

#[derive(Clone, Copy)]
pub(crate) struct Frist(Instant);

impl Frist {
    pub fn neu(dauer: Duration) -> Self {
        Self(Instant::now() + dauer)
    }
    fn rest(&self) -> Duration {
        self.0.saturating_duration_since(Instant::now())
    }
}

pub(crate) enum Inhalt {
    Formular(Zeroizing<String>),
    Json(Zeroizing<Vec<u8>>),
    /// GET mit Bearer-Token
    Holen(Zeroizing<String>),
}

pub(crate) struct Antwort {
    pub status: u16,
    pub json: Value,
    pub adresse: String,
}

impl Antwort {
    pub fn unerwartet(&self) -> Fehler {
        Fehler::UnerwarteteAntwort {
            adresse: self.adresse.clone(),
            status: self.status,
        }
    }
    pub fn text(&self, zeiger: &str) -> Option<&str> {
        self.json
            .pointer(zeiger)
            .and_then(Value::as_str)
            .filter(|t| !t.is_empty())
    }
}

struct Roh {
    status: u16,
    warten: Option<Duration>,
    bytes: Zeroizing<Vec<u8>>,
}

#[derive(Clone)]
pub(crate) struct Netz {
    agent: ureq::Agent,
    zeiten: Zeiten,
    proben: Vec<Url>,
}

impl Netz {
    pub fn neu(zeiten: Zeiten, proben: Vec<Url>) -> Self {
        let agent = ureq::Agent::config_builder()
            .http_status_as_error(false)
            .max_redirects(0)
            .max_redirects_will_error(false)
            .user_agent(concat!("SalamiClient/", env!("CARGO_PKG_VERSION")))
            // Zertifikatsspeicher des Systems, damit Schul- und Firmennetze mit eigenem Zertifikat gehen.
            .tls_config(
                TlsConfig::builder()
                    .root_certs(RootCerts::PlatformVerifier)
                    .build(),
            )
            .build()
            .new_agent();
        Self {
            agent,
            zeiten,
            proben,
        }
    }

    pub fn frist(&self) -> Frist {
        Frist::neu(self.zeiten.gesamt)
    }

    /// Schickt eine Anfrage und wiederholt kurze Aussetzer bis zur Frist.
    pub fn anfrage(
        &self,
        url: &Url,
        inhalt: Inhalt,
        frist: Frist,
        abbruch: &Abbruch,
    ) -> Ergebnis<Antwort> {
        let inhalt = Arc::new(inhalt);
        let mut pause = self.zeiten.erste_pause;
        let mut letzter = None;
        loop {
            abbruch.pruefen()?;
            let rest = frist.rest();
            if rest.is_zero() {
                let fehler = letzter.unwrap_or(Fehler::Netz {
                    adresse: host(url),
                    grund: Netzgrund::Zeitueberschreitung,
                });
                return Err(self.offline_pruefen(fehler));
            }
            let (fehler, warten) = match self.einmal(url, &inhalt, rest, abbruch) {
                Ok(roh) => {
                    let warten = roh.warten;
                    match einordnen(url, roh) {
                        Ok(antwort) => return Ok(antwort),
                        Err(f) => (f, warten),
                    }
                }
                Err(f) => (f, None),
            };
            let naechste = warten.unwrap_or(pause);
            if !fehler.wiederholbar() || naechste >= frist.rest() {
                return Err(self.offline_pruefen(fehler));
            }
            letzter = Some(fehler);
            abbruch.schlafen(naechste)?;
            pause *= 2;
        }
    }

    /// Läuft in einem eigenen Faden, damit ein Abbruch sofort wirkt und auch eine hängende
    /// Namensauflösung nicht über die Frist hinausgeht.
    fn einmal(
        &self,
        url: &Url,
        inhalt: &Arc<Inhalt>,
        rest: Duration,
        abbruch: &Abbruch,
    ) -> Ergebnis<Roh> {
        let dauer = rest.min(self.zeiten.je_anfrage);
        let (tx, rx) = mpsc::channel();
        let (agent, ziel, inhalt) = (self.agent.clone(), url.clone(), inhalt.clone());
        std::thread::spawn(move || {
            let _ = tx.send(senden(&agent, &ziel, &inhalt, dauer));
        });
        let ende = Instant::now() + dauer + Duration::from_millis(250);
        loop {
            abbruch.pruefen()?;
            match rx.recv_timeout(TAKT) {
                Ok(Ok(roh)) => return Ok(roh),
                Ok(Err(e)) => {
                    return Err(Fehler::Netz {
                        adresse: host(url),
                        grund: grund(&e),
                    })
                }
                Err(mpsc::RecvTimeoutError::Timeout) if Instant::now() < ende => {}
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    return Err(Fehler::Netz {
                        adresse: host(url),
                        grund: Netzgrund::Zeitueberschreitung,
                    })
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    return Err(Fehler::Netz {
                        adresse: host(url),
                        grund: Netzgrund::Sonstiges,
                    })
                }
            }
        }
    }

    /// „Offline“ nur sagen, wenn auch keine der anderen Adressen erreichbar ist.
    fn offline_pruefen(&self, fehler: Fehler) -> Fehler {
        match &fehler {
            Fehler::Netz { grund, .. }
                if !matches!(grund, Netzgrund::Gesperrt | Netzgrund::Zertifikat) =>
            {
                if self.etwas_erreichbar() {
                    fehler
                } else {
                    Fehler::Offline
                }
            }
            _ => fehler,
        }
    }

    pub fn etwas_erreichbar(&self) -> bool {
        let (tx, rx) = mpsc::channel();
        for url in &self.proben {
            let (tx, url, dauer) = (tx.clone(), url.clone(), self.zeiten.probe);
            std::thread::spawn(move || {
                let _ = tx.send(verbindbar(&url, dauer));
            });
        }
        drop(tx);
        let ende = Instant::now() + self.zeiten.probe + Duration::from_millis(250);
        while let Ok(ok) = rx.recv_timeout(ende.saturating_duration_since(Instant::now())) {
            if ok {
                return true;
            }
        }
        false
    }
}

fn verbindbar(url: &Url, dauer: Duration) -> bool {
    let Some(ziel) = url.host_str() else {
        return false;
    };
    let port = url.port_or_known_default().unwrap_or(443);
    let ziel = ziel.trim_start_matches('[').trim_end_matches(']');
    (ziel, port)
        .to_socket_addrs()
        .map(|mut a| a.any(|a| TcpStream::connect_timeout(&a, dauer).is_ok()))
        .unwrap_or(false)
}

fn senden(
    agent: &ureq::Agent,
    url: &Url,
    inhalt: &Inhalt,
    dauer: Duration,
) -> Result<Roh, ureq::Error> {
    let mut antwort = match inhalt {
        Inhalt::Formular(text) => agent
            .post(url.as_str())
            .config()
            .timeout_global(Some(dauer))
            .build()
            .header("Content-Type", "application/x-www-form-urlencoded")
            .header("Accept", "application/json")
            .send(text.as_bytes())?,
        Inhalt::Json(bytes) => agent
            .post(url.as_str())
            .config()
            .timeout_global(Some(dauer))
            .build()
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
            .send(bytes.as_slice())?,
        Inhalt::Holen(token) => agent
            .get(url.as_str())
            .config()
            .timeout_global(Some(dauer))
            .build()
            .header(
                "Authorization",
                Zeroizing::new(format!("Bearer {}", token.as_str())).as_str(),
            )
            .header("Accept", "application/json")
            .call()?,
    };
    let warten = antwort
        .headers()
        .get("retry-after")
        .and_then(|w| w.to_str().ok())
        .and_then(|w| w.trim().parse().ok())
        .map(Duration::from_secs);
    let bytes = antwort
        .body_mut()
        .with_config()
        .limit(HOECHSTGROESSE)
        .read_to_vec()?;
    Ok(Roh {
        status: antwort.status().as_u16(),
        warten,
        bytes: Zeroizing::new(bytes),
    })
}

fn einordnen(url: &Url, roh: Roh) -> Ergebnis<Antwort> {
    let adresse = host(url);
    let status = roh.status;
    let fremd = Fehler::Netz {
        adresse: adresse.clone(),
        grund: Netzgrund::Gesperrt,
    };
    match status {
        429 => return Err(Fehler::ZuVieleAnfragen),
        // 511: Netz verlangt Anmeldung. 3xx: diese Dienste leiten nie weiter, Anmeldeseiten schon.
        511 | 407 | 451 | 300..=399 => return Err(fremd),
        408 | 500..=599 => return Err(Fehler::DienstGestoert { adresse }),
        _ => {}
    }
    match serde_json::from_slice(&roh.bytes) {
        Ok(json) => Ok(Antwort {
            status,
            json,
            adresse,
        }),
        Err(_) if roh.bytes.iter().all(u8::is_ascii_whitespace) => {
            Err(Fehler::UnerwarteteAntwort { adresse, status })
        }
        Err(_) if roh.bytes.trim_ascii_start().starts_with(b"<") => Err(fremd),
        Err(_) => Err(Fehler::UnerwarteteAntwort { adresse, status }),
    }
}

pub(crate) fn host(url: &Url) -> String {
    url.host_str().unwrap_or("?").to_owned()
}

fn grund(fehler: &ureq::Error) -> Netzgrund {
    use std::io::ErrorKind as K;
    match fehler {
        ureq::Error::HostNotFound => Netzgrund::Namensaufloesung,
        ureq::Error::Timeout(_) => Netzgrund::Zeitueberschreitung,
        ureq::Error::ConnectionFailed => Netzgrund::Abgelehnt,
        ureq::Error::Tls(_) | ureq::Error::Rustls(_) => Netzgrund::Zertifikat,
        ureq::Error::Io(e) => match e.kind() {
            K::TimedOut | K::WouldBlock => Netzgrund::Zeitueberschreitung,
            K::ConnectionRefused
            | K::ConnectionReset
            | K::ConnectionAborted
            | K::NetworkUnreachable
            | K::HostUnreachable
            | K::PermissionDenied => Netzgrund::Abgelehnt,
            // rustls meldet Zertifikatsfehler beim Verbindungsaufbau so.
            K::InvalidData => Netzgrund::Zertifikat,
            _ => {
                // getaddrinfo liefert keine eigene Fehlerart.
                if e.to_string().contains("lookup address") {
                    Netzgrund::Namensaufloesung
                } else {
                    Netzgrund::Sonstiges
                }
            }
        },
        _ => Netzgrund::Sonstiges,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Error, ErrorKind};

    #[test]
    fn netzfehler_werden_eingeordnet() {
        let io = |k| ureq::Error::Io(Error::from(k));
        assert_eq!(
            grund(&ureq::Error::HostNotFound),
            Netzgrund::Namensaufloesung
        );
        assert_eq!(
            grund(&ureq::Error::Io(Error::other(
                "failed to lookup address information"
            ))),
            Netzgrund::Namensaufloesung
        );
        assert_eq!(
            grund(&io(ErrorKind::TimedOut)),
            Netzgrund::Zeitueberschreitung
        );
        assert_eq!(
            grund(&io(ErrorKind::ConnectionRefused)),
            Netzgrund::Abgelehnt
        );
        assert_eq!(grund(&io(ErrorKind::InvalidData)), Netzgrund::Zertifikat);
        assert_eq!(grund(&io(ErrorKind::BrokenPipe)), Netzgrund::Sonstiges);
    }
}
