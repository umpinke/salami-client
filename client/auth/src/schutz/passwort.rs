use super::aes::{self, Schluessel};
use super::{Huelle, Schutz};
use crate::fehler::{Ergebnis, Fehler};
use crate::geheim::{zufall, Geheim};
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use sha2::Sha256;
use std::sync::Mutex;
use zeroize::Zeroizing;

pub(crate) const ART: &str = "passwort";
pub(crate) const RUNDEN: u32 = 600_000;
/// Eine manipulierte Datei soll den Launcher nicht minutenlang rechnen lassen.
pub(crate) const RUNDEN_MAX: u32 = 10_000_000;

pub(crate) fn ableiten(passwort: &Geheim, salz: &[u8], runden: u32) -> Schluessel {
    let mut schluessel = Zeroizing::new([0u8; 32]);
    pbkdf2::pbkdf2_hmac::<Sha256>(
        passwort.offenlegen().as_bytes(),
        salz,
        runden,
        &mut schluessel[..],
    );
    schluessel
}

pub(crate) fn oeffnen_mit_schluessel(
    schluessel: &Schluessel,
    nonce: &[u8],
    daten: &[u8],
) -> Ergebnis<Zeroizing<Vec<u8>>> {
    aes::roh_oeffnen(schluessel, nonce, daten, b"").map_err(|_| Fehler::PasswortFalsch)
}

/// Für die alte Hülle, die keine Art mit sichert
pub(crate) fn ohne_art_verschliessen(schluessel: &Schluessel, klartext: &[u8]) -> Huelle {
    aes::verschliessen(schluessel, "", klartext)
}

/// Für die Stick-Version: AES-256-GCM, Schlüssel aus dem Passwort per PBKDF2-HMAC-SHA256.
pub struct Passwortschutz {
    passwort: Geheim,
    /// Abgeleiteter Schlüssel samt Salz und Runden; das Ableiten dauert absichtlich lange.
    abgeleitet: Mutex<Option<(Vec<u8>, u32, Schluessel)>>,
}

impl Passwortschutz {
    pub fn neu(passwort: Geheim) -> Ergebnis<Self> {
        if passwort.offenlegen().is_empty() {
            return Err(Fehler::PasswortNoetig);
        }
        Ok(Self {
            passwort,
            abgeleitet: Mutex::new(None),
        })
    }
}

impl Schutz for Passwortschutz {
    fn verschliessen(&self, klartext: &[u8]) -> Ergebnis<Huelle> {
        let mut abgeleitet = crate::sperren(&self.abgeleitet);
        let (salz, runden, schluessel) = abgeleitet.get_or_insert_with(|| {
            let salz = zufall::<16>().to_vec();
            let schluessel = ableiten(&self.passwort, &salz, RUNDEN);
            (salz, RUNDEN, schluessel)
        });
        let mut huelle = aes::verschliessen(schluessel, ART, klartext);
        huelle.runden = Some(*runden);
        huelle.salz = Some(STANDARD.encode(salz));
        Ok(huelle)
    }

    fn oeffnen(&self, huelle: &Huelle) -> Ergebnis<Zeroizing<Vec<u8>>> {
        let (Some(runden), Some(salz)) = (huelle.runden, huelle.salz.as_deref()) else {
            return Err(Fehler::KontodateiKaputt);
        };
        let salz = STANDARD
            .decode(salz)
            .map_err(|_| Fehler::KontodateiKaputt)?;
        if huelle.art != ART || !(RUNDEN..=RUNDEN_MAX).contains(&runden) {
            return Err(Fehler::KontodateiKaputt);
        }
        let mut abgeleitet = crate::sperren(&self.abgeleitet);
        let schluessel = match &*abgeleitet {
            Some((s, r, k)) if *s == salz && *r == runden => k.clone(),
            _ => ableiten(&self.passwort, &salz, runden),
        };
        // Falsches Passwort und beschädigte Daten sind nicht zu unterscheiden: nie beiseitelegen.
        let klartext = aes::oeffnen(&schluessel, huelle).map_err(|_| Fehler::PasswortFalsch)?;
        *abgeleitet = Some((salz, runden, schluessel));
        Ok(klartext)
    }
}
