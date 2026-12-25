//! Grenze zum Betriebssystem

use crate::fehler::{Grund, Hinweis};
use crate::protokoll::{Auftrag, Rechteck};
use crate::strom::{Bildformat, Kleinbild, Paket, Tonformat, Tonspur, Zeit};
use std::sync::mpsc::Sender;

/// Was eine Quelle liefert, von beliebigen Threads aus
#[derive(Debug)]
pub enum Zugang {
    /// Das Fenster ist da, der Kodierer läuft.
    Laeuft {
        kodierer: String,
    },
    Bildformat(Bildformat),
    Bild(Paket),
    Kleinbild(Kleinbild),
    Tonformat(Tonspur, Tonformat),
    Ton(Tonspur, Paket),
    /// Der Spieler hat im Spiel gedrückt.
    Speichern,
    Umschalten,
    Hinweis(Hinweis),
    /// Das Fenster ist zu oder das Spiel beendet.
    Weg,
    /// Es geht nicht weiter.
    Fehler(Grund),
}

pub trait Quelle {
    /// Die Uhr, nach der die Pakete gestempelt sind
    fn jetzt(&self) -> Zeit;
    /// Beim Pausieren wird weder Bild noch Ton gelesen; Tasten gelten weiter.
    fn pausieren(&mut self, an: bool);
    /// Lage des Fensters für den Hinweis im Spiel
    fn fenster(&self) -> Option<Rechteck>;
    /// Gibt alles frei. Danach kommt nichts mehr.
    fn halt(&mut self);
}

pub type Bauen = dyn Fn(&Auftrag, Sender<Zugang>) -> Result<Box<dyn Quelle>, Grund>;

/// Die Quelle dieses Systems. Kehrt gleich zurück; auf das Fenster des Spiels wartet sie im Hintergrund.
pub fn oeffnen(a: &Auftrag, an: Sender<Zugang>) -> Result<Box<dyn Quelle>, Grund> {
    #[cfg(debug_assertions)]
    if crate::kuenstlich() {
        return crate::kuenstlich::oeffnen(a, an);
    }
    #[cfg(windows)]
    return crate::windows::oeffnen(a, an);
    #[cfg(target_os = "macos")]
    return crate::mac::oeffnen(a, an);
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = (a, an);
        Err(Grund::ZuAlt)
    }
}
