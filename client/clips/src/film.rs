//! Vom Ausschnitt des Rings zum Film und vom Film zum geschnittenen Film.

use crate::h264::avcc;
use crate::mp4::{Art, Film, Ort, Probe, Spur};
use crate::ring::{Ausschnitt, Ton};
use crate::strom::{Bildformat, Paket, Tonformat, Tonspur, Zeit, SEKUNDE};

const BILDMASS: u32 = 90_000;
/// Werte je AAC-Block
const AAC: u32 = 1024;

fn schritte(z: Zeit, mass: u32) -> i64 {
    (z * i64::from(mass) + SEKUNDE / 2).div_euclid(SEKUNDE)
}

fn kasten(art: &[u8; 4], teile: &[&[u8]]) -> Vec<u8> {
    let inhalt = teile.concat();
    [&(inhalt.len() as u32 + 8).to_be_bytes()[..], art, &inhalt].concat()
}

fn stsd(eintrag: &[u8]) -> Vec<u8> {
    kasten(b"stsd", &[&[0, 0, 0, 0, 0, 0, 0, 1], eintrag])
}

fn bild_stsd(f: &Bildformat) -> Option<Vec<u8>> {
    let gross = |z: u32| u16::try_from(z).ok().map(u16::to_be_bytes);
    let avcc = kasten(b"avcC", &[&avcc(f)?]);
    // Farben nach BT.709 mit begrenztem Umfang, so wie wir kodieren.
    let colr = kasten(b"colr", &[b"nclx", &[0, 1, 0, 1, 0, 1, 0]]);
    let avc1 = kasten(
        b"avc1",
        &[
            &[0, 0, 0, 0, 0, 0, 0, 1],
            &[0; 16],
            &gross(f.breite)?,
            &gross(f.hoehe)?,
            // 72 dpi, ein Bild je Probe
            &[0, 0x48, 0, 0, 0, 0x48, 0, 0, 0, 0, 0, 0, 0, 1],
            &[0; 32],
            &[0, 0x18, 0xff, 0xff],
            &avcc,
            &colr,
        ],
    );
    Some(stsd(&avc1))
}

fn ton_stsd(f: &Tonformat) -> Option<Vec<u8>> {
    let kurz = |art: u8, inhalt: &[u8]| -> Option<Vec<u8>> {
        let laenge = u8::try_from(inhalt.len()).ok().filter(|l| *l < 128)?;
        Some([&[art, laenge], inhalt].concat())
    };
    let asc = kurz(5, &f.asc)?;
    // AAC, Tonstrom, Raten unbekannt
    let format = kurz(4, &[&[0x40, 0x15][..], &[0; 11], &asc].concat())?;
    let es = kurz(3, &[&[0, 0, 0][..], &format, &[6, 1, 2]].concat())?;
    let esds = kasten(b"esds", &[&[0; 4], &es]);
    let rate = u16::try_from(f.rate).ok()?;
    let mp4a = kasten(
        b"mp4a",
        &[
            &[0, 0, 0, 0, 0, 0, 0, 1],
            &[0; 8],
            &f.kanaele.to_be_bytes(),
            &[0, 16, 0, 0, 0, 0],
            &rate.to_be_bytes(),
            &[0, 0],
            &esds,
        ],
    );
    Some(stsd(&mp4a))
}

/// Proben mit Dauern aus den Zeiten; das letzte Paket reicht bis `ende`.
fn proben(pakete: &[Paket], mass: u32, ende: Zeit, sonst: Option<u32>) -> Vec<Probe> {
    let zeit = |i: usize| pakete.get(i).map_or(ende, |p| p.zeit.min(ende));
    let mut raus: Vec<Probe> = vec![];
    let null = pakete.first().map_or(0, |p| p.zeit);
    let mut bisher = 0;
    for (i, p) in pakete.iter().enumerate() {
        let danach = schritte(zeit(i + 1) - null, mass);
        // Ton hat feste Blöcke. Nur eine echte Lücke verlängert einen, Rundung nicht.
        let dauer = match sonst {
            Some(s) if danach - bisher < i64::from(s) * 2 => i64::from(s),
            _ => (danach - bisher).max(1),
        };
        raus.push(Probe {
            ort: Ort::Speicher(p.daten.clone()),
            groesse: p.daten.len() as u32,
            dauer: u32::try_from(dauer).unwrap_or(u32::MAX),
            versatz: 0,
            schluessel: p.schluessel,
        });
        bisher += dauer;
    }
    raus
}

pub fn spurname(s: Tonspur) -> &'static str {
    match s {
        Tonspur::Mischung => "Mix",
        Tonspur::NurSpiel => "Game",
    }
}

fn tonspur(t: &Ton, a: &Ausschnitt) -> Option<Spur> {
    let null = t.pakete.first()?.zeit;
    // Beginnt der Ton erst nach dem Bild, steht davor Stille: Der erste Block dauert dann länger.
    let mut proben = proben(&t.pakete, t.format.rate, a.bis, Some(AAC));
    let beginn = schritte(a.ab - null, t.format.rate);
    if beginn < 0 {
        proben[0].dauer += beginn.unsigned_abs() as u32;
    }
    Some(Spur {
        art: Art::Ton,
        zeitmass: t.format.rate,
        stsd: ton_stsd(&t.format)?,
        name: spurname(t.spur).into(),
        an: t.spur == Tonspur::Mischung,
        beginn: beginn.max(0) as u64,
        proben,
    })
}

/// `None`: Der Kodierer hat Unbrauchbares geliefert.
pub fn aus_ausschnitt(a: &Ausschnitt) -> Option<Film> {
    let f = &a.bildformat;
    let bild = Spur {
        art: Art::Bild {
            breite: f.breite,
            hoehe: f.hoehe,
        },
        zeitmass: BILDMASS,
        stsd: bild_stsd(f)?,
        name: "Video".into(),
        an: true,
        beginn: schritte(a.ab - a.bilder.first()?.zeit, BILDMASS).max(0) as u64,
        proben: proben(&a.bilder, BILDMASS, a.bis, None),
    };
    let mut spuren = vec![bild];
    spuren.extend(a.ton.iter().filter_map(|t| tonspur(t, a)));
    Some(Film { spuren })
}

/// Zeiten in Sekunden, an denen ein Schnitt beginnen kann
pub fn schnittstellen(f: &Film) -> Vec<f64> {
    let Some(b) = f.bild() else { return vec![] };
    let stellen = b.zeiten().filter(|(_, p)| p.schluessel).map(|(t, _)| t);
    // Vor dem sichtbaren Anfang liegt höchstens eines; dort beginnt man bei 0.
    let mut raus: Vec<f64> = stellen.map(|t| t.max(0.0)).collect();
    raus.dedup();
    raus
}

/// Schneidet auf `ab..bis` Sekunden. Beginnt am letzten Schlüsselbild davor: So steckt in der Datei nichts, was
/// weggeschnitten aussieht und doch noch da ist. `ton`: Nummern der Tonspuren, die bleiben.
pub fn schneiden(f: &Film, ab: f64, bis: f64, ton: &[usize]) -> Option<Film> {
    if !(ab.is_finite() && bis.is_finite() && ab < bis) {
        return None;
    }
    let b = f.bild()?;
    let mut start = 0;
    for (i, (t, p)) in b.zeiten().enumerate() {
        if p.schluessel && t <= ab + 0.001 {
            start = i;
        }
    }
    let mass = |s: &Spur| f64::from(s.zeitmass);
    // Dekodierzeiten zählen: Alles vor `ende` in Dekodierreihenfolge kommt mit.
    let dekodiert = |s: &Spur| {
        let mut t = -(s.beginn as f64);
        let anfaenge = s.proben.iter().map(move |p| {
            let a = t;
            t += f64::from(p.dauer);
            a
        });
        anfaenge.collect::<Vec<_>>()
    };
    let bild_t = dekodiert(b);
    let null = (bild_t.get(start)? + f64::from(b.proben[start].versatz)) / mass(b);
    let ganz_vorn = start == 0;
    let stueck = |s: &Spur, von: usize, zeiten: &[f64]| {
        let nach = zeiten.partition_point(|t| *t < bis * mass(s)).max(von);
        let mut proben = s.proben[von..nach].to_vec();
        if let (Some(p), Some(t)) = (proben.last_mut(), zeiten.get(nach.wrapping_sub(1))) {
            // Das letzte Bild endet genau am Schnitt. Tonblöcke bleiben ganz.
            if s.art != Art::Ton {
                p.dauer = p.dauer.min((bis * mass(s) - t).round().max(1.0) as u32);
            }
        }
        proben
    };
    let mut spuren = vec![Spur {
        proben: stueck(b, start, &bild_t),
        beginn: if ganz_vorn {
            b.beginn
        } else {
            versatz(b, start)
        },
        ..b.clone()
    }];
    let toene = f.spuren.iter().filter(|s| s.art == Art::Ton).enumerate();
    for (_, s) in toene.filter(|(i, _)| ton.contains(i)) {
        let t = dekodiert(s);
        // Bei unverändertem Anfang gilt der sichtbare Nullpunkt, sonst das Schlüsselbild.
        let anfang = if ganz_vorn { 0.0 } else { null * mass(s) };
        let von = t.partition_point(|t| *t <= anfang).max(1) - 1;
        let proben = stueck(s, von, &t);
        if proben.is_empty() {
            continue;
        }
        spuren.push(Spur {
            beginn: (anfang - t[von]).max(0.0).round() as u64,
            // Die erste, die bleibt, ist die, die man hört.
            an: spuren.len() == 1,
            proben,
            ..s.clone()
        });
    }
    (!spuren[0].proben.is_empty()).then_some(Film { spuren })
}

/// Fremde Dateien mit umsortierten Bildern beginnen erst mit dem Versatz des Schlüsselbilds.
fn versatz(s: &Spur, i: usize) -> u64 {
    u64::try_from(s.proben[i].versatz).unwrap_or(0)
}
