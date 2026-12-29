//! Baut aus Installation und Wünschen die Java- und Spielargumente.

use crate::installieren::Installation;
use crate::java::base64_schuetzen;
use crate::konto::Konto;
use crate::lader::Laderart;
use crate::manifest::{auswerten, vergleichen, Merkmale};
use crate::system::Betriebssystem;
use crate::{Ergebnis, Fehler};
use std::cmp::Ordering;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fenster {
    Standard,
    Groesse { breite: u32, hoehe: u32 },
    Vollbild,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Direktstart {
    /// Ordnername der Welt
    Welt(String),
    Server {
        rechner: String,
        port: Option<u16>,
    },
}

impl Direktstart {
    /// Wie im Profil gespeichert: mit Punkt ein Server, sonst eine Welt.
    pub fn lesen(text: &str) -> Ergebnis<Self> {
        let text = text.trim();
        if !text.contains('.') {
            return Ok(Self::Welt(text.into()));
        }
        Self::server(text)
    }

    pub fn server(text: &str) -> Ergebnis<Self> {
        let ungueltig = || Fehler::Eingabe {
            grund: (
                format!("„{text}“ ist keine Serveradresse."),
                format!("“{text}” is not a server address."),
            )
                .into(),
        };
        let (rechner, port) = match text.rsplit_once(':') {
            Some((r, p)) if !r.contains(':') || r.ends_with(']') => {
                (r, Some(p.parse().map_err(|_| ungueltig())?))
            }
            _ => (text, None),
        };
        if rechner.is_empty() || rechner.starts_with('-') || rechner.contains(char::is_whitespace) {
            return Err(ungueltig());
        }
        Ok(Self::Server {
            rechner: rechner.into(),
            port,
        })
    }
}

/// Angaben an die Salami-Mod. Was fehlt, entscheidet die Mod selbst.
#[derive(Clone, Debug, Default)]
pub struct ModEigenschaften {
    pub theme: Option<String>,
    pub cape: Option<String>,
    pub capes_ordner: Option<PathBuf>,
    pub capes_adresse: Option<String>,
    pub profile_ordner: Option<PathBuf>,
}

impl ModEigenschaften {
    fn argumente(&self) -> Vec<String> {
        let pfad = |p: &Option<PathBuf>| p.as_ref().map(|p| p.to_string_lossy().into_owned());
        [
            ("theme", self.theme.clone()),
            ("cape", self.cape.clone()),
            ("capes.dir", pfad(&self.capes_ordner)),
            ("capes.url", self.capes_adresse.clone()),
            ("profiles.dir", pfad(&self.profile_ordner)),
        ]
        .into_iter()
        .filter_map(|(name, wert)| Some(format!("-Dsalami.{name}={}", wert?)))
        .collect()
    }
}

#[derive(Clone, Debug)]
pub struct Spieloptionen {
    /// MiB
    pub speicher_min: Option<u32>,
    pub speicher_max: u32,
    pub fenster: Fenster,
    pub direkt: Option<Direktstart>,
    /// Ersetzt die Java-Vorgaben des Launchers.
    pub eigene_jvm: Vec<String>,
    pub eigene_spiel: Vec<String>,
    pub mod_eigenschaften: ModEigenschaften,
    /// Befehl des Spielers, der Java startet, z. B. `gamemoderun`. Java samt Argumenten kommt dahinter.
    pub huelle: Vec<String>,
    /// Befehl des Spielers nach dem Ende. Der Begleiter ruft ihn auf, also auch ohne offenen Launcher.
    pub danach: Vec<String>,
}

impl Default for Spieloptionen {
    fn default() -> Self {
        Self {
            speicher_min: None,
            speicher_max: 4096,
            fenster: Fenster::Standard,
            direkt: None,
            eigene_jvm: vec![],
            eigene_spiel: vec![],
            mod_eigenschaften: Default::default(),
            huelle: vec![],
            danach: vec![],
        }
    }
}

/// Fertiger Befehl. Enthält den Zugangstoken, deshalb ohne `Debug`.
pub struct Startbefehl {
    pub jvm: Vec<String>,
    pub hauptklasse: String,
    pub spiel: Vec<String>,
}

impl Startbefehl {
    pub fn alle(self) -> Vec<String> {
        let mut a = self.jvm;
        a.push(self.hauptklasse);
        a.extend(self.spiel);
        a
    }
}

/// Vorgaben für Versionen, deren Manifest selbst keine nennt.
const VORGABEN: [&str; 6] = [
    "-XX:+UnlockExperimentalVMOptions",
    "-XX:+UseG1GC",
    "-XX:G1NewSizePercent=20",
    "-XX:G1ReservePercent=20",
    "-XX:MaxGCPauseMillis=50",
    "-XX:G1HeapRegionSize=32M",
];

/// Mojangs Vorgaben ohne deren Speichergrenzen: Sie stünden hinter denen des Spielers und würden bei Java gewinnen.
/// Statt ZGC gilt G1 wie vor 26.1, denn ZGC arbeitet neben dem Spiel weiter und kostet dort Bilder.
fn schonend(mut v: Vec<String>) -> Vec<String> {
    const SPEICHER: [&str; 4] = [
        "-Xms",
        "-Xmx",
        "-XX:ErgoHeapSizeLimit",
        "-XX:MaxRAMPercentage",
    ];
    v.retain(|a| !SPEICHER.iter().any(|s| a.starts_with(s)));
    let vorher = v.len();
    v.retain(|a| a != "-XX:+UseZGC");
    if v.len() < vorher {
        v.extend(VORGABEN.map(Into::into));
    }
    v
}

pub fn welt_direkt_moeglich(i: &Installation) -> bool {
    kennt(i, "--quickPlaySingleplayer")
}

fn kennt(i: &Installation, argument: &str) -> bool {
    let text = serde_json::to_string(&i.manifest.arguments).unwrap_or_default();
    text.contains(argument)
}

pub fn bauen(
    i: &Installation,
    o: &Spieloptionen,
    konto: &Konto,
    spielordner: &Path,
    assets: &Path,
    modliste: Option<&Path>,
) -> Ergebnis<Startbefehl> {
    if o.speicher_max < 512 || o.speicher_min.is_some_and(|m| m > o.speicher_max) {
        return Err(Fehler::Eingabe {
            grund: (
                format!("{} MB Arbeitsspeicher", o.speicher_max),
                format!("{} MB of memory", o.speicher_max),
            )
                .into(),
        });
    }
    let p = &i.plattform;
    let m = &i.manifest;
    let text = |p: &Path| p.to_string_lossy().into_owned();
    let klassenpfad: Vec<_> = i.klassenpfad.iter().map(|p| text(p)).collect();

    let mut merkmale = Merkmale::new();
    let mut werte: BTreeMap<&str, String> = [
        ("auth_player_name", konto.name().to_owned()),
        ("auth_uuid", konto.uuid().to_owned()),
        ("auth_access_token", konto.token().zeigen().to_owned()),
        (
            "auth_session",
            format!("token:{}:{}", konto.token().zeigen(), konto.uuid()),
        ),
        ("auth_xuid", String::new()),
        ("clientid", String::new()),
        ("user_type", "msa".into()),
        ("user_properties", "{}".into()),
        ("version_name", m.id.clone()),
        ("version_type", m.art.clone()),
        ("game_directory", text(spielordner)),
        ("assets_root", text(assets)),
        (
            "assets_index_name",
            i.assets.as_ref().map_or("legacy", |a| &a.id).to_owned(),
        ),
        (
            "game_assets",
            text(
                &i.assets
                    .as_ref()
                    .map_or(assets.join("virtual/legacy"), |a| {
                        a.alter_ordner(assets, spielordner)
                    }),
            ),
        ),
        ("natives_directory", text(&i.natives)),
        ("library_directory", text(&i.bibliotheken)),
        ("classpath_separator", p.pfadtrenner().into()),
        ("classpath", klassenpfad.join(p.pfadtrenner())),
        ("launcher_name", "SalamiClient".into()),
        ("launcher_version", env!("CARGO_PKG_VERSION").into()),
    ]
    .into();

    let mut hinten = vec![];
    match o.fenster {
        Fenster::Standard => {}
        Fenster::Vollbild => hinten.push("--fullscreen".to_owned()),
        Fenster::Groesse { breite, hoehe } => {
            werte.insert("resolution_width", breite.to_string());
            werte.insert("resolution_height", hoehe.to_string());
            merkmale.insert("has_custom_resolution".into(), true);
            if !kennt(i, "${resolution_width}") {
                hinten.extend([
                    "--width".into(),
                    breite.to_string(),
                    "--height".into(),
                    hoehe.to_string(),
                ]);
            }
        }
    }
    match &o.direkt {
        Some(Direktstart::Welt(welt)) if welt_direkt_moeglich(i) => {
            werte.insert("quickPlaySingleplayer", welt.clone());
            merkmale.insert("is_quick_play_singleplayer".into(), true);
        }
        Some(Direktstart::Server { rechner, port }) => {
            if kennt(i, "--quickPlayMultiplayer") {
                let port = port.map(|p| format!(":{p}")).unwrap_or_default();
                werte.insert("quickPlayMultiplayer", format!("{rechner}{port}"));
                merkmale.insert("is_quick_play_multiplayer".into(), true);
            } else {
                hinten.extend(["--server".into(), rechner.clone()]);
                hinten.extend(["--port".into(), port.unwrap_or(25565).to_string()]);
            }
        }
        _ => {}
    }

    let mut jvm = vec![];
    if let Some(min) = o.speicher_min {
        jvm.push(format!("-Xms{min}M"));
    }
    jvm.push(format!("-Xmx{}M", o.speicher_max));
    let vorgaben = m
        .arguments
        .as_ref()
        .map(|a| auswerten(&a.vorgaben, p, &merkmale));
    match vorgaben {
        _ if !o.eigene_jvm.is_empty() => jvm.extend(o.eigene_jvm.iter().cloned()),
        Some(v) if !v.is_empty() => jvm.extend(schonend(v)),
        _ => jvm.extend(VORGABEN.map(Into::into)),
    }

    // Forge erkennt die unveränderte Spieldatei an ${version_name}.jar; hier heißt sie wie Minecraft.
    let id = werte.insert("version_name", i.minecraft.clone());
    // Eigene Argumente und Pfade nie als Vorlage lesen, nur die aus dem Manifest.
    let aus_manifest = |werte: &BTreeMap<_, _>, a: Vec<String>| {
        a.into_iter()
            .map(|a| einsetzen(&a, werte))
            .collect::<Vec<_>>()
    };
    match &m.arguments {
        Some(a) if !a.jvm.is_empty() => {
            jvm.extend(aus_manifest(&werte, auswerten(&a.jvm, p, &merkmale)))
        }
        _ => {
            if p.system == Betriebssystem::Windows {
                jvm.push("-XX:HeapDumpPath=MojangTricksIntelDriversForPerformance_javaw.exe_minecraft.exe.heapdump".into());
            }
            jvm.extend(aus_manifest(
                &werte,
                vec![
                    "-Djava.library.path=${natives_directory}".into(),
                    "-Dminecraft.launcher.brand=${launcher_name}".into(),
                    "-Dminecraft.launcher.version=${launcher_version}".into(),
                    "-cp".into(),
                    "${classpath}".into(),
                ],
            ));
        }
    }
    jvm.extend(i.protokoll.clone());
    // Vor Java 18 nimmt Java sonst die Kodierung des Systems, unter Windows meist nicht UTF-8.
    jvm.push("-Dfile.encoding=UTF-8".into());
    let liste = match i.lader.as_ref().map(|l| l.art) {
        Some(Laderart::Fabric) => Some("fabric.addMods"),
        Some(Laderart::Quilt) => Some("loader.addMods"),
        _ => None,
    };
    if let Some(name) = liste {
        jvm.extend(o.mod_eigenschaften.argumente());
        jvm.extend(modliste.map(|l| format!("-D{name}=@{}", l.display())));
    }
    // Hinter den Argumenten des Spielers, denn bei Java gilt das letzte.
    if base64_schuetzen(&i.java) {
        jvm.push("-XX:-UseBASE64Intrinsics".into());
    }

    werte.extend(id.map(|id| ("version_name", id)));
    let mut spiel = match (&m.minecraft_arguments, &m.arguments) {
        (Some(alt), _) => aus_manifest(&werte, alt.split_whitespace().map(Into::into).collect()),
        (None, Some(a)) => aus_manifest(&werte, auswerten(&a.game, p, &merkmale)),
        (None, None) => vec![],
    };
    spiel.extend(hinten);
    spiel.extend(o.eigene_spiel.iter().cloned());
    Ok(Startbefehl {
        jvm,
        hauptklasse: m.main_class.clone(),
        spiel,
    })
}

/// Ersetzt `${name}` in einem Durchgang; Unbekanntes wird leer.
fn einsetzen(vorlage: &str, werte: &BTreeMap<&str, String>) -> String {
    let mut raus = String::new();
    let mut rest = vorlage;
    while let Some(anfang) = rest.find("${") {
        let Some(laenge) = rest[anfang..].find('}') else {
            break;
        };
        raus.push_str(&rest[..anfang]);
        let name = &rest[anfang + 2..anfang + laenge];
        raus.push_str(werte.get(name).map_or("", String::as_str));
        rest = &rest[anfang + laenge + 1..];
    }
    raus + rest
}

/// Zerlegt eine Eingabezeile mit Anführungszeichen in einzelne Argumente.
pub fn zerlegen(zeile: &str) -> Vec<String> {
    let mut raus = vec![];
    let mut wort: Option<String> = None;
    let mut zeichen = None;
    for c in zeile.chars() {
        match (zeichen, c) {
            (Some(z), c) if c == z => zeichen = None,
            (None, '"' | '\'') => {
                zeichen = Some(c);
                wort.get_or_insert_default();
            }
            (None, c) if c.is_whitespace() => raus.extend(wort.take()),
            (_, c) => wort.get_or_insert_default().push(c),
        }
    }
    raus.extend(wort);
    raus
}

/// Inhalt einer Java-Argumentdatei (`java @datei`, ab Java 9).
pub fn argumentdatei(argumente: &[String]) -> String {
    let mut raus = String::new();
    for a in argumente {
        raus.push('"');
        for c in a.chars() {
            match c {
                '\\' | '"' => raus.extend(['\\', c]),
                '\n' => raus.push_str("\\n"),
                '\r' => raus.push_str("\\r"),
                c => raus.push(c),
            }
        }
        raus.push_str("\"\n");
    }
    raus
}

/// Fabric-Mindestversion erfüllt?
pub(crate) fn mindestens(version: &str, noetig: &str) -> bool {
    vergleichen(version, noetig) != Ordering::Less
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::java::Java;
    use crate::konto::beispiel;
    use crate::lader::Modlader;
    use crate::manifest::tests::rechner;
    use crate::system::{Bauart, Betriebssystem::*};

    fn installation(json: &str, system: Betriebssystem) -> Installation {
        Installation {
            minecraft: "x".into(),
            lader: None,
            manifest: serde_json::from_str(json).unwrap(),
            plattform: rechner(system, Bauart::X64, "10.0.22631"),
            java: Java {
                programm: "/java".into(),
                haupt: 21,
                bauart: Bauart::X64,
                version: Some("21.0.13.1".into()),
            },
            klassenpfad: vec!["/ä b/a.jar".into(), "/c.jar".into()],
            bibliotheken: "/lib".into(),
            natives: "/n".into(),
            assets: None,
            protokoll: Some("-Dlog=/l.xml".into()),
        }
    }

    fn bau(i: &Installation, o: &Spieloptionen) -> Startbefehl {
        bauen(
            i,
            o,
            &beispiel(),
            Path::new("/spiel"),
            Path::new("/assets"),
            Some(Path::new("/m.txt")),
        )
        .unwrap()
    }

    const NEU: &str = r#"{"id":"1.21.11","type":"release","mainClass":"Main","arguments":{
      "default-user-jvm":[{"value":["-XX:Vorgabe"]},{"rules":[{"action":"allow","os":{"name":"osx"}}],"value":["-XX:Mac"]}],
      "game":["--username","${auth_player_name}","--accessToken","${auth_access_token}","--clientId","${clientid}",
        {"rules":[{"action":"allow","features":{"is_demo_user":true}}],"value":"--demo"},
        {"rules":[{"action":"allow","features":{"has_custom_resolution":true}}],"value":["--width","${resolution_width}","--height","${resolution_height}"]},
        {"rules":[{"action":"allow","features":{"is_quick_play_singleplayer":true}}],"value":["--quickPlaySingleplayer","${quickPlaySingleplayer}"]},
        {"rules":[{"action":"allow","features":{"is_quick_play_multiplayer":true}}],"value":["--quickPlayMultiplayer","${quickPlayMultiplayer}"]}],
      "jvm":["-Djava.library.path=${natives_directory}/java","-cp","${classpath}"]}}"#;
    const ALT: &str = r#"{"id":"1.8.9","type":"release","mainClass":"Main",
      "minecraftArguments":"--username ${auth_player_name} --gameDir ${game_directory} --userProperties ${user_properties} ${auth_session}"}"#;

    #[test]
    fn neues_format() {
        let mut i = installation(NEU, Linux);
        i.lader = Some(Modlader {
            art: Laderart::Fabric,
            version: "0.20.1".into(),
        });
        let o = Spieloptionen {
            speicher_max: 1500,
            fenster: Fenster::Groesse {
                breite: 1280,
                hoehe: 720,
            },
            direkt: Some(Direktstart::Welt("Meine ${x} Welt".into())),
            mod_eigenschaften: ModEigenschaften {
                theme: Some("salami".into()),
                capes_ordner: Some("/capes ä".into()),
                ..Default::default()
            },
            ..Default::default()
        };
        let b = bau(&i, &o);
        for da in [
            "-Xmx1500M",
            "-XX:Vorgabe",
            "-Djava.library.path=/n/java",
            "/ä b/a.jar:/c.jar",
            "-Dlog=/l.xml",
            "-Dsalami.theme=salami",
            "-Dsalami.capes.dir=/capes ä",
            "-Dfabric.addMods=@/m.txt",
        ] {
            assert!(b.jvm.iter().any(|a| a == da), "{da}");
        }
        assert!(!b.jvm.iter().any(|a| a == "-XX:Mac"));
        let token = beispiel().token().zeigen().to_owned();
        assert_eq!(
            b.spiel,
            [
                "--username",
                "Alex",
                "--accessToken",
                &token,
                "--clientId",
                "",
                "--width",
                "1280",
                "--height",
                "720",
                "--quickPlaySingleplayer",
                "Meine ${x} Welt"
            ]
        );
    }

    #[test]
    fn altes_format() {
        let i = installation(ALT, Windows);
        let o = Spieloptionen {
            fenster: Fenster::Groesse {
                breite: 800,
                hoehe: 600,
            },
            direkt: Some(Direktstart::server("mc.example.org").unwrap()),
            eigene_spiel: vec!["--extra".into()],
            ..Default::default()
        };
        let b = bau(&i, &o);
        let cp = b.jvm.iter().position(|a| a == "-cp").unwrap();
        assert_eq!(b.jvm[cp + 1], "/ä b/a.jar;/c.jar");
        assert!(
            b.jvm.iter().any(|a| a == "-Djava.library.path=/n")
                && b.jvm.iter().any(|a| a == "-XX:+UseG1GC")
        );
        assert!(
            !b.jvm.iter().any(|a| a.contains("fabric")),
            "ohne Fabric keine Mods"
        );
        assert_eq!(
            &b.spiel[..6],
            [
                "--username",
                "Alex",
                "--gameDir",
                "/spiel",
                "--userProperties",
                "{}"
            ]
        );
        assert!(b.spiel[6].starts_with("token:eyJ"));
        assert_eq!(
            &b.spiel[7..],
            [
                "--width",
                "800",
                "--height",
                "600",
                "--server",
                "mc.example.org",
                "--port",
                "25565",
                "--extra"
            ]
        );
        assert!(!welt_direkt_moeglich(&i));
    }

    #[test]
    fn forge_bekommt_bibliotheken_und_namen_der_spieldatei() {
        let json = r#"{"id":"1.20.1-forge-47","mainClass":"B","arguments":{
          "game":["${version_name}"],"jvm":["-Dl=${library_directory}","-Di=a,${version_name}.jar"]}}"#;
        let mut i = installation(json, Linux);
        i.minecraft = "1.20.1".into();
        i.lader = Some(Modlader {
            art: Laderart::Forge,
            version: "47".into(),
        });
        let b = bau(&i, &Spieloptionen::default());
        for da in ["-Dl=/lib", "-Di=a,1.20.1.jar"] {
            assert!(b.jvm.iter().any(|a| a == da), "{da}");
        }
        assert!(!b.jvm.iter().any(|a| a.contains("addMods")));
        assert_eq!(b.spiel, ["1.20.1-forge-47"]);
    }

    #[test]
    fn mojangs_vorgaben_lassen_dem_spieler_den_speicher() {
        let json = r#"{"id":"26.3","mainClass":"M","arguments":{"game":[],"jvm":["-cp","${classpath}"],
          "default-user-jvm":[{"value":["-Xms2G","-Xmx4G","-XX:+UseCompactObjectHeaders"]},{"value":["-XX:+UseZGC"]}]}}"#;
        let o = Spieloptionen {
            speicher_min: Some(1024),
            speicher_max: 6000,
            ..Default::default()
        };
        let jvm = bau(&installation(json, Windows), &o).jvm;
        let speicher: Vec<_> = jvm.iter().filter(|a| a.starts_with("-Xm")).collect();
        assert_eq!(speicher, ["-Xms1024M", "-Xmx6000M"]);
        let da = |t: &str| jvm.iter().filter(|a| *a == t).count();
        assert_eq!(da("-XX:+UseCompactObjectHeaders"), 1);
        assert_eq!((da("-XX:+UseZGC"), da("-XX:+UseG1GC")), (0, 1));
    }

    #[test]
    fn eigene_java_argumente_ersetzen_vorgaben() {
        let o = Spieloptionen {
            eigene_jvm: vec!["-XX:+UseZGC".into()],
            ..Default::default()
        };
        let b = bau(&installation(NEU, Linux), &o);
        assert!(
            b.jvm.iter().any(|a| a == "-XX:+UseZGC") && !b.jvm.iter().any(|a| a == "-XX:Vorgabe")
        );
        let zu_wenig = Spieloptionen {
            speicher_max: 100,
            ..Default::default()
        };
        let i = installation(NEU, Linux);
        assert!(bauen(
            &i,
            &zu_wenig,
            &beispiel(),
            Path::new("/"),
            Path::new("/"),
            None
        )
        .is_err());
    }

    #[test]
    fn base64_schutz_hinter_den_eigenen_argumenten() {
        const AUS: &str = "-XX:-UseBASE64Intrinsics";
        let o = Spieloptionen {
            eigene_jvm: vec!["-XX:+UseBASE64Intrinsics".into()],
            ..Default::default()
        };
        let mut i = installation(NEU, Linux);
        assert!(!bau(&i, &o).jvm.iter().any(|a| a == AUS));
        for version in [Some("21.0.7".into()), None] {
            i.java.version = version;
            let jvm = bau(&i, &o).jvm;
            let ort = |t: &str| jvm.iter().position(|a| a == t).unwrap();
            assert!(ort(AUS) > ort(&o.eigene_jvm[0]));
        }
        i.java.haupt = 8;
        assert!(!bau(&i, &o).jvm.iter().any(|a| a == AUS));
    }

    #[test]
    fn direktstart_lesen() {
        assert_eq!(
            Direktstart::lesen("Neue Welt").unwrap(),
            Direktstart::Welt("Neue Welt".into())
        );
        let server = |rechner: &str, port| Direktstart::Server {
            rechner: rechner.into(),
            port,
        };
        assert_eq!(
            Direktstart::lesen("a.de:25582").unwrap(),
            server("a.de", Some(25582))
        );
        assert_eq!(
            Direktstart::server("[::1]:5").unwrap(),
            server("[::1]", Some(5))
        );
        assert!(Direktstart::server("a.de:x").is_err() && Direktstart::server("--demo").is_err());
    }

    #[test]
    fn zeilen_und_argumentdatei() {
        assert_eq!(zerlegen(r#"-Da="b c"  -x '' "#), ["-Da=b c", "-x", ""]);
        assert_eq!(
            argumentdatei(&[r#"C:\a "b""#.into(), "".into()]),
            "\"C:\\\\a \\\"b\\\"\"\n\"\"\n"
        );
    }
}
