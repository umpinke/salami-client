//! Anzeige in Discord über dessen lokale Verbindung (öffentliche Doku „Rich Presence“, Protokoll „RPC over IPC“):
//! 4 Byte Art, 4 Byte Länge (beide Little Endian), dann JSON.
//!
//! Fehlt Discord, bleibt alles still; mit wachsenden Pausen geht es von vorn los.

use crate::{frisch, jetzt};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{Error, ErrorKind, Result};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::sync::{mpsc, Notify};
use tokio::time::{sleep, timeout};

pub const ANWENDUNG: &str = "1559842146469814293";
const WEBSEITE: &str = "https://salami-client.umpinke.de";
const FRIST: Duration = Duration::from_secs(5);
/// Discord nimmt nur wenige Änderungen in kurzer Zeit an.
const ABSTAND: Duration = Duration::from_secs(4);
const PAUSEN: [u64; 5] = [5, 10, 20, 40, 60];
const RAHMEN_HOECHSTENS: u32 = 64 << 10;
const MOD_FRISCH: Duration = Duration::from_secs(30);

const GRUSS: u32 = 0;
const NACHRICHT: u32 = 1;
const SCHLUSS: u32 = 2;
const PING: u32 = 3;
const PONG: u32 = 4;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Zustand {
    Aus,
    NichtGefunden,
    Verbunden,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Anzeige {
    pub zeile: String,
    pub darunter: Option<String>,
    /// Sekunden seit 1970; Discord zählt von da an hoch.
    pub seit: Option<i64>,
    /// Beschriftung des Knopfs zur Webseite
    pub knopf: String,
}

/// Wo die Verbindung liegen kann
fn orte() -> Vec<PathBuf> {
    // Nur beim Entwickeln: ein nachgebautes Discord
    if let Some(o) = std::env::var_os("SALAMI_DISCORD").filter(|_| cfg!(debug_assertions)) {
        return vec![o.into()];
    }
    let namen = (0..10).map(|n| format!("discord-ipc-{n}"));
    if cfg!(windows) {
        return namen.map(|n| format!(r"\\.\pipe\{n}").into()).collect();
    }
    let ordner = ["XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"]
        .iter()
        .filter_map(std::env::var_os)
        .map(PathBuf::from)
        .chain([PathBuf::from("/tmp")]);
    // Discord als Flatpak oder Snap legt seine Verbindung in einen Unterordner.
    let unter = [
        "",
        "app/com.discordapp.Discord",
        ".flatpak/com.discordapp.Discord/xdg-run",
        "snap.discord",
    ];
    let ordner: Vec<PathBuf> = ordner
        .flat_map(|o| unter.map(|u| if u.is_empty() { o.clone() } else { o.join(u) }))
        .collect();
    let namen: Vec<String> = namen.collect();
    let mut l: Vec<PathBuf> = ordner
        .iter()
        .flat_map(|o| namen.iter().map(move |n| o.join(n)))
        .collect();
    l.retain(|p| p.exists());
    l.dedup();
    l
}

#[cfg(unix)]
async fn oeffnen(ort: &Path) -> Result<tokio::net::UnixStream> {
    tokio::net::UnixStream::connect(ort).await
}

#[cfg(windows)]
async fn oeffnen(ort: &Path) -> Result<tokio::net::windows::named_pipe::NamedPipeClient> {
    tokio::net::windows::named_pipe::ClientOptions::new().open(ort)
}

async fn schreiben(w: &mut (impl AsyncWrite + Unpin), art: u32, inhalt: &[u8]) -> Result<()> {
    // In einem Stück, sonst liest Discord unter Windows den Kopf ohne Inhalt.
    let mut rahmen = art.to_le_bytes().to_vec();
    rahmen.extend((inhalt.len() as u32).to_le_bytes());
    rahmen.extend(inhalt);
    let raus = async {
        w.write_all(&rahmen).await?;
        w.flush().await
    };
    timeout(FRIST, raus).await?
}

async fn lesen(r: &mut (impl AsyncRead + Unpin)) -> Result<(u32, Vec<u8>)> {
    let art = r.read_u32_le().await?;
    let laenge = r.read_u32_le().await?;
    if laenge > RAHMEN_HOECHSTENS {
        return Err(Error::new(ErrorKind::InvalidData, "Rahmen zu groß"));
    }
    let mut inhalt = vec![0; laenge as usize];
    r.read_exact(&mut inhalt).await?;
    Ok((art, inhalt))
}

/// Discord verlangt 2 bis 128 Zeichen.
fn gekuerzt(t: &str) -> Option<String> {
    let t: String = t
        .trim()
        .chars()
        .filter(|c| !c.is_control())
        .take(120)
        .collect();
    (t.chars().count() >= 2).then_some(t)
}

fn befehl(a: &Anzeige, nummer: u64) -> Value {
    let mut anzeige = json!({
        "assets": {"large_image": "logo", "large_text": "Salami Client"},
        "buttons": [{"label": a.knopf, "url": WEBSEITE}],
    });
    if let Some(t) = gekuerzt(&a.zeile) {
        anzeige["details"] = t.into();
    }
    if let Some(t) = a.darunter.as_deref().and_then(gekuerzt) {
        anzeige["state"] = t.into();
    }
    if let Some(s) = a.seit {
        anzeige["timestamps"] = json!({ "start": s });
    }
    json!({
        "cmd": "SET_ACTIVITY",
        "args": {"pid": std::process::id(), "activity": anzeige},
        "nonce": nummer.to_string(),
    })
}

/// Läuft, solange der Launcher läuft. `was` nennt die aktuelle Anzeige, `None` heißt ausgeschaltet; es wird
/// spätestens alle `takt` gefragt und sofort, wenn `wecker` klingelt.
pub async fn betreiben(
    was: Arc<dyn Fn() -> Option<Anzeige> + Send + Sync>,
    melden: Arc<dyn Fn(Zustand) + Send + Sync>,
    wecker: Arc<Notify>,
    takt: Duration,
) {
    let mut fehlversuche = 0;
    loop {
        if jetzige(&was).await.is_none() {
            melden(Zustand::Aus);
            fehlversuche = 0;
            warten(&wecker, takt).await;
            continue;
        }
        for ort in orte() {
            let Ok(Ok(strom)) = timeout(FRIST, oeffnen(&ort)).await else {
                continue;
            };
            let r = sprechen(strom, &was, &melden, &wecker, takt, &mut fehlversuche).await;
            log::debug!("Discord: {r:?}");
            break;
        }
        if jetzige(&was).await.is_none() {
            continue;
        }
        melden(Zustand::NichtGefunden);
        let pause = Duration::from_secs(PAUSEN[fehlversuche.min(PAUSEN.len() - 1)]);
        fehlversuche += 1;
        // Ausschalten wirkt sofort, auch in der Pause.
        let ende = Instant::now() + pause;
        while Instant::now() < ende && jetzige(&was).await.is_some() {
            warten(
                &wecker,
                takt.min(ende.saturating_duration_since(Instant::now())),
            )
            .await;
        }
    }
}

async fn warten(wecker: &Notify, takt: Duration) {
    tokio::select! {
        _ = wecker.notified() => {}
        _ = sleep(takt) => {}
    }
}

/// Fragt in einem eigenen Faden, denn dafür wird auf der Platte nachgesehen.
async fn jetzige(was: &Arc<dyn Fn() -> Option<Anzeige> + Send + Sync>) -> Option<Anzeige> {
    let was = was.clone();
    let da = tokio::task::spawn_blocking(move || was()).await;
    da.unwrap_or_default()
}

async fn sprechen(
    strom: impl AsyncRead + AsyncWrite + Send + 'static,
    was: &Arc<dyn Fn() -> Option<Anzeige> + Send + Sync>,
    melden: &Arc<dyn Fn(Zustand) + Send + Sync>,
    wecker: &Notify,
    takt: Duration,
    fehlversuche: &mut usize,
) -> Result<()> {
    let (mut r, mut w) = tokio::io::split(strom);
    let gruss = json!({"v": 1, "client_id": ANWENDUNG}).to_string();
    schreiben(&mut w, GRUSS, gruss.as_bytes()).await?;
    let (art, antwort) = timeout(FRIST, lesen(&mut r)).await??;
    let antwort: Value = serde_json::from_slice(&antwort).unwrap_or_default();
    if art != NACHRICHT || antwort["evt"] != "READY" {
        return Err(Error::new(ErrorKind::ConnectionRefused, "kein READY"));
    }
    *fehlversuche = 0;
    melden(Zustand::Verbunden);

    // Ein eigener Leser, damit kein Rahmen halb gelesen liegen bleibt.
    let (rein, mut kommt) = mpsc::channel(16);
    let leser = tokio::spawn(async move {
        while let Ok(rahmen) = lesen(&mut r).await {
            if rein.send(rahmen).await.is_err() {
                break;
            }
        }
    });
    let _leser = Abbrechen(leser);

    let mut gezeigt: Option<(Anzeige, Instant)> = None;
    let mut nummer = 0;
    loop {
        let Some(a) = jetzige(was).await else {
            // Mit der Verbindung verschwindet auch die Anzeige.
            return schreiben(&mut w, SCHLUSS, b"{}").await;
        };
        let faellig = match &gezeigt {
            Some((alt, wann)) => *alt != a && wann.elapsed() >= ABSTAND,
            None => true,
        };
        if faellig {
            nummer += 1;
            let text = befehl(&a, nummer).to_string();
            schreiben(&mut w, NACHRICHT, text.as_bytes()).await?;
            gezeigt = Some((a, Instant::now()));
        }
        tokio::select! {
            rahmen = kommt.recv() => match rahmen {
                None | Some((SCHLUSS, _)) => return Err(ErrorKind::ConnectionAborted.into()),
                Some((PING, inhalt)) => schreiben(&mut w, PONG, &inhalt).await?,
                Some(_) => {}
            },
            _ = warten(wecker, takt) => {}
        }
    }
}

struct Abbrechen(tokio::task::JoinHandle<()>);

impl Drop for Abbrechen {
    fn drop(&mut self) {
        self.0.abort();
    }
}

// ---- Austausch mit der Mod in `meta/discord`

#[derive(Debug, Serialize, Deserialize)]
struct Austausch {
    source: String,
    #[serde(default)]
    state: Option<String>,
    #[serde(default)]
    details: Option<String>,
    /// Wann geschrieben
    timestamp: i64,
}

/// Sagt der Mod, was der Launcher gerade zeigt.
pub fn launcher_schreiben(ordner: &Path, a: &Anzeige) {
    let e = Austausch {
        source: "launcher".into(),
        state: a.darunter.clone(),
        details: Some(a.zeile.clone()),
        timestamp: jetzt(),
    };
    let text = serde_json::to_vec(&e).unwrap_or_default();
    if let Err(f) = salami_core::datei::schreiben(&ordner.join("launcher.json"), &text) {
        log::debug!("Discord-Austausch: {f:?}");
    }
}

/// Angaben der Mod: obere und untere Zeile. Nach 30 Sekunden ohne neue gelten sie nicht mehr.
pub fn von_der_mod(ordner: &Path) -> Option<(String, Option<String>)> {
    let pfad = ordner.join("client.json");
    if std::fs::metadata(&pfad).ok()?.len() > 16 << 10 {
        return None;
    }
    let e: Austausch = serde_json::from_slice(&std::fs::read(pfad).ok()?).ok()?;
    // Sekunden oder Millisekunden
    let wann = match e.timestamp {
        t if t < 100_000_000_000 => t * 1000,
        t => t,
    };
    let zeilen = [e.details, e.state].map(|z| z.as_deref().and_then(gekuerzt));
    match zeilen {
        _ if !frisch(wann, MOD_FRISCH) => None,
        [Some(oben), unten] => Some((oben, unten)),
        [None, Some(unten)] => Some((unten, None)),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn form_des_befehls() {
        let a = Anzeige {
            zeile: "Spielt Minecraft 1.21.11".into(),
            darunter: Some("x".into()),
            seit: Some(5),
            knopf: "Salami Client laden".into(),
        };
        let b = befehl(&a, 7);
        assert_eq!(b["cmd"], "SET_ACTIVITY");
        assert_eq!(b["nonce"], "7");
        let x = &b["args"]["activity"];
        assert_eq!(x["details"], "Spielt Minecraft 1.21.11");
        assert!(x.get("state").is_none(), "ein Zeichen ist Discord zu wenig");
        assert_eq!(x["timestamps"]["start"], 5);
        assert_eq!(x["assets"]["large_image"], "logo");
        assert_eq!(x["buttons"][0]["url"], WEBSEITE);
    }

    #[test]
    fn angaben_der_mod() {
        let o = tempfile::tempdir().unwrap();
        let mit = |t: &str| {
            std::fs::write(o.path().join("client.json"), t).unwrap();
            von_der_mod(o.path())
        };
        assert_eq!(von_der_mod(o.path()), None);
        let j = jetzt();
        let form = |t: i64| {
            format!(
                r#"{{"source":"client","state":"Hypixel","details":"Bedwars\n","timestamp":{t}}}"#
            )
        };
        let soll = Some(("Bedwars".to_owned(), Some("Hypixel".to_owned())));
        assert_eq!(mit(&form(j)), soll);
        assert_eq!(mit(&form(j / 1000)), soll);
        assert_eq!(mit(&form(j - 31_000)), None, "zu alt");
        assert_eq!(mit("kaputt"), None);
        launcher_schreiben(
            o.path(),
            &Anzeige {
                zeile: "Im Launcher".into(),
                ..Default::default()
            },
        );
        let l: Value =
            serde_json::from_slice(&std::fs::read(o.path().join("launcher.json")).unwrap())
                .unwrap();
        assert_eq!(l["source"], "launcher");
        assert_eq!(l["details"], "Im Launcher");
        assert!(l["timestamp"].as_i64().unwrap() >= j);
    }
}
