use salami_core::{Grund, Meldung, Sprache};
use std::fmt;

#[derive(Clone, Debug)]
pub enum Fehler {
    /// Netz, Dateien, Speicherplatz, Abbruch, abgelaufene Anmeldung.
    Kern(salami_core::Fehler),
    WeltOffen {
        name: String,
    },
    KeineWelt {
        name: String,
    },
    MehrereWelten,
    Unsicher {
        grund: Grund,
    },
    /// Welt, Server, Screenshot oder Skin ist inzwischen weg.
    Verschwunden {
        name: String,
    },
    SpielLaeuft,
    /// Das Spiel oder ein anderes Fenster hat die Serverliste geändert.
    ListeVeraendert,
    ListeKaputt,
    ServerUnbekannt {
        adresse: String,
    },
    ServerStumm {
        adresse: String,
    },
    ServerUnverstaendlich {
        adresse: String,
    },
    BildUnlesbar {
        name: String,
    },
    BildZuGross {
        name: String,
    },
    KeinSkin,
    AdresseUnerlaubt,
    SpielerUnbekannt {
        name: String,
    },
    SpielerOhneSkin {
        name: String,
    },
    /// Mojang begrenzt Anfragen; frühestens nach so vielen Sekunden wieder.
    Gebremst {
        sekunden: u64,
    },
    Abgelehnt {
        status: u16,
    },
}

impl From<salami_core::Fehler> for Fehler {
    fn from(f: salami_core::Fehler) -> Self {
        Self::Kern(f)
    }
}

impl Fehler {
    pub(crate) fn datei(pfad: &std::path::Path, grund: impl fmt::Display) -> Self {
        Self::Kern(salami_core::Fehler::datei(pfad, grund))
    }

    pub(crate) fn archiv(pfad: &std::path::Path, grund: impl fmt::Display) -> Self {
        Self::Kern(salami_core::Fehler::archiv(pfad, grund))
    }

    pub(crate) fn eingabe(grund: impl Into<Grund>) -> Self {
        Self::Kern(salami_core::Fehler::Eingabe {
            grund: grund.into(),
        })
    }

    /// Feste Kennung für die Oberfläche.
    pub fn code(&self) -> &'static str {
        match self {
            Self::Kern(f) => f.code(),
            Self::WeltOffen { .. } => "welt_offen",
            Self::KeineWelt { .. } => "keine_welt",
            Self::MehrereWelten => "mehrere_welten",
            Self::Unsicher { .. } => "unsicher",
            Self::Verschwunden { .. } => "verschwunden",
            Self::SpielLaeuft => "spiel_laeuft",
            Self::ListeVeraendert => "liste_veraendert",
            Self::ListeKaputt => "liste_kaputt",
            Self::ServerUnbekannt { .. } => "server_unbekannt",
            Self::ServerStumm { .. } => "server_stumm",
            Self::ServerUnverstaendlich { .. } => "server_unverstaendlich",
            Self::BildUnlesbar { .. } => "bild_unlesbar",
            Self::BildZuGross { .. } => "bild_zu_gross",
            Self::KeinSkin => "kein_skin",
            Self::AdresseUnerlaubt => "adresse_unerlaubt",
            Self::SpielerUnbekannt { .. } => "spieler_unbekannt",
            Self::SpielerOhneSkin { .. } => "spieler_ohne_skin",
            Self::Gebremst { .. } => "gebremst",
            Self::Abgelehnt { .. } => "abgelehnt",
        }
    }

    pub fn meldung(&self, sprache: Sprache) -> Meldung {
        let (de, hilfe_de, en, hilfe_en) = match self {
            Self::Kern(f) => return f.meldung(sprache),
            Self::WeltOffen { name } => (
                format!("Die Welt „{name}“ ist gerade geöffnet."),
                "Verlasse die Welt im Spiel und versuche es noch einmal.",
                format!("The world “{name}” is currently open."),
                "Leave the world in the game and try again.",
            ),
            Self::KeineWelt { name } => (
                format!("In „{name}“ steckt keine lesbare Welt für die Java-Edition."),
                "Wähle den Ordner oder die ZIP-Datei, in der die level.dat liegt.",
                format!("“{name}” does not contain a readable Java Edition world."),
                "Pick the folder or ZIP file that contains level.dat.",
            ),
            Self::MehrereWelten => (
                "Hier liegen mehrere Welten nebeneinander.".into(),
                "Entpacke sie und wähle den Ordner einer einzelnen Welt.",
                "There are several worlds side by side here.".into(),
                "Extract them and pick the folder of a single world.",
            ),
            Self::Unsicher { grund } => (
                format!("Diese Datei ist nicht sicher und wurde nicht importiert ({}).", grund.de),
                "Lade sie noch einmal aus einer Quelle, der du vertraust.",
                format!("This file is not safe and was not imported ({}).", grund.en),
                "Download it again from a source you trust.",
            ),
            Self::Verschwunden { name } => (
                format!("„{name}“ gibt es nicht mehr."),
                "Aktualisiere die Anzeige.",
                format!("“{name}” no longer exists."),
                "Refresh the view.",
            ),
            Self::SpielLaeuft => (
                "Solange das Spiel läuft, lässt sich die Serverliste nicht ändern.".into(),
                "Beende das Spiel oder ändere die Liste dort.",
                "The server list cannot be changed while the game is running.".into(),
                "Close the game or change the list there.",
            ),
            Self::ListeVeraendert => (
                "Die Serverliste wurde inzwischen geändert.".into(),
                "Sieh sie dir neu an und versuche es noch einmal.",
                "The server list has changed in the meantime.".into(),
                "Review it and try again.",
            ),
            Self::ListeKaputt => (
                "Die Serverliste ist beschädigt.".into(),
                "Füge einen Server hinzu: Dann entsteht eine neue Liste, und die alte Datei bleibt als Sicherung liegen.",
                "The server list is damaged.".into(),
                "Add a server: this creates a new list and keeps the old file as a backup.",
            ),
            Self::ServerUnbekannt { adresse } => (
                format!("Den Server „{adresse}“ gibt es nicht."),
                "Prüfe die Adresse und deine Internetverbindung.",
                format!("Could not find the server “{adresse}”."),
                "Check the address and your internet connection.",
            ),
            Self::ServerStumm { adresse } => (
                format!("„{adresse}“ antwortet nicht."),
                "Der Server ist wahrscheinlich aus. Versuche es später noch einmal.",
                format!("“{adresse}” is not responding."),
                "The server is probably offline. Try again later.",
            ),
            Self::ServerUnverstaendlich { adresse } => (
                format!("„{adresse}“ antwortet nicht wie ein Minecraft-Server."),
                "Prüfe Adresse und Port.",
                format!("“{adresse}” does not respond like a Minecraft server."),
                "Check the address and port.",
            ),
            Self::BildUnlesbar { name } => (
                format!("„{name}“ ist kein lesbares Bild."),
                "Die Datei ist wahrscheinlich beschädigt.",
                format!("“{name}” is not a readable image."),
                "The file is probably damaged.",
            ),
            Self::BildZuGross { name } => (
                format!("„{name}“ ist zu groß für eine Vorschau."),
                "Öffne das Bild mit einem anderen Programm.",
                format!("“{name}” is too large for a preview."),
                "Open the image in another program.",
            ),
            Self::KeinSkin => (
                "Das ist kein Minecraft-Skin.".into(),
                "Ein Skin ist ein PNG-Bild mit 64×64 oder 64×32 Pixeln und höchstens 2 MB.",
                "This is not a Minecraft skin.".into(),
                "A skin is a PNG image of 64×64 or 64×32 pixels, 2 MB at most.",
            ),
            Self::AdresseUnerlaubt => (
                "Von dieser Adresse lädt der Launcher nichts.".into(),
                "Nimm eine öffentliche Adresse, die mit https:// beginnt, oder lade das Bild selbst und wähle die Datei.",
                "The launcher does not download from this address.".into(),
                "Use a public address starting with https://, or download the image yourself and pick the file.",
            ),
            Self::SpielerUnbekannt { name } => (
                format!("Einen Spieler „{name}“ gibt es nicht."),
                "Prüfe die Schreibweise.",
                format!("There is no player called “{name}”."),
                "Check the spelling.",
            ),
            Self::SpielerOhneSkin { name } => (
                format!("„{name}“ hat keinen eigenen Skin."),
                "Wähle einen anderen Spieler.",
                format!("“{name}” has no custom skin."),
                "Pick another player.",
            ),
            Self::Gebremst { sekunden } => (
                format!("Mojang lässt gerade keine weitere Änderung zu. In etwa {} geht es wieder.", if *sekunden == 1 { "1 Sekunde".into() } else { format!("{sekunden} Sekunden") }),
                "Warte so lange. Häufiges Wechseln kurz hintereinander verlängert die Sperre.",
                format!("Mojang is not accepting more changes right now. Try again in about {}.", if *sekunden == 1 { "1 second".into() } else { format!("{sekunden} seconds") }),
                "Wait until then. Switching many times in a row makes it take longer.",
            ),
            Self::Abgelehnt { status } => (
                format!("Mojang hat das abgelehnt (Fehler {status})."),
                "Sieh nach, ob du auf minecraft.net angemeldet bist und dort dasselbe geht. Versuche es später noch einmal.",
                format!("Mojang rejected this (error {status})."),
                "Check whether you can sign in and do the same on minecraft.net. Try again later.",
            ),
        };
        let (text, hilfe) = match sprache {
            Sprache::Deutsch => (de, hilfe_de),
            Sprache::Englisch => (en, hilfe_en),
        };
        Meldung {
            text,
            hilfe: hilfe.into(),
        }
    }
}

impl fmt::Display for Fehler {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let m = self.meldung(Sprache::Deutsch);
        write!(f, "{} {}", m.text, m.hilfe)
    }
}

impl std::error::Error for Fehler {}
