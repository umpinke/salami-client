//! Sucht in Absturzbericht und Protokoll nach dem wahrscheinlichen Grund. Das Ergebnis ist immer nur
//! eine Vermutung und muss auch so gezeigt werden.

use crate::nutzung::Mod;
use crate::{im_hintergrund, App, Ergebnis};
use regex_lite::Regex;
use salami_core::lauf::{Endegrund, Lauf};
use salami_inhalte::metadaten::hat_klassen;
use serde::Serialize;
use std::fs::File;
use std::io::Read;
use uuid::Uuid;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Absturzart {
    /// Der eingestellte Arbeitsspeicher reichte nicht.
    SpeicherSpiel,
    /// Der Rechner hatte nicht genug frei.
    SpeicherRechner,
    /// Etwas verlangt ein neueres Java.
    JavaAlt,
    /// Eigene Java-Argumente, die dieses Java nicht versteht
    JavaArgument,
    /// Eine benötigte Mod fehlt.
    Fehlt,
    /// Mods passen nicht zu dieser Version oder nicht zueinander.
    Fassung,
    /// Grafiktreiber
    Grafik,
    PlatteVoll,
}

/// Eine verdächtige Mod und wo sie sich abschalten lässt
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Verdacht {
    pub name: String,
    #[serde(flatten)]
    pub ort: crate::nutzung::Modort,
}

/// `mod_name` verlangt `braucht`.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Verlangt {
    pub mod_name: String,
    pub braucht: String,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Deutung {
    pub art: Option<Absturzart>,
    pub mods: Vec<Verdacht>,
    pub verlangt: Vec<Verlangt>,
    /// Text der Protokollzeile, bei der man am besten anfängt zu lesen
    pub stelle: Option<String>,
}

const HOECHSTENS: u64 = 4 << 20;
/// Ohne Bericht zählt nur das Ende des Protokolls.
const ENDE: usize = 400;

impl App {
    /// Text des Absturzberichts. Der Pfad steht in einer Datei; gelesen wird nur, was im Spielordner oder
    /// im Laufordner liegt.
    pub fn absturzbericht(&self, l: &Lauf) -> Option<String> {
        let Some(Endegrund::Absturz { bericht: Some(b) }) = l.ende.as_ref().map(|e| &e.grund)
        else {
            return None;
        };
        let echt = b.canonicalize().ok()?;
        let erlaubt = [
            Some(l.spielordner.clone()),
            self.kern.laufordner(&l.id).ok(),
        ];
        let drin = erlaubt
            .iter()
            .flatten()
            .any(|o| o.canonicalize().is_ok_and(|o| echt.starts_with(o)));
        if !drin || !echt.is_file() {
            return None;
        }
        let mut bytes = vec![];
        let datei = File::open(echt).ok()?;
        datei.take(HOECHSTENS).read_to_end(&mut bytes).ok()?;
        Some(String::from_utf8_lossy(&bytes).into_owned())
    }

    /// Vermutet, woran ein Lauf gescheitert ist.
    pub async fn absturz_deuten(&self, lauf: &str) -> Ergebnis<Deutung> {
        let l = self.kern.lauf(lauf)?;
        let app = self.clone();
        im_hintergrund(move || {
            let bericht = app.absturzbericht(&l).unwrap_or_default();
            let a = app
                .kern
                .protokoll(&l.id, -(HOECHSTENS as i64), HOECHSTENS as usize);
            let protokoll = a.map(|a| a.text).unwrap_or_default();
            let profil = l.profil.parse::<Uuid>().ok();
            let mods = profil.and_then(|p| app.aktive_mods(p).ok());
            Ok(deuten(&bericht, &protokoll, &mods.unwrap_or_default()))
        })
        .await
    }
}

fn muster(m: &str) -> Regex {
    Regex::new(m).expect("festes Muster")
}

/// Kennungen, die der Launcher selbst stellt.
fn grundlage(id: &str) -> bool {
    matches!(
        id,
        "minecraft" | "fabricloader" | "fabric-loader" | "quilt_loader" | "forge" | "neoforge"
    )
}

fn deuten(bericht: &str, protokoll: &str, mods: &[Mod]) -> Deutung {
    let mut d = Deutung::default();
    let beides = [bericht, protokoll];
    // Farbzeichen von NeoForge stören die Muster.
    let farbe = muster("§.");
    let klar = farbe.replace_all(protokoll, "");

    d.verlangt = verlangt(&klar, &mut d.art, &mut d.stelle);
    let finden = |m: &str| -> Option<String> {
        let m = muster(m);
        beides
            .iter()
            .find_map(|t| m.find(t))
            .map(|f| f.as_str().to_owned())
    };
    if d.art.is_none() {
        for (art, m) in [
            (
                Absturzart::PlatteVoll,
                r"No space left on device|There is not enough space on the disk",
            ),
            (
                Absturzart::SpeicherRechner,
                r"insufficient memory for the Java Runtime Environment|Could not reserve enough space|Native memory allocation \([^)]*\) failed|unable to create native thread",
            ),
            (
                Absturzart::SpeicherSpiel,
                r"java\.lang\.OutOfMemoryError(?:: [\w ]+)?",
            ),
            (
                Absturzart::JavaAlt,
                r"has been compiled by a more recent version of the Java Runtime|java\.lang\.UnsupportedClassVersionError",
            ),
            (
                Absturzart::JavaArgument,
                r"Unrecognized (?:VM )?option[^\n]*|Invalid maximum heap size[^\n]*|Could not create the Java Virtual Machine",
            ),
            (
                Absturzart::Grafik,
                r"does not appear to support OpenGL|pixel format is not accelerated|Pixel format not accelerated|GLFW error 6554[23]|# C  \[(?:atio|atig|amdvlk|nvoglv|nvd3d|ig\d+|igxelp|libGLX_nvidia|radeonsi)[^\]]*\]",
            ),
        ] {
            if let Some(stelle) = finden(m) {
                d.art = Some(art);
                d.stelle = Some(stelle);
                break;
            }
        }
    }

    let kopf = bericht.split("-- System Details").next().unwrap_or("");
    let ende;
    let spur = if kopf.trim().is_empty() || !kopf.contains("\tat ") {
        let zeilen: Vec<_> = protokoll.lines().collect();
        ende = zeilen[zeilen.len().saturating_sub(ENDE)..].join("\n");
        &ende
    } else {
        kopf
    };
    // Zu wenig Speicher trifft irgendeine Mod, schuld ist sie deshalb nicht.
    let zufall = matches!(
        d.art,
        Some(
            Absturzart::SpeicherSpiel
                | Absturzart::SpeicherRechner
                | Absturzart::JavaArgument
                | Absturzart::PlatteVoll
                | Absturzart::Grafik
        )
    );
    if !zufall {
        d.mods = verdaechtige(spur, &d.verlangt, mods);
    }
    // Der Bericht nennt den Fehler in einer Zeile, die meist genauso im Protokoll steht.
    let erste = muster(r"(?m)^(?:Caused by: )?[\w$]+(?:\.[\w$]+)+(?:Exception|Error)\b[^\n]*");
    d.stelle = d
        .stelle
        .or_else(|| erste.find(spur).map(|f| f.as_str().to_owned()))
        .map(|s| s.trim().chars().take(160).collect())
        .filter(|s: &String| klar.contains(s.as_str()));
    d
}

/// Was die Loader über fehlende und unpassende Mods schreiben
fn verlangt(
    text: &str,
    art: &mut Option<Absturzart>,
    stelle: &mut Option<String>,
) -> Vec<Verlangt> {
    let mut raus: Vec<Verlangt> = vec![];
    let mut dazu = |mod_name: &str, id: &str, braucht: &str, fehlt: bool, zeile: &str| {
        let neu = if id == "java" {
            Absturzart::JavaAlt
        } else if fehlt && !grundlage(id) {
            Absturzart::Fehlt
        } else {
            Absturzart::Fassung
        };
        if art.is_none() {
            *art = Some(neu);
            *stelle = Some(zeile.to_owned());
        }
        let v = Verlangt {
            mod_name: mod_name.into(),
            braucht: braucht.into(),
        };
        if *art == Some(neu) && !raus.contains(&v) {
            raus.push(v);
        }
    };
    let fabric = muster(
        r"Mod '([^'\n]+)' \([^)\n]+\) \S+ requires [^\n]*? of (?:mod )?(?:'([^'\n]+)' \(([^)\n]+)\)|([^\s,]+)), ([^\n]*)",
    );
    for f in fabric.captures_iter(text) {
        let g = |n| f.get(n).map_or("", |m| m.as_str());
        let id = if g(3).is_empty() { g(4) } else { g(3) };
        let name = if g(2).is_empty() { id } else { g(2) };
        dazu(g(1), id, name, g(5).starts_with("which is missing"), g(0));
    }
    let unvertraeglich = muster(
        r"Mod '([^'\n]+)' \([^)\n]+\) \S+ is incompatible with [^\n]*? of (?:mod )?'([^'\n]+)' \(([^)\n]+)\)",
    );
    for f in unvertraeglich.captures_iter(text) {
        dazu(&f[1], &f[3], &f[2], false, &f[0]);
    }
    let forge = muster(
        r"Mod ID: '([^'\n]+)', Requested by: '([^'\n]+)', Expected range: '[^'\n]*', Actual version: '([^'\n]*)'",
    );
    for f in forge.captures_iter(text) {
        dazu(&f[2], &f[1], &f[1], f[3].contains("MISSING"), &f[0]);
    }
    let neoforge = muster(r"Mod (\S+) requires (\S+) [^\n]*\n\s*Currently, \S+ is ([^\n]+)");
    for f in neoforge.captures_iter(text) {
        dazu(
            &f[1],
            &f[2],
            &f[2],
            f[3].starts_with("not installed"),
            f[0].lines().next().unwrap_or(""),
        );
    }
    raus
}

/// Höchstens zwei, das Eindeutigste zuerst
fn verdaechtige(spur: &str, verlangt: &[Verlangt], mods: &[Mod]) -> Vec<Verdacht> {
    let mut raus: Vec<Verdacht> = vec![];
    let mut dazu = |m: &Mod| {
        let v = Verdacht {
            name: m.name.clone(),
            ort: m.ort.clone(),
        };
        // Fast alles baut auf ihr auf; genannt wird sie oft, schuld ist sie selten.
        if !m.bezug.ids.contains("fabric-api") && raus.len() < 2 && !raus.contains(&v) {
            raus.push(v);
        }
    };
    let nach_id = |id: &str| mods.iter().find(|m| m.bezug.ids.contains(id));
    let nach_datei = |name: &str| {
        mods.iter()
            .find(|m| m.pfad.file_name().is_some_and(|n| n == name))
    };

    // Wer etwas verlangt, das nicht da ist, hält den Start auf.
    for v in verlangt {
        let m = mods
            .iter()
            .find(|m| m.name == v.mod_name)
            .or_else(|| nach_id(&v.mod_name));
        m.into_iter().for_each(&mut dazu);
    }
    let ausdruecklich = muster(
        r"provided by '([\w.-]+)'|Mixin apply for mod ([\w-]+) failed|from mod ([\w-]+)|-- MOD ([\w-]+) --|Suspected Mods?: [^\n]*?\(([\w-]+)\)|\$(?:[a-z0-9]+\$)?([a-z][a-z0-9_-]+)\$",
    );
    for f in ausdruecklich.captures_iter(spur) {
        let id = (1..=6).find_map(|n| f.get(n)).map_or("", |m| m.as_str());
        nach_id(id).into_iter().for_each(&mut dazu);
    }
    let datei = muster(r"(?m)^\s*Mod File: (?:[^\n]*[/\\])?([^/\\\n]+\.jar)");
    for f in datei.captures_iter(spur) {
        nach_datei(&f[1]).into_iter().for_each(&mut dazu);
    }

    // Die innerste Ursache steht zuletzt.
    let zeile = muster(
        r"^\s*at (?:([^\s(]*)/)?([\w$.]+)\.[\w$<>]+\([^)]*\)(?:.*?~?\[([^\]:]+\.jar)[:\]])?",
    );
    let mut teile: Vec<Vec<&str>> = vec![vec![]];
    for z in spur.lines() {
        if z.trim_start().starts_with("Caused by:") {
            teile.push(vec![]);
        }
        teile.last_mut().expect("einer ist da").push(z);
    }
    let mut klassen: Vec<(String, Option<String>, Option<String>)> = vec![];
    for z in teile.iter().rev().flatten() {
        let Some(f) = zeile.captures(z) else { continue };
        let g = |n| f.get(n).map(|m| m.as_str().to_owned());
        if klassen.len() < 60 && !allgemein(&f[2]) {
            // Forge nennt die Mod vor der Klasse: TRANSFORMER/create@6.0/com.…
            let id = g(1).and_then(|w| Some(w.rsplit('/').next()?.split('@').next()?.to_owned()));
            klassen.push((g(2).unwrap_or_default(), g(3), id));
        }
    }
    let namen: Vec<String> = klassen.iter().map(|k| k.0.clone()).collect();
    let tabelle: Vec<Vec<bool>> = match namen.is_empty() {
        true => vec![],
        false => mods.iter().map(|m| hat_klassen(&m.pfad, &namen)).collect(),
    };
    for (n, (_, jar, id)) in klassen.iter().enumerate() {
        let m = id
            .as_deref()
            .and_then(nach_id)
            .or_else(|| jar.as_deref().and_then(nach_datei))
            .or_else(|| {
                mods.iter()
                    .zip(&tabelle)
                    .find(|(_, t)| t[n])
                    .map(|(m, _)| m)
            });
        m.into_iter().for_each(&mut dazu);
    }
    raus
}

/// Spiel, Java, Loader und verbreitete Bibliotheken
fn allgemein(klasse: &str) -> bool {
    [
        "java.",
        "javax.",
        "jdk.",
        "sun.",
        "com.sun.",
        "net.minecraft.",
        "com.mojang.",
        "net.fabricmc.",
        "org.quiltmc.",
        "org.spongepowered.",
        "com.llamalad7.",
        "org.lwjgl.",
        "cpw.mods.",
        "net.minecraftforge.",
        "net.neoforged.",
        "it.unimi.",
        "io.netty.",
        "com.google.",
        "org.apache.",
        "org.objectweb.",
        "kotlin.",
    ]
    .iter()
    .any(|a| klasse.starts_with(a))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::nutzung::Modort;
    use salami_inhalte::metadaten::Bezug;
    use std::io::Write;
    use std::path::Path;

    fn eine(o: &Path, id: &str, name: &str, klassen: &[&str]) -> Mod {
        let pfad = o.join(format!("{id}-1.jar"));
        let mut z = zip::ZipWriter::new(File::create(&pfad).unwrap());
        for k in klassen {
            let opt = zip::write::SimpleFileOptions::default();
            z.start_file(format!("{}.class", k.replace('.', "/")), opt)
                .unwrap();
            z.write_all(b"x").unwrap();
        }
        z.finish().unwrap();
        Mod {
            name: name.into(),
            ort: Modort::Eigene { kennung: id.into() },
            pfad,
            bezug: Bezug {
                ids: [id.to_owned()].into(),
                braucht: Default::default(),
            },
        }
    }

    fn namen(d: &Deutung) -> Vec<&str> {
        d.mods.iter().map(|m| m.name.as_str()).collect()
    }

    #[test]
    fn schuldige_mod() {
        let o = tempfile::tempdir().unwrap();
        let mods = [
            eine(o.path(), "fabric-api", "Fabric API", &["net.fabricmc.X"]),
            eine(
                o.path(),
                "karte",
                "Karte",
                &["com.karte.Bild", "com.karte.Bild$1"],
            ),
            eine(o.path(), "huete", "Hüte", &["de.huete.Hut"]),
        ];
        let d = |b: &str, p: &str| deuten(b, p, &mods);
        // Die innerste Ursache zählt vor der äußeren.
        let b = "---- Minecraft Crash Report ----\nDescription: x\n\njava.lang.RuntimeException: aussen\n\tat de.huete.Hut.malen(Hut.java:1)\nCaused by: java.lang.NullPointerException: innen\n\tat net.minecraft.class_1.a(class_1.java:1)\n\tat com.karte.Bild$1.b(Bild.java:3)\n\n-- System Details --\n\tkarte: Karte 1\n";
        let a = d(
            b,
            "[18:00:00] [main/ERROR]: x\njava.lang.RuntimeException: aussen\n",
        );
        assert_eq!(namen(&a), ["Karte", "Hüte"]);
        assert_eq!(
            a.stelle.as_deref(),
            Some("java.lang.RuntimeException: aussen")
        );
        // Mixins heißen nach ihrer Mod, Forge nennt sie vor der Klasse oder in Klammern.
        for zeile in [
            "\tat net.minecraft.class_1.handler$zza000$karte$malen(class_1.java:55)",
            "\tat TRANSFORMER/karte@1.0/unbekannt.A.b(A.java:3) ~[karte-1.jar%23:?]",
            "\tat unbekannt.A.b(A.java:3) ~[karte-1.jar:?] {}",
            "\tat x.y.z(A.java)\nCould not execute entrypoint stage 'main' due to errors, provided by 'karte' at 'x'",
            "\tat x.y.z(A.java)\n-- MOD karte --",
        ] {
            assert_eq!(namen(&d(&format!("java.lang.Error: x\n{zeile}\n"), "")), ["Karte"], "{zeile}");
        }
        // Nichts gefunden heißt nichts behaupten.
        let a = d(
            "java.lang.Error: x\n\tat net.minecraft.class_1.a(A.java:1)\n",
            "",
        );
        assert_eq!(a, Deutung::default());
        assert_eq!(deuten("", "", &[]), Deutung::default());
    }

    #[test]
    fn gruende_ohne_mod() {
        let o = tempfile::tempdir().unwrap();
        let mods = [eine(o.path(), "karte", "Karte", &["com.karte.Bild"])];
        for (text, art) in [
            ("java.lang.OutOfMemoryError: Java heap space\n\tat com.karte.Bild.a(B.java:1)", Absturzart::SpeicherSpiel),
            ("# There is insufficient memory for the Java Runtime Environment to continue.", Absturzart::SpeicherRechner),
            ("Error occurred during initialization of VM\nCould not reserve enough space for 9000000KB object heap", Absturzart::SpeicherRechner),
            ("Unrecognized VM option 'UseQuatsch'\nError: Could not create the Java Virtual Machine.", Absturzart::JavaArgument),
            ("# Problematic frame:\n# C  [nvoglv64.dll+0x1234]", Absturzart::Grafik),
            ("java.io.IOException: No space left on device", Absturzart::PlatteVoll),
        ] {
            let d = deuten("", text, &mods);
            assert_eq!(d.art, Some(art), "{text}");
            assert!(d.mods.is_empty(), "{text}: keine Mod beschuldigen");
            assert!(d.stelle.is_some());
        }
        let d = deuten("", "Exception in thread \"main\" java.lang.UnsupportedClassVersionError: com/karte/Bild has been compiled by a more recent version of the Java Runtime\n\tat com.karte.Bild.a(B.java)", &mods);
        assert_eq!(
            (d.art, namen(&d)),
            (Some(Absturzart::JavaAlt), vec!["Karte"])
        );
    }

    #[test]
    fn fehlende_und_unpassende() {
        let o = tempfile::tempdir().unwrap();
        let mods = [eine(o.path(), "karte", "Karte", &[])];
        let p = |t: &str| {
            let d = deuten("", t, &mods);
            let v: Vec<_> = d
                .verlangt
                .iter()
                .map(|v| (v.mod_name.clone(), v.braucht.clone()))
                .collect();
            assert_eq!(namen(&d), ["Karte"], "{t}");
            (d.art.unwrap(), v)
        };
        let paar = |a: &str, b: &str| vec![(a.to_owned(), b.to_owned())];
        use Absturzart::*;
        assert_eq!(
            p("[main/ERROR]: Incompatible mods found!\n\t - Mod 'Karte' (karte) 1.0 requires any version of fabric-api, which is missing!"),
            (Fehlt, paar("Karte", "fabric-api"))
        );
        assert_eq!(
            p("\t - Mod 'Karte' (karte) 1.0 requires version 2.0 or later of mod 'Hüte' (huete), but only the wrong version is present: 1.0!"),
            (Fassung, paar("Karte", "Hüte"))
        );
        assert_eq!(
            p("\t - Mod 'Karte' (karte) 1.0 requires version 1.20.1 of 'Minecraft' (minecraft), but only the wrong version is present: 1.21!"),
            (Fassung, paar("Karte", "Minecraft"))
        );
        assert_eq!(
            p("\t - Mod 'Karte' (karte) 1.0 requires version 25 or later of 'OpenJDK 64-Bit Server VM' (java), but only the wrong version is present: 21!").0,
            JavaAlt
        );
        assert_eq!(
            p("Missing or unsupported mandatory dependencies:\n\tMod ID: 'jei', Requested by: 'karte', Expected range: '[15,)', Actual version: '[MISSING]'"),
            (Fehlt, paar("karte", "jei"))
        );
        assert_eq!(
            p("- Mod §ekarte§r requires §6jei§r 15 or above§r\n§7Currently, §6jei§r§7 is not installed§r"),
            (Fehlt, paar("karte", "jei"))
        );
    }
}
