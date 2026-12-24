//! Echter Gesamtlauf mit Testkonto, siehe README:
//! probe <Datenordner> <Beilagen> <Sekunden im Spiel> <Bild> [abgeschaltete Mods: Kennung im Pack oder Titel …]
//! Das Profil „Probe <Version>“ entsteht beim ersten Aufruf samt Mod Menu und Sodium von Modrinth.
//! `PROBE_MC` wählt die Minecraft-Version (sonst 1.21.11).

use salami_app_kern::{App, Aufbau, Kontowahl, Startwunsch, Vorgang};
use salami_auth::Systemschutz;
use salami_core::Ereignis;
use salami_daten::modell::{InhaltArt, Lader, PackMod, Profil, Speicher};
use salami_inhalte::plattform::Plattform;
use salami_inhalte::Wunsch;
use std::sync::Arc;
use std::time::Duration;

fn main() {
    salami_core::begleiter::aufruf();
    let laufzeit = tokio::runtime::Runtime::new().unwrap();
    if let Err(f) = laufzeit.block_on(probe()) {
        eprintln!("{f}");
        std::process::exit(1);
    }
}

async fn probe() -> salami_app_kern::Ergebnis<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [wurzel, beilagen, sekunden, bild, aus @ ..] = &args[..] else {
        panic!("probe <Daten> <Beilagen> <Sekunden> <Bild> [Pack-Mod aus …]");
    };
    let mc = std::env::var("PROBE_MC").unwrap_or_else(|_| "1.21.11".into());
    let name = format!("Probe {mc}");
    let mut aufbau = Aufbau::neu(wurzel, beilagen);
    aufbau.schutz = Box::new(Systemschutz::mit_speicher(wurzel, None));
    let (app, _) = App::oeffnen(aufbau).await?;
    let v = Vorgang::neu(Arc::new(|e| {
        if let Ereignis::Schritt { schritt } = e {
            println!("Schritt {schritt:?}");
        }
    }));
    let da = app.lesen(|d| d.profile()).await?.profile;
    let id = match da.iter().find(|p| p.name == name) {
        Some(p) => p.id,
        None => {
            let mut p = Profil::neu(&name, &mc, Lader::Fabric);
            p.client_pack = true;
            p.settings.memory = Some(Speicher {
                min: 1500,
                max: 1500,
            });
            let id = app.lesen(move |d| d.anlegen(p, &[], None)).await?.id;
            let mods = ["mOgUt4GM", "AANobbMI"].map(|projekt| Wunsch {
                plattform: Plattform::Modrinth,
                projekt: projekt.into(),
                version: None,
                art: InhaltArt::Mod,
            });
            let plan = app.planen(id, &mods, &v).await?;
            for x in &plan.posten {
                println!("Installiert: {} {}", x.titel, x.version.datei.name);
            }
            app.installieren(id, &plan, &v).await?;
            id
        }
    };
    let aus = aus.to_vec();
    for i in app.lesen(move |d| d.inhalte(id)).await?.inhalte {
        let titel = i.display_name.unwrap_or_default();
        app.schalten(id, i.id, !aus.contains(&titel)).await?;
    }
    app.profil_aendern(id, None, move |p| {
        let weg = aus.iter().map(|m| PackMod {
            mod_id: m.clone(),
            game_version: mc.clone(),
            loader: Lader::Fabric,
        });
        p.disabled_pack_mods = weg.collect();
    })
    .await?;
    let profil = app.lesen(move |d| d.profil(id)).await?;
    let vorher = profil.playtime_seconds;
    // Sonst verdeckt Minecrafts Begrüßung beim ersten Start das Hauptmenü.
    let optionen = std::path::Path::new(wurzel)
        .join("profiles")
        .join(&profil.path)
        .join("options.txt");
    if !optionen.exists() {
        std::fs::create_dir_all(optionen.parent().unwrap()).unwrap();
        std::fs::write(&optionen, "onboardAccessibility:false\n").unwrap();
    }
    let wunsch = Startwunsch {
        konto: Kontowahl::Test,
        ..Default::default()
    };
    let g = app.starten(id, wunsch, &v).await?;
    println!(
        "Lauf {} mit {:?}, Hinweise {:?}",
        g.lauf.id, g.lauf.lader, g.hinweise
    );
    tokio::time::sleep(Duration::from_secs(sekunden.parse().expect("Zahl"))).await;
    println!("Läuft noch: {}", app.laufende().len());
    let bild = tokio::process::Command::new("import")
        .args(["-window", "root", bild])
        .status()
        .await;
    println!("Bild: {bild:?}");
    app.beenden(&g.lauf.id).await?;
    let ende = app.spielende(&g.lauf.id).await?;
    let p = app.lesen(move |d| d.profil(id)).await?;
    println!("Ende {:?}", ende.lauf.ende);
    println!("Spielzeit {vorher} -> {} s", p.playtime_seconds);
    Ok(())
}
