//! Liest nur das Verzeichnis. Die Datei kann von jedem stammen: Jede Länge wird geprüft, Unsinn ergibt `None`.

use super::{Art, Film, Ort, Probe, Spur};
use std::io::{self, Read, Seek, SeekFrom};

/// Größer ist das Verzeichnis auch bei Stunden an Video nicht.
const VERZEICHNIS: u64 = 64 << 20;
const PROBEN: usize = 5_000_000;

/// `Ok(None)`: kein MP4 oder eines, mit dem wir nichts anfangen können (etwa in Stücken aufgezeichnet)
pub fn lesen(q: &mut (impl Read + Seek)) -> io::Result<Option<Film>> {
    let ende = q.seek(SeekFrom::End(0))?;
    let mut ort = 0;
    while ort + 8 <= ende {
        q.seek(SeekFrom::Start(ort))?;
        let mut kopf = [0; 16];
        q.read_exact(&mut kopf[..8])?;
        let mut laenge = u64::from(u32::from_be_bytes([kopf[0], kopf[1], kopf[2], kopf[3]]));
        let mut vorn = 8;
        if laenge == 1 && ort + 16 <= ende {
            q.read_exact(&mut kopf[8..])?;
            laenge = u64::from_be_bytes(std::array::from_fn(|i| kopf[8 + i]));
            vorn = 16;
        } else if laenge == 0 {
            laenge = ende - ort;
        }
        if laenge < vorn || laenge > ende - ort {
            return Ok(None);
        }
        if &kopf[4..8] == b"moov" {
            if laenge > VERZEICHNIS {
                return Ok(None);
            }
            let mut b = vec![0; (laenge - vorn) as usize];
            q.read_exact(&mut b)?;
            return Ok(moov(&b, ende));
        }
        ort += laenge;
    }
    Ok(None)
}

/// Zerlegt in Kästen. Bricht bei der ersten unmöglichen Länge ab.
fn kaesten(mut b: &[u8]) -> Vec<([u8; 4], &[u8], &[u8])> {
    let mut raus = vec![];
    while let Some(kopf) = b.get(..8) {
        let laenge = u32::from_be_bytes([kopf[0], kopf[1], kopf[2], kopf[3]]) as usize;
        let art = [kopf[4], kopf[5], kopf[6], kopf[7]];
        let Some(ganz) = b.get(..laenge).filter(|_| laenge >= 8) else {
            break;
        };
        raus.push((art, &ganz[8..], ganz));
        b = &b[laenge..];
    }
    raus
}

fn finden<'a>(b: &'a [u8], weg: &[&[u8; 4]]) -> Option<&'a [u8]> {
    weg.iter().try_fold(b, |b, art| {
        let k = kaesten(b).into_iter().find(|k| k.0 == **art)?;
        Some(k.1)
    })
}

fn u32_an(b: &[u8], ort: usize) -> Option<u32> {
    let z = b.get(ort..ort.checked_add(4)?)?;
    Some(u32::from_be_bytes([z[0], z[1], z[2], z[3]]))
}

fn u64_an(b: &[u8], ort: usize) -> Option<u64> {
    Some(u64::from(u32_an(b, ort)?) << 32 | u64::from(u32_an(b, ort + 4)?))
}

/// Tabelle hinter Version und Anzahl, je `breite` Zahlen
fn tabelle(b: &[u8], breite: usize) -> Option<Vec<Vec<u32>>> {
    let anzahl = u32_an(b, 4)? as usize;
    let da = b.get(8..)?;
    if anzahl > da.len() / (4 * breite) {
        return None;
    }
    let zeilen = da.chunks_exact(4 * breite).take(anzahl);
    Some(
        zeilen
            .map(|z| (0..breite).filter_map(|i| u32_an(z, i * 4)).collect())
            .collect(),
    )
}

fn moov(b: &[u8], ende: u64) -> Option<Film> {
    let alle = kaesten(b);
    // In Stücken aufgezeichnet: Die Proben stehen woanders.
    if alle.iter().any(|k| &k.0 == b"mvex") {
        return None;
    }
    let spuren = alle.iter().filter(|k| &k.0 == b"trak");
    let spuren: Vec<_> = spuren.filter_map(|k| trak(k.1, ende)).collect();
    let film = Film { spuren };
    film.bild()?;
    Some(film)
}

fn trak(b: &[u8], ende: u64) -> Option<Spur> {
    let tkhd = finden(b, &[b"tkhd"])?;
    let mdhd = finden(b, &[b"mdia", b"mdhd"])?;
    let hdlr = finden(b, &[b"mdia", b"hdlr"])?;
    let stbl = finden(b, &[b"mdia", b"minf", b"stbl"])?;
    let zeitmass = u32_an(mdhd, if *mdhd.first()? == 1 { 20 } else { 12 })?;
    if zeitmass == 0 {
        return None;
    }
    let art = match hdlr.get(8..12)? {
        b"vide" => {
            let n = tkhd.len().checked_sub(8)?;
            let (breite, hoehe) = (u32_an(tkhd, n)? >> 16, u32_an(tkhd, n + 4)? >> 16);
            Art::Bild { breite, hoehe }
        }
        b"soun" => Art::Ton,
        _ => return None,
    };
    let proben = proben(stbl, ende)?;
    let name = hdlr.get(24..)?.split(|b| *b == 0).next()?;
    Some(Spur {
        art,
        zeitmass,
        stsd: kaesten(stbl).iter().find(|k| &k.0 == b"stsd")?.2.to_vec(),
        name: String::from_utf8_lossy(name).into_owned(),
        an: tkhd.get(3)? & 1 == 1,
        beginn: finden(b, &[b"edts", b"elst"]).and_then(beginn).unwrap_or(0),
        proben,
    })
}

/// Der erste Eintrag, der nicht „warten“ heißt
fn beginn(elst: &[u8]) -> Option<u64> {
    let lang = *elst.first()? == 1;
    let anzahl = u32_an(elst, 4)?.min(16) as usize;
    (0..anzahl).find_map(|i| {
        let zeit = match lang {
            true => u64_an(elst, 8 + i * 20 + 8)? as i64,
            false => i64::from(u32_an(elst, 8 + i * 12 + 4)? as i32),
        };
        u64::try_from(zeit).ok()
    })
}

fn proben(stbl: &[u8], ende: u64) -> Option<Vec<Probe>> {
    let teil = |art| finden(stbl, &[art]);
    let stsz = teil(b"stsz")?;
    let (gleich, anzahl) = (u32_an(stsz, 4)?, u32_an(stsz, 8)? as usize);
    if anzahl > PROBEN || (gleich == 0 && anzahl > stsz.len() / 4) {
        return None;
    }
    let mut dauern = laeufe(tabelle(teil(b"stts")?, 2)?);
    let mut versatz = match teil(b"ctts") {
        Some(b) => Some(laeufe(tabelle(b, 2)?)),
        None => None,
    };
    let schluessel = match teil(b"stss") {
        Some(b) => Some(tabelle(b, 1)?),
        None => None,
    };
    let orte: Vec<u64> = match (teil(b"co64"), teil(b"stco")) {
        (Some(b), _) => {
            let z = tabelle(b, 2)?;
            z.iter()
                .map(|z| u64::from(z[0]) << 32 | u64::from(z[1]))
                .collect()
        }
        (_, Some(b)) => tabelle(b, 1)?.iter().map(|z| u64::from(z[0])).collect(),
        _ => return None,
    };
    let stsc = tabelle(teil(b"stsc")?, 3)?;
    let mut raus = Vec::with_capacity(anzahl);
    let mut zeile = 0;
    for (i, ort) in orte.iter().enumerate() {
        while stsc.get(zeile + 1).is_some_and(|z| z[0] as usize <= i + 1) {
            zeile += 1;
        }
        let mut ort = *ort;
        for _ in 0..stsc.get(zeile)?[1] {
            let n = raus.len();
            if n == anzahl {
                break;
            }
            let groesse = match gleich {
                0 => u32_an(stsz, 12 + n * 4)?,
                g => g,
            };
            let danach = ort.checked_add(u64::from(groesse))?;
            if danach > ende {
                return None;
            }
            raus.push(Probe {
                ort: Ort::Datei(ort),
                groesse,
                dauer: dauern.next()?,
                versatz: match &mut versatz {
                    Some(v) => v.next()? as i32,
                    None => 0,
                },
                schluessel: schluessel.is_none(),
            });
            ort = danach;
        }
    }
    for n in schluessel.into_iter().flatten() {
        raus.get_mut((n[0] as usize).checked_sub(1)?)?.schluessel = true;
    }
    (raus.len() == anzahl).then_some(raus)
}

fn laeufe(t: Vec<Vec<u32>>) -> impl Iterator<Item = u32> {
    t.into_iter()
        .flat_map(|z| std::iter::repeat_n(z[1], z[0] as usize))
}
