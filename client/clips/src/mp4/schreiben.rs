use super::{Art, Film, Ort, Probe, Spur};
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom, Write};

/// Zeitmaß des ganzen Films
const MASS: u64 = 1000;
/// So viel von einer Spur liegt am Stück in der Datei.
const STUECK: f64 = 0.5;
/// Sekunden zwischen 1904 (Nullpunkt in MP4) und 1970
const SEIT_1904: u64 = 2_082_844_800;
const MATRIX: [u32; 9] = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x4000_0000];

pub(super) fn kasten(art: &[u8; 4], inhalt: &[u8]) -> Vec<u8> {
    let mut b = Vec::with_capacity(inhalt.len() + 8);
    b.extend((inhalt.len() as u32 + 8).to_be_bytes());
    b.extend(art);
    b.extend(inhalt);
    b
}

/// Kasten mit Version und Schaltern
fn voll(art: &[u8; 4], version: u8, schalter: u32, inhalt: &[u8]) -> Vec<u8> {
    let kopf = u32::from(version) << 24 | schalter;
    kasten(art, &[&kopf.to_be_bytes()[..], inhalt].concat())
}

fn zahlen(z: &[u32]) -> Vec<u8> {
    z.iter().flat_map(|z| z.to_be_bytes()).collect()
}

fn lang(z: &[u64]) -> Vec<u8> {
    z.iter().flat_map(|z| z.to_be_bytes()).collect()
}

/// Ein Stück einer Spur, das zusammenhängend in der Datei liegt
struct Stueck {
    spur: usize,
    ab: usize,
    bis: usize,
    zeit: f64,
}

fn stuecke(film: &Film) -> Vec<Stueck> {
    let mut raus = vec![];
    for (spur, s) in film.spuren.iter().enumerate() {
        let (mut ab, mut beginn, mut t) = (0, 0.0, 0u64);
        for (i, p) in s.proben.iter().enumerate() {
            let zeit = t as f64 / f64::from(s.zeitmass);
            if i > ab && zeit - beginn >= STUECK {
                raus.push(Stueck {
                    spur,
                    ab,
                    bis: i,
                    zeit: beginn,
                });
                (ab, beginn) = (i, zeit);
            }
            t += u64::from(p.dauer);
        }
        if ab < s.proben.len() {
            let bis = s.proben.len();
            raus.push(Stueck {
                spur,
                ab,
                bis,
                zeit: beginn,
            });
        }
    }
    raus.sort_by(|a, b| a.zeit.total_cmp(&b.zeit).then(a.spur.cmp(&b.spur)));
    raus
}

/// Gleiche Werte hintereinander zusammenfassen: (Anzahl, Wert)
fn laeufe(werte: impl Iterator<Item = u32>) -> Vec<u32> {
    let mut raus: Vec<u32> = vec![];
    for w in werte {
        match raus[..] {
            [.., _, letzter] if letzter == w => {
                let n = raus.len() - 2;
                raus[n] += 1;
            }
            _ => raus.extend([1, w]),
        }
    }
    raus
}

fn mit_anzahl(je: usize, werte: &[u32]) -> Vec<u8> {
    zahlen(&[&[(werte.len() / je) as u32], werte].concat())
}

fn stbl(s: &Spur, eigene: &[&Stueck], orte: &[u64]) -> Vec<u8> {
    let p = &s.proben;
    let mut b = s.stsd.clone();
    let stts = laeufe(p.iter().map(|p| p.dauer));
    b.extend(voll(b"stts", 0, 0, &mit_anzahl(2, &stts)));
    if p.iter().any(|p| p.versatz != 0) {
        let ctts = laeufe(p.iter().map(|p| p.versatz as u32));
        b.extend(voll(b"ctts", 1, 0, &mit_anzahl(2, &ctts)));
    }
    if p.iter().any(|p| !p.schluessel) {
        let nummern = p.iter().zip(1..).filter(|(p, _)| p.schluessel);
        let nummern: Vec<u32> = nummern.map(|(_, n)| n).collect();
        b.extend(voll(b"stss", 0, 0, &mit_anzahl(1, &nummern)));
    }
    let mut stsc: Vec<u32> = vec![];
    for (c, n) in eigene.iter().zip(1..) {
        let menge = (c.bis - c.ab) as u32;
        if stsc.len() < 3 || stsc[stsc.len() - 2] != menge {
            stsc.extend([n, menge, 1]);
        }
    }
    b.extend(voll(b"stsc", 0, 0, &mit_anzahl(3, &stsc)));
    let mut stsz = vec![0, p.len() as u32];
    stsz.extend(p.iter().map(|p| p.groesse));
    b.extend(voll(b"stsz", 0, 0, &zahlen(&stsz)));
    let anzahl = zahlen(&[orte.len() as u32]);
    b.extend(voll(b"co64", 0, 0, &[anzahl, lang(orte)].concat()));
    kasten(b"stbl", &b)
}

fn trak(s: &Spur, nummer: u32, jetzt: u64, stbl: &[u8]) -> Vec<u8> {
    let ganz: u64 = s.proben.iter().map(|p| u64::from(p.dauer)).sum();
    let sichtbar = ganz.saturating_sub(s.beginn);
    let im_film = sichtbar * MASS / u64::from(s.zeitmass);
    let (breite, hoehe, laut) = match s.art {
        Art::Bild { breite, hoehe } => (breite, hoehe, 0),
        Art::Ton => (0, 0, 0x100),
    };
    let mut tkhd = lang(&[jetzt, jetzt]);
    tkhd.extend(zahlen(&[nummer, 0]));
    tkhd.extend(lang(&[im_film, 0]));
    // Tonspuren bilden eine Gruppe, aus der eine gespielt wird.
    let gruppe = u32::from(s.art == Art::Ton);
    tkhd.extend(zahlen(&[gruppe, laut << 16]));
    tkhd.extend(zahlen(&MATRIX));
    tkhd.extend(zahlen(&[breite << 16, hoehe << 16]));
    let mut b = voll(b"tkhd", 1, if s.an { 3 } else { 2 }, &tkhd);

    let mut elst = zahlen(&[1]);
    elst.extend(lang(&[im_film, s.beginn]));
    elst.extend(zahlen(&[0x10000]));
    b.extend(kasten(b"edts", &voll(b"elst", 1, 0, &elst)));

    let mut mdhd = lang(&[jetzt, jetzt]);
    mdhd.extend(zahlen(&[s.zeitmass]));
    mdhd.extend(lang(&[ganz]));
    // Sprache „und“ (unbestimmt)
    mdhd.extend(zahlen(&[0x55c4 << 16]));
    let mut mdia = voll(b"mdhd", 1, 0, &mdhd);
    let (art, kopf) = match s.art {
        Art::Bild { .. } => (*b"vide", voll(b"vmhd", 0, 1, &[0; 8])),
        Art::Ton => (*b"soun", voll(b"smhd", 0, 0, &[0; 4])),
    };
    let mut hdlr = [&[0; 4][..], &art, &[0; 12]].concat();
    hdlr.extend(s.name.bytes().filter(|b| *b != 0));
    hdlr.push(0);
    mdia.extend(voll(b"hdlr", 0, 0, &hdlr));
    let hier = voll(
        b"dref",
        0,
        0,
        &[zahlen(&[1]), voll(b"url ", 0, 1, &[])].concat(),
    );
    let minf = [&kopf[..], &kasten(b"dinf", &hier), stbl].concat();
    mdia.extend(kasten(b"minf", &minf));
    b.extend(kasten(b"mdia", &mdia));
    kasten(b"trak", &b)
}

fn moov(film: &Film, stuecke: &[Stueck], daten_ab: u64, jetzt: u64) -> Vec<u8> {
    let mut orte = vec![vec![]; film.spuren.len()];
    let mut ort = daten_ab;
    for c in stuecke {
        orte[c.spur].push(ort);
        let proben = &film.spuren[c.spur].proben[c.ab..c.bis];
        ort += proben.iter().map(|p| u64::from(p.groesse)).sum::<u64>();
    }
    let mut mvhd = lang(&[jetzt, jetzt]);
    mvhd.extend(zahlen(&[MASS as u32]));
    mvhd.extend(lang(&[(film.dauer() * MASS as f64) as u64]));
    mvhd.extend(zahlen(&[0x10000, 0x0100_0000, 0, 0]));
    mvhd.extend(zahlen(&MATRIX));
    mvhd.extend(zahlen(&[0; 6]));
    mvhd.extend(zahlen(&[film.spuren.len() as u32 + 1]));
    let mut b = voll(b"mvhd", 1, 0, &mvhd);
    for (i, s) in film.spuren.iter().enumerate() {
        let eigene: Vec<_> = stuecke.iter().filter(|c| c.spur == i).collect();
        b.extend(trak(s, i as u32 + 1, jetzt, &stbl(s, &eigene, &orte[i])));
    }
    kasten(b"moov", &b)
}

/// Schreibt den Film. Das Verzeichnis steht vorn, damit die Wiedergabe sofort beginnt. `quelle` wird nur für
/// [`Ort::Datei`] gebraucht, `gibt_frei` nach jedem Stück gefragt: `false` bricht ab.
pub fn schreiben(
    film: &Film,
    mut quelle: Option<&mut File>,
    ziel: &mut impl Write,
    unix: u64,
    gibt_frei: &dyn Fn() -> bool,
) -> io::Result<()> {
    let ftyp = kasten(b"ftyp", b"isom\0\0\x02\0isomiso2avc1mp41");
    let stuecke = stuecke(film);
    let jetzt = unix + SEIT_1904;
    let laenge = moov(film, &stuecke, 0, jetzt).len();
    let daten_ab = (ftyp.len() + laenge + 16) as u64;
    ziel.write_all(&ftyp)?;
    ziel.write_all(&moov(film, &stuecke, daten_ab, jetzt))?;
    let alle = film.spuren.iter().flat_map(|s| &s.proben);
    let menge: u64 = alle.map(|p| u64::from(p.groesse)).sum();
    ziel.write_all(&[&zahlen(&[1])[..], b"mdat", &lang(&[menge + 16])].concat())?;
    let mut puffer = vec![];
    for c in &stuecke {
        if !gibt_frei() {
            return Err(io::ErrorKind::Interrupted.into());
        }
        for p in &film.spuren[c.spur].proben[c.ab..c.bis] {
            probe(p, quelle.as_deref_mut(), &mut puffer, ziel)?;
        }
    }
    Ok(())
}

fn probe(
    p: &Probe,
    quelle: Option<&mut File>,
    puffer: &mut Vec<u8>,
    ziel: &mut impl Write,
) -> io::Result<()> {
    match (&p.ort, quelle) {
        (Ort::Speicher(d), _) if d.len() == p.groesse as usize => ziel.write_all(d),
        (Ort::Datei(ab), Some(q)) => {
            puffer.resize(p.groesse as usize, 0);
            q.seek(SeekFrom::Start(*ab))?;
            q.read_exact(puffer)?;
            ziel.write_all(puffer)
        }
        _ => Err(io::ErrorKind::InvalidInput.into()),
    }
}
