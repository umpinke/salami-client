#![cfg(unix)]
mod hilfe;

use hilfe::*;
use salami_core::Abbruch;
use salami_daten::modell::*;
use salami_daten::profile::Auswahl;
use salami_daten::{Bestaetigung, Daten, Fehler, Kopierstand};
use serde_json::json;
use std::fs;
use std::sync::Barrier;
use uuid::Uuid;

fn mod_datei(name: &str) -> Inhalt {
    let q = Quelle::Local {
        file_name: name.into(),
        weitere: Default::default(),
    };
    Inhalt::neu(InhaltArt::Mod, q)
}

fn alt_machen(f: &Feld, name: &str, tage: i64) {
    let akte = f.profile(".papierkorb").join(name).join("profil.json");
    let mut v: serde_json::Value = serde_json::from_str(&lesen(&akte)).unwrap();
    v["geloescht"] = json!(v["geloescht"].as_i64().unwrap() - tage * 86_400_000);
    fs::write(akte, v.to_string()).unwrap();
}

fn gemeinsam() -> Spielordner {
    Spielordner::Gemeinsamer {
        path: "groups/freunde".into(),
    }
}

#[test]
fn anlegen_aendern_suchen() {
    let f = Feld::neu();
    let d = f.daten();
    let a = d
        .anlegen(profil("Übermods"), &[mod_datei("ä.jar")], None)
        .unwrap();
    let b = d.anlegen(profil("übermods"), &[], None).unwrap();
    let c = d.anlegen(profil("con"), &[], None).unwrap();
    // Auch ohne Unterschied zwischen groß und klein eindeutig, soweit das Dateisystem mitspielt.
    assert_eq!(
        (a.path.as_str(), b.path.as_str(), c.path.as_str()),
        ("Übermods", "übermods (2)", "_con")
    );
    assert!(f.profile("übermods (2)").is_dir());

    let vorher = d.profil(a.id).unwrap();
    let neu = d
        .aendern(b.id, None, |p| {
            p.id = Uuid::nil();
            p.path = "../weg".into();
            p.is_standard_version = true;
            p.group = Some("Freunde".into());
            p.pinned = true;
            p.settings.memory = Some(Speicher { min: 9000, max: 2 });
            p.weitere.insert("zukunft".into(), json!([1]));
        })
        .unwrap();
    assert_eq!((neu.id, neu.path.as_str()), (b.id, "übermods (2)"));
    assert!(!neu.is_standard_version);
    assert_eq!(neu.settings.memory, Some(Speicher { min: 512, max: 512 }));
    assert_eq!(d.profil(b.id).unwrap().weitere["zukunft"], json!([1]));
    assert_eq!(d.profil(a.id).unwrap(), vorher);

    let ids = |t: &str| {
        d.suchen(t)
            .unwrap()
            .iter()
            .map(|p| p.id)
            .collect::<Vec<_>>()
    };
    assert_eq!(ids("ÜBER"), [b.id, a.id]);
    assert_eq!(ids("freund"), [b.id]);
    assert_eq!(d.gruppen().unwrap()["Freunde"], 1);
    assert!(d.aendern(a.id, None, |p| p.name = "  ".into()).is_err());
    assert!(d.anlegen(a, &[], None).is_err());
    assert_eq!(
        namen(&f.ordner.profile),
        ["_con", "Übermods", "übermods (2)"]
    );
}

#[test]
fn heikles_braucht_bestaetigung() {
    let f = Feld::neu();
    let d = f.daten();
    let fremd = f.temp.path().join("fremd");
    fs::create_dir(&fremd).unwrap();
    let id = d.anlegen(profil("a"), &[], None).unwrap().id;
    let setzen = |p: &mut Profil| {
        p.settings.java_path = Some("/x/java".into());
        p.settings.use_custom_java_path = true;
        p.settings.custom_jvm_args = Some("-Xss4m -javaagent:x.jar".into());
        p.game_folder = Spielordner::Fremder {
            path: fremd.to_str().unwrap().into(),
        };
    };
    let Err(Fehler::BestaetigungNoetig { risiken }) = d.aendern(id, None, setzen) else {
        panic!()
    };
    assert_eq!(risiken.len(), 3);
    assert_eq!(d.profil(id).unwrap().settings, Default::default());
    let ja = Bestaetigung::erfragen(risiken, |_| true);
    d.aendern(id, ja.as_ref(), setzen).unwrap();
    // Bestätigtes bleibt gültig, Neues nicht.
    d.aendern(id, None, |p| p.name = "b".into()).unwrap();
    assert!(d
        .aendern(id, ja.as_ref(), |p| p.settings.java_path =
            Some("/y".into()))
        .is_err());
    // Auch beim Anlegen, z. B. aus einem Modpack.
    let mut p = profil("böse");
    p.settings.custom_jvm_args = Some("@datei".into());
    assert!(matches!(
        d.anlegen(p, &[], None),
        Err(Fehler::BestaetigungNoetig { .. })
    ));
    // Ordner des Launchers und Netzpfade gehen nie.
    for pfad in [f.ordner.profile.to_str().unwrap(), "//server/x", "rel"] {
        let risiko = salami_daten::Risiko {
            art: salami_daten::RisikoArt::Ordner,
            wert: pfad.into(),
        };
        let ja = Bestaetigung::erfragen(vec![risiko], |_| true);
        let r = d.aendern(id, ja.as_ref(), |p| {
            p.game_folder = Spielordner::Fremder { path: pfad.into() }
        });
        assert!(matches!(r, Err(Fehler::Kern(_))), "{pfad}");
    }
}

#[test]
fn papierkorb_hin_und_zurueck() {
    let f = Feld::neu();
    let d = f.daten();
    let fremd = f.temp.path().join("fremde Welt");
    datei(&fremd.join("level.dat"), "wichtig");
    let mut p = profil("Ärger");
    p.weitere.insert("x".into(), json!(1));
    let p = d.anlegen(p, &[mod_datei("a.jar")], None).unwrap();
    datei(&f.profile("Ärger/saves/Welt/level.dat"), "w");
    link(&fremd, &f.profile("Ärger/saves/Fremd"));

    let g = d.loeschen(p.id).unwrap();
    assert!(g.mit_ordner && !f.profile("Ärger").exists());
    assert!(matches!(d.profil(p.id), Err(Fehler::ProfilFehlt)));
    // Inzwischen ist der Name vergeben.
    d.anlegen(profil("Ärger"), &[], None).unwrap();
    let z = d
        .wiederherstellen(&d.papierkorb().unwrap()[0].name)
        .unwrap();
    assert_eq!((z.id, z.path.as_str()), (p.id, "Ärger (2)"));
    assert_eq!(z.weitere["x"], 1);
    assert_eq!(d.inhalte(z.id).unwrap().inhalte.len(), 1);
    assert_eq!(lesen(f.profile("Ärger (2)/saves/Welt/level.dat")), "w");
    assert!(d.papierkorb().unwrap().is_empty());

    // 29 Tage bleiben, 31 gehen; der Verknüpfung folgt niemand.
    let g = d.loeschen(p.id).unwrap();
    alt_machen(&f, &g.name, 29);
    d.aufraeumen().unwrap();
    assert_eq!(d.papierkorb().unwrap().len(), 1);
    alt_machen(&f, &g.name, 2);
    d.aufraeumen().unwrap();
    assert!(namen(f.profile(".papierkorb")).is_empty());
    assert_eq!(lesen(fremd.join("level.dat")), "wichtig");
    assert!(d.wiederherstellen("../Ärger").is_err());
    assert!(d.endgueltig_loeschen("..").is_err());
}

#[test]
fn profilordner_als_verknuepfung() {
    let f = Feld::neu();
    let d = f.daten();
    let p = d.anlegen(profil("L"), &[], None).unwrap();
    let echt = f.temp.path().join("echt");
    datei(&echt.join("options.txt"), "x");
    fs::remove_dir(f.profile("L")).unwrap();
    link(&echt, &f.profile("L"));
    let k = d
        .kopieren(p.id, "K", &Auswahl::Alles, &Abbruch::new(), &|_| {})
        .unwrap();
    assert_eq!(lesen(f.profile("K/options.txt")), "x");
    assert!(k.ausgelassen.is_empty());
    let g = d.loeschen(p.id).unwrap();
    d.endgueltig_loeschen(&g.name).unwrap();
    assert_eq!(lesen(echt.join("options.txt")), "x");
}

#[test]
fn gemeinsamer_ordner_bleibt_beim_loeschen() {
    let f = Feld::neu();
    let d = f.daten();
    let standard = d.standardprofil().unwrap();
    assert_eq!(d.standardprofil().unwrap(), standard);
    assert_eq!(standard.id, STANDARDPROFIL);
    assert_eq!(
        f.ordner.spielordner(&standard).unwrap(),
        f.profile("salamiclient/1.21.11")
    );
    assert!(matches!(d.loeschen(standard.id), Err(Fehler::StandardFest)));

    datei(&f.profile("groups/freunde/saves/W/level.dat"), "w");
    let mut p = profil("Teil");
    p.game_folder = gemeinsam();
    let p = d.anlegen(p, &[], None).unwrap();
    assert!(d.loeschen(p.id).unwrap().mit_ordner);
    assert_eq!(lesen(f.profile("groups/freunde/saves/W/level.dat")), "w");

    let mut p = profil("Pack");
    p.game_folder = gemeinsam();
    p.modpack_info = Some(Modpack {
        source: Herkunft::Modrinth {
            project_id: "a".into(),
            version_id: "b".into(),
        },
        file_hash: None,
        weitere: Default::default(),
    });
    assert!(d.anlegen(p, &[], None).is_err());
}

#[test]
fn kopieren_auswahl_abbruch_und_verknuepfungen() {
    let f = Feld::neu();
    let d = f.daten();
    let fremd = f.temp.path().join("fremd");
    datei(&fremd.join("geheim"), "g");
    let p = d.anlegen(profil("O"), &[mod_datei("m.jar")], None).unwrap();
    d.gespielt(p.id, 5, 100).unwrap();
    datei(&f.profile("O/saves/Wält/level.dat"), "w");
    datei(&f.profile("O/saves/Wält/session.lock"), "☃");
    datei(&f.profile("O/options.txt"), "o");
    link(&fremd, &f.profile("O/config"));

    let staende = std::cell::RefCell::new(vec![]);
    let melden = |s| staende.borrow_mut().push(s);
    let alles = d
        .kopieren(p.id, "O", &Auswahl::Alles, &Abbruch::new(), &melden)
        .unwrap();
    let stand = |dateien, bytes| Kopierstand {
        dateien,
        dateien_gesamt: 2,
        bytes,
        bytes_gesamt: 2,
    };
    assert_eq!(*staende.borrow(), [stand(1, 1), stand(2, 2)]);
    assert_eq!(alles.profil.path, "O (2)");
    assert_eq!(alles.profil.playtime_seconds, 0);
    assert_eq!(alles.ausgelassen, [f.profile("O/config")]);
    assert_eq!(namen(f.profile("O (2)")), ["options.txt", "saves"]);
    assert_eq!(namen(f.profile("O (2)/saves/Wält")), ["level.dat"]);
    assert_eq!(d.inhalte(alles.profil.id).unwrap().inhalte.len(), 1);

    let teile = Auswahl::Teile(vec![
        "saves/Wält".into(),
        "config/geheim".into(),
        "fehlt".into(),
    ]);
    let k = d
        .kopieren(p.id, "T", &teile, &Abbruch::new(), &|_| {})
        .unwrap();
    assert_eq!(namen(f.profile("T")), ["saves"]);
    assert_eq!(k.ausgelassen.len(), 1);

    let boese = Auswahl::Teile(vec!["../O".into()]);
    assert!(d
        .kopieren(p.id, "B", &boese, &Abbruch::new(), &|_| {})
        .is_err());
    let ab = Abbruch::new();
    ab.cancel();
    assert!(d
        .kopieren(p.id, "A", &Auswahl::Alles, &ab, &|_| {})
        .is_err());
    assert_eq!(namen(&f.ordner.profile), ["O", "O (2)", "T"]);
    assert_eq!(d.profile().unwrap().profile.len(), 3);
}

#[test]
fn verschwundener_ordner_wird_nicht_still_ersetzt() {
    let f = Feld::neu();
    let d = f.daten();
    let id = d.anlegen(profil("V"), &[], None).unwrap().id;
    fs::remove_dir(f.profile("V")).unwrap();
    // Nie gespielt: nichts zu vermissen.
    d.vor_dem_spiel(id).unwrap();
    d.gespielt(id, 1, 1).unwrap();
    for r in [
        d.vor_dem_spiel(id).map(drop),
        d.kopieren(id, "K", &Auswahl::Alles, &Abbruch::new(), &|_| {})
            .map(drop),
    ] {
        assert!(matches!(r, Err(Fehler::OrdnerFehlt { pfad }) if pfad == f.profile("V")));
    }
    assert!(namen(&f.ordner.profile).is_empty());
}

#[test]
fn reparieren_laesst_eigenes_liegen() {
    let f = Feld::neu();
    let d = f.daten();
    let p = d.anlegen(profil("R"), &[], None).unwrap();
    for n in [
        "mods/salami-1.21.11-fabric/a.jar",
        "mods/salami-1.21.11-fabric-x1/a.jar",
        "mods/nrc-1.21.11-fabric/a.jar",
        "mods/salami-1.21.1-fabric/a.jar",
        "mods/eigene.jar",
        "custom_mods/b.jar",
        "saves/W/level.dat",
        "options.txt",
    ] {
        datei(&f.profile("R").join(n), "x");
    }
    assert_eq!(d.reparieren(p.id).unwrap().len(), 3);
    assert_eq!(
        namen(f.profile("R/mods")),
        ["eigene.jar", "salami-1.21.1-fabric"]
    );
    assert_eq!(
        namen(f.profile("R")),
        ["custom_mods", "mods", "options.txt", "saves"]
    );
}

#[test]
fn zwei_programme_gleichzeitig() {
    let f = Feld::neu();
    let id = f.daten().anlegen(profil("Z"), &[], None).unwrap().id;
    let start = Barrier::new(4);
    std::thread::scope(|s| {
        for n in 0..4 {
            let (f, start) = (&f, &start);
            s.spawn(move || {
                start.wait();
                let d = f.daten();
                for i in 0..25 {
                    d.gespielt(id, n * 100 + i, 2).unwrap();
                }
                d.anlegen(profil("Gleich"), &[], None).unwrap();
            });
        }
    });
    let d = f.daten();
    let p = d.profil(id).unwrap();
    assert_eq!((p.playtime_seconds, p.last_played), (200, Some(324)));
    assert_eq!(
        namen(&f.ordner.profile),
        ["Gleich", "Gleich (2)", "Gleich (3)", "Gleich (4)", "Z"]
    );
    assert_eq!(d.profile().unwrap().profile.len(), 5);
}

#[test]
fn kaputter_eintrag_kostet_nicht_die_liste() {
    let f = Feld::neu();
    let d = f.daten();
    let gut = d
        .anlegen(profil("gut"), &[mod_datei("a"), mod_datei("b")], None)
        .unwrap();
    let weg = d.anlegen(profil("kaputt"), &[], None).unwrap();
    let db = rusqlite::Connection::open(f.meta("salami.db")).unwrap();
    db.execute(
        "UPDATE profil SET daten = '{quatsch' WHERE id = ?1",
        [weg.id.to_string()],
    )
    .unwrap();
    db.execute("UPDATE inhalt SET daten = '1' WHERE platz = 0", [])
        .unwrap();
    let liste = d.profile().unwrap();
    assert_eq!(liste.profile, std::slice::from_ref(&gut));
    assert_eq!(liste.kaputt[0].id, weg.id.to_string());
    // Der kaputte Inhalt übersteht Änderungen an den anderen.
    d.inhalte_aendern(gut.id, |l| l.push(mod_datei("c")))
        .unwrap();
    let i = d.inhalte(gut.id).unwrap();
    assert_eq!((i.inhalte.len(), i.kaputt.len()), (2, 1));
    let doppelt = d.inhalte_aendern(gut.id, |l| l.push(l[0].clone()));
    assert!(doppelt.is_err());
}

#[test]
fn sicherung_und_wiederherstellen() {
    let f = Feld::neu();
    let d = f.daten();
    let a = d.anlegen(profil("A"), &[mod_datei("m")], None).unwrap();
    datei(&f.profile("A/options.txt"), "alt");
    d.sichern().unwrap();
    let name = d.sicherungen()[0].name.clone();

    d.loeschen(a.id).unwrap();
    // Ein neues Profil belegt den alten Ordnernamen.
    let neu = d.anlegen(profil("A"), &[], None).unwrap();
    let r = d.sicherung_wiederherstellen(&name).unwrap();
    assert_eq!((r.profile, r.kaputt), (1, 0));
    let a2 = d.profil(a.id).unwrap();
    assert_eq!(a2.path, "A (2)");
    assert_eq!(lesen(f.profile("A (2)/options.txt")), "alt");
    assert_eq!(d.inhalte(a.id).unwrap().inhalte.len(), 1);
    assert_eq!(d.profil(neu.id).unwrap().path, "A");
    assert!(d.papierkorb().unwrap().is_empty());
    // Zurück: das wiedergekehrte Profil liegt samt Dateien wieder im Papierkorb, das neue bleibt.
    assert_eq!(r.neu, [a.id]);
    d.sicherung_zuruecknehmen(&r).unwrap();
    assert!(matches!(d.profil(a.id), Err(Fehler::ProfilFehlt)));
    assert_eq!(d.profil(neu.id).unwrap().path, "A");
    assert_eq!(d.papierkorb().unwrap().len(), 1);
    assert!(matches!(
        d.sicherung_wiederherstellen("../salami.db"),
        Err(Fehler::SicherungFehlt)
    ));
    assert!(d.sicherungen().len() >= 2);
}

#[test]
fn neueste_sicherung_nach_dem_zuruecksetzen() {
    let f = Feld::neu();
    let d = f.daten();
    assert!(d.neueste_sicherung_laden().unwrap().is_none());
    d.anlegen(profil("A"), &[], None).unwrap();
    d.anlegen(profil("B"), &[], None).unwrap();
    d.sichern().unwrap();
    let name = d.sicherungen()[0].name.clone();
    drop(d);
    for _ in 0..2 {
        fs::write(f.meta("salami.db"), "Schrott").unwrap();
        let d = Daten::zuruecksetzen(f.ordner.clone()).unwrap();
        // Das Programm legt beim Öffnen gleich wieder sein eigenes Profil an.
        d.anlegen(profil("Standard"), &[], None).unwrap();
        let w = d.neueste_sicherung_laden().unwrap().unwrap();
        assert_eq!(
            (w.profile, d.sicherungen()[0].name.as_str()),
            (2, name.as_str())
        );
        assert_eq!(d.profile().unwrap().profile.len(), 3);
    }
}

#[test]
fn abbruch_mitten_im_loeschen() {
    let f = Feld::neu();
    let d = f.daten();
    let p = d.anlegen(profil("P"), &[], None).unwrap();
    datei(&f.profile("P/x"), "x");
    let g = d.loeschen(p.id).unwrap();
    // Stand wie nach einem Absturz: Ordner schon weg, Eintrag noch da.
    let db = rusqlite::Connection::open(f.meta("salami.db")).unwrap();
    db.execute(
        "INSERT INTO profil VALUES (?1, ?2)",
        [p.id.to_string(), serde_json::to_string(&p).unwrap()],
    )
    .unwrap();
    drop((d, db));
    let d = f.daten();
    assert_eq!(lesen(f.profile("P/x")), "x");
    assert!(d.papierkorb().unwrap().is_empty(), "{}", g.name);
}

#[test]
fn kaputte_datenbank_wird_beiseitegelegt() {
    let f = Feld::neu();
    let d = f.daten();
    let a = d.anlegen(profil("A"), &[], None).unwrap();
    d.sichern().unwrap();
    drop(d);
    // Eine heile bleibt.
    assert!(Daten::zuruecksetzen(f.ordner.clone())
        .unwrap()
        .profil(a.id)
        .is_ok());
    let gut = fs::read(f.meta("salami.db")).unwrap();
    let mut halb = gut.clone();
    halb[4096..].iter_mut().for_each(|b| *b = 0xAA);
    for (i, muell) in [b"kein sqlite, nur Text".to_vec(), vec![], halb]
        .iter()
        .enumerate()
    {
        fs::write(f.meta("salami.db"), muell).unwrap();
        assert!(matches!(
            Daten::oeffnen(f.ordner.clone()),
            Err(Fehler::DatenbankKaputt)
        ));
        let d = Daten::zuruecksetzen(f.ordner.clone()).unwrap();
        assert!(d.profile().unwrap().profile.is_empty());
        let weg: Vec<_> = namen(&f.ordner.meta)
            .into_iter()
            .filter(|n| n.starts_with("salami.db.kaputt-") && !n.ends_with("-journal"))
            .collect();
        assert_eq!(weg.len(), i + 1);
        assert_eq!(&fs::read(f.meta(weg.last().unwrap())).unwrap(), muell);
        let name = d.sicherungen()[0].name.clone();
        d.sicherung_wiederherstellen(&name).unwrap();
        assert_eq!(d.profil(a.id).unwrap(), a);
    }
    let db = rusqlite::Connection::open(f.meta("salami.db")).unwrap();
    db.pragma_update(None, "user_version", 99).unwrap();
    assert!(matches!(
        Daten::zuruecksetzen(f.ordner.clone()),
        Err(Fehler::DatenbankNeuer)
    ));
}
