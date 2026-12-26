//! Aus dem Ausschnitt wird eine Datei. Erst die Angaben, zuletzt das Video unter seinem richtigen Namen: Ein Clip, der
//! in der Liste steht, ist immer ganz.

use crate::angaben::{self, Angaben, Tonangabe, Video, PEGELSCHRITT_MS, TEIL};
use crate::fehler::{Fehler, Grund};
use crate::film;
use crate::mp4;
use crate::ring::{Ausschnitt, Ton};
use crate::strom::Tonspur;
use crate::vorschau;
use std::fs::{self, File, OpenOptions};
use std::io::{self, BufReader, BufWriter, Write};
use std::path::{Path, PathBuf};

/// Bleibt nach dem Speichern mindestens frei; ganz voll läuft auch das Spiel nicht mehr.
const RESERVE: u64 = 200_000_000;

pub struct Ziel {
    pub ordner: PathBuf,
    pub angaben: PathBuf,
    pub spiel: String,
    pub spieler: Option<String>,
}

pub fn sichern(a: &Ausschnitt, z: &Ziel) -> Result<PathBuf, Grund> {
    let film = film::aus_ausschnitt(a).ok_or(Grund::Sonstiges)?;
    fs::create_dir_all(&z.ordner).map_err(|e| grund(&e, Grund::Ordner))?;
    if frei(&z.ordner).is_some_and(|f| f < a.bytes() + RESERVE) {
        return Err(Grund::PlatteVoll);
    }
    let name = chrono::Local::now().format("Clip %Y-%m-%d %H-%M-%S");
    let (name, halb) = platz_nehmen(z, &name.to_string()).map_err(|e| grund(&e, Grund::Ordner))?;
    let r = schreiben(&film, &halb).and_then(|()| {
        let ziel = z.ordner.join(format!("{name}.mp4"));
        let video = Video::neu(&ziel, fs::metadata(&halb)?.len(), &z.angaben);
        // Fehlende Angaben oder Bilder verderben den Clip nicht.
        if let Err(e) = dazu(a, z, &name, video) {
            eprintln!("Angaben zu {name}: {e}");
        }
        fs::rename(&halb, &ziel)?;
        Ok(ziel)
    });
    r.map_err(|e| {
        eprintln!("{name}: {e}");
        let _ = fs::remove_file(&halb);
        grund(&e, Grund::Sonstiges)
    })
}

fn grund(e: &io::Error, sonst: Grund) -> Grund {
    match e.kind() {
        io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded => Grund::PlatteVoll,
        io::ErrorKind::PermissionDenied
        | io::ErrorKind::NotFound
        | io::ErrorKind::NotADirectory
        | io::ErrorKind::ReadOnlyFilesystem => Grund::Ordner,
        _ => sonst,
    }
}

/// Sucht einen freien Namen und legt die angefangene Datei an.
fn platz_nehmen(z: &Ziel, name: &str) -> io::Result<(String, PathBuf)> {
    for n in 1..1000 {
        let name = match n {
            1 => name.to_owned(),
            n => format!("{name} ({n})"),
        };
        let vergeben = z.ordner.join(format!("{name}.mp4")).exists()
            || z.angaben.join(format!("{name}.salami.json")).exists();
        let halb = z.ordner.join(format!("{name}.mp4{TEIL}"));
        if vergeben {
            continue;
        }
        match File::create_new(&halb) {
            Ok(_) => return Ok((name, halb)),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(e),
        }
    }
    Err(io::ErrorKind::AlreadyExists.into())
}

fn schreiben(film: &mp4::Film, halb: &Path) -> io::Result<()> {
    let mut d = BufWriter::new(OpenOptions::new().write(true).open(halb)?);
    let jetzt = chrono::Utc::now().timestamp().max(0) as u64;
    mp4::schreiben(film, None, &mut d, jetzt, &|| true)?;
    d.flush()?;
    d.get_ref().sync_all()?;
    // Noch einmal lesen: Was wir selbst nicht verstehen, geben wir nicht als Clip aus.
    match mp4::lesen(&mut BufReader::new(File::open(halb)?))? {
        Some(f) if f.spuren.len() == film.spuren.len() => Ok(()),
        _ => Err(io::ErrorKind::InvalidData.into()),
    }
}

/// Lautester Wert je Schritt, 0 bis 1
fn pegel(t: &Ton, a: &Ausschnitt) -> Vec<f32> {
    let schritt = i64::from(PEGELSCHRITT_MS) * 1000;
    let n = ((a.bis - a.ab) / schritt + 1).max(1) as usize;
    let mut raus = vec![0f32; n];
    for p in &t.pakete {
        let i = ((p.zeit - a.ab).max(0) / schritt) as usize;
        if let Some(x) = raus.get_mut(i) {
            let wert = (f32::from(p.pegel) / 2.55).round() / 100.0;
            *x = x.max(wert);
        }
    }
    raus
}

fn dazu(a: &Ausschnitt, z: &Ziel, name: &str, video: Video) -> Result<(), Fehler> {
    let dauer = (a.bis - a.ab) as f64 / 1e6;
    let sichtbar = a.bilder.iter().filter(|b| b.zeit >= a.ab).count();
    let ton = a.ton.iter().enumerate().map(|(i, t)| Tonangabe {
        label: match t.spur {
            Tonspur::Mischung => "mix",
            Tonspur::NurSpiel => "game",
        }
        .into(),
        stream: i as u32,
        adjustable: false,
        peaks: pegel(t, a),
        ..Default::default()
    });
    let mut angaben = Angaben {
        duration_seconds: (dauer * 1000.0).round() / 1000.0,
        width: a.bildformat.breite,
        height: a.bildformat.hoehe,
        fps: (sichtbar as f64 / dauer.max(0.001) * 10.0).round() / 10.0,
        peak_step_ms: PEGELSCHRITT_MS,
        audio_tracks: ton.collect(),
        game: Some(z.spiel.clone()),
        file: Some(video),
        player: z.spieler.clone(),
        ..Default::default()
    };
    if let Some(k) = vorschau::titelbild(&a.kleine, a.bis) {
        angaben::datei_schreiben(&z.angaben.join(format!("{name}.jpg")), &k.jpeg)?;
    }
    if let Some((b, s)) = vorschau::streifen(&a.kleine, a.ab, a.bis) {
        angaben::datei_schreiben(&z.angaben.join(format!("{name}.streifen.jpg")), &b)?;
        angaben.strip = Some(s);
    }
    angaben::schreiben(&z.angaben.join(format!("{name}.salami.json")), &angaben)
}

/// Freier Platz auf dem Laufwerk des Ordners. `None`: nicht zu ermitteln.
pub fn frei(ordner: &Path) -> Option<u64> {
    #[cfg(debug_assertions)]
    if let Ok(z) = std::env::var("SALAMI_CLIPS_FREI") {
        return z.parse().ok();
    }
    let voll = ordner.canonicalize().ok()?;
    // Unter Windows kommt hier \\?\C:\… heraus, die Laufwerke heißen C:\
    let voll = voll
        .to_string_lossy()
        .trim_start_matches(r"\\?\")
        .to_owned();
    let voll = Path::new(&voll);
    let platten = sysinfo::Disks::new_with_refreshed_list();
    let passend = platten.iter().filter(|d| voll.starts_with(d.mount_point()));
    let beste = passend.max_by_key(|d| d.mount_point().as_os_str().len())?;
    Some(beste.available_space())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gruende() {
        let g = |k: io::ErrorKind| grund(&k.into(), Grund::Sonstiges);
        assert_eq!(g(io::ErrorKind::StorageFull), Grund::PlatteVoll);
        assert_eq!(g(io::ErrorKind::PermissionDenied), Grund::Ordner);
        assert_eq!(g(io::ErrorKind::TimedOut), Grund::Sonstiges);
        assert_eq!(
            grund(
                &io::Error::from_raw_os_error(if cfg!(windows) { 112 } else { 28 }),
                Grund::Ordner
            ),
            Grund::PlatteVoll
        );
    }
}
