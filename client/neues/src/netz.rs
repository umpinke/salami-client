//! Laden mit Fristen und Grenzen. Alles vom Server gilt als fremd, bis die Unterschrift geprüft ist.

use crate::{Ergebnis, Fehler};
use reqwest::{redirect, Client, Response, StatusCode, Url};
use salami_core::system::freier_platz;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tokio::io::AsyncWriteExt;

/// Bleibt beim Laden frei: Auch das Installieren braucht noch einmal Platz.
const RESERVE: u64 = 200_000_000;

#[derive(Clone)]
pub struct Netz {
    /// `Err`: Ohne lesbare Zertifikate des Systems geht nichts ins Netz. Der Launcher startet trotzdem.
    client: Result<Client, String>,
}

/// Unverschlüsselt nur beim Entwickeln und nur vom eigenen Rechner
fn erlaubt(u: &Url) -> bool {
    u.scheme() == "https"
        || cfg!(debug_assertions) && u.scheme() == "http" && u.host_str() == Some("127.0.0.1")
}

fn weg(e: impl std::error::Error) -> Fehler {
    // Der eigentliche Grund steckt bei reqwest weiter innen.
    let mut grund = e.to_string();
    let mut innen = e.source();
    while let Some(i) = innen {
        grund = format!("{grund}: {i}");
        innen = i.source();
    }
    Fehler::DienstWeg { grund }
}

fn unbrauchbar(grund: impl Into<String>) -> Fehler {
    Fehler::Antwort {
        grund: grund.into(),
    }
}

impl Netz {
    /// `stille`: So lange darf eine Verbindung nichts schicken.
    pub fn neu(stille: Duration) -> Self {
        let folgen = redirect::Policy::custom(|a| {
            if a.previous().len() > 10 {
                return a.error("zu viele Umleitungen");
            }
            match erlaubt(a.url()) {
                true => a.follow(),
                false => a.error("unerlaubte Umleitung"),
            }
        });
        let client = Client::builder()
            .user_agent(concat!("SalamiClient/", env!("CARGO_PKG_VERSION")))
            .redirect(folgen)
            .connect_timeout(Duration::from_secs(5).min(stille))
            .read_timeout(stille)
            .build()
            .map_err(|e| format!("{e:?}"));
        Self { client }
    }

    async fn anfragen(&self, url: &str) -> Ergebnis<Response> {
        let u = Url::parse(url).ok().filter(erlaubt);
        let u = u.ok_or_else(|| unbrauchbar(format!("unerlaubte Adresse {url}")))?;
        let client = self.client.as_ref().map_err(|grund| Fehler::DienstWeg {
            grund: grund.clone(),
        })?;
        let antwort = client.get(u).send().await.map_err(weg)?;
        match antwort.status() {
            StatusCode::OK => Ok(antwort),
            StatusCode::NOT_FOUND | StatusCode::GONE => Err(Fehler::GibtEsNicht {
                adresse: url.into(),
            }),
            s => Err(Fehler::DienstWeg {
                grund: format!("{url}: {s}"),
            }),
        }
    }

    /// Kleine Antwort im Speicher, alles zusammen innerhalb der Frist
    pub async fn klein(&self, url: &str, hoechstens: usize, frist: Duration) -> Ergebnis<Vec<u8>> {
        let holen = async {
            let mut antwort = self.anfragen(url).await?;
            let mut daten = vec![];
            while let Some(s) = antwort.chunk().await.map_err(weg)? {
                if daten.len() + s.len() > hoechstens {
                    return Err(unbrauchbar(format!("{url}: zu groß")));
                }
                daten.extend_from_slice(&s);
            }
            Ok(daten)
        };
        tokio::time::timeout(frist, holen)
            .await
            .unwrap_or_else(|_| {
                Err(Fehler::DienstWeg {
                    grund: format!("{url}: Frist um"),
                })
            })
    }

    /// Lädt nach `teil.pfad`. Verschwindet das Vorhaben, verschwindet auch die halbe Datei.
    pub async fn datei(
        &self,
        url: &str,
        teil: &Teil,
        hoechstens: u64,
        mut melden: impl FnMut(u64, Option<u64>) + Send,
    ) -> Ergebnis<u64> {
        let platte = |e| Fehler::from(salami_core::Fehler::datei(&teil.0, e));
        let ordner = teil.0.parent().unwrap_or(Path::new("."));
        std::fs::create_dir_all(ordner).map_err(platte)?;
        let mut antwort = self.anfragen(url).await?;
        let gesamt = antwort.content_length();
        if gesamt.is_some_and(|g| g > hoechstens) {
            return Err(unbrauchbar(format!("{url}: zu groß")));
        }
        let noetig = gesamt.unwrap_or(0) + RESERVE;
        if let Some(frei) = freier_platz(ordner).filter(|f| *f < noetig) {
            return Err(salami_core::Fehler::Speicherplatz { noetig, frei }.into());
        }
        // Nicht über tokio anlegen: Bei Abbruch entstünde die Datei sonst noch nach dem Aufräumen.
        let raus = std::fs::File::create(&teil.0).map_err(platte)?;
        let mut raus = tokio::fs::File::from_std(raus);
        let mut da = 0;
        melden(0, gesamt);
        while let Some(s) = antwort.chunk().await.map_err(weg)? {
            da += s.len() as u64;
            if da > hoechstens {
                return Err(unbrauchbar(format!("{url}: zu groß")));
            }
            raus.write_all(&s).await.map_err(platte)?;
            melden(da, gesamt);
        }
        raus.flush().await.map_err(platte)?;
        raus.sync_data().await.map_err(platte)?;
        Ok(da)
    }
}

/// Unfertige Datei; räumt sich selbst weg, wenn sie nicht umbenannt wurde.
pub struct Teil(pub PathBuf);

impl Teil {
    pub fn fertig(self, ziel: &Path) -> Ergebnis<()> {
        std::fs::rename(&self.0, ziel).map_err(|e| salami_core::Fehler::datei(ziel, e).into())
    }
}

impl Drop for Teil {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nur_verschluesselt() {
        let e = |u: &str| erlaubt(&Url::parse(u).unwrap());
        assert!(e("https://github.com/x"));
        assert!(e("http://127.0.0.1:1/x"), "nur beim Entwickeln");
        for boese in [
            "http://github.com/x",
            "http://localhost/x",
            "http://127.0.0.1.example.com/",
            "file:///x",
            "ftp://127.0.0.1/",
        ] {
            assert!(!e(boese), "{boese}");
        }
    }
}
