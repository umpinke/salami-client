use crate::{Ergebnis, Fehler};
use std::fmt;
use std::time::{SystemTime, UNIX_EPOCH};

/// Zeichenkette, die in keiner Ausgabe auftauchen darf.
#[derive(Clone)]
pub struct Geheim(String);

impl Geheim {
    pub fn neu(wert: impl Into<String>) -> Self {
        Self(wert.into())
    }
    pub fn zeigen(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for Geheim {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("***")
    }
}

/// Angemeldetes Konto, wie es die Anmeldung liefert.
#[derive(Clone, Debug)]
pub struct Konto {
    name: String,
    uuid: String,
    token: Geheim,
    /// Unix-Sekunden
    ablauf: i64,
    bestaetigung: Bestaetigung,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Bestaetigung {
    Frisch,
    /// Gespeichertes echtes Konto, das sich gerade nicht erneuern lässt.
    OfflineZuletztBestaetigt,
}

impl Konto {
    /// Frisch bestätigtes Konto. `uuid` mit oder ohne Striche, `ablauf` in Unix-Sekunden.
    /// Ist der Token abgelaufen, startet damit kein Spiel.
    pub fn neu(name: &str, uuid: &str, token: &str, ablauf: i64) -> Ergebnis<Self> {
        Self::pruefen_und_bauen(name, uuid, token, ablauf, Bestaetigung::Frisch)
    }

    /// Gespeichertes Konto, das früher bestätigt wurde und wegen Störung oder fehlendem Internet
    /// nicht erneuert werden konnte. Nur hiermit darf der Token abgelaufen sein; die Kontodaten
    /// müssen genauso vollständig sein wie sonst.
    pub fn offline_zuletzt_bestaetigt(
        name: &str,
        uuid: &str,
        token: &str,
        ablauf: i64,
    ) -> Ergebnis<Self> {
        Self::pruefen_und_bauen(
            name,
            uuid,
            token,
            ablauf,
            Bestaetigung::OfflineZuletztBestaetigt,
        )
    }

    fn pruefen_und_bauen(
        name: &str,
        uuid: &str,
        token: &str,
        ablauf: i64,
        bestaetigung: Bestaetigung,
    ) -> Ergebnis<Self> {
        let uuid = uuid.replace('-', "").to_ascii_lowercase();
        let name_ok = (1..=16).contains(&name.len())
            && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_');
        let uuid_ok = uuid.len() == 32 && uuid.bytes().all(|b| b.is_ascii_hexdigit());
        // Echte Zugangstoken sind JWTs; so fällt auch ein Platzhalter wie „0“ auf.
        let token_ok = token.len() >= 64
            && token.split('.').count() == 3
            && token
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b".-_=".contains(&b));
        if !(name_ok && uuid_ok && token_ok) {
            return Err(Fehler::KontoUngueltig);
        }
        Ok(Self {
            name: name.into(),
            uuid,
            token: Geheim::neu(token),
            ablauf,
            bestaetigung,
        })
    }

    /// Nur für Testläufe ohne Anmeldung; landet nie in einem Release.
    #[cfg(feature = "testkonto")]
    pub fn test() -> Self {
        Self {
            name: "SalamiTest".into(),
            uuid: "5a1a3100c0de3b1d9a1a5a1a3100bee5".into(),
            token: Geheim::neu("testkonto-token-nicht-echt"),
            ablauf: i64::MAX,
            bestaetigung: Bestaetigung::Frisch,
        }
    }

    pub fn name(&self) -> &str {
        &self.name
    }
    pub fn uuid(&self) -> &str {
        &self.uuid
    }
    pub fn token(&self) -> &Geheim {
        &self.token
    }

    pub fn abgelaufen(&self) -> bool {
        let jetzt = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_secs() as i64);
        self.ablauf <= jetzt
    }

    pub(crate) fn pruefen(&self) -> Ergebnis<()> {
        if self.abgelaufen() && self.bestaetigung == Bestaetigung::Frisch {
            return Err(Fehler::AnmeldungAbgelaufen);
        }
        Ok(())
    }
}

#[cfg(test)]
pub(crate) fn beispiel() -> Konto {
    let token = format!("eyJh.{}.sig", "a".repeat(80));
    Konto::neu("Alex", &"ab".repeat(16), &token, i64::MAX).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_nie_in_debug() {
        let k = beispiel();
        let text = format!("{k:?}");
        assert!(text.contains("***") && !text.contains(k.token().zeigen()));
    }

    #[test]
    fn platzhalter_und_abgelaufenes_konto_abgelehnt() {
        let uuid = "ab".repeat(16);
        assert!(Konto::neu("Alex", &uuid, "0", i64::MAX).is_err());
        assert!(Konto::neu("", &uuid, beispiel().token().zeigen(), i64::MAX).is_err());
        let alt = Konto::neu("Alex", &uuid, beispiel().token().zeigen(), 5).unwrap();
        assert!(matches!(alt.pruefen(), Err(Fehler::AnmeldungAbgelaufen)));
    }

    #[test]
    fn abgelaufen_nur_ausdruecklich_offline() {
        let uuid = "ab".repeat(16);
        let token = beispiel().token().zeigen().to_owned();
        let k = Konto::offline_zuletzt_bestaetigt("Alex", &uuid, &token, 5).unwrap();
        assert!(k.abgelaufen() && k.pruefen().is_ok());
        // Ohne echtes gespeichertes Konto geht auch dieser Weg nicht.
        assert!(Konto::offline_zuletzt_bestaetigt("Alex", &uuid, "", 5).is_err());
        assert!(Konto::offline_zuletzt_bestaetigt("Alex", &uuid, "0", 5).is_err());
        assert!(Konto::offline_zuletzt_bestaetigt("Alex", "", &token, 5).is_err());
    }
}
