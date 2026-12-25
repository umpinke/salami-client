//! Große Protokolle stückweise lesen, auch gepackte und solche, die gerade wachsen.

use std::fs::File;
use std::io::{self, BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::Path;

/// Mehr entpacken wir nie: Ein winziges Archiv kann sich zu Terabytes aufblasen.
pub const ENTPACKT_HOECHSTENS: u64 = 64 << 20;
/// So weit suchen wir höchstens nach dem nächsten Zeilenanfang.
const ZEILE_HOECHSTENS: u64 = 1 << 20;

#[derive(Clone, Debug, Default, PartialEq, serde::Serialize)]
pub struct Abschnitt {
    pub text: String,
    /// Hier fängt `text` an.
    pub beginn: u64,
    /// Hier geht es weiter.
    pub marke: u64,
    /// Bis zum jetzigen Ende gelesen
    pub fertig: bool,
    /// Hinter [`ENTPACKT_HOECHSTENS`] kommt noch etwas.
    pub abgeschnitten: bool,
}

/// Liest ab `marke` höchstens `menge` Bytes und nur ganze Zeilen. Negativ heißt: so viele Bytes vor dem Ende.
/// Liegt die Marke hinter dem Ende, hat die Datei neu begonnen, also von vorn.
/// Mit `offen` bleibt eine angefangene letzte Zeile liegen, bis sie fertig ist.
pub fn lesen(pfad: &Path, marke: i64, menge: usize, offen: bool) -> io::Result<Abschnitt> {
    let gepackt = pfad.extension().is_some_and(|e| e == "gz");
    let laenge = match gepackt {
        false => File::open(pfad)?.metadata()?.len(),
        true if marke == 0 => ENTPACKT_HOECHSTENS,
        true => zaehlen(quelle(pfad, true, 0)?),
    };
    let beginn = match u64::try_from(marke) {
        Ok(m) if m <= laenge => m,
        Ok(_) => 0,
        Err(_) => zeilenanfang(pfad, gepackt, laenge.saturating_sub(marke.unsigned_abs()))?,
    };
    let mut strom = quelle(pfad, gepackt, beginn)?;
    let mut daten = vec![];
    let am_ende = nachsichtig(&mut strom, menge, &mut daten, gepackt && beginn > 0)?;
    // Eine Zeile, die allein nicht in `menge` passt, kommt in Stücken.
    if !am_ende || offen {
        match daten.iter().rposition(|b| *b == b'\n') {
            Some(i) => daten.truncate(i + 1),
            None if am_ende => daten.clear(),
            None => ganze_zeichen(&mut daten),
        }
    }
    let marke = beginn + daten.len() as u64;
    let abgeschnitten = gepackt
        && am_ende
        && marke >= ENTPACKT_HOECHSTENS
        && zaehlen(
            flate2::read::MultiGzDecoder::new(BufReader::new(File::open(pfad)?))
                .take(ENTPACKT_HOECHSTENS + 1),
        ) > ENTPACKT_HOECHSTENS;
    Ok(Abschnitt {
        text: String::from_utf8_lossy(&daten).into_owned(),
        beginn,
        marke,
        fertig: am_ende,
        abgeschnitten,
    })
}

fn quelle(pfad: &Path, gepackt: bool, ab: u64) -> io::Result<Box<dyn Read>> {
    let mut datei = File::open(pfad)?;
    if !gepackt {
        datei.seek(SeekFrom::Start(ab))?;
        return Ok(Box::new(datei));
    }
    let mut d = flate2::read::MultiGzDecoder::new(BufReader::new(datei)).take(ENTPACKT_HOECHSTENS);
    zaehlen((&mut d).take(ab));
    Ok(Box::new(d))
}

/// Zählt bis zum Ende oder bis zur ersten kaputten Stelle.
fn zaehlen(mut q: impl Read) -> u64 {
    let mut puffer = vec![0; 128 * 1024];
    let mut summe = 0;
    while let Ok(n @ 1..) = q.read(&mut puffer) {
        summe += n as u64;
    }
    summe
}

/// Füllt bis `menge`; `true`: Danach kommt nichts mehr. Ein mittendrin abgebrochenes Archiv endet dort, wo es kaputt ist.
fn nachsichtig(
    q: &mut dyn Read,
    menge: usize,
    daten: &mut Vec<u8>,
    schon_etwas: bool,
) -> io::Result<bool> {
    let mut puffer = vec![0; 128 * 1024];
    loop {
        let platz = (menge - daten.len()).min(puffer.len());
        // Ist alles voll, zeigt ein einziges Byte, ob noch etwas kommt.
        match q.read(&mut puffer[..platz.max(1)]) {
            Ok(0) => return Ok(true),
            Ok(_) if platz == 0 => return Ok(false),
            Ok(n) => daten.extend_from_slice(&puffer[..n]),
            Err(e) if e.kind() == io::ErrorKind::Interrupted => {}
            Err(_) if schon_etwas || !daten.is_empty() => return Ok(true),
            Err(e) => return Err(e),
        }
    }
}

fn zeilenanfang(pfad: &Path, gepackt: bool, ab: u64) -> io::Result<u64> {
    if ab == 0 {
        return Ok(0);
    }
    // Ein Byte früher: Steht dort ein Zeilenende, ist `ab` schon richtig.
    let mut q = BufReader::new(quelle(pfad, gepackt, ab - 1)?).take(ZEILE_HOECHSTENS);
    let mut weg = vec![];
    q.read_until(b'\n', &mut weg)?;
    Ok(match weg.last() {
        Some(b'\n') => ab - 1 + weg.len() as u64,
        _ => ab,
    })
}

/// Schneidet ein halbes UTF-8-Zeichen am Schluss ab.
fn ganze_zeichen(daten: &mut Vec<u8>) {
    let ab = daten.len().saturating_sub(4);
    if let Some(i) = daten[ab..].iter().rposition(|b| *b >= 0xc0) {
        if std::str::from_utf8(&daten[ab + i..]).is_err_and(|e| e.error_len().is_none())
            && ab + i > 0
        {
            daten.truncate(ab + i);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::io::Write;

    fn packen(pfad: &Path, daten: &[u8]) {
        let d = File::create(pfad).unwrap();
        let mut gz = flate2::write::GzEncoder::new(d, flate2::Compression::fast());
        gz.write_all(daten).unwrap();
        gz.finish().unwrap();
    }

    fn a(text: &str, beginn: u64, fertig: bool) -> Abschnitt {
        Abschnitt {
            text: text.into(),
            beginn,
            marke: beginn + text.len() as u64,
            fertig,
            abgeschnitten: false,
        }
    }

    #[test]
    fn stuecke() {
        let o = tempfile::tempdir().unwrap();
        let (roh, gz) = (o.path().join("a.log"), o.path().join("a.log.gz"));
        let text = "eins\nzwei\nhalb";
        fs::write(&roh, text).unwrap();
        packen(&gz, text.as_bytes());
        for p in [&roh, &gz] {
            let l = |marke, menge, offen| lesen(p, marke, menge, offen).unwrap();
            assert_eq!(l(0, 7, true), a("eins\n", 0, false));
            assert_eq!(l(5, 100, true), a("zwei\n", 5, true));
            assert_eq!(l(10, 100, true), a("", 10, true), "halbe Zeile wartet");
            assert_eq!(l(10, 100, false), a("halb", 10, true));
            assert_eq!(l(14, 100, false), a("", 14, true));
            assert_eq!(l(15, 100, false), a(text, 0, true), "neu begonnen");
            assert_eq!(l(-6, 100, false), a("halb", 10, true));
            assert_eq!(
                l(-9, 100, false),
                a("zwei\nhalb", 5, true),
                "genau am Anfang"
            );
            assert_eq!(l(-1000, 100, false), a(text, 0, true));
            assert_eq!(l(i64::MIN, 100, false), a(text, 0, true));
            assert_eq!(
                l(0, 3, false),
                a("ein", 0, false),
                "riesige Zeile in Stücken"
            );
        }
        fs::write(&roh, "aüüü").unwrap();
        assert_eq!(lesen(&roh, 0, 4, false).unwrap(), a("aü", 0, false));
        assert!(lesen(&o.path().join("fehlt"), 0, 9, false).is_err());
    }

    #[test]
    fn kaputte_und_riesige_archive() {
        let o = tempfile::tempdir().unwrap();
        let p = o.path().join("a.log.gz");
        let mut zeilen = String::new();
        for i in 0..50_000 {
            zeilen += &format!("Zeile {i} {}\n", i * 7919 % 1013);
        }
        packen(&p, zeilen.as_bytes());
        let ganz = fs::read(&p).unwrap();
        fs::write(&p, &ganz[..ganz.len() / 2]).unwrap();
        let s = lesen(&p, 0, 4 << 20, false).unwrap();
        assert!(
            s.fertig && s.text.starts_with("Zeile 0 0\nZeile 1 ") && zeilen.starts_with(&s.text)
        );
        fs::write(&p, "kein Archiv").unwrap();
        assert!(lesen(&p, 0, 100, false).is_err());

        let mut bombe = vec![b'x'; ENTPACKT_HOECHSTENS as usize + 10];
        for i in (99..bombe.len()).step_by(100) {
            bombe[i] = b'\n';
        }
        packen(&p, &bombe);
        let s = lesen(&p, -1000, 4 << 20, false).unwrap();
        assert!(s.fertig && s.abgeschnitten && s.marke == ENTPACKT_HOECHSTENS);
        assert!(!lesen(&p, 0, 1000, false).unwrap().fertig);
    }

    /// 100.000 Zeilen in Stücken lesen und danach am Ende dranbleiben
    #[test]
    fn waechst_mit() {
        let o = tempfile::tempdir().unwrap();
        let p = o.path().join("spiel.log");
        let mut d = File::create(&p).unwrap();
        for i in 0..100_000 {
            writeln!(d, "[12:00:00] [Render thread/INFO]: Zeile {i}").unwrap();
        }
        let (mut marke, mut zeilen) = (0, 0);
        loop {
            let s = lesen(&p, marke, 512 << 10, true).unwrap();
            assert_eq!(s.beginn, marke as u64);
            zeilen += s.text.lines().count();
            marke = s.marke as i64;
            if s.fertig {
                break;
            }
        }
        assert_eq!(zeilen, 100_000);
        write!(d, "noch ").unwrap();
        assert_eq!(lesen(&p, marke, 9999, true).unwrap().text, "");
        writeln!(d, "eine").unwrap();
        assert_eq!(lesen(&p, marke, 9999, true).unwrap().text, "noch eine\n");
        fs::write(&p, "neu\n").unwrap();
        let s = lesen(&p, marke, 9999, true).unwrap();
        assert_eq!((s.beginn, s.text.as_str()), (0, "neu\n"));
    }
}
