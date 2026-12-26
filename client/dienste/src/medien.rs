//! Bilder und Clips aus dem Chat: hochladen, in den Zwischenspeicher holen, von dort ausliefern.

use crate::fehler::{Code, Ergebnis, Fehler};
use crate::netz::{self, Anfrage, Antwort, Dienst};
use crate::{sperren, Innen, Wer};
use futures_util::StreamExt;
use reqwest::header::{CONTENT_LENGTH, CONTENT_TYPE};
use reqwest::{Body, Method, RequestBuilder, Response};
use salami_core::Abbruch;
use std::collections::HashMap;
use std::fs;
use std::future::Future;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::time::Instant;

const BILD: u64 = 10 << 20;
const CLIP: u64 = 50 << 20;
/// Platz für den Zwischenspeicher
const PLATZ: u64 = 500 << 20;
/// Kommt so lange kein Byte, gilt die Verbindung als weg.
const STILLE: Duration = Duration::from_secs(30);

/// Fortschritt in Bytes: fertig, gesamt. Höchstens zehnmal je Sekunde und einmal am Ende.
pub type Melder = Arc<dyn Fn(u64, u64) + Send + Sync>;

#[derive(Debug, PartialEq)]
pub(crate) struct Art {
    pub mime: &'static str,
    pub endung: &'static str,
    pub clip: bool,
}

pub(crate) const ARTEN: [Art; 5] = {
    const fn a(mime: &'static str, endung: &'static str, clip: bool) -> Art {
        Art { mime, endung, clip }
    }
    [
        a("image/png", "png", false),
        a("image/jpeg", "jpg", false),
        a("image/webp", "webp", false),
        a("video/mp4", "mp4", true),
        a("video/webm", "webm", true),
    ]
};

impl Art {
    /// Am Inhalt erkannt, wie beim Server; die Endung zählt nicht.
    fn erkennen(kopf: &[u8]) -> Option<&'static Art> {
        let n = match kopf {
            [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, ..] => 0,
            [0xff, 0xd8, 0xff, ..] => 1,
            [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => 2,
            [_, _, _, _, b'f', b't', b'y', b'p', ..] => 3,
            [0x1a, 0x45, 0xdf, 0xa3, ..] => 4,
            _ => return None,
        };
        Some(&ARTEN[n])
    }

    pub fn grenze(&self) -> u64 {
        if self.clip {
            CLIP
        } else {
            BILD
        }
    }
}

pub(crate) struct Lager {
    ordner: PathBuf,
    tore: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
}

pub(crate) fn id_erlaubt(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

impl Lager {
    pub fn neu(ordner: PathBuf) -> Self {
        // Reste abgebrochener Übertragungen
        for e in fs::read_dir(&ordner).into_iter().flatten().flatten() {
            if e.file_name().to_string_lossy().ends_with(".part") {
                let _ = fs::remove_file(e.path());
            }
        }
        Self {
            ordner,
            tore: Default::default(),
        }
    }

    pub fn finden(&self, id: &str) -> Option<(PathBuf, &'static Art)> {
        if !id_erlaubt(id) {
            return None;
        }
        ARTEN.iter().find_map(|a| {
            let p = self.ordner.join(format!("{id}.{}", a.endung));
            p.is_file().then_some((p, a))
        })
    }
}

/// Löscht die ältesten passenden Dateien, bis der Rest in `platz` passt.
pub(crate) fn aufraeumen(ordner: &Path, platz: u64, passt: impl Fn(&str) -> bool) {
    let mut l: Vec<(SystemTime, u64, PathBuf)> = fs::read_dir(ordner)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| passt(&e.file_name().to_string_lossy()))
        .filter_map(|e| {
            let m = e.metadata().ok().filter(|m| m.is_file())?;
            Some((m.modified().ok()?, m.len(), e.path()))
        })
        .collect();
    let mut summe: u64 = l.iter().map(|d| d.1).sum();
    l.sort();
    for (_, bytes, pfad) in l {
        if summe <= platz {
            break;
        }
        if fs::remove_file(pfad).is_ok() {
            summe -= bytes;
        }
    }
}

/// Bricht ab, sobald `abbruch` ausgelöst ist.
pub(crate) async fn abbrechbar<T>(
    abbruch: &Abbruch,
    arbeit: impl Future<Output = Ergebnis<T>>,
) -> Ergebnis<T> {
    tokio::select! {
        biased;
        _ = abbruch.cancelled() => Err(Code::Abgebrochen.into()),
        r = arbeit => r,
    }
}

/// Meldet höchstens zehnmal je Sekunde.
struct Takt {
    melder: Melder,
    zuletzt: Option<Instant>,
}

impl Takt {
    fn neu(melder: Melder) -> Self {
        Self {
            melder,
            zuletzt: None,
        }
    }

    fn melden(&mut self, fertig: u64, gesamt: u64) {
        let eben = |t: Instant| t.elapsed() < Duration::from_millis(100);
        if fertig == gesamt || !self.zuletzt.is_some_and(eben) {
            self.zuletzt = Some(Instant::now());
            (self.melder)(fertig, gesamt);
        }
    }
}

/// Eine Datei als Anfragekörper, stückweise gelesen. `tempo`: höchstens so viele Bytes je Sekunde
pub(crate) async fn koerper(
    pfad: &Path,
    laenge: u64,
    melder: Option<Melder>,
    tempo: Option<u64>,
) -> Ergebnis<Body> {
    let datei = tokio::fs::File::open(pfad)
        .await
        .map_err(|e| salami_core::Fehler::datei(pfad, e))?;
    let start = Instant::now();
    let takt = melder.map(Takt::neu);
    let strom = futures_util::stream::unfold(
        (datei.take(laenge), 0, takt),
        move |(mut datei, fertig, mut takt)| async move {
            if let Some(t) = tempo {
                let soll = Duration::from_secs_f64(fertig as f64 / t as f64);
                tokio::time::sleep_until(start + soll).await;
            }
            let mut stueck = vec![0; 64 << 10];
            match datei.read(&mut stueck).await {
                Ok(0) => None,
                Ok(n) => {
                    stueck.truncate(n);
                    let fertig = fertig + n as u64;
                    if let Some(t) = &mut takt {
                        t.melden(fertig, laenge);
                    }
                    Some((Ok(stueck), (datei, fertig, takt)))
                }
                Err(e) => Some((Err(e), (datei, fertig, takt))),
            }
        },
    );
    Ok(Body::wrap_stream(strom))
}

/// Gibt einer großen Übertragung so viel Zeit, dass auch eine sehr langsame Leitung reicht.
pub(crate) fn frist(bytes: u64) -> Duration {
    Duration::from_secs(60 + bytes / 20_000)
}

impl Innen {
    /// Wie `mit_sitzung`, liefert aber die offene Antwort zum stückweisen Lesen.
    pub(crate) async fn strom(
        &self,
        wer: &Wer,
        dienst: Dienst,
        bauen: impl Fn() -> RequestBuilder,
    ) -> Ergebnis<Response> {
        let mut verbraucht = None;
        loop {
            let token = self.sitzung(wer, dienst, verbraucht.as_ref()).await?;
            let r = tokio::time::timeout(STILLE, bauen().token(&token).send()).await;
            let a = r.map_err(|_| Code::DienstWeg)?.map_err(netz::netzfehler)?;
            if a.status().is_success() {
                return Ok(a);
            }
            if a.status() == reqwest::StatusCode::UNAUTHORIZED && verbraucht.is_none() {
                verbraucht = Some(token);
                continue;
            }
            let (status, kopf) = (a.status(), a.headers().clone());
            let klein = a.content_length().is_some_and(|n| n < 64 << 10);
            let inhalt = match klein {
                true => a.bytes().await.map(|b| b.to_vec()).unwrap_or_default(),
                false => vec![],
            };
            let a = Antwort {
                status,
                kopf,
                inhalt,
            };
            return Err(match netz::pruefen(a, None) {
                Err(f) => f,
                Ok(_) => Code::DienstWeg.into(),
            });
        }
    }

    /// Schickt eine Datei in den Chat und legt sie gleich in den Zwischenspeicher. Liefert die Antwort.
    pub(crate) async fn medium_senden(
        &self,
        wer: &Wer,
        an: uuid::Uuid,
        pfad: &Path,
        name: &str,
        melder: Melder,
    ) -> Ergebnis<Antwort> {
        let lesefehler = |e| Fehler::from(salami_core::Fehler::datei(pfad, e));
        let mut datei = tokio::fs::File::open(pfad).await.map_err(lesefehler)?;
        let laenge = datei.metadata().await.map_err(lesefehler)?.len();
        let mut kopf = Vec::with_capacity(16);
        (&mut datei)
            .take(16)
            .read_to_end(&mut kopf)
            .await
            .map_err(lesefehler)?;
        let art = Art::erkennen(&kopf).ok_or_else(|| {
            Fehler::mit(
                Code::PasstNicht,
                [
                    "Diese Datei geht hier nicht.",
                    "Du kannst PNG-, JPEG- und WebP-Bilder und MP4- und WebM-Clips verschicken.",
                    "This file does not work here.",
                    "You can send PNG, JPEG and WebP images and MP4 and WebM clips.",
                ],
            )
        })?;
        if laenge > art.grenze() {
            return Err(Fehler::mit(
                Code::ZuGross,
                match art.clip {
                    true => [
                        "Der Clip ist größer als 50 MB.",
                        "Kürze ihn.",
                        "The clip is larger than 50 MB.",
                        "Make it shorter.",
                    ],
                    false => [
                        "Das Bild ist größer als 10 MB.",
                        "Speichere es kleiner.",
                        "The image is larger than 10 MB.",
                        "Save a smaller one.",
                    ],
                },
            ));
        }
        let mut verbraucht = None;
        loop {
            let token = self
                .sitzung(wer, Dienst::Capes, verbraucht.as_ref())
                .await?;
            let koerper = koerper(pfad, laenge, Some(melder.clone()), None).await?;
            let r = self
                .netz
                .an(Method::POST, Dienst::Capes, "/v1/friends/media")
                .query(&[("to", an.to_string().as_str()), ("name", name)])
                .timeout(frist(laenge))
                .header(CONTENT_TYPE, art.mime)
                .header(CONTENT_LENGTH, laenge)
                .token(&token)
                .body(koerper);
            let a = netz::schicken(r, netz::JSON_HOECHSTENS).await?;
            if netz::abgemeldet(&a) && verbraucht.is_none() {
                verbraucht = Some(token);
                continue;
            }
            return netz::pruefen(a, None);
        }
    }

    /// Kopiert eine gerade verschickte Datei in den Zwischenspeicher, damit sie niemand wieder herunterlädt.
    pub(crate) async fn medium_merken(&self, id: &str, mime: &str, pfad: &Path) {
        let Some(art) = ARTEN.iter().find(|a| a.mime == mime && id_erlaubt(id)) else {
            return;
        };
        let ziel = self.medien.ordner.join(format!("{id}.{}", art.endung));
        let part = ziel.with_extension("part");
        let _ = tokio::fs::create_dir_all(&self.medien.ordner).await;
        // Ohne Platz lädt der Spieler sie eben später herunter.
        let gut = tokio::fs::copy(pfad, &part).await.is_ok()
            && tokio::fs::rename(&part, &ziel).await.is_ok();
        if !gut {
            let _ = tokio::fs::remove_file(&part).await;
        }
    }

    /// Holt einen Anhang in den Zwischenspeicher.
    pub(crate) async fn medium_laden(
        &self,
        wer: &Wer,
        id: &str,
        melder: Melder,
    ) -> Ergebnis<PathBuf> {
        if !id_erlaubt(id) {
            return Err(Code::GibtEsNicht.into());
        }
        let tor = sperren(&self.medien.tore)
            .entry(id.into())
            .or_default()
            .clone();
        let _einer = tor.lock().await;
        if let Some((p, _)) = self.medien.finden(id) {
            return Ok(p);
        }
        let weg = format!("/v1/friends/media/{id}");
        let a = self
            .strom(wer, Dienst::Capes, || {
                self.netz
                    .an(Method::GET, Dienst::Capes, &weg)
                    .timeout(frist(CLIP))
            })
            .await?;
        let unpassend =
            || Fehler::from(Code::DienstWeg).technisch("Anhang ist nicht, was er sein soll");
        let mime = a.headers().get(CONTENT_TYPE).and_then(|m| m.to_str().ok());
        let art = ARTEN
            .iter()
            .find(|a| mime == Some(a.mime))
            .ok_or_else(unpassend)?;
        let laenge = a
            .content_length()
            .filter(|n| *n <= art.grenze())
            .ok_or_else(unpassend)?;
        let ordner = &self.medien.ordner;
        let ziel = ordner.join(format!("{id}.{}", art.endung));
        let part = Rest(ziel.with_extension("part"));
        let schreibfehler = |e| Fehler::from(salami_core::Fehler::datei(&part.0, e));
        tokio::fs::create_dir_all(ordner)
            .await
            .map_err(schreibfehler)?;
        let mut datei = tokio::fs::File::create(&part.0)
            .await
            .map_err(schreibfehler)?;
        let (mut strom, mut fertig, mut takt) = (a.bytes_stream(), 0, Takt::neu(melder));
        loop {
            let stueck = tokio::time::timeout(STILLE, strom.next()).await;
            let Some(stueck) = stueck.map_err(|_| Code::DienstWeg)? else {
                break;
            };
            let stueck = stueck.map_err(netz::netzfehler)?;
            if fertig == 0 && Art::erkennen(&stueck) != Some(art) {
                return Err(unpassend());
            }
            fertig += stueck.len() as u64;
            if fertig > laenge {
                return Err(unpassend());
            }
            datei.write_all(&stueck).await.map_err(schreibfehler)?;
            takt.melden(fertig, laenge);
        }
        datei.flush().await.map_err(schreibfehler)?;
        drop(datei);
        if fertig != laenge {
            return Err(unpassend());
        }
        tokio::fs::rename(&part.0, &ziel)
            .await
            .map_err(schreibfehler)?;
        sperren(&self.medien.tore).remove(id);
        aufraeumen(ordner, PLATZ, |n| {
            n.split_once('.').is_some_and(|(id, _)| id_erlaubt(id))
        });
        Ok(ziel)
    }
}

/// Halbe Datei, die beim Verlassen verschwindet, auch bei einem Abbruch
struct Rest(PathBuf);

impl Drop for Rest {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn erkennt_am_inhalt() {
        let mime = |b: &[u8]| Art::erkennen(b).map(|a| a.mime);
        assert_eq!(mime(b"\x89PNG\r\n\x1a\nrest"), Some("image/png"));
        assert_eq!(mime(b"\0\0\0\x20ftypisom"), Some("video/mp4"));
        assert_eq!(mime(b"\x1a\x45\xdf\xa3"), Some("video/webm"));
        assert_eq!(mime(b"MZ\x90\0"), None);
        assert_eq!(mime(b"<svg>"), None);
    }

    #[test]
    fn aufraeumen_nimmt_die_aeltesten() {
        let o = tempfile::tempdir().unwrap();
        for (n, name) in ["a.png", "b.png", "c.png", "d.txt"].iter().enumerate() {
            let p = o.path().join(name);
            fs::write(&p, [0; 10]).unwrap();
            let t = SystemTime::UNIX_EPOCH + Duration::from_secs(1000 + n as u64);
            let datei = fs::File::options().write(true).open(&p).unwrap();
            datei.set_modified(t).unwrap();
        }
        aufraeumen(o.path(), 15, |n| n.ends_with(".png"));
        assert!(!o.path().join("a.png").exists() && !o.path().join("b.png").exists());
        assert!(o.path().join("c.png").exists() && o.path().join("d.txt").exists());
    }

    #[test]
    fn nur_echte_ids() {
        let o = tempfile::tempdir().unwrap();
        let l = Lager::neu(o.path().join("media"));
        assert!(l.finden("../../konten").is_none());
        assert!(l.finden(&"a".repeat(32)).is_none());
    }

    /// Kurz nach dem Hochfahren gibt es kein „vor einer Sekunde“: Unter Windows bricht das Abziehen dann ab.
    #[test]
    fn niemand_rechnet_vor_den_start_zurueck() {
        fn suchen(ordner: &Path, funde: &mut Vec<PathBuf>) {
            for e in std::fs::read_dir(ordner).unwrap() {
                let p = e.unwrap().path();
                if p.is_dir() {
                    suchen(&p, funde);
                } else if p.extension().is_some_and(|e| e == "rs") {
                    let text = std::fs::read_to_string(&p).unwrap();
                    let text: String = text.split_whitespace().collect();
                    if text.contains(concat!("Instant::now()", "-")) {
                        funde.push(p);
                    }
                }
            }
        }
        let (mut funde, mut teile) = (vec![], 0);
        for e in std::fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/..")).unwrap() {
            let quelle = e.unwrap().path().join("src");
            if quelle.join("lib.rs").is_file() {
                suchen(&quelle, &mut funde);
                teile += 1;
            }
        }
        assert!(teile > 5 && funde.is_empty(), "{funde:?}");
    }
}
