//! PNG-Bilder aus fremder Hand: Maße aus dem Kopf lesen, bevor irgendetwas entpackt wird.

use base64::{engine::general_purpose::STANDARD, Engine};

/// Breite und Höhe, wenn die Daten wie ein PNG anfangen.
pub(crate) fn masse(daten: &[u8]) -> Option<(u32, u32)> {
    let rest = daten.strip_prefix(b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR")?;
    let zahl = |i: usize| Some(u32::from_be_bytes(rest.get(i..i + 4)?.try_into().ok()?));
    Some((zahl(0)?, zahl(4)?)).filter(|(b, h)| *b > 0 && *h > 0)
}

const VORN: &str = "data:image/png;base64,";

pub(crate) fn als_adresse(png: &[u8]) -> String {
    format!("{VORN}{}", STANDARD.encode(png))
}

/// Base64 mit oder ohne `data:`-Vorsatz.
pub(crate) fn aus_base64(text: &str) -> Option<Vec<u8>> {
    let text = text.strip_prefix(VORN).unwrap_or(text);
    // Alte Server brechen die Zeilen um.
    let sauber: String = text.chars().filter(|c| !c.is_ascii_whitespace()).collect();
    STANDARD.decode(sauber).ok()
}

/// Serverbild: genau 64×64, sonst zeigt es auch das Spiel nicht. Neu verpackt als `data:`-Adresse.
pub(crate) fn serverbild(text: &str) -> Option<String> {
    let png = aus_base64(text).filter(|p| masse(p) == Some((64, 64)))?;
    Some(als_adresse(&png))
}

#[cfg(test)]
pub(crate) fn png(breite: u32, hoehe: u32) -> Vec<u8> {
    let mut raus = std::io::Cursor::new(vec![]);
    image::RgbaImage::from_fn(breite, hoehe, |x, y| {
        image::Rgba([x as u8, y as u8, 9, 255])
    })
    .write_to(&mut raus, image::ImageFormat::Png)
    .unwrap();
    raus.into_inner()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serverbilder() {
        let gut = als_adresse(&png(64, 64));
        assert_eq!(serverbild(&gut).unwrap(), gut);
        let umbrochen = gut.replace("iVBOR", "iVB\nOR");
        assert_eq!(serverbild(&umbrochen).unwrap(), gut);
        for boese in [
            als_adresse(&png(65, 64)),
            "data:image/svg+xml;base64,PHN2Zz4=".into(),
            "javascript:alert(1)".into(),
            String::new(),
            als_adresse(b"\x89PNG"),
        ] {
            assert_eq!(serverbild(&boese), None, "{boese}");
        }
    }
}
