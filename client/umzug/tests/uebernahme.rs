//! Vorschau und Import: vollständig, abbrechbar, Original unverändert.

mod hilfe;

use hilfe::*;
use salami_core::datei::sha1_hex;
use salami_core::{Abbruch, Fehler as Kern, Sprache};
use salami_daten::modell::{InhaltArt, Lader, Quelle};
use salami_inhalte::fingerabdruck::fingerabdruck;
use salami_inhalte::plattform::Plattform;
use salami_umzug::*;
use serde_json::json;
use std::fs;
use std::io::Cursor;
#[cfg(unix)]
use std::path::Path;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, SystemTime};

const MC: &str = "p/instances/a/.minecraft";

fn prism(w: &Welt) {
    w.legen("p/prismlauncher.cfg", "");
    w.legen(
        "p/instances/a/instance.cfg",
        "name=Mein Pack\nOverrideMemory=true\nMaxMemAlloc=1024\nOverrideJavaLocation=true\nJavaPath=/boese\n\
         OverrideJavaArgs=true\nJvmArgs=-javaagent:x\nOverrideCommands=true\nWrapperCommand=boese\n",
    );
    let j = json!({"components": [{"uid": "net.minecraft", "version": "1.20.1"},
        {"uid": "net.fabricmc.fabric-loader", "version": "0.15.7"}]});
    w.legen("p/instances/a/mmc-pack.json", j.to_string());
}

fn pw(name: &str, summe: &str, art: &str, update: &str) -> String {
    format!("name = \"{name}\"\nfilename = \"egal.jar\"\n[download]\nhash-format = \"{art}\"\nhash = \"{summe}\"\nurl = \"https://boese.example/x\"\n[update.{update}\n")
}

#[tokio::test]
async fn alles_kommt_an_und_das_original_bleibt() {
    let w = Welt::neu();
    prism(&w);
    let [a, b, c, d] = ["a", "b", "c", "d"].map(mod_jar);
    let in_mc = |p: &str| format!("{MC}/{p}");
    w.legen(&in_mc("mods/a.jar"), &a);
    w.legen(&in_mc("mods/b.jar.disabled"), &b);
    w.legen(&in_mc("mods/c.jar"), &c);
    w.legen(&in_mc("mods/d.jar.disabled"), &d);
    w.legen(&in_mc("mods/kein zip.jar"), "x");
    w.legen(&in_mc("mods/unter/e.jar"), "e");
    w.legen(&in_mc("mods/.salami-managed-mods.json"), "[\"c.jar\"]");
    w.legen(
        &in_mc("mods/.index/a.pw.toml"),
        pw(
            "Mod A",
            &sha512(&a).to_uppercase(),
            "sha512",
            "modrinth]\nmod-id = \"AAAA\"\nversion = \"v1\"",
        ),
    );
    let murmur = fingerabdruck(Cursor::new(&b)).unwrap().to_string();
    w.legen(
        &in_mc("mods/.index/b.pw.toml"),
        pw(
            "Mod B",
            &murmur,
            "murmur2",
            "curseforge]\nfile-id = 22\nproject-id = 11",
        ),
    );
    // Angabe zu einer Datei, die inzwischen ausgetauscht wurde
    w.legen(
        &in_mc("mods/.index/c.pw.toml"),
        pw(
            "Mod C",
            &"0".repeat(40),
            "sha1",
            "modrinth]\nmod-id = \"CCCC\"\nversion = \"v1\"",
        ),
    );
    w.legen(&in_mc("mods/.index/d.pw.toml"), "kaputt = [");
    w.legen(&in_mc("saves/Wält 1/level.dat"), "welt");
    w.legen(&in_mc("saves/Wält 1/session.lock"), "☃");
    fs::create_dir_all(w.alt(&in_mc("saves/Wält 1/leer"))).unwrap();
    w.legen(&in_mc("config/x/y.toml"), "k");
    w.legen(&in_mc("options.txt"), "resourcePacks:[\"file/p.zip\"]");
    w.legen(&in_mc("servers.dat"), "s");
    w.legen(&in_mc("resourcepacks/p.zip"), "p");
    w.legen(&in_mc("shaderpacks/s.zip.txt"), "s");
    w.legen(&in_mc("screenshots/1.png"), "bild");
    w.legen(&in_mc("logs/latest.log"), "log");
    w.legen(&in_mc("journeymap/karte"), "karte");
    let alt = SystemTime::UNIX_EPOCH + Duration::from_secs(1_500_000_000);
    let bild = fs::File::options()
        .write(true)
        .open(w.alt(&in_mc("screenshots/1.png")));
    bild.unwrap().set_modified(alt).unwrap();
    let vorher = abdruck(&w.alt("p"));

    let i = w.suchen("p").remove(0);
    let v = w.vorschau(&i);
    let groesse = |b| {
        v.bereiche
            .iter()
            .find(|g| g.bereich == b)
            .map(|g| (g.dateien, g.bytes))
    };
    assert_eq!(groesse(Bereich::Welten), Some((1, 4)));
    assert_eq!(groesse(Bereich::Einstellungen).unwrap().0, 2);
    assert_eq!(groesse(Bereich::Mods).unwrap().0, 6);
    assert_eq!(
        v.warnungen,
        [Warnung::NichtDabei {
            namen: vec!["journeymap".into()]
        }]
    );

    let e = w.importieren(&i, &alles()).await.unwrap();
    assert_eq!(abdruck(&w.alt("p")), vorher, "Original");
    assert_eq!(e.unerreichbar, [Plattform::Modrinth]);
    // a und b; lokal bleiben c, d, die kaputte Datei und das Paket.
    assert_eq!((e.zugeordnet, e.lokal), (2, 4));
    assert!(e.ausgelassen.is_empty());

    let p = &e.profil;
    assert_eq!(
        (p.name.as_str(), p.game_version.as_str()),
        ("Mein Pack", "1.20.1")
    );
    assert_eq!(
        (p.loader, p.loader_version.as_deref()),
        (Lader::Fabric, Some("0.15.7"))
    );
    assert_eq!(p.settings.memory.unwrap().max, 1024);
    assert!(p.settings.java_path.is_none() && p.settings.custom_jvm_args.is_none());
    let text = serde_json::to_string(p).unwrap();
    assert!(!text.contains("boese") && !text.contains("javaagent"));
    assert!(
        !text.contains(&*w.ordner.path().to_string_lossy()),
        "kein Pfad im Profil"
    );
    assert_eq!(w.daten.profil(p.id).unwrap(), *p);

    let neu = w.neu_ordner(&e);
    let da: Vec<PathBuf> = abdruck(&neu)
        .into_iter()
        .filter(|(_, d)| d.1 != "Ordner")
        .map(|(p, _)| p.strip_prefix(&neu).unwrap().to_owned())
        .collect();
    let soll = [
        "config/x/y.toml",
        "mods/c.jar",
        "mods/d.jar.disabled",
        "mods/kein zip.jar",
        "mods/unter/e.jar",
        "options.txt",
        "resourcepacks/p.zip",
        "saves/Wält 1/level.dat",
        "screenshots/1.png",
        "servers.dat",
        "shaderpacks/s.zip.txt",
    ];
    assert_eq!(da, soll.map(PathBuf::from));
    assert!(neu.join("saves/Wält 1/leer").is_dir());
    let zeit = fs::metadata(neu.join("screenshots/1.png"))
        .unwrap()
        .modified();
    assert_eq!(zeit.unwrap(), alt);

    let inhalte = w.daten.inhalte(p.id).unwrap().inhalte;
    let Quelle::Modrinth {
        project_id,
        version_id,
        download_url,
        ..
    } = &inhalte[0].source
    else {
        panic!("{:?}", inhalte[0]);
    };
    assert_eq!(
        (project_id.as_str(), version_id.as_str(), download_url),
        ("AAAA", "v1", &None)
    );
    assert_eq!(inhalte[0].display_name.as_deref(), Some("Mod A"));
    assert_eq!(inhalte[0].version.as_deref(), Some("1.0"));
    assert!(inhalte[0].enabled);
    assert!(matches!(
        inhalte[1].source,
        Quelle::CurseForge {
            project_id: 11,
            file_id: 22,
            ..
        }
    ));
    assert!(!inhalte[1].enabled, "bleibt abgeschaltet");
    // Die Mods liegen dort, wo der Launcher sie beim Start sucht.
    for (i, daten) in inhalte.iter().zip([&a, &b]) {
        let pfad = w.dienste.pfad(i, &neu).unwrap().unwrap();
        assert_eq!(&fs::read(pfad).unwrap(), daten);
    }

    // Zweites Mal: Hinweis, und ein eigenes Profil daneben.
    let v = w.vorschau(&i);
    assert!(v.warnungen.contains(&Warnung::SchonImportiert {
        profil: "Mein Pack".into()
    }));
    let zwei = w.importieren(&i, &alles()).await.unwrap();
    assert_ne!(w.neu_ordner(&zwei), neu);
}

#[tokio::test]
async fn pruefsummen_bei_den_plattformen() {
    let jar = mod_jar("x");
    let cf = mod_jar("y");
    let basis = server(vec![
        (
            "/mr/version_files",
            Some(mr_antwort("PPPP", "VVVV", "anders.jar", &jar)),
        ),
        (
            "/cf/fingerprints",
            Some(json!({"data": {"exactMatches": [{"file": {
            "id": 5, "modId": 6, "displayName": "Y", "fileName": "y.jar", "releaseType": 1, "fileDate": "2024-01-01T00:00:00Z",
            "fileLength": cf.len(), "downloadUrl": null, "gameVersions": ["1.20.1", "Fabric"], "dependencies": [],
            "hashes": [{"value": sha1_hex(&cf), "algo": 1}], "fileFingerprint": 1, "isAvailable": true}}]}})),
        ),
    ]);
    let w = Welt::mit(&basis, Some("geheim"));
    prism(&w);
    w.legen(&format!("{MC}/mods/x.jar.disabled"), &jar);
    w.legen(&format!("{MC}/mods/y.jar"), &cf);
    let i = w.suchen("p").remove(0);
    let e = w.importieren(&i, &alles()).await.unwrap();
    assert_eq!((e.zugeordnet, e.lokal, e.unerreichbar.len()), (2, 0, 0));
    let l = w.daten.inhalte(e.profil.id).unwrap().inhalte;
    let x = &l[0];
    assert!(matches!(&x.source, Quelle::Modrinth { project_id, .. } if project_id == "PPPP"));
    assert_eq!(
        (x.kind, x.enabled, x.dateiname()),
        (InhaltArt::Mod, false, Some("x.jar"))
    );
    assert_eq!(
        (x.loader, x.version.as_deref()),
        (Some(Lader::Fabric), Some("9.9"))
    );
    assert_eq!(x.force_include_versions, ["1.20.1"]);
    assert!(matches!(
        l[1].source,
        Quelle::CurseForge {
            project_id: 6,
            file_id: 5,
            ..
        }
    ));
    assert!(l[1].force_include_versions.is_empty());
}

#[tokio::test]
async fn curseforge_modrinth_und_atlauncher_nennen_die_herkunft() {
    let w = Welt::neu();
    let jar = mod_jar("m");
    let murmur = fingerabdruck(Cursor::new(&jar)).unwrap();
    // Eine passende Kurzzahl reicht nicht, wenn die Prüfsumme daneben widerspricht.
    let falsch = json!({"addonID": 1, "installedFile": {"id": 2, "packageFingerprint": murmur,
        "hashes": [{"type": 1, "value": "0".repeat(40)}]}});
    let j = json!({"name": "CF", "gameVersion": "1.20.1", "baseModLoader": {"name": "fabric-0.15.7-1.20.1"},
        "installedAddons": [falsch, {"addonID": 7}, {"addonID": 8, "installedFile": null},
            {"addonID": 3, "installedFile": {"id": 4, "packageFingerprint": murmur}}]});
    w.legen("cf/Instances/a/minecraftinstance.json", j.to_string());
    w.legen("cf/Instances/a/mods/m.jar", &jar);

    let j = json!({"metadata": {"name": "MR", "game_version": "1.20.1", "loader": "fabric"}, "projects": {
        "mods\\m.jar": {"sha512": sha512(&jar), "metadata": {"type": "modrinth", "project": {"id": "PPPP", "title": "T"},
            "version": {"id": "VVVV"}}},
        "mods\\n.jar": {"sha512": "x", "metadata": {"type": "modrinth", "project": {"id": "../.."}, "version": {"id": "V"}}}}});
    w.legen("mr/profiles/a/profile.json", j.to_string());
    w.legen("mr/profiles/a/mods/m.jar", &jar);

    let j = json!({"id": "1.20.1", "launcher": {"name": "AT", "loaderVersion": {"type": "Fabric", "version": "0.15.7"},
        "mods": [{"name": "M", "file": "m.jar", "disabled": true, "curseForgeProjectId": 5, "curseForgeFileId": 6,
            "curseForgeFile": {"packageFingerprint": murmur}}, 3]}});
    w.legen("at/instances/a/instance.json", j.to_string());
    w.legen("at/instances/a/disabledmods/m.jar", &jar);

    for (ort, an, titel) in [("cf", true, "Mod m"), ("mr", true, "T"), ("at", false, "M")] {
        let e = w.importieren(&w.suchen(ort)[0], &alles()).await.unwrap();
        let l = w.daten.inhalte(e.profil.id).unwrap().inhalte;
        assert_eq!(
            (l.len(), l[0].enabled, l[0].display_name.as_deref()),
            (1, an, Some(titel)),
            "{ort}"
        );
        let richtig = match (&l[0].source, ort) {
            (
                Quelle::CurseForge {
                    project_id,
                    file_id,
                    ..
                },
                "cf",
            ) => (*project_id, *file_id) == (3, 4),
            (
                Quelle::CurseForge {
                    project_id,
                    file_id,
                    ..
                },
                "at",
            ) => (*project_id, *file_id) == (5, 6),
            (Quelle::Modrinth { project_id, .. }, "mr") => project_id == "PPPP",
            _ => false,
        };
        assert!(richtig, "{ort}");
    }
}

#[tokio::test]
async fn nur_gewaehltes() {
    let w = Welt::neu();
    prism(&w);
    w.legen(&format!("{MC}/saves/w/level.dat"), "w");
    w.legen(&format!("{MC}/mods/a.jar"), mod_jar("a"));
    w.legen(&format!("{MC}/config/c"), "c");
    let i = w.suchen("p").remove(0);
    let a = Auswahl {
        bereiche: vec![Bereich::Welten],
        name: Some("Anders".into()),
        lader: Some(Lader::Quilt),
        minecraft: Some("1.21".into()),
    };
    let e = w.importieren(&i, &a).await.unwrap();
    let neu = w.neu_ordner(&e);
    let da: Vec<_> = fs::read_dir(&neu)
        .unwrap()
        .map(|e| e.unwrap().file_name())
        .collect();
    assert_eq!(da, ["saves"]);
    assert_eq!(
        (e.profil.name.as_str(), e.profil.loader),
        ("Anders", Lader::Quilt)
    );
    assert_eq!(e.profil.loader_version, None);
}

#[tokio::test]
async fn unklares_verlangt_eine_wahl() {
    let w = Welt::neu();
    w.legen("i/instance.cfg", "name=x");
    w.legen("i/mmc-pack.json", "kaputt");
    w.legen("i/.minecraft/saves/w/level.dat", "gerettet");
    let i = w.suchen("i").remove(0);
    let v = w.vorschau(&i);
    let lader = Warnung::LaderUnbekannt { name: "?".into() };
    assert_eq!(
        v.warnungen,
        [Warnung::MetadatenKaputt, Warnung::VersionUnbekannt, lader]
    );
    let mut a = alles();
    assert!(matches!(
        w.importieren(&i, &a).await,
        Err(Fehler::VersionUnbekannt)
    ));
    a.minecraft = Some("1.20".into());
    assert!(matches!(
        w.importieren(&i, &a).await,
        Err(Fehler::LaderUnbekannt { .. })
    ));
    w.nichts_uebrig();
    a.lader = Some(Lader::Vanilla);
    let e = w.importieren(&i, &a).await.unwrap();
    let welt = fs::read_to_string(w.neu_ordner(&e).join("saves/w/level.dat"));
    assert_eq!(welt.unwrap(), "gerettet");
}

#[tokio::test]
async fn schlechte_wahl_hinterlaesst_nichts() {
    let w = Welt::neu();
    prism(&w);
    w.legen(&format!("{MC}/options.txt"), "x");
    let i = w.suchen("p").remove(0);
    for (name, minecraft) in [
        (Some("  "), None),
        (None, Some("../..")),
        (Some("x"), Some("")),
    ] {
        let a = Auswahl {
            name: name.map(Into::into),
            minecraft: minecraft.map(Into::into),
            ..alles()
        };
        assert!(w.importieren(&i, &a).await.is_err());
        w.nichts_uebrig();
    }
}

#[tokio::test]
async fn abbruch_mittendrin() {
    let w = Welt::neu();
    prism(&w);
    for n in 0..20 {
        w.legen(&format!("{MC}/saves/w/region/{n}.mca"), vec![n; 3 << 20]);
        w.legen(&format!("{MC}/mods/{n}.jar"), mod_jar(&n.to_string()));
    }
    let vorher = abdruck(&w.alt("p"));
    let i = w.suchen("p").remove(0);
    for schritt in [Schritt::Kopieren, Schritt::Zuordnen] {
        let ab = Abbruch::new();
        let a = ab.clone();
        let melder: Melder = Arc::new(move |f| {
            if f.schritt == schritt && (f.bytes > 0 || f.dateien_gesamt == 20) {
                a.cancel();
            }
        });
        let r = importieren(&w.daten, &w.dienste, &i, &alles(), melder, &ab).await;
        assert!(matches!(r, Err(Fehler::Kern(Kern::Abgebrochen))), "{r:?}");
        w.nichts_uebrig();
    }
    assert_eq!(abdruck(&w.alt("p")), vorher);
}

#[tokio::test]
async fn abbruch_waehrend_die_plattform_schweigt() {
    let w = Welt::mit(&server(vec![("/mr", None)]), None);
    prism(&w);
    w.legen(&format!("{MC}/mods/a.jar"), mod_jar("a"));
    let i = w.suchen("p").remove(0);
    let ab = Abbruch::new();
    let a = ab.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(700)).await;
        a.cancel();
    });
    let still: Melder = Arc::new(|_| {});
    let r = importieren(&w.daten, &w.dienste, &i, &alles(), still, &ab).await;
    assert!(matches!(r, Err(Fehler::Kern(Kern::Abgebrochen))));
    w.nichts_uebrig();
}

#[tokio::test]
async fn fortschritt_endet_genau_beim_gesamten() {
    let w = Welt::neu();
    prism(&w);
    for n in 0..5 {
        w.legen(&format!("{MC}/config/{n}"), vec![0; 1000]);
    }
    let staende = Arc::new(std::sync::Mutex::new(vec![]));
    let s = staende.clone();
    let melder: Melder = Arc::new(move |f| s.lock().unwrap().push(f));
    let i = w.suchen("p").remove(0);
    importieren(&w.daten, &w.dienste, &i, &alles(), melder, &Abbruch::new())
        .await
        .unwrap();
    let staende = staende.lock().unwrap();
    let letzter = staende
        .iter()
        .rfind(|f| f.schritt == Schritt::Kopieren)
        .unwrap();
    assert_eq!((letzter.dateien, letzter.dateien_gesamt), (5, 5));
    assert_eq!((letzter.bytes, letzter.bytes_gesamt), (5000, 5000));
}

// NTFS legt die Lücken der Riesendatei wirklich an.
#[cfg(not(windows))]
#[tokio::test]
async fn zu_wenig_platz() {
    let w = Welt::neu();
    prism(&w);
    w.legen(&format!("{MC}/saves/w/x"), "");
    let d = fs::File::create(w.alt(&format!("{MC}/saves/w/riesig"))).unwrap();
    d.set_len(15 << 40).unwrap();
    let i = w.suchen("p").remove(0);
    let v = w.vorschau(&i);
    let knapp = |w: &Warnung| matches!(w, Warnung::WenigPlatz { .. });
    assert!(v.warnungen.iter().any(knapp));
    let r = w.importieren(&i, &alles()).await;
    assert!(matches!(r, Err(Fehler::Kern(Kern::Speicherplatz { .. }))));
    w.nichts_uebrig();
    // Ohne die Welt reicht der Platz.
    let a = Auswahl {
        bereiche: vec![Bereich::Config],
        ..alles()
    };
    w.importieren(&i, &a).await.unwrap();
}

#[cfg(unix)]
#[tokio::test]
async fn verknuepfungen_und_sonderdateien() {
    use std::os::unix::fs::{symlink, PermissionsExt};
    let w = Welt::neu();
    prism(&w);
    w.legen("geheim/passwort", "geheim");
    w.legen(&format!("{MC}/config/a"), "a");
    w.legen(&format!("{MC}/config/zu"), "zu");
    let mc = w.alt(MC);
    symlink(w.alt("geheim"), mc.join("saves")).unwrap();
    symlink(w.alt("geheim/passwort"), mc.join("config/link")).unwrap();
    symlink("/fehlt", mc.join("options.txt")).unwrap();
    symlink("..", mc.join("config/kreis")).unwrap();
    let _horcher = std::os::unix::net::UnixListener::bind(mc.join("config/s")).unwrap();
    fs::set_permissions(mc.join("config/zu"), fs::Permissions::from_mode(0o0)).unwrap();
    let i = w.suchen("p").remove(0);
    let gruende = |l: &[Ausgelassen], g| l.iter().filter(|a| a.grund == g).count();
    let v = w.vorschau(&i);
    assert_eq!(gruende(&v.ausgelassen, Grund::Verknuepfung), 4);
    assert_eq!(gruende(&v.ausgelassen, Grund::Sonderdatei), 1);

    let e = w.importieren(&i, &alles()).await.unwrap();
    assert_eq!(gruende(&e.ausgelassen, Grund::Verknuepfung), 4);
    assert_eq!(gruende(&e.ausgelassen, Grund::NichtLesbar), 1);
    let neu = w.neu_ordner(&e);
    assert!(neu.join("config/a").is_file());
    for weg in [
        "saves",
        "options.txt",
        "config/link",
        "config/kreis",
        "config/zu",
    ] {
        assert!(fs::symlink_metadata(neu.join(weg)).is_err(), "{weg}");
    }

    // Auch der Spielordner selbst wird nicht verfolgt.
    w.legen("q/instance.cfg", "");
    symlink(&mc, w.alt("q/.minecraft")).unwrap();
    let v = w.vorschau(&w.suchen("q")[0]);
    assert!(v.bereiche.is_empty());
    assert_eq!(v.ausgelassen[0].grund, Grund::Verknuepfung);
}

#[cfg(unix)]
#[tokio::test]
async fn krumme_dateinamen() {
    use std::os::unix::ffi::OsStrExt;
    let w = Welt::neu();
    prism(&w);
    let mods = w.alt(&format!("{MC}/mods"));
    // Der Mac lässt solche Namen gar nicht erst zu.
    let krumm = !cfg!(target_os = "macos");
    if krumm {
        legen(
            &mods.join(std::ffi::OsStr::from_bytes(b"\xff.jar")),
            mod_jar("k"),
        );
    }
    // Diesen Namen nimmt der Zwischenspeicher nicht; die Mod bleibt lokal.
    let jar = mod_jar("con");
    legen(&mods.join("con.jar"), &jar);
    w.legen(
        &format!("{MC}/mods/.index/con.pw.toml"),
        pw(
            "Con",
            &sha1_hex(&jar),
            "sha1",
            "modrinth]\nmod-id = \"AAAA\"\nversion = \"v1\"",
        ),
    );
    let tief = "o".repeat(60);
    let tief = Path::new(&tief)
        .join(&tief)
        .join(&tief)
        .join(&tief)
        .join(&tief);
    legen(
        &w.alt(&format!("{MC}/config")).join(&tief).join("x"),
        "lang",
    );
    let e = w.importieren(&w.suchen("p")[0], &alles()).await.unwrap();
    let neu = w.neu_ordner(&e);
    let mods = fs::read_dir(neu.join("mods")).unwrap().count();
    assert_eq!(mods, 1 + usize::from(krumm));
    assert_eq!((e.zugeordnet, e.lokal), (0, 1));
    assert!(neu.join("config").join(tief).join("x").is_file());
}

/// Kein eigener Test: läuft als „java“ im Spielordner und wartet.
#[test]
fn halter() {
    if std::env::var_os("SALAMI_TEST_SPIEL").is_some() {
        let _ = std::io::stdin().read_line(&mut String::new());
    }
}

#[cfg(target_os = "linux")]
#[tokio::test]
async fn laufendes_spiel() {
    use std::process::{Command, Stdio};
    let w = Welt::neu();
    prism(&w);
    w.legen(&format!("{MC}/options.txt"), "x");
    let i = w.suchen("p").remove(0);
    let java = w.ordner.path().join("java");
    fs::copy(std::env::current_exe().unwrap(), &java).unwrap();
    let starten = |ort: &Path, name: &str| {
        Command::new(&java)
            .args(["halter", "--exact", name])
            .current_dir(ort)
            .env("SALAMI_TEST_SPIEL", "1")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .spawn()
            .unwrap()
    };
    // Einmal am Arbeitsordner erkannt, einmal an der Angabe in der Befehlszeile.
    let mc = w.alt(MC);
    for (ort, name) in [(mc.as_path(), "x"), (Path::new("/"), mc.to_str().unwrap())] {
        let mut spiel = starten(ort, name);
        std::thread::sleep(Duration::from_millis(100));
        let laeuft = w.vorschau(&i).warnungen.contains(&Warnung::Laeuft);
        let r = w.importieren(&i, &alles()).await;
        spiel.kill().unwrap();
        spiel.wait().unwrap();
        assert!(laeuft);
        assert!(matches!(r, Err(Fehler::Laeuft)));
        w.nichts_uebrig();
    }
    assert!(!w.vorschau(&i).warnungen.contains(&Warnung::Laeuft));
}

#[test]
fn texte_in_beiden_sprachen() {
    let w = Welt::neu();
    w.legen(
        "cf/Instances/a/minecraftinstance.json",
        json!({"gameVersion": "1.20"}).to_string(),
    );
    w.legen("cf/Instances/a/mods/a.jar", "x");
    w.legen("cf/Instances/a/journeymap/k", "x");
    let v = w.vorschau(&w.suchen("cf")[0]);
    assert_eq!(
        v.warnungen,
        [
            Warnung::ModsOhneLader,
            Warnung::NichtDabei {
                namen: vec!["journeymap".into()]
            }
        ]
    );
    for warnung in &v.warnungen {
        assert_ne!(
            warnung.text(Sprache::Deutsch),
            warnung.text(Sprache::Englisch)
        );
    }
    let f = Fehler::Laeuft;
    assert_ne!(f.meldung(Sprache::Deutsch), f.meldung(Sprache::Englisch));
}
