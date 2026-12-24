//! NBT der Java-Edition. Lesen und Schreiben ist verlustfrei: Auch Unbekanntes, die Reihenfolge und ungültige
//! Zeichen bleiben Byte für Byte erhalten.

use flate2::read::{GzDecoder, ZlibDecoder};
use flate2::write::GzEncoder;
use std::io::{Read, Write};

/// Mehr Tiefe lässt auch das Spiel nicht zu.
const TIEFE: usize = 512;
/// Ein Wert kostet im Speicher weit mehr als sein eines Byte in der Datei.
const WERTE: usize = 1_000_000;

#[derive(Clone, Debug, PartialEq)]
pub enum Nbt {
    Byte(i8),
    Short(i16),
    Int(i32),
    Long(i64),
    Float([u8; 4]),
    Double([u8; 8]),
    /// Verändertes UTF-8 von Java; lesen mit [`Nbt::als_text`], bauen mit [`Nbt::text`].
    Text(Vec<u8>),
    /// Byte-, Int- oder Long-Feld (Art 7, 11, 12), roh.
    Feld(u8, Vec<u8>),
    Liste(u8, Vec<Nbt>),
    Verbund(Vec<(Vec<u8>, Nbt)>),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Kaputt(pub &'static str);

impl std::fmt::Display for Kaputt {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.0)
    }
}

type R<T> = Result<T, Kaputt>;

/// Liest gzip, zlib oder unverpackt; entpackt höchstens `hoechstens` Bytes. Der Name der Wurzel ist fast immer leer.
pub fn lesen(daten: &[u8], hoechstens: usize) -> R<(Vec<u8>, Nbt)> {
    let entpackt;
    let roh = match daten {
        [0x1f, 0x8b, ..] => {
            entpackt = begrenzt(GzDecoder::new(daten), hoechstens)?;
            &entpackt[..]
        }
        [0x78, ..] => {
            entpackt = begrenzt(ZlibDecoder::new(daten), hoechstens)?;
            &entpackt[..]
        }
        _ if daten.len() > hoechstens => return Err(Kaputt("zu groß")),
        _ => daten,
    };
    let mut l = Leser { roh, werte: WERTE };
    if l.byte()? != 10 {
        return Err(Kaputt("kein NBT"));
    }
    let name = l.zeichen()?;
    Ok((name, l.wert(10, 0)?))
}

fn begrenzt(quelle: impl Read, hoechstens: usize) -> R<Vec<u8>> {
    let mut raus = vec![];
    quelle
        .take(hoechstens as u64 + 1)
        .read_to_end(&mut raus)
        .map_err(|_| Kaputt("Verpackung beschädigt"))?;
    if raus.len() > hoechstens {
        return Err(Kaputt("zu groß"));
    }
    Ok(raus)
}

struct Leser<'a> {
    roh: &'a [u8],
    werte: usize,
}

impl<'a> Leser<'a> {
    fn nimm(&mut self, n: usize) -> R<&'a [u8]> {
        let (vorn, rest) = self.roh.split_at_checked(n).ok_or(Kaputt("zu kurz"))?;
        self.roh = rest;
        Ok(vorn)
    }
    fn fest<const N: usize>(&mut self) -> R<[u8; N]> {
        Ok(self.nimm(N)?.try_into().expect("Länge stimmt"))
    }
    fn byte(&mut self) -> R<u8> {
        Ok(self.fest::<1>()?[0])
    }
    fn zeichen(&mut self) -> R<Vec<u8>> {
        let n = u16::from_be_bytes(self.fest()?);
        Ok(self.nimm(n.into())?.to_vec())
    }
    fn anzahl(&mut self) -> R<usize> {
        usize::try_from(i32::from_be_bytes(self.fest()?)).map_err(|_| Kaputt("negative Länge"))
    }

    fn wert(&mut self, art: u8, tiefe: usize) -> R<Nbt> {
        if tiefe > TIEFE {
            return Err(Kaputt("zu tief"));
        }
        self.werte = self.werte.checked_sub(1).ok_or(Kaputt("zu viele Werte"))?;
        Ok(match art {
            1 => Nbt::Byte(self.byte()? as i8),
            2 => Nbt::Short(i16::from_be_bytes(self.fest()?)),
            3 => Nbt::Int(i32::from_be_bytes(self.fest()?)),
            4 => Nbt::Long(i64::from_be_bytes(self.fest()?)),
            5 => Nbt::Float(self.fest()?),
            6 => Nbt::Double(self.fest()?),
            8 => Nbt::Text(self.zeichen()?),
            7 | 11 | 12 => {
                let n = self
                    .anzahl()?
                    .checked_mul(feldbreite(art))
                    .ok_or(Kaputt("zu groß"))?;
                Nbt::Feld(art, self.nimm(n)?.to_vec())
            }
            9 => {
                let art = self.byte()?;
                let n = self.anzahl()?;
                if art == 0 && n > 0 {
                    return Err(Kaputt("Liste ohne Art"));
                }
                // Nie nach der behaupteten Länge reservieren.
                let mut werte = vec![];
                for _ in 0..n {
                    werte.push(self.wert(art, tiefe + 1)?);
                }
                Nbt::Liste(art, werte)
            }
            10 => {
                let mut felder = vec![];
                loop {
                    let art = self.byte()?;
                    if art == 0 {
                        break Nbt::Verbund(felder);
                    }
                    let name = self.zeichen()?;
                    felder.push((name, self.wert(art, tiefe + 1)?));
                }
            }
            _ => return Err(Kaputt("unbekannte Art")),
        })
    }
}

fn feldbreite(art: u8) -> usize {
    match art {
        11 => 4,
        12 => 8,
        _ => 1,
    }
}

/// Unverpackt, wie `servers.dat`.
pub fn schreiben(name: &[u8], wurzel: &Nbt) -> Vec<u8> {
    let mut raus = vec![wurzel.art()];
    zeichen_schreiben(name, &mut raus);
    wurzel.schreiben(&mut raus);
    raus
}

/// Mit gzip, wie `level.dat`.
pub fn schreiben_gz(name: &[u8], wurzel: &Nbt) -> Vec<u8> {
    let mut gz = GzEncoder::new(vec![], flate2::Compression::default());
    gz.write_all(&schreiben(name, wurzel))
        .and_then(|()| gz.finish())
        .expect("Schreiben in den Speicher geht immer")
}

fn zeichen_schreiben(zeichen: &[u8], raus: &mut Vec<u8>) {
    // Gelesenes passt immer, Eigenes begrenzt `Nbt::text`.
    raus.extend((zeichen.len() as u16).to_be_bytes());
    raus.extend(zeichen);
}

impl Nbt {
    pub fn text(text: &str) -> Self {
        let mut raus = vec![];
        for c in text.chars() {
            let mut stueck = vec![];
            for e in c.encode_utf16(&mut [0; 2]) {
                match *e {
                    e @ 1..0x80 => stueck.push(e as u8),
                    e @ (0 | 0x80..0x800) => {
                        stueck.extend([0xc0 | (e >> 6) as u8, 0x80 | (e & 63) as u8])
                    }
                    e => stueck.extend([
                        0xe0 | (e >> 12) as u8,
                        0x80 | (e >> 6 & 63) as u8,
                        0x80 | (e & 63) as u8,
                    ]),
                }
            }
            if raus.len() + stueck.len() > u16::MAX.into() {
                break;
            }
            raus.extend(stueck);
        }
        Self::Text(raus)
    }

    /// Ungültiges wird zum Ersatzzeichen.
    pub fn als_text(&self) -> Option<String> {
        let Self::Text(b) = self else { return None };
        let mut einheiten = vec![];
        let mut i = 0;
        while i < b.len() {
            let folge = |n: usize| {
                b.get(i + n)
                    .filter(|b| **b & 0xc0 == 0x80)
                    .map(|b| u16::from(b & 63))
            };
            let vorn = u16::from(b[i]);
            let (e, n) = match (vorn, folge(1), folge(2)) {
                (0..0x80, ..) => (vorn, 1),
                (0xc0..0xe0, Some(x), _) => ((vorn & 31) << 6 | x, 2),
                (0xe0..0xf0, Some(x), Some(y)) => ((vorn & 15) << 12 | x << 6 | y, 3),
                _ => (0xfffd, 1),
            };
            einheiten.push(e);
            i += n;
        }
        Some(String::from_utf16_lossy(&einheiten))
    }

    pub fn ganz(&self) -> Option<i64> {
        match *self {
            Self::Byte(z) => Some(z.into()),
            Self::Short(z) => Some(z.into()),
            Self::Int(z) => Some(z.into()),
            Self::Long(z) => Some(z),
            _ => None,
        }
    }

    pub fn feld(&self, name: &str) -> Option<&Nbt> {
        let Self::Verbund(f) = self else { return None };
        // Bei doppelten Namen gilt wie im Spiel der letzte.
        f.iter().rfind(|(n, _)| n == name.as_bytes()).map(|f| &f.1)
    }

    pub fn feld_mut(&mut self, name: &str) -> Option<&mut Nbt> {
        let Self::Verbund(f) = self else { return None };
        f.iter_mut()
            .rfind(|(n, _)| n == name.as_bytes())
            .map(|f| &mut f.1)
    }

    /// Setzt oder entfernt ein Feld; ohne Wirkung, wenn dies kein Verbund ist.
    pub fn setzen(&mut self, name: &str, wert: Option<Nbt>) {
        if let (Some(alt), Some(neu)) = (self.feld_mut(name), &wert) {
            *alt = neu.clone();
        } else if let Self::Verbund(f) = self {
            f.retain(|(n, _)| n != name.as_bytes());
            f.extend(wert.map(|w| (name.into(), w)));
        }
    }

    fn art(&self) -> u8 {
        match self {
            Self::Byte(_) => 1,
            Self::Short(_) => 2,
            Self::Int(_) => 3,
            Self::Long(_) => 4,
            Self::Float(_) => 5,
            Self::Double(_) => 6,
            Self::Text(_) => 8,
            Self::Feld(art, _) => *art,
            Self::Liste(..) => 9,
            Self::Verbund(_) => 10,
        }
    }

    fn schreiben(&self, raus: &mut Vec<u8>) {
        match self {
            Self::Byte(z) => raus.push(*z as u8),
            Self::Short(z) => raus.extend(z.to_be_bytes()),
            Self::Int(z) => raus.extend(z.to_be_bytes()),
            Self::Long(z) => raus.extend(z.to_be_bytes()),
            Self::Float(b) => raus.extend(b),
            Self::Double(b) => raus.extend(b),
            Self::Text(t) => zeichen_schreiben(t, raus),
            Self::Feld(art, b) => {
                raus.extend(((b.len() / feldbreite(*art)) as i32).to_be_bytes());
                raus.extend(b);
            }
            Self::Liste(art, werte) => {
                raus.push(*art);
                raus.extend((werte.len() as i32).to_be_bytes());
                werte.iter().for_each(|w| w.schreiben(raus));
            }
            Self::Verbund(felder) => {
                for (name, wert) in felder {
                    raus.push(wert.art());
                    zeichen_schreiben(name, raus);
                    wert.schreiben(raus);
                }
                raus.push(0);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MAX: usize = 1 << 20;

    fn wurzel(inhalt: &[u8]) -> Vec<u8> {
        [&[10, 0, 0], inhalt, &[0]].concat()
    }

    /// Jede Art, doppelte Namen, leere Listen mit Art, ungültige Zeichen, NaN.
    fn bunt() -> Vec<u8> {
        let mut b = vec![];
        b.extend(
            b"\x01\0\x01a\xff\x02\0\x01b\x80\0\x03\0\x01c\0\0\0\x07\x04\0\x01d\0\0\0\0\0\0\0\x09",
        );
        b.extend(b"\x05\0\x01e\x7f\xa0\0\x01\x06\0\x01f\x7f\xf0\0\0\0\0\0\x01");
        b.extend(b"\x07\0\x01g\0\0\0\x02xy\x08\0\x01h\0\x04\xff\xed\xa0\x80");
        b.extend(b"\x09\0\x01i\x01\0\0\0\0\x09\0\x01i\0\0\0\0\0\x0b\0\0\0\0\0\x01\0\0\0\x05");
        b.extend(b"\x0c\0\x01l\0\0\0\x01\0\0\0\0\0\0\0\x06\x0a\0\x01m\x01\0\0\x01\0");
        wurzel(&b)
    }

    #[test]
    fn verlustfrei_in_allen_verpackungen() {
        let roh = bunt();
        let (name, w) = lesen(&roh, MAX).unwrap();
        assert_eq!(schreiben(&name, &w), roh);
        assert_eq!(lesen(&schreiben_gz(&name, &w), MAX).unwrap().1, w);
        let mut z = flate2::write::ZlibEncoder::new(vec![], flate2::Compression::best());
        z.write_all(&roh).unwrap();
        assert_eq!(lesen(&z.finish().unwrap(), MAX).unwrap().1, w);
        assert_eq!(w.feld("c").and_then(Nbt::ganz), Some(7));
        assert_eq!(w.feld("i"), Some(&Nbt::Liste(0, vec![])));
    }

    #[test]
    fn text_hin_und_zurueck() {
        for t in ["", "abc", "Größe €", "a\0b", "🍕 Welt"] {
            assert_eq!(Nbt::text(t).als_text().unwrap(), t);
        }
        assert_eq!(
            Nbt::text("\0🍕"),
            Nbt::Text(b"\xc0\x80\xed\xa0\xbc\xed\xbd\x95".into())
        );
        let Nbt::Text(lang) = Nbt::text(&"🍕".repeat(20_000)) else {
            unreachable!()
        };
        assert!(lang.len() <= 65_535 && lang.len() % 6 == 0);
    }

    #[test]
    fn setzen_und_entfernen() {
        let mut w = lesen(&bunt(), MAX).unwrap().1;
        w.setzen("c", Some(Nbt::Byte(1)));
        w.setzen("neu", Some(Nbt::text("x")));
        w.setzen("i", None);
        assert_eq!(w.feld("c"), Some(&Nbt::Byte(1)));
        assert_eq!(w.feld("neu").unwrap().als_text().unwrap(), "x");
        assert!(w.feld("i").is_none() && w.feld("m").is_some());
    }

    #[test]
    fn jeder_abgeschnittene_anfang_ist_ein_fehler() {
        let roh = bunt();
        for n in 0..roh.len() {
            assert!(lesen(&roh[..n], MAX).is_err(), "{n}");
        }
        let gz = schreiben_gz(b"", &lesen(&roh, MAX).unwrap().1);
        for n in 0..gz.len() {
            assert!(lesen(&gz[..n], MAX).is_err(), "{n}");
        }
    }

    #[test]
    fn jedes_verfaelschte_byte_bleibt_harmlos() {
        let roh = bunt();
        for i in 0..roh.len() {
            for b in 0..=255 {
                let mut x = roh.clone();
                x[i] = b;
                if let Ok((n, w)) = lesen(&x, MAX) {
                    let _ = schreiben(&n, &w);
                }
            }
        }
    }

    #[test]
    fn boese_eingaben() {
        let riesig = |art: u8| wurzel(&[&[art, 0, 0][..], &[0x7f, 0xff, 0xff, 0xff]].concat());
        for b in [
            riesig(7),
            riesig(11),
            riesig(12),
            wurzel(b"\x09\0\0\0\x7f\xff\xff\xff"),
            wurzel(b"\x09\0\0\x0a\x7f\xff\xff\xff"),
            wurzel(b"\x07\0\0\xff\xff\xff\xff"),
            wurzel(b"\x0d\0\0"),
            b"<html>".to_vec(),
            vec![],
        ] {
            assert!(lesen(&b, MAX).is_err(), "{b:?}");
        }
        let verschachtelt = |n: usize| [b"\x0a\0\0".repeat(n), vec![0; n]].concat();
        assert!(lesen(&verschachtelt(512), MAX).is_ok());
        assert_eq!(lesen(&verschachtelt(514), MAX), Err(Kaputt("zu tief")));
        assert!(lesen(&verschachtelt(200_000), MAX).is_err());
        // 40 MB Nullen als Verpackung von wenigen KB
        let bombe = schreiben_gz(
            b"",
            &Nbt::Verbund(vec![(vec![], Nbt::Feld(7, vec![0; 40 << 20]))]),
        );
        assert!(bombe.len() < 100_000);
        assert_eq!(lesen(&bombe, MAX), Err(Kaputt("zu groß")));
        let viele = schreiben(
            b"",
            &Nbt::Verbund(vec![(vec![], Nbt::Liste(1, vec![Nbt::Byte(0); WERTE]))]),
        );
        assert_eq!(lesen(&viele, 64 << 20), Err(Kaputt("zu viele Werte")));
    }
}
