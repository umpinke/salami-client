//! Die Beschreibungen der vier Launcher, heil und kaputt.

mod hilfe;

use hilfe::*;
use rusqlite::Connection;
use salami_core::Abbruch;
use salami_daten::modell::Lader;
use salami_umzug::*;
use serde_json::json;
use std::fs;

fn mit(lader: Lader, version: &str) -> Laderangabe {
    Laderangabe::Bekannt {
        lader,
        version: Some(version.into()),
    }
}

fn unbekannt(name: &str) -> Laderangabe {
    Laderangabe::Unbekannt { name: name.into() }
}

fn teile(l: &[(&str, &str)]) -> String {
    let l: Vec<_> = l
        .iter()
        .map(|(uid, version)| json!({"uid": uid, "version": version}))
        .collect();
    json!({"components": l, "formatVersion": 1}).to_string()
}

#[test]
fn prism() {
    let w = Welt::neu();
    w.legen("prism/prismlauncher.cfg", "[General]\nInstanceDir=eigene\n");
    let cfg = "[General]\nConfigVersion=1.2\nname=\"\\xdc\\x62\\x65r, Pack\"\nOverrideMemory=true\nMinMemAlloc=256\nMaxMemAlloc=1024\n\
        JavaPath=/boese/java\nJvmArgs=-javaagent:x.jar\nPreLaunchCommand=rm -rf /\nOverrideCommands=true\n";
    w.legen("prism/eigene/a/instance.cfg", cfg);
    w.legen(
        "prism/eigene/a/mmc-pack.json",
        teile(&[
            ("org.lwjgl3", "3.3.1"),
            ("net.minecraft", "1.20.1"),
            ("net.fabricmc.intermediary", "1.20.1"),
            ("net.fabricmc.fabric-loader", "0.15.7"),
        ]),
    );
    w.legen("prism/eigene/a/minecraft/options.txt", "x");
    w.legen(
        "prism/instances/b/instance.cfg",
        "name=Zwei\r\nOverrideMemory=false\r\nMaxMemAlloc=9999\r\n",
    );
    w.legen(
        "prism/instances/b/mmc-pack.json",
        teile(&[
            ("net.minecraft", "1.12.2"),
            ("net.minecraftforge", "14.23.5.2860"),
            ("com.mumfrey.liteloader", "1.12.2"),
            ("org.multimc.jarmod.1", ""),
        ]),
    );
    w.legen("prism/instances/_LAUNCHER_TEMP/x", "");

    let l = w.suchen("prism");
    assert_eq!(l.len(), 2);
    let (zwei, a) = (&l[0], &l[1]);
    assert_eq!(
        (a.launcher, a.name.as_str()),
        (Launcher::Prism, "Über, Pack")
    );
    assert_eq!(a.minecraft.as_deref(), Some("1.20.1"));
    assert_eq!(a.lader, mit(Lader::Fabric, "0.15.7"));
    assert_eq!(a.speicher.map(|s| (s.min, s.max)), Some((256, 1024)));
    assert!(a.spielordner.ends_with("a/minecraft") && !a.kaputt && a.besonderheiten.is_empty());
    assert_eq!(zwei.lader, mit(Lader::Forge, "14.23.5.2860"));
    assert_eq!(zwei.speicher, None);
    assert_eq!(zwei.besonderheiten, ["org.multimc.jarmod.1", "LiteLoader"]);

    // Auch die einzelne Instanz und der Instanzordner lassen sich wählen.
    assert_eq!(&w.suchen("prism/instances/b")[0], zwei);
    assert_eq!(&w.suchen("prism/instances")[..], std::slice::from_ref(zwei));
}

#[test]
fn multimc_vor_mmc_pack() {
    let w = Welt::neu();
    w.legen("m/multimc.cfg", "InstanceDir=instances\n");
    let cfg = b"IntendedVersion=1.7.10\nForgeVersion=10.13.4.1614\nname=Gr\xfcn\n";
    w.legen("m/instances/a/instance.cfg", cfg);
    let l = w.suchen("m");
    assert_eq!(
        (l[0].launcher, l[0].name.as_str()),
        (Launcher::MultiMc, "Grün")
    );
    assert_eq!(l[0].minecraft.as_deref(), Some("1.7.10"));
    assert_eq!(l[0].lader, mit(Lader::Forge, "10.13.4.1614"));
}

#[test]
fn prism_unklar_ist_nie_vanilla() {
    let w = Welt::neu();
    let faelle = [
        (
            teile(&[("net.minecraft", "1.12.2"), ("com.mumfrey.liteloader", "x")]),
            "LiteLoader",
            false,
        ),
        (
            teile(&[
                ("net.minecraft", "1.20"),
                ("net.neoforged", "1"),
                ("net.fabricmc.fabric-loader", "1"),
            ]),
            "neoforge + fabric",
            false,
        ),
        ("{kaputt".into(), "?", true),
        ("[]".into(), "?", true),
        (
            json!({"components": [7, null, {"uid": 3}]}).to_string(),
            "?",
            true,
        ),
        (
            format!("{}{}", "[".repeat(100_000), "]".repeat(100_000)),
            "?",
            true,
        ),
        (teile(&[("net.minecraft", "../../../etc")]), "?", true),
    ];
    for (n, (pack, name, kaputt)) in faelle.into_iter().enumerate() {
        w.legen(&format!("i/{n}/instance.cfg"), "\u{feff}name=x");
        w.legen(&format!("i/{n}/mmc-pack.json"), pack);
        let i = &w.suchen(&format!("i/{n}"))[0];
        assert_eq!((&i.lader, i.kaputt), (&unbekannt(name), kaputt), "{n}");
        assert_eq!(i.minecraft.is_none(), kaputt);
    }
    // Abgeschaltete Bestandteile zählen nicht.
    w.legen("i/x/instance.cfg", "");
    let j = json!({"components": [{"uid": "net.minecraft", "version": "1.20"},
        {"uid": "net.minecraftforge", "version": "1", "disabled": true}]});
    w.legen("i/x/mmc-pack.json", j.to_string());
    let i = &w.suchen("i/x")[0];
    assert_eq!(
        i.lader,
        Laderangabe::Bekannt {
            lader: Lader::Vanilla,
            version: None
        }
    );
    assert_eq!(i.name, "x");
}

#[test]
fn curseforge() {
    let w = Welt::neu();
    let faelle = [
        (
            json!({"name": "forge-47.2.0"}),
            "1.20.1",
            mit(Lader::Forge, "47.2.0"),
        ),
        (
            json!({"name": "fabric-0.15.7-1.20.1"}),
            "1.20.1",
            mit(Lader::Fabric, "0.15.7"),
        ),
        (
            json!({"name": "neoforge-21.1.0-beta"}),
            "1.21.1",
            mit(Lader::NeoForge, "21.1.0-beta"),
        ),
        // Schreibweise von 2016
        (
            json!({"Name": "forge-10.13.4.1614", "MinecraftVersion": "1.7.10"}),
            "",
            mit(Lader::Forge, "10.13.4.1614"),
        ),
        (
            json!(null),
            "1.21",
            Laderangabe::Bekannt {
                lader: Lader::Vanilla,
                version: None,
            },
        ),
        (json!({"name": "rift-1"}), "1.13", unbekannt("rift")),
        (json!({"name": ""}), "1.13", unbekannt("?")),
        (json!({"forgeVersion": "1"}), "1.13", unbekannt("?")),
        (json!("forge"), "1.13", unbekannt("?")),
    ];
    for (n, (lader, version, soll)) in faelle.into_iter().enumerate() {
        let j = json!({"name": "CF", "gameVersion": version, "baseModLoader": lader, "isMemoryOverride": true,
            "allocatedMemory": 1024, "javaArgsOverride": "-javaagent:x"});
        w.legen(
            &format!("cf/Instances/{n}/minecraftinstance.json"),
            format!("\u{feff}{j}"),
        );
        let i = &w.suchen(&format!("cf/Instances/{n}"))[0];
        assert_eq!(i.lader, soll, "{n}");
        assert!(i.minecraft.is_some() && !i.kaputt);
        assert_eq!(i.speicher.map(|s| s.max), Some(1024));
        assert_eq!(i.spielordner, i.ordner);
    }
    for (n, kaputt) in ["", "{", "[]", "{\"gameVersion\": 5}", "null"]
        .iter()
        .enumerate()
    {
        w.legen(&format!("k/Instances/k{n}/minecraftinstance.json"), kaputt);
    }
    let l = w.suchen("k");
    assert_eq!(l.len(), 5);
    assert!(l.iter().all(|i| i.kaputt && i.lader == unbekannt("?")));
}

#[test]
fn atlauncher() {
    let w = Welt::neu();
    let j = |lader| {
        json!({"id": "1.20.1", "launcher": {"name": "AT", "loaderVersion": lader, "maximumMemory": 2048}}).to_string()
    };
    let forge = json!({"type": "Forge", "version": "47.2.32", "rawVersion": "1.20.1-47.2.32"});
    w.legen("at/instances/a/instance.json", j(forge));
    w.legen(
        "at/instances/b/instance.json",
        j(json!({"type": "Paper", "version": "1"})),
    );
    w.legen("at/instances/c/instance.json", j(json!(null)));
    w.legen("at/instances/d/instance.json", j(json!({"version": "1"})));
    // Andere Launcher benutzen denselben Dateinamen.
    w.legen("at/instances/fremd/instance.json", "{\"name\": \"x\"}");
    let l = w.suchen("at");
    let lader: Vec<_> = l
        .iter()
        .map(|i| (i.ordner.file_name().unwrap(), &i.lader))
        .collect();
    assert_eq!(lader.len(), 4);
    let finden = |n: &str| lader.iter().find(|l| l.0 == n).unwrap().1.clone();
    assert_eq!(finden("a"), mit(Lader::Forge, "47.2.32"));
    assert_eq!(finden("b"), unbekannt("Paper"));
    assert_eq!(
        finden("c"),
        Laderangabe::Bekannt {
            lader: Lader::Vanilla,
            version: None
        }
    );
    assert_eq!(finden("d"), unbekannt("?"));
    assert_eq!(l[0].speicher.map(|s| s.max), Some(2048));
}

#[test]
fn modrinth_alte_tabelle() {
    let w = Welt::neu();
    for o in ["a", "b", "nur Ordner"] {
        w.legen(&format!("mr/profiles/{o}/options.txt"), "");
    }
    w.legen("woanders/profiles/verlegt/options.txt", "");
    let db = Connection::open(w.alt("mr/app.db")).unwrap();
    // Offene Verbindung: Die Zeilen stehen nur im Protokoll daneben.
    db.pragma_update(None, "journal_mode", "WAL").unwrap();
    db.execute_batch(&format!(
        "CREATE TABLE profiles (path TEXT, name TEXT, game_version TEXT, mod_loader TEXT, mod_loader_version TEXT,
            override_java_path TEXT, override_mc_memory_max INTEGER);
         CREATE TABLE settings (custom_dir TEXT);
         INSERT INTO settings VALUES ('{}');
         INSERT INTO profiles VALUES ('a', 'Eins', '1.21.1', 'neoforge', '21.1.5', '/boese', 1024),
            ('b', 'Zwei', '1.20', 'vanilla', NULL, NULL, NULL), ('verlegt', 'Drei', '1.19', 'quilt', '0.20', NULL, NULL),
            ('../../a', 'Ausbruch', '1.20', 'fabric', '1', NULL, NULL), (NULL, NULL, NULL, NULL, NULL, NULL, NULL),
            ('fehlt', 'Fehlt', '1.20', 'fabric', '1', NULL, NULL), (x'ff', 5, 1.5, x'00', 3, NULL, 'x');",
        w.alt("woanders").display()
    ))
    .unwrap();
    let vorher = abdruck(&w.alt("mr"));
    let l = w.suchen("mr");
    assert_eq!(abdruck(&w.alt("mr")), vorher);
    let namen: Vec<_> = l.iter().map(|i| i.name.as_str()).collect();
    assert_eq!(namen, ["Drei", "Eins", "nur Ordner", "Zwei"]);
    assert_eq!(l[0].lader, mit(Lader::Quilt, "0.20"));
    assert_eq!(l[1].lader, mit(Lader::NeoForge, "21.1.5"));
    assert_eq!(l[1].speicher.map(|s| s.max), Some(1024));
    assert!(l[2].kaputt && l[2].lader == unbekannt("?"));
    assert_eq!(
        l[3].lader,
        Laderangabe::Bekannt {
            lader: Lader::Vanilla,
            version: None
        }
    );
    assert_eq!(w.suchen("mr/profiles/a")[0], l[1]);
    drop(db);
}

#[test]
fn modrinth_neue_tabellen() {
    let w = Welt::neu();
    for o in ["a", "b", "c"] {
        fs::create_dir_all(w.alt("mr/profiles").join(o)).unwrap();
    }
    let db = Connection::open(w.alt("mr/app.db")).unwrap();
    db.execute_batch(
        "CREATE TABLE instances (id TEXT, path TEXT, name TEXT, applied_content_set_id TEXT);
         CREATE TABLE instance_content_sets (id TEXT, instance_id TEXT, game_version TEXT, loader TEXT, loader_version TEXT);
         INSERT INTO instances VALUES ('1', 'a', 'A', NULL), ('2', 'b', 'B', 's3'), ('3', 'c', 'C', NULL);
         INSERT INTO instance_content_sets VALUES ('s1', '1', '1.21', 'fabric', '0.16'),
            ('s2', '2', '1.19', 'forge', '1'), ('s3', '2', '1.20', 'quilt', '2'),
            ('s4', '3', '1.19', 'forge', '1'), ('s5', '3', '1.20', 'forge', '2');",
    )
    .unwrap();
    drop(db);
    let l = w.suchen("mr");
    assert_eq!(
        (l[0].minecraft.as_deref(), &l[0].lader),
        (Some("1.21"), &mit(Lader::Fabric, "0.16"))
    );
    assert_eq!(
        (l[1].minecraft.as_deref(), &l[1].lader),
        (Some("1.20"), &mit(Lader::Quilt, "2"))
    );
    // Widersprüchliches wird nicht geraten.
    assert_eq!(l[2].minecraft, None);
}

#[test]
fn modrinth_kaputt_oder_uralt() {
    let w = Welt::neu();
    w.legen("mr/app.db", "das ist keine Datenbank".repeat(100));
    w.legen("mr/profiles/a/saves/w/level.dat", "x");
    let l = w.suchen("mr");
    assert!(l.len() == 1 && l[0].kaputt && l[0].name == "a");

    let j = json!({"metadata": {"name": "Alt", "game_version": "1.20.4", "loader": "fabric",
        "loader_version": {"id": "0.15.10"}}, "memory": {"maximum": 1024}});
    w.legen("uralt/profiles/b/profile.json", j.to_string());
    let l = w.suchen("uralt");
    assert_eq!(
        (l[0].name.as_str(), &l[0].lader),
        ("Alt", &mit(Lader::Fabric, "0.15.10"))
    );
    assert_eq!(w.suchen("uralt/profiles/b"), l);
}

#[test]
fn falsche_ordner() {
    let w = Welt::neu();
    fs::create_dir_all(w.alt("leer")).unwrap();
    let suchen = |p: &std::path::Path| suchen_in(p, &Abbruch::new());
    assert!(matches!(
        suchen(&w.alt("leer")),
        Err(Fehler::KeineInstanz { .. })
    ));
    assert!(suchen(&w.alt("fehlt")).is_err());
    assert!(suchen("relativ".as_ref()).is_err());
    assert!(suchen("//server/freigabe".as_ref()).is_err());
    w.legen("datei", "x");
    assert!(suchen(&w.alt("datei")).is_err());
    w.legen("p/instances/a/instance.cfg", "");
    let ab = Abbruch::new();
    ab.cancel();
    assert!(suchen_in(&w.alt("p"), &ab).is_err());
}

#[test]
fn riesige_beschreibung() {
    let w = Welt::neu();
    w.legen("cf/Instances/a/x", "");
    let d = fs::File::create(w.alt("cf/Instances/a/minecraftinstance.json")).unwrap();
    d.set_len(5 << 30).unwrap();
    assert!(w.suchen("cf")[0].kaputt);
}

#[cfg(unix)]
#[test]
fn verknuepfte_instanzen_zaehlen_nur_ausdruecklich() {
    use std::os::unix::fs::symlink;
    let w = Welt::neu();
    w.legen("echt/instance.cfg", "name=Echt");
    w.legen("p/instances/a/instance.cfg", "name=A");
    symlink(w.alt("echt"), w.alt("p/instances/link")).unwrap();
    symlink(w.alt("p/instances"), w.alt("p/instances/kreis")).unwrap();
    assert_eq!(w.suchen("p").len(), 1);
    assert_eq!(w.suchen("p/instances/link")[0].name, "Echt");
}
