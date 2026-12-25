//! H.264, wie Kodierer es liefern (Startcodes), in die Form für MP4 (Längen) bringen.

use crate::strom::Bildformat;

/// Einheiten zwischen den Startcodes `00 00 01` und `00 00 00 01`
pub fn einheiten(strom: &[u8]) -> Vec<&[u8]> {
    let mut raus = vec![];
    let mut ab = None;
    let mut i = 0;
    while i + 3 <= strom.len() {
        if strom[i..i + 3] == [0, 0, 1] {
            if let Some(a) = ab {
                raus.push(ohne_nullen(&strom[a..i]));
            }
            ab = Some(i + 3);
            i += 3;
        } else {
            i += 1;
        }
    }
    if let Some(a) = ab {
        raus.push(ohne_nullen(&strom[a..]));
    }
    raus.retain(|n| !n.is_empty());
    raus
}

/// Nullen am Ende gehören zum nächsten Startcode oder sind Füllung.
fn ohne_nullen(n: &[u8]) -> &[u8] {
    let ende = n.iter().rposition(|b| *b != 0).map_or(0, |p| p + 1);
    &n[..ende]
}

const TEILBILD: u8 = 1;
const SCHLUESSELBILD: u8 = 5;
const SPS: u8 = 7;
const PPS: u8 = 8;
const TRENNER: u8 = 9;

fn art(n: &[u8]) -> u8 {
    n[0] & 0x1f
}

#[derive(Debug, Default, PartialEq)]
pub struct Zerlegt {
    /// SPS und PPS, falls sie dabei waren
    pub format: Option<(Vec<u8>, Vec<u8>)>,
    /// Einheiten mit je vier Byte Länge davor; leer, wenn kein Bild dabei war
    pub bild: Vec<u8>,
    pub schluessel: bool,
}

/// `strom` ist ein Bild, wie es der Kodierer ausgibt.
pub fn zerlegen(strom: &[u8]) -> Zerlegt {
    let mut z = Zerlegt::default();
    let (mut sps, mut pps, mut etwas) = (None, None, false);
    for n in einheiten(strom) {
        match art(n) {
            SPS => sps = Some(n.to_vec()),
            PPS => pps = Some(n.to_vec()),
            TRENNER => {}
            a => {
                etwas |= (TEILBILD..=SCHLUESSELBILD).contains(&a);
                z.schluessel |= a == SCHLUESSELBILD;
                z.bild.extend((n.len() as u32).to_be_bytes());
                z.bild.extend(n);
            }
        }
    }
    if !etwas {
        z.bild.clear();
    }
    z.format = sps.zip(pps);
    z
}

/// Für Kodierer, die schon mit Längen (vier Byte) statt Startcodes liefern: Ist ein Schlüsselbild dabei?
#[cfg(any(test, target_os = "macos"))]
pub fn schluessel_mit_laengen(mut b: &[u8]) -> bool {
    while let Some((laenge, rest)) = b.split_first_chunk::<4>() {
        let laenge = u32::from_be_bytes(*laenge) as usize;
        match rest.get(..laenge) {
            Some(n) if !n.is_empty() && art(n) == SCHLUESSELBILD => return true,
            Some(_) => b = &rest[laenge..],
            None => return false,
        }
    }
    false
}

/// `avcC` für die Datei. `None`: Das ist keine brauchbare SPS.
pub fn avcc(f: &Bildformat) -> Option<Vec<u8>> {
    let &[_, profil, vertraeglich, stufe, ..] = &f.sps[..] else {
        return None;
    };
    let mut b = vec![1, profil, vertraeglich, stufe, 0xff, 0xe1];
    b.extend(u16::try_from(f.sps.len()).ok()?.to_be_bytes());
    b.extend(&f.sps);
    b.push(1);
    b.extend(u16::try_from(f.pps.len()).ok()?.to_be_bytes());
    b.extend(&f.pps);
    // Die hohen Profile nennen noch Farbformat (4:2:0) und Bittiefe (8).
    if [100, 110, 122, 144].contains(&profil) {
        b.extend([0xfd, 0xf8, 0xf8, 0]);
    }
    Some(b)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zerlegt_ein_schluesselbild() {
        let strom = [
            &[0, 0, 0, 1, 0x09, 0x10][..],
            &[0, 0, 0, 1, 0x67, 1, 2, 3],
            &[0, 0, 1, 0x68, 4],
            &[0, 0, 1, 0x65, 9, 0, 0, 3, 1],
            &[0, 0, 0, 1, 0x65, 8, 0, 0],
        ]
        .concat();
        let z = zerlegen(&strom);
        assert_eq!(z.format, Some((vec![0x67, 1, 2, 3], vec![0x68, 4])));
        assert!(z.schluessel);
        let soll = [
            &[0, 0, 0, 6, 0x65, 9, 0, 0, 3, 1][..],
            &[0, 0, 0, 2, 0x65, 8],
        ]
        .concat();
        assert_eq!(z.bild, soll);
        assert!(schluessel_mit_laengen(&soll) && !schluessel_mit_laengen(&soll[..9]));
        assert!(!schluessel_mit_laengen(&[0, 0, 0, 0, 0, 0, 0, 1, 0x41]));
    }

    #[test]
    fn ohne_bild_kein_paket() {
        assert_eq!(zerlegen(&[]), Zerlegt::default());
        assert_eq!(zerlegen(&[0, 0, 1]), Zerlegt::default());
        assert_eq!(zerlegen(&[1, 2, 3, 4]), Zerlegt::default());
        // Nur eine Zusatzangabe (SEI)
        assert!(zerlegen(&[0, 0, 1, 6, 5]).bild.is_empty());
        let z = zerlegen(&[0, 0, 1, 0x41, 5]);
        assert!(!z.schluessel && !z.bild.is_empty());
    }

    #[test]
    fn beschreibung() {
        let f = |profil| Bildformat {
            breite: 1,
            hoehe: 1,
            sps: vec![0x67, profil, 0, 31, 7],
            pps: vec![0x68, 1],
        };
        let b = avcc(&f(66)).unwrap();
        assert_eq!(
            b,
            [1, 66, 0, 31, 255, 225, 0, 5, 0x67, 66, 0, 31, 7, 1, 0, 2, 0x68, 1]
        );
        assert_eq!(avcc(&f(100)).unwrap().len(), b.len() + 4);
        let kurz = Bildformat {
            sps: vec![0x67],
            ..f(66)
        };
        assert_eq!(avcc(&kurz), None);
    }
}
