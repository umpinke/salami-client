//! Fremde Beschreibungsdateien nachsichtig lesen: Größe begrenzt, alte Kodierungen, unsaubere Werte.

use crate::{Laderangabe, Launcher};
use salami_core::pfade::name_pruefen;
use salami_daten::modell::{Lader, Speicher};
use serde_json::Value;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::Path;
use std::sync::OnceLock;

/// `minecraftinstance.json` großer Packs hat zweistellige Megabytes.
const HOECHSTENS: u64 = 128 << 20;

/// Text einer Datei. Fehlendes, Riesiges und Verknüpfungen sind `None`.
pub fn text(pfad: &Path) -> Option<String> {
    if !fs::symlink_metadata(pfad).ok()?.is_file() {
        return None;
    }
    let mut daten = vec![];
    let datei = File::open(pfad).ok()?;
    datei.take(HOECHSTENS + 1).read_to_end(&mut daten).ok()?;
    (daten.len() as u64 <= HOECHSTENS).then(|| entziffern(&daten))
}

pub fn json(pfad: &Path) -> Option<Value> {
    serde_json::from_str(&text(pfad)?).ok()
}

/// UTF-8 oder UTF-16 mit Kennung am Anfang, sonst UTF-8, sonst Windows-1252.
fn entziffern(daten: &[u8]) -> String {
    let utf16 = |rest: &[u8], zahl: fn([u8; 2]) -> u16| {
        let zeichen: Vec<u16> = rest.as_chunks::<2>().0.iter().map(|z| zahl(*z)).collect();
        String::from_utf16_lossy(&zeichen)
    };
    if let Some(rest) = daten.strip_prefix(b"\xff\xfe") {
        return utf16(rest, u16::from_le_bytes);
    }
    if let Some(rest) = daten.strip_prefix(b"\xfe\xff") {
        return utf16(rest, u16::from_be_bytes);
    }
    let daten = daten.strip_prefix(b"\xef\xbb\xbf").unwrap_or(daten);
    match std::str::from_utf8(daten) {
        Ok(t) => t.into(),
        Err(_) => daten.iter().map(|b| windows_1252(*b)).collect(),
    }
}

fn windows_1252(b: u8) -> char {
    const AB_80: &str = "€\u{81}‚ƒ„…†‡ˆ‰Š‹Œ\u{8d}Ž\u{8f}\u{90}‘’“”•–—˜™š›œ\u{9d}žŸ";
    match b {
        0x80..=0x9f => AB_80.chars().nth(usize::from(b - 0x80)).unwrap_or('?'),
        _ => b.into(),
    }
}

/// Schlüssel und Werte vor dem ersten Abschnitt und aus `[General]`, Schlüssel klein geschrieben.
pub fn ini(text: &str) -> HashMap<String, String> {
    let mut gilt = true;
    let mut werte = HashMap::new();
    for zeile in text.lines().map(str::trim) {
        if let Some(abschnitt) = zeile.strip_prefix('[').and_then(|z| z.strip_suffix(']')) {
            gilt = abschnitt.eq_ignore_ascii_case("general");
        } else if let (true, Some((name, wert))) = (gilt, zeile.split_once('=')) {
            werte.insert(name.trim().to_lowercase(), ini_wert(wert.trim()));
        }
    }
    werte
}

/// Anführungszeichen und Fluchtfolgen auflösen; `\xe4` steht für ein Zeichen.
fn ini_wert(roh: &str) -> String {
    let innen = roh.strip_prefix('"').and_then(|r| r.strip_suffix('"'));
    let mut raus = String::new();
    let mut z = innen.unwrap_or(roh).chars().peekable();
    while let Some(c) = z.next() {
        if c != '\\' {
            raus.push(c);
            continue;
        }
        match z.next() {
            Some('n') => raus.push('\n'),
            Some('t') => raus.push('\t'),
            Some('r') => raus.push('\r'),
            Some('x') => {
                let mut hex = String::new();
                while let Some(h) = z.next_if(|h| hex.len() < 4 && h.is_ascii_hexdigit()) {
                    hex.push(h);
                }
                let zeichen = u32::from_str_radix(&hex, 16).ok().and_then(char::from_u32);
                raus.push(zeichen.unwrap_or('\u{fffd}'));
            }
            Some(c) => raus.push(c),
            None => raus.push('\\'),
        }
    }
    raus
}

/// Feld eines Objekts; alte Fassungen der CurseForge-App schrieben die Namen groß.
pub fn feld<'a>(j: &'a Value, name: &str) -> &'a Value {
    let treffer = j
        .as_object()
        .and_then(|o| o.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)));
    treffer.map_or(&Value::Null, |(_, v)| v)
}

/// Zahl, auch als Text oder mit Komma.
pub fn zahl(j: &Value) -> Option<u64> {
    j.as_u64()
        .or_else(|| j.as_f64().filter(|f| *f >= 0.0).map(|f| f as u64))
        .or_else(|| j.as_str()?.trim().parse().ok())
}

/// Anzeigename in den Grenzen von `daten`; bleibt nichts übrig, gilt der Ordnername.
pub fn name(roh: Option<&str>, ordner: &Path) -> String {
    let sauber = |t: &str| -> String {
        let t: String = t.chars().filter(|c| !c.is_control()).take(100).collect();
        t.trim().to_owned()
    };
    let ordnername = ordner.file_name().unwrap_or_default().to_string_lossy();
    let mut namen = [roh.unwrap_or_default(), &ordnername]
        .into_iter()
        .map(sauber);
    let name = namen.find(|t| !t.is_empty());
    name.unwrap_or_else(|| "Import".into())
}

pub fn minecraft(roh: Option<&str>) -> Option<String> {
    name_pruefen(roh?.trim()).ok().map(Into::into)
}

/// `art` ist z. B. `Forge` oder `fabric-loader`, leer heißt: die Instanz nennt keinen.
pub fn lader(art: &str, version: Option<&str>, minecraft: Option<&str>) -> Laderangabe {
    let klein = art.trim().to_lowercase();
    let kurz = klein.strip_suffix("-loader").unwrap_or(&klein);
    let lader = match kurz {
        "" => Lader::Vanilla,
        k => match k.parse() {
            Ok(l) => l,
            Err(_) => return Laderangabe::Unbekannt { name: art.into() },
        },
    };
    let version = version.map(str::trim).filter(|_| lader != Lader::Vanilla);
    let version = version.and_then(|v| {
        // Manche nennen die Minecraft-Version mit: 1.20.1-47.2.0 oder 0.15.7-1.20.1
        let mc = minecraft.unwrap_or_default();
        let v = v.strip_prefix(&format!("{mc}-")).unwrap_or(v);
        let v = v.strip_suffix(&format!("-{mc}")).unwrap_or(v);
        name_pruefen(v).ok().map(Into::into)
    });
    Laderangabe::Bekannt { lader, version }
}

/// Werte in MiB. Mehr als drei Viertel des Arbeitsspeichers bekommt das Spiel nie.
pub fn speicher(min: Option<u64>, max: Option<u64>) -> Option<Speicher> {
    static RAM: OnceLock<u32> = OnceLock::new();
    let ram = *RAM.get_or_init(|| {
        let mut s = sysinfo::System::new();
        s.refresh_memory();
        u32::try_from(s.total_memory() >> 20).unwrap_or(u32::MAX)
    });
    let max = max.filter(|m| *m > 0)?;
    let mib = |z: u64| u32::try_from(z).unwrap_or(u32::MAX);
    let s = Speicher {
        min: mib(min.unwrap_or(512)),
        max: mib(max),
    };
    Some(s.begrenzt((ram > 0).then_some(ram / 4 * 3)))
}

/// Echter Ordner, keine Verknüpfung.
pub fn ist_ordner(pfad: &Path) -> bool {
    fs::symlink_metadata(pfad).is_ok_and(|m| m.is_dir())
}

/// Instanz, deren Beschreibung nicht lesbar ist.
pub fn kaputt(launcher: Launcher, ordner: &Path) -> crate::Instanz {
    crate::Instanz {
        launcher,
        name: name(None, ordner),
        ordner: ordner.into(),
        spielordner: ordner.into(),
        minecraft: None,
        lader: Laderangabe::Unbekannt { name: "?".into() },
        speicher: None,
        kaputt: true,
        besonderheiten: vec![],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kodierungen() {
        assert_eq!(entziffern(b"\xef\xbb\xbf\xc3\xa4"), "ä");
        assert_eq!(entziffern(b"\xff\xfe\xe4\x00x\x00"), "äx");
        assert_eq!(entziffern(b"\xfe\xff\x00\xe4\x00x\x00"), "äx");
        assert_eq!(entziffern(b"Gr\xfc\xdfe \x80 \x9f"), "Grüße € Ÿ");
        assert_eq!(entziffern(b""), "");
    }

    #[test]
    fn ini_nachsichtig() {
        let w = ini("name=a\\x4e2d\\\"b\\\\\r\n[General]\nNotes=\"x\\ny\"\nleer=\nmuell\nA=b=c\nende=\\\n[UI]\nname=falsch\n");
        assert_eq!(w["name"], "a中\"b\\");
        assert_eq!(w["notes"], "x\ny");
        assert_eq!(w["a"], "b=c");
        assert_eq!((w["leer"].as_str(), w["ende"].as_str()), ("", "\\"));
        assert_eq!(ini("name=\\xd800\\x")["name"], "\u{fffd}\u{fffd}");
    }

    #[test]
    fn laderangaben() {
        let l = |a, v, mc| match lader(a, v, mc) {
            Laderangabe::Bekannt { lader, version } => format!("{lader} {version:?}"),
            Laderangabe::Unbekannt { name } => format!("? {name}"),
        };
        assert_eq!(l("", None, None), "vanilla None");
        let forge = l("Forge", Some("1.20.1-47.2.0"), Some("1.20.1"));
        assert_eq!(forge, "forge Some(\"47.2.0\")");
        assert_eq!(
            l("fabric", Some("0.15.7-1.20.1"), Some("1.20.1")),
            "fabric Some(\"0.15.7\")"
        );
        assert_eq!(l("quilt", Some("../../x"), None), "quilt None");
        assert_eq!(l("LegacyFabric", Some("1"), None), "? LegacyFabric");
    }

    #[test]
    fn speichergrenzen() {
        assert_eq!(speicher(Some(1), None), None);
        assert_eq!(speicher(None, Some(0)), None);
        let klein = speicher(Some(0), Some(4)).unwrap();
        assert_eq!((klein.min, klein.max), (128, 512));
        let gross = speicher(Some(u64::MAX), Some(u64::MAX)).unwrap();
        assert!(gross.max < u32::MAX && gross.min <= gross.max);
        assert_eq!(zahl(&Value::from(-5)), None);
        assert_eq!(zahl(&Value::from("4096 ")), Some(4096));
        assert_eq!(zahl(&Value::from(4096.0)), Some(4096));
    }

    #[test]
    fn namen_passen_zu_daten() {
        let o = Path::new("/x/Ordner");
        assert_eq!(name(Some(" \u{0}\n "), o), "Ordner");
        assert_eq!(name(Some(&"ä".repeat(500)), o).chars().count(), 100);
        assert_eq!(name(None, Path::new("/")), "Import");
    }
}
