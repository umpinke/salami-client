//! Microsoft-Anmeldung und Konten des Salami Clients.
//!
//! Neu geschrieben nach der Doku der Microsoft Identity Platform und der Beschreibung im Minecraft Wiki
//! („Microsoft authentication“). Einstieg ist [`Kontenverwaltung`].
//!
//! Die Client-ID kommt beim Bauen aus der Umgebungsvariable `SALAMI_MS_CLIENT_ID`
//! ([`Einstellungen::vom_bau`]). In der Registrierung muss als Umleitungsadresse `http://localhost`
//! unter „Mobilgerät- und Desktopanwendungen“ stehen.

mod ablage;
mod anmeldung;
mod fehler;
mod geheim;
mod kette;
mod konten;
mod netz;
mod rueckruf;
mod schutz;
pub mod stick;
mod uebernahme;

pub use anmeldung::{standardbrowser, Anmeldeauftrag, BrowserOeffner, Schritt};
pub use fehler::{Ergebnis, Fehler, Netzgrund, Sprache};
pub use geheim::Geheim;
pub use kette::{Adressen, Einstellungen};
pub use konten::{Kontenverwaltung, KontoAnsicht, Startdaten};
pub use netz::{Abbruch, Zeiten};
pub use schutz::{
    Huelle, Passwortschutz, Schluesselspeicher, Schutz, SpeicherFehler, Systemschutz,
};
pub use uebernahme::{alte_datei_lesen, AlteQuelle};

use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

/// Unix-Sekunden.
pub(crate) fn jetzt() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs() as i64)
}

/// Ein Absturz in einem anderen Faden soll die Konten nicht dauerhaft sperren.
pub(crate) fn sperren<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}
