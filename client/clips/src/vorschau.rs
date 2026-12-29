//! Vorschaubild und Bilderstreifen. Die kleinen Bilder kommen schon als JPEG aus der Aufnahme.

use crate::angaben::Streifen;
use crate::strom::{Kleinbild, Zeit};
use image::codecs::jpeg::JpegEncoder;
use image::imageops::{self, FilterType};
use image::{ImageFormat, ImageReader, Limits, RgbImage};
use std::io::Cursor;

const BREITE: u32 = 160;
const HOEHE: u32 = 90;
const GUETE: u8 = 78;
/// Mehr Bilder braucht der Streifen nie.
const HOECHSTENS: usize = 60;

pub fn jpeg(b: &RgbImage) -> Vec<u8> {
    let mut raus = vec![];
    // In den Speicher zu schreiben geht nur bei unmöglichen Maßen schief.
    let _ = JpegEncoder::new_with_quality(&mut raus, GUETE).encode_image(b);
    raus
}

fn oeffnen(b: &[u8]) -> Option<RgbImage> {
    let b = image::load_from_memory_with_format(b, ImageFormat::Jpeg).ok()?;
    Some(b.into_rgb8())
}

/// Wie viele Bilder für so viele Sekunden
fn anzahl(dauer: f64) -> usize {
    (dauer.ceil().max(1.0) as usize).min(HOECHSTENS)
}

fn kleben(bilder: impl ExactSizeIterator<Item = RgbImage>) -> (Vec<u8>, Streifen) {
    let count = bilder.len() as u32;
    let mut raus = RgbImage::new(BREITE * count.max(1), HOEHE);
    for (i, b) in bilder.enumerate() {
        imageops::replace(&mut raus, &b, i64::from(BREITE) * i as i64, 0);
    }
    let s = Streifen {
        count,
        width: BREITE,
        height: HOEHE,
    };
    (jpeg(&raus), s)
}

/// Streifen aus den Bildern eines neuen Clips
pub fn streifen(kleine: &[Kleinbild], ab: Zeit, bis: Zeit) -> Option<(Vec<u8>, Streifen)> {
    let n = anzahl((bis - ab) as f64 / 1e6);
    let mut fertig: Option<(usize, RgbImage)> = None;
    let mut bilder = vec![];
    for i in 0..n {
        let zeit = ab + (bis - ab) * i as i64 / n as i64;
        let j = naechstes(kleine, zeit)?;
        if fertig.as_ref().is_none_or(|(k, _)| *k != j) {
            let gross = oeffnen(&kleine[j].jpeg)?;
            let klein = imageops::resize(&gross, BREITE, HOEHE, FilterType::Triangle);
            fertig = Some((j, klein));
        }
        bilder.push(fertig.as_ref()?.1.clone());
    }
    Some(kleben(bilder.into_iter()))
}

fn naechstes(kleine: &[Kleinbild], zeit: Zeit) -> Option<usize> {
    (0..kleine.len()).min_by_key(|i| (kleine[*i].zeit - zeit).abs())
}

/// Kurz vor dem Speichern ist meist das passiert, weswegen gespeichert wurde.
pub fn titelbild(kleine: &[Kleinbild], bis: Zeit) -> Option<&Kleinbild> {
    kleine.get(naechstes(kleine, bis - 3_000_000)?)
}

/// Ein Bild, das die Oberfläche aus dem Film geholt hat, neu verpackt und in der Größe der eigenen
pub fn nachgereicht(b: &[u8]) -> Option<Vec<u8>> {
    let mut leser = ImageReader::with_format(Cursor::new(b), ImageFormat::Jpeg);
    let mut grenzen = Limits::default();
    (grenzen.max_image_width, grenzen.max_image_height) = (Some(4096), Some(4096));
    leser.limits(grenzen);
    let bild = leser.decode().ok()?;
    let klein = match bild.width() > BREITE * 4 || bild.height() > HOEHE * 4 {
        true => bild.resize(BREITE * 4, HOEHE * 4, FilterType::Triangle),
        false => bild,
    };
    Some(jpeg(&klein.into_rgb8()))
}

/// Vorschaubild und Streifen für den Teil von `ab` bis `bis`, beide von 0 bis 1
pub fn ausschnitt(
    b: &[u8],
    s: Streifen,
    ab: f64,
    bis: f64,
) -> Option<(Vec<u8>, Vec<u8>, Streifen)> {
    let ganz = oeffnen(b)?;
    if s.count == 0 || s.width != BREITE || s.height != HOEHE {
        return None;
    }
    if ganz.dimensions() != (s.width.checked_mul(s.count)?, s.height) {
        return None;
    }
    let von = ((ab * f64::from(s.count)) as u32).min(s.count - 1);
    let nach = ((bis * f64::from(s.count)).ceil() as u32).clamp(von + 1, s.count);
    let bild = |i: u32| imageops::crop_imm(&ganz, i * s.width, 0, s.width, s.height).to_image();
    let mitte = bild((von + nach) / 2);
    let gross = imageops::resize(&mitte, BREITE * 3, HOEHE * 3, FilterType::CatmullRom);
    let bilder: Vec<_> = (von..nach).map(bild).collect();
    let (streifen, neu) = kleben(bilder.into_iter());
    Some((jpeg(&gross), streifen, neu))
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgb;

    fn kleine(n: i64) -> Vec<Kleinbild> {
        let eins = |i: i64| Kleinbild {
            zeit: i * 1_000_000,
            jpeg: jpeg(&RgbImage::from_pixel(480, 270, Rgb([i as u8 * 20, 0, 0]))).into(),
        };
        (0..n).map(eins).collect()
    }

    fn rot(b: &[u8], x: u32) -> i32 {
        i32::from(oeffnen(b).unwrap().get_pixel(x, 40)[0])
    }

    #[test]
    fn streifen_und_teil_davon() {
        let k = kleine(10);
        let (b, s) = streifen(&k, 0, 10_000_000).unwrap();
        assert_eq!((s.count, s.width, s.height), (10, 160, 90));
        assert!((rot(&b, 160 * 7 + 80) - 140).abs() < 6);
        let (titel, b, s) = ausschnitt(&b, s, 0.4, 0.6).unwrap();
        assert_eq!(s.count, 2);
        assert!((rot(&b, 80) - 80).abs() < 6 && (rot(&b, 240) - 100).abs() < 6);
        assert!((rot(&titel, 200) - 100).abs() < 6);
        assert_eq!(titelbild(&k, 9_500_000).unwrap().zeit, 6_000_000);
    }

    #[test]
    fn nachgereicht_wird_klein_und_neu_verpackt() {
        let gross = jpeg(&RgbImage::from_pixel(1920, 1080, Rgb([200, 0, 0])));
        let b = oeffnen(&nachgereicht(&gross).unwrap()).unwrap();
        assert_eq!(b.dimensions(), (640, 360));
        let klein = jpeg(&RgbImage::from_pixel(100, 200, Rgb([200, 0, 0])));
        let b = oeffnen(&nachgereicht(&klein).unwrap()).unwrap();
        assert_eq!(b.dimensions(), (100, 200));
        assert!(nachgereicht(b"<svg/>").is_none());
        let riesig = jpeg(&RgbImage::new(5000, 10));
        assert!(nachgereicht(&riesig).is_none());
    }

    #[test]
    fn nichts_da_oder_gelogen() {
        assert!(streifen(&[], 0, 5).is_none() && titelbild(&[], 5).is_none());
        let (b, s) = streifen(&kleine(3), 0, 200_000_000).unwrap();
        assert_eq!(s.count, 60);
        let falsch = Streifen { count: 61, ..s };
        assert!(ausschnitt(&b, falsch, 0.0, 1.0).is_none());
        assert!(ausschnitt(b"kein Bild", s, 0.0, 1.0).is_none());
        assert_eq!(ausschnitt(&b, s, 1.0, 1.0).unwrap().2.count, 1);
    }
}
