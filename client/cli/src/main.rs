use clap::{Args, Parser, Subcommand};
use salami_core::argumente::{zerlegen, Direktstart, Fenster, ModEigenschaften, Spieloptionen};
use salami_core::installieren::Installationswunsch;
use salami_core::lader::{Laderart, Laderwahl, Laderwunsch};
use salami_core::lauf::{Endegrund, Lauf};
use salami_core::pack::Pack;
use salami_core::start::Startauftrag;
use salami_core::{begleiter, Abbruch, Ereignis, Ergebnis, Fehler, Kern, Konto, Ordner};
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;

/// Kleines Programm zum Ausprobieren des Launcher-Kerns.
#[derive(Parser)]
#[command(name = "salami-cli")]
struct Eingabe {
    /// Datenordner (vollständiger Pfad); absichtlich ohne Vorgabe
    #[arg(long)]
    daten: PathBuf,
    #[command(subcommand)]
    befehl: Befehl,
}

#[derive(Subcommand)]
enum Befehl {
    /// Minecraft-Versionen anzeigen
    Versionen {
        /// Auch Snapshots und alte Versionen
        #[arg(long)]
        alle: bool,
    },
    /// Versionen eines Modladers für eine Minecraft-Version anzeigen
    Lader { art: Art, minecraft: String },
    /// Version laden und prüfen
    Installieren {
        #[command(flatten)]
        version: VersionWahl,
        /// Auch Assets mit Prüfsumme prüfen
        #[arg(long)]
        gruendlich: bool,
    },
    /// Installieren und starten. Das Konto kommt als JSON über die Standardeingabe:
    /// {"name","uuid","token","ablauf"}, dazu "offline": true für ein zuletzt bestätigtes
    Starten(Box<Start>),
    /// Laufende Spiele anzeigen
    Laufende,
    /// Spiel beenden
    Beenden { id: String },
    /// Protokoll eines Laufs ausgeben
    Protokoll { id: String },
}

#[derive(Clone, Copy, clap::ValueEnum)]
#[value(rename_all = "lower")]
enum Art {
    Fabric,
    Quilt,
    NeoForge,
    Forge,
}

impl From<Art> for Laderart {
    fn from(a: Art) -> Self {
        match a {
            Art::Fabric => Self::Fabric,
            Art::Quilt => Self::Quilt,
            Art::NeoForge => Self::NeoForge,
            Art::Forge => Self::Forge,
        }
    }
}

#[derive(Args)]
struct VersionWahl {
    minecraft: String,
    /// Mit Fabric, wahlweise mit fester Loader-Version
    #[arg(long, num_args = 0..=1, default_missing_value = "")]
    fabric: Option<String>,
    /// Mit Quilt, sonst wie --fabric
    #[arg(long, num_args = 0..=1, default_missing_value = "", conflicts_with = "fabric")]
    quilt: Option<String>,
    /// Mit NeoForge
    #[arg(long, num_args = 0..=1, default_missing_value = "", conflicts_with_all = ["fabric", "quilt"])]
    neoforge: Option<String>,
    /// Mit Forge
    #[arg(long, num_args = 0..=1, default_missing_value = "", conflicts_with_all = ["fabric", "quilt", "neoforge"])]
    forge: Option<String>,
    /// Eigenes Java
    #[arg(long)]
    java: Option<PathBuf>,
}

impl VersionWahl {
    fn wunsch(self, gruendlich: bool) -> Installationswunsch {
        let lader = [
            (Laderart::Fabric, self.fabric),
            (Laderart::Quilt, self.quilt),
            (Laderart::NeoForge, self.neoforge),
            (Laderart::Forge, self.forge),
        ]
        .into_iter()
        .find_map(|(art, v)| Some((art, v?)))
        .map(|(art, v)| Laderwunsch {
            art,
            wahl: match v.as_str() {
                "" => Laderwahl::Empfohlen,
                _ => Laderwahl::Fest(v),
            },
        });
        Installationswunsch {
            minecraft: self.minecraft,
            lader,
            java: self.java,
            gruendlich,
        }
    }
}

#[derive(Args)]
struct Start {
    #[command(flatten)]
    version: VersionWahl,
    #[arg(long, default_value = "test")]
    profil: String,
    /// Spielordner; Vorgabe ist profiles/<profil> im Datenordner
    #[arg(long)]
    spielordner: Option<PathBuf>,
    /// Arbeitsspeicher in MB
    #[arg(long, default_value_t = 4096)]
    speicher: u32,
    /// Fenstergröße, z. B. 1280x720
    #[arg(long, value_parser = groesse, conflicts_with = "vollbild")]
    fenster: Option<Fenster>,
    #[arg(long)]
    vollbild: bool,
    /// Direkt in eine Welt (Ordnername)
    #[arg(long)]
    welt: Option<String>,
    /// Direkt auf einen Server
    #[arg(long, conflicts_with = "welt")]
    server: Option<String>,
    /// Eigene Java-Argumente in einer Zeile
    #[arg(long, allow_hyphen_values = true)]
    jvm: Option<String>,
    /// Salami-Pack laden; Ordner mit den mitgelieferten Mods
    #[arg(long, requires = "fabric")]
    pack: Option<PathBuf>,
    /// Mods des Packs abschalten
    #[arg(long)]
    ohne: Vec<String>,
    /// Weitere Mod-Dateien
    #[arg(long = "mod")]
    mods: Vec<PathBuf>,
    /// Aussehen der Salami-Mod
    #[arg(long)]
    look: Option<String>,
    /// Bis zum Ende des Spiels warten
    #[arg(long)]
    warten: bool,
    /// Ohne echtes Konto starten (nur in Testbauten)
    #[cfg(feature = "testkonto")]
    #[arg(long)]
    testkonto: bool,
}

fn groesse(text: &str) -> Result<Fenster, String> {
    let teile = text
        .split_once('x')
        .and_then(|(b, h)| Some((b.parse().ok()?, h.parse().ok()?)));
    let (breite, hoehe) = teile.ok_or("erwartet wird BREITExHÖHE")?;
    Ok(Fenster::Groesse { breite, hoehe })
}

#[derive(serde::Deserialize)]
struct Kontodaten {
    name: String,
    uuid: String,
    token: String,
    ablauf: i64,
    /// Gespeichertes Konto, das gerade nicht erneuert werden konnte
    #[serde(default)]
    offline: bool,
}

fn konto(s: &Start) -> Ergebnis<Konto> {
    #[cfg(feature = "testkonto")]
    if s.testkonto {
        return Ok(Konto::test());
    }
    let _ = s;
    let k: Kontodaten =
        serde_json::from_reader(std::io::stdin()).map_err(|_| Fehler::KontoUngueltig)?;
    let bauen = if k.offline {
        Konto::offline_zuletzt_bestaetigt
    } else {
        Konto::neu
    };
    bauen(&k.name, &k.uuid, &k.token, k.ablauf)
}

fn melden(e: Ereignis) {
    match e {
        Ereignis::Schritt { schritt } => eprintln!("== {schritt:?}"),
        Ereignis::Fortschritt {
            schritt,
            dateien,
            dateien_gesamt,
            bytes,
            bytes_gesamt,
        } => {
            let mb = |b| b as f64 / 1e6;
            eprint!(
                "\r{schritt:?}: {dateien}/{dateien_gesamt} Dateien, {:.1}/{:.1} MB ",
                mb(bytes),
                mb(bytes_gesamt)
            );
            if dateien == dateien_gesamt {
                eprintln!();
            }
        }
        Ereignis::Hinweis { hinweis } => eprintln!("Hinweis: {hinweis:?}"),
    }
}

fn zeigen(l: &Lauf) {
    let lader = l.lader.as_ref().map(|l| format!(" {l}"));
    let lader = lader.unwrap_or_default();
    let pid = l.spiel.as_ref().map_or(0, |s| s.pid);
    let mb = l.speicher().unwrap_or(0) / 1_000_000;
    println!(
        "{}  {}  Minecraft {}{lader}  Prozess {pid}  {mb} MB",
        l.id, l.profil, l.minecraft
    );
}

async fn starten(k: &Kern, s: Start) -> Ergebnis<()> {
    let konto = konto(&s)?;
    let direkt = match (&s.welt, &s.server) {
        (Some(w), _) => Some(Direktstart::Welt(w.clone())),
        (_, Some(a)) => Some(Direktstart::server(a)?),
        _ => None,
    };
    let sperre = k.sperren(&s.profil)?;
    let spielordner = match s.spielordner {
        Some(o) => o,
        None => k
            .ordner
            .wurzel
            .join("profiles")
            .join(salami_core::pfade::name_pruefen(&s.profil)?),
    };
    let i = k.installieren(&s.version.wunsch(false)).await?;
    let mut mods = s.mods;
    if let (Some(beilagen), Some(loader)) = (&s.pack, &i.lader) {
        let pack = Pack::eingebaut();
        let aus = s.ohne.into_iter().collect();
        let auswahl = pack.auswahl(&i.minecraft, &loader.version, &aus)?;
        mods.extend(k.pack_mods(&auswahl, beilagen).await?);
    }
    let auftrag = Startauftrag {
        profil: s.profil,
        spielordner,
        optionen: Spieloptionen {
            speicher_max: s.speicher,
            fenster: match s.vollbild {
                true => Fenster::Vollbild,
                false => s.fenster.unwrap_or(Fenster::Standard),
            },
            direkt,
            eigene_jvm: s.jvm.as_deref().map(zerlegen).unwrap_or_default(),
            mod_eigenschaften: ModEigenschaften {
                look: s.look,
                ..Default::default()
            },
            ..Default::default()
        },
        konto,
        mods,
        papierkorb: k.ordner.meta.join("trash"),
        umgebung: vec![],
        begleiter: None,
    };
    let lauf = k.starten(&i, auftrag, sperre).await?;
    zeigen(&lauf);
    if s.warten {
        let l = k.warten(&lauf.id).await?;
        match l.ende {
            Some(e) => {
                let art = match &e.grund {
                    Endegrund::Normal => "normal beendet".into(),
                    Endegrund::Beendet => "beendet".into(),
                    Endegrund::Absturz { bericht: Some(b) } => {
                        format!("abgestürzt, Bericht: {}", b.display())
                    }
                    Endegrund::Absturz { bericht: None } => "abgestürzt".into(),
                };
                println!(
                    "Nach {} s {art} (Code {:?}, Signal {:?})",
                    e.dauer_sekunden, e.code, e.signal
                );
            }
            None => println!("Ende unbekannt"),
        }
    }
    Ok(())
}

async fn ausfuehren(e: Eingabe) -> Ergebnis<()> {
    let abbruch = Abbruch::new();
    let strg_c = abbruch.clone();
    tokio::spawn(async move {
        if tokio::signal::ctrl_c().await.is_ok() {
            strg_c.cancel();
        }
        // Beim zweiten Mal, oder während auf das Spiel gewartet wird, sofort gehen.
        if tokio::signal::ctrl_c().await.is_ok() {
            std::process::exit(130);
        }
    });
    let k = Kern::neu(Ordner::neu(e.daten)?, Arc::new(melden), abbruch)?;
    match e.befehl {
        Befehl::Versionen { alle } => {
            let l = k.versionsliste().await?;
            println!(
                "Neueste: {} (Snapshot {})",
                l.latest.release, l.latest.snapshot
            );
            for v in l.versions.iter().filter(|v| alle || v.art == "release") {
                println!(
                    "{}  {}  {}",
                    v.id,
                    v.art,
                    v.release_time.get(..10).unwrap_or_default()
                );
            }
        }
        Befehl::Lader { art, minecraft } => {
            for v in k.lader_versionen(art.into(), &minecraft).await? {
                println!("{}{}", v.version, if v.stabil { "  (stabil)" } else { "" });
            }
        }
        Befehl::Installieren {
            version,
            gruendlich,
        } => {
            let i = k.installieren(&version.wunsch(gruendlich)).await?;
            println!(
                "Minecraft {} bereit, Modlader {}, Java {} ({})",
                i.minecraft,
                i.lader.map_or("keiner".into(), |l| l.to_string()),
                i.java.haupt,
                i.java.programm.display()
            );
        }
        Befehl::Starten(s) => starten(&k, *s).await?,
        Befehl::Laufende => k.laufende().iter().for_each(zeigen),
        Befehl::Beenden { id } => {
            k.beenden(&id).await?;
            println!("Beendet.");
        }
        Befehl::Protokoll { id } => {
            let mut marke = 0;
            loop {
                let a = k.protokoll(&id, marke, 1 << 20)?;
                let (text, neu) = (a.text, a.marke as i64);
                if neu == marke {
                    break;
                }
                print!("{text}");
                marke = neu;
            }
        }
    }
    Ok(())
}

#[tokio::main]
async fn main() -> ExitCode {
    begleiter::aufruf();
    match ausfuehren(Eingabe::parse()).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("Fehler: {e}");
            ExitCode::FAILURE
        }
    }
}
