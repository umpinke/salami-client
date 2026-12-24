//! Der Schlüsselbund des Systems: Secret Service unter Linux, Keychain unter macOS.

use super::system::{Schluesselspeicher, SpeicherFehler};

pub(super) struct Systembund;

#[cfg(target_os = "linux")]
mod linux {
    use super::*;
    use secret_service::blocking::{Collection, Item, SecretService};
    use secret_service::{EncryptionType, Error};
    use std::collections::HashMap;

    const MERKMALE: [(&str, &str); 2] = [
        ("application", "dev.salamiclient.launcher"),
        ("zweck", "konten"),
    ];

    fn nicht_erreichbar(_: Error) -> SpeicherFehler {
        SpeicherFehler::NichtErreichbar
    }

    fn mit_sammlung<T>(
        arbeit: impl FnOnce(&Collection<'_>) -> Result<T, SpeicherFehler>,
    ) -> Result<T, SpeicherFehler> {
        let dienst = SecretService::connect(EncryptionType::Dh).map_err(nicht_erreichbar)?;
        let sammlung = dienst.get_default_collection().map_err(nicht_erreichbar)?;
        // Fragt den Spieler bei Bedarf nach dem Passwort des Schlüsselbunds.
        sammlung.unlock().map_err(nicht_erreichbar)?;
        if sammlung.is_locked().map_err(nicht_erreichbar)? {
            return Err(SpeicherFehler::NichtErreichbar);
        }
        arbeit(&sammlung)
    }

    fn holen(eintrag: &Item<'_>) -> Result<Vec<u8>, Error> {
        eintrag.unlock()?;
        eintrag.get_secret()
    }

    impl Schluesselspeicher for Systembund {
        fn lesen(&self) -> Result<Option<Vec<u8>>, SpeicherFehler> {
            mit_sammlung(|s| {
                s.search_items(HashMap::from(MERKMALE))
                    .map_err(nicht_erreichbar)?
                    .first()
                    .map(holen)
                    .transpose()
                    .map_err(nicht_erreichbar)
            })
        }

        fn schreiben(&self, schluessel: &[u8]) -> Result<(), SpeicherFehler> {
            mit_sammlung(|s| {
                s.create_item(
                    "Salami Client",
                    HashMap::from(MERKMALE),
                    schluessel,
                    true,
                    "application/octet-stream",
                )
                .map(|_| ())
                .map_err(nicht_erreichbar)
            })
        }
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;
    use security_framework::passwords::{get_generic_password, set_generic_password};

    const DIENST: &str = "dev.salamiclient.launcher";
    const KONTO: &str = "konten";
    /// errSecItemNotFound
    const FEHLT: i32 = -25300;

    impl Schluesselspeicher for Systembund {
        fn lesen(&self) -> Result<Option<Vec<u8>>, SpeicherFehler> {
            match get_generic_password(DIENST, KONTO) {
                Ok(s) => Ok(Some(s)),
                Err(e) if e.code() == FEHLT => Ok(None),
                Err(_) => Err(SpeicherFehler::NichtErreichbar),
            }
        }

        fn schreiben(&self, schluessel: &[u8]) -> Result<(), SpeicherFehler> {
            set_generic_password(DIENST, KONTO, schluessel)
                .map_err(|_| SpeicherFehler::NichtErreichbar)
        }
    }
}
