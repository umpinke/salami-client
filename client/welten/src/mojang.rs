//! Skins laden und tragen, Mojang-Capes wechseln.
//!
//! Der Zugangstoken kommt bei jedem Aufruf vom Aufrufer, geht nur an [`Adressen::dienste`], folgt keiner Umleitung
//! und steht in keinem Fehler. Von Spielern eingegebene Adressen werden getrennt davon und nur öffentlich geladen.

use crate::bild::{als_adresse, aus_base64, masse};
use crate::datei::{self, dateiname, gewaehlt};
use crate::skins::{skin_pruefen, Arme, Skin, Skins, SKIN_HOECHSTENS};
use crate::{Ergebnis, Fehler};
use base64::{engine::general_purpose::STANDARD, Engine};
use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use reqwest::header::{HeaderValue, AUTHORIZATION};
use reqwest::multipart::{Form, Part};
use reqwest::{redirect, Client, ClientBuilder, Method, RequestBuilder, Response};
use salami_core::konto::Geheim;
use salami_core::Fehler as Kern;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fmt;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use url::{Host, Url};

const JSON_HOECHSTENS: usize = 1 << 20;
const UMLEITUNGEN: usize = 5;
const FREMDE_GELTEN: Duration = Duration::from_secs(900);
/// Ohne Angabe von Mojang
const WARTEN: u64 = 30;

/// Adressen der Dienste; in Tests zeigen sie auf einen lokalen Server.
#[derive(Clone, Debug)]
pub struct Adressen {
    pub dienste: String,
    pub namen: String,
    pub sitzung: String,
    pub texturen: String,
}

impl Default for Adressen {
    fn default() -> Self {
        Self {
            dienste: "https://api.minecraftservices.com".into(),
            namen: "https://api.mojang.com".into(),
            sitzung: "https://sessionserver.mojang.com".into(),
            texturen: "https://textures.minecraft.net".into(),
        }
    }
}

/// Woher ein neuer Skin kommt
#[derive(Clone, Debug)]
pub enum Skinquelle {
    /// Vom Spieler ausgewählte Datei
    Datei(PathBuf),
    Adresse(String),
    /// Name oder UUID
    Spieler(String),
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Cape {
    pub id: String,
    pub name: String,
    pub aktiv: bool,
    /// `data:`-Adresse; fehlt, wenn es sich nicht laden ließ.
    pub bild: Option<String>,
    url: String,
}

/// Was der Spieler gerade trägt
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Aussehen {
    /// `data:`-Adresse; fehlt beim Standard-Skin.
    pub skin: Option<String>,
    pub arme: Arme,
    pub capes: Vec<Cape>,
    /// Mojang war nicht (ganz) erreichbar, das ist der letzte bekannte Stand.
    pub veraltet: bool,
}

#[derive(Deserialize)]
struct Profil {
    id: String,
    #[serde(default)]
    skins: Vec<ProfilSkin>,
    #[serde(default)]
    capes: Vec<ProfilCape>,
}

#[derive(Deserialize)]
struct ProfilSkin {
    state: String,
    url: String,
    #[serde(default)]
    variant: String,
}

#[derive(Deserialize)]
struct ProfilCape {
    id: String,
    state: String,
    url: String,
    #[serde(default)]
    alias: String,
}

#[derive(Clone)]
pub(crate) struct Netz {
    /// Ohne Umleitungen
    dienste: Client,
    /// Für Adressen vom Spieler: nur https, nur öffentliche Ziele
    fremd: Client,
    adressen: Adressen,
    frei_ab: Arc<Mutex<Option<Instant>>>,
}

/// Führt ins eigene Netz oder ist unverschlüsselt.
#[derive(Debug)]
struct Unerlaubt;

impl fmt::Display for Unerlaubt {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("unerlaubte Adresse")
    }
}

impl std::error::Error for Unerlaubt {}

fn oeffentlich(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => {
            let [a, b, c, _] = ip.octets();
            !(matches!(a, 0 | 10 | 127 | 224..)
                || (a, b) == (100, b) && (64..128).contains(&b)
                || (a, b) == (172, b) && (16..32).contains(&b)
                || matches!((a, b), (169, 254) | (192, 168) | (198, 18 | 19))
                || matches!(
                    (a, b, c),
                    (192, 0, 0 | 2) | (192, 88, 99) | (198, 51, 100) | (203, 0, 113)
                ))
        }
        IpAddr::V6(ip) => {
            let s = ip.segments();
            let v4 = |a: u16, b: u16| {
                let [a, b, c, d] = ((u32::from(a) << 16) | u32::from(b)).to_be_bytes();
                oeffentlich(Ipv4Addr::new(a, b, c, d).into())
            };
            match s {
                // Eingebettete IPv4-Adressen: ::ffff:a.b.c.d, NAT64, 6to4
                [0, 0, 0, 0, 0, 0xffff, a, b] | [0x64, 0xff9b, 0, 0, 0, 0, a, b] => v4(a, b),
                [0x2002, a, b, ..] => v4(a, b),
                // Teredo und andere Sonderbereiche, Dokumentation
                [0x2001, 0..0x200, ..] | [0x2001, 0xdb8, ..] | [0x3fff, 0..0x1000, ..] => false,
                _ => s[0] & 0xe000 == 0x2000,
            }
        }
    }
}

type IpPruefung = fn(IpAddr) -> bool;

/// Namensauflösung, die nur erlaubte Ziele herausgibt. Verbunden wird genau dorthin, ein zweites Nachschlagen mit
/// anderem Ergebnis gibt es also nicht.
struct NurErlaubte(IpPruefung);

impl Resolve for NurErlaubte {
    fn resolve(&self, name: Name) -> Resolving {
        let erlaubt = self.0;
        Box::pin(async move {
            let orte = tokio::net::lookup_host((name.as_str(), 0)).await?;
            let orte: Vec<SocketAddr> = orte.filter(|o| erlaubt(o.ip())).collect();
            if orte.is_empty() {
                return Err(Unerlaubt.into());
            }
            Ok(Box::new(orte.into_iter()) as Addrs)
        })
    }
}

/// Steht die IP schon in der Adresse, fragt niemand die Namensauflösung; deshalb hier.
fn adresse_erlaubt(url: &Url, erlaubt: IpPruefung) -> bool {
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && match url.host() {
            Some(Host::Ipv4(ip)) => erlaubt(ip.into()),
            Some(Host::Ipv6(ip)) => erlaubt(ip.into()),
            Some(Host::Domain(_)) => true,
            None => false,
        }
}

fn bauen(b: ClientBuilder) -> Ergebnis<Client> {
    b.user_agent(concat!("SalamiClient/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| {
            Kern::Start {
                grund: e.to_string().into(),
            }
            .into()
        })
}

fn fremd(b: ClientBuilder, erlaubt: IpPruefung) -> Ergebnis<Client> {
    let umleiten = redirect::Policy::custom(move |v| {
        if v.previous().len() > UMLEITUNGEN || !adresse_erlaubt(v.url(), erlaubt) {
            v.error(Unerlaubt)
        } else {
            v.follow()
        }
    });
    // Ein Proxy würde Namen selbst auflösen und die Prüfung umgehen.
    bauen(
        b.no_proxy()
            .dns_resolver(Arc::new(NurErlaubte(erlaubt)))
            .redirect(umleiten),
    )
}

fn netzfehler(url: &str, e: reqwest::Error) -> Fehler {
    let mut grund: Option<&(dyn std::error::Error + 'static)> = Some(&e);
    while let Some(g) = grund {
        if g.is::<Unerlaubt>() {
            return Fehler::AdresseUnerlaubt;
        }
        grund = g.source();
    }
    Kern::Netz {
        adresse: url.into(),
        grund: e.without_url().to_string(),
    }
    .into()
}

fn unlesbar(url: &str) -> Fehler {
    Kern::Antwort {
        adresse: url.into(),
        grund: "unerwarteter Inhalt".into(),
    }
    .into()
}

async fn inhalt(url: &str, mut antwort: Response, hoechstens: usize) -> Ergebnis<Option<Vec<u8>>> {
    let mut daten = vec![];
    while let Some(s) = antwort.chunk().await.map_err(|e| netzfehler(url, e))? {
        if daten.len() + s.len() > hoechstens {
            return Ok(None);
        }
        daten.extend_from_slice(&s);
    }
    Ok(Some(daten))
}

impl Netz {
    pub fn neu(adressen: Adressen) -> Ergebnis<Self> {
        for a in [
            &adressen.dienste,
            &adressen.namen,
            &adressen.sitzung,
            &adressen.texturen,
        ] {
            let sicher = Url::parse(a).is_ok_and(|u| {
                u.scheme() == "https" || u.scheme() == "http" && u.host_str() == Some("127.0.0.1")
            });
            if !sicher {
                return Err(Fehler::eingabe((
                    format!("„{a}“ ist keine sichere Adresse."),
                    format!("“{a}” is not a safe address."),
                )));
            }
        }
        Ok(Self {
            dienste: bauen(Client::builder().redirect(redirect::Policy::none()))?,
            fremd: fremd(Client::builder(), oeffentlich)?,
            adressen,
            frei_ab: Default::default(),
        })
    }

    async fn senden(&self, url: &str, anfrage: RequestBuilder) -> Ergebnis<Vec<u8>> {
        let antwort = anfrage.send().await.map_err(|e| netzfehler(url, e))?;
        let status = antwort.status();
        match status.as_u16() {
            200..=299 => inhalt(url, antwort, JSON_HOECHSTENS)
                .await?
                .ok_or_else(|| unlesbar(url)),
            401 => Err(Kern::AnmeldungAbgelaufen.into()),
            404 => Err(Kern::NichtGefunden {
                adresse: url.into(),
            }
            .into()),
            429 => {
                let kopf = antwort.headers().get("retry-after");
                let sekunden = kopf
                    .and_then(|w| w.to_str().ok()?.trim().parse().ok())
                    .unwrap_or(WARTEN)
                    .clamp(1, 3600);
                Err(Fehler::Gebremst { sekunden })
            }
            408 | 500.. => Err(Kern::Netz {
                adresse: url.into(),
                grund: status.to_string(),
            }
            .into()),
            status => Err(Fehler::Abgelehnt { status }),
        }
    }

    /// Anfrage im Namen des Spielers. Nach einer Bremse fragt der Launcher bis zum Ablauf gar nicht erst: Mojang
    /// sperrt Konten, die trotzdem weitermachen.
    async fn als_spieler(
        &self,
        art: Method,
        weg: &str,
        token: &Geheim,
        dazu: impl FnOnce(RequestBuilder) -> RequestBuilder,
    ) -> Ergebnis<Profil> {
        let frei_ab = *self.frei_ab.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(rest) = frei_ab.and_then(|z| z.checked_duration_since(Instant::now())) {
            return Err(Fehler::Gebremst {
                sekunden: rest.as_secs() + 1,
            });
        }
        let mut kopf = HeaderValue::from_str(&format!("Bearer {}", token.zeigen()))
            .map_err(|_| Kern::KontoUngueltig)?;
        kopf.set_sensitive(true);
        let url = format!("{}/minecraft/profile{weg}", self.adressen.dienste);
        let anfrage = self.dienste.request(art, &url).header(AUTHORIZATION, kopf);
        let antwort = self.senden(&url, dazu(anfrage)).await;
        if let Err(Fehler::Gebremst { sekunden }) = antwort {
            *self.frei_ab.lock().unwrap_or_else(|e| e.into_inner()) =
                Some(Instant::now() + Duration::from_secs(sekunden));
        }
        serde_json::from_slice(&antwort?).map_err(|_| unlesbar(&url))
    }

    async fn holen(&self, url: &str) -> Ergebnis<Vec<u8>> {
        self.senden(url, self.dienste.get(url)).await
    }

    /// Mojang nennt Texturen mit http; geholt wird dieselbe Kennung verschlüsselt.
    async fn textur(&self, url: &str) -> Ergebnis<Vec<u8>> {
        let kennung = Url::parse(url)
            .ok()
            .filter(|u| u.host_str() == Some("textures.minecraft.net"))
            .and_then(|u| Some(u.path().strip_prefix("/texture/")?.to_owned()))
            .filter(|k| !k.is_empty() && k.bytes().all(|b| b.is_ascii_hexdigit()))
            .ok_or_else(|| unlesbar(url))?;
        self.holen(&format!("{}/texture/{kennung}", self.adressen.texturen))
            .await
    }

    async fn von_adresse(&self, adresse: &str) -> Ergebnis<Vec<u8>> {
        // Die Prüfung vor dem ersten Aufruf ist dieselbe wie bei Umleitungen, nur ohne Ausnahme für Tests.
        let url = Url::parse(adresse.trim())
            .ok()
            .filter(|u| adresse_erlaubt(u, oeffentlich))
            .ok_or(Fehler::AdresseUnerlaubt)?;
        let antwort = self
            .fremd
            .get(url.clone())
            .send()
            .await
            .map_err(|e| netzfehler(url.as_str(), e))?;
        if !antwort.status().is_success() {
            return Err(Kern::NichtGefunden {
                adresse: url.into(),
            }
            .into());
        }
        inhalt(url.as_str(), antwort, SKIN_HOECHSTENS)
            .await?
            .ok_or(Fehler::KeinSkin)
    }

    /// Name in richtiger Schreibweise, Skin, Arme
    async fn von_spieler(&self, wer: &str) -> Ergebnis<(String, Vec<u8>, Arme)> {
        let wer = wer.trim();
        let unbekannt = || Fehler::SpielerUnbekannt { name: wer.into() };
        let uuid = match uuid::Uuid::parse_str(wer) {
            Ok(u) => u,
            Err(_) => {
                let gut = (1..=16).contains(&wer.len())
                    && wer.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_');
                if !gut {
                    return Err(unbekannt());
                }
                let a = &self.adressen;
                let erste = format!("{}/users/profiles/minecraft/{wer}", a.namen);
                let zweite = format!("{}/minecraft/profile/lookup/name/{wer}", a.dienste);
                // Die erste Adresse lehnt manchmal grundlos ab.
                let antwort = match self.holen(&erste).await {
                    Err(Fehler::Abgelehnt { .. }) => self.holen(&zweite).await,
                    a => a,
                };
                let daten = match antwort {
                    Err(Fehler::Kern(Kern::NichtGefunden { .. })) => return Err(unbekannt()),
                    d => d?,
                };
                if daten.is_empty() {
                    return Err(unbekannt());
                }
                serde_json::from_slice::<Value>(&daten)
                    .ok()
                    .and_then(|j| j.get("id")?.as_str()?.parse().ok())
                    .ok_or_else(|| unlesbar(&erste))?
            }
        };
        let url = format!(
            "{}/session/minecraft/profile/{}",
            self.adressen.sitzung,
            uuid.simple()
        );
        let daten = self.holen(&url).await?;
        if daten.is_empty() {
            return Err(unbekannt());
        }
        let profil: Value = serde_json::from_slice(&daten).map_err(|_| unlesbar(&url))?;
        let name = profil.get("name").and_then(Value::as_str).unwrap_or(wer);
        let texturen = profil
            .get("properties")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .find(|p| p.get("name").is_some_and(|n| n == "textures"))
            .and_then(|p| STANDARD.decode(p.get("value")?.as_str()?).ok())
            .and_then(|t| serde_json::from_slice::<Value>(&t).ok())
            .ok_or_else(|| unlesbar(&url))?;
        let skin = texturen.pointer("/textures/SKIN");
        let adresse = skin
            .and_then(|s| s.get("url")?.as_str())
            .ok_or_else(|| Fehler::SpielerOhneSkin { name: name.into() })?;
        let arme = skin
            .and_then(|s| s.pointer("/metadata/model")?.as_str())
            .map_or(Arme::Classic, Arme::aus);
        Ok((name.into(), self.textur(adresse).await?, arme))
    }
}

/// Störungen, bei denen der letzte Stand besser ist als eine Meldung
fn nur_gestoert(f: &Fehler) -> bool {
    match f {
        Fehler::Gebremst { .. } => true,
        Fehler::Kern(k) => k.ist_netz(),
        _ => false,
    }
}

impl Skins {
    /// Fügt der Sammlung einen Skin hinzu. Ohne `name` gilt Spieler- oder Dateiname, ohne `arme` das Modell des
    /// Spielers, sonst breite Arme.
    pub async fn hinzufuegen(
        &self,
        quelle: &Skinquelle,
        name: Option<&str>,
        arme: Option<Arme>,
    ) -> Ergebnis<Skin> {
        let (von_quelle, png, modell) = match quelle {
            Skinquelle::Datei(pfad) => {
                let daten = datei::lesen(gewaehlt(pfad)?, SKIN_HOECHSTENS as u64)
                    .map_err(|e| Fehler::datei(pfad, e))?;
                let name = dateiname(&pfad.with_extension(""));
                (name, daten.ok_or(Fehler::KeinSkin)?, Arme::Classic)
            }
            Skinquelle::Adresse(a) => {
                let daten = self.netz.von_adresse(a).await?;
                ("Skin".into(), daten, Arme::Classic)
            }
            Skinquelle::Spieler(wer) => self.netz.von_spieler(wer).await?,
        };
        let kurz: String = von_quelle.chars().take(100).collect();
        self.aufnehmen(name.unwrap_or(&kurz), &png, arme.unwrap_or(modell))
    }

    /// Trägt einen Skin aus der Sammlung.
    pub async fn tragen(&self, token: &Geheim, id: &str) -> Ergebnis<Aussehen> {
        let (png, arme) = self.gesammelt(id)?;
        skin_pruefen(&png)?;
        let teil = Part::bytes(png.clone())
            .file_name("skin.png")
            .mime_str("image/png")
            .expect("fester Wert");
        let form = Form::new().text("variant", arme.wert()).part("file", teil);
        let profil = self
            .netz
            .als_spieler(Method::POST, "/skins", token, |a| a.multipart(form))
            .await?;
        self.uebernehmen(profil, Some(png)).await
    }

    /// Skin eines anderen Spielers als `data:`-Adresse, eine Viertelstunde lang gemerkt. `None`: Standard-Skin
    pub async fn fremder(&self, uuid: uuid::Uuid) -> Ergebnis<(Option<String>, Arme)> {
        // Eins nach dem anderen: Eine Freundesliste fragt sonst nach allen gleichzeitig.
        let mut gemerkt = self.fremde.lock().await;
        if let Some((_, s)) = gemerkt
            .get(&uuid)
            .filter(|(t, _)| t.elapsed() < FREMDE_GELTEN)
        {
            return Ok(s.clone());
        }
        let neu = match self.netz.von_spieler(&uuid.to_string()).await {
            Ok((_, png, arme)) => {
                skin_pruefen(&png)?;
                (Some(als_adresse(&png)), arme)
            }
            Err(Fehler::SpielerOhneSkin { .. }) => (None, Arme::Classic),
            // Lieber der alte Skin als keiner
            Err(f) if nur_gestoert(&f) => match gemerkt.get(&uuid) {
                Some((_, s)) => return Ok(s.clone()),
                None => return Err(f),
            },
            Err(f) => return Err(f),
        };
        if gemerkt.len() >= 300 {
            gemerkt.clear();
        }
        gemerkt.insert(uuid, (Instant::now(), neu.clone()));
        Ok(neu)
    }

    /// Wechselt das Mojang-Cape; `None` nimmt es ab.
    pub async fn cape_waehlen(&self, token: &Geheim, cape: Option<&str>) -> Ergebnis<Aussehen> {
        let art = if cape.is_some() {
            Method::PUT
        } else {
            Method::DELETE
        };
        let profil = self
            .netz
            .als_spieler(art, "/capes/active", token, |a| match cape {
                Some(id) => a
                    .header("content-type", "application/json")
                    .body(json!({ "capeId": id }).to_string()),
                None => a,
            })
            .await?;
        self.uebernehmen(profil, None).await
    }

    /// Skin und Capes des angemeldeten Spielers; ohne Verbindung der letzte bekannte Stand.
    pub async fn aussehen(&self, token: &Geheim, uuid: &str) -> Ergebnis<Aussehen> {
        let profil = self.netz.als_spieler(Method::GET, "", token, |a| a).await;
        match profil {
            Ok(p) => self.uebernehmen(p, None).await,
            Err(f) if nur_gestoert(&f) => {
                let alt = self.aktiv_lesen(uuid)?.ok_or(f)?;
                Ok(Aussehen {
                    veraltet: true,
                    ..gemerktes(&alt)
                })
            }
            Err(f) => Err(f),
        }
    }

    /// Lädt fehlende Bilder und merkt sich den Stand. `getragen` ist das eben hochgeladene Bild.
    async fn uebernehmen(&self, profil: Profil, getragen: Option<Vec<u8>>) -> Ergebnis<Aussehen> {
        let uuid = profil
            .id
            .parse::<uuid::Uuid>()
            .map_err(|_| unlesbar(&self.netz.adressen.dienste))?
            .to_string();
        let gemerkt = self.aktiv_lesen(&uuid)?.unwrap_or_default();
        let alt = gemerktes(&gemerkt);
        let skin = profil.skins.iter().find(|s| s.state == "ACTIVE");
        let mut felder = serde_json::Map::new();
        let mut url = skin.map(|s| &s.url);
        let mut veraltet = false;
        // Eine Textur-Adresse enthält die Prüfsumme des Bildes, gleiche Adresse heißt also gleiches Bild.
        let png = match (skin, getragen) {
            (None, _) => Some(vec![]),
            (Some(_), Some(png)) => Some(png),
            (Some(s), None) if alt.skin.is_some() && gemerkt["url"] == s.url.as_str() => None,
            (Some(s), None) => {
                let png = self.netz.textur(&s.url).await.ok();
                let png = png.filter(|p| skin_pruefen(p).is_ok());
                // Die Änderung selbst hat geklappt: altes Bild behalten, beim nächsten Mal neu laden.
                if png.is_none() {
                    veraltet = true;
                    url = None;
                }
                png
            }
        };
        if let Some(png) = png {
            felder.insert("base64_data".into(), json!(STANDARD.encode(png)));
        }
        let arme = skin.map_or(Arme::Classic, |s| Arme::aus(&s.variant));
        felder.insert("variant".into(), json!(arme.wert()));
        felder.insert("url".into(), json!(url));
        let mut capes = vec![];
        for c in profil.capes.into_iter().take(100) {
            let bekannt = alt.capes.iter().find(|a| a.url == c.url);
            let mut bild = bekannt.and_then(|a| a.bild.clone());
            if bild.is_none() {
                let png = self.netz.textur(&c.url).await.ok();
                bild = png
                    .filter(|p| masse(p).is_some_and(|(b, h)| b <= 2048 && h <= 1024))
                    .map(|p| als_adresse(&p));
            }
            capes.push(Cape {
                id: c.id,
                name: c.alias,
                aktiv: c.state == "ACTIVE",
                bild,
                url: c.url,
            });
        }
        felder.insert("capes".into(), json!(capes));
        self.aktiv_merken(&uuid, felder)?;
        Ok(Aussehen {
            veraltet,
            ..gemerktes(&self.aktiv_lesen(&uuid)?.unwrap_or_default())
        })
    }
}

fn gemerktes(eintrag: &Value) -> Aussehen {
    let text = |n: &str| eintrag.get(n).and_then(Value::as_str).unwrap_or_default();
    Aussehen {
        skin: aus_base64(text("base64_data"))
            .filter(|p| matches!(masse(p), Some((64, 64 | 32))))
            .map(|p| als_adresse(&p)),
        arme: Arme::aus(text("variant")),
        capes: eintrag
            .get("capes")
            .and_then(|c| Deserialize::deserialize(c).ok())
            .unwrap_or_default(),
        veraltet: false,
    }
}

#[cfg(test)]
mod tests;
