//! Geprüfte, parallele Downloads mit Wiederholung, Abbruch und Fortschritt.

use crate::datei::{self, im_hintergrund, Pruefsumme, Rechner, Zwischendatei};
use crate::system::freier_platz;
use crate::{Abbruch, Ereignis, Ergebnis, Fehler, Hinweis, Melder, Ordner, Schritt};
use futures_util::{stream, StreamExt, TryStreamExt};
use reqwest::header::{HeaderValue, LOCATION};
use reqwest::Url;
use serde::de::DeserializeOwned;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime};
use tokio::io::AsyncWriteExt;

const KENNUNG: &str = concat!("SalamiClient/", env!("CARGO_PKG_VERSION"));
const JSON_HOECHSTENS: u64 = 32 << 20;
const DATEI_HOECHSTENS: u64 = 1 << 30;
/// Bleibt beim Laden frei, damit Spiel und System weiterlaufen.
const RESERVE: u64 = 200_000_000;
const UMLEITUNGEN: usize = 10;

/// Nur diese Rechner dürfen den CurseForge-Schlüssel sehen, nur verschlüsselt, nur mit genau diesem Namen.
pub fn darf_curseforge_schluessel(ziel: &Url) -> bool {
    ziel.scheme() == "https"
        && ziel.port().is_none()
        && matches!(
            ziel.host_str(),
            Some("api.curseforge.com" | "edge.forgecdn.net" | "mediafilez.forgecdn.net")
        )
}

#[derive(Clone, Debug)]
pub struct Auftrag {
    pub url: String,
    pub ziel: PathBuf,
    pub summe: Option<Pruefsumme>,
    pub groesse: Option<u64>,
    /// Vorhandenes mit Prüfsumme statt nur nach Größe prüfen.
    pub gruendlich: bool,
}

#[derive(Clone)]
pub struct Lader {
    client: reqwest::Client,
    pub melder: Melder,
    pub abbruch: Abbruch,
    curseforge: Option<HeaderValue>,
    meta: PathBuf,
    parallel: usize,
    /// Ordner des offiziellen Launchers; passende Dateien werden kopiert statt geladen.
    pub vorlage: Option<PathBuf>,
    pub versuche: u32,
    /// Wartezeit vor der ersten Wiederholung, danach jeweils doppelt.
    pub pause: Duration,
}

struct Stand {
    dateien: usize,
    bytes: u64,
    gemeldet: Instant,
}

impl Lader {
    pub fn neu(ordner: &Ordner, melder: Melder, abbruch: Abbruch) -> Ergebnis<Self> {
        let client = reqwest::Client::builder()
            .user_agent(KENNUNG)
            // Umleitungen folgt `anfragen` selbst, sonst ginge der Schlüssel an jedes Ziel mit.
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(10))
            .read_timeout(Duration::from_secs(30))
            .build()
            .map_err(|e| Fehler::Start {
                grund: e.to_string().into(),
            })?;
        Ok(Self {
            client,
            melder,
            abbruch,
            curseforge: None,
            meta: ordner.meta.clone(),
            parallel: 8,
            vorlage: None,
            versuche: 4,
            pause: Duration::from_millis(500),
        })
    }

    /// Gleichzeitige Downloads, 1 bis 10.
    pub fn parallel(mut self, zahl: usize) -> Self {
        self.parallel = zahl.clamp(1, 10);
        self
    }

    /// Schlüssel für Downloads von CurseForge; siehe [`darf_curseforge_schluessel`].
    pub fn curseforge_schluessel(mut self, schluessel: Option<&str>) -> Self {
        self.curseforge = schluessel
            .filter(|s| !s.is_empty())
            .and_then(|s| HeaderValue::from_str(s).ok())
            .map(|mut w| {
                w.set_sensitive(true);
                w
            });
        self
    }

    pub(crate) async fn abbrechbar<T>(
        &self,
        arbeit: impl std::future::Future<Output = Ergebnis<T>>,
    ) -> Ergebnis<T> {
        tokio::select! {
            biased;
            _ = self.abbruch.cancelled() => Err(Fehler::Abgebrochen),
            r = arbeit => r,
        }
    }

    /// Lädt alles, was fehlt oder nicht stimmt. Liefert die Zahl der geholten Dateien.
    pub async fn alle(&self, schritt: Schritt, auftraege: Vec<Auftrag>) -> Ergebnis<usize> {
        self.abbrechbar(self.alle_innen(schritt, auftraege)).await
    }

    async fn alle_innen(&self, schritt: Schritt, mut auftraege: Vec<Auftrag>) -> Ergebnis<usize> {
        let mut gesehen = HashSet::new();
        auftraege.retain(|a| gesehen.insert(a.ziel.clone()));
        let fehlend: Vec<Auftrag> = stream::iter(auftraege)
            .map(|a| self.vorhanden(a))
            .buffer_unordered(4)
            .try_filter_map(|a| async { Ok(a) })
            .try_collect()
            .await?;
        if fehlend.is_empty() {
            return Ok(0);
        }
        let bytes_gesamt: u64 = fehlend.iter().filter_map(|a| a.groesse).sum();
        if let Some(frei) = freier_platz(&fehlend[0].ziel) {
            if frei < bytes_gesamt + RESERVE {
                return Err(Fehler::Speicherplatz {
                    noetig: bytes_gesamt + RESERVE,
                    frei,
                });
            }
        }
        let dateien_gesamt = fehlend.len();
        let stand = Mutex::new(Stand {
            dateien: 0,
            bytes: 0,
            gemeldet: Instant::now(),
        });
        let zaehlen = |dateien: usize, bytes: i64| {
            let mut s = stand.lock().unwrap();
            s.dateien += dateien;
            s.bytes = s.bytes.saturating_add_signed(bytes);
            let fertig = s.dateien == dateien_gesamt;
            if !fertig && s.gemeldet.elapsed() < Duration::from_millis(100) {
                return;
            }
            s.gemeldet = Instant::now();
            (self.melder)(Ereignis::Fortschritt {
                schritt,
                dateien: s.dateien,
                dateien_gesamt,
                bytes: s.bytes,
                bytes_gesamt: bytes_gesamt.max(s.bytes),
            });
        };
        // Über Nummern statt Verweise, sonst lässt sich die Aufgabe nicht in einen eigenen Task geben.
        let (fehlend, zaehlen) = (&fehlend, &zaehlen);
        stream::iter(0..dateien_gesamt)
            .map(|i| async move {
                self.eine(&fehlend[i], &|n| zaehlen(0, n)).await?;
                zaehlen(1, 0);
                Ok(())
            })
            .buffer_unordered(self.parallel)
            .try_collect::<()>()
            .await?;
        Ok(dateien_gesamt)
    }

    /// `None`, wenn die Datei schon stimmt (oder aus der Vorlage kopiert werden konnte).
    async fn vorhanden(&self, a: Auftrag) -> Ergebnis<Option<Auftrag>> {
        let vorlage = self.vorlage.as_ref().and_then(|v| {
            a.summe.as_ref()?;
            Some(v.join(a.ziel.strip_prefix(&self.meta).ok()?))
        });
        im_hintergrund(move || {
            let da =
                |p: &Path, gruendlich| datei::stimmt(p, a.groesse, a.summe.as_ref(), gruendlich);
            if da(&a.ziel, a.gruendlich) {
                return Ok(None);
            }
            if let Some(v) = vorlage.filter(|v| da(v, true)) {
                if datei::kopieren(&v, &a.ziel).is_ok() && da(&a.ziel, true) {
                    return Ok(None);
                }
            }
            Ok(Some(a))
        })
        .await
    }

    async fn eine(&self, a: &Auftrag, dazu: &(dyn Fn(i64) + Sync)) -> Ergebnis<()> {
        self.wiederholt(|| async {
            let mut geladen = 0;
            let mut zaehlen = |n| {
                geladen += n;
                dazu(n);
            };
            let r = self.versuch(a, &mut zaehlen).await;
            if r.is_err() {
                dazu(-geladen);
            }
            r
        })
        .await
    }

    async fn versuch(&self, a: &Auftrag, dazu: &mut (dyn FnMut(i64) + Send)) -> Ergebnis<()> {
        let mut antwort = self.anfragen(&a.url).await?;
        let zwischen = Zwischendatei::fuer(&a.ziel)?;
        let platte = |e| Fehler::datei(&a.ziel, e);
        let beschaedigt = || Fehler::Beschaedigt {
            datei: a
                .ziel
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into(),
        };
        // Nicht über tokio anlegen: Bei Abbruch entstünde die Datei sonst noch nach dem Aufräumen.
        let raus = std::fs::File::create(&zwischen.pfad).map_err(platte)?;
        let mut raus = tokio::fs::File::from_std(raus);
        let mut rechner = a.summe.as_ref().map(Rechner::fuer);
        let mut laenge = 0;
        while let Some(stueck) = antwort.chunk().await.map_err(|e| netz(&a.url, &e))? {
            laenge += stueck.len() as u64;
            if laenge > a.groesse.unwrap_or(DATEI_HOECHSTENS) {
                return Err(beschaedigt());
            }
            if let Some(r) = &mut rechner {
                r.dazu(&stueck);
            }
            raus.write_all(&stueck).await.map_err(platte)?;
            dazu(stueck.len() as i64);
        }
        raus.flush().await.map_err(platte)?;
        drop(raus);
        let summe_ok = match (rechner, &a.summe) {
            (Some(r), Some(s)) => r.passt(s),
            _ => true,
        };
        if !summe_ok || a.groesse.is_some_and(|g| g != laenge) {
            return Err(beschaedigt());
        }
        zwischen.fertig()
    }

    async fn anfragen(&self, url: &str) -> Ergebnis<reqwest::Response> {
        if !adresse_erlaubt(url) {
            return Err(Fehler::Manifest {
                grund: (
                    format!("unerlaubte Adresse „{url}“"),
                    format!("address “{url}” is not allowed"),
                )
                    .into(),
            });
        }
        let antwort = self.folgen(url).await?;
        let status = antwort.status();
        if status.is_success() {
            return Ok(antwort);
        }
        // Zu viele Anfragen, Zeitüberschreitung und Serverfehler lohnen einen neuen Versuch.
        if status.is_server_error() || matches!(status.as_u16(), 408 | 429) {
            return Err(Fehler::Netz {
                adresse: url.into(),
                grund: status.to_string(),
            });
        }
        Err(Fehler::NichtGefunden {
            adresse: url.into(),
        })
    }

    /// Folgt Umleitungen und entscheidet bei jedem Ziel neu, ob der Schlüssel mitgeht.
    async fn folgen(&self, url: &str) -> Ergebnis<reqwest::Response> {
        let unbrauchbar = |grund: &str| Fehler::Antwort {
            adresse: url.into(),
            grund: grund.into(),
        };
        let mut ziel = Url::parse(url).map_err(|_| unbrauchbar("Adresse"))?;
        let sicher = ziel.scheme() == "https";
        for _ in 0..=UMLEITUNGEN {
            let mut anfrage = self.client.get(ziel.clone());
            if let Some(s) = &self.curseforge {
                if darf_curseforge_schluessel(&ziel) {
                    anfrage = anfrage.header("x-api-key", s.clone());
                }
            }
            let antwort = anfrage.send().await.map_err(|e| netz(url, &e))?;
            if !matches!(antwort.status().as_u16(), 301 | 302 | 303 | 307 | 308) {
                return Ok(antwort);
            }
            ziel = antwort
                .headers()
                .get(LOCATION)
                .and_then(|l| ziel.join(l.to_str().ok()?).ok())
                .filter(|z| adresse_erlaubt(z.as_str()) && (!sicher || z.scheme() == "https"))
                .ok_or_else(|| unbrauchbar("unerlaubte Umleitung"))?;
        }
        Err(unbrauchbar("zu viele Umleitungen"))
    }

    async fn wiederholt<T, F: std::future::Future<Output = Ergebnis<T>>>(
        &self,
        mut arbeit: impl FnMut() -> F,
    ) -> Ergebnis<T> {
        let mut pause = self.pause;
        for _ in 1..self.versuche {
            match arbeit().await {
                Err(Fehler::Netz { .. } | Fehler::Beschaedigt { .. }) => {}
                fertig => return fertig,
            }
            tokio::time::sleep(pause).await;
            pause *= 2;
        }
        arbeit().await
    }

    /// Kleine Antwort im Speicher, mit Wiederholung und Abbruch.
    pub async fn bytes(&self, url: &str) -> Ergebnis<Vec<u8>> {
        let holen = || async {
            let mut antwort = self.anfragen(url).await?;
            let mut daten = Vec::new();
            while let Some(s) = antwort.chunk().await.map_err(|e| netz(url, &e))? {
                if (daten.len() + s.len()) as u64 > JSON_HOECHSTENS {
                    return Err(Fehler::Antwort {
                        adresse: url.into(),
                        grund: "zu groß".into(),
                    });
                }
                daten.extend_from_slice(&s);
            }
            Ok(daten)
        };
        self.abbrechbar(self.wiederholt(holen)).await
    }

    /// Dienst mit Zwischenspeicher: bis `frist` alt direkt, sonst neu holen, notfalls der alte Stand.
    /// Unbrauchbare Antworten überschreiben nie den letzten guten Stand.
    pub async fn json_gemerkt<T: DeserializeOwned>(
        &self,
        url: &str,
        speicher: &Path,
        frist: Duration,
    ) -> Ergebnis<T> {
        let alt = || -> Option<T> { serde_json::from_slice(&std::fs::read(speicher).ok()?).ok() };
        let alter = std::fs::metadata(speicher)
            .and_then(|m| m.modified())
            .ok()
            .and_then(|z| SystemTime::now().duration_since(z).ok());
        if alter.is_some_and(|a| a < frist) {
            if let Some(t) = alt() {
                return Ok(t);
            }
        }
        // Mit altem Stand lohnt kein langes Warten.
        let mut lader = self.clone();
        if alter.is_some() {
            lader.versuche = 1;
        }
        let neu = match lader.bytes(url).await {
            Ok(daten) => json_lesen(url, &daten).map(|t| (t, daten)),
            Err(e) => Err(e),
        };
        match neu {
            Ok((t, daten)) => {
                datei::schreiben(speicher, &daten)?;
                Ok(t)
            }
            Err(e) if e.ist_netz() => {
                let t = alt().ok_or(e)?;
                (self.melder)(Ereignis::Hinweis {
                    hinweis: Hinweis::Offline { dienst: url.into() },
                });
                Ok(t)
            }
            Err(e) => Err(e),
        }
    }
}

pub(crate) fn json_lesen<T: DeserializeOwned>(url: &str, daten: &[u8]) -> Ergebnis<T> {
    serde_json::from_slice(daten).map_err(|e| Fehler::Antwort {
        adresse: url.into(),
        grund: e.to_string(),
    })
}

/// Nur verschlüsselt; Ausnahme ist der eigene Rechner für Tests.
fn adresse_erlaubt(url: &str) -> bool {
    Url::parse(url).is_ok_and(|u| {
        u.scheme() == "https" || u.scheme() == "http" && u.host_str() == Some("127.0.0.1")
    })
}

fn netz(url: &str, e: &reqwest::Error) -> Fehler {
    Fehler::Netz {
        adresse: url.into(),
        grund: e.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn schluessel_nur_an_genau_drei_rechner() {
        let darf = |u: &str| darf_curseforge_schluessel(&Url::parse(u).unwrap());
        for gut in [
            "https://api.curseforge.com/v1/mods",
            "https://edge.forgecdn.net/files/1/2/a.jar",
            "https://MEDIAFILEZ.forgecdn.net/a",
        ] {
            assert!(darf(gut), "{gut}");
        }
        for boese in [
            "http://edge.forgecdn.net/a",
            "http://127.0.0.1/a",
            "https://edge.forgecdn.net:8443/a",
            "https://edge.forgecdn.net.boese.example/a",
            "https://boese-edge.forgecdn.net/a",
            "https://x.edge.forgecdn.net/a",
            "https://forgecdn.net/a",
            "https://edge.forgecdn.net@boese.example/a",
            "https://edge.forgecdn.net./a",
            "https://boese.example/edge.forgecdn.net",
        ] {
            assert!(!darf(boese), "{boese}");
        }
    }
}
