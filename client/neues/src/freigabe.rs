//! Darf dieses Konto Testfassungen bekommen? Die Antwort gilt höchstens vier Stunden.

use crate::{frisch, jetzt, offen, Kanal, Netz, ABSTAND};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;
use uuid::Uuid;

const FRIST: Duration = Duration::from_secs(4);

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Freigabe {
    pub beta: bool,
    pub owner: bool,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
struct Gemerkt {
    konto: Uuid,
    #[serde(flatten)]
    freigabe: Freigabe,
    geprueft: i64,
}

pub struct Freigaben {
    netz: Netz,
    /// `None`: es wird nie gefragt
    basis: Option<String>,
    datei: PathBuf,
    letzte: Mutex<Option<Gemerkt>>,
}

impl Freigaben {
    pub fn neu(netz: Netz, basis: Option<String>, datei: PathBuf) -> Self {
        let letzte = std::fs::read(&datei).ok();
        let letzte = letzte.and_then(|d| serde_json::from_slice(&d).ok());
        Self {
            netz,
            basis,
            datei,
            letzte: Mutex::new(letzte),
        }
    }

    /// `None`: nicht bekannt
    pub fn stand(&self, konto: Option<Uuid>) -> Option<Freigabe> {
        let g = (*offen(&self.letzte))?;
        (Some(g.konto) == konto && frisch(g.geprueft, ABSTAND)).then_some(g.freigabe)
    }

    /// Fragt nach. Klappt das nicht, gilt die letzte Antwort, solange sie frisch ist.
    pub async fn holen(&self, konto: Option<Uuid>) -> Option<Freigabe> {
        let (konto_id, basis) = (konto?, self.basis.as_ref()?);
        let url = format!("{basis}/v1/beta/{konto_id}");
        let antwort = self.netz.klein(&url, 4096, FRIST).await;
        match antwort.map(|d| serde_json::from_slice::<Freigabe>(&d)) {
            Ok(Ok(freigabe)) => {
                let g = Gemerkt {
                    konto: konto_id,
                    freigabe,
                    geprueft: jetzt(),
                };
                *offen(&self.letzte) = Some(g);
                let text = serde_json::to_vec(&g).unwrap_or_default();
                if let Err(f) = salami_core::datei::schreiben(&self.datei, &text) {
                    log::debug!("Freigabe nicht gemerkt: {f:?}");
                }
            }
            Ok(Err(e)) => log::debug!("Freigabe: {e}"),
            Err(f) => log::debug!("Freigabe: {f:?}"),
        }
        self.stand(konto)
    }
}

/// Welche Kanäle gelten, der eigene zuerst. Der normale ist immer dabei: Überholt er eine Testfassung, soll sie
/// auch dann weitergehen, wenn im Testkanal nichts Neues steht.
pub fn kanaele(freigabe: Option<Freigabe>, beta_an: bool) -> Vec<Kanal> {
    let f = freigabe.unwrap_or(Freigabe {
        beta: false,
        owner: false,
    });
    let mut l = vec![];
    if f.owner {
        l.push(Kanal::Owner);
    }
    if beta_an && (f.beta || f.owner) {
        l.push(Kanal::Beta);
    }
    l.push(Kanal::Normal);
    l
}

#[cfg(test)]
mod tests {
    use super::*;
    use Kanal::*;

    #[test]
    fn testfassungen_nur_mit_freigabe() {
        let f = |beta, owner| Some(Freigabe { beta, owner });
        for (freigabe, an, soll) in [
            (None, true, vec![Normal]),
            (f(false, false), true, vec![Normal]),
            (f(true, false), false, vec![Normal]),
            (f(true, false), true, vec![Beta, Normal]),
            (f(true, true), false, vec![Owner, Normal]),
            (f(true, true), true, vec![Owner, Beta, Normal]),
        ] {
            assert_eq!(kanaele(freigabe, an), soll, "{freigabe:?} {an}");
        }
    }
}
