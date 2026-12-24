//! Versionsmanifest von Mojang samt Regeln und Vererbung (`inheritsFrom`).

use crate::datei::Pruefsumme;
use crate::pfade::relativ;
use crate::system::{Bauart, Plattform};
use crate::{Ergebnis, Fehler};
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::collections::{BTreeMap, HashSet};
use std::path::PathBuf;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub id: String,
    #[serde(rename = "type", default)]
    pub art: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub inherits_from: Option<String>,
    pub main_class: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub minecraft_arguments: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub arguments: Option<Argumente>,
    #[serde(default)]
    pub libraries: Vec<Bibliothek>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub asset_index: Option<Verweis>,
    #[serde(default)]
    pub downloads: BTreeMap<String, Verweis>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub java_version: Option<JavaAngabe>,
    #[serde(default)]
    pub logging: BTreeMap<String, Protokollangabe>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Argumente {
    #[serde(default)]
    pub game: Vec<Argument>,
    #[serde(default)]
    pub jvm: Vec<Argument>,
    /// Vorgaben, die nur gelten, wenn der Spieler nichts Eigenes gesetzt hat (seit 26.x).
    #[serde(default, rename = "default-user-jvm")]
    pub vorgaben: Vec<Argument>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Argument {
    Einfach(String),
    MitRegeln {
        #[serde(default)]
        rules: Vec<Regel>,
        value: Werte,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Werte {
    Einer(String),
    Viele(Vec<String>),
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Regel {
    pub action: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub os: Option<SystemRegel>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub features: Option<BTreeMap<String, bool>>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemRegel {
    pub name: Option<String>,
    pub version: Option<String>,
    pub arch: Option<String>,
    pub version_range: Option<Spanne>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Spanne {
    pub min: Option<String>,
    pub max: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Verweis {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    pub url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sha1: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JavaAngabe {
    pub component: String,
    pub major_version: u32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Protokollangabe {
    pub argument: String,
    pub file: Verweis,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Bibliothek {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub downloads: Option<BibliothekDateien>,
    /// Maven-Adresse, wenn `downloads` fehlt (Fabric).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sha1: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rules: Vec<Regel>,
    /// Native Bibliotheken alter Art: System → Klassifizierer.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub natives: BTreeMap<String, String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub extract: Option<Auspacken>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BibliothekDateien {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub artifact: Option<Verweis>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub classifiers: BTreeMap<String, Verweis>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Auspacken {
    #[serde(default)]
    pub exclude: Vec<String>,
}

/// Eine Datei unter `libraries/`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Paketdatei {
    pub pfad: PathBuf,
    pub url: String,
    pub summe: Option<Pruefsumme>,
    pub groesse: Option<u64>,
}

#[derive(Clone, Debug, Default)]
pub struct Bibliotheken {
    pub klassenpfad: Vec<Paketdatei>,
    /// Zum Auspacken, mit ausgenommenen Pfadanfängen.
    pub natives: Vec<(Paketdatei, Vec<String>)>,
}

pub type Merkmale = BTreeMap<String, bool>;

/// Ohne Regeln erlaubt; sonst gilt die letzte passende, ohne passende verboten.
pub fn erlaubt(regeln: &[Regel], p: &Plattform, merkmale: &Merkmale) -> bool {
    let mut ergebnis = regeln.is_empty();
    for r in regeln {
        if r.passt(p, merkmale) {
            ergebnis = r.action == "allow";
        }
    }
    ergebnis
}

impl Regel {
    fn passt(&self, p: &Plattform, merkmale: &Merkmale) -> bool {
        let system = self.os.as_ref().is_none_or(|os| {
            os.name.as_ref().is_none_or(|n| n == p.regelname())
                && os.arch.as_ref().is_none_or(|a| a == p.regelbauart())
                && os.version.as_ref().is_none_or(|muster| {
                    regex_lite::Regex::new(muster).is_ok_and(|m| m.is_match(&p.fassung))
                })
                && os
                    .version_range
                    .as_ref()
                    .is_none_or(|s| s.enthaelt(&p.fassung))
        });
        let extra = self.features.as_ref().is_none_or(|f| {
            f.iter()
                .all(|(name, soll)| merkmale.get(name).unwrap_or(&false) == soll)
        });
        system && extra
    }
}

impl Spanne {
    /// `min` einschließlich, `max` ausschließlich: so überlappen sich die Mojang-Regeln nicht.
    fn enthaelt(&self, fassung: &str) -> bool {
        self.min
            .as_ref()
            .is_none_or(|m| vergleichen(fassung, m) != Ordering::Less)
            && self
                .max
                .as_ref()
                .is_none_or(|m| vergleichen(fassung, m) == Ordering::Less)
    }
}

/// Vergleicht Versionsnummern Zahl für Zahl; fehlende Stellen sind 0.
pub fn vergleichen(a: &str, b: &str) -> Ordering {
    let zahlen = |s: &str| -> Vec<u64> {
        s.split(|c: char| !c.is_ascii_digit())
            .filter(|t| !t.is_empty())
            .map(|t| t.parse().unwrap_or(u64::MAX))
            .collect()
    };
    let (mut a, mut b) = (zahlen(a), zahlen(b));
    let laenge = a.len().max(b.len());
    a.resize(laenge, 0);
    b.resize(laenge, 0);
    a.cmp(&b)
}

impl Argument {
    fn werte<'a>(&'a self, p: &Plattform, m: &Merkmale) -> &'a [String] {
        match self {
            Self::Einfach(w) => std::slice::from_ref(w),
            Self::MitRegeln { rules, value } if erlaubt(rules, p, m) => match value {
                Werte::Einer(w) => std::slice::from_ref(w),
                Werte::Viele(w) => w,
            },
            Self::MitRegeln { .. } => &[],
        }
    }
}

pub fn auswerten(argumente: &[Argument], p: &Plattform, m: &Merkmale) -> Vec<String> {
    argumente
        .iter()
        .flat_map(|a| a.werte(p, m))
        .cloned()
        .collect()
}

/// `gruppe:name:version[:klassifizierer][@endung]`
pub struct Koordinate<'a> {
    gruppe: &'a str,
    name: &'a str,
    version: &'a str,
    zusatz: Option<&'a str>,
    endung: &'a str,
}

impl<'a> Koordinate<'a> {
    pub fn lesen(text: &'a str) -> Ergebnis<Self> {
        let (rumpf, endung) = text.split_once('@').unwrap_or((text, "jar"));
        let teile: Vec<_> = rumpf.split(':').collect();
        match teile[..] {
            [gruppe, name, version] => Ok(Self {
                gruppe,
                name,
                version,
                zusatz: None,
                endung,
            }),
            [gruppe, name, version, zusatz] => Ok(Self {
                gruppe,
                name,
                version,
                zusatz: Some(zusatz),
                endung,
            }),
            _ => Err(Fehler::Manifest {
                grund: format!("Bibliothek „{text}“"),
            }),
        }
    }

    pub fn pfad(&self) -> String {
        let Self {
            gruppe,
            name,
            version,
            zusatz,
            endung,
        } = self;
        let zusatz = zusatz.map(|z| format!("-{z}")).unwrap_or_default();
        format!(
            "{}/{name}/{version}/{name}-{version}{zusatz}.{endung}",
            gruppe.replace('.', "/")
        )
    }
}

impl Bibliothek {
    /// Gleiche Bibliothek in anderer Version hat denselben Schlüssel.
    fn schluessel(&self) -> Ergebnis<(String, String, Option<String>)> {
        let k = Koordinate::lesen(&self.name)?;
        Ok((k.gruppe.into(), k.name.into(), k.zusatz.map(Into::into)))
    }

    pub(crate) fn maven_adresse(&self, standard: &str) -> Ergebnis<String> {
        let basis = self
            .url
            .as_deref()
            .unwrap_or(standard)
            .trim_end_matches('/');
        Ok(format!("{basis}/{}", Koordinate::lesen(&self.name)?.pfad()))
    }

    pub(crate) fn hauptdatei(&self, standard: &str) -> Ergebnis<Option<Paketdatei>> {
        if let Some(d) = &self.downloads {
            return d
                .artifact
                .as_ref()
                .map(|a| paketdatei(a, &self.name))
                .transpose();
        }
        if !self.natives.is_empty() {
            return Ok(None);
        }
        Ok(Some(Paketdatei {
            pfad: relativ(&Koordinate::lesen(&self.name)?.pfad())?,
            url: self.maven_adresse(standard)?,
            summe: self.sha1.clone().map(Pruefsumme::Sha1),
            groesse: self.size,
        }))
    }

    fn native(&self, p: &Plattform) -> Ergebnis<Option<Paketdatei>> {
        let Some(zusatz) = self.natives.get(p.regelname()) else {
            return Ok(None);
        };
        let bits = if p.bauart == Bauart::X86 { "32" } else { "64" };
        let zusatz = zusatz.replace("${arch}", bits);
        let datei = self
            .downloads
            .as_ref()
            .and_then(|d| d.classifiers.get(&zusatz));
        datei
            .map(|v| paketdatei(v, &format!("{}:{zusatz}", self.name)))
            .transpose()
    }
}

fn paketdatei(v: &Verweis, name: &str) -> Ergebnis<Paketdatei> {
    let pfad = match &v.path {
        Some(p) => relativ(p)?,
        None => relativ(&Koordinate::lesen(name)?.pfad())?,
    };
    Ok(Paketdatei {
        pfad,
        url: v.url.clone(),
        summe: v.sha1.clone().map(Pruefsumme::Sha1),
        groesse: v.size,
    })
}

impl Manifest {
    /// Legt dieses Profil (z. B. Fabric) über die Version, von der es erbt.
    pub fn ueber(mut self, basis: Manifest) -> Ergebnis<Manifest> {
        let eigene: HashSet<_> = self
            .libraries
            .iter()
            .map(Bibliothek::schluessel)
            .collect::<Ergebnis<_>>()?;
        for b in basis.libraries {
            if !eigene.contains(&b.schluessel()?) {
                self.libraries.push(b);
            }
        }
        self.arguments = match (basis.arguments, self.arguments) {
            (Some(mut a), Some(b)) => {
                a.game.extend(b.game);
                a.jvm.extend(b.jvm);
                a.vorgaben.extend(b.vorgaben);
                Some(a)
            }
            (a, b) => a.or(b),
        };
        self.minecraft_arguments = self.minecraft_arguments.or(basis.minecraft_arguments);
        self.asset_index = self.asset_index.or(basis.asset_index);
        self.java_version = self.java_version.or(basis.java_version);
        if self.downloads.is_empty() {
            self.downloads = basis.downloads;
        }
        if self.logging.is_empty() {
            self.logging = basis.logging;
        }
        self.inherits_from = None;
        Ok(self)
    }

    pub fn bibliotheken(&self, p: &Plattform, standard: &str) -> Ergebnis<Bibliotheken> {
        let mut raus = Bibliotheken::default();
        let mut gesehen = HashSet::new();
        for b in &self.libraries {
            if !erlaubt(&b.rules, p, &Merkmale::new()) {
                continue;
            }
            if let Some(d) = b.hauptdatei(standard)? {
                if gesehen.insert(d.pfad.clone()) {
                    raus.klassenpfad.push(d);
                }
            }
            if let Some(d) = b.native(p)? {
                if gesehen.insert(d.pfad.clone()) {
                    let ohne = b.extract.clone().unwrap_or_default().exclude;
                    raus.natives.push((d, ohne));
                }
            }
        }
        Ok(raus)
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::system::Betriebssystem::{self, *};

    pub fn rechner(system: Betriebssystem, bauart: Bauart, fassung: &str) -> Plattform {
        Plattform {
            system,
            bauart,
            fassung: fassung.into(),
        }
    }

    fn regeln(json: &str) -> Vec<Regel> {
        serde_json::from_str(json).unwrap()
    }

    #[test]
    fn regeln_letzte_passende_gilt() {
        let (linux, mac) = (
            rechner(Linux, Bauart::X64, "24.04"),
            rechner(Mac, Bauart::Arm64, "15"),
        );
        let ausser_mac =
            regeln(r#"[{"action":"allow"},{"action":"disallow","os":{"name":"osx"}}]"#);
        let nichts = Merkmale::new();
        assert!(erlaubt(&[], &linux, &nichts));
        assert!(erlaubt(&ausser_mac, &linux, &nichts));
        assert!(!erlaubt(&ausser_mac, &mac, &nichts));
        let nur_x86 = regeln(r#"[{"action":"allow","os":{"arch":"x86"}}]"#);
        assert!(!erlaubt(&nur_x86, &linux, &nichts));
        assert!(erlaubt(
            &nur_x86,
            &rechner(Windows, Bauart::X86, "10.0"),
            &nichts
        ));
        let win10 = regeln(r#"[{"action":"allow","os":{"name":"windows","version":"^10\\."}}]"#);
        assert!(erlaubt(
            &win10,
            &rechner(Windows, Bauart::X64, "10.0.19045"),
            &nichts
        ));
        assert!(!erlaubt(
            &win10,
            &rechner(Windows, Bauart::X64, "6.1"),
            &nichts
        ));
    }

    #[test]
    fn versionsspanne_ohne_ueberlappung() {
        let neu = regeln(
            r#"[{"action":"allow","os":{"name":"windows","versionRange":{"min":"10.0.17134"}}}]"#,
        );
        let alt = regeln(
            r#"[{"action":"allow","os":{"name":"windows","versionRange":{"max":"10.0.17134"}}}]"#,
        );
        let m = Merkmale::new();
        for (fassung, ist_neu) in [
            ("10.0.17134", true),
            ("10.0.9999", false),
            ("10.0.22631", true),
        ] {
            let p = rechner(Windows, Bauart::X64, fassung);
            assert_eq!(erlaubt(&neu, &p, &m), ist_neu, "{fassung}");
            assert_eq!(erlaubt(&alt, &p, &m), !ist_neu, "{fassung}");
        }
    }

    #[test]
    fn merkmale_muessen_gesetzt_sein() {
        let r = regeln(r#"[{"action":"allow","features":{"has_custom_resolution":true}}]"#);
        let p = rechner(Linux, Bauart::X64, "");
        assert!(!erlaubt(&r, &p, &Merkmale::new()));
        assert!(erlaubt(
            &r,
            &p,
            &[("has_custom_resolution".into(), true)].into()
        ));
    }

    #[test]
    fn koordinaten() {
        let pfad = |k| Koordinate::lesen(k).unwrap().pfad();
        assert_eq!(
            pfad("org.ow2.asm:asm:9.10.1"),
            "org/ow2/asm/asm/9.10.1/asm-9.10.1.jar"
        );
        assert_eq!(
            pfad("a.b:c:1:natives-linux@zip"),
            "a/b/c/1/c-1-natives-linux.zip"
        );
        assert!(Koordinate::lesen("kaputt").is_err());
    }

    const BASIS: &str = r#"{"id":"1.21.11","type":"release","mainClass":"net.minecraft.Main",
      "arguments":{"game":["--a"],"jvm":["-j"]},"downloads":{"client":{"url":"https://x/c.jar"}},
      "libraries":[
        {"name":"org.ow2.asm:asm:9.6","downloads":{"artifact":{"path":"org/ow2/asm/asm/9.6/asm-9.6.jar","url":"https://x/a","sha1":"aa","size":1}}},
        {"name":"org.lwjgl:lwjgl:3.2.2","downloads":{"artifact":{"path":"l/lwjgl.jar","url":"https://x/l"}}},
        {"name":"org.lwjgl:lwjgl:3.2.2","natives":{"linux":"natives-linux","windows":"natives-windows-${arch}"},"extract":{"exclude":["META-INF/"]},
         "downloads":{"artifact":{"path":"l/lwjgl.jar","url":"https://x/l"},"classifiers":{
           "natives-linux":{"path":"l/n-linux.jar","url":"https://x/nl"},"natives-windows-64":{"path":"l/n-win64.jar","url":"https://x/nw"}}}},
        {"name":"org.lwjgl:lwjgl:3.3.3:natives-linux","rules":[{"action":"allow","os":{"name":"linux"}}],"downloads":{"artifact":{"path":"l/neu-linux.jar","url":"https://x/nn"}}}]}"#;

    #[test]
    fn fabric_ersetzt_gleiche_bibliothek_und_erbt_den_rest() {
        let basis: Manifest = serde_json::from_str(BASIS).unwrap();
        let fabric: Manifest = serde_json::from_str(
            r#"{"id":"fabric","inheritsFrom":"1.21.11","mainClass":"Knot","arguments":{"game":[],"jvm":["-Dx= y "]},
               "libraries":[{"name":"org.ow2.asm:asm:9.10.1","url":"https://maven.fabricmc.net/","sha1":"bb","size":2}]}"#,
        )
        .unwrap();
        let m = fabric.ueber(basis).unwrap();
        assert_eq!(m.main_class, "Knot");
        assert!(m.downloads.contains_key("client"));
        let linux = rechner(Linux, Bauart::X64, "");
        assert_eq!(
            auswerten(&m.arguments.as_ref().unwrap().jvm, &linux, &Merkmale::new()),
            ["-j", "-Dx= y "]
        );
        let b = m.bibliotheken(&linux, "https://std/").unwrap();
        let pfade: Vec<_> = b
            .klassenpfad
            .iter()
            .map(|d| d.pfad.to_str().unwrap())
            .collect();
        assert_eq!(
            pfade,
            [
                "org/ow2/asm/asm/9.10.1/asm-9.10.1.jar",
                "l/lwjgl.jar",
                "l/neu-linux.jar"
            ]
        );
        assert_eq!(
            b.klassenpfad[0].url,
            "https://maven.fabricmc.net/org/ow2/asm/asm/9.10.1/asm-9.10.1.jar"
        );
    }

    #[test]
    fn native_alter_und_neuer_art() {
        let m: Manifest = serde_json::from_str(BASIS).unwrap();
        let namen = |p: &Plattform| -> Vec<String> {
            let b = m.bibliotheken(p, "").unwrap();
            b.natives
                .iter()
                .map(|(d, _)| d.pfad.display().to_string())
                .collect()
        };
        assert_eq!(namen(&rechner(Linux, Bauart::X64, "")), ["l/n-linux.jar"]);
        let win = rechner(Windows, Bauart::X64, "10.0");
        assert_eq!(namen(&win), ["l/n-win64.jar"]);
        assert!(!m
            .bibliotheken(&win, "")
            .unwrap()
            .klassenpfad
            .iter()
            .any(|d| d.pfad.ends_with("neu-linux.jar")));
        assert!(namen(&rechner(Mac, Bauart::X64, "")).is_empty());
    }

    #[test]
    fn boeser_bibliothekspfad_faellt_auf() {
        let json = BASIS.replace("l/neu-linux.jar", "../../x.jar");
        let m: Manifest = serde_json::from_str(&json).unwrap();
        assert!(m
            .bibliotheken(&rechner(Linux, Bauart::X64, ""), "")
            .is_err());
    }
}
