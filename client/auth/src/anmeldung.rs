//! Die Anmeldung im Browser: Authorization Code mit PKCE und Zustandswert.

use crate::fehler::{Ergebnis, Sprache};
use crate::geheim::{zufall, Geheim};
use crate::kette::{Kette, McToken, Profil, BEREICHE};
use crate::netz::Abbruch;
use crate::rueckruf::Rueckruf;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use sha2::{Digest, Sha256};
use std::io;

/// Öffnet eine Adresse im Browser.
pub type BrowserOeffner<'a> = &'a (dyn Fn(&str) -> io::Result<()> + Sync);

/// Fortschritt für die Oberfläche. Die Adresse enthält kein Token und darf zum Kopieren angezeigt werden.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Schritt {
    BrowserGeoeffnet {
        adresse: String,
    },
    /// Der Browser ging nicht auf; die Anmeldung wartet trotzdem, der Spieler kann die Adresse kopieren.
    BrowserFehlgeschlagen {
        adresse: String,
    },
    /// Jetzt den Launcher nach vorn holen.
    AntwortErhalten,
}

pub struct Anmeldeauftrag<'a> {
    pub sprache: Sprache,
    pub browser: BrowserOeffner<'a>,
    pub abbruch: Abbruch,
    pub fortschritt: &'a (dyn Fn(Schritt) + Sync),
}

pub(crate) struct Angemeldet {
    pub erneuerung: Option<Geheim>,
    pub minecraft: McToken,
    pub profil: Profil,
}

/// `abschluss` speichert das Konto; erst danach zeigt der Browser „Angemeldet“.
pub(crate) fn anmelden<T>(
    kette: &Kette,
    auftrag: &Anmeldeauftrag<'_>,
    abschluss: impl FnOnce(Angemeldet) -> Ergebnis<T>,
) -> Ergebnis<T> {
    let client_id = kette.client_id()?;
    let zustand = Geheim::neu(URL_SAFE_NO_PAD.encode(zufall::<32>()));
    let pruefwort = Geheim::neu(URL_SAFE_NO_PAD.encode(zufall::<32>()));
    let probe = URL_SAFE_NO_PAD.encode(Sha256::digest(pruefwort.offenlegen()));
    let rueckruf = Rueckruf::oeffnen(&zustand, auftrag.sprache)?;
    let ziel = rueckruf.adresse();

    let mut adresse = kette.einstellungen.adressen.anmeldeseite.clone();
    adresse
        .query_pairs_mut()
        .append_pair("client_id", &client_id)
        .append_pair("response_type", "code")
        .append_pair("response_mode", "query")
        .append_pair("redirect_uri", &ziel)
        .append_pair("scope", BEREICHE)
        .append_pair("state", zustand.offenlegen())
        .append_pair("code_challenge", &probe)
        .append_pair("code_challenge_method", "S256")
        // Sonst nimmt der Browser still das zuletzt benutzte Konto, und ein zweites ginge nicht.
        .append_pair("prompt", "select_account");
    let adresse = String::from(adresse);
    (auftrag.fortschritt)(match (auftrag.browser)(&adresse) {
        Ok(()) => Schritt::BrowserGeoeffnet { adresse },
        Err(_) => Schritt::BrowserFehlgeschlagen { adresse },
    });

    let abbruch = &auftrag.abbruch;
    let (code, seite) = rueckruf.warten(kette.einstellungen.ablauf, abbruch)?;
    (auftrag.fortschritt)(Schritt::AntwortErhalten);

    let ergebnis = (|| {
        let frist = || kette.netz.frist();
        let ms = kette.code_einloesen(&code, &pruefwort, &ziel, frist(), abbruch)?;
        let minecraft = kette.bis_minecraft(&ms.zugriff, frist, abbruch)?;
        kette.besitz(&minecraft.token, frist(), abbruch)?;
        let profil = kette.profil(&minecraft.token, frist(), abbruch)?;
        abbruch.pruefen()?;
        abschluss(Angemeldet {
            erneuerung: ms.erneuerung,
            minecraft,
            profil,
        })
    })();
    seite.zeigen(ergebnis.as_ref().map(|_| ()));
    ergebnis
}

/// Der Standardbrowser des Systems.
pub fn standardbrowser(adresse: &str) -> io::Result<()> {
    #[cfg(windows)]
    {
        use std::ptr::null;
        use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
        let weit = |t: &str| t.encode_utf16().chain([0]).collect::<Vec<u16>>();
        let (befehl, ziel) = (weit("open"), weit(adresse));
        // SAFETY: beide Zeichenketten sind nullterminiert und leben bis nach dem Aufruf.
        let r = unsafe {
            ShellExecuteW(
                std::ptr::null_mut(),
                befehl.as_ptr(),
                ziel.as_ptr(),
                null(),
                null(),
                SW_SHOWNORMAL,
            )
        };
        // Laut Doku bedeutet ein Wert über 32 Erfolg.
        if r as usize > 32 {
            Ok(())
        } else {
            Err(io::Error::last_os_error())
        }
    }
    #[cfg(not(windows))]
    {
        use std::process::{Command, Stdio};
        let programm = if cfg!(target_os = "macos") {
            "open"
        } else {
            "xdg-open"
        };
        let mut kind = Command::new(programm)
            .arg(adresse)
            // Im AppImage zeigen diese Variablen auf eigene Bibliotheken, die den Browser stören.
            .env_remove("LD_LIBRARY_PATH")
            .env_remove("LD_PRELOAD")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()?;
        std::thread::spawn(move || kind.wait());
        Ok(())
    }
}
