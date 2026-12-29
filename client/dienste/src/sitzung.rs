//! Ein Anmeldeweg für alle Dienste: Der Server nennt eine Kennung, der Launcher tritt ihr bei Mojang bei, der
//! Server fragt dort nach. Das Minecraft-Token geht nur an Mojang, und nur für Kennungen mit `salami-` davor.

use crate::fehler::{Code, Ergebnis, Fehler};
use crate::netz::{self, Anfrage, Antwort, Dienst};
use crate::stand::Token;
use crate::{sperren, Innen, Wer};
use reqwest::{Method, RequestBuilder};
use salami_auth::Geheim;
use serde::Deserialize;
use serde_json::json;
use std::sync::Arc;
use std::time::{Duration, Instant};
use uuid::Uuid;

/// So lange gilt ein gescheiterter Versuch für alle, die gleichzeitig warten.
const NOCHMAL_AB: Duration = Duration::from_secs(5);

const ABMELDEN: Duration = Duration::from_secs(10);

/// Das Konto, mit dem der Spieler gerade angemeldet ist
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Aktiv {
    pub uuid: Uuid,
    pub name: String,
    /// Ohne neue Anmeldung bei Microsoft geht nichts mehr, was ein Token braucht.
    pub abgelaufen: bool,
}

/// Verbindung zu den Konten. Beide Aufrufe dürfen blockieren.
pub trait Ausweis: Send + Sync {
    fn aktiv(&self) -> Ergebnis<Option<Aktiv>>;
    /// Name und gültiges Minecraft-Token genau dieses Spielers
    fn beitritt(&self, spieler: Uuid) -> Ergebnis<(String, Geheim)>;
}

/// Eine Anmeldung zur Zeit je Spieler und Dienst
#[derive(Default)]
pub(crate) struct Tor {
    zuletzt: Option<(Instant, Fehler)>,
}

/// Nur solche Kennungen werden bei Mojang bestätigt; sonst könnte ein Server den Launcher auf einen fremden
/// Minecraft-Server schicken.
pub(crate) fn kennung_erlaubt(id: &str) -> bool {
    id.strip_prefix("salami-").is_some_and(|r| {
        (32..=64).contains(&r.len()) && r.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
    })
}

impl Innen {
    /// Schickt mit Sitzung; bei 401 genau ein neuer Versuch mit frischer Anmeldung.
    pub(crate) async fn mit_sitzung(
        &self,
        wer: &Wer,
        dienst: Dienst,
        hoechstens: usize,
        voll_bei: Option<u16>,
        bauen: impl Fn(&Geheim) -> RequestBuilder,
    ) -> Ergebnis<Antwort> {
        let token = self.sitzung(wer, dienst, None).await?;
        let mut a = netz::schicken(bauen(&token).token(&token), hoechstens).await?;
        if netz::abgemeldet(&a) {
            let neu = self.sitzung(wer, dienst, Some(&token)).await?;
            a = netz::schicken(bauen(&neu).token(&neu), hoechstens).await?;
        }
        netz::pruefen(a, voll_bei)
    }

    /// Token für diesen Spieler. `verbraucht`: das, mit dem gerade ein 401 kam.
    pub(crate) async fn sitzung(
        &self,
        wer: &Wer,
        dienst: Dienst,
        verbraucht: Option<&Geheim>,
    ) -> Ergebnis<Geheim> {
        let da = |i: &Self| {
            if dienst == Dienst::Pruefen {
                let t = sperren(&i.pruefer).get(&wer.uuid).cloned();
                return t.filter(|t| Some(t) != verbraucht);
            }
            let t = sperren(&i.token);
            let t = t.get(&wer.uuid)?;
            let t = match dienst {
                Dienst::App => t.app.clone(),
                _ => t.capes.clone(),
            };
            t.filter(|t| Some(t) != verbraucht)
        };
        if let Some(t) = da(self) {
            return Ok(t);
        }
        let tor = sperren(&self.tore)
            .entry((wer.uuid, dienst))
            .or_default()
            .clone();
        let mut tor = tor.lock().await;
        // Während des Wartens kann ein anderer fertig geworden sein.
        if let Some(t) = da(self) {
            return Ok(t);
        }
        if let Some((_, f)) = tor
            .zuletzt
            .as_ref()
            .filter(|(w, _)| w.elapsed() < NOCHMAL_AB)
        {
            return Err(f.clone());
        }
        match self.anmelden(wer, dienst).await {
            Ok(t) => {
                tor.zuletzt = None;
                self.token_merken(wer.uuid, dienst, Some(t.clone())).await;
                Ok(t)
            }
            Err(f) => {
                if !f.ist_abbruch() {
                    tor.zuletzt = Some((Instant::now(), f.clone()));
                }
                Err(f)
            }
        }
    }

    async fn anmelden(&self, wer: &Wer, dienst: Dienst) -> Ergebnis<Geheim> {
        #[derive(Deserialize)]
        struct Sitzung {
            token: String,
            uuid: Uuid,
        }
        let install = sperren(&self.schalter).install_id;
        let a = self
            .bestaetigt(wer, dienst, |name, kennung| {
                let mut inhalt = json!({ "name": name, "serverId": kennung });
                let weg = match dienst {
                    Dienst::App => {
                        inhalt["installId"] = json!(install);
                        "/v1/auth/launcher"
                    }
                    Dienst::Pruefen => "/v1/review/session",
                    _ => "/v1/friends/session",
                };
                self.netz.an(Method::POST, dienst, weg).inhalt(&inhalt)
            })
            .await?;
        let s: Sitzung = netz::auslesen(&netz::pruefen(a, None)?)?;
        let token = Geheim::neu(s.token);
        let t = token.offenlegen();
        if s.uuid != wer.uuid
            || t.is_empty()
            || t.len() > 500
            || !t.bytes().all(|b| b.is_ascii_graphic())
        {
            return Err(
                Fehler::from(Code::DienstWeg).technisch("Anmeldung für einen anderen Spieler")
            );
        }
        Ok(token)
    }

    /// Tritt bei Mojang bei und schickt dann die Anfrage, die `bauen` aus Name und Kennung macht.
    pub(crate) async fn bestaetigt(
        &self,
        wer: &Wer,
        dienst: Dienst,
        bauen: impl FnOnce(&str, &str) -> RequestBuilder,
    ) -> Ergebnis<Antwort> {
        #[derive(Deserialize)]
        struct Aufgabe {
            #[serde(rename = "serverId")]
            kennung: String,
        }
        // Zuerst das Token: Ist die Anmeldung abgelaufen, muss der Server gar nichts davon wissen.
        let (ausweis, id) = (self.ausweis.clone(), wer.uuid);
        let abgelaufen = |f: Fehler| {
            if f.ist(Code::NeuanmeldungNoetig) {
                self.konto_abgelaufen(wer);
            }
            f
        };
        let (name, mc) = crate::blockierend(move || ausweis.beitritt(id))
            .await
            .map_err(abgelaufen)?;
        let r = self.netz.an(Method::POST, dienst, "/v1/auth/challenge");
        let Aufgabe { kennung } = netz::holen(r.inhalt(&json!({}))).await?;
        if !kennung_erlaubt(&kennung) {
            return Err(Fehler::from(Code::DienstWeg).technisch("Unerlaubte Kennung zum Beitreten"));
        }
        let beitritt = self.netz.beitreten().inhalt(&json!({
            "accessToken": mc.offenlegen(),
            "selectedProfile": id.simple().to_string(),
            "serverId": kennung,
        }));
        beigetreten(netz::schicken(beitritt, 64 << 10).await?).map_err(abgelaufen)?;
        netz::schicken(bauen(&name, &kennung), netz::JSON_HOECHSTENS).await
    }

    pub(crate) async fn token_merken(&self, spieler: Uuid, dienst: Dienst, token: Option<Geheim>) {
        if dienst == Dienst::Pruefen {
            // Nur bis zum Beenden: Mit diesem Token entscheidet man über fremde Capes.
            let mut alle = sperren(&self.pruefer);
            match token {
                Some(t) => alle.insert(spieler, t),
                None => alle.remove(&spieler),
            };
            return;
        }
        {
            let mut alle = sperren(&self.token);
            let t: &mut Token = alle.entry(spieler).or_default();
            match dienst {
                Dienst::App => t.app = token,
                _ => t.capes = token,
            }
        }
        self.token_sichern().await;
    }

    /// Vergisst die Sitzungen dieses Spielers und meldet sie ab. Ohne Netz bleibt es beim Vergessen.
    pub(crate) async fn sitzungen_beenden(self: &Arc<Self>, spieler: Uuid) {
        sperren(&self.pruefer).remove(&spieler);
        let t = sperren(&self.token).remove(&spieler).unwrap_or_default();
        self.token_sichern().await;
        let wege = [
            (Dienst::Capes, "/v1/friends/session", t.capes),
            (Dienst::App, "/v1/auth/launcher", t.app),
        ];
        for (dienst, weg, token) in wege {
            let Some(token) = token else { continue };
            let r = self.netz.an(Method::DELETE, dienst, weg).token(&token);
            let r = r.timeout(ABMELDEN);
            tokio::spawn(async move {
                let r = netz::schicken(r, netz::JSON_HOECHSTENS).await;
                if let Err(f) = r.and_then(|a| netz::pruefen(a, None)) {
                    log::info!("Sitzung nicht abgemeldet: {}", f.code());
                }
            });
        }
    }

    pub(crate) async fn token_sichern(&self) {
        // Erst sperren, dann abschreiben: So überholt kein älterer Stand einen neueren.
        let _reihe = self.token_schreiben.lock().await;
        if !self.token_lesbar {
            return;
        }
        let alle = sperren(&self.token).clone();
        let ablage = self.ablage.clone();
        let r = crate::blockierend(move || ablage.token_schreiben(&alle)).await;
        if let Err(f) = r {
            // Dann gilt es bis zum Beenden und wird beim nächsten Start neu geholt.
            log::warn!("Sitzung nicht gespeichert: {}", f.code());
        }
    }
}

fn beigetreten(a: Antwort) -> Ergebnis<()> {
    if a.status.is_success() {
        return Ok(());
    }
    let art = serde_json::from_slice::<serde_json::Value>(&a.inhalt)
        .ok()
        .and_then(|v| Some(v.get("error")?.as_str()?.to_owned()))
        .unwrap_or_default();
    Err(match a.status.as_u16() {
        401 => Code::NeuanmeldungNoetig.into(),
        403 if art.is_empty() || art == "ForbiddenOperationException" => {
            Code::NeuanmeldungNoetig.into()
        }
        // Kinderkonto ohne Mehrspieler oder bei Mojang gesperrt
        403 => Fehler::mit(
            Code::NichtErlaubt,
            [
                "Mojang lässt dieses Konto nicht online spielen.",
                "Prüfe auf minecraft.net, ob der Mehrspielermodus erlaubt ist.",
                "Mojang does not let this account play online.",
                "Check on minecraft.net whether multiplayer is allowed.",
            ],
        ),
        429 => Code::ZuVieleAnfragen.into(),
        s => Fehler::from(Code::DienstWeg).technisch(format!("Mojang antwortet mit Status {s}")),
    })
}

pub(crate) type Tore = std::collections::HashMap<(Uuid, Dienst), Arc<tokio::sync::Mutex<Tor>>>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nur_salami_kennungen() {
        let gut = format!("salami-{}", "0a".repeat(16));
        assert!(kennung_erlaubt(&gut));
        assert!(kennung_erlaubt(&format!("salami-{}", "f".repeat(64))));
        for schlecht in [
            String::new(),
            "0a".repeat(16),
            format!("salami-{}", "0a".repeat(15)),
            format!("salami-{}", "f".repeat(65)),
            format!("salami-{}", "0A".repeat(16)),
            format!("{gut} "),
            format!("-{}", "0a".repeat(20)),
        ] {
            assert!(!kennung_erlaubt(&schlecht), "{schlecht}");
        }
    }
}
