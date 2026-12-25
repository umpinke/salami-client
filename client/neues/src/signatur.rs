//! Beide Unterschriften: minisign für den Launcher, Ed25519 für die Mod-Liste.

use crate::{version, Fehler};
use base64::{engine::general_purpose::STANDARD, Engine};
use minisign_verify::{PublicKey, Signature};
use ring::signature::{UnparsedPublicKey, ED25519};
use semver::Version;

fn falsch(grund: impl ToString) -> Fehler {
    Fehler::Signatur {
        grund: grund.to_string(),
    }
}

fn text(base64: &str) -> Result<String, Fehler> {
    let bytes = STANDARD.decode(base64.trim()).map_err(falsch)?;
    String::from_utf8(bytes).map_err(falsch)
}

/// Prüft Paket und Version. Die Angaben im Netz sind selbst nicht unterschrieben: Ohne die Version im
/// unterschriebenen Kommentar könnte jemand ein altes, echtes Paket als neu ausgeben.
pub fn paket(
    daten: &[u8],
    signatur: &str,
    schluessel: &str,
    genannt: &Version,
) -> Result<(), Fehler> {
    let schluessel = PublicKey::decode(&text(schluessel)?).map_err(falsch)?;
    let s = Signature::decode(&text(signatur)?).map_err(falsch)?;
    schluessel.verify(daten, &s, true).map_err(falsch)?;
    // Erst jetzt ist der Kommentar glaubwürdig.
    match unterschriebene_version(s.trusted_comment()) {
        Some(v) if v == *genannt => Ok(()),
        Some(v) => Err(falsch(format!("unterschrieben ist {v}, nicht {genannt}"))),
        None => Err(falsch("die Unterschrift nennt keine Version")),
    }
}

/// `version:2.1.6`, sonst aus dem Dateinamen, den unsere Veröffentlichung unterschreibt:
/// `file:Salami-Client_2.1.6_Linux.AppImage`
fn unterschriebene_version(kommentar: &str) -> Option<Version> {
    let feld = |name| kommentar.split('\t').find_map(|f| f.strip_prefix(name));
    if let Some(v) = feld("version:") {
        return version(v);
    }
    let rest = feld("file:")?.strip_prefix("Salami-Client_")?;
    version(rest.split_once('_')?.0)
}

/// Unterschrieben ist `salami-mod-manifest-v1`, ein Zeilenumbruch und der Inhalt.
pub fn modliste(inhalt: &str, signatur: &str, schluessel: &str) -> Result<(), Fehler> {
    let schluessel = STANDARD.decode(schluessel).map_err(falsch)?;
    let signatur = STANDARD.decode(signatur.trim()).map_err(falsch)?;
    let daten = format!("salami-mod-manifest-v1\n{inhalt}");
    UnparsedPublicKey::new(&ED25519, schluessel)
        .verify(daten.as_bytes(), &signatur)
        .map_err(|_| falsch("Mod-Liste"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eingebaute_schluessel_sind_lesbar() {
        PublicKey::decode(&text(crate::UPDATE_SCHLUESSEL).unwrap()).unwrap();
        assert_eq!(STANDARD.decode(crate::MOD_SCHLUESSEL).unwrap().len(), 32);
    }

    #[test]
    fn version_aus_dem_kommentar() {
        for (kommentar, soll) in [
            (
                "timestamp:1\tfile:Salami-Client_2.1.6_x64-setup.exe",
                Some("2.1.6"),
            ),
            (
                "timestamp:1\tfile:Salami-Client_2.1.7-beta.1_macOS-Intel.app.tar.gz",
                Some("2.1.7-beta.1"),
            ),
            (
                "timestamp:1\tfile:Salami-Client_2.1.6_Linux.deb\tversion:2.1.7",
                Some("2.1.7"),
            ),
            (
                "timestamp:1\tfile:Salami-Client_2.1.6_Linux.deb\tversion:x",
                None,
            ),
            ("timestamp:1\tfile:Anderes_2.1.6_Linux.deb", None),
            ("timestamp:1", None),
        ] {
            let v = unterschriebene_version(kommentar);
            assert_eq!(v.map(|v| v.to_string()).as_deref(), soll, "{kommentar}");
        }
    }

    #[test]
    fn muell_ist_nie_gueltig() {
        let v = Version::new(1, 0, 0);
        for s in ["", "x", "AAAA", crate::UPDATE_SCHLUESSEL] {
            assert!(paket(b"x", s, crate::UPDATE_SCHLUESSEL, &v).is_err());
            assert!(modliste("{}", s, crate::MOD_SCHLUESSEL).is_err());
            assert!(modliste("{}", s, "").is_err(), "ohne Schlüssel geht nichts");
        }
    }

    /// Gegenprobe mit einer wirklich veröffentlichten Fassung: Ordner in `SALAMI_ECHT` mit `latest.json`,
    /// `mod-manifest.json` und dem AppImage als `paket`.
    #[test]
    #[ignore = "braucht heruntergeladene Dateien"]
    fn echte_veroeffentlichung() {
        let ordner = std::path::PathBuf::from(std::env::var("SALAMI_ECHT").unwrap());
        let lesen = |n: &str| std::fs::read(ordner.join(n)).unwrap();
        let l: serde_json::Value = serde_json::from_slice(&lesen("latest.json")).unwrap();
        let v = version(l["version"].as_str().unwrap()).unwrap();
        let sig = l["platforms"]["linux-x86_64"]["signature"]
            .as_str()
            .unwrap();
        paket(&lesen("paket"), sig, crate::UPDATE_SCHLUESSEL, &v).unwrap();
        let mut anders = v.clone();
        anders.patch += 1;
        assert!(paket(&lesen("paket"), sig, crate::UPDATE_SCHLUESSEL, &anders).is_err());

        let m: serde_json::Value = serde_json::from_slice(&lesen("mod-manifest.json")).unwrap();
        let (p, s) = (
            m["payload"].as_str().unwrap(),
            m["signature"].as_str().unwrap(),
        );
        modliste(p, s, crate::MOD_SCHLUESSEL).unwrap();
    }
}
