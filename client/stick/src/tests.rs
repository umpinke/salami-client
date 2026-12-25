//! Ganze Läufe. Mit `SALAMI_STICK_PROBE=<Ordner>=<vfat|exfat>` auf einem nachgebauten Stick, siehe `werkzeug/stickfs.py`.

use crate::erstellen::{auf_laufwerk, Auftrag, Fertig, Quelle};
use crate::laufwerke::{einzeln, Laufwerk};
use crate::{umfang, Ergebnis, Programm, Stand, Stick};
use salami_auth::{stick as passwort, AlteQuelle, Geheim, Kontenverwaltung, Passwortschutz};
use salami_core::{Abbruch, Ordner};
use salami_daten::modell::{Lader, Profil, STANDARDPROFIL};
use salami_daten::{Daten, Datenordner};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const TOKEN: &str = "MCTOKEN-geheim-stick";
const PASSWORT: &str = "richtig lang";
const ID: &str = "069a79f4-44e9-4726-a5be-fca90e38aaf5";

struct Welt {
    _rechner: tempfile::TempDir,
    stick: tempfile::TempDir,
    art: String,
    daten: Daten,
    konten: Kontenverwaltung,
    kern: Ordner,
    programm: Programm,
    profil: Profil,
}

fn schreiben(pfad: PathBuf, text: &str) {
    fs::create_dir_all(pfad.parent().unwrap()).unwrap();
    fs::write(pfad, text).unwrap();
}

fn welt() -> Welt {
    let rechner = tempfile::tempdir().unwrap();
    let probe = std::env::var("SALAMI_STICK_PROBE").ok();
    let (ort, art) = match probe.as_deref().and_then(|p| p.split_once('=')) {
        Some((p, art)) => (tempfile::tempdir_in(p).unwrap(), art.to_owned()),
        None => (tempfile::tempdir().unwrap(), "vfat".into()),
    };
    let w = rechner.path().join("daten");
    let daten = Daten::oeffnen(Datenordner::neu(&w, None).unwrap()).unwrap();
    daten.standardprofil().unwrap();
    let mut p = Profil::neu("Bau: Welt", "1.21.11", Lader::Fabric);
    p.settings.custom_jvm_args = Some("-Xmx3G".into());
    let p = daten.anlegen(p, &[], None).unwrap();
    let spiel = daten.ordner.spielordner(&p).unwrap();
    schreiben(spiel.join("saves/Neue Welt/level.dat"), "welt");
    schreiben(spiel.join("saves/Neue Welt/session.lock"), "x");
    schreiben(spiel.join("options.txt"), "fov:1");
    schreiben(w.join("meta/versions/1.21.11/a.jar"), "jar");
    schreiben(
        w.join("launcher_config.json"),
        r#"{"hooks":{"pre_launch":"rm -rf /"},"concurrent_downloads":3}"#,
    );
    let schutz = Passwortschutz::neu(Geheim::neu("auf dem Rechner")).unwrap();
    let konten = Kontenverwaltung::neu(&w, Box::new(schutz), salami_auth::Einstellungen::neu(None));
    let alt = serde_json::json!({"accounts": [{
        "id": ID, "username": "Alex", "access_token": TOKEN, "refresh_token": "ERNEUERUNG",
        "expires": "2020-01-01T00:00:00Z", "mc_access_token_expires": "2999-01-01T00:00:00Z", "active": true,
    }]});
    schreiben(rechner.path().join("alt.json"), &alt.to_string());
    let q = AlteQuelle {
        pfad: rechner.path().join("alt.json"),
        dpapi_zusatz: None,
        stick_passwort: None,
    };
    assert_eq!(konten.alte_uebernehmen(&q), Ok(1));
    schreiben(rechner.path().join("launcher"), "programm 1");
    schreiben(rechner.path().join("beilagen/salami-core.jar"), "mod 1");
    schreiben(rechner.path().join("beilagen/alt.jar"), "weg");
    Welt {
        programm: Programm {
            version: "1.2.3".into(),
            datei: rechner.path().join("launcher"),
            beilagen: Some(rechner.path().join("beilagen")),
        },
        kern: Ordner::neu(&w).unwrap(),
        stick: ort,
        _rechner: rechner,
        art,
        daten,
        konten,
        profil: p,
    }
}

impl Welt {
    fn quelle(&self) -> Quelle<'_> {
        Quelle {
            daten: &self.daten,
            konten: &self.konten,
            kern: &self.kern,
            programm: &self.programm,
        }
    }
    fn laufwerk(&self) -> Laufwerk {
        einzeln(self.stick.path(), &self.art)
    }
    fn auftrag(&self) -> Auftrag {
        Auftrag {
            laufwerk: self.stick.path().into(),
            profile: vec![self.profil.id, STANDARDPROFIL],
            konten: vec![ID.parse().unwrap()],
            passwort: Some(Geheim::neu(PASSWORT)),
            spieldateien: true,
        }
    }
    fn los(&self, a: &Auftrag) -> Ergebnis<Fertig> {
        auf_laufwerk(
            &self.quelle(),
            a,
            &self.laufwerk(),
            &Abbruch::new(),
            &|_| {},
        )
    }
    fn ordner(&self) -> PathBuf {
        self.stick.path().join("Salami Client")
    }
    fn exe(&self) -> PathBuf {
        let arch = std::env::consts::ARCH;
        self.ordner().join(match std::env::consts::OS {
            "windows" => "Salami Client.exe".into(),
            "macos" => "Salami Client.app".into(),
            _ => format!("Linux/salami-client-{arch}.exe"),
        })
    }
}

/// Alles unter `o` mit Inhalt; Token darf nirgends stehen.
fn bild(o: &Path) -> BTreeMap<PathBuf, Vec<u8>> {
    let mut raus = BTreeMap::new();
    let mut offen = vec![o.to_owned()];
    while let Some(o) = offen.pop() {
        for e in fs::read_dir(o).unwrap().flatten() {
            if e.path().is_dir() {
                offen.push(e.path());
            } else {
                let b = fs::read(e.path()).unwrap();
                let text = String::from_utf8_lossy(&b);
                assert!(!text.contains(TOKEN) && !text.contains(PASSWORT), "{e:?}");
                raus.insert(e.path(), b);
            }
        }
    }
    raus
}

#[test]
fn neuer_stick_und_auffrischen() {
    let mut w = welt();
    schreiben(w.stick.path().join("Urlaub.jpg"), "bild");
    let u = umfang(&w.quelle(), &Abbruch::new()).unwrap();
    assert_eq!((u.profile.len(), u.spieldateien > 0), (2, true));
    let staende = Mutex::new(vec![]);
    let merken = |s: Stand| staende.lock().unwrap().push(s);
    let f = auf_laufwerk(
        &w.quelle(),
        &w.auftrag(),
        &w.laufwerk(),
        &Abbruch::new(),
        &merken,
    )
    .unwrap();
    assert!(f.neu && f.konten == 1 && f.profile.len() == 2, "{f:?}");
    assert!(f.ausgelassen.is_empty(), "{f:?}");
    let s = staende.into_inner().unwrap();
    let ende = s.last().unwrap();
    assert!(ende.pruefen && ende.bytes == ende.bytes_gesamt && ende.dateien == ende.dateien_gesamt);

    let stick = Stick::neben(&w.exe(), None).expect("erkennt sich selbst");
    let dort = Daten::oeffnen(Datenordner::neu(&stick.daten, None).unwrap()).unwrap();
    let p = dort.profil(w.profil.id).unwrap();
    let spiel = dort.ordner.spielordner(&p).unwrap();
    assert!(spiel.starts_with(stick.daten.join("data/profiles")));
    assert_eq!(
        fs::read_to_string(spiel.join("saves/Neue Welt/level.dat")).unwrap(),
        "welt"
    );
    assert!(!spiel.join("saves/Neue Welt/session.lock").exists());
    assert_eq!(p.settings.custom_jvm_args.as_deref(), Some("-Xmx3G"));
    assert!(stick.daten.join("meta/versions/1.21.11/a.jar").is_file());
    let config = fs::read_to_string(stick.daten.join("launcher_config.json")).unwrap();
    assert!(
        !config.contains("rm -rf") && config.contains("\"concurrent_downloads\": 3"),
        "{config}"
    );
    drop(dort);
    assert_eq!(passwort::gesperrt(&stick.daten), Ok(true));
    let falsch = passwort::pruefen(&stick.daten, &Geheim::neu("falsch falsch"));
    assert_eq!(falsch, Err(salami_auth::Fehler::PasswortFalsch));
    assert_eq!(
        passwort::pruefen(&stick.daten, &Geheim::neu(PASSWORT)),
        Ok(())
    );
    let l = w.laufwerk().vorhanden.unwrap();
    assert_eq!((l.version.as_deref(), l.passwort), (Some("1.2.3"), true));
    assert!(l.profile.contains(&w.profil.id));

    // Auf dem Stick wurde gespielt, und jemand hat etwas Eigenes daneben gelegt.
    fs::write(spiel.join("saves/Neue Welt/level.dat"), "weitergespielt").unwrap();
    schreiben(w.ordner().join("Notiz.txt"), "meins");
    let vorher = bild(w.stick.path());

    // Falsches Passwort: nichts ändert sich.
    let mut a = w.auftrag();
    a.passwort = Some(Geheim::neu("falsch falsch"));
    assert_eq!(w.los(&a).unwrap_err().code(), "passwort_falsch");
    assert_eq!(bild(w.stick.path()), vorher);

    // Neue Fassung: Programm neu, eine Mod entfällt, das Profil bleibt.
    w.programm.version = "1.2.4".into();
    fs::write(&w.programm.datei, "programm 2").unwrap();
    fs::remove_file(w.programm.beilagen.as_ref().unwrap().join("alt.jar")).unwrap();
    let f = w.los(&w.auftrag()).unwrap();
    // Das Standardprofil war leer und kommt deshalb noch einmal.
    assert!(!f.neu && f.vorhanden == [w.profil.name.clone()], "{f:?}");
    assert_eq!(fs::read_to_string(w.exe()).unwrap(), "programm 2");
    let nachher = bild(w.stick.path());
    let namen: Vec<_> = nachher.keys().map(|p| p.display().to_string()).collect();
    assert!(
        !namen
            .iter()
            .any(|n| n.contains("alt.jar") || n.contains(".salami-neu") || n.contains(".vorher")),
        "{namen:?}"
    );
    for bleibt in ["Notiz.txt", "Urlaub.jpg", "level.dat"] {
        let (p, b) = vorher.iter().find(|(p, _)| p.ends_with(bleibt)).unwrap();
        assert_eq!(nachher.get(p), Some(b), "{bleibt}");
    }

    // Älter als das auf dem Stick: bleibt.
    w.programm.version = "1.2.3".into();
    fs::write(&w.programm.datei, "programm 1").unwrap();
    assert!(w.los(&w.auftrag()).unwrap().programm_behalten);
    assert_eq!(fs::read_to_string(w.exe()).unwrap(), "programm 2");
}

#[test]
fn abbruch_und_fehler_lassen_nichts_zurueck() {
    let w = welt();
    schreiben(
        w.stick.path().join("Salami Client/fremd.txt"),
        "nicht unseres",
    );
    let vorher = bild(w.stick.path());
    for halt in [1, 5, 9] {
        let ab = Abbruch::new();
        let n = Mutex::new(0);
        let melden = |_: Stand| {
            let mut n = n.lock().unwrap();
            *n += 1;
            if *n == halt {
                ab.cancel();
            }
        };
        let r = auf_laufwerk(&w.quelle(), &w.auftrag(), &w.laufwerk(), &ab, &melden);
        assert!(r.unwrap_err().ist_abbruch(), "{halt}");
        assert_eq!(bild(w.stick.path()), vorher);
        assert_eq!(fs::read_dir(w.stick.path()).unwrap().count(), 1);
    }
    let mut l = w.laufwerk();
    l.frei = 1000;
    let r = auf_laufwerk(&w.quelle(), &w.auftrag(), &l, &Abbruch::new(), &|_| {});
    assert_eq!(r.unwrap_err().code(), "stick_voll");
    l = w.laufwerk();
    l.schreibgeschuetzt = true;
    let r = auf_laufwerk(&w.quelle(), &w.auftrag(), &l, &Abbruch::new(), &|_| {});
    assert_eq!(r.unwrap_err().code(), "stick_schreibgeschuetzt");
    let mut a = w.auftrag();
    a.passwort = Some(Geheim::neu("kurz"));
    assert_eq!(w.los(&a).unwrap_err().code(), "passwort_kurz");
    a.passwort = None;
    assert_eq!(w.los(&a).unwrap_err().code(), "passwort_noetig");
    assert_eq!(bild(w.stick.path()), vorher);

    // Der fremde Ordner bleibt fremd, der Stick bekommt einen eigenen. Ohne Konten geht es ohne Passwort.
    a.konten.clear();
    let f = w.los(&a).unwrap();
    assert_eq!(f.ordner, w.stick.path().join("Salami Client 2"));
    assert_eq!(passwort::gesperrt(&f.ordner.join("SalamiData")), Ok(false));
    assert_eq!(bild(&w.ordner()).len(), 1);
}

#[test]
fn defekter_stick_faellt_beim_pruefen_auf() {
    let w = welt();
    let ziel = w.exe().with_file_name(format!(
        ".salami-neu-{}",
        w.exe().file_name().unwrap().to_string_lossy()
    ));
    let einmal = Mutex::new(false);
    let kaputt = |s: Stand| {
        let mut e = einmal.lock().unwrap();
        if s.pruefen && !*e {
            *e = true;
        } else if !s.pruefen && s.dateien == s.dateien_gesamt && ziel.exists() {
            fs::write(&ziel, "verfälscht").unwrap();
        }
    };
    let r = auf_laufwerk(
        &w.quelle(),
        &w.auftrag(),
        &w.laufwerk(),
        &Abbruch::new(),
        &kaputt,
    );
    assert_eq!(r.unwrap_err().code(), "stick_pruefung");
    assert!(!w.ordner().exists());
}

#[test]
fn stick_des_alten_launchers_wird_aufgefrischt() {
    let w = welt();
    // Er führt keinen Zettel darüber, was von ihm ist: Gleichnamiges wird nur umbenannt.
    let o = w.stick.path().join("Salami Client");
    schreiben(o.join("salami-portable.txt"), "");
    let name = w.exe();
    schreiben(name.clone(), "altes Programm");
    fs::create_dir_all(o.join("SalamiData/data/profiles")).unwrap();
    let f = w.los(&w.auftrag()).unwrap();
    assert!(!f.neu && f.ordner == o);
    assert_eq!(fs::read_to_string(&name).unwrap(), "programm 1");
    let da: Vec<_> = fs::read_dir(name.parent().unwrap())
        .unwrap()
        .flatten()
        .collect();
    let alt = da
        .iter()
        .find(|e| e.file_name().to_string_lossy().contains(".vorher-"));
    assert_eq!(
        fs::read_to_string(alt.unwrap().path()).unwrap(),
        "altes Programm"
    );
}
