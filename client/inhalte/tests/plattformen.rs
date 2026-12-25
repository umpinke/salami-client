//! Suche, Pläne, Installieren und Aktualisieren gegen einen lokalen Server.

mod hilfe;

use hilfe::*;
use salami_core::Fehler as Kern;
use salami_daten::modell::{Inhalt, InhaltArt, Lader, Quelle};
use salami_inhalte::beschaffen::{downloads_durchsuchen, uebernehmen};
use salami_inhalte::bestand::{
    eigene_loeschen, eigene_modzahl, eigene_schalten, hinzufuegen, ladeliste,
};
use salami_inhalte::plattform::{Seite, Sortierung, Spur};
use salami_inhalte::{Bereich, Fehler, Plattform, Suche, Umgebung, Wunsch};
use serde_json::json;
use std::fs;

fn wunsch(projekt: &str) -> Wunsch {
    Wunsch {
        plattform: Plattform::Modrinth,
        projekt: projekt.into(),
        version: None,
        art: InhaltArt::Mod,
    }
}

fn umgebung(inhalte: &[Inhalt]) -> Umgebung<'_> {
    Umgebung {
        minecraft: "1.21.11",
        lader: Lader::Fabric,
        inhalte,
    }
}

#[tokio::test]
async fn suche_mit_filtern_und_ausfall_einer_plattform() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let d = s.dienste(o.path(), true);
    s.json(
        "/mr/search",
        json!({"hits": [{"project_id": "AA", "slug": "a", "project_type": "mod", "title": "A", "author": "x",
            "categories": ["fabric", "optimization"], "versions": ["1.21.11"], "icon_url": "javascript:x"}], "total_hits": 7}),
    );
    s.legen("/cf/mods/search", vec![status(500, "")]);
    let suche = Suche {
        text: "a b&c".into(),
        minecraft: vec!["1.21.11".into(), "26.4".into()],
        lader: vec![Lader::Fabric, Lader::Quilt],
        kategorien: vec!["optimization".into()],
        seite: Some(Seite::Client),
        sortierung: Sortierung::Downloads,
        ab: 20,
        anzahl: 20,
        ..Default::default()
    };
    // Kategorien gelten je Plattform, deshalb hier ohne.
    let ohne = Suche {
        kategorien: vec![],
        ..suche.clone()
    };
    let [(_, m), (_, c)] = d.suche_ueberall(&ohne).await;
    let m = m.unwrap();
    assert_eq!(
        (m.gesamt, m.treffer[0].lader.clone()),
        (7, vec![Lader::Fabric])
    );
    assert_eq!(m.treffer[0].kategorien, ["optimization"]);
    assert_eq!(m.treffer[0].bild, None);
    assert!(matches!(c, Err(Fehler::Kern(Kern::Netz { .. }))));
    assert_eq!(s.gefragt("/cf/").len(), 3);

    d.suche(Plattform::Modrinth, &suche).await.unwrap();
    let mr = &s.gefragt("/mr/")[1];
    let url = reqwest::Url::parse(&format!("http://x{}", mr.weg)).unwrap();
    let fragen: std::collections::HashMap<_, _> = url.query_pairs().into_owned().collect();
    assert_eq!(fragen["query"], "a b&c");
    assert_eq!(fragen["index"], "downloads");
    assert_eq!(fragen["offset"], "20");
    let f: Vec<Vec<String>> = serde_json::from_str(&fragen["facets"]).unwrap();
    assert_eq!(f[0], ["project_type:mod"]);
    assert_eq!(f[1], ["versions:1.21.11", "versions:26.4"]);
    assert_eq!(f[2], ["categories:fabric", "categories:quilt"]);
    assert_eq!(f[3], ["categories:optimization"]);
    assert!(f[4].contains(&"environment:client_only".into()));

    // Eigener User-Agent überall, der Schlüssel nur bei CurseForge.
    assert!(mr.kopf.contains("user-agent: SalamiClient/"));
    assert!(!mr.kopf.contains(SCHLUESSEL));
    assert!(s.gefragt("/cf/")[0].kopf.contains(SCHLUESSEL));
}

#[tokio::test]
async fn curseforge_suche_projekt_und_kategorien() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let d = s.dienste(o.path(), true);
    let mut m = cf_mod(12, "jei", 6);
    m["latestFilesIndexes"] = json!([
        {"gameVersion": "1.21.11", "fileId": 5, "filename": "x", "releaseType": 1, "modLoader": 4},
        {"gameVersion": "1.21.11", "fileId": 6, "filename": "x", "releaseType": 1, "modLoader": 6}]);
    s.json(
        "/cf/mods/search",
        json!({"data": [m], "pagination": {"totalCount": 99}}),
    );
    s.json("/cf/mods/12", json!({"data": m}));
    s.json("/cf/mods/12/description", json!({"data": "<p>x</p>"}));
    s.json("/cf/categories", json!({"data": [{"id": 6, "name": "Mods", "isClass": true}, {"id": 420, "name": "Storage"}]}));
    let cf = Plattform::CurseForge;
    let suche = Suche {
        minecraft: vec!["1.21.11".into()],
        lader: vec![Lader::NeoForge],
        kategorien: vec!["420".into()],
        anzahl: 999,
        ..Default::default()
    };
    let l = d.suche(cf, &suche).await.unwrap();
    assert_eq!((l.gesamt, l.treffer[0].lader.len()), (99, 2));
    let weg = &s.gefragt("search")[0].weg;
    for teil in [
        "gameId=432",
        "classId=6&",
        "pageSize=50",
        "modLoaderType=6",
        "categoryIds=%5B420%5D",
    ] {
        assert!(weg.contains(teil), "{weg}");
    }
    let weit = Suche {
        ab: 9_999,
        anzahl: 50,
        ..suche
    };
    assert!(d.suche(cf, &weit).await.unwrap().treffer.is_empty());
    let p = d.projekt(cf, "12").await.unwrap();
    assert!(p.text_ist_html && p.info.bereich == Some(Bereich::Mod));
    assert!(d.projekt(cf, "../games").await.is_err());
    let k = d.kategorien(cf, Bereich::Mod).await.unwrap();
    assert_eq!((k.len(), k[0].id.as_str()), (1, "420"));
}

#[tokio::test]
async fn begrenzung_schluessel_und_umleitung() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let d = s.dienste(o.path(), true);
    let leer = json!({"hits": [], "total_hits": 0}).to_string();
    s.legen(
        "/mr/search",
        vec![
            status(429, "X-Ratelimit-Reset: 1\r\n"),
            gut(leer.as_bytes()),
        ],
    );
    let vorher = std::time::Instant::now();
    d.suche(Plattform::Modrinth, &Suche::default())
        .await
        .unwrap();
    assert!(vorher.elapsed().as_millis() >= 900);

    // Lange Sperre: sofort Bescheid geben und bis dahin nicht weiter fragen.
    s.legen("/mr/search", vec![status(429, "Retry-After: 600\r\n")]);
    for _ in 0..2 {
        let f = d.suche(Plattform::Modrinth, &Suche::default()).await;
        assert!(matches!(f, Err(Fehler::Gebremst { sekunden, .. }) if sekunden > 500));
    }
    assert_eq!(s.gefragt("/mr/search").len(), 3);

    // Eine Umleitung bekommt den Schlüssel nicht zu sehen.
    let kopf = format!("Location: {}/dieb\r\n", s.basis);
    s.legen("/cf/mods/search", vec![status(302, &kopf)]);
    let f = d.suche(Plattform::CurseForge, &Suche::default()).await;
    let f = f.unwrap_err();
    assert!(!format!("{f:?} {f}").contains(SCHLUESSEL));
    assert!(s.gefragt("/dieb").is_empty());

    s.legen("/cf/mods/search", vec![status(403, "")]);
    let f = d.suche(Plattform::CurseForge, &Suche::default()).await;
    assert!(matches!(f, Err(Fehler::SchluesselAbgelehnt)));

    let ohne = s.dienste(o.path(), false);
    let vorher = s.gefragt("/cf/").len();
    let f = ohne.suche(Plattform::CurseForge, &Suche::default()).await;
    assert!(matches!(f, Err(Fehler::KeinSchluessel)));
    assert_eq!(s.gefragt("/cf/").len(), vorher);
}

#[tokio::test]
async fn erkennen_verlangt_die_starke_pruefsumme() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let d = s.dienste(o.path(), true);
    let (a, b, c) = (
        b"mod a".as_slice(),
        b"mod b".as_slice(),
        b"boese".as_slice(),
    );
    let spuren: Vec<Spur> = [a, b, c]
        .iter()
        .map(|i| {
            let p = o.path().join("x");
            fs::write(&p, i).unwrap();
            Spur::von_datei(&p).unwrap()
        })
        .collect();
    let va = s.mr_version("AA", "a1", "release", "a.jar", a, json!([]));
    s.json(
        "POST /mr/version_files",
        json!({ spuren[0].sha1.clone(): va }),
    );
    // Der dritte Treffer hat nur denselben Fingerabdruck, aber anderen Inhalt.
    s.json(
        "POST /cf/fingerprints/432",
        json!({"data": {"exactMatches": [
            {"id": 7, "file": cf_datei(7, 71, "b.jar", b, None)},
            {"id": 8, "file": cf_datei(8, 81, "gut.jar", b"etwas anderes", None)}]}}),
    );
    let e = d.erkennen(&spuren).await;
    let ids: Vec<_> = e
        .versionen
        .iter()
        .map(|v| v.as_ref().map(|v| v.id.as_str()))
        .collect();
    assert_eq!(ids, [Some("a1"), Some("71"), None]);
    let gefragt: serde_json::Value =
        serde_json::from_str(&s.gefragt("fingerprints")[0].inhalt).unwrap();
    assert_eq!(
        gefragt["fingerprints"],
        json!([spuren[1].fingerabdruck, spuren[2].fingerabdruck])
    );

    s.legen("POST /mr/version_files", vec![status(503, "")]);
    let e = d.erkennen(&spuren).await;
    assert!(e.versionen[1].is_some() && e.fehler[0].0 == Plattform::Modrinth);
}

/// A braucht B und C, B braucht A (Kreis), C empfiehlt D und verträgt sich nicht mit E.
#[tokio::test]
async fn plan_mit_abhaengigkeiten_und_ausfuehren() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let spiel = o.path().join("spiel");
    let d = s.dienste(o.path(), true);
    let braucht = |p: &str, art: &str| json!({"project_id": p, "dependency_type": art});
    let a1 = s.mr_version(
        "A",
        "a1",
        "release",
        "a-1.jar",
        b"a1",
        json!([braucht("B", "required")]),
    );
    let a2 = s.mr_version("A", "a2", "release", "a-2.jar", b"a2",
        json!([braucht("B", "required"), {"version_id": "c1", "dependency_type": "required"}, braucht("X", "embedded")]));
    let a3 = s.mr_version("A", "a3", "beta", "a-3.jar", b"a3", json!([]));
    let b1 = s.mr_version(
        "B",
        "b1",
        "release",
        "b.jar",
        b"b1",
        json!([braucht("A", "required"), braucht("F", "required")]),
    );
    s.mr_version("C", "c1", "release", "c.jar", b"c1",
        json!([braucht("D", "optional"), braucht("E", "incompatible"), {"file_name": "fremd.jar", "dependency_type": "required"}]));
    let e1 = s.mr_version("E", "e1", "release", "e.jar", b"e1", json!([]));
    let f1 = s.mr_version("F", "f1", "release", "f.jar", b"f1", json!([]));
    s.json("/mr/project/A/version", json!([a1, a2, a3]));
    s.json("/mr/project/B/version", json!([b1]));
    let titel = [
        ("A", "Alpha"),
        ("B", "Beta"),
        ("C", "Cesar"),
        ("D", "Dora"),
        ("E", "Emil"),
        ("F", "Fritz"),
    ];
    s.json(
        "/mr/projects",
        titel.iter().map(|(i, t)| mr_projekt(i, t, "mod")).collect(),
    );
    // Emil und Fritz sind schon da, Fritz ist ausgeschaltet.
    let eintrag = |v: &serde_json::Value| {
        let datei = &v["files"][0];
        let mut i = Inhalt::neu(
            InhaltArt::Mod,
            serde_json::from_value(json!({"type": "modrinth",
            "project_id": v["project_id"], "version_id": v["id"], "file_name": datei["filename"],
            "download_url": datei["url"], "file_hash_sha1": datei["hashes"]["sha1"]}))
            .unwrap(),
        );
        i.display_name = Some(v["project_id"].as_str().unwrap().into());
        i
    };
    let mut inhalte = vec![eintrag(&e1), eintrag(&f1)];
    inhalte[1].enabled = false;
    s.json("/mr/versions?ids=%5B%22e1%22%5D", json!([e1]));

    let plan = d.planen(&[wunsch("A")], umgebung(&inhalte)).await.unwrap();
    let posten: Vec<_> = plan
        .posten
        .iter()
        .map(|p| (p.titel.as_str(), p.version.id.as_str(), p.fuer.as_deref()))
        .collect();
    assert_eq!(
        posten,
        [
            ("Alpha", "a2", None),
            ("Beta", "b1", Some("Alpha")),
            ("Cesar", "c1", Some("Alpha"))
        ]
    );
    assert_eq!(plan.optional.iter().filter(|k| k.projekt == "D").count(), 1);
    assert_eq!(plan.einschalten, [inhalte[1].id]);
    assert_eq!(
        (plan.fehlt.len(), plan.fehlt[0].titel.as_str()),
        (1, "fremd.jar")
    );
    assert_eq!(plan.konflikte.len(), 1);
    assert_eq!(
        (
            plan.konflikte[0].titel.as_str(),
            plan.konflikte[0].mit.as_str()
        ),
        ("Cesar", "E")
    );

    // Beschädigter Download: Liste bleibt, nichts Halbes im Zwischenspeicher.
    s.datei("/lade/b1/b.jar", b"xx");
    let vorher = inhalte.clone();
    let f = d.ausfuehren(&plan, &spiel, &mut inhalte).await;
    assert!(matches!(f, Err(Fehler::Kern(Kern::Beschaedigt { .. }))));
    assert_eq!(inhalte, vorher);
    assert!(!baum(o.path())
        .iter()
        .any(|p| p.ends_with("b.jar") || p.contains(".tmp")));

    s.datei("/lade/b1/b.jar", b"b1");
    assert!(d
        .ausfuehren(&plan, &spiel, &mut inhalte)
        .await
        .unwrap()
        .is_empty());
    assert_eq!(inhalte.len(), 5);
    assert!(inhalte[1].enabled);
    let pfad = d.pfad(&inhalte[2], &spiel).unwrap().unwrap();
    assert_eq!(fs::read(&pfad).unwrap(), b"a2");

    // Version wechseln: gleiche Kennung, An/Aus bleibt; dieselbe noch einmal tut nichts.
    let alt = inhalte[2].id;
    inhalte[2].enabled = false;
    let fest = Wunsch {
        version: Some("a1".into()),
        ..wunsch("A")
    };
    let plan = d
        .planen(std::slice::from_ref(&fest), umgebung(&inhalte))
        .await
        .unwrap();
    assert_eq!((plan.posten.len(), plan.posten[0].ersetzt), (1, Some(alt)));
    d.ausfuehren(&plan, &spiel, &mut inhalte).await.unwrap();
    assert_eq!(
        (inhalte.len(), inhalte[2].id, inhalte[2].enabled),
        (5, alt, false)
    );
    assert_eq!(inhalte[2].version.as_deref(), Some("a1"));
    assert!(d
        .planen(&[fest], umgebung(&inhalte))
        .await
        .unwrap()
        .posten
        .is_empty());

    let vanilla = Umgebung {
        lader: Lader::Vanilla,
        ..umgebung(&[])
    };
    assert!(matches!(
        d.planen(&[wunsch("A")], vanilla).await,
        Err(Fehler::KeineVersion { .. })
    ));
}

#[tokio::test]
async fn aktualisieren_ohne_rueckschritt_und_gesperrte() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let d = s.dienste(o.path(), true);
    let v = |p: &str, id: &str, art: &str| {
        s.mr_version(p, id, art, &format!("{id}.jar"), id.as_bytes(), json!([]))
    };
    let (a1, a2) = (v("A", "a1", "release"), v("A", "a2", "release"));
    let (b3, b2) = (v("B", "b3", "beta"), v("B", "b2", "release"));
    let (g1, g2) = (v("G", "g1", "release"), v("G", "g2", "release"));
    let eintrag = |p: &str, id: &str| {
        Inhalt::neu(
            InhaltArt::Mod,
            serde_json::from_value(json!({"type": "modrinth", "project_id": p,
            "version_id": id, "file_name": format!("{id}.jar")}))
            .unwrap(),
        )
    };
    let mut inhalte = vec![eintrag("A", "a1"), eintrag("B", "b3"), eintrag("G", "g1")];
    inhalte[2].updates_enabled = false;
    let mut cf = Inhalt::neu(
        InhaltArt::Mod,
        serde_json::from_value(json!({"type": "curse_forge",
        "project_id": 9, "file_id": 91, "file_name": "c.jar"}))
        .unwrap(),
    );
    cf.display_name = Some("Cf".into());
    inhalte.push(cf.clone());
    s.json("/mr/versions", json!([a1, b3, g1]));
    let summe =
        |v: &serde_json::Value| v["files"][0]["hashes"]["sha1"].as_str().unwrap().to_owned();
    s.json(
        "POST /mr/version_files/update",
        json!({summe(&a1): a2, summe(&b3): b2, summe(&g1): g2}),
    );
    let datei = |id| cf_datei(9, id, "c.jar", b"c", None);
    s.legen(
        "POST /cf/mods/files",
        vec![
            gut(json!({"data": [datei(91)]}).to_string().as_bytes()),
            gut(json!({"data": [datei(95)]}).to_string().as_bytes()),
        ],
    );
    let mut m = cf_mod(9, "cf", 6);
    let eintrag = |id: u64, mc: &str, lader: u32, art: u32| json!({"gameVersion": mc, "fileId": id, "releaseType": art, "modLoader": lader});
    m["latestFilesIndexes"] = json!([
        eintrag(95, "1.21.11", 4, 1),
        eintrag(96, "1.21.11", 4, 3),
        eintrag(97, "1.21.11", 1, 1),
        eintrag(98, "26.4", 4, 1)
    ]);
    s.json("POST /cf/mods", json!({"data": [m]}));

    let u = d.aktualisierungen(umgebung(&inhalte)).await;
    assert!(u.fehler.is_empty(), "{:?}", u.fehler);
    let neu: Vec<_> = u
        .neu
        .iter()
        .map(|a| (a.inhalt, a.version.id.as_str()))
        .collect();
    assert_eq!(neu, [(inhalte[0].id, "a2"), (cf.id, "95")]);
    assert_eq!(u.neu[0].wunsch().version.as_deref(), Some("a2"));

    s.legen("/mr/versions", vec![status(503, "")]);
    let u = d.aktualisierungen(umgebung(&inhalte[..3])).await;
    assert!(u.neu.is_empty() && u.fehler[0].0 == Plattform::Modrinth);
}

#[tokio::test]
async fn gesperrte_curseforge_dateien_von_hand() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let spiel = o.path().join("spiel");
    let d = s.dienste(o.path(), true);
    let eintrag = |id: u64, name: &str, url: Option<String>, inhalt: &[u8]| {
        Inhalt::neu(
            InhaltArt::Mod,
            Quelle::CurseForge {
                project_id: id,
                file_id: id * 10,
                file_name: name.into(),
                download_url: url,
                file_hash_sha1: Some(salami_core::datei::sha1_hex(inhalt)),
                file_fingerprint: None,
                weitere: Default::default(),
            },
        )
    };
    s.datei("/lade/frei.jar", b"frei");
    s.legen("/lade/nein.jar", vec![status(401, "")]);
    let mut inhalte = vec![
        eintrag(1, "gesperrt.jar", None, b"gesperrt"),
        eintrag(
            2,
            "nein.jar",
            Some(format!("{}/lade/nein.jar", s.basis)),
            b"nein",
        ),
        eintrag(
            3,
            "frei.jar",
            Some(format!("{}/lade/frei.jar", s.basis)),
            b"frei",
        ),
    ];
    s.json(
        "POST /cf/mods/files",
        json!({"data": [cf_datei(1, 10, "gesperrt.jar", b"gesperrt", None)]}),
    );
    s.json("POST /cf/mods", json!({"data": [cf_mod(1, "eins", 6)]}));
    let hand = d.besorgen(&mut inhalte, &spiel).await.unwrap();
    assert_eq!(hand.len(), 2);
    assert_eq!(
        hand[0].link.as_deref(),
        Some("https://www.curseforge.com/minecraft/mc-mods/eins/files/10")
    );
    assert_eq!(hand[0].groesse, Some(8));
    assert!(d.pfad(&inhalte[2], &spiel).unwrap().unwrap().exists());
    // Der Schlüssel geht nicht an den Download-Rechner.
    assert!(s
        .gefragt("/lade/")
        .iter()
        .all(|a| !a.kopf.contains(SCHLUESSEL)));

    let laden = o.path().join("Downloads");
    fs::create_dir(&laden).unwrap();
    fs::write(laden.join("falsch.jar"), b"GESPERRT").unwrap();
    assert!(matches!(
        uebernehmen(&hand[0], &laden.join("falsch.jar")),
        Err(Fehler::FalscheDatei { .. })
    ));
    assert!(!hand[0].ziel.exists());
    fs::write(laden.join("gesperrt (1).jar"), b"gesperrt").unwrap();
    let rest = downloads_durchsuchen(&laden, hand.clone()).unwrap();
    assert_eq!(rest, hand[1..]);
    assert_eq!(fs::read(&hand[0].ziel).unwrap(), b"gesperrt");
    assert_eq!(d.besorgen(&mut inhalte, &spiel).await.unwrap().len(), 1);
}

#[tokio::test]
async fn pakete_schalten_ausweichen_und_eigene_dateien() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let spiel = o.path().join("spiel");
    let d = s.dienste(o.path(), true);
    let r1 = s.mr_version("R", "r1", "release", "rp.zip", b"rp1", json!([]));
    let r2 = s.mr_version("R", "r2", "release", "rp-2.zip", b"rp2", json!([]));
    s.json("/mr/project/R/version", json!([r1]));
    s.json(
        "/mr/projects",
        json!([mr_projekt("R", "Rp", "resourcepack")]),
    );
    fs::create_dir_all(spiel.join("resourcepacks")).unwrap();
    fs::write(spiel.join("resourcepacks/rp.zip"), b"vom Spieler").unwrap();
    let w = Wunsch {
        art: InhaltArt::Ressourcenpaket,
        ..wunsch("R")
    };
    let mut inhalte = vec![];
    let plan = d
        .planen(std::slice::from_ref(&w), umgebung(&inhalte))
        .await
        .unwrap();
    d.ausfuehren(&plan, &spiel, &mut inhalte).await.unwrap();
    assert_eq!(baum(&spiel.join("resourcepacks")), ["rp (2).zip", "rp.zip"]);
    d.schalten(&mut inhalte[0], &spiel, false).unwrap();
    assert_eq!(
        baum(&spiel.join("resourcepacks")),
        ["rp (2).zip.disabled", "rp.zip"]
    );

    // Ausgeschaltet aktualisieren: bleibt aus, die alte Datei verschwindet.
    s.json("/mr/project/R/version", json!([r2]));
    let w = Wunsch {
        version: Some("r2".into()),
        ..w
    };
    let plan = d.planen(&[w], umgebung(&inhalte)).await.unwrap();
    d.ausfuehren(&plan, &spiel, &mut inhalte).await.unwrap();
    assert_eq!(
        baum(&spiel.join("resourcepacks")),
        ["rp-2.zip.disabled", "rp.zip"]
    );

    // Eigene Dateien: was der Launcher selbst abgelegt hat, zählt nicht.
    let mods = spiel.join("mods");
    fs::create_dir_all(mods.join("salami-1.21.11-fabric")).unwrap();
    fs::write(mods.join("salami-1.21.11-fabric/x.jar"), b"").unwrap();
    fs::write(mods.join("eigen.jar.disabled"), mod_jar("eigen", "1")).unwrap();
    fs::write(mods.join("vom-launcher.jar"), b"").unwrap();
    fs::write(mods.join("notiz.txt"), b"").unwrap();
    fs::write(
        spiel.join(".salami-managed-mods.json"),
        r#"{"files":["vom-launcher.jar"]}"#,
    )
    .unwrap();
    let quelle = o.path().join("neu.jar");
    fs::write(&quelle, mod_jar("neu", "2")).unwrap();
    hinzufuegen(&quelle, &spiel).unwrap();
    assert!(matches!(
        hinzufuegen(&quelle, &spiel),
        Err(Fehler::SchonDa { .. })
    ));
    fs::write(o.path().join("bild.zip"), zip(&[("a.png", b"x")])).unwrap();
    assert!(matches!(
        hinzufuegen(&o.path().join("bild.zip"), &spiel),
        Err(Fehler::UnbekannteDatei { .. })
    ));
    let eigene = d.eigene_dateien(&spiel, &inhalte).unwrap();
    let kurz: Vec<_> = eigene.iter().map(|e| (e.name.as_str(), e.an)).collect();
    assert_eq!(
        kurz,
        [("eigen.jar", false), ("neu.jar", true), ("rp.zip", true)]
    );
    assert_eq!(eigene_modzahl(&spiel), 2);
    assert_eq!(eigene[0].angaben[0].id, "eigen");
    assert!(eigene_schalten(&eigene[0], true)
        .unwrap()
        .ends_with("mods/eigen.jar"));

    let korb = o.path().join("korb");
    let weg = d.datei_loeschen(&inhalte[0], &spiel, &korb).unwrap();
    assert_eq!(fs::read(weg.unwrap()).unwrap(), b"rp2");
    assert_eq!(d.datei_loeschen(&inhalte[0], &spiel, &korb).unwrap(), None);
    assert_eq!(baum(&spiel.join("resourcepacks")), ["rp.zip"]);
    // Gleicher Name im Papierkorb: beide bleiben erhalten.
    fs::write(korb.join("rp.zip"), b"frueher").unwrap();
    let weg = eigene_loeschen(&eigene[2], &korb).unwrap();
    assert_eq!(fs::read(weg).unwrap(), "vom Spieler".as_bytes());
    assert_eq!(baum(&korb), ["2 rp.zip", "rp-2.zip.disabled", "rp.zip"]);
}

#[test]
fn jede_mod_nur_einmal() {
    let o = tempfile::tempdir().unwrap();
    let datei = |name: &str, inhalt: Vec<u8>| {
        let p = o.path().join(name);
        fs::write(&p, inhalt).unwrap();
        p
    };
    let eigen = datei("e.jar", mod_jar("sodium", "9"));
    let (p1, p2) = (
        datei("p1.jar", mod_jar("sodium", "1")),
        datei("p2.jar", mod_jar("iris", "1")),
    );
    let (s1, s2) = (
        datei("s1.jar", mod_jar("iris", "2")),
        datei("s2.jar", b"kein zip".to_vec()),
    );
    let l = ladeliste(
        std::slice::from_ref(&eigen),
        &[p1, p2.clone()],
        &[s1, s2.clone()],
    );
    assert_eq!(l, [eigen, p2, s2]);
}

/// Echtes Modrinth, sparsam: `./bauen.sh test -p salami-inhalte -- --ignored`
#[tokio::test]
#[ignore = "braucht Internet"]
async fn echtes_modrinth() {
    let o = tempfile::tempdir().unwrap();
    let ordner = salami_core::Ordner::neu(o.path()).unwrap();
    let l =
        salami_core::laden::Lader::neu(&ordner, std::sync::Arc::new(|_| {}), Default::default())
            .unwrap();
    let d = salami_inhalte::Dienste::neu(&ordner, &Default::default(), l).unwrap();
    let suche = Suche {
        text: "modmenu".into(),
        minecraft: vec!["1.21.11".into()],
        lader: vec![Lader::Fabric],
        seite: Some(Seite::Client),
        anzahl: 3,
        ..Default::default()
    };
    let t = d.suche(Plattform::Modrinth, &suche).await.unwrap().treffer;
    let menu = t
        .iter()
        .find(|t| t.titel == "Mod Menu")
        .expect("Mod Menu gefunden");
    let seite = d.projekt(menu.plattform, &menu.projekt).await.unwrap();
    assert!(!seite.text.is_empty() && !seite.mitwirkende.is_empty());
    let kategorien = d.kategorien(menu.plattform, Bereich::Mod).await.unwrap();
    assert!(kategorien.iter().any(|k| k.id == "optimization"));
    let plan = d
        .planen(&[wunsch(&menu.projekt)], umgebung(&[]))
        .await
        .unwrap();
    println!(
        "{:?}",
        plan.posten
            .iter()
            .map(|p| (&p.titel, &p.version.nummer, p.version.datei.groesse))
            .collect::<Vec<_>>()
    );
    let mut inhalte = vec![];
    assert!(d
        .ausfuehren(&plan, o.path(), &mut inhalte)
        .await
        .unwrap()
        .is_empty());
    let datei = d.pfad(&inhalte[0], o.path()).unwrap().unwrap();
    assert_eq!(
        salami_inhalte::metadaten::mod_lesen(&datei).unwrap()[0].id,
        "modmenu"
    );
    let e = d.erkennen(&[Spur::von_datei(&datei).unwrap()]).await;
    assert_eq!(e.versionen[0].as_ref().unwrap().projekt, menu.projekt);
    let u = d.aktualisierungen(umgebung(&inhalte)).await;
    assert!(u.neu.is_empty() && u.fehler.is_empty(), "{u:?}");
}
