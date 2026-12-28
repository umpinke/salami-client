//! Java: eigene Wahl des Spielers, sonst die Mojang-Laufzeit, sonst Adoptium.

pub mod suche;

use crate::datei::{im_hintergrund, Pruefsumme};
use crate::laden::{json_lesen, Auftrag};
use crate::manifest::JavaAngabe;
use crate::pfade::{name_pruefen, relativ};
use crate::system::{Bauart, Betriebssystem, Plattform};
use crate::{datei, Ereignis, Ergebnis, Fehler, Grund, Hinweis, Kern, Schritt};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Java {
    pub programm: PathBuf,
    pub haupt: u32,
    pub bauart: Bauart,
    /// Genaue Fassung, z. B. `21.0.13.1`; fehlt, wenn sie nirgends steht.
    pub version: Option<String>,
}

type Laufzeiten = BTreeMap<String, BTreeMap<String, Vec<Laufzeit>>>;

#[derive(Deserialize)]
struct Laufzeit {
    manifest: Link,
}

#[derive(Clone, Deserialize)]
struct Link {
    url: String,
    sha1: String,
    size: u64,
}

#[derive(Deserialize)]
struct Dateiliste {
    files: BTreeMap<String, Eintrag>,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
enum Eintrag {
    Directory,
    File {
        downloads: Fassungen,
        #[serde(default)]
        executable: bool,
    },
    Link {
        target: String,
    },
}

#[derive(Deserialize)]
struct Fassungen {
    raw: Link,
}

#[derive(Deserialize)]
struct Temurin {
    binary: TemurinDatei,
    version: TemurinVersion,
}

#[derive(Deserialize)]
struct TemurinVersion {
    openjdk_version: String,
}

#[derive(Deserialize)]
struct TemurinDatei {
    package: TemurinPaket,
}

#[derive(Deserialize)]
struct TemurinPaket {
    checksum: String,
    link: String,
    name: String,
    size: u64,
}

/// Mojang-Namen dieses Rechners, bester zuerst. Rosetta und die Windows-Emulation
/// springen ein, wo es keine ARM-Fassung gibt.
fn mojang_plattformen(p: &Plattform) -> &'static [(&'static str, Bauart)] {
    use Bauart::*;
    use Betriebssystem::*;
    match (p.system, p.bauart) {
        (Linux, X64) => &[("linux", X64)],
        (Linux, X86) => &[("linux-i386", X86)],
        (Linux, Arm64) => &[],
        (Mac, Arm64) => &[("mac-os-arm64", Arm64), ("mac-os", X64)],
        (Mac, _) => &[("mac-os", X64)],
        (Windows, Arm64) => &[("windows-arm64", Arm64), ("windows-x64", X64)],
        (Windows, X64) => &[("windows-x64", X64)],
        (Windows, X86) => &[("windows-x86", X86)],
    }
}

/// Programm innerhalb eines Java-Ordners, unter Windows das ohne Konsolenfenster. Auf einem Stick liegen auch die der anderen Systeme.
fn programm_in(ordner: &Path) -> Option<PathBuf> {
    let orte: &[&str] = if cfg!(windows) {
        &["bin/javaw.exe"]
    } else if cfg!(target_os = "macos") {
        &[
            "jre.bundle/Contents/Home/bin/java",
            "Contents/Home/bin/java",
            "bin/java",
        ]
    } else {
        &["bin/java"]
    };
    let mut da = orte.iter().map(|p| ordner.join(p));
    da.find(|p| p.is_file()).map(startbar)
}

/// Linux erlaubt auf FAT32-Sticks nur Programme mit der Endung `.exe`. Java ist der Name egal.
#[cfg(target_os = "linux")]
fn startbar(p: PathBuf) -> PathBuf {
    use std::os::unix::fs::PermissionsExt;
    let laeuft = |p: &Path| fs::metadata(p).is_ok_and(|m| m.permissions().mode() & 0o111 != 0);
    let kopie = p.with_extension("exe");
    if laeuft(&p) || !laeuft(&kopie) && datei::kopieren(&p, &kopie).is_err() {
        return p;
    }
    // Geht es auch so nicht, soll der Fehler das eigentliche Programm nennen.
    if laeuft(&kopie) {
        return kopie;
    }
    let _ = fs::remove_file(&kopie);
    p
}

#[cfg(not(target_os = "linux"))]
fn startbar(p: PathBuf) -> PathBuf {
    p
}

impl Kern {
    /// Passendes Java; ein untaugliches eigenes wird mit Hinweis ersetzt.
    pub async fn java(
        &self,
        angabe: Option<&JavaAngabe>,
        eigenes: Option<&Path>,
    ) -> Ergebnis<Java> {
        let standard = JavaAngabe {
            component: "jre-legacy".into(),
            major_version: 8,
        };
        let angabe = angabe.unwrap_or(&standard);
        if let Some(pfad) = eigenes {
            let haupt = angabe.major_version;
            let geprueft = self.lader.abbrechbar(pruefen(pfad)).await.and_then(|j| {
                if j.haupt < haupt {
                    return Err(ungueltig(
                        pfad,
                        (
                            format!("Es ist Java {}, nötig ist {haupt}.", j.haupt),
                            format!("It is Java {}, but {haupt} is needed.", j.haupt),
                        ),
                    ));
                }
                Ok(j)
            });
            match geprueft {
                Ok(j) => return Ok(j),
                Err(Fehler::Abgebrochen) => return Err(Fehler::Abgebrochen),
                Err(e) => self.melden(Ereignis::Hinweis {
                    hinweis: Hinweis::JavaErsetzt {
                        grund: e.meldung(crate::Sprache::Deutsch).text,
                    },
                }),
            }
        }
        let p = Plattform::dieser_rechner();
        match self.java_mojang(angabe, &p).await {
            Ok(Some(j)) => Ok(j),
            Ok(None) => self.java_adoptium(angabe.major_version, &p).await,
            Err(
                e @ (Fehler::Abgebrochen | Fehler::Speicherplatz { .. } | Fehler::Datei { .. }),
            ) => Err(e),
            // Bei Netzproblemen zählt der erste Fehler, falls auch die Ausweichquelle ausfällt.
            Err(e) => match self.java_adoptium(angabe.major_version, &p).await {
                Err(Fehler::Abgebrochen) => Err(Fehler::Abgebrochen),
                Err(_) => Err(e),
                gut => gut,
            },
        }
    }

    async fn java_mojang(&self, angabe: &JavaAngabe, p: &Plattform) -> Ergebnis<Option<Java>> {
        let teil = name_pruefen(&angabe.component)?;
        let ziel = |name: &str| self.ordner.java().join(format!("mojang-{teil}-{name}"));
        let fertig = |name: &str, bauart| -> Option<Java> {
            let ordner = ziel(name);
            ordner.join(".fertig").exists().then_some(())?;
            let programm = programm_in(&ordner)?;
            Some(Java {
                version: version_in(&programm),
                programm,
                haupt: angabe.major_version,
                bauart,
            })
        };
        let plattformen = mojang_plattformen(p);
        if let Some(j) = plattformen.iter().find_map(|(n, b)| fertig(n, *b)) {
            return Ok(Some(j));
        }
        let Some((name, bauart, link)) = self.java_quelle(teil, plattformen).await? else {
            return Ok(None);
        };
        self.laufzeit_einrichten(&ziel(name), &link, angabe.major_version)
            .await?;
        Ok(fertig(name, bauart))
    }

    /// Bringt eine geladene Fassung von Mojang auf den neuesten Stand; `ordner` ist ihr Ordner. Die alte bleibt
    /// benutzbar, bis die neue vollständig ist, auch wenn das Programm mittendrin endet.
    pub async fn java_erneuern(&self, ordner: &Path, teil: &str, haupt: u32) -> Ergebnis<()> {
        let plattformen = mojang_plattformen(&Plattform::dieser_rechner());
        let Some((name, _, link)) = self.java_quelle(teil, plattformen).await? else {
            return Ok(());
        };
        let hier = ordner
            .file_name()
            .is_some_and(|n| *n == *format!("mojang-{teil}-{name}"));
        let aktuell = fs::read_to_string(ordner.join(".fertig")).is_ok_and(|s| s == link.sha1);
        if hier && !aktuell {
            self.laufzeit_einrichten(ordner, &link, haupt).await?;
        }
        Ok(())
    }

    async fn java_quelle(
        &self,
        teil: &str,
        plattformen: &'static [(&'static str, Bauart)],
    ) -> Ergebnis<Option<(&'static str, Bauart, Link)>> {
        if plattformen.is_empty() {
            return Ok(None);
        }
        let speicher = self.ordner.java().join("mojang.json");
        let alle: Laufzeiten = self
            .lader
            .json_gemerkt(&self.adressen.java, &speicher, Duration::from_secs(3600))
            .await?;
        Ok(plattformen.iter().find_map(|(name, bauart)| {
            let link = &alle.get(*name)?.get(teil)?.first()?.manifest;
            Some((*name, *bauart, link.clone()))
        }))
    }

    /// Lädt nach `.neu-…` daneben und tauscht erst am Ende. Ein abgebrochener Versuch geht dort weiter.
    async fn laufzeit_einrichten(&self, ziel: &Path, link: &Link, haupt: u32) -> Ergebnis<()> {
        let daten = self.lader.bytes(&link.url).await?;
        if datei::sha1_hex(&daten) != link.sha1 {
            return Err(Fehler::Beschaedigt {
                datei: format!("Java {haupt}"),
            });
        }
        let liste: Dateiliste = json_lesen(&link.url, &daten)?;
        let name = ziel.file_name().unwrap_or_default().to_string_lossy();
        let (neu, alt) = (
            ziel.with_file_name(format!(".neu-{name}")),
            ziel.with_file_name(format!(".alt-{name}")),
        );
        self.laufzeit_laden(&neu, ziel, liste).await?;
        datei::schreiben(&neu.join(".fertig"), link.sha1.as_bytes())?;
        let ziel = ziel.to_owned();
        im_hintergrund(move || tauschen(&neu, &ziel, &alt)).await
    }

    /// Dateien aus `alt` werden kopiert statt geladen; ob sie noch stimmen, prüft danach der Lader.
    async fn laufzeit_laden(&self, ordner: &Path, alt: &Path, liste: Dateiliste) -> Ergebnis<()> {
        let mut auftraege = vec![];
        let mut ausfuehrbar = vec![];
        let mut verweise = vec![];
        for (name, eintrag) in liste.files {
            let ziel = ordner.join(relativ(&name)?);
            match eintrag {
                Eintrag::Directory => {
                    fs::create_dir_all(&ziel).map_err(|e| Fehler::datei(&ziel, e))?;
                }
                Eintrag::File {
                    downloads,
                    executable,
                } => {
                    if executable {
                        ausfuehrbar.push(ziel.clone());
                    }
                    auftraege.push(Auftrag {
                        url: downloads.raw.url,
                        ziel,
                        summe: Some(Pruefsumme::Sha1(downloads.raw.sha1)),
                        groesse: Some(downloads.raw.size),
                        gruendlich: true,
                    });
                }
                Eintrag::Link { target } => {
                    if !verweis_bleibt_drin(Path::new(&name), Path::new(&target)) {
                        return Err(Fehler::Manifest {
                            grund: format!("Java: {name}").into(),
                        });
                    }
                    verweise.push((ziel, target));
                }
            }
        }
        let (ziele, von, nach, abbruch) = (
            auftraege.iter().map(|a| a.ziel.clone()).collect::<Vec<_>>(),
            alt.to_owned(),
            ordner.to_owned(),
            self.lader.abbruch.clone(),
        );
        im_hintergrund(move || {
            for z in ziele {
                let quelle = z.strip_prefix(&nach).map(|r| von.join(r));
                if let Some(q) = quelle.ok().filter(|q| q.is_file() && !z.exists()) {
                    let _ = datei::kopieren(&q, &z);
                }
                if abbruch.is_cancelled() {
                    return Err(Fehler::Abgebrochen);
                }
            }
            Ok(())
        })
        .await?;
        self.lader.alle(Schritt::Java, auftraege).await?;
        for p in ausfuehrbar {
            ausfuehrbar_machen(&p)?;
        }
        for (ziel, target) in verweise {
            verknuepfen(&target, &ziel)?;
        }
        Ok(())
    }

    async fn java_adoptium(&self, haupt: u32, p: &Plattform) -> Ergebnis<Java> {
        let oben = self.ordner.java().join(format!("adoptium-{haupt}"));
        for bauart in adoptium_bauarten(p) {
            if let Some(j) = adoptium_vorhanden(&oben, haupt, bauart) {
                return Ok(j);
            }
            let Some(angebot) = self.adoptium_angebot(haupt, bauart, p).await? else {
                continue;
            };
            let ziel = adoptium_ordner(&oben, bauart);
            self.adoptium_einrichten(angebot, ziel, haupt, None).await?;
            return adoptium_vorhanden(&oben, haupt, bauart).ok_or(Fehler::JavaFehlt { haupt });
        }
        Err(Fehler::JavaFehlt { haupt })
    }

    /// Bringt ein geladenes Java von Adoptium auf den neuesten Stand. Bis die neue Fassung ausgepackt ist und
    /// nachweislich startet, bleibt die alte. Darf nur laufen, wenn kein Spiel sie benutzt.
    pub async fn adoptium_erneuern(&self, haupt: u32) -> Ergebnis<()> {
        let p = Plattform::dieser_rechner();
        let oben = self.ordner.java().join(format!("adoptium-{haupt}"));
        for bauart in adoptium_bauarten(&p) {
            let Some(da) = adoptium_vorhanden(&oben, haupt, bauart) else {
                continue;
            };
            let Some(angebot) = self.adoptium_angebot(haupt, bauart, &p).await? else {
                continue;
            };
            let bisher = da.version.as_deref().map(nummern).unwrap_or_default();
            if nummern(&angebot.version.openjdk_version) > bisher {
                let ziel = adoptium_ordner(&oben, bauart);
                self.adoptium_einrichten(angebot, ziel, haupt, Some(bisher))
                    .await?;
            }
        }
        Ok(())
    }

    async fn adoptium_angebot(
        &self,
        haupt: u32,
        bauart: Bauart,
        p: &Plattform,
    ) -> Ergebnis<Option<Temurin>> {
        let system = match p.system {
            Betriebssystem::Linux => "linux",
            Betriebssystem::Mac => "mac",
            Betriebssystem::Windows => "windows",
        };
        let url = format!(
            "{}/assets/latest/{haupt}/hotspot?architecture={}&image_type=jre&os={system}&vendor=eclipse",
            self.adressen.adoptium,
            p_kurz(bauart),
        );
        let liste: Vec<Temurin> = match self.lader.bytes(&url).await {
            Ok(d) => json_lesen(&url, &d)?,
            Err(Fehler::NichtGefunden { .. }) => vec![],
            Err(e) => return Err(e),
        };
        Ok(liste.into_iter().next())
    }

    /// Mit `bisher` muss die neue Fassung erst zeigen, dass sie startet und neuer ist.
    async fn adoptium_einrichten(
        &self,
        angebot: Temurin,
        ziel: PathBuf,
        haupt: u32,
        bisher: Option<Vec<u32>>,
    ) -> Ergebnis<()> {
        let paket = angebot.binary.package;
        let archiv = self.ordner.java().join(relativ(&paket.name)?);
        let auftrag = Auftrag {
            url: paket.link,
            ziel: archiv.clone(),
            summe: Some(Pruefsumme::Sha256(paket.checksum)),
            groesse: Some(paket.size),
            gruendlich: true,
        };
        self.lader.alle(Schritt::Java, vec![auftrag]).await?;
        let roh = ziel.with_extension("neu");
        let (von, nach) = (archiv.clone(), roh.clone());
        let ausgepackt = im_hintergrund(move || {
            let r = archiv_auspacken(&von, &nach);
            let _ = fs::remove_file(&von);
            r
        })
        .await;
        let ergebnis = async {
            let neu = ausgepackt?;
            if let Some(bisher) = bisher {
                let programm = programm_in(&neu).ok_or(Fehler::JavaFehlt { haupt })?;
                let frage = befragen(&programm, Duration::from_secs(30));
                let a = self.lader.abbrechbar(frage).await?;
                if a.haupt != haupt || nummern(&a.version) <= bisher {
                    return Err(Fehler::Beschaedigt {
                        datei: format!("Java {haupt}"),
                    });
                }
            }
            let alt = ziel.with_extension("alt");
            im_hintergrund(move || tauschen(&neu, &ziel, &alt)).await
        }
        .await;
        let _ = im_hintergrund(move || Ok(fs::remove_dir_all(roh))).await;
        ergebnis
    }
}

/// Emulation gibt es unter macOS und Windows, nicht unter Linux.
fn adoptium_bauarten(p: &Plattform) -> Vec<Bauart> {
    match (p.bauart, p.system) {
        (Bauart::Arm64, Betriebssystem::Mac | Betriebssystem::Windows) => {
            vec![Bauart::Arm64, Bauart::X64]
        }
        (b, _) => vec![b],
    }
}

/// Je System ein eigener Ordner, damit sich ein Stick an verschiedenen Rechnern verträgt.
fn adoptium_ordner(oben: &Path, bauart: Bauart) -> PathBuf {
    oben.join(format!("{}-{}", std::env::consts::OS, p_kurz(bauart)))
}

fn adoptium_vorhanden(oben: &Path, haupt: u32, bauart: Bauart) -> Option<Java> {
    let ordner = adoptium_ordner(oben, bauart);
    // `.alt` ist nur da, wenn das Programm mitten im Umschalten endete.
    let orte = [ordner.with_extension("alt"), oben.join(p_kurz(bauart))];
    let programm = programm_in(&ordner).or_else(|| orte.iter().find_map(|o| programm_in(o)))?;
    Some(Java {
        version: version_in(&programm),
        programm,
        haupt,
        bauart,
    })
}

/// Setzt `neu` an die Stelle von `ziel`. Scheitert das, bleibt die bisherige Fassung.
fn tauschen(neu: &Path, ziel: &Path, alt: &Path) -> Ergebnis<()> {
    if ziel.exists() {
        let _ = fs::remove_dir_all(alt);
        fs::rename(ziel, alt).map_err(|e| Fehler::datei(ziel, e))?;
    }
    fs::rename(neu, ziel).map_err(|e| {
        let _ = fs::rename(alt, ziel);
        Fehler::datei(ziel, e)
    })?;
    let _ = fs::remove_dir_all(alt);
    Ok(())
}

/// Fassung aus der Datei `release`, die jedem Java beiliegt.
fn version_in(programm: &Path) -> Option<String> {
    let text = fs::read_to_string(programm.parent()?.parent()?.join("release")).ok()?;
    let wert = text.lines().find_map(|z| z.strip_prefix("JAVA_VERSION="))?;
    Some(wert.trim().trim_matches('"').into())
}

/// `21.0.13.1+2-LTS` → 21, 0, 13, 1; `1.8.0_202` → 8, 0, 202
fn nummern(version: &str) -> Vec<u32> {
    let kern = version.split(['+', '-']).next().unwrap_or_default();
    let mut n: Vec<u32> = kern
        .split(|c: char| !c.is_ascii_digit())
        .filter_map(|z| z.parse().ok())
        .collect();
    if n.len() > 1 && n[0] == 1 {
        n.remove(0);
    }
    n
}

/// Erste Fassungen ohne den Speicherfehler beim Lesen von Base64 (CVE-2026-114938)
const REPARIERT: [[u32; 4]; 4] = [[17, 0, 21, 1], [21, 0, 13, 1], [25, 0, 5, 1], [27, 0, 1, 1]];

/// Muss das schnelle Lesen von Base64 aus bleiben? Im Zweifel ja, es kostet nur etwas Tempo. Vor Java 17 gibt es
/// den Fehler nicht, und Java 8 startet mit dem Schalter gar nicht.
pub(crate) fn base64_schuetzen(j: &Java) -> bool {
    if j.haupt < 17 || j.haupt > 27 {
        return false;
    }
    let n = j.version.as_deref().map(nummern).unwrap_or_default();
    // Für die übrigen Hauptversionen gab es keine Korrektur mehr.
    !REPARIERT.iter().any(|r| r[0] == j.haupt && n[..] >= r[..])
}

fn p_kurz(b: Bauart) -> &'static str {
    match b {
        Bauart::X64 => "x64",
        Bauart::X86 => "x86",
        Bauart::Arm64 => "aarch64",
    }
}

fn verweis_bleibt_drin(name: &Path, ziel: &Path) -> bool {
    let mut tiefe = name.components().count() as i32 - 1;
    ziel.components().all(|t| {
        match t {
            Component::Normal(_) => tiefe += 1,
            Component::ParentDir => tiefe -= 1,
            Component::CurDir => {}
            _ => return false,
        }
        tiefe >= 0
    })
}

#[cfg(unix)]
fn ausfuehrbar_machen(pfad: &Path) -> Ergebnis<()> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(pfad, fs::Permissions::from_mode(0o755)).map_err(|e| Fehler::datei(pfad, e))
}

#[cfg(not(unix))]
fn ausfuehrbar_machen(_: &Path) -> Ergebnis<()> {
    Ok(())
}

#[cfg(unix)]
fn verknuepfen(ziel: &str, pfad: &Path) -> Ergebnis<()> {
    if let Some(o) = pfad.parent() {
        fs::create_dir_all(o).map_err(|e| Fehler::datei(o, e))?;
    }
    let _ = fs::remove_file(pfad);
    // FAT und exFAT kennen keine Verweise; dort liegt die Datei doppelt.
    std::os::unix::fs::symlink(ziel, pfad)
        .or_else(|_| fs::copy(pfad.with_file_name(ziel), pfad).map(|_| ()))
        .map_err(|e| Fehler::datei(pfad, e))
}

/// Die Windows-Laufzeiten enthalten keine Verweise.
#[cfg(not(unix))]
fn verknuepfen(_: &str, _: &Path) -> Ergebnis<()> {
    Ok(())
}

/// Packt ein Temurin-Archiv nach `roh` aus und nennt dessen obersten Ordner.
fn archiv_auspacken(archiv: &Path, roh: &Path) -> Ergebnis<PathBuf> {
    let kaputt = |e: &dyn std::fmt::Display| Fehler::archiv(archiv, e);
    let _ = fs::remove_dir_all(roh);
    fs::create_dir_all(roh).map_err(|e| Fehler::datei(roh, e))?;
    let datei = fs::File::open(archiv).map_err(|e| kaputt(&e))?;
    // Beide Bibliotheken verweigern Pfade, die aus dem Zielordner führen.
    if archiv.extension().is_some_and(|e| e == "zip") {
        let mut z = zip::ZipArchive::new(datei).map_err(|e| kaputt(&e))?;
        z.extract(roh).map_err(|e| kaputt(&e))?;
    } else {
        let mut t = tar::Archive::new(flate2::read::GzDecoder::new(datei));
        t.set_preserve_mtime(false);
        tar_auspacken(&mut t, roh).map_err(|e| kaputt(&e))?;
    }
    let oben = fs::read_dir(roh)
        .map_err(|e| Fehler::datei(roh, e))?
        .flatten()
        .find(|e| e.path().is_dir())
        .ok_or_else(|| kaputt(&"leeres Archiv"))?;
    Ok(oben.path())
}

/// Wie `unpack`, nur kommen Verweise zuletzt und werden zur Kopie, wo das Dateisystem keine kennt.
fn tar_auspacken<R: std::io::Read>(t: &mut tar::Archive<R>, ziel: &Path) -> std::io::Result<()> {
    let mut verweise = vec![];
    for e in t.entries()? {
        let mut e = e?;
        if e.header().entry_type().is_symlink() {
            let (name, nach) = (e.path()?.into_owned(), e.link_name()?);
            let nach = nach.unwrap_or_default().into_owned();
            if !verweis_bleibt_drin(&name, &nach) {
                return Err(std::io::Error::other(format!("Verweis {}", name.display())));
            }
            verweise.push((ziel.join(name), nach));
        } else {
            e.unpack_in(ziel)?;
        }
    }
    for (pfad, nach) in verweise {
        verknuepfen(&nach.to_string_lossy(), &pfad)
            .map_err(|e| std::io::Error::other(e.to_string()))?;
    }
    Ok(())
}

fn ungueltig(pfad: &Path, grund: impl Into<Grund>) -> Fehler {
    Fehler::JavaUngueltig {
        pfad: pfad.to_owned(),
        grund: grund.into(),
    }
}

/// Prüft ein vom Spieler gewähltes Java (Programm oder Java-Ordner), höchstens 15 Sekunden lang.
pub async fn pruefen(pfad: &Path) -> Ergebnis<Java> {
    let text = pfad.to_string_lossy();
    if text.starts_with(r"\\") || text.starts_with("//") {
        return Err(ungueltig(
            pfad,
            (
                "Es liegt auf einem Netzlaufwerk.",
                "It is on a network drive.",
            ),
        ));
    }
    let programm = if pfad.is_dir() {
        programm_in(pfad)
    } else {
        pfad.is_file().then(|| pfad.to_owned())
    };
    let Some(programm) = programm.filter(|p| p.is_absolute()) else {
        return Err(ungueltig(
            pfad,
            ("Dort ist kein Java.", "There is no Java."),
        ));
    };
    let a = befragen(&programm, Duration::from_secs(15)).await?;
    Ok(Java {
        programm,
        haupt: a.haupt,
        bauart: a.bauart,
        version: Some(a.version),
    })
}

struct Angaben {
    version: String,
    haupt: u32,
    bauart: Bauart,
}

/// Lässt das Programm selbst sagen, was es ist.
async fn befragen(programm: &Path, frist: Duration) -> Ergebnis<Angaben> {
    let mut befehl = konsolenbefehl(programm);
    befehl.args(["-XshowSettings:properties", "-version"]);
    let ausgabe = tokio::time::timeout(frist, befehl.output())
        .await
        .map_err(|_| ungueltig(programm, ("Es antwortet nicht.", "It does not respond.")))?
        .map_err(|e| ungueltig(programm, e.to_string()))?;
    angaben_lesen(&String::from_utf8_lossy(&ausgabe.stderr)).ok_or_else(|| {
        ungueltig(
            programm,
            ("Es ist kein Java-Programm.", "It is not a Java program."),
        )
    })
}

/// Java ohne Fenster, dessen Ausgabe gelesen wird. Endet mit dem, der darauf wartet.
pub(crate) fn konsolenbefehl(programm: &Path) -> tokio::process::Command {
    // javaw schreibt nichts auf die Konsole.
    let konsole = programm.with_file_name("java.exe");
    let programm = if programm.ends_with("javaw.exe") && konsole.is_file() {
        &konsole
    } else {
        programm
    };
    let mut befehl = tokio::process::Command::new(programm);
    crate::system::ohne_appimage(befehl.as_std_mut());
    befehl.stdin(Stdio::null()).kill_on_drop(true);
    for name in JAVA_UMGEBUNG {
        befehl.env_remove(name);
    }
    #[cfg(windows)]
    befehl.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    befehl
}

/// Umgebungsvariablen, über die fremde Programme jedem Java Argumente unterschieben.
pub(crate) const JAVA_UMGEBUNG: [&str; 4] = [
    "JAVA_TOOL_OPTIONS",
    "_JAVA_OPTIONS",
    "JDK_JAVA_OPTIONS",
    "CLASSPATH",
];

fn angaben_lesen(text: &str) -> Option<Angaben> {
    let wert = |name: &str| {
        text.lines().find_map(|z| {
            let (n, w) = z.split_once('=')?;
            (n.trim() == name).then(|| w.trim())
        })
    };
    let ganz = wert("java.version")?;
    let mut version = ganz.split(|c: char| !c.is_ascii_digit());
    let haupt = match version.next()? {
        "1" => version.next()?,
        h => h,
    };
    let bauart = match wert("os.arch")? {
        "amd64" | "x86_64" => Bauart::X64,
        "aarch64" | "arm64" => Bauart::Arm64,
        "x86" | "i386" | "i586" | "i686" => Bauart::X86,
        _ => return None,
    };
    Some(Angaben {
        version: ganz.chars().take(40).collect(),
        haupt: haupt.parse().ok()?,
        bauart,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versionsangaben() {
        let text =
            |v, a| format!("Property settings:\n    java.version = {v}\n    os.arch = {a}\n");
        let angaben_lesen = |t: &str| angaben_lesen(t).map(|a| (a.haupt, a.bauart));
        assert_eq!(
            angaben_lesen(&text("1.8.0_202", "i386")),
            Some((8, Bauart::X86))
        );
        assert_eq!(
            angaben_lesen(&text("21.0.13.1", "amd64")),
            Some((21, Bauart::X64))
        );
        assert_eq!(
            angaben_lesen(&text("25-ea", "aarch64")),
            Some((25, Bauart::Arm64))
        );
        assert_eq!(angaben_lesen("bash: nix"), None);
    }

    #[test]
    fn base64_schutz_nach_fassung() {
        let schutz = |haupt, version: Option<&str>| {
            base64_schuetzen(&Java {
                programm: "/java".into(),
                haupt,
                bauart: Bauart::X64,
                version: version.map(Into::into),
            })
        };
        for (haupt, v) in [
            (17, "17.0.21"),
            (18, "18.0.2.1"),
            (21, "21.0.7"),
            (21, "21"),
            (24, "24.0.2"),
            (25, "25.0.5"),
            (25, "unklar"),
            (26, "26.0.2"),
            (27, "27.0.1"),
        ] {
            assert!(schutz(haupt, Some(v)), "{v}");
        }
        for (haupt, v) in [
            (8, "1.8.0_202"),
            (11, "11.0.2"),
            (16, "16.0.1"),
            (17, "17.0.21.1"),
            (21, "21.0.13.1+2-LTS"),
            (21, "21.0.14"),
            (25, "25.0.10"),
            (27, "27.0.1.1"),
            (28, "28"),
        ] {
            assert!(!schutz(haupt, Some(v)), "{v}");
        }
        assert!(schutz(21, None) && !schutz(8, None));
    }

    #[test]
    fn verweise_bleiben_im_ordner() {
        let ok = |n, z| verweis_bleibt_drin(Path::new(n), Path::new(z));
        assert!(ok("legal/a/LICENSE", "../java.base/LICENSE"));
        assert!(!ok("legal/LICENSE", "../../x"));
        assert!(!ok("a", "/etc/passwd"));
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn eigenes_java_wird_wirklich_gefragt() {
        let o = tempfile::tempdir().unwrap();
        let bin = o.path().join("Jäva/bin/java");
        datei::schreiben(
            &bin,
            b"#!/bin/sh\necho '  java.version = 17.0.2' >&2\necho '  os.arch = amd64' >&2\n",
        )
        .unwrap();
        ausfuehrbar_machen(&bin).unwrap();
        let j = pruefen(&o.path().join("Jäva")).await.unwrap();
        assert_eq!((j.haupt, j.bauart), (17, Bauart::X64));
        assert!(pruefen(Path::new("/gibt/es/nicht")).await.is_err());
        assert!(pruefen(Path::new(r"\\server\java.exe")).await.is_err());
    }

    #[test]
    fn archiv_ohne_obersten_ordner() {
        let o = tempfile::tempdir().unwrap();
        let archiv = o.path().join("j.tar.gz");
        let gz =
            flate2::write::GzEncoder::new(fs::File::create(&archiv).unwrap(), Default::default());
        let mut t = tar::Builder::new(gz);
        let mut kopf = tar::Header::new_gnu();
        kopf.set_size(1);
        kopf.set_mode(0o755);
        let java = if cfg!(windows) { "javaw.exe" } else { "java" };
        t.append_data(&mut kopf, format!("jdk-21-jre/bin/{java}"), &b"x"[..])
            .unwrap();
        t.into_inner().unwrap().finish().unwrap();
        let neu = archiv_auspacken(&archiv, &o.path().join("roh")).unwrap();
        assert!(programm_in(&neu).is_some());
        // Umschalten: Die neue Fassung ersetzt die alte, ohne neue bleibt die alte.
        let (ziel, alt) = (o.path().join("ziel"), o.path().join("ziel.alt"));
        datei::schreiben(&ziel.join("bisher"), b"").unwrap();
        assert!(tauschen(&o.path().join("fehlt"), &ziel, &alt).is_err());
        assert!(ziel.join("bisher").exists());
        tauschen(&neu, &ziel, &alt).unwrap();
        assert!(programm_in(&ziel).is_some() && !ziel.join("bisher").exists() && !alt.exists());
    }
}
