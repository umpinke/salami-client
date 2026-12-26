//! Bildprotokoll `salami-bild`: Screenshots und Profilbilder, sonst nichts.
//!
//! Die Oberfläche nennt Profil und Name, nie einen Pfad. Ausgeliefert wird nur, was nach seinem Inhalt ein Bild ist.

use crate::fehler::{Fehler, R};
use base64::{engine::general_purpose::STANDARD, Engine};
use percent_encoding::percent_decode_str;
use salami_core::pfade::relativ;
use salami_daten::modell::{Bild, Bildquelle, Profil};
use salami_daten::Daten;
use salami_welten::screenshots;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use uuid::Uuid;

const HOECHSTENS: u64 = 64 << 20;
/// Eigene Bilder des Profils
const ORDNER: &str = "salami-bilder";
/// Hintergrundbild des Launchers, unter seinem Datenordner
const HINTERGRUND: &str = "salami_hintergrund";

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Stelle {
    Banner,
    Background,
}

impl Stelle {
    fn name(self) -> &'static str {
        match self {
            Self::Banner => "banner",
            Self::Background => "background",
        }
    }

    pub fn von(self, p: &mut Profil) -> &mut Option<Bild> {
        match self {
            Self::Banner => &mut p.banner,
            Self::Background => &mut p.background,
        }
    }
}

#[derive(Debug, PartialEq)]
enum Wunsch {
    Screenshot {
        profil: Uuid,
        name: String,
    },
    Klein {
        profil: Uuid,
        name: String,
        kante: u32,
    },
    Profil {
        profil: Uuid,
        stelle: Stelle,
    },
    Hintergrund(String),
}

/// `pfad` kommt so aus der Adresse, also noch verschlüsselt und mit führendem `/`.
fn lesen(pfad: &str) -> Option<Wunsch> {
    let pfad = percent_decode_str(pfad.strip_prefix('/')?)
        .decode_utf8()
        .ok()?;
    let teile: Vec<&str> = pfad.split('/').collect();
    Some(match teile[..] {
        ["screenshot", profil, name] => Wunsch::Screenshot {
            profil: profil.parse().ok()?,
            name: name.into(),
        },
        ["vorschau", kante, profil, name] => Wunsch::Klein {
            kante: kante.parse().ok()?,
            profil: profil.parse().ok()?,
            name: name.into(),
        },
        ["profil", profil, stelle] => Wunsch::Profil {
            profil: profil.parse().ok()?,
            stelle: match stelle {
                "banner" => Stelle::Banner,
                "background" => Stelle::Background,
                _ => return None,
            },
        },
        ["hintergrund", fassung] => Wunsch::Hintergrund(fassung.into()),
        _ => return None,
    })
}

/// Art und Inhalt. `None` heißt für die Oberfläche immer dasselbe: gibt es nicht.
pub fn ausliefern(daten: &Daten, pfad: &str) -> Option<(&'static str, Vec<u8>)> {
    let bytes = match lesen(pfad)? {
        Wunsch::Screenshot { profil, name } => {
            let o = daten.ordner.spielordner(&daten.profil(profil).ok()?).ok()?;
            datei_lesen(&screenshots::finden(&o, &name).ok()?.pfad)?
        }
        Wunsch::Klein {
            profil,
            name,
            kante,
        } => {
            let o = daten.ordner.spielordner(&daten.profil(profil).ok()?).ok()?;
            let speicher = daten.ordner.meta.join("screenshot_cache");
            datei_lesen(&screenshots::vorschau(&o, &name, &speicher, kante).ok()?)?
        }
        Wunsch::Profil { profil, stelle } => {
            let mut p = daten.profil(profil).ok()?;
            let bild = stelle.von(&mut p).take()?;
            match bild.source {
                Bildquelle::RelativeProfile { path } => {
                    datei_in(&daten.ordner.eigener(&p).ok()?, &path)?
                }
                Bildquelle::RelativePath { path } => datei_in(&daten.ordner.wurzel, &path)?,
                Bildquelle::Base64 { data, .. } => STANDARD.decode(data).ok()?,
                // Fremde Ordner und fremde Rechner liefert dieses Protokoll nicht aus.
                _ => return None,
            }
        }
        // Ausgeliefert wird nur, was im Ordner gefunden wurde; der Name aus der Adresse wird nie zum Pfad.
        Wunsch::Hintergrund(fassung) => {
            let (da, pfad) = hintergrund(&daten.ordner.wurzel)?;
            (da == fassung).then(|| datei_lesen(&pfad))??
        }
    };
    Some((bildart(&bytes)?.0, bytes))
}

/// Nativ gewählte Datei für die Vorschau vor dem Senden: nur, was der Chat auch schicken kann
pub fn gewaehlte(pfad: &Path) -> Option<(&'static str, Vec<u8>)> {
    let bytes = datei_lesen(pfad)?;
    let art = match bildart(&bytes) {
        Some((art, _)) => art,
        None if bytes.get(4..8) == Some(b"ftyp") => "video/mp4",
        None if bytes.starts_with(b"\x1a\x45\xdf\xa3") => "video/webm",
        None => return None,
    };
    Some((art, bytes))
}

/// Datei unter `ordner`; auch über Verknüpfungen führt kein Weg hinaus.
fn datei_in(ordner: &Path, pfad: &str) -> Option<Vec<u8>> {
    let echt = ordner.join(relativ(pfad).ok()?).canonicalize().ok()?;
    let drin = echt.starts_with(ordner.canonicalize().ok()?);
    drin.then(|| datei_lesen(&echt))?
}

pub fn datei_lesen(pfad: &Path) -> Option<Vec<u8>> {
    let d = File::open(pfad).ok()?;
    let mut bytes = vec![];
    // Erst nach dem Öffnen prüfen, dann kann niemand die Datei dazwischen austauschen.
    let m = d.metadata().ok()?;
    (m.is_file() && m.len() <= HOECHSTENS).then_some(())?;
    d.take(HOECHSTENS).read_to_end(&mut bytes).ok()?;
    Some(bytes)
}

/// Art und Endung nach den ersten Bytes. SVG fehlt mit Absicht, es kann Skripte enthalten.
fn bildart(b: &[u8]) -> Option<(&'static str, &'static str)> {
    if b.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some(("image/png", "png"))
    } else if b.starts_with(b"\xff\xd8\xff") {
        Some(("image/jpeg", "jpg"))
    } else if b.starts_with(b"GIF87a") || b.starts_with(b"GIF89a") {
        Some(("image/gif", "gif"))
    } else if b.starts_with(b"RIFF") && b.get(8..12) == Some(b"WEBP") {
        Some(("image/webp", "webp"))
    } else {
        None
    }
}

/// Inhalt, Endung und Kurzsumme eines gewählten Bilds
fn bild_lesen(quelle: &Path) -> R<(Vec<u8>, &'static str, String)> {
    let kein_bild = || salami_welten::Fehler::BildUnlesbar {
        name: quelle
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into(),
    };
    let bytes = datei_lesen(quelle).ok_or_else(kein_bild)?;
    let (_, endung) = bildart(&bytes).ok_or_else(kein_bild)?;
    let summe = salami_core::datei::sha1_hex(&bytes)[..8].to_owned();
    Ok((bytes, endung, summe))
}

fn hintergruende(wurzel: &Path) -> Vec<(String, PathBuf)> {
    let ordner = wurzel.join(HINTERGRUND);
    // Folgt keiner Verknüpfung.
    let echt =
        |p: &Path, f: fn(&fs::Metadata) -> bool| fs::symlink_metadata(p).is_ok_and(|m| f(&m));
    if !echt(&ordner, fs::Metadata::is_dir) {
        return vec![];
    }
    let l = fs::read_dir(ordner).into_iter().flatten().flatten();
    l.filter_map(|e| {
        let name = e.file_name().into_string().ok()?;
        let (summe, endung) = name.split_once('.')?;
        let unseres = summe.len() == 8
            && summe.bytes().all(|b| b.is_ascii_hexdigit())
            && ["png", "jpg", "gif", "webp"].contains(&endung);
        let pfad = e.path();
        (unseres && echt(&pfad, fs::Metadata::is_file)).then(|| (summe.to_owned(), pfad))
    })
    .collect()
}

/// Fassung und Datei des Hintergrundbilds
pub fn hintergrund(wurzel: &Path) -> Option<(String, PathBuf)> {
    // Ließ sich ein altes nicht löschen, gilt das zuletzt gesetzte.
    let zeit = |(_, p): &(String, PathBuf)| fs::metadata(p).and_then(|m| m.modified()).ok();
    hintergruende(wurzel).into_iter().max_by_key(zeit)
}

/// `None` entfernt das Bild.
pub fn hintergrund_setzen(wurzel: &Path, quelle: Option<&Path>) -> R<Option<String>> {
    let neu = match quelle {
        Some(q) => {
            let (bytes, endung, summe) = bild_lesen(q)?;
            let ziel = wurzel.join(HINTERGRUND).join(format!("{summe}.{endung}"));
            salami_core::datei::schreiben(&ziel, &bytes)?;
            Some((summe, ziel))
        }
        None => None,
    };
    for (_, pfad) in hintergruende(wurzel) {
        if neu.as_ref().is_none_or(|(_, n)| *n != pfad) {
            fs::remove_file(pfad).map_err(Fehler::system)?;
        }
    }
    Ok(neu.map(|(summe, _)| summe))
}

/// Kopiert ein gewähltes Bild ins Profil.
pub fn uebernehmen(eigener: &Path, stelle: Stelle, quelle: &Path) -> R<Bild> {
    // Neuer Name bei neuem Inhalt, sonst zeigt die Oberfläche das alte Bild weiter.
    let (bytes, endung, summe) = bild_lesen(quelle)?;
    let pfad = format!("{ORDNER}/{}-{summe}.{endung}", stelle.name());
    salami_core::datei::schreiben(&eigener.join(&pfad), &bytes)?;
    Ok(Bild {
        source: Bildquelle::RelativeProfile { path: pfad },
        weitere: Default::default(),
    })
}

/// Löscht ein ersetztes Bild, aber nur eines, das [`uebernehmen`] angelegt hat.
pub fn wegraeumen(eigener: &Path, alt: &Bild) {
    let Bildquelle::RelativeProfile { path } = &alt.source else {
        return;
    };
    let unseres = path.strip_prefix(ORDNER).and_then(|r| r.strip_prefix('/'));
    if let Some(name) = unseres.filter(|n| relativ(n).is_ok() && !n.contains('/')) {
        let _ = fs::remove_file(eigener.join(ORDNER).join(name));
    }
}

/// Ordner öffnen heißt nie, eine Datei auszuführen.
pub fn ordner_oeffnen(pfad: PathBuf) -> R<()> {
    if !pfad.is_dir() {
        return Err(salami_welten::Fehler::Verschwunden {
            name: pfad
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into(),
        }
        .into());
    }
    // Unter macOS sind Programme Ordner mit Endung; dann lieber den darüber zeigen.
    let endung = pfad.extension().map(|e| e.to_string_lossy().into_owned());
    let buendel = endung.is_some_and(|e| e.contains(|c: char| c.is_alphabetic()));
    let ziel = match pfad.parent() {
        Some(oben) if cfg!(target_os = "macos") && buendel => oben,
        _ => &pfad,
    };
    crate::vomstick::ordner_zeigen(ziel).map_err(Fehler::system)
}

#[cfg(test)]
mod tests {
    use super::*;
    use salami_daten::modell::Lader;
    use salami_daten::Datenordner;

    const PNG: &[u8] = b"\x89PNG\r\n\x1a\nrest";

    fn quelle(art: &str, path: &str) -> Option<Bild> {
        serde_json::from_value(serde_json::json!({"source": {"type": art, "path": path}})).unwrap()
    }

    #[test]
    fn vorschau_nur_was_der_chat_schickt() {
        let t = tempfile::tempdir().unwrap();
        let p = t.path().join("x");
        for (inhalt, art) in [
            (PNG, Some("image/png")),
            (&b"\0\0\0\x20ftypisom"[..], Some("video/mp4")),
            (b"\x1a\x45\xdf\xa3webm", Some("video/webm")),
            (b"<svg onload=alert(1)>", None),
            (b"<html>", None),
            (b"", None),
        ] {
            fs::write(&p, inhalt).unwrap();
            assert_eq!(gewaehlte(&p).map(|g| g.0), art);
        }
        assert!(gewaehlte(t.path()).is_none());
    }

    #[test]
    fn nur_erlaubte_orte() {
        let t = tempfile::tempdir().unwrap();
        let w = t.path().join("daten");
        fs::create_dir_all(&w).unwrap();
        let d = Daten::oeffnen(Datenordner::neu(&w, None).unwrap()).unwrap();
        let id = d
            .anlegen(Profil::neu("P", "1.21", Lader::Vanilla), &[], None)
            .unwrap()
            .id;
        let o = d.ordner.eigener(&d.profil(id).unwrap()).unwrap();
        fs::create_dir_all(o.join("screenshots")).unwrap();
        fs::write(o.join("screenshots/a b.png"), PNG).unwrap();
        fs::write(o.join("screenshots/text.png"), "kein Bild").unwrap();
        fs::write(o.join("geheim.png"), PNG).unwrap();
        fs::write(t.path().join("fremd.png"), PNG).unwrap();
        fs::write(w.join("konten.json"), "{}").unwrap();

        // Einmal wie `convertFileSrc` (alles in einem Stück verschlüsselt), einmal von Hand.
        let hol = |p: &str| ausliefern(&d, p);
        assert_eq!(
            hol(&format!("/screenshot%2F{id}%2Fa%20b.png")),
            Some(("image/png", PNG.to_vec()))
        );
        assert!(hol(&format!("/screenshot/{id}/a%20b.png")).is_some());
        for boese in [
            format!("/screenshot/{id}/..%2Fgeheim.png"),
            format!("/screenshot/{id}/%2e%2e%2fgeheim.png"),
            format!("/screenshot/{id}/..%5Cgeheim.png"),
            format!("/screenshot/{id}/../geheim.png"),
            format!("/screenshot/{id}//etc/passwd"),
            format!("/screenshot/{id}/text.png"),
            format!("/screenshot/{id}/"),
            format!("/screenshot/{}/a%20b.png", Uuid::nil()),
            format!("/vorschau/64/{id}/..%2Fgeheim.png"),
            format!("/profil/{id}/banner"),
            format!("/profil/{id}/konten"),
            "/screenshot/../a.png".into(),
            "/konten.json".into(),
            "".into(),
            "/%ff".into(),
        ] {
            assert_eq!(hol(&boese), None, "{boese}");
        }

        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;
            symlink(t.path().join("fremd.png"), o.join("screenshots/l.png")).unwrap();
            symlink(t.path(), o.join("raus")).unwrap();
            assert_eq!(hol(&format!("/screenshot/{id}/l.png")), None);
        }
        let banner = format!("/profil/{id}/banner");
        let mit = |b: Option<Bild>| {
            d.aendern(id, None, |p| p.banner = b).unwrap();
            hol(&banner).is_some()
        };
        assert!(mit(quelle("relativeProfile", "geheim.png")));
        let fremd = t.path().join("fremd.png");
        for (art, pfad) in [
            ("relativeProfile", "../../fremd.png"),
            ("relativeProfile", "raus/fremd.png"),
            ("relativeProfile", "/etc/passwd"),
            ("relativePath", "../fremd.png"),
            ("relativePath", "konten.json"),
            ("absolutePath", fremd.to_str().unwrap()),
        ] {
            assert!(!mit(quelle(art, pfad)), "{art} {pfad}");
        }
    }

    #[test]
    fn hintergrundbild() {
        let t = tempfile::tempdir().unwrap();
        let w = t.path().join("daten");
        fs::create_dir_all(&w).unwrap();
        let d = Daten::oeffnen(Datenordner::neu(&w, None).unwrap()).unwrap();
        assert!(hintergrund(&w).is_none());
        let q = t.path().join("q");
        fs::write(&q, PNG).unwrap();
        let eins = hintergrund_setzen(&w, Some(&q)).unwrap().unwrap();
        assert!(ausliefern(&d, &format!("/hintergrund%2F{eins}")).is_some());
        fs::write(&q, [PNG, b"2"].concat()).unwrap();
        let zwei = hintergrund_setzen(&w, Some(&q)).unwrap().unwrap();
        assert_eq!(hintergruende(&w).len(), 1);
        for weg in [
            eins.as_str(),
            "",
            "..",
            "../launcher_config.json",
            &format!("{zwei}.png"),
        ] {
            assert_eq!(
                ausliefern(&d, &format!("/hintergrund/{weg}")),
                None,
                "{weg}"
            );
        }
        fs::write(&q, "<svg onload=x>").unwrap();
        assert!(hintergrund_setzen(&w, Some(&q)).is_err());
        assert_eq!(hintergrund(&w).unwrap().0, zwei, "das alte bleibt");
        fs::write(w.join(HINTERGRUND).join("eigenes.png"), PNG).unwrap();
        assert_eq!(hintergrund_setzen(&w, None).unwrap(), None);
        assert!(hintergrund(&w).is_none() && w.join(HINTERGRUND).join("eigenes.png").exists());
    }

    #[test]
    fn eigenes_bild_ins_profil() {
        let t = tempfile::tempdir().unwrap();
        let bild = t.path().join("x.exe");
        fs::write(&bild, PNG).unwrap();
        let o = t.path().join("p");
        let b = uebernehmen(&o, Stelle::Banner, &bild).unwrap();
        let Bildquelle::RelativeProfile { path } = &b.source else {
            panic!()
        };
        assert!(path.ends_with(".png"));
        assert_eq!(datei_in(&o, path).unwrap(), PNG);
        fs::write(o.join("bleibt.png"), PNG).unwrap();
        for fremdes in ["bleibt.png", "salami-bilder/../bleibt.png"] {
            wegraeumen(&o, &quelle("relativeProfile", fremdes).unwrap());
        }
        assert!(o.join("bleibt.png").exists() && o.join(path).exists());
        wegraeumen(&o, &b);
        assert!(!o.join(path).exists());
        fs::write(&bild, "<svg onload=x>").unwrap();
        assert!(uebernehmen(&o, Stelle::Banner, &bild).is_err());
    }
}
