//! Welten eines Spielordners (`saves/`).
//!
//! Seit 26.1 liegen Spieler, Spielregeln und Dimensionen in anderen Dateien, und `hardcore` steht in
//! `difficulty_settings`. Kopiert wird deshalb immer der ganze Ordner; aus `level.dat` stammen nur die Angaben
//! der Übersicht.

use crate::archiv::Archiv;
use crate::datei::{
    abbruch, baum, baum_kopieren, dateiname, einzelname, freier_name, gewaehlt, platz_pruefen,
    verschieben, vorhanden, wegwerfen,
};
use crate::nbt::{self, Nbt};
use crate::{bild, datei, sperre, Ergebnis, Fehler, Lauf};
use salami_daten::ordner::ordnername;
use serde::Serialize;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use tempfile::TempDir;

const LEVEL_HOECHSTENS: usize = 64 << 20;
const BILD_HOECHSTENS: u64 = 1 << 20;
const VORSATZ: &str = ".salami-";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Modus {
    Ueberleben,
    Kreativ,
    Abenteuer,
    Zuschauer,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Welt {
    /// Ordnername unter `saves`, Kennung für alle anderen Aufrufe
    pub ordner: String,
    /// Kann §-Codes enthalten
    pub name: String,
    pub modus: Option<Modus>,
    pub hardcore: bool,
    /// Fehlt vor 1.9
    pub version: Option<String>,
    /// Unix-Millisekunden
    pub zuletzt_gespielt: Option<i64>,
    /// `data:`-Adresse
    pub bild: Option<String>,
    /// Welten vor 1.16 sperren nicht und gelten immer als geschlossen.
    pub offen: bool,
    /// `level.dat` ist nicht lesbar; Kopieren und Löschen gehen trotzdem.
    pub beschaedigt: bool,
}

/// Neue Welt nach Kopieren oder Importieren.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct NeueWelt {
    pub ordner: String,
    /// Verknüpfungen in der Quelle; sie wurden nicht übernommen.
    pub ausgelassen: Vec<PathBuf>,
}

fn saves(spielordner: &Path) -> PathBuf {
    spielordner.join("saves")
}

fn welt_pfad(spielordner: &Path, ordner: &str) -> Ergebnis<PathBuf> {
    let pfad = saves(spielordner).join(einzelname(ordner)?);
    if hat_level(&pfad) {
        Ok(pfad)
    } else {
        Err(Fehler::Verschwunden {
            name: ordner.into(),
        })
    }
}

fn hat_level(ordner: &Path) -> bool {
    ["level.dat", "level.dat_old"]
        .iter()
        .any(|n| ordner.join(n).is_file())
}

/// Wurzel samt Name; `None`, wenn es keine Java-Welt ist.
fn level_lesen(pfad: &Path) -> Option<(Vec<u8>, Nbt)> {
    let daten = datei::lesen(pfad, LEVEL_HOECHSTENS as u64).ok()??;
    let level = nbt::lesen(&daten, LEVEL_HOECHSTENS).ok()?;
    matches!(level.1.feld("Data"), Some(Nbt::Verbund(_))).then_some(level)
}

fn level(welt: &Path) -> Option<(Vec<u8>, Nbt)> {
    level_lesen(&welt.join("level.dat")).or_else(|| level_lesen(&welt.join("level.dat_old")))
}

/// Alle Welten, zuletzt gespielte zuerst.
pub fn liste(spielordner: &Path) -> Ergebnis<Vec<Welt>> {
    let ordner = saves(spielordner);
    let eintraege = match fs::read_dir(&ordner) {
        Ok(e) => e,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(vec![]),
        Err(e) => return Err(Fehler::datei(&ordner, e)),
    };
    let mut welten: Vec<Welt> = eintraege
        .flatten()
        .filter_map(|e| {
            // Nicht als Text darstellbare Namen könnten wir später nicht wieder ansprechen.
            let name = e.file_name().into_string().ok()?;
            (!name.starts_with(VORSATZ) && hat_level(&e.path())).then(|| ansehen(&e.path(), name))
        })
        .collect();
    welten.sort_by(|a, b| (b.zuletzt_gespielt, &a.ordner).cmp(&(a.zuletzt_gespielt, &b.ordner)));
    Ok(welten)
}

fn ansehen(pfad: &Path, ordner: String) -> Welt {
    let level = level(pfad);
    let data = level.as_ref().and_then(|l| l.1.feld("Data"));
    let feld = |n| data.and_then(|d| d.feld(n));
    let schwierigkeit = feld("difficulty_settings");
    let hardcore = schwierigkeit
        .and_then(|s| s.feld("hardcore"))
        .or_else(|| feld("hardcore"));
    let bild = datei::lesen(&pfad.join("icon.png"), BILD_HOECHSTENS)
        .ok()
        .flatten()
        .filter(|b| bild::masse(b).is_some_and(|(b, h)| b <= 512 && h <= 512))
        .map(|b| bild::als_adresse(&b));
    Welt {
        name: feld("LevelName")
            .and_then(Nbt::als_text)
            .filter(|n| !n.trim().is_empty())
            .unwrap_or_else(|| ordner.clone()),
        modus: feld("GameType").and_then(Nbt::ganz).and_then(|m| {
            Some(match m {
                0 => Modus::Ueberleben,
                1 => Modus::Kreativ,
                2 => Modus::Abenteuer,
                3 => Modus::Zuschauer,
                _ => return None,
            })
        }),
        hardcore: hardcore.and_then(Nbt::ganz).is_some_and(|h| h != 0),
        version: feld("Version")
            .and_then(|v| v.feld("Name"))
            .and_then(Nbt::als_text),
        zuletzt_gespielt: feld("LastPlayed").and_then(Nbt::ganz).filter(|z| *z > 0),
        bild,
        offen: sperre::offen(pfad),
        beschaedigt: data.is_none(),
        ordner,
    }
}

/// Unfertige Welt neben den anderen; verschwindet bei Fehler oder Abbruch.
fn baustelle(spielordner: &Path) -> Ergebnis<(TempDir, PathBuf)> {
    let ziel = saves(spielordner);
    fs::create_dir_all(&ziel).map_err(|e| Fehler::datei(&ziel, e))?;
    let t = tempfile::Builder::new()
        .prefix(VORSATZ)
        .tempdir_in(&ziel)
        .map_err(|e| Fehler::datei(&ziel, e))?;
    let welt = t.path().join("welt");
    Ok((t, welt))
}

fn einziehen(fertig: &Path, spielordner: &Path, name: &str) -> Ergebnis<String> {
    let ziel = freier_name(&saves(spielordner), &ordnername(name));
    fs::rename(fertig, &ziel).map_err(|e| Fehler::datei(&ziel, e))?;
    Ok(dateiname(&ziel))
}

/// Kopiert eine geschlossene Welt, auch in den Spielordner eines anderen Profils.
pub fn kopieren(
    spielordner: &Path,
    ordner: &str,
    nach: &Path,
    name: &str,
    lauf: Lauf,
) -> Ergebnis<NeueWelt> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 200 {
        return Err(Fehler::eingabe("Die Welt braucht einen Namen."));
    }
    let quelle = welt_pfad(spielordner, ordner)?;
    let _sperre = sperre::nehmen(&quelle)?;
    let b = baum(&quelle, lauf)?;
    let (_t, neu) = baustelle(nach)?;
    baum_kopieren(&b, &quelle, &neu, lauf)?;
    if let Some((wurzel, mut l)) = level(&neu) {
        if let Some(data) = l.feld_mut("Data") {
            data.setzen("LevelName", Some(Nbt::text(name)));
            let pfad = neu.join("level.dat");
            salami_core::datei::schreiben(&pfad, &nbt::schreiben_gz(&wurzel, &l))?;
        }
    }
    Ok(NeueWelt {
        ordner: einziehen(&neu, nach, name)?,
        ausgelassen: b.ausgelassen,
    })
}

/// Übernimmt eine Welt aus einem Ordner oder einer ZIP-Datei, die der Spieler ausgewählt hat. Die Welt darf auch
/// bis zu drei Ordner tiefer liegen.
pub fn importieren(quelle: &Path, spielordner: &Path, lauf: Lauf) -> Ergebnis<NeueWelt> {
    let quelle = gewaehlt(quelle)?;
    let meta = fs::metadata(quelle).map_err(|e| Fehler::datei(quelle, e))?;
    if meta.is_dir() {
        aus_ordner(quelle, spielordner, lauf)
    } else if meta.is_file() {
        aus_zip(quelle, spielordner, lauf)
    } else {
        Err(keine_welt(quelle))
    }
}

fn keine_welt(quelle: &Path) -> Fehler {
    Fehler::KeineWelt {
        name: dateiname(quelle),
    }
}

fn aus_ordner(gewaehlt: &Path, spielordner: &Path, lauf: Lauf) -> Ergebnis<NeueWelt> {
    let quelle = welt_suchen(gewaehlt, lauf)?;
    let _sperre = sperre::nehmen(&quelle)?;
    if level(&quelle).is_none() {
        return Err(keine_welt(&quelle));
    }
    let b = baum(&quelle, lauf)?;
    let (_t, neu) = baustelle(spielordner)?;
    baum_kopieren(&b, &quelle, &neu, lauf)?;
    Ok(NeueWelt {
        ordner: einziehen(&neu, spielordner, &dateiname(&quelle))?,
        ausgelassen: b.ausgelassen,
    })
}

fn welt_suchen(wurzel: &Path, lauf: Lauf) -> Ergebnis<PathBuf> {
    let mut ebene = vec![wurzel.to_owned()];
    for _ in 0..=3 {
        let mut welten = ebene.iter().filter(|o| hat_level(o));
        if let Some(w) = welten.next() {
            return match welten.next() {
                None => Ok(w.clone()),
                Some(_) => Err(Fehler::MehrereWelten),
            };
        }
        let mut naechste = vec![];
        for o in &ebene {
            abbruch(lauf)?;
            let unten = fs::read_dir(o).into_iter().flatten().flatten();
            naechste.extend(
                unten
                    .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
                    .map(|e| e.path()),
            );
            // Jemand hat den ganzen Benutzerordner gewählt.
            if naechste.len() > 5000 {
                return Err(keine_welt(wurzel));
            }
        }
        ebene = naechste;
    }
    Err(keine_welt(wurzel))
}

fn aus_zip(quelle: &Path, spielordner: &Path, lauf: Lauf) -> Ergebnis<NeueWelt> {
    let mut zip = Archiv::oeffnen(quelle)?;
    let level_orte = |tiefe: usize| {
        zip.dateien.iter().filter_map(move |d| {
            let (ordner, name) = d.pfad.rsplit_once('/').unwrap_or(("", &d.pfad));
            let hier = ordner.split('/').filter(|t| !t.is_empty()).count();
            (name == "level.dat" && hier == tiefe).then_some(ordner)
        })
    };
    let ordner = (0..=3)
        .find_map(|t| {
            let mut orte = level_orte(t);
            let erster = orte.next()?.to_owned();
            Some(match orte.next() {
                None => Ok(erster),
                Some(_) => Err(Fehler::MehrereWelten),
            })
        })
        .unwrap_or_else(|| Err(keine_welt(quelle)))?;
    let vorn = if ordner.is_empty() {
        String::new()
    } else {
        format!("{ordner}/")
    };
    let dateien: Vec<_> = zip
        .dateien
        .iter()
        .filter_map(|d| {
            let rel = d.pfad.strip_prefix(&vorn)?;
            (rel != "session.lock").then(|| (d.clone(), PathBuf::from(rel)))
        })
        .collect();
    let gesamt = dateien.iter().map(|d| d.0.groesse).sum();
    let (_t, neu) = baustelle(spielordner)?;
    platz_pruefen(&neu, gesamt)?;
    let mut fertig = 0;
    for (d, rel) in &dateien {
        let melden = |n| (lauf.melden)(fertig + n, gesamt);
        zip.entpacken(d, &neu.join(rel), lauf, &melden)?;
        fertig += d.groesse;
    }
    if level(&neu).is_none() {
        return Err(keine_welt(quelle));
    }
    let stamm = quelle.file_stem().unwrap_or_default().to_string_lossy();
    let name = ordner.rsplit('/').next().filter(|n| !n.is_empty());
    Ok(NeueWelt {
        ordner: einziehen(&neu, spielordner, name.unwrap_or(&stamm))?,
        ausgelassen: vec![],
    })
}

/// Verschiebt eine geschlossene Welt in den Papierkorb und liefert den neuen Ort.
pub fn loeschen(spielordner: &Path, ordner: &str, papierkorb: &Path) -> Ergebnis<PathBuf> {
    let pfad = welt_pfad(spielordner, ordner)?;
    let mut sperre = sperre::nehmen(&pfad)?;
    sperre.zum_verschieben();
    let ziel = wegwerfen(&pfad, papierkorb)?;
    debug_assert!(!vorhanden(&pfad));
    Ok(ziel)
}

/// Holt zurück, was [`loeschen`] abgelegt hat. `abgelegt` ist der Name im Papierkorb, `ordner` der alte;
/// ist der inzwischen vergeben, kommt eine Zahl dahinter.
pub fn zurueckholen(
    spielordner: &Path,
    ordner: &str,
    papierkorb: &Path,
    abgelegt: &str,
) -> Ergebnis<String> {
    let pfad = papierkorb.join(einzelname(abgelegt)?);
    if !vorhanden(&pfad) {
        return Err(Fehler::Verschwunden {
            name: ordner.into(),
        });
    }
    let saves = saves(spielordner);
    fs::create_dir_all(&saves).map_err(|e| Fehler::datei(&saves, e))?;
    let ziel = freier_name(&saves, einzelname(ordner)?);
    verschieben(&pfad, &ziel)?;
    Ok(dateiname(&ziel))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::archiv::tests::zip;
    use crate::sperre::tests::spiel;
    use salami_core::Abbruch;

    fn verbund(felder: Vec<(&str, Nbt)>) -> Nbt {
        Nbt::Verbund(felder.into_iter().map(|(n, w)| (n.into(), w)).collect())
    }

    fn level_dat(name: &str, neu: bool) -> Vec<u8> {
        let hart = Nbt::Byte(1);
        let schwer = if neu {
            ("difficulty_settings", verbund(vec![("hardcore", hart)]))
        } else {
            ("hardcore", hart)
        };
        let data = verbund(vec![
            ("LevelName", Nbt::text(name)),
            ("GameType", Nbt::Int(1)),
            ("LastPlayed", Nbt::Long(if neu { 2000 } else { 1000 })),
            ("Version", verbund(vec![("Name", Nbt::text("26.1"))])),
            ("Fremd", Nbt::Feld(12, vec![7; 16])),
            schwer,
        ]);
        nbt::schreiben_gz(b"", &verbund(vec![("Data", data), ("fml", Nbt::Byte(3))]))
    }

    fn welt(spielordner: &Path, ordner: &str, level: &[u8]) -> PathBuf {
        let p = saves(spielordner).join(ordner);
        fs::create_dir_all(p.join("region")).unwrap();
        fs::write(p.join("level.dat"), level).unwrap();
        fs::write(p.join("region/r.0.0.mca"), vec![5; 9000]).unwrap();
        fs::write(p.join("session.lock"), "☃").unwrap();
        p
    }

    fn mit_lauf<T>(f: impl FnOnce(Lauf) -> T) -> T {
        f(Lauf {
            abbruch: &Abbruch::new(),
            melden: &|fertig, gesamt| assert!(fertig <= gesamt),
        })
    }

    /// Nichts Halbes bleibt liegen.
    fn namen(spielordner: &Path) -> Vec<String> {
        let Ok(e) = fs::read_dir(saves(spielordner)) else {
            return vec![];
        };
        let mut n: Vec<_> = e
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        n.sort();
        n
    }

    #[test]
    fn uebersicht() {
        let t = tempfile::tempdir().unwrap();
        assert_eq!(liste(t.path()).unwrap(), []);
        welt(t.path(), "alt", &level_dat("Früher", false));
        let neu = welt(t.path(), "neu", &level_dat("Heute", true));
        fs::write(neu.join("icon.png"), bild::png(64, 64)).unwrap();
        let k = welt(t.path(), "kaputt", b"\x1f\x8bquatsch");
        fs::write(k.join("icon.png"), bild::png(600, 600)).unwrap();
        let r = welt(t.path(), "rettbar", b"");
        fs::write(r.join("level.dat_old"), level_dat("Gerettet", false)).unwrap();
        fs::create_dir_all(saves(t.path()).join("keine")).unwrap();
        let l = liste(t.path()).unwrap();
        let ordner: Vec<_> = l.iter().map(|w| &w.ordner[..]).collect();
        assert_eq!(ordner, ["neu", "alt", "rettbar", "kaputt"]);
        assert_eq!(l[0].name, "Heute");
        assert_eq!(l[0].modus, Some(Modus::Kreativ));
        assert_eq!(l[0].version.as_deref(), Some("26.1"));
        assert!(l[0].bild.is_some() && l[0].hardcore && !l[0].offen);
        assert!(l[1].hardcore && l[1].name == "Früher");
        assert!(l[2].name == "Gerettet" && !l[2].beschaedigt);
        assert!(l[3].beschaedigt && l[3].bild.is_none() && l[3].name == "kaputt");
    }

    #[test]
    fn kopie_ist_vollstaendig_und_umbenannt() {
        let (a, b) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let q = welt(a.path(), "Welt", &level_dat("Welt", true));
        fs::create_dir_all(q.join("dimensions/minecraft/overworld")).unwrap();
        let k = |nach: &Path, name: &str| {
            mit_lauf(|l| kopieren(a.path(), "Welt", nach, name, l).unwrap().ordner)
        };
        assert_eq!(k(a.path(), "Welt"), "Welt (1)");
        assert_eq!(k(b.path(), "A/B: 2?"), "A_B_ 2_");
        let neu = saves(b.path()).join("A_B_ 2_");
        assert!(neu.join("dimensions/minecraft/overworld").is_dir());
        assert_eq!(fs::read(neu.join("region/r.0.0.mca")).unwrap(), [5; 9000]);
        assert!(!neu.join("session.lock").exists());
        // Alles außer dem Namen bleibt gleich.
        let mut soll = level(&q).unwrap().1;
        let data = soll.feld_mut("Data").unwrap();
        data.setzen("LevelName", Some(Nbt::text("A/B: 2?")));
        assert_eq!(level(&neu).unwrap().1, soll);
        assert_eq!(namen(a.path()), ["Welt", "Welt (1)"]);
        let leer = mit_lauf(|l| kopieren(a.path(), "Welt", b.path(), "  ", l));
        assert!(leer.is_err());
    }

    #[test]
    fn offene_welt_bleibt_unangetastet() {
        let t = tempfile::tempdir().unwrap();
        let w = welt(t.path(), "W", &level_dat("W", true));
        let s = spiel(&w);
        assert!(liste(t.path()).unwrap()[0].offen);
        let korb = t.path().join("korb");
        let offen = |r: Option<Fehler>| assert!(matches!(r, Some(Fehler::WeltOffen { .. })));
        offen(loeschen(t.path(), "W", &korb).err());
        offen(mit_lauf(|l| kopieren(t.path(), "W", t.path(), "X", l)).err());
        offen(mit_lauf(|l| importieren(&w, t.path(), l)).err());
        assert_eq!(namen(t.path()), ["W"]);
        drop(s);
        let ziel = loeschen(t.path(), "W", &korb).unwrap();
        assert!(ziel.starts_with(&korb) && ziel.join("level.dat").is_file());
        assert!(namen(t.path()).is_empty());
        assert!(matches!(
            loeschen(t.path(), "W", &korb),
            Err(Fehler::Verschwunden { .. })
        ));
    }

    #[test]
    fn zurueck_aus_dem_papierkorb() {
        let t = tempfile::tempdir().unwrap();
        let korb = t.path().join("korb");
        welt(t.path(), "W", &level_dat("W", true));
        let name = dateiname(&loeschen(t.path(), "W", &korb).unwrap());
        for boese in ["..", "", "../saves", "/etc"] {
            assert!(zurueckholen(t.path(), "W", &korb, boese).is_err());
            assert!(zurueckholen(t.path(), boese, &korb, &name).is_err());
        }
        // Der alte Name ist inzwischen vergeben.
        welt(t.path(), "W", &level_dat("Neu", true));
        assert_eq!(zurueckholen(t.path(), "W", &korb, &name).unwrap(), "W (1)");
        assert_eq!(liste(t.path()).unwrap().len(), 2);
        assert!(matches!(
            zurueckholen(t.path(), "W", &korb, &name),
            Err(Fehler::Verschwunden { .. })
        ));
    }

    #[test]
    fn nie_ausserhalb_von_saves() {
        let t = tempfile::tempdir().unwrap();
        welt(t.path(), "W", &level_dat("W", true));
        fs::write(t.path().join("level.dat"), b"x").unwrap();
        for boese in ["..", "", ".", "../saves/W", "W/../W", "/etc"] {
            assert!(loeschen(t.path(), boese, &t.path().join("k")).is_err());
        }
    }

    #[cfg(unix)]
    #[test]
    fn verknuepfungen_werden_ausgelassen() {
        use std::os::unix::fs::symlink;
        let t = tempfile::tempdir().unwrap();
        let w = welt(t.path(), "W", &level_dat("W", true));
        symlink("/etc", w.join("datapacks")).unwrap();
        symlink("/etc/passwd", w.join("region/x")).unwrap();
        let n = mit_lauf(|l| importieren(&w, t.path(), l)).unwrap();
        let mut aus = n.ausgelassen;
        aus.sort();
        assert_eq!(aus, [Path::new("datapacks"), Path::new("region/x")]);
        assert!(!vorhanden(&saves(t.path()).join("W (1)/datapacks")));
    }

    #[test]
    fn abbruch_raeumt_auf() {
        let t = tempfile::tempdir().unwrap();
        welt(t.path(), "W", &level_dat("W", true));
        let a = Abbruch::new();
        let lauf = Lauf {
            abbruch: &a,
            melden: &|_, _| a.cancel(),
        };
        let r = kopieren(t.path(), "W", t.path(), "X", lauf);
        assert!(matches!(
            r,
            Err(Fehler::Kern(salami_core::Fehler::Abgebrochen))
        ));
        assert_eq!(namen(t.path()), ["W"]);
    }

    #[test]
    fn import_aus_ordner() {
        let (t, ziel) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let imp = |p: &Path| mit_lauf(|l| importieren(p, ziel.path(), l));
        welt(t.path(), "Eins", &level_dat("1", true));
        assert_eq!(imp(t.path()).unwrap().ordner, "Eins");
        welt(t.path(), "Zwei", &level_dat("2", true));
        assert!(matches!(imp(t.path()), Err(Fehler::MehrereWelten)));
        assert!(imp(Path::new("saves/Eins")).is_err(), "nur volle Pfade");
        // Bedrock: ebenfalls level.dat, aber mit acht Bytes davor und ohne „Data“
        let bedrock = t.path().join("b");
        fs::create_dir(&bedrock).unwrap();
        fs::write(
            bedrock.join("level.dat"),
            b"\x0a\0\0\0\x05\0\0\0\x0a\0\0\0\0",
        )
        .unwrap();
        assert!(matches!(imp(&bedrock), Err(Fehler::KeineWelt { .. })));
        assert_eq!(namen(ziel.path()), ["Eins"]);
    }

    #[test]
    fn import_aus_zip() {
        let (t, ziel) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let l = level_dat("Z", true);
        let imp = |dateien: &[(&str, &[u8])]| {
            let p = t.path().join("Meine Karte.zip");
            fs::write(&p, zip(dateien)).unwrap();
            mit_lauf(|l| importieren(&p, ziel.path(), l)).map(|n| n.ordner)
        };
        let gut = imp(&[
            ("Paket/Burg/level.dat", &l),
            ("Paket/Burg/region/r.0.0.mca", b"x"),
            ("Paket/Burg/session.lock", b"x"),
            ("Paket/Burg/datapacks/a/level.dat", b"x"),
            ("Paket/lies.txt", b"x"),
        ]);
        assert_eq!(gut.unwrap(), "Burg");
        let da = saves(ziel.path()).join("Burg");
        assert!(da.join("region/r.0.0.mca").is_file());
        assert!(!da.join("session.lock").exists() && !da.join("lies.txt").exists());
        assert_eq!(imp(&[("level.dat", &l)]).unwrap(), "Meine Karte");
        assert!(matches!(
            imp(&[("a/level.dat", &l), ("b/level.dat", &l)]),
            Err(Fehler::MehrereWelten)
        ));
        assert!(matches!(
            imp(&[("level.dat", b"quatsch")]),
            Err(Fehler::KeineWelt { .. })
        ));
        assert!(matches!(
            imp(&[("x.txt", b"x")]),
            Err(Fehler::KeineWelt { .. })
        ));
        for boese in ["../x", "/x", "a/../../x", "C:/x", "a\\..\\..\\x"] {
            assert!(
                matches!(
                    imp(&[("level.dat", &l), (boese, b"x")]),
                    Err(Fehler::Unsicher { .. })
                ),
                "{boese}"
            );
        }
        assert_eq!(namen(ziel.path()), ["Burg", "Meine Karte"]);
        assert_eq!(fs::read_dir(ziel.path()).unwrap().count(), 1);
    }
}
