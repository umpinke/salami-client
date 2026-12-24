use super::Huelle;
use crate::fehler::{Ergebnis, Fehler};
use crate::geheim::zufall;
use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Key, Nonce};
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use zeroize::Zeroizing;

pub(super) type Schluessel = Zeroizing<[u8; 32]>;

/// AES-256-GCM mit frischer Nonce; `art` ist mit gesichert, damit niemand die Hülle umetikettiert.
pub(super) fn verschliessen(schluessel: &Schluessel, art: &str, klartext: &[u8]) -> Huelle {
    let nonce = zufall::<12>();
    let daten = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(&schluessel[..]))
        .encrypt(
            Nonce::from_slice(&nonce),
            Payload {
                msg: klartext,
                aad: art.as_bytes(),
            },
        )
        .expect("AES-GCM scheitert nur bei riesigen Daten");
    Huelle {
        art: art.into(),
        nonce: Some(STANDARD.encode(nonce)),
        daten: STANDARD.encode(daten),
        ..Default::default()
    }
}

pub(super) fn oeffnen(schluessel: &Schluessel, huelle: &Huelle) -> Ergebnis<Zeroizing<Vec<u8>>> {
    let b64 = |t: &str| STANDARD.decode(t).map_err(|_| Fehler::KontodateiKaputt);
    let nonce = b64(huelle.nonce.as_deref().unwrap_or_default())?;
    roh_oeffnen(
        schluessel,
        &nonce,
        &b64(&huelle.daten)?,
        huelle.art.as_bytes(),
    )
}

pub(super) fn roh_oeffnen(
    schluessel: &Schluessel,
    nonce: &[u8],
    daten: &[u8],
    aad: &[u8],
) -> Ergebnis<Zeroizing<Vec<u8>>> {
    if nonce.len() != 12 {
        return Err(Fehler::KontodateiKaputt);
    }
    Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(&schluessel[..]))
        .decrypt(Nonce::from_slice(nonce), Payload { msg: daten, aad })
        .map(Zeroizing::new)
        .map_err(|_| Fehler::KontodateiKaputt)
}
