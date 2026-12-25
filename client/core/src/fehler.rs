use crate::lader::{Laderart, Modlader};
use std::fmt;
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sprache {
    Deutsch,
    Englisch,
}

/// Text für den Spieler: was passiert ist und was er tun kann.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Meldung {
    pub text: String,
    pub hilfe: String,
}

#[derive(Clone, Debug)]
pub enum Fehler {
    Netz {
        adresse: String,
        grund: String,
    },
    Antwort {
        adresse: String,
        grund: String,
    },
    NichtGefunden {
        adresse: String,
    },
    Beschaedigt {
        datei: String,
    },
    /// Eine mit dem Launcher gelieferte Datei ist weg.
    BeilageFehlt {
        datei: String,
    },
    Speicherplatz {
        noetig: u64,
        frei: u64,
    },
    Datei {
        pfad: PathBuf,
        grund: String,
    },
    Abgebrochen,
    VersionUnbekannt {
        version: String,
    },
    VersionOffline {
        version: String,
    },
    Manifest {
        grund: String,
    },
    LaderFehlt {
        art: Laderart,
        minecraft: String,
    },
    LaderVersionFehlt {
        lader: Modlader,
        minecraft: String,
    },
    LaderOffline {
        art: Laderart,
        minecraft: String,
    },
    /// Vor 1.6 fehlt ein Installer oder er baut die Spieldatei um.
    ForgeZuAlt {
        minecraft: String,
    },
    /// Ein Verarbeitungsschritt des Installers ist gescheitert.
    LaderEinrichten {
        lader: Modlader,
        grund: String,
    },
    FabricZuAlt {
        mod_name: String,
        noetig: String,
    },
    JavaFehlt {
        haupt: u32,
    },
    JavaUngueltig {
        pfad: PathBuf,
        grund: String,
    },
    KontoUngueltig,
    AnmeldungAbgelaufen,
    LaeuftSchon {
        profil: String,
    },
    LaufUnbekannt {
        id: String,
    },
    Beenden,
    Start {
        grund: String,
    },
    Eingabe {
        grund: String,
    },
}

impl Fehler {
    pub fn datei(pfad: &Path, grund: impl fmt::Display) -> Self {
        Self::Datei {
            pfad: pfad.to_owned(),
            grund: grund.to_string(),
        }
    }

    /// Dienst nicht erreichbar, also kann ein Zwischenspeicher einspringen.
    pub fn ist_netz(&self) -> bool {
        matches!(
            self,
            Self::Netz { .. } | Self::Antwort { .. } | Self::NichtGefunden { .. }
        )
    }

    /// Feste Kennung für die Oberfläche.
    pub fn code(&self) -> &'static str {
        match self {
            Self::Netz { .. } => "netz",
            Self::Antwort { .. } => "antwort",
            Self::NichtGefunden { .. } => "nicht_gefunden",
            Self::Beschaedigt { .. } => "beschaedigt",
            Self::BeilageFehlt { .. } => "beilage_fehlt",
            Self::Speicherplatz { .. } => "speicherplatz",
            Self::Datei { .. } => "datei",
            Self::Abgebrochen => "abgebrochen",
            Self::VersionUnbekannt { .. } => "version_unbekannt",
            Self::VersionOffline { .. } => "version_offline",
            Self::Manifest { .. } => "manifest",
            Self::LaderFehlt { .. } => "lader_fehlt",
            Self::LaderVersionFehlt { .. } => "lader_version_fehlt",
            Self::LaderOffline { .. } => "lader_offline",
            Self::ForgeZuAlt { .. } => "forge_zu_alt",
            Self::LaderEinrichten { .. } => "lader_einrichten",
            Self::FabricZuAlt { .. } => "fabric_zu_alt",
            Self::JavaFehlt { .. } => "java_fehlt",
            Self::JavaUngueltig { .. } => "java_ungueltig",
            Self::KontoUngueltig => "konto_ungueltig",
            Self::AnmeldungAbgelaufen => "neuanmeldung_noetig",
            Self::LaeuftSchon { .. } => "laeuft_schon",
            Self::LaufUnbekannt { .. } => "lauf_unbekannt",
            Self::Beenden => "beenden",
            Self::Start { .. } => "start",
            Self::Eingabe { .. } => "eingabe",
        }
    }

    pub fn meldung(&self, sprache: Sprache) -> Meldung {
        const NETZ_DE: &str = "Prüfe deine Internetverbindung und versuche es noch einmal.";
        const NETZ_EN: &str = "Check your internet connection and try again.";
        let mb = |b: &u64| b.div_ceil(1_000_000);
        let (de, hilfe_de, en, hilfe_en) = match self {
            Self::Netz { adresse, .. } => (
                format!("{} ist nicht erreichbar.", rechner(adresse)),
                NETZ_DE,
                format!("Could not reach {}.", rechner(adresse)),
                NETZ_EN,
            ),
            Self::Antwort { adresse, .. } => (
                format!("{} hat etwas Unbrauchbares geantwortet.", rechner(adresse)),
                "Oft steckt ein WLAN mit Anmeldeseite oder eine Störung dahinter. Melde dich im WLAN an oder versuche es später.",
                format!("{} sent an unusable answer.", rechner(adresse)),
                "This is often a Wi-Fi login page or an outage. Sign in to the Wi-Fi or try again later.",
            ),
            Self::NichtGefunden { adresse } => (
                format!("Eine Datei gibt es bei {} nicht mehr.", rechner(adresse)),
                "Versuche es später noch einmal oder wähle eine andere Version.",
                format!("A file is no longer available from {}.", rechner(adresse)),
                "Try again later or pick another version.",
            ),
            Self::Beschaedigt { datei } => (
                format!("„{datei}“ kam beschädigt an."),
                "Versuche es noch einmal. Bleibt es dabei, prüfe Virenscanner und Netzwerk.",
                format!("“{datei}” arrived damaged."),
                "Try again. If it keeps happening, check your antivirus and network.",
            ),
            Self::BeilageFehlt { datei } => (
                format!("Vom Launcher fehlt die Datei „{datei}“."),
                "Installiere den Launcher noch einmal. Deine Profile bleiben erhalten. Kommt es wieder, hat vielleicht ein Virenscanner sie entfernt.",
                format!("The launcher file “{datei}” is missing."),
                "Install the launcher again. Your profiles are kept. If it happens again, an antivirus program may have removed it.",
            ),
            Self::Speicherplatz { noetig, frei } => (
                format!("Der Datenträger ist zu voll: {} MB nötig, {} MB frei.", mb(noetig), frei / 1_000_000),
                "Mache Platz frei und versuche es noch einmal.",
                format!("Not enough disk space: {} MB needed, {} MB free.", mb(noetig), frei / 1_000_000),
                "Free up some space and try again.",
            ),
            Self::Datei { pfad, grund } => (
                format!("Auf „{}“ kann nicht zugegriffen werden ({grund}).", pfad.display()),
                "Prüfe, ob der Ordner beschreibbar ist und kein anderes Programm die Datei benutzt.",
                format!("Cannot access “{}” ({grund}).", pfad.display()),
                "Make sure the folder is writable and no other program is using the file.",
            ),
            Self::Abgebrochen => (
                "Abgebrochen.".into(),
                "Starte den Vorgang neu, wenn du weitermachen willst.",
                "Cancelled.".into(),
                "Start again whenever you want to continue.",
            ),
            Self::VersionUnbekannt { version } => (
                format!("Minecraft {version} gibt es nicht."),
                "Wähle eine Version aus der Liste.",
                format!("Minecraft {version} does not exist."),
                "Pick a version from the list.",
            ),
            Self::VersionOffline { version } => (
                format!("Minecraft {version} ist noch nicht installiert, und das Internet ist nicht erreichbar."),
                "Verbinde dich einmal mit dem Internet oder starte eine schon installierte Version.",
                format!("Minecraft {version} is not installed yet and there is no internet connection."),
                "Go online once or start a version that is already installed.",
            ),
            Self::Manifest { grund } => (
                format!("Die Angaben zu dieser Version sind fehlerhaft ({grund})."),
                "Installiere die Version neu oder wähle eine andere.",
                format!("The data for this version is invalid ({grund})."),
                "Reinstall the version or pick another one.",
            ),
            Self::LaderFehlt { art, minecraft } => (
                format!("{} gibt es für Minecraft {minecraft} nicht.", art.name()),
                "Wähle eine andere Minecraft-Version oder starte ohne Mods.",
                format!("{} is not available for Minecraft {minecraft}.", art.name()),
                "Pick another Minecraft version or start without mods.",
            ),
            Self::LaderVersionFehlt { lader, minecraft } => (
                format!("{lader} gibt es für Minecraft {minecraft} nicht."),
                "Stelle die Version des Modladers auf „empfohlen“.",
                format!("{lader} is not available for Minecraft {minecraft}."),
                "Set the mod loader version to “recommended”.",
            ),
            Self::LaderOffline { art, minecraft } => (
                format!("{} für Minecraft {minecraft} ist noch nicht installiert, und der Dienst ist nicht erreichbar.", art.name()),
                NETZ_DE,
                format!("{} for Minecraft {minecraft} is not installed yet and the service is unreachable.", art.name()),
                NETZ_EN,
            ),
            Self::ForgeZuAlt { minecraft } => (
                format!("Forge für Minecraft {minecraft} kann der Launcher nicht installieren."),
                "Forge geht ab Minecraft 1.6.1. Wähle eine neuere Version.",
                format!("The launcher cannot install Forge for Minecraft {minecraft}."),
                "Forge works from Minecraft 1.6.1 on. Pick a newer version.",
            ),
            Self::LaderEinrichten { lader, grund } => (
                format!("{lader} ließ sich nicht einrichten ({grund})."),
                "Versuche es noch einmal oder wähle eine andere Version des Modladers.",
                format!("{lader} could not be set up ({grund})."),
                "Try again or pick another mod loader version.",
            ),
            Self::FabricZuAlt { mod_name, noetig } => (
                format!("{mod_name} braucht mindestens Fabric {noetig}."),
                "Stelle die Fabric-Version auf „empfohlen“ oder schalte die Mod ab.",
                format!("{mod_name} needs Fabric {noetig} or newer."),
                "Set the Fabric version to “recommended” or turn the mod off.",
            ),
            Self::JavaFehlt { haupt } => (
                format!("Für diesen Rechner wurde kein Java {haupt} gefunden."),
                "Installiere es selbst und wähle es in den Profileinstellungen aus.",
                format!("No Java {haupt} was found for this computer."),
                "Install it yourself and select it in the profile settings.",
            ),
            Self::JavaUngueltig { pfad, grund } => (
                format!("Das Java unter „{}“ funktioniert nicht: {grund}", pfad.display()),
                "Wähle ein anderes Java oder nimm das vom Launcher.",
                format!("The Java at “{}” does not work: {grund}", pfad.display()),
                "Pick another Java or use the one from the launcher.",
            ),
            Self::KontoUngueltig => (
                "Die Kontodaten sind unvollständig.".into(),
                "Melde dich neu mit deinem Microsoft-Konto an.",
                "The account data is incomplete.".into(),
                "Sign in with your Microsoft account again.",
            ),
            Self::AnmeldungAbgelaufen => (
                "Deine Anmeldung ist abgelaufen.".into(),
                "Melde dich neu mit deinem Microsoft-Konto an.",
                "Your sign-in has expired.".into(),
                "Sign in with your Microsoft account again.",
            ),
            Self::LaeuftSchon { .. } => (
                "Dieses Profil läuft schon oder startet gerade.".into(),
                "Wechsle zum Spielfenster oder beende das Spiel zuerst.",
                "This profile is already running or starting.".into(),
                "Switch to the game window or close the game first.",
            ),
            Self::LaufUnbekannt { .. } => (
                "Dieses Spiel läuft nicht mehr.".into(),
                "Aktualisiere die Anzeige.",
                "This game is no longer running.".into(),
                "Refresh the view.",
            ),
            Self::Beenden => (
                "Das Spiel ließ sich nicht beenden.".into(),
                "Beende es über den Task-Manager deines Systems.",
                "The game could not be closed.".into(),
                "Close it with your system's task manager.",
            ),
            Self::Start { grund } => (
                format!("Das Spiel konnte nicht gestartet werden ({grund})."),
                "Prüfe Java und Virenscanner und versuche es noch einmal.",
                format!("The game could not be started ({grund})."),
                "Check Java and your antivirus, then try again.",
            ),
            Self::Eingabe { grund } => (
                format!("Eine Angabe ist ungültig: {grund}"),
                "Korrigiere sie in den Einstellungen.",
                format!("Invalid value: {grund}"),
                "Correct it in the settings.",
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

fn rechner(adresse: &str) -> &str {
    let ohne = adresse.split_once("://").map_or(adresse, |t| t.1);
    ohne.split(['/', '?']).next().unwrap_or(ohne)
}

impl fmt::Display for Fehler {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let m = self.meldung(Sprache::Deutsch);
        write!(f, "{} {}", m.text, m.hilfe)
    }
}

impl std::error::Error for Fehler {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn meldung_in_beiden_sprachen() {
        let f = Fehler::Netz {
            adresse: "https://meta.fabricmc.net/v2/x?y".into(),
            grund: "dns".into(),
        };
        let de = f.meldung(Sprache::Deutsch);
        assert_eq!(de.text, "meta.fabricmc.net ist nicht erreichbar.");
        assert!(!de.hilfe.is_empty());
        assert_eq!(
            f.meldung(Sprache::Englisch).text,
            "Could not reach meta.fabricmc.net."
        );
    }
}
