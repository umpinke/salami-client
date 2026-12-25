use std::fmt;
use std::path::PathBuf;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Sprache {
    #[default]
    Deutsch,
    Englisch,
}

/// Warum eine Adresse nicht erreichbar war.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Netzgrund {
    /// Statt des Dienstes antwortet eine fremde Seite: Schulfilter oder Anmeldeseite eines WLANs.
    Gesperrt,
    Namensaufloesung,
    Zeitueberschreitung,
    Abgelehnt,
    Zertifikat,
    Sonstiges,
}

/// Alle Fehler dieses Teils. Enthält nie Token und nie Text, den ein Server geschickt hat.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Fehler {
    /// Beim Bauen wurde keine (oder keine gültige) Client-ID gesetzt.
    KeineClientId,
    /// Microsoft kennt die Client-ID nicht oder die App ist falsch eingerichtet.
    AppFalschEingerichtet {
        code: &'static str,
    },
    /// Die App ist angemeldet, aber noch nicht für die Minecraft-Schnittstelle freigegeben.
    AppNichtFreigeschaltet,

    Abgebrochen,
    Abgelaufen,
    /// Im Browser abgelehnt oder geschlossen.
    ImBrowserAbgelehnt,
    /// Der einmalige Code war nicht mehr gültig.
    CodeVerfallen,
    KeinRueckruf,

    /// Es ist wirklich nichts erreichbar.
    Offline,
    Netz {
        adresse: String,
        grund: Netzgrund,
    },
    ZuVieleAnfragen,
    DienstGestoert {
        adresse: String,
    },
    UnerwarteteAntwort {
        adresse: String,
        status: u16,
    },

    KeinXboxProfil,
    Kinderkonto,
    LandNichtUnterstuetzt,
    AltersnachweisNoetig,
    XboxGesperrt,
    XboxAbgelehnt {
        code: u64,
    },
    KeinMinecraft,
    NurBedrock,
    KeinSpielername,

    KeinKonto,
    NeuanmeldungNoetig,

    KontodateiNichtLesbar,
    KontodateiZuNeu,
    KontodateiKaputt,
    SchluesselbundGesperrt,
    PasswortNoetig,
    PasswortFalsch,
    /// Ein neues Stick-Passwort hat zu wenig Zeichen.
    PasswortKurz,
    /// Die alte Datei ist mit Windows geschützt, und es fehlt der Zusatzwert oder das System.
    AlteDateiGeschuetzt,
    Datei {
        pfad: PathBuf,
        art: std::io::ErrorKind,
    },
}

impl Fehler {
    /// Vorübergehend: Das Konto bleibt, gespielt werden kann mit den gespeicherten Daten.
    pub fn voruebergehend(&self) -> bool {
        matches!(
            self,
            Self::Offline
                | Self::Netz { .. }
                | Self::ZuVieleAnfragen
                | Self::DienstGestoert { .. }
                | Self::UnerwarteteAntwort { .. }
        )
    }

    /// Lohnt ein weiterer Versuch in den nächsten Sekunden?
    pub(crate) fn wiederholbar(&self) -> bool {
        match self {
            Self::Netz { grund, .. } => {
                !matches!(grund, Netzgrund::Gesperrt | Netzgrund::Zertifikat)
            }
            Self::ZuVieleAnfragen | Self::DienstGestoert { .. } => true,
            _ => false,
        }
    }

    /// Feste Kennung für die Oberfläche.
    pub fn code(&self) -> &'static str {
        match self {
            Self::KeineClientId => "keine_client_id",
            Self::AppFalschEingerichtet { .. } => "app_falsch_eingerichtet",
            Self::AppNichtFreigeschaltet => "app_nicht_freigeschaltet",
            Self::Abgebrochen => "abgebrochen",
            Self::Abgelaufen => "abgelaufen",
            Self::ImBrowserAbgelehnt => "im_browser_abgelehnt",
            Self::CodeVerfallen => "code_verfallen",
            Self::KeinRueckruf => "kein_rueckruf",
            Self::Offline => "offline",
            Self::Netz { grund, .. } => match grund {
                Netzgrund::Gesperrt => "netz_gesperrt",
                Netzgrund::Namensaufloesung => "netz_namensaufloesung",
                Netzgrund::Zeitueberschreitung => "netz_zeitueberschreitung",
                Netzgrund::Abgelehnt => "netz_abgelehnt",
                Netzgrund::Zertifikat => "netz_zertifikat",
                Netzgrund::Sonstiges => "netz_sonstiges",
            },
            Self::ZuVieleAnfragen => "zu_viele_anfragen",
            Self::DienstGestoert { .. } => "dienst_gestoert",
            Self::UnerwarteteAntwort { .. } => "unerwartete_antwort",
            Self::KeinXboxProfil => "kein_xbox_profil",
            Self::Kinderkonto => "kinderkonto",
            Self::LandNichtUnterstuetzt => "land_nicht_unterstuetzt",
            Self::AltersnachweisNoetig => "altersnachweis_noetig",
            Self::XboxGesperrt => "xbox_gesperrt",
            Self::XboxAbgelehnt { .. } => "xbox_abgelehnt",
            Self::KeinMinecraft => "kein_minecraft",
            Self::NurBedrock => "nur_bedrock",
            Self::KeinSpielername => "kein_spielername",
            Self::KeinKonto => "kein_konto",
            Self::NeuanmeldungNoetig => "neuanmeldung_noetig",
            Self::KontodateiNichtLesbar => "kontodatei_nicht_lesbar",
            Self::KontodateiZuNeu => "kontodatei_zu_neu",
            Self::KontodateiKaputt => "kontodatei_kaputt",
            Self::SchluesselbundGesperrt => "schluesselbund_gesperrt",
            Self::PasswortNoetig => "passwort_noetig",
            Self::PasswortFalsch => "passwort_falsch",
            Self::PasswortKurz => "passwort_kurz",
            Self::AlteDateiGeschuetzt => "alte_datei_geschuetzt",
            Self::Datei { .. } => "datei",
        }
    }

    /// Klartext für den Spieler, mit dem, was er tun kann.
    pub fn text(&self, sprache: Sprache) -> String {
        let (de, en): (String, String) = match self {
            Self::KeineClientId => paar(
                "In dieser Fassung des Launchers fehlt die Microsoft-Client-ID, deshalb ist keine Anmeldung möglich. Bitte lade die offizielle Fassung von der Salami-Seite.",
                "This build of the launcher has no Microsoft client ID, so signing in is not possible. Please download the official build from the Salami website.",
            ),
            Self::AppFalschEingerichtet { code } => (
                format!("Microsoft nimmt den Launcher so nicht an (Meldung „{code}“). Das liegt nicht an deinem Konto. Bitte melde es dem Salami-Team."),
                format!("Microsoft does not accept the launcher as configured (\"{code}\"). This is not caused by your account. Please report it to the Salami team."),
            ),
            Self::AppNichtFreigeschaltet => paar(
                "Der Launcher ist bei Microsoft noch nicht für Minecraft freigeschaltet. Das liegt nicht an deinem Konto; bitte versuche es später noch einmal.",
                "Microsoft has not approved the launcher for Minecraft yet. This is not caused by your account; please try again later.",
            ),
            Self::Abgebrochen => paar("Die Anmeldung wurde abgebrochen.", "Sign-in was canceled."),
            Self::Abgelaufen => paar(
                "Die Anmeldung hat zu lange gedauert. Bitte starte sie neu.",
                "Sign-in took too long. Please start again.",
            ),
            Self::ImBrowserAbgelehnt => paar(
                "Du hast die Anmeldung im Browser abgelehnt. Starte sie neu und stimme zu, wenn du dich anmelden willst.",
                "You declined the sign-in in the browser. Start again and accept if you want to sign in.",
            ),
            Self::CodeVerfallen => paar(
                "Die Bestätigung von Microsoft war nicht mehr gültig. Bitte melde dich noch einmal an.",
                "The confirmation from Microsoft was no longer valid. Please sign in again.",
            ),
            Self::KeinRueckruf => paar(
                "Der Launcher kann auf diesem PC keine Antwort vom Browser empfangen. Prüfe, ob eine Firewall oder ein Schutzprogramm ihn blockiert.",
                "The launcher cannot receive the browser's answer on this PC. Check whether a firewall or security tool is blocking it.",
            ),
            Self::Offline => paar(
                "Keine Internetverbindung. Dein Konto bleibt gespeichert.",
                "No internet connection. Your account stays saved.",
            ),
            Self::Netz { adresse, grund } => match grund {
                Netzgrund::Gesperrt => (
                    format!("Dieses Netz lässt {adresse} nicht durch. Das ist in Schulen und bei WLANs mit Anmeldeseite häufig. Melde dich im WLAN an oder nimm ein anderes Netz."),
                    format!("This network does not let {adresse} through. That is common in schools and on Wi-Fi with a login page. Log in to the Wi-Fi or use another network."),
                ),
                Netzgrund::Namensaufloesung => (
                    format!("Die Adresse {adresse} wurde nicht gefunden (Namensauflösung). Vielleicht sperrt dein Netz sie. Versuche ein anderes Netz."),
                    format!("The address {adresse} could not be found (name lookup). Your network may be blocking it. Try another network."),
                ),
                Netzgrund::Zeitueberschreitung => (
                    format!("{adresse} antwortet nicht (Zeitüberschreitung). Prüfe die Verbindung und versuche es noch einmal."),
                    format!("{adresse} is not answering (timeout). Check your connection and try again."),
                ),
                Netzgrund::Abgelehnt => (
                    format!("Die Verbindung zu {adresse} wurde abgelehnt. Vielleicht sperrt dein Netz oder eine Firewall sie."),
                    format!("The connection to {adresse} was refused. Your network or a firewall may be blocking it."),
                ),
                Netzgrund::Zertifikat => (
                    format!("Die Verbindung zu {adresse} ist nicht sicher (Zertifikat). Prüfe Datum und Uhrzeit des PCs. In Schulnetzen oder mit manchen Schutzprogrammen hilft ein anderes Netz."),
                    format!("The connection to {adresse} is not secure (certificate). Check the date and time on your PC. On school networks or with some security tools, another network helps."),
                ),
                Netzgrund::Sonstiges => (
                    format!("Die Verbindung zu {adresse} ist abgebrochen. Bitte versuche es noch einmal."),
                    format!("The connection to {adresse} was interrupted. Please try again."),
                ),
            },
            Self::ZuVieleAnfragen => paar(
                "Microsoft bremst gerade wegen zu vieler Anfragen. Warte ein paar Minuten.",
                "Microsoft is limiting requests right now. Wait a few minutes.",
            ),
            Self::DienstGestoert { adresse } => (
                format!("{adresse} hat gerade eine Störung. Versuche es später noch einmal."),
                format!("{adresse} is having problems right now. Try again later."),
            ),
            Self::UnerwarteteAntwort { adresse, status } => (
                format!("{adresse} hat unerwartet geantwortet (Status {status}). Versuche es später noch einmal."),
                format!("{adresse} answered unexpectedly (status {status}). Try again later."),
            ),
            Self::KeinXboxProfil => paar(
                "Dieses Microsoft-Konto hat noch kein Xbox-Profil. Melde dich einmal auf xbox.com an, lege das Profil an und versuche es dann noch einmal.",
                "This Microsoft account has no Xbox profile yet. Sign in once at xbox.com, create the profile, then try again.",
            ),
            Self::Kinderkonto => paar(
                "Das ist ein Kinderkonto. Ein Elternteil muss es unter account.microsoft.com/family zur Familie hinzufügen und das Spielen erlauben.",
                "This is a child account. A parent has to add it to a family at account.microsoft.com/family and allow playing.",
            ),
            Self::LandNichtUnterstuetzt => paar(
                "Xbox Live gibt es im Land dieses Kontos nicht, deshalb klappt die Anmeldung nicht. Prüfe das Land in deinem Microsoft-Konto.",
                "Xbox Live is not available in this account's country, so signing in does not work. Check the country in your Microsoft account.",
            ),
            Self::AltersnachweisNoetig => paar(
                "Xbox verlangt für dieses Konto einen Altersnachweis. Melde dich auf xbox.com an und folge den Schritten, am besten mit deinen Eltern.",
                "Xbox requires age verification for this account. Sign in at xbox.com and follow the steps, ideally with your parents.",
            ),
            Self::XboxGesperrt => paar(
                "Dieses Konto ist bei Xbox gesperrt. Näheres steht auf xbox.com unter „Durchsetzung“.",
                "This account is banned from Xbox. See enforcement on xbox.com for details.",
            ),
            Self::XboxAbgelehnt { code } => (
                format!("Xbox hat die Anmeldung abgelehnt (Code {code}). Prüfe dein Konto auf xbox.com."),
                format!("Xbox rejected the sign-in (code {code}). Check your account at xbox.com."),
            ),
            Self::KeinMinecraft => paar(
                "Dieses Konto besitzt kein Minecraft. Hast du vielleicht ein anderes Microsoft-Konto, mit dem Minecraft gekauft wurde?",
                "This account does not own Minecraft. Do you have another Microsoft account that was used to buy it?",
            ),
            Self::NurBedrock => paar(
                "Dieses Konto besitzt nur die Bedrock-Edition. Für den Salami Client brauchst du die Java-Edition.",
                "This account only owns Bedrock Edition. Salami Client needs Java Edition.",
            ),
            Self::KeinSpielername => paar(
                "Für dieses Konto gibt es noch keinen Minecraft-Spielernamen. Starte einmal den offiziellen Minecraft Launcher, wähle einen Namen und versuche es dann noch einmal.",
                "This account has no Minecraft player name yet. Start the official Minecraft Launcher once, choose a name, then try again.",
            ),
            Self::KeinKonto => paar(
                "Es ist kein Konto angemeldet.",
                "No account is signed in.",
            ),
            Self::NeuanmeldungNoetig => paar(
                "Bitte melde dich mit diesem Konto einmal neu an.",
                "Please sign in to this account again.",
            ),
            Self::KontodateiNichtLesbar => paar(
                "Die Kontodatei kann gerade nicht gelesen werden. Sie wurde nicht verändert.",
                "The account file cannot be read right now. It was not changed.",
            ),
            Self::KontodateiZuNeu => paar(
                "Die Kontodatei stammt von einer neueren Fassung des Launchers. Bitte aktualisiere ihn.",
                "The account file was written by a newer launcher. Please update.",
            ),
            Self::KontodateiKaputt => paar(
                "Die Kontodatei ist beschädigt.",
                "The account file is damaged.",
            ),
            Self::SchluesselbundGesperrt => paar(
                "Der Schlüsselbund des Systems ist gesperrt oder antwortet nicht. Entsperre ihn und versuche es noch einmal.",
                "The system keychain is locked or not responding. Unlock it and try again.",
            ),
            Self::PasswortNoetig => paar(
                "Bitte gib das Passwort des Sticks ein.",
                "Please enter the stick password.",
            ),
            Self::PasswortKurz => paar(
                "Das Passwort braucht mindestens 8 Zeichen.",
                "The password needs at least 8 characters.",
            ),
            Self::PasswortFalsch => paar(
                "Das Passwort stimmt nicht, oder die Kontodatei des Sticks ist beschädigt.",
                "The password is wrong, or the stick's account file is damaged.",
            ),
            Self::AlteDateiGeschuetzt => paar(
                "Die Konten des alten Launchers konnten nicht gelesen werden. Bitte melde dich neu an.",
                "The accounts of the old launcher could not be read. Please sign in again.",
            ),
            Self::Datei { pfad, art } => (
                format!("Die Datei {} konnte nicht gelesen oder geschrieben werden ({art}). Prüfe Speicherplatz und Rechte.", pfad.display()),
                format!("The file {} could not be read or written ({art}). Check disk space and permissions.", pfad.display()),
            ),
        };
        match sprache {
            Sprache::Deutsch => de,
            Sprache::Englisch => en,
        }
    }
}

fn paar(de: &str, en: &str) -> (String, String) {
    (de.to_owned(), en.to_owned())
}

impl fmt::Display for Fehler {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.text(Sprache::Deutsch))
    }
}

impl std::error::Error for Fehler {}

pub type Ergebnis<T> = Result<T, Fehler>;
