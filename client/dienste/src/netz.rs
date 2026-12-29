//! Anfragen an die Salami-Dienste. Hier wird aus jeder Antwort ein Ergebnis mit festen Codes.

use crate::fehler::{Code, Ergebnis, Fehler};
use futures_util::StreamExt;
use reqwest::header::{HeaderMap, AUTHORIZATION, CONTENT_TYPE, RETRY_AFTER};
use reqwest::{Client, Method, RequestBuilder, StatusCode};
use salami_auth::Geheim;
use serde::de::DeserializeOwned;
use serde_json::Value;
use std::time::Duration;

pub(crate) const FRIST: Duration = Duration::from_secs(10);
/// Mehr schickt kein Dienst als JSON.
pub(crate) const JSON_HOECHSTENS: usize = 4 << 20;

/// Feste Adressen. Nur im Debug-Bau gelten `SALAMI_DIENSTE` und `SALAMI_MOJANG_SITZUNG`.
#[derive(Clone, Debug)]
pub struct Adressen {
    /// Ohne Schrägstrich am Ende
    pub dienste: String,
    pub mojang: String,
}

impl Default for Adressen {
    fn default() -> Self {
        #[allow(unused_mut)]
        let mut a = Self {
            dienste: "https://salami-client-zaehler.umpinke.de".into(),
            mojang: "https://sessionserver.mojang.com".into(),
        };
        #[cfg(debug_assertions)]
        for (name, wert) in [
            ("SALAMI_DIENSTE", &mut a.dienste),
            ("SALAMI_MOJANG_SITZUNG", &mut a.mojang),
        ] {
            if let Ok(w) = std::env::var(name) {
                *wert = w.trim_end_matches('/').to_owned();
            }
        }
        a
    }
}

impl Adressen {
    pub fn capes(&self) -> String {
        format!("{}/capes", self.dienste)
    }

    /// `wss:`-Adresse der Anrufe, im Prüfstand `ws:`
    pub fn anrufe(&self) -> String {
        format!(
            "{}/capes/v1/friends/call",
            self.dienste.replacen("http", "ws", 1)
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub(crate) enum Dienst {
    Online,
    Capes,
    App,
    /// Cape-Server mit der Sitzung eines Prüfers
    Pruefen,
}

pub(crate) struct Antwort {
    pub status: StatusCode,
    pub kopf: HeaderMap,
    pub inhalt: Vec<u8>,
}

pub(crate) struct Netz {
    client: Client,
    pub adressen: Adressen,
}

impl Netz {
    pub fn neu(adressen: Adressen) -> Self {
        let client = Client::builder()
            .user_agent(concat!("SalamiClient/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(6))
            .redirect(reqwest::redirect::Policy::none())
            .https_only(!cfg!(debug_assertions))
            .build()
            .expect("Einstellungen sind fest");
        Self { client, adressen }
    }

    /// Mit der üblichen Frist; lange Übertragungen setzen eine eigene.
    pub fn an(&self, methode: Method, dienst: Dienst, weg: &str) -> RequestBuilder {
        let teil = match dienst {
            Dienst::Online => "",
            Dienst::Capes | Dienst::Pruefen => "/capes",
            Dienst::App => "/app",
        };
        self.client
            .request(methode, format!("{}{teil}{weg}", self.adressen.dienste))
            .timeout(FRIST)
    }

    /// Nur hierhin geht das Minecraft-Token.
    pub fn beitreten(&self) -> RequestBuilder {
        self.client
            .post(format!("{}/session/minecraft/join", self.adressen.mojang))
            .timeout(FRIST)
    }
}

pub(crate) trait Anfrage: Sized {
    fn token(self, token: &Geheim) -> Self;
    fn inhalt(self, json: &Value) -> Self;
}

impl Anfrage for RequestBuilder {
    fn token(self, token: &Geheim) -> Self {
        let mut wert =
            reqwest::header::HeaderValue::from_str(&format!("Bearer {}", token.offenlegen()))
                .unwrap_or_else(|_| reqwest::header::HeaderValue::from_static("Bearer"));
        wert.set_sensitive(true);
        self.header(AUTHORIZATION, wert)
    }

    fn inhalt(self, json: &Value) -> Self {
        self.header(CONTENT_TYPE, "application/json")
            .body(json.to_string())
    }
}

/// Text eines Netzfehlers ohne Adresse, denn in der könnte etwas Persönliches stehen.
pub(crate) fn netzfehler(f: reqwest::Error) -> Fehler {
    let f = f.without_url();
    let mut text = f.to_string();
    let mut quelle = std::error::Error::source(&f);
    while let Some(q) = quelle {
        text = q.to_string();
        quelle = q.source();
    }
    Fehler::from(Code::DienstWeg).technisch(kuerzen(&text))
}

pub(crate) fn kuerzen(text: &str) -> String {
    text.chars()
        .filter(|c| !c.is_control())
        .take(200)
        .collect::<String>()
        .trim()
        .to_owned()
}

/// Schickt die Anfrage und liest höchstens `hoechstens` Bytes, egal mit welchem Status.
pub(crate) async fn schicken(r: RequestBuilder, hoechstens: usize) -> Ergebnis<Antwort> {
    let antwort = r.send().await.map_err(netzfehler)?;
    let (status, kopf) = (antwort.status(), antwort.headers().clone());
    let zu_viel = || Fehler::from(Code::DienstWeg).technisch("Antwort zu groß");
    if antwort
        .content_length()
        .is_some_and(|n| n > hoechstens as u64)
    {
        return Err(zu_viel());
    }
    let mut inhalt = vec![];
    let mut strom = antwort.bytes_stream();
    while let Some(stueck) = strom.next().await {
        let stueck = stueck.map_err(netzfehler)?;
        if inhalt.len() + stueck.len() > hoechstens {
            return Err(zu_viel());
        }
        inhalt.extend_from_slice(&stueck);
    }
    Ok(Antwort {
        status,
        kopf,
        inhalt,
    })
}

/// 401 trotz Token; `Sitzungen` meldet sich dann einmal neu an.
pub(crate) fn abgemeldet(a: &Antwort) -> bool {
    a.status == StatusCode::UNAUTHORIZED
}

/// Fehlercodes nach phase4-vertrag.md. `voll_bei`: Status, der auf diesem Weg „voll“ heißt.
pub(crate) fn pruefen(a: Antwort, voll_bei: Option<u16>) -> Ergebnis<Antwort> {
    if a.status.is_success() {
        return Ok(a);
    }
    let code = match a.status.as_u16() {
        s if Some(s) == voll_bei => Code::Voll,
        507 => Code::Voll,
        429 => Code::ZuVieleAnfragen,
        401 => Code::NeuanmeldungNoetig,
        403 => Code::NichtErlaubt,
        404 | 410 => Code::GibtEsNicht,
        409 => Code::SchonErledigt,
        413 => Code::ZuGross,
        400 | 415 | 422 => Code::PasstNicht,
        _ => Code::DienstWeg,
    };
    // Eine fremde Anmeldeseite im WLAN antwortet mit HTML; deren Text hilft niemandem.
    let text = serde_json::from_slice::<Value>(&a.inhalt)
        .ok()
        .and_then(|v| Some(kuerzen(v.get("error")?.as_str()?)))
        .unwrap_or_default();
    let warten = a
        .kopf
        .get(RETRY_AFTER)
        .and_then(|w| w.to_str().ok()?.trim().parse::<u64>().ok())
        .filter(|s| (1..=86_400).contains(s));
    Err(Fehler::from(code)
        .technisch(format!("Status {} {text}", a.status.as_u16()).trim_end())
        .warten(warten.filter(|_| code == Code::ZuVieleAnfragen)))
}

pub(crate) fn auslesen<T: DeserializeOwned>(a: &Antwort) -> Ergebnis<T> {
    // Den Text von serde nicht übernehmen: Er zitiert den Inhalt, und darin kann ein Token stehen.
    serde_json::from_slice(&a.inhalt).map_err(|f| {
        Fehler::from(Code::DienstWeg).technisch(format!(
            "Antwort unverständlich (Zeile {}, Spalte {})",
            f.line(),
            f.column()
        ))
    })
}

/// Anfrage ohne Anmeldung
pub(crate) async fn holen<T: DeserializeOwned>(r: RequestBuilder) -> Ergebnis<T> {
    auslesen(&pruefen(schicken(r, JSON_HOECHSTENS).await?, None)?)
}
