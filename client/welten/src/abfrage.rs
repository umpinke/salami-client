//! Status eines Servers: SRV-Eintrag, heutiges Protokoll, dann die alten Formen für Server vor 1.7.
//! Antworten sind nicht vertrauenswürdig: Größe, Zeit und Inhalt sind begrenzt.

use crate::text::{self, Stueck};
use crate::{bild, Ergebnis, Fehler};
use futures_util::stream::{FuturesUnordered, StreamExt};
use hickory_resolver::proto::rr::RData;
use hickory_resolver::TokioResolver;
use serde::Serialize;
use serde_json::Value;
use std::fmt;
use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::sync::Semaphore;
use tokio::time::{timeout, Instant};
use url::Host;

const PORT: u16 = 25565;
const GLEICHZEITIG: usize = 8;
/// Größer kann die Längenangabe laut Protokoll nicht werden.
const ANTWORT_HOECHSTENS: usize = (1 << 21) - 1;

/// Adresse, wie Spieler sie eintippen: `name`, `name:port`, `1.2.3.4`, `::1`, `[::1]:port`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Adresse {
    host: Host,
    port: u16,
}

impl Adresse {
    pub fn lesen(text: &str) -> Ergebnis<Self> {
        let text = text.trim();
        let falsch = || {
            Fehler::eingabe((
                format!("„{text}“ ist keine Serveradresse."),
                format!("“{text}” is not a server address."),
            ))
        };
        let nackt = || text.parse().ok().map(|ip| (Host::Ipv6(ip), None));
        let geteilt = || {
            let (host, port) = match text.rsplit_once(':') {
                Some((h, p)) if !p.ends_with(']') => (h, Some(p)),
                _ => (text, None),
            };
            let host = Host::parse(host.strip_suffix('.').unwrap_or(host)).ok()?;
            Some((host, port))
        };
        let (host, port) = nackt().or_else(geteilt).ok_or_else(falsch)?;
        let port = match port {
            None => PORT,
            Some(p) if p.bytes().all(|b| b.is_ascii_digit()) => {
                p.parse().ok().filter(|p| *p > 0).ok_or_else(falsch)?
            }
            Some(_) => return Err(falsch()),
        };
        match &host {
            Host::Domain(d) if d.is_empty() || d.len() > 253 => Err(falsch()),
            _ => Ok(Self { host, port }),
        }
    }

    /// So steht der Name im Handschlag: ohne Klammern.
    fn name(&self) -> String {
        match &self.host {
            Host::Domain(d) => d.clone(),
            Host::Ipv4(ip) => ip.to_string(),
            Host::Ipv6(ip) => ip.to_string(),
        }
    }
}

impl fmt::Display for Adresse {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.host)?;
        if self.port != PORT {
            write!(f, ":{}", self.port)?;
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Status {
    pub version: Option<String>,
    /// Passt der Server zur gewählten Minecraft-Version? Fehlt bei Servern vor 1.4.
    pub protokoll: Option<i32>,
    pub spieler: Option<u32>,
    pub plaetze: Option<u32>,
    /// Namen einiger Spieler oder freie Zeilen des Betreibers
    pub beispiele: Vec<String>,
    pub beschreibung: Vec<Stueck>,
    /// `data:`-Adresse, geprüft 64×64
    pub bild: Option<String>,
    pub ping_ms: u32,
}

/// Fragt höchstens acht Server gleichzeitig; weitere warten. Klone teilen sich die Grenze.
#[derive(Clone)]
pub struct Abfrage {
    /// Fehlt, wenn das System keine Namensserver nennt; dann geht es ohne SRV-Einträge.
    namen: Option<TokioResolver>,
    plaetze: Arc<Semaphore>,
    /// Zeitgrenze je Schritt; insgesamt höchstens das Dreifache.
    zeit: Duration,
}

impl Default for Abfrage {
    fn default() -> Self {
        let namen = TokioResolver::builder_tokio().and_then(|mut b| {
            b.options_mut().timeout = Duration::from_secs(2);
            b.options_mut().attempts = 1;
            b.build()
        });
        Self::neu(namen.ok(), Duration::from_secs(4))
    }
}

/// Warum das heutige Protokoll nicht ging
enum Grund {
    Stumm,
    Unverstaendlich,
}

impl From<std::io::Error> for Grund {
    fn from(_: std::io::Error) -> Self {
        Self::Unverstaendlich
    }
}

impl Abfrage {
    fn neu(namen: Option<TokioResolver>, zeit: Duration) -> Self {
        Self {
            namen,
            plaetze: Arc::new(Semaphore::new(GLEICHZEITIG)),
            zeit,
        }
    }

    pub async fn status(&self, adresse: &str) -> Ergebnis<Status> {
        let adresse = Adresse::lesen(adresse)?;
        let _platz = self.plaetze.acquire().await.expect("wird nie geschlossen");
        let stumm = || Fehler::ServerStumm {
            adresse: adresse.to_string(),
        };
        timeout(self.zeit * 3, self.fragen(&adresse))
            .await
            .unwrap_or_else(|_| Err(stumm()))
    }

    async fn fragen(&self, adresse: &Adresse) -> Ergebnis<Status> {
        let text = || adresse.to_string();
        let ziel = self.srv(adresse).await;
        let orte = self
            .orte(&ziel)
            .await
            .ok_or_else(|| Fehler::ServerUnbekannt { adresse: text() })?;
        let (strom, ort) = verbinden(&orte, self.zeit)
            .await
            .ok_or_else(|| Fehler::ServerStumm { adresse: text() })?;
        let grund = match timeout(self.zeit, heutig(strom, &ziel, self.zeit)).await {
            Ok(Ok(s)) => return Ok(s),
            Ok(Err(g)) => g,
            Err(_) => Grund::Stumm,
        };
        // 1.4 bis 1.6 verstehen die lange Form, noch ältere stört alles nach dem ersten Byte.
        for anfrage in [lange_anfrage(&ziel), vec![0xfe]] {
            if let Ok(Some(s)) = timeout(self.zeit / 3, frueher(ort, &anfrage)).await {
                return Ok(s);
            }
        }
        Err(match grund {
            Grund::Stumm => Fehler::ServerStumm { adresse: text() },
            Grund::Unverstaendlich => Fehler::ServerUnverstaendlich { adresse: text() },
        })
    }

    /// Umleitung über `_minecraft._tcp`, wie im Spiel nur beim üblichen Port.
    async fn srv(&self, adresse: &Adresse) -> Adresse {
        let (Host::Domain(name), PORT, Some(namen)) = (&adresse.host, adresse.port, &self.namen)
        else {
            return adresse.clone();
        };
        let frage = namen.srv_lookup(format!("_minecraft._tcp.{name}."));
        let Ok(Ok(antwort)) = timeout(self.zeit / 2, frage).await else {
            return adresse.clone();
        };
        let bester = antwort
            .answers()
            .iter()
            .filter_map(|r| match &r.data {
                RData::SRV(s) => Some(s),
                _ => None,
            })
            .min_by_key(|s| (s.priority, u16::MAX - s.weight));
        // Das Ziel „.“ heißt: gibt es hier nicht.
        bester
            .filter(|s| s.port > 0)
            .and_then(|s| {
                Adresse::lesen(&s.target.to_ascii())
                    .ok()
                    .map(|a| (a, s.port))
            })
            .map_or_else(
                || adresse.clone(),
                |(a, port)| Adresse { host: a.host, port },
            )
    }

    async fn orte(&self, ziel: &Adresse) -> Option<Vec<SocketAddr>> {
        let ip: IpAddr = match &ziel.host {
            Host::Ipv4(ip) => (*ip).into(),
            Host::Ipv6(ip) => (*ip).into(),
            Host::Domain(name) => {
                // Über das System, damit auch hosts-Datei und Heimnetz-Namen gehen.
                let frage = tokio::net::lookup_host((name.as_str(), ziel.port));
                let orte: Vec<_> = timeout(self.zeit, frage)
                    .await
                    .ok()?
                    .ok()?
                    .take(6)
                    .collect();
                return (!orte.is_empty()).then_some(orte);
            }
        };
        Some(vec![(ip, ziel.port).into()])
    }
}

/// Versucht die Orte leicht versetzt, damit kaputtes IPv6 nicht die ganze Zeit kostet.
async fn verbinden(orte: &[SocketAddr], zeit: Duration) -> Option<(TcpStream, SocketAddr)> {
    let mut versuche: FuturesUnordered<_> = orte
        .iter()
        .enumerate()
        .map(|(n, ort)| async move {
            tokio::time::sleep(Duration::from_millis(250) * n as u32).await;
            Some((TcpStream::connect(ort).await.ok()?, *ort))
        })
        .collect();
    let erster = async {
        while let Some(v) = versuche.next().await {
            if v.is_some() {
                return v;
            }
        }
        None
    };
    let (strom, ort) = timeout(zeit, erster).await.ok()??;
    let _ = strom.set_nodelay(true);
    Some((strom, ort))
}

fn varint(mut z: u32, raus: &mut Vec<u8>) {
    while z >= 0x80 {
        raus.push(z as u8 | 0x80);
        z >>= 7;
    }
    raus.push(z as u8);
}

fn paket(inhalt: &[u8]) -> Vec<u8> {
    let mut raus = vec![];
    varint(inhalt.len() as u32, &mut raus);
    raus.extend(inhalt);
    raus
}

async fn varint_lesen(quelle: &mut (impl AsyncReadExt + Unpin)) -> Result<u32, Grund> {
    let mut z = 0;
    for i in 0..5 {
        let b = quelle.read_u8().await?;
        z |= u32::from(b & 0x7f) << (7 * i);
        if b < 0x80 {
            return Ok(z);
        }
    }
    Err(Grund::Unverstaendlich)
}

/// Inhalt eines Pakets samt Kennung davor.
async fn paket_lesen(strom: &mut TcpStream) -> Result<Vec<u8>, Grund> {
    let laenge = varint_lesen(strom).await? as usize;
    if laenge == 0 || laenge > ANTWORT_HOECHSTENS {
        return Err(Grund::Unverstaendlich);
    }
    let mut daten = vec![];
    strom.take(laenge as u64).read_to_end(&mut daten).await?;
    if daten.len() == laenge {
        Ok(daten)
    } else {
        Err(Grund::Unverstaendlich)
    }
}

async fn heutig(mut strom: TcpStream, ziel: &Adresse, zeit: Duration) -> Result<Status, Grund> {
    let name = ziel.name();
    // Kennung 0; Version −1 heißt: nur nachsehen.
    let mut gruss = vec![0];
    varint(u32::MAX, &mut gruss);
    varint(name.len() as u32, &mut gruss);
    gruss.extend(name.as_bytes());
    gruss.extend(ziel.port.to_be_bytes());
    gruss.push(1);
    let start = Instant::now();
    strom
        .write_all(&[paket(&gruss), paket(&[0])].concat())
        .await?;
    let antwort = paket_lesen(&mut strom).await?;
    let mut hin_und_her = start.elapsed();
    let mut rest = &antwort[..];
    if varint_lesen(&mut rest).await? != 0 {
        return Err(Grund::Unverstaendlich);
    }
    let laenge = varint_lesen(&mut rest).await? as usize;
    let json = rest.get(..laenge).ok_or(Grund::Unverstaendlich)?;
    let json: Value = serde_json::from_slice(json).map_err(|_| Grund::Unverstaendlich)?;
    let mut status = auswerten(&json).ok_or(Grund::Unverstaendlich)?;

    // Genauer ohne die Rechenzeit für den Status. Manche Server antworten hier nicht mehr.
    let marke = [&[1][..], &0x5a1a_u64.to_be_bytes()].concat();
    let ping = async {
        let start = Instant::now();
        strom.write_all(&paket(&marke)).await.ok()?;
        let antwort = paket_lesen(&mut strom).await.ok()?;
        (antwort == marke).then(|| start.elapsed())
    };
    if let Ok(Some(dauer)) = timeout(zeit / 4, ping).await {
        hin_und_her = dauer;
    }
    status.ping_ms = millis(hin_und_her);
    Ok(status)
}

fn millis(d: Duration) -> u32 {
    d.as_millis().max(1) as u32
}

fn auswerten(json: &Value) -> Option<Status> {
    json.as_object()?;
    let zahl = |ort: &str| {
        let z = json.pointer(ort)?.as_i64()?;
        Some(z.clamp(0, i32::MAX.into()) as u32)
    };
    let sample = json.pointer("/players/sample").and_then(Value::as_array);
    Some(Status {
        version: json
            .pointer("/version/name")
            .and_then(Value::as_str)
            .map(|v| text::schlicht(v, 100)),
        protokoll: json
            .pointer("/version/protocol")
            .and_then(Value::as_i64)
            .and_then(|p| p.try_into().ok()),
        spieler: zahl("/players/online"),
        plaetze: zahl("/players/max"),
        beispiele: sample
            .into_iter()
            .flatten()
            .filter_map(|s| Some(text::schlicht(s.get("name")?.as_str()?, 100)))
            .take(20)
            .collect(),
        beschreibung: text::aus_json(json.get("description").unwrap_or(&Value::Null)),
        bild: json
            .get("favicon")
            .and_then(Value::as_str)
            .and_then(bild::serverbild),
        ping_ms: 0,
    })
}

fn utf16(text: &str) -> Vec<u8> {
    text.encode_utf16().flat_map(u16::to_be_bytes).collect()
}

fn lange_anfrage(ziel: &Adresse) -> Vec<u8> {
    let name = utf16(&ziel.name());
    let mut raus = vec![0xfe, 0x01, 0xfa, 0x00, 0x0b];
    raus.extend(utf16("MC|PingHost"));
    raus.extend((7 + name.len() as u16).to_be_bytes());
    raus.push(74);
    raus.extend((name.len() as u16 / 2).to_be_bytes());
    raus.extend(name);
    raus.extend(u32::from(ziel.port).to_be_bytes());
    raus
}

/// Vor 1.7 kommt der Status als Rauswurf: 0xFF, Länge, Text in UTF-16.
async fn frueher(ort: SocketAddr, anfrage: &[u8]) -> Option<Status> {
    let mut strom = TcpStream::connect(ort).await.ok()?;
    let start = Instant::now();
    strom.write_all(anfrage).await.ok()?;
    if strom.read_u8().await.ok()? != 0xff {
        return None;
    }
    let dauer = start.elapsed();
    let mut roh = vec![0; usize::from(strom.read_u16().await.ok()?) * 2];
    strom.read_exact(&mut roh).await.ok()?;
    let einheiten: Vec<_> = roh
        .as_chunks()
        .0
        .iter()
        .map(|b| u16::from_be_bytes(*b))
        .collect();
    let mut status = frueher_auswerten(&String::from_utf16_lossy(&einheiten))?;
    status.ping_ms = millis(dauer);
    Some(status)
}

fn frueher_auswerten(antwort: &str) -> Option<Status> {
    let (protokoll, version, motd, online, max) = if let Some(rest) = antwort.strip_prefix("§1\0")
    {
        let mut t = rest.split('\0');
        let protokoll = t.next()?.parse().ok();
        (protokoll, t.next(), t.next()?, t.next()?, t.next()?)
    } else {
        let mut t = antwort.rsplitn(3, '§');
        let (max, online) = (t.next()?, t.next()?);
        (None, None, t.next()?, online, max)
    };
    Some(Status {
        version: version.map(|v| text::schlicht(v, 100)),
        protokoll,
        spieler: Some(online.trim().parse().ok()?),
        plaetze: Some(max.trim().parse().ok()?),
        beispiele: vec![],
        beschreibung: text::aus_codes(motd),
        bild: None,
        ping_ms: 0,
    })
}

#[cfg(test)]
mod tests;
