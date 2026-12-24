//! Mods für Forge und NeoForge. Beide lesen nur den Ordner `mods`, in den auch der Spieler Dateien legt.
//! Der Launcher merkt sich deshalb in `.salami-managed-mods.json`, welche von ihm sind.

use crate::datei;
use crate::pfade::relativ;
use crate::{Ergebnis, Fehler, Hinweis};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

const LISTE: &str = ".salami-managed-mods.json";

/// Bringt `mods/` auf den Stand von `mods`. Frühere Dateien des Launchers, die weg müssen oder sich
/// geändert haben, kommen nach `papierkorb`; Dateien des Spielers bleiben immer, wie sie sind.
pub fn ablegen(spielordner: &Path, mods: &[PathBuf], papierkorb: &Path) -> Ergebnis<Vec<Hinweis>> {
    let liste = spielordner.join(LISTE);
    let ordner = spielordner.join("mods");
    let alte = eigene(&liste);
    let mut neue = BTreeMap::new();
    let mut hinweise = vec![];
    for m in mods {
        let name = m.file_name().and_then(|n| n.to_str()).unwrap_or_default();
        if !einfach(name) {
            return Err(Fehler::datei(m, "kein brauchbarer Dateiname"));
        }
        let da = ordner.join(name);
        // symlink_metadata: auch eine Verknüpfung ins Leere gehört dem Spieler.
        if !alte.iter().any(|a| a == name) && fs::symlink_metadata(&da).is_ok() {
            if !gleich(m, &da)? {
                hinweise.push(Hinweis::ModVomSpieler { datei: name.into() });
            }
            continue;
        }
        neue.insert(name.to_owned(), m);
    }
    if alte.is_empty() && neue.is_empty() {
        return Ok(hinweise);
    }

    // Erst alles Alte und Neue vermerken: bricht es mittendrin ab, räumt der nächste Start auf.
    let mut alle: Vec<_> = alte.iter().chain(neue.keys()).collect();
    alle.sort();
    alle.dedup();
    vermerken(&liste, &alle)?;
    let bleiben: Vec<_> = neue.keys().cloned().collect();
    for name in &alte {
        let da = ordner.join(name);
        let bleibt = match neue.get(name) {
            Some(m) => gleich(m, &da)?,
            None => false,
        };
        if bleibt {
            neue.remove(name);
        } else if da.is_file() {
            weglegen(&da, papierkorb)?;
        }
    }
    for (name, m) in &neue {
        datei::kopieren(m, &ordner.join(name))?;
    }
    vermerken(&liste, &bleiben).map(|()| hinweise)
}

/// Nur einfache Dateinamen; alles andere in der Liste zählt nicht.
fn eigene(liste: &Path) -> Vec<String> {
    let mut namen: Vec<String> = fs::read(liste)
        .ok()
        .and_then(|d| serde_json::from_slice::<Vec<serde_json::Value>>(&d).ok())
        .unwrap_or_default()
        .iter()
        .filter_map(|n| n.as_str())
        .filter(|n| einfach(n))
        .map(Into::into)
        .collect();
    namen.sort();
    namen.dedup();
    namen
}

fn einfach(name: &str) -> bool {
    !name.contains('/') && relativ(name).is_ok()
}

fn vermerken(liste: &Path, namen: &[impl serde::Serialize]) -> Ergebnis<()> {
    let daten = serde_json::to_vec_pretty(namen).expect("Namen sind JSON");
    datei::schreiben(liste, &daten)
}

fn gleich(a: &Path, b: &Path) -> Ergebnis<bool> {
    let laenge = |p| {
        fs::metadata(p)
            .ok()
            .filter(|m| m.is_file())
            .map(|m| m.len())
    };
    if laenge(b).is_none() || laenge(a) != laenge(b) {
        return Ok(false);
    }
    Ok(datei::sha512_datei(a)? == datei::sha512_datei(b)?)
}

fn weglegen(datei: &Path, papierkorb: &Path) -> Ergebnis<()> {
    let name = datei.file_name().unwrap_or_default().to_string_lossy();
    let ziel = (0..)
        .map(|n| match n {
            0 => papierkorb.join(&*name),
            n => papierkorb.join(format!("{n}-{name}")),
        })
        .find(|z| fs::symlink_metadata(z).is_err())
        .expect("eine Zahl ist frei");
    datei::verschieben(datei, &ziel)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn namen(o: &Path) -> Vec<String> {
        let mut n: Vec<_> = fs::read_dir(o)
            .into_iter()
            .flatten()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        n.sort();
        n
    }

    #[test]
    fn nur_eigene_mods_werden_ersetzt() {
        let o = tempfile::tempdir().unwrap();
        let (spiel, quelle, korb) = (
            o.path().join("spiel"),
            o.path().join("quelle"),
            o.path().join("korb"),
        );
        let mod_datei = |name: &str, inhalt: &str| {
            let p = quelle.join(name);
            datei::schreiben(&p, inhalt.as_bytes()).unwrap();
            p
        };
        let da = |name: &str| fs::read_to_string(spiel.join("mods").join(name)).unwrap();
        datei::schreiben(&spiel.join("mods/spieler.jar"), b"meins").unwrap();
        datei::schreiben(&spiel.join("mods/x.jar"), b"auch meins").unwrap();
        datei::schreiben(&o.path().join("aussen.jar"), b"fremd").unwrap();

        let (a, b, x) = (
            mod_datei("a.jar", "a1"),
            mod_datei("b.jar", "b1"),
            mod_datei("x.jar", "vom Launcher"),
        );
        let hinweise = ablegen(&spiel, &[a.clone(), b.clone(), x], &korb).unwrap();
        let datei = "x.jar".to_owned();
        assert_eq!(hinweise, [Hinweis::ModVomSpieler { datei }]);
        assert_eq!(
            (da("a.jar"), da("x.jar")),
            ("a1".into(), "auch meins".into())
        );
        let liste = spiel.join(LISTE);
        assert_eq!(eigene(&liste), ["a.jar", "b.jar"]);

        // Unsinn in der Liste verlässt den Ordner nie; a ändert sich, b fällt weg.
        fs::write(
            &liste,
            r#"["../../aussen.jar","../x.jar","/etc/passwd","a.jar","b.jar",7]"#,
        )
        .unwrap();
        mod_datei("a.jar", "a2");
        ablegen(&spiel, &[a], &korb).unwrap();
        assert_eq!(da("a.jar"), "a2");
        assert_eq!(namen(&korb), ["a.jar", "b.jar"]);
        assert_eq!(eigene(&liste), ["a.jar"]);
        assert!(o.path().join("aussen.jar").exists());

        // Wechsel weg von Forge: nur der Spieler behält etwas.
        ablegen(&spiel, &[], &korb).unwrap();
        assert_eq!(namen(&spiel.join("mods")), ["spieler.jar", "x.jar"]);
        assert_eq!(namen(&korb), ["1-a.jar", "a.jar", "b.jar"]);
        assert!(eigene(&liste).is_empty());
        assert_eq!(da("spieler.jar"), "meins");
    }

    #[test]
    fn ohne_mods_entsteht_nichts() {
        let o = tempfile::tempdir().unwrap();
        ablegen(o.path(), &[], &o.path().join("korb")).unwrap();
        assert!(namen(o.path()).is_empty());
    }
}
