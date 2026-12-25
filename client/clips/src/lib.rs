//! Clips: Die letzten Sekunden des Spiels als Video, dazu die Sammlung der Videos.
//!
//! Aufgenommen wird in einem eigenen Prozess ([`prozess`]): Stürzt er ab, laufen Spiel und Launcher weiter, und
//! [`aufseher`] startet ihn neu. Bilder und Töne verlassen ihn nie, nur fertige Dateien. Was vom Betriebssystem
//! abhängt, liegt hinter [`quelle::Quelle`]; alles andere läuft und prüft sich überall.

// In der fertigen Fassung für Linux wird nichts aufgenommen.
#![cfg_attr(
    not(any(windows, target_os = "macos", debug_assertions)),
    allow(dead_code)
)]

mod angaben;
pub mod aufseher;
pub mod bibliothek;
pub mod einstellungen;
mod fehler;
pub mod film;
mod h264;
#[cfg(debug_assertions)]
mod kuenstlich;
#[cfg(target_os = "macos")]
mod mac;
pub mod mikrofone;
mod mischer;
pub mod mp4;
pub mod protokoll;
pub mod prozess;
pub mod quelle;
mod ring;
mod sichern;
mod spiel;
mod strom;
mod takt;
pub mod tasten;
mod vorschau;
#[cfg(windows)]
mod windows;

pub use einstellungen::Einstellungen;
pub use fehler::{Ergebnis, Fehler, Grund, Hinweis};

/// Schaltet in Entwicklungsfassungen die künstliche Quelle ein, damit sich Clips auch unter Linux ausprobieren lassen.
pub const KUENSTLICH: &str = "SALAMI_CLIPS_KUENSTLICH";

/// Gibt es Clips auf diesem System?
pub fn verfuegbar() -> bool {
    cfg!(any(windows, target_os = "macos")) || kuenstlich()
}

fn kuenstlich() -> bool {
    cfg!(debug_assertions) && std::env::var_os(KUENSTLICH).is_some()
}

#[cfg(test)]
mod pruefung;
