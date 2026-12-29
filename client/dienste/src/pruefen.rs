//! Eingereichte Capes annehmen oder ablehnen. Das dürfen nur Konten, die auf dem Server als Prüfer stehen; er
//! prüft das bei jeder Anfrage, der Launcher fragt nur, ob er den Bereich zeigen soll.

use crate::capebild::{bild_id_erlaubt, Capebild};
use crate::fehler::{Code, Ergebnis, Fehler};
use crate::netz::{self, Anfrage, Dienst, JSON_HOECHSTENS};
use crate::{sauber, Salami, Wer};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const HOECHSTENS: usize = 500;
const BILD: usize = 4 << 20;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Wartend {
    pub bild: String,
    /// Wer es eingereicht hat; `None`: unbekannt
    pub von: Option<String>,
    pub seit: i64,
}

#[derive(Deserialize)]
struct Roh {
    id: String,
    #[serde(rename = "submittedName")]
    von: Option<String>,
    #[serde(rename = "submittedAt")]
    seit: String,
}

impl Salami {
    /// Was auf eine Entscheidung wartet, älteste zuerst. `None`: Dieses Konto prüft nicht.
    pub async fn pruefliste(&self) -> Ergebnis<Option<Vec<Wartend>>> {
        #[derive(Deserialize)]
        struct Darf {
            #[serde(default)]
            reviewer: bool,
        }
        #[derive(Deserialize)]
        struct Liste {
            capes: Vec<Value>,
        }
        let i = &self.0;
        let Ok(wer) = i.wer() else { return Ok(None) };
        let arbeit = async {
            // Diese Frage kommt ohne Anmeldung aus; Mojang hört also nur von Prüfern.
            let weg = format!("/v1/beta/{}", wer.uuid);
            let darf: Darf = netz::holen(i.netz.an(Method::GET, Dienst::Capes, &weg)).await?;
            if !darf.reviewer {
                return Ok(None);
            }
            let a = i.mit_sitzung(&wer, Dienst::Pruefen, JSON_HOECHSTENS, None, |_| {
                let weg = "/v1/admin/capes?status=pending";
                i.netz.an(Method::GET, Dienst::Pruefen, weg)
            });
            let l: Liste = netz::auslesen(&a.await?)?;
            let l = l.capes.into_iter().filter_map(|c| Roh::deserialize(c).ok());
            let mut l: Vec<_> = l
                .filter(|c| bild_id_erlaubt(&c.id))
                .map(|c| Wartend {
                    bild: c.id,
                    von: c.von.map(|n| sauber(&n, 16)).filter(|n| !n.is_empty()),
                    seit: crate::zeit(&c.seit).unwrap_or(0),
                })
                .collect();
            l.sort_by_key(|c| c.seit);
            l.truncate(HOECHSTENS);
            Ok(Some(l))
        };
        i.fuer(&wer, arbeit).await
    }

    /// Bild eines wartenden Capes. Es bleibt nicht auf der Platte: Vielleicht wird es ja abgelehnt.
    pub async fn pruefbild(&self, bild: &str) -> Ergebnis<Vec<u8>> {
        if !bild_id_erlaubt(bild) {
            return Err(Code::GibtEsNicht.into());
        }
        let i = &self.0;
        let wer = i.wer()?;
        let weg = format!("/v1/admin/img/{bild}.png");
        let holen = i.mit_sitzung(&wer, Dienst::Pruefen, BILD, None, |_| {
            i.netz.an(Method::GET, Dienst::Pruefen, &weg)
        });
        let png = i.fuer(&wer, holen).await?.inhalt;
        match Capebild::lesen(&png).is_ok_and(|b| b.id() == bild) {
            true => Ok(png),
            false => Err(Fehler::from(Code::DienstWeg).technisch("Bild passt nicht zu seiner ID")),
        }
    }

    pub async fn cape_annehmen(&self, bild: &str) -> Ergebnis<()> {
        self.entscheiden(&self.0.wer()?, bild, "approve", json!({}))
            .await
    }

    /// Den Grund liest, wer das Cape eingereicht hat.
    pub async fn cape_ablehnen(&self, bild: &str, grund: &str) -> Ergebnis<()> {
        let grund = sauber(grund.trim(), 200);
        self.entscheiden(&self.0.wer()?, bild, "reject", json!({ "reason": grund }))
            .await
    }

    async fn entscheiden(&self, wer: &Wer, bild: &str, was: &str, inhalt: Value) -> Ergebnis<()> {
        if !bild_id_erlaubt(bild) {
            return Err(Code::GibtEsNicht.into());
        }
        let i = &self.0;
        // Hat inzwischen jemand anders entschieden, gilt das.
        let weg = format!("/v1/admin/capes/{bild}/{was}?if=pending");
        let arbeit = i.mit_sitzung(wer, Dienst::Pruefen, JSON_HOECHSTENS, None, |_| {
            i.netz
                .an(Method::POST, Dienst::Pruefen, &weg)
                .inhalt(&inhalt)
        });
        let r = i.fuer(wer, arbeit).await;
        r.map(drop).map_err(|f| {
            f.genauer(
                Code::SchonErledigt,
                [
                    "Darüber hat schon jemand anders entschieden.",
                    "Die Liste ist jetzt wieder aktuell.",
                    "Someone else has already decided on this one.",
                    "The list is up to date again.",
                ],
            )
        })
    }
}
