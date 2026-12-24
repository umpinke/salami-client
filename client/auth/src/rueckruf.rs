//! Empfängt die Antwort des Browsers auf 127.0.0.1 und ::1.

use crate::fehler::{Ergebnis, Fehler, Sprache};
use crate::geheim::Geheim;
use crate::kette::app_fehler;
use crate::netz::Abbruch;
use std::io::{ErrorKind, Read, Write};
use std::net::{Ipv4Addr, Ipv6Addr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{mpsc, Arc};
use std::time::{Duration, Instant};
use url::Url;
use zeroize::Zeroizing;

const TAKT: Duration = Duration::from_millis(30);
const KOPF_MAX: usize = 16 * 1024;
const VERBINDUNGEN_MAX: usize = 32;

pub(crate) struct Rueckruf {
    port: u16,
    empfaenger: mpsc::Receiver<Treffer>,
    ende: Arc<AtomicBool>,
}

struct Treffer {
    ergebnis: Ergebnis<Geheim>,
    seite: Seite,
}

/// Offene Browser-Verbindung, die erst am Schluss Erfolg oder Fehler anzeigt.
pub(crate) struct Seite(TcpStream, Sprache);

impl Seite {
    pub fn zeigen(mut self, ergebnis: Result<(), &Fehler>) {
        let sprache = self.1;
        let (status, titel, text) = match (ergebnis, sprache) {
            (Ok(()), Sprache::Deutsch) => (
                "200 OK",
                "Angemeldet",
                "Du kannst dieses Fenster schließen und zum Salami Client zurückgehen.".to_owned(),
            ),
            (Ok(()), Sprache::Englisch) => (
                "200 OK",
                "Signed in",
                "You can close this window and return to Salami Client.".to_owned(),
            ),
            (Err(f), Sprache::Deutsch) => ("200 OK", "Anmeldung nicht geklappt", f.text(sprache)),
            (Err(f), Sprache::Englisch) => ("200 OK", "Sign-in failed", f.text(sprache)),
        };
        antworten(&mut self.0, status, sprache, titel, &text);
    }
}

impl Rueckruf {
    pub fn oeffnen(zustand: &Geheim, sprache: Sprache) -> Ergebnis<Self> {
        Self::oeffnen_auf(&[0; 20], zustand, sprache)
    }

    /// Probiert die Ports der Reihe nach; 0 heißt „irgendein freier“.
    fn oeffnen_auf(ports: &[u16], zustand: &Geheim, sprache: Sprache) -> Ergebnis<Self> {
        let horcher = ports
            .iter()
            .find_map(|p| binden(*p))
            .ok_or(Fehler::KeinRueckruf)?;
        let port = horcher[0]
            .local_addr()
            .map_err(|_| Fehler::KeinRueckruf)?
            .port();
        let (tx, empfaenger) = mpsc::channel();
        let ende = Arc::new(AtomicBool::new(false));
        let offen = Arc::new(AtomicUsize::new(0));
        for h in horcher {
            h.set_nonblocking(true).map_err(|_| Fehler::KeinRueckruf)?;
            let (tx, ende, offen, zustand) =
                (tx.clone(), ende.clone(), offen.clone(), zustand.clone());
            std::thread::spawn(move || {
                while !ende.load(Ordering::SeqCst) {
                    let Ok((strom, _)) = h.accept() else {
                        std::thread::sleep(TAKT);
                        continue;
                    };
                    if offen.fetch_add(1, Ordering::SeqCst) >= VERBINDUNGEN_MAX {
                        offen.fetch_sub(1, Ordering::SeqCst);
                        continue;
                    }
                    let (tx, zustand, offen) = (tx.clone(), zustand.clone(), offen.clone());
                    std::thread::spawn(move || {
                        if let Some(treffer) = bedienen(strom, port, &zustand, sprache) {
                            let _ = tx.send(treffer);
                        }
                        offen.fetch_sub(1, Ordering::SeqCst);
                    });
                }
            });
        }
        Ok(Self {
            port,
            empfaenger,
            ende,
        })
    }

    /// Muss zur Registrierung `http://localhost` passen; der Port wird von Microsoft nicht verglichen.
    pub fn adresse(&self) -> String {
        format!("http://localhost:{}", self.port)
    }

    pub fn warten(&self, ablauf: Duration, abbruch: &Abbruch) -> Ergebnis<(Geheim, Seite)> {
        let ende = Instant::now() + ablauf;
        loop {
            abbruch.pruefen()?;
            match self.empfaenger.recv_timeout(TAKT) {
                Ok(Treffer { ergebnis, seite }) => match ergebnis {
                    Ok(code) => return Ok((code, seite)),
                    Err(f) => {
                        seite.zeigen(Err(&f));
                        return Err(f);
                    }
                },
                Err(_) if Instant::now() >= ende => return Err(Fehler::Abgelaufen),
                Err(_) => {}
            }
        }
    }
}

impl Drop for Rueckruf {
    fn drop(&mut self) {
        self.ende.store(true, Ordering::SeqCst);
    }
}

/// Beide Adressen auf demselben Port. Ohne IPv6 (oder IPv4) reicht die andere, ein belegter Port nicht:
/// „localhost“ könnte sonst beim fremden Programm landen.
fn binden(port: u16) -> Option<Vec<TcpListener>> {
    let v4 = TcpListener::bind((Ipv4Addr::LOCALHOST, port));
    let port = match &v4 {
        Ok(h) => h.local_addr().ok()?.port(),
        Err(e) if e.kind() == ErrorKind::AddrInUse => return None,
        Err(_) => port,
    };
    let v6 = TcpListener::bind((Ipv6Addr::LOCALHOST, port));
    match (v4, v6) {
        (Ok(a), Ok(b)) => Some(vec![a, b]),
        (Ok(a), Err(e)) if ipv6_fehlt(&e) => Some(vec![a]),
        (Err(_), Ok(b)) => Some(vec![b]),
        _ => None,
    }
}

fn ipv6_fehlt(e: &std::io::Error) -> bool {
    // EAFNOSUPPORT: Linux 97, macOS 47, Windows 10047
    e.kind() == ErrorKind::AddrNotAvailable
        || e.kind() == ErrorKind::Unsupported
        || matches!(e.raw_os_error(), Some(97 | 47 | 10047))
}

fn bedienen(
    mut strom: TcpStream,
    port: u16,
    zustand: &Geheim,
    sprache: Sprache,
) -> Option<Treffer> {
    strom.set_nonblocking(false).ok()?;
    let _ = strom.set_write_timeout(Some(Duration::from_secs(5)));
    let kopf = kopf_lesen(&mut strom)?;
    let mut zeilen = kopf.split("\r\n");
    let mut erste = zeilen.next()?.split(' ');
    let (methode, ziel) = (erste.next()?, erste.next()?);
    let host = zeilen
        .filter_map(|z| z.split_once(':'))
        .find(|(n, _)| n.eq_ignore_ascii_case("host"))
        .map(|(_, w)| w.trim().to_ascii_lowercase())
        .unwrap_or_default();
    // Schützt davor, dass eine fremde Webseite ihren Namen auf 127.0.0.1 zeigen lässt.
    let eigener = ["localhost", "127.0.0.1", "[::1]"]
        .iter()
        .any(|n| host == format!("{n}:{port}"));
    let url = Url::parse("http://localhost").ok()?.join(ziel).ok()?;
    if !eigener || methode != "GET" || url.path() != "/" {
        antworten(&mut strom, "404 Not Found", sprache, "404", "");
        return None;
    }
    let feld = |name: &str| {
        url.query_pairs()
            .find(|(n, _)| n == name)
            .map(|(_, w)| Zeroizing::new(w.into_owned()))
    };
    // Falscher Zustandswert: ablehnen, aber weiter auf die echte Antwort warten.
    let passt =
        feld("state").is_some_and(|z| gleich(z.as_bytes(), zustand.offenlegen().as_bytes()));
    if !passt {
        let (titel, text) = match sprache {
            Sprache::Deutsch => (
                "Abgelehnt",
                "Diese Antwort gehört nicht zur laufenden Anmeldung. Bitte starte sie im Salami Client neu.",
            ),
            Sprache::Englisch => (
                "Rejected",
                "This answer does not belong to the current sign-in. Please start again in Salami Client.",
            ),
        };
        antworten(&mut strom, "400 Bad Request", sprache, titel, text);
        return None;
    }
    let ergebnis = match (feld("code"), feld("error")) {
        (_, Some(f)) => Err(match f.as_str() {
            "access_denied" | "consent_required" => Fehler::ImBrowserAbgelehnt,
            "server_error" | "temporarily_unavailable" => Fehler::DienstGestoert {
                adresse: "login.microsoftonline.com".into(),
            },
            f => Fehler::AppFalschEingerichtet {
                code: app_fehler(f).unwrap_or("unknown_error"),
            },
        }),
        (Some(code), None) if !code.is_empty() => Ok(Geheim::neu(code.as_str())),
        _ => Err(Fehler::CodeVerfallen),
    };
    Some(Treffer {
        ergebnis,
        seite: Seite(strom, sprache),
    })
}

fn kopf_lesen(strom: &mut TcpStream) -> Option<Zeroizing<String>> {
    let ende = Instant::now() + Duration::from_secs(10);
    let mut daten = Zeroizing::new(Vec::with_capacity(KOPF_MAX));
    let mut stueck = [0u8; 2048];
    while !daten.windows(4).any(|f| f == b"\r\n\r\n") {
        let rest = ende.saturating_duration_since(Instant::now());
        if rest.is_zero() || daten.len() + stueck.len() > KOPF_MAX {
            return None;
        }
        strom.set_read_timeout(Some(rest)).ok()?;
        match strom.read(&mut stueck).ok()? {
            0 => return None,
            n => daten.extend_from_slice(&stueck[..n]),
        }
    }
    String::from_utf8(daten.to_vec()).ok().map(Zeroizing::new)
}

fn gleich(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0, |s, (x, y)| s | (x ^ y)) == 0
}

fn antworten(strom: &mut TcpStream, status: &str, sprache: Sprache, titel: &str, text: &str) {
    let lang = match sprache {
        Sprache::Deutsch => "de",
        Sprache::Englisch => "en",
    };
    let seite = format!(
        "<!doctype html><html lang=\"{lang}\"><meta charset=\"utf-8\">\
         <meta name=\"viewport\" content=\"width=device-width\"><title>{titel} – Salami Client</title>\
         <style>body{{font:18px/1.5 system-ui,sans-serif;background:#1b1512;color:#f6ece4;display:grid;\
         place-content:center;min-height:90vh;margin:0;padding:1.5rem}}main{{max-width:32rem}}</style>\
         <main><h1>{}</h1><p>{}</p></main></html>",
        maskieren(titel),
        maskieren(text)
    );
    let _ = write!(
        strom,
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\n\
         Cache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\n\
         Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'\r\n\
         Connection: close\r\n\r\n{seite}",
        seite.len()
    );
    let _ = strom.flush();
}

fn maskieren(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn belegter_port_wird_uebersprungen() {
        let zustand = Geheim::neu("z");
        for adresse in ["127.0.0.1:0", "[::1]:0"] {
            let belegt = TcpListener::bind(adresse).unwrap();
            let port = belegt.local_addr().unwrap().port();
            assert!(Rueckruf::oeffnen_auf(&[port], &zustand, Sprache::Deutsch).is_err());
            let r = Rueckruf::oeffnen_auf(&[port, 0], &zustand, Sprache::Deutsch).unwrap();
            assert_ne!(r.port, port);
        }
    }
}
