use salami_core::{Grund, Meldung, Sprache};
use std::fmt;

#[derive(Clone, Debug)]
pub enum Fehler {
    /// Netz, Dateien, Abbruch, beschädigte Downloads.
    Kern(salami_core::Fehler),
    /// Dieser Launcher wurde ohne CurseForge-Schlüssel gebaut.
    KeinSchluessel,
    SchluesselAbgelehnt,
    Gebremst {
        dienst: String,
        sekunden: u64,
    },
    KeineVersion {
        titel: String,
        minecraft: String,
    },
    KeinPack {
        grund: Grund,
    },
    PackUnsicher {
        grund: Grund,
    },
    /// Programme oder unbekannte Mods im Pack, und niemand hat zugestimmt.
    NichtBestaetigt,
    /// Von Hand geladen, aber nicht die erwartete Datei.
    FalscheDatei {
        erwartet: String,
    },
    UnbekannteDatei {
        datei: String,
    },
    SchonDa {
        name: String,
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

    /// Feste Kennung für die Oberfläche.
    pub fn code(&self) -> &'static str {
        match self {
            Self::Kern(f) => f.code(),
            Self::KeinSchluessel => "kein_curseforge",
            Self::SchluesselAbgelehnt => "curseforge_abgelehnt",
            Self::Gebremst { .. } => "gebremst",
            Self::KeineVersion { .. } => "keine_version",
            Self::KeinPack { .. } => "kein_pack",
            Self::PackUnsicher { .. } => "pack_unsicher",
            Self::NichtBestaetigt => "bestaetigung_noetig",
            Self::FalscheDatei { .. } => "falsche_datei",
            Self::UnbekannteDatei { .. } => "unbekannte_datei",
            Self::SchonDa { .. } => "schon_da",
        }
    }

    pub fn meldung(&self, sprache: Sprache) -> Meldung {
        let (de, hilfe_de, en, hilfe_en) = match self {
            Self::Kern(f) => return f.meldung(sprache),
            Self::KeinSchluessel => (
                "CurseForge ist in dieser Fassung des Launchers nicht verfügbar.".into(),
                "Suche den Inhalt bei Modrinth oder lade die Datei selbst von der CurseForge-Seite und ziehe sie ins Profil.",
                "CurseForge is not available in this build of the launcher.".into(),
                "Look for it on Modrinth, or download the file from the CurseForge website and drop it into the profile.",
            ),
            Self::SchluesselAbgelehnt => (
                "CurseForge nimmt den Launcher gerade nicht an.".into(),
                "Prüfe, ob es ein Launcher-Update gibt. Modrinth geht weiter.",
                "CurseForge is currently rejecting the launcher.".into(),
                "Check for a launcher update. Modrinth still works.",
            ),
            Self::Gebremst { dienst, .. } => (
                format!("{dienst} bremst zu viele Anfragen."),
                "Warte einen Moment und versuche es dann noch einmal.",
                format!("{dienst} is slowing down because of too many requests."),
                "Wait a moment and try again.",
            ),
            Self::KeineVersion { titel, minecraft } => (
                format!("„{titel}“ gibt es nicht für Minecraft {minecraft} mit diesem Modloader."),
                "Wähle eine andere Version oder ein anderes Profil.",
                format!("“{titel}” is not available for Minecraft {minecraft} with this mod loader."),
                "Pick another version or another profile.",
            ),
            Self::KeinPack { grund } => (
                format!("Das ist kein lesbares Modpack ({}).", grund.de),
                "Unterstützt werden .salamipack, .mrpack und CurseForge-ZIP. Lade die Datei noch einmal.",
                format!("This is not a readable modpack ({}).", grund.en),
                "Supported are .salamipack, .mrpack and CurseForge ZIP. Try downloading the file again.",
            ),
            Self::PackUnsicher { grund } => (
                format!("Dieses Modpack ist nicht sicher und wurde nicht geöffnet ({}).", grund.de),
                "Lade es noch einmal von der offiziellen Seite. Bleibt es dabei, benutze es nicht.",
                format!("This modpack is not safe and was not opened ({}).", grund.en),
                "Download it again from the official page. If this keeps happening, do not use it.",
            ),
            Self::NichtBestaetigt => (
                "Das Modpack enthält Programme oder unbekannte Mods.".into(),
                "Bestätige den Import nur, wenn du der Quelle vertraust.",
                "The modpack contains programs or unknown mods.".into(),
                "Only confirm the import if you trust the source.",
            ),
            Self::FalscheDatei { erwartet } => (
                format!("Das ist nicht die erwartete Datei „{erwartet}“."),
                "Lade genau die verlinkte Version und versuche es noch einmal.",
                format!("This is not the expected file “{erwartet}”."),
                "Download exactly the linked version and try again.",
            ),
            Self::UnbekannteDatei { datei } => (
                format!("„{datei}“ ist weder Mod noch Ressourcenpaket, Shader oder Datenpaket."),
                "Wähle eine .jar- oder .zip-Datei für Minecraft.",
                format!("“{datei}” is not a mod, resource pack, shader or data pack."),
                "Pick a .jar or .zip file made for Minecraft.",
            ),
            Self::SchonDa { name } => (
                format!("„{name}“ gibt es hier schon."),
                "Benenne die vorhandene Datei um oder lösche sie zuerst.",
                format!("“{name}” already exists here."),
                "Rename or delete the existing file first.",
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
