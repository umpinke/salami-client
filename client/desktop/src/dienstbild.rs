//! Bilder der Salami-Dienste im Bildprotokoll: Capes, Galerie, Anhänge. Kennungen sind nie Dateinamen, was nicht
//! wie eine aussieht, gibt es nicht.

use crate::bild::datei_lesen;
use percent_encoding::percent_decode_str;
use salami_app_kern::App;
use std::path::PathBuf;

#[derive(Debug, PartialEq)]
pub enum Dienstbild {
    Cape(String),
    Galerie(String),
    Pruefen(String),
    Streifen { bild: String, fassung: String },
    Anhang(String),
    Klein { anhang: String, kante: u32 },
}

pub struct Gefunden {
    pub art: &'static str,
    pub bytes: Vec<u8>,
}

fn kennung(t: &str) -> Option<String> {
    let gut = |b: u8| b.is_ascii_alphanumeric() || b == b'-' || b == b'_';
    ((1..=80).contains(&t.len()) && t.bytes().all(gut)).then(|| t.to_owned())
}

/// `pfad` und `frage` stehen so in der Adresse. `None`: gehört nicht zu den Diensten oder ist falsch.
pub fn lesen(pfad: &str, frage: Option<&str>) -> Option<Dienstbild> {
    let pfad = percent_decode_str(pfad.strip_prefix('/')?)
        .decode_utf8()
        .ok()?;
    let teile: Vec<&str> = pfad.split('/').collect();
    Some(match teile[..] {
        ["cape", id] => Dienstbild::Cape(kennung(id)?),
        ["galerie", id] => Dienstbild::Galerie(kennung(id)?),
        ["pruefen", id] => Dienstbild::Pruefen(kennung(id)?),
        ["capestreifen", id] => Dienstbild::Streifen {
            bild: kennung(id)?,
            fassung: kennung(frage?)?,
        },
        ["anhang", id] => Dienstbild::Anhang(kennung(id)?),
        ["anhang", kante, id] => Dienstbild::Klein {
            anhang: kennung(id)?,
            kante: kante.parse().ok().filter(|k| (64..=1024).contains(k))?,
        },
        _ => return None,
    })
}

pub async fn holen(app: &App, was: Dienstbild) -> Option<Gefunden> {
    let s = app.salami.clone();
    let png = |bytes| Gefunden {
        art: "image/png",
        bytes,
    };
    match was {
        Dienstbild::Galerie(bild) => s.galerie_bild(&bild).await.ok().map(png),
        Dienstbild::Pruefen(bild) => s.pruefbild(&bild).await.ok().map(png),
        Dienstbild::Streifen { bild, fassung } => {
            s.capestreifen(&bild, &fassung).await.ok().map(png)
        }
        Dienstbild::Cape(id) => blockierend(move || s.cape_png(&id)).await.map(png),
        Dienstbild::Anhang(id) => {
            blockierend(move || {
                let (pfad, art) = s.anhang(&id)?;
                let bytes = datei_lesen(&pfad)?;
                Some(Gefunden { art, bytes })
            })
            .await
        }
        Dienstbild::Klein { anhang, kante } => {
            let speicher: PathBuf = app.daten.ordner.meta.join("screenshot_cache");
            blockierend(move || {
                let (pfad, art) = s.anhang(&anhang)?;
                if !art.starts_with("image/") {
                    return None;
                }
                let klein = salami_welten::screenshots::verkleinert(&pfad, &speicher, kante);
                let bytes = datei_lesen(&klein.ok()?)?;
                Some(Gefunden {
                    art: "image/jpeg",
                    bytes,
                })
            })
            .await
        }
    }
}

async fn blockierend<T: Send + 'static>(
    arbeit: impl FnOnce() -> Option<T> + Send + 'static,
) -> Option<T> {
    let fertig = tauri::async_runtime::spawn_blocking(arbeit).await;
    fertig.ok()?
}

/// Teilanfrage eines Videos: erstes und letztes Byte. Mehrere Bereiche auf einmal gibt es nicht.
#[derive(Debug, PartialEq)]
pub enum Bereich {
    Alles,
    Teil(usize, usize),
    Ungueltig,
}

pub fn bereich(kopf: Option<&str>, laenge: usize) -> Bereich {
    let Some(b) = kopf.and_then(|k| k.strip_prefix("bytes=")) else {
        return Bereich::Alles;
    };
    let Some((ab, bis)) = b.split_once('-').filter(|_| !b.contains(',')) else {
        return Bereich::Alles;
    };
    let zahl = |t: &str| t.trim().parse::<usize>().ok();
    let (ab, bis) = match (zahl(ab), zahl(bis)) {
        (Some(a), Some(b)) => (a, b.min(laenge.saturating_sub(1))),
        (Some(a), None) if bis.trim().is_empty() => (a, laenge.saturating_sub(1)),
        // Die letzten Bytes
        (None, Some(n)) if ab.trim().is_empty() && n > 0 => {
            (laenge.saturating_sub(n), laenge.saturating_sub(1))
        }
        _ => return Bereich::Ungueltig,
    };
    match ab <= bis && ab < laenge {
        true => Bereich::Teil(ab, bis),
        false => Bereich::Ungueltig,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nur_kennungen() {
        let bild = "ab".repeat(32);
        assert_eq!(
            lesen(&format!("/galerie%2F{bild}"), None),
            Some(Dienstbild::Galerie(bild.clone()))
        );
        assert_eq!(
            lesen(&format!("/capestreifen/{bild}"), Some("a1")),
            Some(Dienstbild::Streifen {
                bild: bild.clone(),
                fassung: "a1".into()
            })
        );
        assert_eq!(
            lesen("/anhang%2F256%2F0a", None),
            Some(Dienstbild::Klein {
                anhang: "0a".into(),
                kante: 256
            })
        );
        for boese in [
            "/cape/..",
            "/cape/..%2F..%2Fkonten",
            "/cape/a.png",
            "/cape/",
            "/cape/a%00",
            "/anhang/63/0a",
            "/anhang/1025/0a",
            "/anhang/-1/0a",
            "/anhang/256/../0a",
            "/capestreifen/0a",
            "/konten.json",
            "cape/a",
        ] {
            assert_eq!(lesen(boese, None), None, "{boese}");
        }
        assert_eq!(lesen("/capestreifen/0a", Some("../x")), None);
    }

    #[test]
    fn teilanfragen() {
        use Bereich::*;
        for (kopf, soll) in [
            (None, Alles),
            (Some("bytes=0-1"), Teil(0, 1)),
            (Some("bytes=5-"), Teil(5, 9)),
            (Some("bytes=-3"), Teil(7, 9)),
            (Some("bytes=-99"), Teil(0, 9)),
            (Some("bytes=3-99"), Teil(3, 9)),
            (Some("bytes=10-"), Ungueltig),
            (Some("bytes=5-2"), Ungueltig),
            (Some("bytes=a-b"), Ungueltig),
            (Some("bytes=0-1,3-4"), Alles),
            (Some("zeilen=1-2"), Alles),
        ] {
            assert_eq!(bereich(kopf, 10), soll, "{kopf:?}");
        }
        assert_eq!(bereich(Some("bytes=0-"), 0), Ungueltig);
    }
}
