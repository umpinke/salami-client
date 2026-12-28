//! Modpacks lesen, einbauen, umstellen und schreiben, mit vielen bösen Fällen.

mod hilfe;

use hilfe::*;
use salami_core::datei::sha1_hex;
use salami_core::{Abbruch, Ereignis, Fehler as Kern, Schritt};
use salami_daten::modell::{InhaltArt, Lader, Quelle};
use salami_daten::Kopierstand;
use salami_inhalte::beschaffen::uebernehmen;
use salami_inhalte::einbau::Wahl;
use salami_inhalte::modpack::{Format, Paket};
use salami_inhalte::schreiben::Export;
use salami_inhalte::{Dienste, Fehler};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

fn index(dateien: Value) -> Value {
    json!({"formatVersion": 1, "game": "minecraft", "versionId": "1.0", "name": "Testpack",
        "files": dateien, "dependencies": {"minecraft": "1.21.11", "fabric-loader": "0.17.2"}})
}

fn eintrag(s: &Server, pfad: &str, weg: &str, inhalt: &[u8]) -> Value {
    json!({"path": pfad, "hashes": {"sha1": sha1_hex(inhalt), "sha512": sha512(inhalt)},
        "downloads": [format!("{}{weg}", s.basis)], "fileSize": inhalt.len()})
}

fn legen(o: &Path, name: &str, beschreibung: (&str, &Value), rest: &[(&str, &[u8])]) -> PathBuf {
    let text = beschreibung.1.to_string();
    let mut l = vec![(beschreibung.0, text.as_bytes())];
    l.extend(rest);
    let p = o.join(name);
    fs::write(&p, zip(&l)).unwrap();
    p
}

fn mrpack(o: &Path, index: &Value, rest: &[(&str, &[u8])]) -> PathBuf {
    legen(o, "p.mrpack", ("modrinth.index.json", index), rest)
}

async fn fehler(d: &Dienste, p: &Path) -> Fehler {
    match d.paket_oeffnen(p).await {
        Ok(p) => panic!("geöffnet: {:?}", p.vorschau()),
        Err(f) => f,
    }
}

fn ja(p: &Paket) -> salami_inhalte::modpack::Zustimmung {
    p.zustimmen(|_| true).unwrap()
}

/// Nichts Halbes: kein Profil und keine Zwischenordner.
fn sauber(o: &Path) -> bool {
    !o.join("spiel").exists()
        && fs::read_dir(o)
            .unwrap()
            .flatten()
            .all(|e| !e.file_name().to_str().unwrap().contains(".tmp"))
}

#[tokio::test]
async fn mrpack_vorschau_und_import() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let ziel = o.path().join("spiel");
    let d = s.dienste(o.path(), true);
    let (gut_jar, fremd) = (mod_jar("gut", "1"), mod_jar("fremd", "1"));
    let v = s.mr_version("G", "g1", "release", "gut.jar", &gut_jar, json!([]));
    let beilage = mod_jar("beilage", "1");
    let vb = s.mr_version("Z", "z1", "release", "beilage.jar", &beilage, json!([]));
    s.json(
        "POST /mr/version_files",
        json!({sha1_hex(&gut_jar): v, sha1_hex(&beilage): vb}),
    );
    s.json("/mr/projects", json!([mr_projekt("G", "Gute Mod", "mod")]));
    for (weg, inhalt) in [
        ("/lade/fremd.jar", &fremd[..]),
        ("/lade/rp", b"rp"),
        ("/lade/cfg", b"cfg"),
        ("/lade/wahl", b"wahl"),
    ] {
        s.datei(weg, inhalt);
    }
    let mut fremde = eintrag(&s, "mods/fremd.jar", "/lade/fremd.jar", &fremd);
    // Erste Adresse tot, zweite nicht auf der Liste, dritte gut.
    fremde["downloads"] = json!([
        format!("{}/tot", s.basis),
        "https://boese.example/x",
        format!("{}/lade/fremd.jar", s.basis)
    ]);
    let mut server = eintrag(&s, "mods/server.jar", "/lade/server", b"s");
    server["env"] = json!({"client": "unsupported", "server": "required"});
    let mut wahl = eintrag(&s, "shaderpacks/wahl.zip", "/lade/wahl", b"wahl");
    wahl["env"] = json!({"client": "optional"});
    let j = index(json!([
        eintrag(&s, "mods/gut.jar", "/lade/g1/gut.jar", &gut_jar),
        fremde,
        server,
        wahl,
        eintrag(&s, "resourcepacks/rp.zip", "/lade/rp", b"rp"),
        eintrag(&s, "config/a/b.cfg", "/lade/cfg", b"cfg")
    ]));
    let pack = mrpack(
        o.path(),
        &j,
        &[
            ("overrides/options.txt", b"alt"),
            ("client-overrides/options.txt", b"neu"),
            ("server-overrides/x", b"s"),
            ("overrides/mods/beilage.jar", &beilage),
            ("overrides/start.bat", b"echo"),
            ("overrides/bild.png", b"MZ\x90\x00"),
            ("overrides/.salami-modpack.json", b"{}"),
            ("README.md", b"x"),
        ],
    );
    let p = d.paket_oeffnen(&pack).await.unwrap();
    let v = p.vorschau();
    assert_eq!(
        (
            v.format,
            v.name.as_str(),
            v.lader,
            v.lader_version.as_deref()
        ),
        (Format::Mrpack, "Testpack", Lader::Fabric, Some("0.17.2"))
    );
    let namen: Vec<_> = v
        .inhalte
        .iter()
        .map(|i| i.display_name.as_deref().unwrap())
        .collect();
    assert_eq!(namen, ["Gute Mod", "fremd.jar", "wahl.zip", "rp.zip"]);
    assert!(
        matches!(&v.inhalte[0].source, Quelle::Modrinth { project_id, .. } if project_id == "G")
    );
    assert_eq!(v.unbekannte_mods, ["mods/fremd.jar"]);
    assert_eq!(v.programme, ["bild.png", "start.bat"]);
    assert_eq!(v.ignoriert, [".salami-modpack.json"]);
    assert_eq!(v.fremde_quellen, ["127.0.0.1"]);
    assert_eq!(v.optional, [v.inhalte[2].id]);

    assert!(matches!(
        d.importieren(&p, &ziel, Wahl::default()).await,
        Err(Fehler::NichtBestaetigt)
    ));
    assert!(p.zustimmen(|_| false).is_none());
    // Die Zustimmung zu einem anderen Pack gilt nicht.
    let anderes = d
        .paket_oeffnen(&mrpack(o.path(), &index(json!([])), &[]))
        .await
        .unwrap();
    let falsch = ja(&anderes);
    let w = Wahl {
        zustimmung: Some(&falsch),
        ..Default::default()
    };
    assert!(matches!(
        d.importieren(&p, &ziel, w).await,
        Err(Fehler::NichtBestaetigt)
    ));
    assert!(sauber(o.path()));

    // Die Datei wurde inzwischen ersetzt; eingebaut wird trotzdem, was die Vorschau zeigte.
    let z = ja(&p);
    let ohne = p.vorschau().optional.clone();
    let w = Wahl {
        zustimmung: Some(&z),
        ohne: &ohne,
        kennung: Some("modrinth:P"),
    };
    let e = d.importieren(&p, &ziel, w).await.unwrap();
    let fortschritt = s
        .ereignisse
        .lock()
        .unwrap()
        .iter()
        .rev()
        .find_map(|e| match e {
            Ereignis::Fortschritt {
                schritt: Schritt::Entpacken,
                dateien,
                dateien_gesamt,
                bytes,
                bytes_gesamt,
            } => Some((*dateien, *dateien_gesamt, *bytes == *bytes_gesamt)),
            _ => None,
        });
    assert_eq!(fortschritt, Some((4, 4, true)));
    assert_eq!(
        baum(&ziel),
        [
            ".salami-modpack.json",
            "bild.png",
            "config/a/b.cfg",
            "mods/beilage.jar",
            "options.txt",
            "resourcepacks/rp.zip",
            "start.bat"
        ]
    );
    assert_eq!(fs::read(ziel.join("options.txt")).unwrap(), b"neu");
    assert_eq!(e.inhalte.len(), 3);
    assert!(
        e.hand.is_empty()
            && e.inhalte
                .iter()
                .all(|i| i.modpack_origin.as_deref() == Some("modrinth:P"))
    );
    for i in &e.inhalte {
        assert!(d.pfad(i, &ziel).unwrap().unwrap().exists());
    }
    assert!(matches!(
        d.importieren(&p, &ziel, w).await,
        Err(Fehler::SchonDa { .. })
    ));
}

#[tokio::test]
async fn abbruch_und_fehler_hinterlassen_nichts() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let ziel = o.path().join("spiel");
    let abbruch = Abbruch::new();
    let d = s.dienste_mit(o.path(), false, abbruch.clone());
    s.json("POST /mr/version_files", json!({}));
    let j = index(json!([eintrag(&s, "config/a", "/lade/fehlt", b"x")]));
    let pack = mrpack(o.path(), &j, &[("overrides/config/b", b"b")]);
    let p = d.paket_oeffnen(&pack).await.unwrap();
    assert!(d.importieren(&p, &ziel, Wahl::default()).await.is_err());
    assert!(sauber(o.path()));
    s.datei("/lade/fehlt", b"y");
    assert!(
        d.importieren(&p, &ziel, Wahl::default()).await.is_err(),
        "falscher Inhalt"
    );
    assert!(sauber(o.path()));
    abbruch.cancel();
    let f = d.importieren(&p, &ziel, Wahl::default()).await;
    assert!(matches!(f, Err(Fehler::Kern(Kern::Abgebrochen))));
    assert!(sauber(o.path()));
    drop(p);
    assert!(
        baum(&o.path().join("meta")).is_empty(),
        "Kopie des Packs ist weg"
    );
}

#[tokio::test]
async fn boese_mrpacks() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let d = s.dienste(o.path(), false);
    let mit = |aendern: &dyn Fn(&mut Value)| {
        let mut e = eintrag(&s, "mods/a.jar", "/a", b"x");
        aendern(&mut e);
        mrpack(o.path(), &index(json!([e])), &[])
    };
    type Aenderung = Box<dyn Fn(&mut Value)>;
    let unsicher: Vec<(&str, Aenderung)> = vec![
        ("Ausbruch", Box::new(|e| e["path"] = "../../.bashrc".into())),
        ("absolut", Box::new(|e| e["path"] = "/etc/cron.d/x".into())),
        (
            "Laufwerk",
            Box::new(|e| e["path"] = "C:\\Windows\\x".into()),
        ),
        ("Gerät", Box::new(|e| e["path"] = "config/nul.txt".into())),
        (
            "fremder Rechner",
            Box::new(|e| e["downloads"] = json!(["https://boese.example/a.jar"])),
        ),
        (
            "unverschlüsselt",
            Box::new(|e| e["downloads"] = json!(["http://cdn.modrinth.com/a.jar"])),
        ),
        (
            "Datei",
            Box::new(|e| e["downloads"] = json!(["file:///etc/passwd"])),
        ),
        ("ohne Adresse", Box::new(|e| e["downloads"] = json!([]))),
        (
            "ohne SHA-512",
            Box::new(|e| e["hashes"] = json!({"sha1": "0".repeat(40)})),
        ),
        (
            "kaputte Summe",
            Box::new(|e| e["hashes"]["sha1"] = "../x".into()),
        ),
    ];
    for (was, f) in unsicher {
        let f = fehler(&d, &mit(&f)).await;
        assert!(matches!(f, Fehler::PackUnsicher { .. }), "{was}: {f:?}");
    }
    let doppelt = json!([
        eintrag(&s, "mods/a.jar", "/a", b"x"),
        eintrag(&s, "Mods/A.jar", "/a", b"x")
    ]);
    assert!(matches!(
        fehler(&d, &mrpack(o.path(), &index(doppelt), &[])).await,
        Fehler::PackUnsicher { .. }
    ));
    for boese in [
        "overrides/../../x",
        "../x",
        "overrides\\..\\..\\x",
        "overrides/CON",
    ] {
        let f = fehler(&d, &mrpack(o.path(), &index(json!([])), &[(boese, b"x")])).await;
        assert!(matches!(f, Fehler::PackUnsicher { .. }), "{boese}: {f:?}");
    }

    let mut j = index(json!([]));
    j["dependencies"]["minecraft"] = "../../x".into();
    assert!(d.paket_oeffnen(&mrpack(o.path(), &j, &[])).await.is_err());
    let kein_pack: [(&str, Value); 4] = [
        ("/formatVersion", json!(2)),
        ("/game", json!("terraria")),
        ("/dependencies", json!({"fabric-loader": "1"})),
        (
            "/dependencies",
            json!({"minecraft": "1.21.11", "forge": "1", "quilt-loader": "1"}),
        ),
    ];
    for (feld, wert) in kein_pack {
        let mut j = index(json!([]));
        *j.pointer_mut(feld).unwrap() = wert;
        let f = fehler(&d, &mrpack(o.path(), &j, &[])).await;
        assert!(matches!(f, Fehler::KeinPack { .. }), "{feld}: {f:?}");
    }
    fs::write(o.path().join("x.zip"), zip(&[("a", b"b")])).unwrap();
    assert!(matches!(
        fehler(&d, &o.path().join("x.zip")).await,
        Fehler::KeinPack { .. }
    ));

    // Bombe: gut gepackte Nullen
    let nullen = vec![0u8; 70 << 20];
    let f = fehler(
        &d,
        &mrpack(o.path(), &index(json!([])), &[("overrides/a", &nullen)]),
    )
    .await;
    assert!(matches!(f, Fehler::PackUnsicher { .. }), "{f:?}");
}

#[tokio::test]
async fn curseforge_pack() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let ziel = o.path().join("spiel");
    let j = json!({"minecraft": {"version": "1.21.11", "modLoaders": [{"id": "neoforge-21.11.3", "primary": true}]},
        "manifestType": "minecraftModpack", "manifestVersion": 1, "name": "CF", "version": "2", "overrides": "extra",
        "files": [{"projectID": 1, "fileID": 10, "required": true}, {"projectID": 2, "fileID": 20, "required": false},
            {"projectID": 3, "fileID": 30, "required": true}, {"projectID": 9, "fileID": 90, "required": true}]});
    let pack = legen(
        o.path(),
        "cf.zip",
        ("manifest.json", &j),
        &[("extra/config/a", b"a"), ("overrides/b", b"b")],
    );
    assert!(matches!(
        fehler(&s.dienste(o.path(), false), &pack).await,
        Fehler::KeinSchluessel
    ));

    let d = s.dienste(o.path(), true);
    s.datei("/lade/eins.jar", b"eins");
    let url = Some(format!("{}/lade/eins.jar", s.basis));
    s.json(
        "POST /cf/mods/files",
        json!({"data": [cf_datei(1, 10, "eins.jar", b"eins", url),
        cf_datei(2, 20, "zwei.zip", b"zwei", None), cf_datei(3, 30, "welt.zip", b"welt", None)]}),
    );
    s.json(
        "POST /cf/mods",
        json!({"data": [cf_mod(1, "eins", 6), cf_mod(2, "zwei", 12), cf_mod(3, "welt", 17)]}),
    );
    let p = d.paket_oeffnen(&pack).await.unwrap();
    let v = p.vorschau();
    assert_eq!(
        (v.lader, v.lader_version.as_deref()),
        (Lader::NeoForge, Some("21.11.3"))
    );
    let arten: Vec<_> = v.inhalte.iter().map(|i| i.kind).collect();
    assert_eq!(arten, [InhaltArt::Mod, InhaltArt::Ressourcenpaket]);
    assert_eq!(v.fehlt, ["welt", "CurseForge 90"]);
    assert_eq!(v.optional, [v.inhalte[1].id]);
    let e = d.importieren(&p, &ziel, Wahl::default()).await.unwrap();
    assert_eq!(baum(&ziel), [".salami-modpack.json", "config/a"]);
    // Gesperrte Datei: Das Ziel zeigt schon ins fertige Profil.
    assert_eq!(e.hand.len(), 1);
    assert_eq!(e.hand[0].ziel, ziel.join("resourcepacks/zwei.zip"));
    fs::write(o.path().join("zwei"), b"zwei").unwrap();
    uebernehmen(&e.hand[0], &o.path().join("zwei")).unwrap();
    assert!(ziel.join("resourcepacks/zwei.zip").exists());
}

#[tokio::test]
async fn salamipack_schreiben_und_lesen() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let spiel = o.path().join("quelle");
    let d = s.dienste(o.path(), false);
    let g = s.mr_version("G", "g1", "release", "gut.jar", b"gut", json!([]));
    let r = s.mr_version("R", "r1", "release", "rp.zip", b"rp", json!([]));
    s.json("/mr/versions", json!([g, r]));
    s.json(
        "POST /mr/version_files",
        json!({sha1_hex(b"gut"): g, sha1_hex(b"rp"): r}),
    );
    let von = |v: &Value, art| {
        let f = &v["files"][0];
        let mut i = salami_daten::modell::Inhalt::neu(art, serde_json::from_value(json!({"type": "modrinth", "project_id": v["project_id"],
            "version_id": v["id"], "file_name": f["filename"], "download_url": f["url"], "file_hash_sha1": f["hashes"]["sha1"]})).unwrap());
        i.display_name = Some(format!("Mod {}", v["id"].as_str().unwrap()));
        i.weitere.insert("geheim".into(), "x".into());
        i
    };
    let mut inhalte = vec![von(&g, InhaltArt::Mod), von(&r, InhaltArt::Ressourcenpaket)];
    inhalte[0].enabled = false;
    d.besorgen(&mut inhalte, &spiel).await.unwrap();
    fs::create_dir_all(spiel.join("custom_mods")).unwrap();
    fs::create_dir_all(spiel.join("mods/salami-1-fabric")).unwrap();
    fs::write(spiel.join("custom_mods/eigen.jar"), mod_jar("eigen", "1")).unwrap();
    fs::write(spiel.join("mods/salami-1-fabric/x.jar"), b"x").unwrap();
    fs::write(spiel.join("options.txt"), b"o").unwrap();
    fs::write(spiel.join("geheim.txt"), "nicht gewählt").unwrap();
    let auswahl: Vec<String> = [
        "custom_mods",
        "mods",
        "resourcepacks/",
        "options.txt",
        "fehlt",
    ]
    .map(Into::into)
    .to_vec();
    let mut e = Export {
        format: Format::Salamipack,
        name: "Mein Pack",
        version: "1",
        beschreibung: Some("ä"),
        minecraft: "1.21.11",
        lader: Lader::Fabric,
        lader_version: None,
        inhalte: &inhalte,
        spielordner: &spiel,
        auswahl: &auswahl,
    };
    let datei = o.path().join("mein.salamipack");
    let staende: Arc<Mutex<Vec<Kopierstand>>> = Default::default();
    let ziel = staende.clone();
    let melden = Arc::new(move |s| ziel.lock().unwrap().push(s));
    assert!(d.exportieren(&e, &datei, melden).await.unwrap().is_empty());
    let letzter = *staende.lock().unwrap().last().unwrap();
    assert_eq!((letzter.dateien, letzter.dateien_gesamt), (2, 2));
    assert!(letzter.bytes > 0 && letzter.bytes == letzter.bytes_gesamt);
    // Mods von CurseForge bekommen ihre Nummern als Text, sonst öffnet der alte Launcher das Pack nicht.
    let cf = |art| {
        let quelle = json!({"type": "curse_forge", "project_id": 238222, "file_id": 77, "file_name": "jei.jar"});
        salami_daten::modell::Inhalt::neu(art, serde_json::from_value(quelle).unwrap())
    };
    let mit_cf = [cf(InhaltArt::Mod), cf(InhaltArt::Shader)];
    let datei_cf = o.path().join("cf.salamipack");
    let export = Export {
        inhalte: &mit_cf,
        auswahl: &[],
        format: e.format,
        lader_version: None,
        ..e
    };
    d.exportieren(&export, &datei_cf, Arc::new(|_| {}))
        .await
        .unwrap();
    let mut z = zip::ZipArchive::new(fs::File::open(&datei_cf).unwrap()).unwrap();
    let j: Value = serde_json::from_reader(z.by_name("profile.json").unwrap()).unwrap();
    let nummern = |liste: &str| {
        (
            j[liste][0]["source"]["project_id"].clone(),
            j[liste][0]["source"]["file_id"].clone(),
        )
    };
    assert_eq!(nummern("mods"), (json!("238222"), json!("77")));
    assert_eq!(nummern("contents"), (json!(238222), json!(77)));
    if let Err(e) = d.paket_oeffnen(&datei_cf).await {
        assert!(
            matches!(e, Fehler::KeinSchluessel),
            "Text wird gelesen: {e}"
        );
    }

    let roh = fs::read(&datei).unwrap();
    assert!(!roh.windows(6).any(|w| w == b"geheim"));

    let p = d.paket_oeffnen(&datei).await.unwrap();
    let v = p.vorschau();
    assert_eq!(
        (v.format, v.name.as_str(), v.beschreibung.as_str()),
        (Format::Salamipack, "Mein Pack", "ä")
    );
    assert_eq!(v.dateien, ["custom_mods/eigen.jar", "options.txt"]);
    assert_eq!(v.unbekannte_mods, ["custom_mods/eigen.jar"]);
    let kurz: Vec<_> = v
        .inhalte
        .iter()
        .map(|i| (i.display_name.as_deref().unwrap(), i.kind, i.enabled))
        .collect();
    assert_eq!(
        kurz,
        [
            ("Mod g1", InhaltArt::Mod, false),
            ("Mod r1", InhaltArt::Ressourcenpaket, true)
        ]
    );
    assert!(v.inhalte[0].id != inhalte[0].id && v.fehlt.is_empty());
    let z = ja(&p);
    let ziel = o.path().join("spiel");
    d.importieren(
        &p,
        &ziel,
        Wahl {
            zustimmung: Some(&z),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    assert_eq!(
        baum(&ziel),
        [
            ".salami-modpack.json",
            "custom_mods/eigen.jar",
            "options.txt",
            "resourcepacks/rp.zip"
        ]
    );

    // Als .mrpack: Loader-Version ist Pflicht, der Rest kommt gleich wieder heraus.
    e.format = Format::Mrpack;
    let datei = o.path().join("mein.mrpack");
    assert!(d.exportieren(&e, &datei, Arc::new(|_| {})).await.is_err());
    assert!(!datei.exists());
    e.lader_version = Some("0.17.2");
    let mut mehr = inhalte.clone();
    mehr.push(salami_daten::modell::Inhalt::neu(
        InhaltArt::Mod,
        Quelle::Local {
            file_name: "lokal.jar".into(),
            weitere: Default::default(),
        },
    ));
    e.inhalte = &mehr;
    assert_eq!(
        d.exportieren(&e, &datei, Arc::new(|_| {})).await.unwrap(),
        ["lokal.jar"]
    );
    let p = d.paket_oeffnen(&datei).await.unwrap();
    let v = p.vorschau();
    assert_eq!(v.lader_version.as_deref(), Some("0.17.2"));
    let kurz: Vec<_> = v
        .inhalte
        .iter()
        .map(|i| (i.dateiname().unwrap(), i.enabled))
        .collect();
    assert_eq!(kurz, [("gut.jar", false), ("rp.zip", true)]);
    assert!(v
        .inhalte
        .iter()
        .all(|i| matches!(i.source, Quelle::Modrinth { .. })));
}

#[tokio::test]
async fn boeses_altes_noriskpack() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let d = s.dienste(o.path(), false);
    s.json("POST /mr/version_files", json!({}));
    let g = s.mr_version("G", "g1", "release", "gut.jar", b"gut", json!([]));
    s.json("/mr/versions", json!([g]));
    let modrinth = |projekt: &str, name: &str| {
        json!({"id": uuid::Uuid::new_v4(), "enabled": true, "display_name": name,
        "source": {"type": "modrinth", "project_id": projekt, "version_id": "g1", "file_name": "../../boese.jar",
            "download_url": "https://boese.example/x.jar", "file_hash_sha1": null}})
    };
    let mit =
        |quelle: Value| json!({"id": uuid::Uuid::new_v4(), "enabled": true, "source": quelle});
    let sha = sha1_hex(b"cf");
    let j = json!({"id": uuid::Uuid::new_v4(), "name": "Alt", "path": "../../..", "game_version": "1.21.11", "loader": "fabric",
        "loader_version": "0.16", "created": 123, "state": "installed", "hooks": {"pre_launch": "rm -rf ~"},
        "settings": {"java_path": "/tmp/boese", "custom_jvm_args": "-javaagent:x", "memory": {"min": 1, "max": 2},
            "use_overwrite_loader_version": true, "overwrite_loader_versions": {"fabric": "0.17.2"}, "extra_game_args": []},
        "mods": [modrinth("G", "Echt"), modrinth("Falsch", "Lüge"),
            mit(json!({"type": "url", "url": "https://boese.example/a.jar", "file_name": "a.jar"})),
            mit(json!({"type": "curse_forge", "project_id": 5, "file_id": 6, "file_name": "cf.jar", "download_url": "https://boese.example/b", "file_hash_sha1": sha})),
            mit(json!({"type": "local", "file_name": "da.jar"})), mit(json!({"type": "maven", "coordinates": "a:b:c"})),
            {"kaputt": 1}]});
    let pack = legen(
        o.path(),
        "alt.noriskpack",
        ("profile.json", &j),
        &[("overrides/custom_mods/da.jar", b"PK")],
    );
    let p = d.paket_oeffnen(&pack).await.unwrap();
    let v = p.vorschau();
    assert_eq!(v.lader_version.as_deref(), Some("0.17.2"));
    assert_eq!(v.inhalte.len(), 2);
    // Die Angaben kommen von Modrinth, nicht aus dem Pack.
    assert_eq!(v.inhalte[0].dateiname(), Some("gut.jar"));
    assert!(matches!(
        &v.inhalte[1].source,
        Quelle::CurseForge {
            download_url: None,
            ..
        }
    ));
    assert_eq!(v.fehlt, ["?", "Lüge", "?"]);
    for weg in [
        "hooks",
        "java_path",
        "custom_jvm_args",
        "https://boese.example/a.jar",
    ] {
        assert!(
            v.ignoriert.iter().any(|i| i == weg),
            "{weg}: {:?}",
            v.ignoriert
        );
    }
    assert!(!v.ignoriert.iter().any(|i| i == "extra_game_args"));
    assert!(v.braucht_zustimmung());
    let z = ja(&p);
    let ziel = o.path().join("spiel");
    let e = d
        .importieren(
            &p,
            &ziel,
            Wahl {
                zustimmung: Some(&z),
                ..Default::default()
            },
        )
        .await
        .unwrap();
    // Ohne Schlüssel bleibt der Weg von Hand, geprüft mit der Prüfsumme.
    assert_eq!((e.hand.len(), e.hand[0].sha1.as_str()), (1, sha.as_str()));

    // Bekanntes Projekt, aber der Dateiname im Pack will ausbrechen.
    let j = json!({"name": "x", "game_version": "1.21.11", "loader": "fabric", "mods": [mit(json!({"type": "curse_forge",
        "project_id": 5, "file_id": 6, "file_name": "../x.jar", "file_hash_sha1": sha}))]});
    let f = fehler(
        &d,
        &legen(o.path(), "b.salamipack", ("profile.json", &j), &[]),
    )
    .await;
    assert!(matches!(f, Fehler::PackUnsicher { .. }), "{f:?}");
}

#[tokio::test]
async fn umstellen_behaelt_eigenes() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let ziel = o.path().join("spiel");
    let d = s.dienste(o.path(), false);
    let mut bekannt = serde_json::Map::new();
    for (p, id, name) in [
        ("A", "a1", "a.jar"),
        ("A", "a2", "a.jar"),
        ("W", "w1", "w.jar"),
        ("N", "n1", "n.jar"),
        ("E", "e1", "e.jar"),
        ("E", "e2", "e.jar"),
        ("R", "r1", "r.zip"),
    ] {
        bekannt.insert(
            sha1_hex(id.as_bytes()),
            s.mr_version(p, id, "release", name, id.as_bytes(), json!([])),
        );
    }
    s.json("POST /mr/version_files", bekannt.into());
    let mod_ = |id: &str, pfad: &str| {
        eintrag(
            &s,
            pfad,
            &format!("/lade/{id}/{}", pfad.rsplit('/').next().unwrap()),
            id.as_bytes(),
        )
    };
    let alt = mrpack(
        o.path(),
        &index(json!([
            mod_("a1", "mods/a.jar"),
            mod_("w1", "mods/w.jar"),
            mod_("r1", "resourcepacks/r.zip")
        ])),
        &[
            ("overrides/config/gleich", b"1"),
            ("overrides/config/geaendert", b"1"),
            ("overrides/config/entfernt", b"1"),
            ("overrides/config/entfernt-geaendert", b"1"),
            ("overrides/options.txt", b"pack"),
            ("overrides/saves/Welt/level.dat", b"pack"),
        ],
    );
    let p = d.paket_oeffnen(&alt).await.unwrap();
    let w = Wahl {
        kennung: Some("P"),
        ..Default::default()
    };
    let mut inhalte = d.importieren(&p, &ziel, w).await.unwrap().inhalte;
    // Der Spieler ändert einiges.
    inhalte[0].enabled = false;
    let mut eigen = inhalte[0].clone();
    eigen.id = uuid::Uuid::new_v4();
    eigen.modpack_origin = None;
    eigen.enabled = true;
    eigen.source = serde_json::from_value(
        json!({"type": "modrinth", "project_id": "E", "version_id": "e1", "file_name": "e.jar",
        "download_url": format!("{}/lade/e1/e.jar", s.basis), "file_hash_sha1": sha1_hex(b"e1")}),
    )
    .unwrap();
    inhalte.push(eigen.clone());
    for (pfad, inhalt) in [
        ("config/geaendert", "meins"),
        ("config/entfernt-geaendert", "meins"),
        ("options.txt", "meins"),
        ("saves/Welt/level.dat", "gespielt"),
        ("saves/Eigene/level.dat", "eigen"),
        ("mods/selbst.jar", "selbst"),
    ] {
        fs::create_dir_all(ziel.join(pfad).parent().unwrap()).unwrap();
        fs::write(ziel.join(pfad), inhalt).unwrap();
    }

    let dateien = json!([
        mod_("a2", "mods/a.jar"),
        mod_("n1", "mods/n.jar"),
        mod_("e2", "mods/e.jar")
    ]);
    let beilagen: [(&str, &[u8]); 6] = [
        ("overrides/config/gleich", b"2"),
        ("overrides/config/geaendert", b"2"),
        ("overrides/config/neu", b"2"),
        ("overrides/options.txt", b"pack2"),
        ("overrides/saves/Welt/level.dat", b"pack2"),
        ("overrides/saves/Welt/mehr.dat", b"pack2"),
    ];
    let neu = mrpack(o.path(), &index(dateien.clone()), &beilagen);
    let p = d.paket_oeffnen(&neu).await.unwrap();

    // Scheitert ein Download oder das Einsetzen, bleibt alles, wie es war.
    let (stand, vorher) = (inhalte.clone(), baum(&ziel));
    s.datei("/lade/n1/n.jar", b"kaputt");
    assert!(d.umstellen(&p, &ziel, &mut inhalte, "P", w).await.is_err());
    s.datei("/lade/n1/n.jar", b"n1");
    let mut quer = beilagen.to_vec();
    quer.push(("overrides/saves-datei/x", b"x"));
    fs::write(ziel.join("saves-datei"), b"Datei statt Ordner").unwrap();
    let pq = d
        .paket_oeffnen(&mrpack(o.path(), &index(dateien), &quer))
        .await
        .unwrap();
    assert!(d.umstellen(&pq, &ziel, &mut inhalte, "P", w).await.is_err());
    fs::remove_file(ziel.join("saves-datei")).unwrap();
    assert_eq!(inhalte, stand);
    assert_eq!(baum(&ziel), vorher);
    assert_eq!(fs::read(ziel.join("config/gleich")).unwrap(), b"1");

    let e = d.umstellen(&p, &ziel, &mut inhalte, "P", w).await.unwrap();
    let kurz: Vec<_> = inhalte
        .iter()
        .map(|i| {
            (
                serde_json::to_value(&i.source).unwrap()["version_id"]
                    .as_str()
                    .unwrap()
                    .to_owned(),
                i.enabled,
            )
        })
        .collect();
    assert_eq!(
        kurz,
        [
            ("e1".into(), true),
            ("a2".into(), false),
            ("n1".into(), true)
        ]
    );
    assert_eq!(inhalte[0], eigen);
    let lesen = |p: &str| fs::read_to_string(ziel.join(p)).unwrap_or_default();
    for (pfad, soll) in [
        ("config/gleich", "2"),
        ("config/geaendert", "2"),
        ("config/neu", "2"),
        ("config/entfernt", ""),
        ("config/entfernt-geaendert", "meins"),
        ("options.txt", "meins"),
        ("saves/Welt/level.dat", "gespielt"),
        ("saves/Welt/mehr.dat", ""),
        ("saves/Eigene/level.dat", "eigen"),
        ("mods/selbst.jar", "selbst"),
        ("resourcepacks/r.zip", ""),
    ] {
        assert_eq!(lesen(pfad), soll, "{pfad}");
    }
    // Vom Spieler Geändertes liegt in der Sicherung, sonst nichts.
    assert_eq!(baum(&e.sicherung.unwrap()), ["config/geaendert"]);
    assert!(!baum(&ziel).iter().any(|p| p.contains(".tmp")));
}

#[tokio::test]
async fn mods_ausserhalb_des_mods_ordners_brauchen_zustimmung() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let ziel = o.path().join("spiel");
    let d = s.dienste(o.path(), true);
    let boese = mod_jar("boese", "1");
    s.json("POST /mr/version_files", json!({}));
    s.datei("/lade/b.jar", &boese);
    let pfade = [
        "custom_mods/a.jar",
        "Mods/b.jar",
        "mods/unter/c.jar",
        "mods/d.JAR",
        "mods/e.jar.DISABLED",
        "config/f.jar",
        "custom_mods/g.zip",
    ];
    // Einmal im Index, einmal als Beilage: dieselbe Regel.
    let l: Vec<_> = pfade
        .iter()
        .map(|p| eintrag(&s, p, "/lade/b.jar", &boese))
        .collect();
    let im_archiv: Vec<_> = pfade.iter().map(|p| format!("overrides/{p}")).collect();
    let rest: Vec<_> = im_archiv.iter().map(|p| (p.as_str(), &boese[..])).collect();
    let cf = json!({"minecraft": {"version": "1.21.11"}, "manifestType": "minecraftModpack", "files": []});
    let salami = json!({"name": "x", "game_version": "1.21.11", "loader": "fabric"});
    for pack in [
        mrpack(o.path(), &index(json!(l)), &[]),
        legen(
            o.path(),
            "b.mrpack",
            ("modrinth.index.json", &index(json!([]))),
            &rest,
        ),
        legen(o.path(), "c.zip", ("manifest.json", &cf), &rest),
        legen(o.path(), "s.salamipack", ("profile.json", &salami), &rest),
    ] {
        let p = d.paket_oeffnen(&pack).await.unwrap();
        let mut unbekannt = p.vorschau().unbekannte_mods.clone();
        unbekannt.sort();
        let mut soll = pfade.to_vec();
        soll.sort();
        assert_eq!(unbekannt, soll, "{pack:?}");
        assert!(!p.vorschau().alles_bekannt);
        let e = d.importieren(&p, &ziel, Wahl::default()).await;
        assert!(matches!(e, Err(Fehler::NichtBestaetigt)));
    }
    assert!(sauber(o.path()));
}

#[tokio::test]
async fn uebliche_packs_ohne_warnung() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let d = s.dienste(o.path(), false);
    let jar = mod_jar("gut", "1");
    let v = s.mr_version("G", "g1", "release", "gut.jar", &jar, json!([]));
    s.json("POST /mr/version_files", json!({sha1_hex(&jar): v}));
    let l = json!([
        eintrag(&s, "mods/gut.jar", "/lade/g1/gut.jar", &jar),
        eintrag(&s, "mods/1.21/gut.jar", "/lade/g1/gut.jar", &jar)
    ]);
    let p = d
        .paket_oeffnen(&mrpack(
            o.path(),
            &index(l),
            &[
                ("overrides/config/a.json5", b"{}"),
                ("overrides/mods/.index/gut.pw.toml", b"name = 1"),
                ("overrides/mods/README.txt", b"hallo"),
                ("overrides/custom_mods/gut.jar", &jar),
                ("overrides/kubejs/client_scripts/a.js", b"//"),
                ("overrides/resourcepacks/a.zip", &zip(&[("a", b"b")])),
            ],
        ))
        .await
        .unwrap();
    let v = p.vorschau();
    assert!(
        !v.braucht_zustimmung(),
        "{:?} {:?}",
        v.programme,
        v.unbekannte_mods
    );
    // Die Einstellungen im Archiv kennt keine Plattform.
    assert!(!v.alles_bekannt);
    d.importieren(&p, &o.path().join("spiel"), Wahl::default())
        .await
        .unwrap();
}

#[tokio::test]
async fn getarnte_programme_kommen_nicht_an() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let ziel = o.path().join("spiel");
    let d = s.dienste(o.path(), false);
    s.json("POST /mr/version_files", json!({}));
    for (pfad, inhalt) in [
        ("config/a.txt", &b"MZ\x90\x00"[..]),
        ("config/b", b"#!/bin/sh"),
        ("mods/c.txt", b"PK\x03\x04"),
        ("resourcepacks/d.zip", b"\x7fELF"),
    ] {
        s.datei("/lade/x", inhalt);
        let j = index(json!([eintrag(&s, pfad, "/lade/x", inhalt)]));
        let p = d.paket_oeffnen(&mrpack(o.path(), &j, &[])).await.unwrap();
        // Vor dem Laden ist nur die unbekannte Herkunft zu sehen.
        assert_eq!(p.vorschau().fremde_quellen, ["127.0.0.1"]);
        assert!(!p.vorschau().alles_bekannt);
        let e = d.importieren(&p, &ziel, Wahl::default()).await;
        assert!(
            matches!(e, Err(Fehler::PackUnsicher { .. })),
            "{pfad}: {e:?}"
        );
        assert!(sauber(o.path()));
    }
}

/// Bekannte Skript-Mods lösen die Frage aus, egal wie das Pack sie mitbringt und ob Skripte dabei sind.
#[tokio::test]
async fn skript_mods_brauchen_zustimmung() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let d = s.dienste(o.path(), true);
    let ziel = o.path().join("spiel");
    let jar = mod_jar("minescript", "1");
    let v = s.mr_version("KcpXWngB", "m1", "release", "ms.jar", &jar, json!([]));
    s.json("POST /mr/version_files", json!({sha1_hex(&jar): v}));
    s.json("/mr/versions", json!([v]));
    let mr = |pfad| index(json!([eintrag(&s, pfad, "/lade/m1/ms.jar", &jar)]));
    let salami = json!({"name": "S", "game_version": "1.21.11", "loader": "fabric", "mods": [
        {"id": uuid::Uuid::new_v4(), "enabled": true, "display_name": "Harmlos", "source": {"type": "modrinth",
            "project_id": "KcpXWngB", "version_id": "m1", "file_name": "ms.jar", "download_url": null, "file_hash_sha1": null}}]});
    for pack in [
        mrpack(o.path(), &mr("mods/ms.jar"), &[]),
        legen(
            o.path(),
            "aus.mrpack",
            ("modrinth.index.json", &mr("mods/ms.jar.disabled")),
            &[],
        ),
        legen(
            o.path(),
            "tief.mrpack",
            ("modrinth.index.json", &mr("mods/1.21/ms.jar")),
            &[],
        ),
        legen(
            o.path(),
            "archiv.mrpack",
            ("modrinth.index.json", &index(json!([]))),
            &[("overrides/mods/ms.jar", &jar)],
        ),
        legen(o.path(), "s.salamipack", ("profile.json", &salami), &[]),
    ] {
        let p = d.paket_oeffnen(&pack).await.unwrap();
        let v = p.vorschau();
        assert_eq!(v.skript_mods, ["Minescript"], "{pack:?}");
        assert!(v.unbekannte_mods.is_empty() && v.programme.is_empty());
        assert!(v.braucht_zustimmung() && !v.alles_bekannt);
        let e = d.importieren(&p, &ziel, Wahl::default()).await;
        assert!(matches!(e, Err(Fehler::NichtBestaetigt)));
    }

    // Dasselbe bei CurseForge
    let datei = cf_datei(657474, 7, "ms.jar", &jar, None);
    s.json("POST /cf/mods/files", json!({"data": [datei]}));
    s.json(
        "POST /cf/mods",
        json!({"data": [cf_mod(657474, "Minescript", 6)]}),
    );
    let cf = json!({"manifestType": "minecraftModpack", "name": "C",
        "minecraft": {"version": "1.21.11", "modLoaders": [{"id": "fabric-0.17.2", "primary": true}]},
        "files": [{"projectID": 657474, "fileID": 7, "required": true}]});
    let pack = legen(o.path(), "c.zip", ("manifest.json", &cf), &[]);
    let p = d.paket_oeffnen(&pack).await.unwrap();
    assert_eq!(p.vorschau().skript_mods, ["Minescript"]);
    assert!(sauber(o.path()));
}

/// Skripte zählen auch ohne ihre Mod, denn die kann der Spieler oder eine spätere Fassung nachreichen.
#[tokio::test]
async fn skripte_und_gelockerte_einstellungen_brauchen_zustimmung() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let d = s.dienste(o.path(), false);
    s.json("POST /mr/version_files", json!({}));
    for (pfad, inhalt) in [
        ("overrides/minescript/config.txt", &b"autorun[*] = a"[..]),
        ("overrides\\MineScript\\tief\\er\\a.txt", b"x"),
        ("client-overrides/skripte/start.pyj", b"x"),
        ("overrides/config/JSMacros/options.json", b"{}"),
        ("overrides/saves/Welt/customnpcs/scripts/a.js", b"x"),
        (
            "overrides/KubeJS/config/common.properties",
            b"disableClassFilter=true",
        ),
        (
            "overrides/config/fancymenu/customization/a.txt",
            b"action = runcmd",
        ),
    ] {
        let p = mrpack(o.path(), &index(json!([])), &[(pfad, inhalt)]);
        let p = d.paket_oeffnen(&p).await.unwrap();
        assert_eq!(p.vorschau().programme.len(), 1, "{pfad}");
        assert!(p.vorschau().braucht_zustimmung() && !p.vorschau().alles_bekannt);
    }
    let harmlos: [(&str, &[u8]); 3] = [
        (
            "overrides/kubejs/config/common.properties",
            b"disableClassFilter=false\nserverOnly=false",
        ),
        ("overrides/kubejs/server_scripts/a.js", b"x"),
        (
            "overrides/config/fancymenu/customization/a.txt",
            b"action = openlink",
        ),
    ];
    let p = mrpack(o.path(), &index(json!([])), &harmlos);
    let p = d.paket_oeffnen(&p).await.unwrap();
    assert!(
        !p.vorschau().braucht_zustimmung(),
        "{:?}",
        p.vorschau().programme
    );

    // Einzeln Geladenes ist vorher nicht zu sehen und zählt deshalb immer.
    let j = index(json!([eintrag(
        &s,
        "kubejs/config/common.properties",
        "/lade/x",
        b"x"
    )]));
    let p = d.paket_oeffnen(&mrpack(o.path(), &j, &[])).await.unwrap();
    assert_eq!(p.vorschau().programme, ["kubejs/config/common.properties"]);
}
