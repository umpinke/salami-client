//! Cape-Bilder prüfen und vereinheitlichen. Die Bild-ID hängt nur an den Pixeln und ist dieselbe wie beim
//! Server (`capeId` in `server/capes/png.mjs`).

use crate::fehler::{Code, Ergebnis, Fehler};
use png::{BitDepth, ColorType, Decoder, Encoder, Limits, Transformations};
use sha2::{Digest, Sha256};
use std::io::Cursor;

pub const HOECHSTENS: usize = 4 << 20;

#[derive(Clone)]
pub struct Capebild {
    pub breite: u32,
    pub hoehe: u32,
    rgba: Vec<u8>,
}

fn kein_cape() -> Fehler {
    Fehler::mit(
        Code::PasstNicht,
        [
            "Dieses Bild passt nicht als Cape.",
            "Es muss ein PNG sein, doppelt so breit wie hoch, zum Beispiel 64 × 32 oder 1024 × 512. Die Vorlage hilft dabei.",
            "This image does not work as a cape.",
            "It has to be a PNG that is twice as wide as high, for example 64 × 32 or 1024 × 512. The template helps with that.",
        ],
    )
}

/// Breite doppelt so groß wie die Höhe, 64 bis 2048 breit, durch 64 teilbar
fn masse_erlaubt(breite: u32, hoehe: u32) -> bool {
    breite == hoehe.saturating_mul(2) && (64..=2048).contains(&breite) && breite.is_multiple_of(64)
}

impl Capebild {
    pub fn lesen(png: &[u8]) -> Ergebnis<Self> {
        if png.len() > HOECHSTENS {
            return Err(Fehler::mit(
                Code::ZuGross,
                [
                    "Das Bild ist größer als 4 MB.",
                    "Speichere es kleiner.",
                    "The image is larger than 4 MB.",
                    "Save a smaller one.",
                ],
            ));
        }
        let mut d = Decoder::new_with_limits(Cursor::new(png), Limits { bytes: 64 << 20 });
        d.set_transformations(Transformations::normalize_to_color8() | Transformations::ALPHA);
        let mut leser = d.read_info().map_err(|_| kein_cape())?;
        // Vor dem Entpacken: Ein kleines PNG kann ein riesiges Bild behaupten.
        let (breite, hoehe) = leser.info().size();
        if !masse_erlaubt(breite, hoehe) {
            return Err(kein_cape());
        }
        let mut roh = vec![0; leser.output_buffer_size().ok_or_else(kein_cape)?];
        let bild = leser.next_frame(&mut roh).map_err(|_| kein_cape())?;
        roh.truncate(bild.buffer_size());
        let rgba = match bild.color_type {
            ColorType::Rgba => roh,
            ColorType::GrayscaleAlpha => roh
                .as_chunks::<2>()
                .0
                .iter()
                .flat_map(|p| [p[0], p[0], p[0], p[1]])
                .collect(),
            _ => return Err(kein_cape()),
        };
        if rgba.len() != breite as usize * hoehe as usize * 4 {
            return Err(kein_cape());
        }
        Ok(Self {
            breite,
            hoehe,
            rgba,
        })
    }

    /// Schlichtes PNG ohne alles, was in der Datei sonst noch stand
    pub fn png(&self) -> Vec<u8> {
        let mut raus = vec![];
        let mut e = Encoder::new(&mut raus, self.breite, self.hoehe);
        e.set_color(ColorType::Rgba);
        e.set_depth(BitDepth::Eight);
        let r = e
            .write_header()
            .and_then(|mut w| w.write_image_data(&self.rgba));
        r.expect("Maße und Puffer passen zusammen");
        raus
    }

    pub fn id(&self) -> String {
        let mut h = Sha256::new();
        h.update(self.breite.to_be_bytes());
        h.update(self.hoehe.to_be_bytes());
        h.update(&self.rgba);
        hex(&h.finalize())
    }
}

pub(crate) fn hex(b: &[u8]) -> String {
    b.iter().map(|b| format!("{b:02x}")).collect()
}

/// Bild-ID des Servers
pub fn bild_id_erlaubt(id: &str) -> bool {
    id.len() == 64 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// Breite und Höhe eines PNG, ohne es zu entpacken
pub(crate) fn masse(png: &[u8]) -> Option<(u32, u32)> {
    let leser = Decoder::new(Cursor::new(png)).read_info().ok()?;
    Some(leser.info().size())
}

/// Leere Vorlage: 1024 × 512, sichtbare Flächen eines Capes farbig
pub fn vorlage() -> Vec<u8> {
    const MASS: u32 = 16;
    let (breite, hoehe) = (64 * MASS, 32 * MASS);
    // Flächen in Einheiten des 64er-Capes: x, y, Breite, Höhe, Farbe
    const FLAECHEN: [([u32; 4], [u8; 4]); 8] = [
        // Elytra: oben, dann die beiden Flügelseiten
        ([24, 0, 20, 2], [150, 162, 178, 255]),
        ([22, 2, 24, 20], [196, 205, 216, 255]),
        // Cape: oben, unten, rechts, Außenseite, links, Innenseite
        ([1, 0, 10, 1], [120, 60, 66, 255]),
        ([11, 0, 10, 1], [120, 60, 66, 255]),
        ([0, 1, 1, 16], [150, 74, 82, 255]),
        ([1, 1, 10, 16], [214, 106, 116, 255]),
        ([11, 1, 1, 16], [150, 74, 82, 255]),
        ([12, 1, 10, 16], [176, 146, 150, 255]),
    ];
    let mut rgba = vec![0; (breite * hoehe * 4) as usize];
    for ([x, y, b, h], farbe) in FLAECHEN {
        for zeile in y * MASS..(y + h) * MASS {
            for spalte in x * MASS..(x + b) * MASS {
                let an = ((zeile * breite + spalte) * 4) as usize;
                let rand = zeile == y * MASS
                    || spalte == x * MASS
                    || zeile + 1 == (y + h) * MASS
                    || spalte + 1 == (x + b) * MASS;
                let farbe = if rand { [40, 40, 48, 255] } else { farbe };
                rgba[an..an + 4].copy_from_slice(&farbe);
            }
        }
    }
    Capebild {
        breite,
        hoehe,
        rgba,
    }
    .png()
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// Einfarbiges PNG beliebiger Art
    pub fn einfarbig(breite: u32, hoehe: u32, art: ColorType, pixel: &[u8]) -> Vec<u8> {
        let mut raus = vec![];
        let mut e = Encoder::new(&mut raus, breite, hoehe);
        e.set_color(art);
        e.set_depth(BitDepth::Eight);
        let daten = pixel.repeat((breite * hoehe) as usize);
        e.write_header().unwrap().write_image_data(&daten).unwrap();
        raus
    }

    #[test]
    fn id_haengt_nur_an_den_pixeln() {
        let rgb = Capebild::lesen(&einfarbig(64, 32, ColorType::Rgb, &[1, 2, 3])).unwrap();
        let rgba = Capebild::lesen(&einfarbig(64, 32, ColorType::Rgba, &[1, 2, 3, 255])).unwrap();
        assert_eq!(rgb.id(), rgba.id());
        let grau = Capebild::lesen(&einfarbig(64, 32, ColorType::Grayscale, &[9])).unwrap();
        assert_ne!(grau.id(), rgba.id());
        assert_eq!(Capebild::lesen(&grau.png()).unwrap().id(), grau.id());
        assert!(bild_id_erlaubt(&grau.id()));
    }

    #[test]
    fn falsche_bilder_abgelehnt() {
        for (b, h) in [(64, 64), (32, 16), (100, 50), (4096, 2048)] {
            let png = einfarbig(b, h, ColorType::Grayscale, &[0]);
            let f = Capebild::lesen(&png).err().unwrap();
            assert!(f.ist(Code::PasstNicht), "{b}x{h}");
        }
        let gut = einfarbig(64, 32, ColorType::Rgba, &[1, 2, 3, 4]);
        for ende in [0, 5, 20, 40, gut.len() / 2] {
            assert!(Capebild::lesen(&gut[..ende]).is_err(), "{ende}");
        }
        assert!(Capebild::lesen(b"<svg/>").is_err());
        let f = Capebild::lesen(&vec![0; HOECHSTENS + 1]).err().unwrap();
        assert!(f.ist(Code::ZuGross));
    }

    #[test]
    fn vorlage_ist_ein_cape() {
        assert_eq!(Capebild::lesen(&vorlage()).unwrap().breite, 1024);
    }
}
