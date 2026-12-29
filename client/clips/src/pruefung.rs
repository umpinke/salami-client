//! Der ganze Weg vom Ring bis zur Datei, gegengeprüft mit ffprobe und ffmpeg

use crate::bibliothek::Bibliothek;
use crate::fehler::Fehler;
use crate::film;
use crate::kuenstlich::Erzeuger;
use crate::mp4;
use crate::quelle::Zugang;
use crate::ring::{Ausschnitt, Ring};
use crate::sichern::{sichern, Ziel};
use crate::strom::SEKUNDE;
use serde_json::Value;
use std::fs::{self, File};
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, SystemTime};
use tempfile::TempDir;

fn fuellen(ring: &mut Ring, sekunden: i64, mikrofon: bool) {
    let mut e = Erzeuger::neu(50, mikrofon);
    let mut zeit = 5_000_000;
    while zeit < 5_000_000 + sekunden * SEKUNDE {
        e.schritt(zeit, &mut |z| match z {
            Zugang::Bild(p) => ring.bild(p),
            Zugang::Ton(s, p) => ring.ton(s, p),
            Zugang::Bildformat(f) => ring.bildformat(f),
            Zugang::Tonformat(s, f) => ring.tonformat(s, f),
            Zugang::Kleinbild(k) => ring.kleinbild(k),
            _ => {}
        });
        zeit += SEKUNDE / 125;
    }
}

fn ausschnitt(sekunden: i64, mikrofon: bool) -> Ausschnitt {
    let mut r = Ring::neu((sekunden + 2) * SEKUNDE, 1 << 30);
    fuellen(&mut r, sekunden * 2, mikrofon);
    let bis = r.neueste() + 1;
    r.ausschnitt(bis - sekunden * SEKUNDE, bis).unwrap()
}

struct Platz {
    _t: TempDir,
    b: Bibliothek,
}

impl Platz {
    fn neu() -> Self {
        let t = TempDir::new().unwrap();
        let o = |n: &str| t.path().join(n);
        let b = Bibliothek {
            ordner: o("clips"),
            weiterer: None,
            angaben: o("clip-meta"),
            papierkorb: o("meta/trash"),
        };
        Self { b, _t: t }
    }

    fn clip(&self, sekunden: i64, mikrofon: bool) -> PathBuf {
        sichern(&ausschnitt(sekunden, mikrofon), &self.ziel()).unwrap()
    }

    fn ziel(&self) -> Ziel {
        Ziel {
            ordner: self.b.ordner.clone(),
            angaben: self.b.angaben.clone(),
            spiel: "Minecraft".into(),
            spieler: Some("anna".into()),
        }
    }
}

fn probe(p: &Path, mehr: &[&str]) -> Value {
    let r = Command::new("ffprobe")
        .args(["-v", "error", "-of", "json"])
        .args(mehr)
        .arg(p)
        .output()
        .unwrap();
    assert!(
        r.stderr.is_empty(),
        "{}",
        String::from_utf8_lossy(&r.stderr)
    );
    serde_json::from_slice(&r.stdout).unwrap()
}

/// Dekodiert alles; jeder Fehler im Strom fällt auf.
fn dekodieren(p: &Path) {
    let r = Command::new("ffmpeg")
        .args(["-v", "error", "-xerror", "-i"])
        .arg(p)
        .args(["-map", "0", "-f", "null", "-"])
        .output()
        .unwrap();
    assert!(
        r.status.success() && r.stderr.is_empty(),
        "{}",
        String::from_utf8_lossy(&r.stderr)
    );
}

fn z(v: &Value) -> f64 {
    v.as_str()
        .and_then(|s| s.parse().ok())
        .or(v.as_f64())
        .unwrap()
}

#[test]
fn gespeicherter_clip_ist_echt() {
    let p = Platz::neu();
    let d = p.clip(5, true);
    dekodieren(&d);
    let v = probe(&d, &["-show_streams", "-show_format", "-count_frames"]);
    let s = v["streams"].as_array().unwrap();
    assert_eq!(s.len(), 3);
    assert_eq!(
        (&s[0]["codec_name"], &s[0]["width"], &s[0]["height"]),
        (&"h264".into(), &160.into(), &96.into())
    );
    assert_eq!(
        (&s[1]["codec_name"], &s[1]["sample_rate"], &s[1]["channels"]),
        (&"aac".into(), &"48000".into(), &2.into())
    );
    assert_eq!(
        (
            &s[1]["disposition"]["default"],
            &s[2]["disposition"]["default"]
        ),
        (&1.into(), &0.into())
    );
    assert_eq!(s[0]["color_space"], "bt709");
    let dauer = z(&v["format"]["duration"]);
    assert!((5.0..=6.1).contains(&dauer), "{dauer}");
    for s in s {
        assert!((z(&s["duration"]) - dauer).abs() < 0.05, "{s}");
        assert!(z(&s["start_time"]).abs() < 0.03, "{s}");
    }
    let bilder = z(&s[0]["nb_read_frames"]);
    assert!((bilder / dauer - 50.0).abs() < 1.0, "{bilder} in {dauer}");
    // Das Verzeichnis steht vor den Daten.
    let b = fs::read(&d).unwrap();
    let ort = |a: &[u8]| b.windows(4).position(|w| w == a).unwrap();
    assert!(ort(b"moov") < ort(b"mdat"));
}

#[test]
fn liste_und_angaben() {
    let p = Platz::neu();
    assert!(p.b.liste().unwrap().is_empty(), "ohne Ordner leer");
    let d = p.clip(5, true);
    let l = p.b.liste().unwrap();
    let c = &l[0];
    assert_eq!(
        (l.len(), c.eigen, c.favorit, c.titelbild),
        (1, true, false, true)
    );
    assert_eq!(
        (c.breite, c.spiel.as_deref()),
        (Some(160), Some("Minecraft"))
    );
    assert!((c.bilder.unwrap() - 50.0).abs() < 1.0);
    assert_eq!(c.streifen.unwrap().count, c.sekunden.unwrap().ceil() as u32);
    assert_eq!(p.b.finden(&c.id).unwrap(), d);
    assert!(fs::read(p.b.titelbild(&c.id).unwrap())
        .unwrap()
        .starts_with(&[0xff, 0xd8]));
    let e = p.b.einzelheiten(&c.id).unwrap();
    assert_eq!(
        e.ton.iter().map(|t| t.name.as_str()).collect::<Vec<_>>(),
        ["mix", "game"]
    );
    assert!(e.schnittstellen.len() >= 5 && e.schnittstellen[0] == 0.0);
    // Jede zweite Sekunde laut
    let laut = e.ton[0].pegel.iter().filter(|p| **p > 0.5).count();
    assert!((15..45).contains(&laut), "{laut}");
    for falsch in ["", "../x", "0000000000000000"] {
        assert!(matches!(p.b.finden(falsch), Err(Fehler::GibtEsNicht)));
    }
    let reste: Vec<_> = fs::read_dir(&p.b.ordner).unwrap().collect();
    assert_eq!(reste.len(), 1);
}

#[test]
fn titelbild_fuer_alte_clips() {
    let mut p = Platz::neu();
    let d = p.clip(5, false);
    let id = p.b.liste().unwrap()[0].id.clone();
    let eigenes = p.b.titelbild(&id).unwrap();
    let alt = fs::read(&eigenes).unwrap();
    let neu = crate::vorschau::jpeg(&image::RgbImage::new(320, 180));
    // Ein vorhandenes bleibt.
    assert!(p.b.titelbild_nachreichen(&id, &neu).unwrap().titelbild);
    assert_eq!(fs::read(&eigenes).unwrap(), alt);

    // Ohne Angaben und ohne Bild, wie aus dem früheren Launcher
    fs::remove_dir_all(&p.b.angaben).unwrap();
    assert!(!p.b.liste().unwrap()[0].titelbild);
    assert!(matches!(
        p.b.titelbild_nachreichen(&id, b"kein Bild"),
        Err(Fehler::Unlesbar)
    ));
    let c = p.b.titelbild_nachreichen(&id, &neu).unwrap();
    assert!(
        c.titelbild && !c.eigen,
        "das Bild allein macht ihn nicht zu unserem"
    );
    // Zieht beim Umbenennen mit und gilt nur für dieses Video.
    let c = p.b.umbenennen(&id, "Neuer Name").unwrap();
    assert!(c.titelbild);
    fs::copy(
        p.b.finden(&c.id).unwrap(),
        d.with_file_name("Neuer Name.mov"),
    )
    .unwrap();
    let l = p.b.liste().unwrap();
    assert_eq!(l.iter().filter(|c| c.titelbild).count(), 1);

    // Derselbe Dateiname in beiden Ordnern: lieber keins als das falsche
    fs::remove_dir_all(&p.b.angaben).unwrap();
    let zweiter = p._t.path().join("alt");
    fs::create_dir(&zweiter).unwrap();
    fs::copy(p.b.finden(&c.id).unwrap(), zweiter.join("Neuer Name.mp4")).unwrap();
    p.b.weiterer = Some(zweiter);
    assert!(matches!(
        p.b.titelbild_nachreichen(&c.id, &neu),
        Err(Fehler::NameBelegt)
    ));
}

#[test]
fn schneiden_ist_genau_und_laesst_nichts_uebrig() {
    let p = Platz::neu();
    p.clip(8, true);
    let c = p.b.liste().unwrap().remove(0);
    let e = p.b.einzelheiten(&c.id).unwrap();
    let ab = e.schnittstellen[3];
    // Etwas daneben gezielt: Es gilt die Stelle davor.
    let neu =
        p.b.schneiden(&c.id, ab + 0.4, ab + 2.5, &[1], &|| true)
            .unwrap();
    let d = p.b.finden(&neu.id).unwrap();
    dekodieren(&d);
    let v = probe(&d, &["-show_streams", "-show_format"]);
    assert_eq!(v["streams"].as_array().unwrap().len(), 2);
    assert_eq!(v["streams"][1]["disposition"]["default"], 1);
    assert!((z(&v["streams"][0]["duration"]) - 2.5).abs() < 0.01, "{v}");
    assert!((z(&v["format"]["duration"]) - 2.5).abs() < 0.06, "{v}");
    let film = mp4::lesen(&mut File::open(&d).unwrap()).unwrap().unwrap();
    assert_eq!(film.spuren[0].beginn, 0, "kein versteckter Anfang");
    assert!((neu.sekunden.unwrap() - 2.5).abs() < 0.01);
    assert_eq!(
        (neu.eigen, neu.titelbild, neu.name),
        (true, true, format!("{} (2)", c.name))
    );
    let e = p.b.einzelheiten(&neu.id).unwrap();
    assert_eq!(
        (e.ton.len(), e.ton[0].name.as_str(), e.ton[0].pegel.len()),
        (1, "game", 25)
    );
    // Ganz ohne Ton, von vorn, und noch einmal schneiden
    let stumm = p.b.schneiden(&neu.id, 0.0, 99.0, &[], &|| true).unwrap();
    let d = p.b.finden(&stumm.id).unwrap();
    dekodieren(&d);
    assert_eq!(
        probe(&d, &["-show_streams"])["streams"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    assert!(matches!(
        p.b.schneiden(&c.id, 2.0, 2.5, &[], &|| true),
        Err(Fehler::ZuKurz)
    ));
    assert!(matches!(
        p.b.schneiden(&c.id, 99.0, 120.0, &[], &|| true),
        Err(Fehler::ZuKurz)
    ));
    let vorher = p.b.liste().unwrap().len();
    assert!(
        p.b.schneiden(&c.id, 0.0, 3.0, &[0], &|| false).is_err(),
        "abgebrochen"
    );
    assert_eq!(p.b.liste().unwrap().len(), vorher);
    assert_eq!(
        fs::read_dir(&p.b.ordner).unwrap().count(),
        vorher,
        "keine Reste"
    );
}

#[test]
fn fremde_videos_mit_umsortierten_bildern() {
    let p = Platz::neu();
    fs::create_dir_all(&p.b.ordner).unwrap();
    for (name, mehr) in [
        ("bframes.mp4", "+faststart"),
        ("stuecke.mp4", "frag_keyframe+empty_moov"),
    ] {
        let r = Command::new("ffmpeg")
            .args([
                "-v",
                "error",
                "-f",
                "lavfi",
                "-i",
                "testsrc=s=320x180:r=30:d=6",
            ])
            .args([
                "-f", "lavfi", "-i", "sine=d=6", "-c:v", "libx264", "-g", "30", "-bf", "2",
            ])
            .args(["-c:a", "aac", "-movflags", mehr])
            .arg(p.b.ordner.join(name))
            .status()
            .unwrap();
        assert!(r.success());
    }
    fs::write(p.b.ordner.join("kaputt.mp4"), b"nichts").unwrap();
    fs::write(p.b.ordner.join("liste.txt"), b"nichts").unwrap();
    let l = p.b.liste().unwrap();
    assert_eq!(l.len(), 3);
    let c = |n: &str| l.iter().find(|c| c.name == n).unwrap();
    let b = c("bframes");
    assert!(!b.eigen && (b.sekunden.unwrap() - 6.0).abs() < 0.1, "{b:?}");
    let e = p.b.einzelheiten(&b.id).unwrap();
    assert_eq!(e.schnittstellen.len(), 6);
    assert!((e.schnittstellen[2] - 2.0).abs() < 0.001, "{e:?}");
    let neu = p.b.schneiden(&b.id, 2.0, 4.0, &[0], &|| true).unwrap();
    assert!(!neu.eigen, "bleibt fremd");
    let d = p.b.finden(&neu.id).unwrap();
    dekodieren(&d);
    let v = probe(&d, &["-show_streams"]);
    for s in v["streams"].as_array().unwrap() {
        assert!((z(&s["duration"]) - 2.0).abs() < 0.08, "{s}");
        assert!(z(&s["start_time"]).abs() < 0.03, "{s}");
    }
    for n in ["stuecke", "kaputt"] {
        assert!(p
            .b
            .einzelheiten(&c(n).id)
            .unwrap()
            .schnittstellen
            .is_empty());
        assert!(matches!(
            p.b.schneiden(&c(n).id, 0.0, 2.0, &[], &|| true),
            Err(Fehler::Unlesbar)
        ));
    }
}

#[test]
fn geloeschtes_kommt_samt_angaben_zurueck() {
    let p = Platz::neu();
    p.clip(2, false);
    let c = p.b.favorit(&p.b.liste().unwrap()[0].id, true).unwrap();
    let pfad = p.b.finden(&c.id).unwrap();
    let g = p.b.loeschen(&c.id).unwrap();
    assert!(p.b.liste().unwrap().is_empty());
    // Inzwischen liegt dort etwas anderes: Das bleibt unberührt.
    fs::write(&pfad, b"neu").unwrap();
    assert!(matches!(p.b.zurueckholen(&g), Err(Fehler::NameBelegt)));
    assert_eq!(fs::read(&pfad).unwrap(), b"neu");
    fs::remove_file(&pfad).unwrap();
    assert_eq!(p.b.zurueckholen(&g).unwrap(), c);
    assert_eq!(p.b.liste().unwrap(), vec![c]);
    assert_eq!(fs::read_dir(&p.b.papierkorb).unwrap().count(), 0);
    assert!(matches!(p.b.zurueckholen(&g), Err(Fehler::GibtEsNicht)));
}

#[test]
fn umbenennen_favorit_loeschen() {
    let p = Platz::neu();
    p.clip(2, false);
    p.clip(2, false);
    let l = p.b.liste().unwrap();
    assert_eq!(l.len(), 2);
    let c = p.b.favorit(&l[0].id, true).unwrap();
    let neu = p.b.umbenennen(&c.id, "  Mein Sprung  ").unwrap();
    assert_eq!(
        (neu.name.as_str(), neu.favorit, neu.titelbild),
        ("Mein Sprung", true, true)
    );
    assert!(neu.streifen.is_some());
    assert!(matches!(p.b.finden(&c.id), Err(Fehler::GibtEsNicht)));
    assert!(matches!(
        p.b.umbenennen(&l[1].id, "mein sprung"),
        Err(Fehler::NameBelegt)
    ));
    for falsch in [
        "",
        " ",
        "a/b",
        "..",
        "CON",
        "nul.x",
        "a\\b",
        "x:",
        "ende.",
        "a\nb",
        &"x".repeat(101),
    ] {
        let r = p.b.umbenennen(&l[1].id, falsch);
        assert!(matches!(r, Err(Fehler::NameUngueltig)), "{falsch:?}");
    }
    let gross = p.b.umbenennen(&neu.id, "MEIN Sprung").unwrap();
    assert_eq!(p.b.umbenennen(&gross.id, "MEIN Sprung").unwrap(), gross);
    p.b.loeschen(&gross.id).unwrap();
    assert_eq!(p.b.liste().unwrap().len(), 1);
    let korb: Vec<_> = fs::read_dir(&p.b.papierkorb)
        .unwrap()
        .flatten()
        .map(|e| e.file_name().into_string().unwrap())
        .collect();
    assert_eq!(korb.len(), 4, "{korb:?}");
    assert!(korb.iter().any(|n| n.ends_with("-MEIN Sprung.mp4")));
    assert_eq!(fs::read_dir(&p.b.angaben).unwrap().count(), 3);
}

#[test]
fn alte_angaben_gelten_weiter() {
    let p = Platz::neu();
    let d = p.clip(2, false);
    let name = d.file_stem().unwrap().to_str().unwrap().to_owned();
    let a = |e: &str| p.b.angaben.join(format!("{name}{e}"));
    fs::remove_file(a(".streifen.jpg")).unwrap();
    fs::rename(a(".jpg"), a(".mp4.png")).unwrap();
    fs::remove_file(a(".salami.json")).unwrap();
    fs::write(
        a(".mp4.nrc.json"),
        r#"{"durationSeconds":12.5,"favourite":true,"x":7}"#,
    )
    .unwrap();
    let c = p.b.liste().unwrap().remove(0);
    assert_eq!(
        (c.sekunden, c.favorit, c.eigen, c.titelbild),
        (Some(12.5), true, true, true)
    );
    p.b.favorit(&c.id, false).unwrap();
    let c = p.b.umbenennen(&c.id, "neu").unwrap();
    assert_eq!(
        (c.sekunden, c.favorit, c.titelbild),
        (Some(12.5), false, true)
    );
    let j = fs::read_to_string(p.b.angaben.join("neu.salami.json")).unwrap();
    assert!(j.contains("\"x\":7"));
}

#[test]
fn grenze_schont_favoriten_und_fremdes() {
    let p = Platz::neu();
    let alle: Vec<_> = (0..4).map(|_| p.clip(2, false)).collect();
    fs::copy(&alle[0], p.b.ordner.join("fremd.mp4")).unwrap();
    fs::copy(&alle[0], p.b.ordner.join("fremder favorit.mp4")).unwrap();
    for (i, d) in alle
        .iter()
        .chain([&p.b.ordner.join("fremd.mp4")])
        .enumerate()
    {
        let zeit = SystemTime::now() - Duration::from_secs(1000 - i as u64 * 100);
        File::options()
            .write(true)
            .open(d)
            .unwrap()
            .set_modified(zeit)
            .unwrap();
    }
    let id = |n: &str| {
        p.b.liste()
            .unwrap()
            .into_iter()
            .find(|c| c.name == n)
            .unwrap()
            .id
    };
    let stamm = |i: usize| alle[i].file_stem().unwrap().to_str().unwrap().to_owned();
    p.b.favorit(&id(&stamm(0)), true).unwrap();
    // Einmal Favorit gewesen zu sein, macht Fremdes nicht zu unserem.
    p.b.favorit(&id("fremder favorit"), true).unwrap();
    p.b.favorit(&id("fremder favorit"), false).unwrap();
    let eins = p.b.belegt().unwrap() / 6;
    assert!(p.b.grenze(eins * 7, None).unwrap().is_empty());
    assert_eq!(p.b.grenze(eins * 5 + 100, None).unwrap(), [stamm(1)]);
    // Nun ist nur noch Geschütztes da.
    assert_eq!(p.b.grenze(0, Some(&alle[3])).unwrap(), [stamm(2)]);
    assert_eq!(p.b.liste().unwrap().len(), 4);
}

#[test]
fn grenze_loescht_kein_fremdes_gleichen_namens() {
    let mut p = Platz::neu();
    p.b.weiterer = Some(p.b.angaben.with_file_name("zweiter"));
    let (o, w, m) = (&p.b.ordner, p.b.weiterer.as_ref().unwrap(), &p.b.angaben);
    for x in [o, w, m] {
        fs::create_dir_all(x).unwrap();
    }
    // Angaben von früher nennen ihr Video nicht.
    for (video, angaben) in [
        ("Alt A", "Alt A.salami.json"),
        ("Alt B", "Alt B.mp4.nrc.json"),
    ] {
        fs::write(o.join(format!("{video}.mp4")), [0; 100]).unwrap();
        fs::write(m.join(angaben), "{}").unwrap();
    }
    fs::write(m.join("Kaputt.salami.json"), "{").unwrap();
    let fremd = [
        o.join("Alt A.mov"),
        o.join("Alt B.webm"),
        o.join("Kaputt.mp4"),
        o.join("Urlaub.mp4"),
    ];
    for f in &fremd {
        fs::write(f, [0; 100]).unwrap();
    }
    assert_eq!(p.b.grenze(400, None).unwrap().len(), 2);
    assert!(fremd.iter().all(|f| f.exists()));

    // Zwei gleichen Namens: Niemand weiß, welcher unserer ist.
    for x in [o, w] {
        fs::write(x.join("Alt C.mp4"), [0; 100]).unwrap();
    }
    fs::write(m.join("Alt C.salami.json"), "{}").unwrap();
    assert!(p.b.grenze(0, None).unwrap().is_empty());

    // Neue Angaben nennen es; gelöscht wird nur dieses eine.
    let d = p.clip(2, false);
    let name = d.file_name().unwrap();
    let doppelt = [w.join(name), d.with_extension("mov")];
    for f in &doppelt {
        fs::copy(&d, f).unwrap();
        let c = p.b.liste().unwrap();
        let c = c.iter().filter(|c| c.eigen).count();
        assert_eq!(c, 1);
    }
    // Ersetzt durch etwas anderes ist es nicht mehr unseres.
    let gut = fs::read(&d).unwrap();
    fs::write(&d, &gut[..gut.len() - 1]).unwrap();
    assert!(p.b.eigene().unwrap().is_empty());
    fs::write(&d, gut).unwrap();
    assert_eq!(p.b.grenze(0, None).unwrap().len(), 1);
    assert!(!d.exists() && doppelt.iter().all(|f| f.exists()));
}

#[test]
fn fremdes_nimmt_eigenem_nichts_weg() {
    let p = Platz::neu();
    let d = p.clip(2, false);
    let fremd = d.with_extension("mov");
    fs::copy(&d, &fremd).unwrap();
    let id = |eigen: bool| {
        let l = p.b.liste().unwrap();
        let c = l.into_iter().find(|c| c.eigen == eigen).unwrap();
        (c.id.clone(), c)
    };
    p.b.favorit(&id(false).0, true).unwrap();
    assert!(id(false).1.favorit && !id(true).1.favorit);
    p.b.umbenennen(&id(false).0, "Urlaub").unwrap();
    let c = id(false).1;
    assert!(c.favorit && c.name == "Urlaub");
    p.b.loeschen(&c.id).unwrap();
    let c = id(true).1;
    assert!(c.titelbild && c.streifen.is_some());
}

#[test]
fn eigenes_bleibt_eigen() {
    let mut p = Platz::neu();
    let d = p.clip(3, false);
    // Auch einer mit alten Angaben, die das Video nicht nennen
    fs::copy(&d, p.b.ordner.join("alt.mp4")).unwrap();
    fs::write(p.b.angaben.join("alt.nrc.json"), "{}").unwrap();
    let alle = |b: &Bibliothek, n: usize| {
        let l = b.liste().unwrap();
        assert!(l.len() == n && l.iter().all(|c| c.eigen), "{l:?}");
        l
    };
    for (i, c) in alle(&p.b, 2).iter().enumerate() {
        let c = p.b.umbenennen(&c.id, &format!("Neu {i}")).unwrap();
        p.b.favorit(&c.id, true).unwrap();
        let c = p.b.schneiden(&c.id, 0.0, 1.5, &[0], &|| true).unwrap();
        assert!(c.eigen);
    }
    let l = alle(&p.b, 4);
    let von_anna = l.iter().filter(|c| c.spieler.as_deref() == Some("anna"));
    assert_eq!(von_anna.count(), 2, "auch der Ausschnitt");

    // Ein anderer Ordner in den Einstellungen; der alte wird weiter gezeigt.
    p.b.weiterer = Some(p.b.ordner.clone());
    p.b.ordner = p._t.path().join("woanders");
    p.clip(2, false);
    alle(&p.b, 5);

    // Der ganze Datenordner zieht um, z. B. weil der Stick anders heißt.
    let (alt, neu) = (p._t.path().to_owned(), TempDir::new().unwrap());
    let ziel = neu.path().join("umgezogen");
    fs::rename(&alt, &ziel).unwrap();
    for o in [
        &mut p.b.ordner,
        p.b.weiterer.as_mut().unwrap(),
        &mut p.b.angaben,
    ] {
        *o = ziel.join(o.file_name().unwrap());
    }
    alle(&p.b, 5);
}

#[test]
fn zwei_ordner() {
    let mut p = Platz::neu();
    let d = p.clip(2, false);
    p.b.weiterer = Some(p.b.ordner.clone());
    assert_eq!(p.b.liste().unwrap().len(), 1, "derselbe nicht doppelt");
    p.b.ordner = p.b.angaben.with_file_name("woanders");
    let c = p.b.liste().unwrap().remove(0);
    let teil = p.b.schneiden(&c.id, 0.0, 1.5, &[0], &|| true).unwrap();
    assert!(p.b.finden(&teil.id).unwrap().starts_with(&p.b.ordner));
    assert!(d.exists());
}

#[test]
fn voller_oder_fehlender_ordner() {
    let p = Platz::neu();
    let a = ausschnitt(2, false);
    let mut ziel = p.ziel();
    let sperre = p.b.angaben.with_file_name("datei");
    fs::write(&sperre, b"").unwrap();
    ziel.ordner = sperre.join("darin");
    assert_eq!(sichern(&a, &ziel), Err(crate::Grund::Ordner));
    // Angaben nicht zu schreiben: Der Clip kommt trotzdem.
    let mut ziel = p.ziel();
    ziel.angaben = sperre.join("darin");
    let d = sichern(&a, &ziel).unwrap();
    dekodieren(&d);
}

#[test]
fn verstuemmelte_dateien_werfen_nichts_um() {
    let p = Platz::neu();
    let gut = fs::read(p.clip(2, true)).unwrap();
    let kopf = gut.windows(4).position(|w| w == b"mdat").unwrap();
    let mut saat = 1u64;
    for i in 0..3000 {
        saat = saat
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        let ort = (saat >> 33) as usize % kopf;
        let mut b = gut.clone();
        b[ort] = (saat >> 25) as u8;
        if i % 3 == 0 {
            b.truncate(ort);
        }
        if let Ok(Some(f)) = mp4::lesen(&mut Cursor::new(&b)) {
            film::schnittstellen(&f);
            if let Some(t) = film::schneiden(&f, 0.7, 1.9, &[0, 1]) {
                assert!(t
                    .spuren
                    .iter()
                    .flat_map(|s| &s.proben)
                    .all(|p| p.groesse as usize <= b.len()));
            }
        }
    }
}
