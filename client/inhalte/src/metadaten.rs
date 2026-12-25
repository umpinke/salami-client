//! Was eine Datei über sich selbst sagt: Fabric, Quilt, Forge und NeoForge, dazu Pakete.

use crate::{Ergebnis, Fehler};
use salami_daten::modell::{InhaltArt, Lader};
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeSet;
use std::fs::File;
use std::io::{BufReader, Read, Seek};
use std::path::Path;
use zip::ZipArchive;

const HOECHSTENS: u64 = 1 << 20;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Modangaben {
    pub lader: Lader,
    pub id: String,
    pub name: String,
    pub version: String,
    pub beschreibung: String,
}

/// Angaben für jeden Loader, den die Datei unterstützt. Leer, wenn es keine Mod ist.
pub fn mod_lesen(pfad: &Path) -> Ergebnis<Vec<Modangaben>> {
    let datei = File::open(pfad).map_err(|e| Fehler::datei(pfad, e))?;
    Ok(ZipArchive::new(BufReader::new(datei))
        .map(|mut z| angaben(&mut z))
        .unwrap_or_default())
}

/// Text eines Eintrags; Fehlendes, Riesiges und Unlesbares ist `None`.
fn text<R: Read + Seek>(zip: &mut ZipArchive<R>, name: &str) -> Option<String> {
    let mut daten = vec![];
    zip.by_name(name)
        .ok()?
        .take(HOECHSTENS + 1)
        .read_to_end(&mut daten)
        .ok()?;
    if daten.len() as u64 > HOECHSTENS {
        return None;
    }
    let text = String::from_utf8_lossy(&daten);
    Some(text.trim_start_matches('\u{feff}').to_owned())
}

/// Manche Mods haben echte Zeilenumbrüche in Texten. Der Loader nimmt das hin.
fn json_nachsichtig(text: &str) -> Option<Value> {
    serde_json::from_str(text).ok().or_else(|| {
        let mut im_text = false;
        let mut flucht = false;
        let sauber: String = text
            .chars()
            .map(|c| {
                if im_text && c.is_control() {
                    return ' ';
                }
                match c {
                    _ if flucht => flucht = false,
                    '\\' => flucht = im_text,
                    '"' => im_text = !im_text,
                    _ => {}
                }
                c
            })
            .collect();
        serde_json::from_str(&sauber).ok()
    })
}

fn angaben<R: Read + Seek>(zip: &mut ZipArchive<R>) -> Vec<Modangaben> {
    let mut alle = vec![];
    let mut dazu =
        |lader, id: Option<&str>, name: Option<&str>, version: Option<&str>, b: Option<&str>| {
            if let Some(id) = id.filter(|i| !i.is_empty()) {
                alle.push(Modangaben {
                    lader,
                    id: id.into(),
                    name: name.unwrap_or(id).into(),
                    version: version.unwrap_or_default().into(),
                    beschreibung: b.unwrap_or_default().trim().into(),
                });
            }
        };
    if let Some(j) = text(zip, "fabric.mod.json").and_then(|t| json_nachsichtig(&t)) {
        let f = |n: &str| j[n].as_str();
        dazu(
            Lader::Fabric,
            f("id"),
            f("name"),
            f("version"),
            f("description"),
        );
    }
    if let Some(j) = text(zip, "quilt.mod.json").and_then(|t| json_nachsichtig(&t)) {
        let q = &j["quilt_loader"];
        let m = &q["metadata"];
        dazu(
            Lader::Quilt,
            q["id"].as_str(),
            m["name"].as_str(),
            q["version"].as_str(),
            m["description"].as_str(),
        );
    }
    for (datei, lader) in [
        ("META-INF/mods.toml", Lader::Forge),
        ("META-INF/neoforge.mods.toml", Lader::NeoForge),
    ] {
        let Some(t) = text(zip, datei).and_then(|t| toml::from_str::<toml::Table>(&t).ok()) else {
            continue;
        };
        let Some(m) = t.get("mods").and_then(|m| m.get(0)) else {
            continue;
        };
        let f = |n: &str| m.get(n).and_then(|w| w.as_str());
        // Der Platzhalter meint die Angabe im Jar-Manifest.
        let version = match f("version") {
            Some(v) if v.contains("${") => text(zip, "META-INF/MANIFEST.MF").and_then(|t| {
                let zeile = |z: &str| {
                    z.strip_prefix("Implementation-Version:")
                        .map(str::trim)
                        .map(str::to_owned)
                };
                t.lines().find_map(zeile)
            }),
            v => v.map(str::to_owned),
        };
        dazu(
            lader,
            f("modId"),
            f("displayName"),
            version.as_deref(),
            f("description"),
        );
    }
    if let Some(j) = text(zip, "mcmod.info").and_then(|t| json_nachsichtig(&t)) {
        // Zwei Formen: Liste oder Objekt mit `modList`
        let m = j.get(0).unwrap_or(&j["modList"][0]);
        let f = |n: &str| m[n].as_str();
        dazu(
            Lader::Forge,
            f("modid"),
            f("name"),
            f("version"),
            f("description"),
        );
    }
    alle
}

/// Mit welchen Kennungen eine Mod andere versorgt und welche sie selbst verlangt.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Bezug {
    /// Eigene, mitgebrachte und ersetzte Mods
    pub ids: BTreeSet<String>,
    /// Pflicht, ohne das Mitgebrachte
    pub braucht: BTreeSet<String>,
}

/// Größer ist keine mitgebrachte Mod.
const INNEN_HOECHSTENS: u64 = 64 << 20;

/// Kaputtes und Fehlendes hat keinen Bezug.
pub fn bezug(pfad: &Path, lader: &[Lader]) -> Bezug {
    let mut b = Bezug::default();
    if let Some(mut zip) = File::open(pfad)
        .ok()
        .and_then(|d| ZipArchive::new(BufReader::new(d)).ok())
    {
        bezug_sammeln(&mut zip, lader, &mut b, 0);
    }
    let Bezug { ids, braucht } = &mut b;
    braucht.retain(|x| !ids.contains(x));
    b
}

fn bezug_sammeln<R: Read + Seek>(
    zip: &mut ZipArchive<R>,
    lader: &[Lader],
    b: &mut Bezug,
    tiefe: u8,
) {
    let mut innen: Vec<String> = vec![];
    // Kennungen stehen als Text oder als Objekt mit `id`.
    let namen = |w: &Value| -> Vec<String> {
        let id = |w: &Value| w.as_str().or(w["id"].as_str()).map(str::to_owned);
        w.as_array().into_iter().flatten().filter_map(id).collect()
    };
    let wege = |w: &Value, feld: &str| -> Vec<String> {
        let weg = |w: &Value| w.as_str().or(w[feld].as_str()).map(str::to_owned);
        w.as_array().into_iter().flatten().filter_map(weg).collect()
    };
    if lader.contains(&Lader::Fabric) {
        if let Some(j) = text(zip, "fabric.mod.json").and_then(|t| json_nachsichtig(&t)) {
            b.ids.extend(j["id"].as_str().map(Into::into));
            b.ids.extend(namen(&j["provides"]));
            if let (0, Some(d)) = (tiefe, j["depends"].as_object()) {
                b.braucht.extend(d.keys().cloned());
            }
            innen.extend(wege(&j["jars"], "file"));
        }
    }
    if lader.contains(&Lader::Quilt) {
        if let Some(j) = text(zip, "quilt.mod.json").and_then(|t| json_nachsichtig(&t)) {
            let q = &j["quilt_loader"];
            b.ids.extend(q["id"].as_str().map(Into::into));
            b.ids.extend(namen(&q["provides"]));
            if let (0, Some(l)) = (tiefe, q["depends"].as_array()) {
                let pflicht = l.iter().filter(|d| d["optional"] != Value::Bool(true));
                b.braucht.extend(namen(&pflicht.cloned().collect()));
            }
            innen.extend(wege(&q["jars"], "file"));
        }
    }
    for (datei, art) in [
        ("META-INF/mods.toml", Lader::Forge),
        ("META-INF/neoforge.mods.toml", Lader::NeoForge),
    ] {
        if !lader.contains(&art) {
            continue;
        }
        let Some(t) = text(zip, datei).and_then(|t| toml::from_str::<toml::Table>(&t).ok()) else {
            continue;
        };
        let mods = t.get("mods").and_then(|m| m.as_array());
        let ids = mods.into_iter().flatten().filter_map(|m| m.get("modId"));
        b.ids
            .extend(ids.filter_map(|i| i.as_str()).map(str::to_owned));
        let je_mod = t.get("dependencies").and_then(|d| d.as_table());
        for d in je_mod
            .filter(|_| tiefe == 0)
            .into_iter()
            .flat_map(|d| d.values())
            .filter_map(|l| l.as_array())
            .flatten()
        {
            let f = |n: &str| d.get(n).and_then(|w| w.as_str());
            let pflicht = match (d.get("mandatory").and_then(|m| m.as_bool()), f("type")) {
                (_, Some(art)) => art.eq_ignore_ascii_case("required"),
                (Some(m), _) => m,
                _ => true,
            };
            let hier = !f("side").is_some_and(|s| s.eq_ignore_ascii_case("server"));
            if pflicht && hier {
                b.braucht.extend(f("modId").map(Into::into));
            }
        }
        let j = text(zip, "META-INF/jarjar/metadata.json").and_then(|t| json_nachsichtig(&t));
        innen.extend(j.iter().flat_map(|j| wege(&j["jars"], "path")));
    }
    if tiefe >= 3 {
        return;
    }
    innen.sort();
    innen.dedup();
    for weg in innen {
        let mut daten = vec![];
        let gelesen = match zip.by_name(&weg) {
            Ok(e) if e.size() <= INNEN_HOECHSTENS => {
                e.take(INNEN_HOECHSTENS).read_to_end(&mut daten).is_ok()
            }
            _ => false,
        };
        if gelesen {
            if let Ok(mut z) = ZipArchive::new(std::io::Cursor::new(daten)) {
                bezug_sammeln(&mut z, lader, b, tiefe + 1);
            }
        }
    }
}

/// Welche dieser Klassen stecken in der Datei? Mit Punkten, wie in einer Fehlerspur
pub fn hat_klassen(pfad: &Path, klassen: &[String]) -> Vec<bool> {
    let zip = File::open(pfad)
        .ok()
        .and_then(|d| ZipArchive::new(BufReader::new(d)).ok());
    let hat = |k: &String| {
        let name = format!("{}.class", k.replace('.', "/"));
        zip.as_ref()
            .is_some_and(|z| z.index_for_name(&name).is_some())
    };
    klassen.iter().map(hat).collect()
}

/// Was für ein Inhalt ist diese Datei (oder dieser Ordner)?
pub fn art_erkennen(pfad: &Path) -> Ergebnis<InhaltArt> {
    let unbekannt = || Fehler::UnbekannteDatei {
        datei: pfad
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into(),
    };
    let hat: Box<dyn Fn(&str) -> bool> = if pfad.is_dir() {
        Box::new(|n| pfad.join(n).exists())
    } else {
        let datei = File::open(pfad).map_err(|e| Fehler::datei(pfad, e))?;
        let zip = ZipArchive::new(BufReader::new(datei)).map_err(|_| unbekannt())?;
        let namen: Vec<String> = zip.file_names().map(str::to_owned).collect();
        Box::new(move |n| {
            namen
                .iter()
                .any(|x| x == n || x.strip_prefix(n).is_some_and(|r| r.starts_with('/')))
        })
    };
    let ist_mod = [
        "fabric.mod.json",
        "quilt.mod.json",
        "META-INF/mods.toml",
        "META-INF/neoforge.mods.toml",
        "mcmod.info",
    ]
    .iter()
    .any(|n| hat(n));
    if ist_mod {
        Ok(InhaltArt::Mod)
    } else if hat("shaders") {
        Ok(InhaltArt::Shader)
    } else if hat("pack.mcmeta") && hat("data") && !hat("assets") {
        Ok(InhaltArt::Datenpaket)
    } else if hat("pack.mcmeta") {
        Ok(InhaltArt::Ressourcenpaket)
    } else if pfad.extension().is_some_and(|e| e == "jar") {
        // Alte Forge-Mods ohne Beschreibung
        Ok(InhaltArt::Mod)
    } else {
        Err(unbekannt())
    }
}

/// Was in einer ZIP-Datei steckt, ohne sie zu entpacken
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Zipart {
    Modpack,
    Welt,
    Inhalt(InhaltArt),
}

/// `None`: kein ZIP oder nichts, was der Launcher kennt.
pub fn zipart(pfad: &Path) -> Option<Zipart> {
    let zip = ZipArchive::new(BufReader::new(File::open(pfad).ok()?)).ok()?;
    let hat = |n: &str| zip.file_names().any(|x| x == n);
    // Alle drei liegen immer ganz oben. `manifest.json` allein benutzen auch andere Programme.
    let pack = hat("modrinth.index.json")
        || hat("profile.json")
        || hat("manifest.json") && !pfad.extension().is_some_and(|e| e == "jar");
    if pack && !hat("fabric.mod.json") {
        return Some(Zipart::Modpack);
    }
    if let Ok(art) = art_erkennen(pfad) {
        return Some(Zipart::Inhalt(art));
    }
    // So tief sucht auch der Import.
    let welt = zip.file_names().any(|n| {
        let n = n.replace('\\', "/");
        n.rsplit('/').next() == Some("level.dat") && n.matches('/').count() <= 3
    });
    welt.then_some(Zipart::Welt)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::archiv::tests::zip;
    use std::io::Cursor;

    fn lesen(dateien: &[(&str, &[u8])]) -> Vec<Modangaben> {
        angaben(&mut ZipArchive::new(Cursor::new(zip(dateien))).unwrap())
    }

    #[test]
    fn alle_loader() {
        let a = lesen(&[
            ("fabric.mod.json", b"\xef\xbb\xbf{\"id\":\"a\",\"name\":\"A\",\"version\":\"1\",\"description\":\"x\ny \\\"z\\\"\"}"),
            ("quilt.mod.json", br#"{"quilt_loader":{"id":"a","version":"2","metadata":{"name":"Q"}}}"#),
            ("META-INF/mods.toml", b"modLoader=\"javafml\"\n[[mods]]\nmodId=\"a\"\nversion=\"${file.jarVersion}\"\ndescription='''\nLang\n'''"),
            ("META-INF/MANIFEST.MF", b"Manifest-Version: 1.0\r\nImplementation-Version: 3.4\r\n"),
            ("META-INF/neoforge.mods.toml", b"[[mods]]\nmodId=\"n\"\nversion=\"5\"\ndisplayName=\"N\""),
            ("mcmod.info", br#"{"modList":[{"modid":"alt","version":"6"}]}"#),
        ]);
        let kurz: Vec<_> = a
            .iter()
            .map(|m| (m.lader, m.id.as_str(), m.name.as_str(), m.version.as_str()))
            .collect();
        assert_eq!(
            kurz,
            [
                (Lader::Fabric, "a", "A", "1"),
                (Lader::Quilt, "a", "Q", "2"),
                (Lader::Forge, "a", "a", "3.4"),
                (Lader::NeoForge, "n", "N", "5"),
                (Lader::Forge, "alt", "alt", "6"),
            ]
        );
        assert_eq!(a[0].beschreibung, "x y \"z\"");
        assert_eq!(a[2].beschreibung, "Lang");
    }

    #[test]
    fn riesiges_und_kaputtes_zaehlt_nicht() {
        let gross = format!(r#"{{"id":"a","x":"{}"}}"#, "y".repeat(2 << 20));
        assert!(lesen(&[("fabric.mod.json", gross.as_bytes())]).is_empty());
        assert!(lesen(&[
            ("fabric.mod.json", b"[]"),
            ("META-INF/mods.toml", b"mods=3")
        ])
        .is_empty());
    }

    #[test]
    fn bezug_je_loader() {
        let o = tempfile::tempdir().unwrap();
        let p = o.path().join("a.jar");
        let innen = zip(&[(
            "fabric.mod.json",
            br#"{"id":"modul","depends":{"egal":"*"}}"#,
        )]);
        let menge = |l: &[&str]| -> BTreeSet<String> { l.iter().map(|s| s.to_string()).collect() };
        std::fs::write(
            &p,
            zip(&[
                ("fabric.mod.json", br#"{"id":"a","provides":["alt"],"jars":[{"file":"i/m.jar"}],"depends":{"modul":"*","fabric-api":">=1","minecraft":"~1.21"},"suggests":{"x":"*"}}"#),
                ("i/m.jar", &innen),
                ("META-INF/mods.toml", b"[[mods]]\nmodId=\"f\"\n[[dependencies.f]]\nmodId=\"jei\"\nmandatory=true\n[[dependencies.f]]\nmodId=\"rei\"\nmandatory=false\n[[dependencies.f]]\nmodId=\"srv\"\nmandatory=true\nside=\"SERVER\""),
                ("META-INF/neoforge.mods.toml", b"[[mods]]\nmodId=\"n\"\n[[dependencies.n]]\nmodId=\"kiwi\"\ntype=\"required\"\n[[dependencies.n]]\nmodId=\"x\"\ntype=\"optional\""),
                ("com/a/B.class", b""),
            ]),
        )
        .unwrap();
        let b = bezug(&p, &[Lader::Fabric]);
        assert_eq!(b.ids, menge(&["a", "alt", "modul"]));
        assert_eq!(b.braucht, menge(&["fabric-api", "minecraft"]));
        assert_eq!(bezug(&p, &[Lader::Forge]).braucht, menge(&["jei"]));
        assert_eq!(bezug(&p, &[Lader::NeoForge]).braucht, menge(&["kiwi"]));
        let klassen = ["com.a.B".to_owned(), "com.a.C".to_owned()];
        assert_eq!(hat_klassen(&p, &klassen), [true, false]);
        assert_eq!(
            bezug(&o.path().join("weg.jar"), &[Lader::Fabric]),
            Bezug::default()
        );
    }

    #[test]
    fn zip_erkennen() {
        let o = tempfile::tempdir().unwrap();
        let art = |name: &str, dateien: &[(&str, &str)]| {
            let p = o.path().join(name);
            let dateien: Vec<_> = dateien.iter().map(|(n, d)| (*n, d.as_bytes())).collect();
            std::fs::write(&p, zip(&dateien)).unwrap();
            zipart(&p)
        };
        use Zipart::*;
        assert_eq!(
            art(
                "a.zip",
                &[("manifest.json", "{}"), ("overrides/saves/w/level.dat", "")]
            ),
            Some(Modpack)
        );
        assert_eq!(
            art("a.salamipack", &[("profile.json", "{}")]),
            Some(Modpack)
        );
        assert_eq!(
            art(
                "w.zip",
                &[("Neue Welt/level.dat", ""), ("Neue Welt/datapacks/x", "")]
            ),
            Some(Welt)
        );
        assert_eq!(art("t.zip", &[("a/b/c/d/level.dat", "")]), None);
        assert_eq!(
            art("s.zip", &[("shaders/x.fsh", "")]),
            Some(Inhalt(InhaltArt::Shader))
        );
        assert_eq!(
            art(
                "m.jar",
                &[("fabric.mod.json", "{}"), ("profile.json", "{}")]
            ),
            Some(Inhalt(InhaltArt::Mod))
        );
        assert_eq!(art("x.zip", &[("bilder/a.png", "")]), None);
        std::fs::write(o.path().join("k.zip"), "kein ZIP").unwrap();
        assert_eq!(zipart(&o.path().join("k.zip")), None);
    }
}
