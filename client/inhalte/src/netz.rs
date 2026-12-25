//! Anfragen an die beiden Plattformen: Größenlimit, Wiederholung, Rücksicht auf Begrenzungen.

use crate::{Ergebnis, Fehler};
use reqwest::header::{HeaderMap, HeaderValue};
use reqwest::{Client, Method, Url};
use salami_core::laden::darf_curseforge_schluessel;
use salami_core::{Abbruch, Fehler as Kern};
use serde::de::DeserializeOwned;
use serde_json::Value;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const HOECHSTENS: usize = 32 << 20;
/// Länger wartet niemand vor dem Bildschirm; dann lieber Bescheid geben.
const WARTEN_HOECHSTENS: u64 = 15;
const VERSUCHE: u32 = 3;

/// Ein Dienst mit seiner Adresse. Der Schlüssel geht nur an diese Adresse; Umleitungen werden nicht verfolgt.
#[derive(Clone)]
pub(crate) struct Dienst {
    client: Client,
    basis: Url,
    schluessel: Option<HeaderValue>,
    pub abbruch: Abbruch,
    pub pause: Duration,
    frei_ab: Arc<Mutex<Option<Instant>>>,
}

impl Dienst {
    pub fn neu(client: Client, basis: &str, abbruch: Abbruch) -> Ergebnis<Self> {
        let basis = Url::parse(&format!("{}/", basis.trim_end_matches('/')))
            .ok()
            .filter(|u| {
                u.scheme() == "https" || u.scheme() == "http" && u.host_str() == Some("127.0.0.1")
            })
            .ok_or_else(|| Kern::Eingabe {
                grund: (
                    format!("„{basis}“ ist keine sichere Adresse."),
                    format!("“{basis}” is not a safe address."),
                )
                    .into(),
            })?;
        Ok(Self {
            client,
            basis,
            schluessel: None,
            abbruch,
            pause: Duration::from_millis(500),
            frei_ab: Default::default(),
        })
    }

    pub fn mit_schluessel(mut self, schluessel: Option<&str>) -> Self {
        // Der eigene Rechner nur beim Testen, nie im ausgelieferten Launcher.
        let test = cfg!(debug_assertions) && self.basis.host_str() == Some("127.0.0.1");
        let erlaubt = test || darf_curseforge_schluessel(&self.basis);
        self.schluessel = schluessel
            .filter(|s| !s.is_empty() && erlaubt)
            .and_then(|s| HeaderValue::from_str(s).ok())
            .map(|mut w| {
                w.set_sensitive(true);
                w
            });
        self
    }

    pub fn hat_schluessel(&self) -> bool {
        self.schluessel.is_some()
    }

    fn name(&self) -> String {
        self.basis.host_str().unwrap_or_default().into()
    }

    /// `teile` werden einzeln kodiert, können also nie einen anderen Pfad ansprechen.
    fn adresse(&self, teile: &[&str], fragen: &[(&str, String)]) -> Url {
        let mut u = self.basis.clone();
        u.path_segments_mut()
            .expect("http-Adressen haben Pfade")
            .pop_if_empty()
            .extend(teile);
        if !fragen.is_empty() {
            u.query_pairs_mut().extend_pairs(fragen);
        }
        u
    }

    pub async fn holen<T: DeserializeOwned>(
        &self,
        teile: &[&str],
        fragen: &[(&str, String)],
    ) -> Ergebnis<T> {
        self.anfragen(Method::GET, self.adresse(teile, fragen), None)
            .await
    }

    pub async fn senden<T: DeserializeOwned>(&self, teile: &[&str], inhalt: Value) -> Ergebnis<T> {
        self.anfragen(Method::POST, self.adresse(teile, &[]), Some(inhalt))
            .await
    }

    async fn anfragen<T: DeserializeOwned>(
        &self,
        art: Method,
        url: Url,
        inhalt: Option<Value>,
    ) -> Ergebnis<T> {
        let arbeit = async {
            let mut pause = self.pause;
            let mut versuch = 1;
            loop {
                match self.einmal(&art, &url, inhalt.as_ref()).await {
                    Err(Fehler::Kern(Kern::Netz { .. })) if versuch < VERSUCHE => {
                        tokio::time::sleep(pause).await;
                        pause *= 2;
                    }
                    Err(Fehler::Gebremst { sekunden, .. })
                        if versuch < VERSUCHE && sekunden <= WARTEN_HOECHSTENS => {}
                    Ok(daten) => {
                        return serde_json::from_slice(&daten).map_err(|e| {
                            Kern::Antwort {
                                adresse: url.to_string(),
                                grund: e.to_string(),
                            }
                            .into()
                        })
                    }
                    Err(e) => return Err(e),
                }
                versuch += 1;
            }
        };
        tokio::select! {
            biased;
            _ = self.abbruch.cancelled() => Err(Kern::Abgebrochen.into()),
            r = arbeit => r,
        }
    }

    async fn einmal(&self, art: &Method, url: &Url, inhalt: Option<&Value>) -> Ergebnis<Vec<u8>> {
        let frei_ab = *self.frei_ab.lock().unwrap();
        if let Some(rest) = frei_ab.and_then(|z| z.checked_duration_since(Instant::now())) {
            if rest.as_secs() > WARTEN_HOECHSTENS {
                return Err(self.gebremst(rest.as_secs()));
            }
            tokio::time::sleep(rest).await;
        }
        let mut anfrage = self.client.request(art.clone(), url.clone());
        if let Some(s) = &self.schluessel {
            anfrage = anfrage.header("x-api-key", s.clone());
        }
        if let Some(i) = inhalt {
            anfrage = anfrage
                .header("content-type", "application/json")
                .body(i.to_string());
        }
        let netz = |grund: String| Kern::Netz {
            adresse: url.to_string(),
            grund,
        };
        let mut antwort = anfrage.send().await.map_err(|e| netz(e.to_string()))?;
        let status = antwort.status();
        let warten = wartezeit(antwort.headers(), status.as_u16() == 429);
        if let Some(s) = warten {
            *self.frei_ab.lock().unwrap() = Some(Instant::now() + Duration::from_secs(s));
        }
        match status.as_u16() {
            200..=299 => {}
            429 => return Err(self.gebremst(warten.unwrap_or_default())),
            401 | 403 if self.hat_schluessel() => return Err(Fehler::SchluesselAbgelehnt),
            404 => {
                return Err(Kern::NichtGefunden {
                    adresse: url.to_string(),
                }
                .into())
            }
            408 | 500.. => return Err(netz(status.to_string()).into()),
            _ => {
                return Err(Kern::Antwort {
                    adresse: url.to_string(),
                    grund: status.to_string(),
                }
                .into())
            }
        }
        let mut daten = vec![];
        while let Some(s) = antwort.chunk().await.map_err(|e| netz(e.to_string()))? {
            if daten.len() + s.len() > HOECHSTENS {
                return Err(Kern::Antwort {
                    adresse: url.to_string(),
                    grund: "zu groß".into(),
                }
                .into());
            }
            daten.extend_from_slice(&s);
        }
        Ok(daten)
    }

    fn gebremst(&self, sekunden: u64) -> Fehler {
        Fehler::Gebremst {
            dienst: self.name(),
            sekunden,
        }
    }
}

/// Sekunden bis zur nächsten erlaubten Anfrage, falls das Kontingent aufgebraucht ist.
fn wartezeit(kopf: &HeaderMap, abgelehnt: bool) -> Option<u64> {
    let zahl = |name| kopf.get(name)?.to_str().ok()?.trim().parse::<u64>().ok();
    let bis = zahl("retry-after").or_else(|| zahl("x-ratelimit-reset"));
    if abgelehnt {
        return Some(bis.unwrap_or(5).min(3600));
    }
    (zahl("x-ratelimit-remaining") == Some(0)).then(|| bis.unwrap_or(1).min(60))
}

/// Ein Client ohne Umleitungen: So kann kein Dienst den Schlüssel weiterreichen.
pub(crate) fn client() -> Ergebnis<Client> {
    Ok(Client::builder()
        .user_agent(concat!("SalamiClient/", env!("CARGO_PKG_VERSION")))
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(10))
        .read_timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| Kern::Start {
            grund: e.to_string().into(),
        })?)
}
