use serde::Serialize;
use std::sync::Arc;

pub type Melder = Arc<dyn Fn(Ereignis) + Send + Sync>;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Schritt {
    Version,
    Java,
    Fabric,
    /// Quilt, NeoForge oder Forge einrichten
    Modlader,
    Bibliotheken,
    Assets,
    Mods,
    /// Modpack auspacken
    Entpacken,
    /// Befehl des Spielers vor dem Start
    Befehl,
    Start,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Ereignis {
    Schritt {
        schritt: Schritt,
    },
    Fortschritt {
        schritt: Schritt,
        dateien: usize,
        dateien_gesamt: usize,
        bytes: u64,
        bytes_gesamt: u64,
    },
    Hinweis {
        hinweis: Hinweis,
    },
}

/// Nichts davon verhindert den Start, der Spieler soll es aber erfahren.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Hinweis {
    /// Dienst nicht erreichbar, es gilt der zuletzt geladene Stand.
    Offline { dienst: String },
    /// Eigenes Java taugt nicht, das passende geladene wird benutzt.
    JavaErsetzt { grund: String },
    /// Anmeldung abgelaufen und gerade nicht erneuerbar: Einzelspieler geht, Online-Server nicht.
    KontoOffline,
    /// Diese Minecraft-Version kann nicht direkt in eine Welt springen.
    WeltstartNichtMoeglich,
    /// In `mods` liegt schon eine andere Datei dieses Namens vom Spieler; sie bleibt.
    ModVomSpieler { datei: String },
}
