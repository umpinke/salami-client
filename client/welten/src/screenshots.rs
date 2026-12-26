//! Bilder aus `screenshots/` eines Spielordners.

use crate::datei::{einzelname, wegwerfen};
use crate::{bild, Ergebnis, Fehler};
use image::codecs::jpeg::JpegEncoder;
use image::codecs::png::PngEncoder;
use image::{ExtendedColorType, ImageEncoder, ImageFormat, ImageReader, Limits};
use serde::Serialize;
use std::fs::{self, File};
use std::io::{BufReader, ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, UNIX_EPOCH};

/// 8K hat 33 Millionen; je Bildpunkt braucht das Entpacken bis zu 4 Bytes.
const BILDPUNKTE: u64 = 64_000_000;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Screenshot {
    /// Dateiname, Kennung für alle anderen Aufrufe
    pub name: String,
    pub pfad: PathBuf,
    pub bytes: u64,
    /// Unix-Millisekunden
    pub geaendert: i64,
    /// Breite und Höhe; fehlt bei kaputten Bildern.
    pub masse: Option<(u32, u32)>,
}

fn ansehen(pfad: PathBuf, name: String) -> Option<Screenshot> {
    // Folgt keiner Verknüpfung.
    let m = fs::symlink_metadata(&pfad).ok().filter(|m| m.is_file())?;
    let endung = Path::new(&name).extension()?;
    if !endung.eq_ignore_ascii_case("png") {
        return None;
    }
    let mut kopf = vec![];
    let _ = File::open(&pfad).and_then(|d| d.take(24).read_to_end(&mut kopf));
    let geaendert = m.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
    Some(Screenshot {
        name,
        bytes: m.len(),
        geaendert: geaendert.as_millis() as i64,
        masse: bild::masse(&kopf),
        pfad,
    })
}

/// Alle Screenshots, neueste zuerst.
pub fn liste(spielordner: &Path) -> Ergebnis<Vec<Screenshot>> {
    let ordner = spielordner.join("screenshots");
    let eintraege = match fs::read_dir(&ordner) {
        Ok(e) => e,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(vec![]),
        Err(e) => return Err(Fehler::datei(&ordner, e)),
    };
    let mut bilder: Vec<_> = eintraege
        .flatten()
        .filter_map(|e| ansehen(e.path(), e.file_name().into_string().ok()?))
        .collect();
    bilder.sort_by(|a, b| (b.geaendert, &b.name).cmp(&(a.geaendert, &a.name)));
    Ok(bilder)
}

/// Ein einzelner Screenshot; `name` darf nicht aus dem Ordner herausführen.
pub fn finden(spielordner: &Path, name: &str) -> Ergebnis<Screenshot> {
    let pfad = spielordner.join("screenshots").join(einzelname(name)?);
    ansehen(pfad, name.into()).ok_or_else(|| Fehler::Verschwunden { name: name.into() })
}

fn vorschau_pfad(s: &Screenshot, speicher: &Path, kante: u32) -> PathBuf {
    let kennung = format!("{}|{}|{}|{kante}", s.pfad.display(), s.bytes, s.geaendert);
    speicher.join(salami_core::datei::sha1_hex(kennung.as_bytes()) + ".jpg")
}

/// Verkleinertes JPEG, höchstens `kante` breit und hoch (64 bis 1024). `speicher` gehört nur den Vorschauen und
/// darf jederzeit geleert werden.
pub fn vorschau(spielordner: &Path, name: &str, speicher: &Path, kante: u32) -> Ergebnis<PathBuf> {
    let s = finden(spielordner, name)?;
    klein(&s, ImageFormat::Png, speicher, kante)
}

/// Wie [`vorschau`] für ein geprüftes Bild außerhalb eines Spielordners, auch JPEG und WebP
pub fn verkleinert(pfad: &Path, speicher: &Path, kante: u32) -> Ergebnis<PathBuf> {
    let name = || {
        pfad.file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned()
    };
    let unlesbar = |_| Fehler::BildUnlesbar { name: name() };
    let datei = |e| Fehler::datei(pfad, e);
    let m = fs::metadata(pfad).map_err(datei)?;
    let leser = ImageReader::open(pfad).and_then(|l| l.with_guessed_format());
    let leser = leser.map_err(datei)?;
    let art = leser
        .format()
        .ok_or_else(|| Fehler::BildUnlesbar { name: name() })?;
    let s = Screenshot {
        name: name(),
        pfad: pfad.into(),
        bytes: m.len(),
        geaendert: 0,
        masse: Some(leser.into_dimensions().map_err(unlesbar)?),
    };
    klein(&s, art, speicher, kante)
}

/// Schreibt ein Bild aus der Zwischenablage (RGBA) als PNG und räumt daneben weg, was älter als ein Tag ist.
pub fn rohes_ablegen(ziel: &Path, rgba: &[u8], breite: u32, hoehe: u32) -> Ergebnis<()> {
    const ALT: Duration = Duration::from_secs(24 * 3600);
    let name = || {
        let n = ziel.file_name().unwrap_or_default();
        n.to_string_lossy().into_owned()
    };
    if u64::from(breite) * u64::from(hoehe) > BILDPUNKTE {
        return Err(Fehler::BildZuGross { name: name() });
    }
    // Der Kodierer bricht sonst mit einem Panik-Fehler ab.
    if rgba.len() as u64 != u64::from(breite) * u64::from(hoehe) * 4 {
        return Err(Fehler::BildUnlesbar { name: name() });
    }
    let mut png = vec![];
    PngEncoder::new(&mut png)
        .write_image(rgba, breite, hoehe, ExtendedColorType::Rgba8)
        .map_err(|_| Fehler::BildUnlesbar { name: name() })?;
    let ordner = ziel.parent().unwrap_or(Path::new("."));
    fs::create_dir_all(ordner).map_err(|e| Fehler::datei(ordner, e))?;
    for e in fs::read_dir(ordner).into_iter().flatten().flatten() {
        let alter = e.metadata().and_then(|m| m.modified()).ok();
        if alter
            .and_then(|z| z.elapsed().ok())
            .is_some_and(|a| a > ALT)
        {
            let _ = fs::remove_file(e.path());
        }
    }
    fs::write(ziel, png).map_err(|e| Fehler::datei(ziel, e))
}

fn klein(s: &Screenshot, art: ImageFormat, speicher: &Path, kante: u32) -> Ergebnis<PathBuf> {
    /// Große Bilder brauchen beim Entpacken viel Speicher, deshalb eins nach dem anderen.
    static EINS: Mutex<()> = Mutex::new(());
    let (kante, name) = (kante.clamp(64, 1024), &s.name);
    let ziel = vorschau_pfad(s, speicher, kante);
    let _eins = EINS.lock().unwrap_or_else(|e| e.into_inner());
    if ziel.is_file() {
        return Ok(ziel);
    }
    let unlesbar = || Fehler::BildUnlesbar { name: name.into() };
    let (breite, hoehe) = s.masse.ok_or_else(unlesbar)?;
    if u64::from(breite) * u64::from(hoehe) > BILDPUNKTE {
        return Err(Fehler::BildZuGross { name: name.into() });
    }
    let datei = File::open(&s.pfad).map_err(|e| Fehler::datei(&s.pfad, e))?;
    let mut leser = ImageReader::with_format(BufReader::new(datei), art);
    let mut grenzen = Limits::default();
    grenzen.max_alloc = Some(BILDPUNKTE * 8);
    leser.limits(grenzen);
    let voll = leser.decode().map_err(|_| unlesbar())?;
    let bild = if breite.max(hoehe) > kante {
        voll.thumbnail(kante, kante)
    } else {
        voll
    };
    let mut jpeg = vec![];
    bild.to_rgb8()
        .write_with_encoder(JpegEncoder::new_with_quality(&mut jpeg, 82))
        .map_err(|_| unlesbar())?;
    salami_core::datei::schreiben(&ziel, &jpeg)?;
    Ok(ziel)
}

/// Verschiebt das Bild in den Papierkorb und liefert den neuen Ort.
pub fn loeschen(spielordner: &Path, name: &str, papierkorb: &Path) -> Ergebnis<PathBuf> {
    wegwerfen(&finden(spielordner, name)?.pfad, papierkorb)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, SystemTime};

    fn ablegen(o: &Path, name: &str, daten: &[u8], alter: u64) -> PathBuf {
        let p = o.join("screenshots").join(name);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(&p, daten).unwrap();
        let zeit = SystemTime::now() - Duration::from_secs(alter);
        File::options()
            .write(true)
            .open(&p)
            .unwrap()
            .set_modified(zeit)
            .unwrap();
        p
    }

    #[test]
    fn liste_vorschau_loeschen() {
        let t = tempfile::tempdir().unwrap();
        let (o, speicher) = (t.path(), t.path().join("cache"));
        assert_eq!(liste(o).unwrap(), []);
        ablegen(o, "alt.png", &bild::png(300, 200), 50);
        let neu = ablegen(o, "neu.PNG", &bild::png(20, 10), 5);
        ablegen(o, "x.txt", b"x", 0);
        let l = liste(o).unwrap();
        assert_eq!(l.len(), 2);
        assert_eq!((&l[0].name[..], l[0].masse), ("neu.PNG", Some((20, 10))));
        let v = vorschau(o, "alt.png", &speicher, 100).unwrap();
        assert_eq!(image::image_dimensions(&v).unwrap(), (100, 67));
        let klein = vorschau(o, "neu.PNG", &speicher, 100).unwrap();
        assert_eq!(image::image_dimensions(&klein).unwrap(), (20, 10));
        // Zweites Mal aus dem Zwischenspeicher, nach Änderung neu.
        fs::write(&v, b"gemerkt").unwrap();
        let wieder = vorschau(o, "alt.png", &speicher, 100).unwrap();
        assert_eq!(fs::read(&wieder).unwrap(), b"gemerkt");
        ablegen(o, "alt.png", &bild::png(10, 10), 1);
        assert_ne!(vorschau(o, "alt.png", &speicher, 100).unwrap(), v);
        let weg = loeschen(o, "neu.PNG", &o.join("korb")).unwrap();
        assert!(weg.is_file() && !neu.exists());
        for boese in ["../x.png", "neu.PNG", "x.txt", "", "/etc/x.png"] {
            assert!(loeschen(o, boese, &o.join("korb")).is_err(), "{boese}");
        }
    }

    #[test]
    fn boese_bilder() {
        let t = tempfile::tempdir().unwrap();
        let o = t.path();
        let mut riesig = bild::png(10, 10);
        riesig[16..24].copy_from_slice(&[0, 1, 0, 0, 0, 1, 0, 0]);
        ablegen(o, "riesig.png", &riesig, 0);
        let mut halb = bild::png(200, 200);
        halb.truncate(halb.len() / 2);
        ablegen(o, "halb.png", &halb, 0);
        ablegen(o, "leer.png", b"", 0);
        let v = |n| vorschau(o, n, &o.join("c"), 64).unwrap_err();
        assert!(matches!(v("riesig.png"), Fehler::BildZuGross { .. }));
        assert!(matches!(v("halb.png"), Fehler::BildUnlesbar { .. }));
        assert!(matches!(v("leer.png"), Fehler::BildUnlesbar { .. }));
        assert!(!o.join("c").exists());
    }

    #[test]
    fn rohes_bild_wird_png() {
        let t = tempfile::tempdir().unwrap();
        let ziel = t.path().join("neu/a.png");
        rohes_ablegen(&ziel, &[9; 2 * 3 * 4], 2, 3).unwrap();
        assert_eq!(image::image_dimensions(&ziel).unwrap(), (2, 3));
        let alt = t.path().join("neu/alt.png");
        let vorgestern = std::time::SystemTime::now() - Duration::from_secs(48 * 3600);
        let d = File::create(&alt).unwrap();
        d.set_modified(vorgestern).unwrap();
        rohes_ablegen(&t.path().join("neu/b.png"), &[9; 4], 1, 1).unwrap();
        assert!(ziel.exists() && !alt.exists());
        // Falsche Länge und riesige Maße scheitern, ohne etwas zu schreiben.
        let c = t.path().join("neu/c.png");
        assert!(rohes_ablegen(&c, &[9; 3], 1, 1).is_err());
        assert!(rohes_ablegen(&c, &[], 60_000, 60_000).is_err());
        assert!(!c.exists());
    }

    #[cfg(unix)]
    #[test]
    fn verknuepfung_zaehlt_nicht() {
        let t = tempfile::tempdir().unwrap();
        let echt = ablegen(t.path(), "a.png", &bild::png(5, 5), 0);
        std::os::unix::fs::symlink(&echt, echt.with_file_name("b.png")).unwrap();
        assert_eq!(liste(t.path()).unwrap().len(), 1);
        assert!(vorschau(t.path(), "b.png", t.path(), 64).is_err());
    }
}
