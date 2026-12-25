//! Protokoll zu mclo.gs hochladen, nach der öffentlichen Doku unter https://api.mclo.gs.

use crate::{im_hintergrund, App, Ergebnis};
use salami_core::abschnitt;
use salami_core::protokoll::fuer_hochladen;
use salami_core::Fehler as Kernfehler;
use serde::Deserialize;
use std::path::{Path, PathBuf};
use std::time::Duration;
use uuid::Uuid;

/// Grenzen des Dienstes: 10 MiB und 25 000 Zeilen. Der Schluss zählt, dort steht der Absturz.
const BYTES: usize = 9 << 20;
const ZEILEN: usize = 24_000;

#[derive(Deserialize)]
struct Antwort {
    success: bool,
    #[serde(default)]
    url: String,
    #[serde(default)]
    error: String,
}

impl App {
    /// Lädt das Protokoll ohne Zugangsdaten, Kontonamen und E-Mail-Adressen hoch und liefert den Link.
    pub async fn protokoll_hochladen(&self, lauf: &str) -> Ergebnis<String> {
        let pfad = self.kern.protokolldatei(lauf)?;
        self.hochladen(pfad).await
    }

    /// Dasselbe für eine Datei aus [`App::protokolle`].
    pub async fn datei_hochladen(&self, profil: Uuid, datei: String) -> Ergebnis<String> {
        let pfad = self.protokollpfad(profil, datei).await?.0;
        self.hochladen(pfad).await
    }

    async fn hochladen(&self, pfad: PathBuf) -> Ergebnis<String> {
        let app = self.clone();
        let text = im_hintergrund(move || app.gesaeubert(&pfad, BYTES, ZEILEN)).await?;
        Ok(senden(&self.mclogs, &text).await?)
    }

    /// Der Schluss einer Protokolldatei, so dass man ihn weitergeben kann
    pub(crate) fn gesaeubert(&self, pfad: &Path, bytes: usize, zeilen: usize) -> Ergebnis<String> {
        let ende = abschnitt::lesen(pfad, -(bytes as i64), bytes, false)
            .map_err(|e| Kernfehler::datei(pfad, e))?;
        Ok(fuer_hochladen(
            schluss(&ende.text, bytes, zeilen),
            &self.kontonamen()?,
        ))
    }

    pub(crate) fn kontonamen(&self) -> Ergebnis<Vec<String>> {
        let konten = self.konten.konten()?;
        Ok(konten.into_iter().map(|k| k.name).collect())
    }
}

async fn senden(adresse: &str, text: &str) -> salami_core::Ergebnis<String> {
    let netz = |e: reqwest::Error| Kernfehler::Netz {
        adresse: adresse.into(),
        grund: e.without_url().to_string(),
    };
    let client = reqwest::Client::builder()
        .user_agent(concat!("salami-client/", env!("CARGO_PKG_VERSION")))
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(netz)?;
    let anfrage = client.post(format!("{adresse}/1/log"));
    let antwort = anfrage.form(&[("content", text)]).send().await;
    let bytes = antwort.map_err(netz)?.bytes().await.map_err(netz)?;
    let unbrauchbar = |grund: String| Kernfehler::Antwort {
        adresse: adresse.into(),
        grund,
    };
    let a: Antwort = serde_json::from_slice(&bytes).map_err(|e| unbrauchbar(e.to_string()))?;
    // Der Link öffnet sich beim Spieler, also nur, was wirklich dorthin zeigt.
    if a.success && a.url.starts_with("https://mclo.gs/") {
        Ok(a.url)
    } else {
        Err(unbrauchbar(a.error))
    }
}

/// Die letzten ganzen Zeilen innerhalb der Grenzen
pub(crate) fn schluss(text: &str, bytes: usize, zeilen: usize) -> &str {
    let mut ab = text.len().saturating_sub(bytes);
    if ab > 0 {
        let zeile = text.as_bytes()[ab - 1..].iter().position(|b| *b == b'\n');
        ab = zeile.map_or(text.len(), |i| ab + i);
    }
    let rest = &text[ab..];
    match rest.rmatch_indices('\n').nth(zeilen) {
        Some((i, _)) => &rest[i + 1..],
        None => rest,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    #[test]
    fn nur_der_schluss() {
        let t = "eins\nzwei\ndrei\n";
        assert_eq!(schluss(t, 100, 100), t);
        assert_eq!(schluss(t, 100, 2), "zwei\ndrei\n");
        assert_eq!(schluss(t, 5, 100), "drei\n");
        assert_eq!(schluss(t, 7, 100), "drei\n");
        assert_eq!(schluss("ä\nüü\n", 4, 100), "", "nie mitten im Zeichen");
        assert_eq!(schluss("ä\nüü\n", 5, 100), "üü\n");
    }

    async fn dienst(antwort: &'static str) -> String {
        let horcher = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let adresse = format!("http://{}", horcher.local_addr().unwrap());
        tokio::spawn(async move {
            let (mut s, _) = horcher.accept().await.unwrap();
            let mut gelesen = vec![];
            while !String::from_utf8_lossy(&gelesen).contains("content=a+%26+b") {
                let mut puffer = [0; 1024];
                let n = s.read(&mut puffer).await.unwrap();
                assert!(n > 0);
                gelesen.extend_from_slice(&puffer[..n]);
            }
            let l = antwort.len();
            let kopf = format!("HTTP/1.1 200 OK\r\ncontent-length: {l}\r\n\r\n{antwort}");
            s.write_all(kopf.as_bytes()).await.unwrap();
        });
        adresse
    }

    #[tokio::test]
    async fn antwort_des_dienstes() {
        let gut = dienst(r#"{"success":true,"id":"x","url":"https://mclo.gs/x"}"#).await;
        assert_eq!(senden(&gut, "a & b").await.unwrap(), "https://mclo.gs/x");
        for boese in [
            r#"{"success":false,"error":"leer"}"#,
            r#"{"success":true,"url":"https://mclo.gs.boese.de/x"}"#,
            "<html>",
        ] {
            let d = dienst(boese).await;
            assert!(senden(&d, "a & b").await.is_err(), "{boese}");
        }
    }
}
