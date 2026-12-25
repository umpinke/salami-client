//! Liest die `accounts.json` des alten Launchers. Die Datei wird nie verändert.

use crate::ablage;
use crate::fehler::{Ergebnis, Fehler};
use crate::geheim::Geheim;
use crate::jetzt;
use crate::kette::name_gueltig;
use crate::schutz::{ableiten, oeffnen_mit_schluessel, RUNDEN_MAX};
use base64::engine::general_purpose::{STANDARD, STANDARD_NO_PAD};
use base64::Engine;
use serde::Deserialize;
use serde_json::Value;
use std::path::PathBuf;
use time::format_description::well_known::Rfc3339;
use time::OffsetDateTime;
use uuid::Uuid;
use zeroize::Zeroizing;

/// Wo die alte Datei liegt und womit sie sich öffnen lässt.
#[derive(Clone, Debug)]
pub struct AlteQuelle {
    pub pfad: PathBuf,
    /// Feste Zusatzentropie der alten Windows-Hülle; wird von außen gesetzt.
    pub dpapi_zusatz: Option<Vec<u8>>,
    pub stick_passwort: Option<Geheim>,
}

pub(crate) struct AltesKonto {
    pub id: Uuid,
    pub name: String,
    pub aktiv: bool,
    pub token: Option<(Geheim, i64)>,
}

#[derive(Deserialize)]
struct Datei {
    #[serde(default)]
    accounts: Vec<Value>,
}

/// Das Erneuerungs-Token gehört zur alten Kennung und wird deshalb gar nicht erst eingelesen.
#[derive(Deserialize)]
struct Eintrag {
    id: Uuid,
    username: String,
    #[serde(default)]
    active: bool,
    #[serde(default)]
    access_token: Option<String>,
    #[serde(default)]
    mc_access_token_expires: Option<Value>,
}

pub(crate) const STICK: &str = "salami-stick-v1";

#[derive(Deserialize)]
pub(crate) struct AlteHuelle {
    format: String,
    data: String,
    #[serde(default)]
    rounds: u32,
    #[serde(default)]
    salt: String,
    #[serde(default)]
    nonce: String,
}

/// `None`, wenn es keine alte Datei gibt. Einzelne kaputte Einträge werden übersprungen.
pub(crate) fn lesen(quelle: &AlteQuelle) -> Ergebnis<Option<Vec<AltesKonto>>> {
    let Some(bytes) = ablage::lesen(&quelle.pfad)? else {
        return Ok(None);
    };
    let klartext = klartext(bytes, quelle)?;
    let datei: Datei = serde_json::from_slice(&klartext).map_err(|_| Fehler::KontodateiKaputt)?;
    Ok(Some(
        datei
            .accounts
            .into_iter()
            .filter_map(|v| serde_json::from_value::<Eintrag>(v).ok())
            .filter(|e| name_gueltig(&e.username))
            .map(|e| {
                let ablauf = e.mc_access_token_expires.as_ref().and_then(zeit);
                AltesKonto {
                    id: e.id,
                    name: e.username,
                    aktiv: e.active,
                    token: e
                        .access_token
                        .filter(|t| !t.is_empty())
                        .map(Geheim::neu)
                        .zip(ablauf)
                        .filter(|(_, a)| *a > jetzt()),
                }
            })
            .collect(),
    ))
}

/// Inhalt einer anderen Datei des alten Launchers mit derselben Hülle, z. B. die Kopplung der Handy-App.
/// `None`, wenn es sie nicht gibt. Wie bei den Konten wird sie nie verändert.
pub fn alte_datei_lesen(quelle: &AlteQuelle) -> Ergebnis<Option<Zeroizing<Vec<u8>>>> {
    ablage::lesen(&quelle.pfad)?
        .map(|bytes| klartext(bytes, quelle))
        .transpose()
}

/// Ohne Hülle ist es schon Klartext.
fn klartext(bytes: Zeroizing<Vec<u8>>, quelle: &AlteQuelle) -> Ergebnis<Zeroizing<Vec<u8>>> {
    match serde_json::from_slice::<AlteHuelle>(&bytes) {
        Ok(h) => oeffnen(&h, quelle),
        Err(_) => Ok(bytes),
    }
}

pub(crate) fn stick_oeffnen(h: &AlteHuelle, passwort: &Geheim) -> Ergebnis<Zeroizing<Vec<u8>>> {
    let roh = |t: &str| base64(t).map_err(|_| Fehler::KontodateiKaputt);
    if !(1..=RUNDEN_MAX).contains(&h.rounds) {
        return Err(Fehler::KontodateiKaputt);
    }
    let (nonce, salz, daten) = (roh(&h.nonce)?, roh(&h.salt)?, roh(&h.data)?);
    oeffnen_mit_schluessel(&ableiten(passwort, &salz, h.rounds), &nonce, &daten)
}

fn oeffnen(huelle: &AlteHuelle, quelle: &AlteQuelle) -> Ergebnis<Zeroizing<Vec<u8>>> {
    match huelle.format.as_str() {
        STICK => {
            let passwort = quelle.stick_passwort.as_ref();
            stick_oeffnen(huelle, passwort.ok_or(Fehler::PasswortNoetig)?)
        }
        "salami-dpapi-v1" => {
            #[cfg(windows)]
            if let Some(zusatz) = &quelle.dpapi_zusatz {
                let daten = base64(&huelle.data).map_err(|_| Fehler::KontodateiKaputt)?;
                return crate::schutz::dpapi::oeffnen(&daten, zusatz)
                    .map_err(|_| Fehler::AlteDateiGeschuetzt);
            }
            Err(Fehler::AlteDateiGeschuetzt)
        }
        _ => Err(Fehler::KontodateiKaputt),
    }
}

fn base64(text: &str) -> Result<Vec<u8>, base64::DecodeError> {
    STANDARD_NO_PAD
        .decode(text)
        .or_else(|_| STANDARD.decode(text))
}

/// RFC 3339 oder Unix-Zeit in Sekunden oder Millisekunden.
fn zeit(wert: &Value) -> Option<i64> {
    match wert {
        Value::String(t) => OffsetDateTime::parse(t, &Rfc3339)
            .ok()
            .map(OffsetDateTime::unix_timestamp),
        Value::Number(n) => n
            .as_i64()
            .map(|n| if n > 100_000_000_000 { n / 1000 } else { n }),
        _ => None,
    }
}
