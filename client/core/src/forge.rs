//! Forge und NeoForge. Beide liefern einen Installer als Jar. Der Launcher führt nicht den Installer aus,
//! sondern wertet dessen `install_profile.json` selbst aus: so gelten für alle Downloads die eigenen
//! Prüfungen, es gibt Fortschritt und Abbruch, und dieselbe Fassung geht auch für alte Installer,
//! die ohne Fenster gar nichts installieren können.
//!
//! Alles entsteht in einem Arbeitsordner. Erst wenn jeder Schritt geprüft ist, kommen die Dateien nach
//! `libraries` und zuletzt die Beschreibung nach `versions`.

use crate::datei::{self, im_hintergrund, Pruefsumme};
use crate::java::{konsolenbefehl, Java};
use crate::laden::Auftrag;
use crate::lader::{Laderart, Laderversion, Modlader};
use crate::manifest::{vergleichen, Bibliothek, Koordinate, Manifest, Paketdatei};
use crate::pfade::relativ;
use crate::system::Plattform;
use crate::{Ereignis, Ergebnis, Fehler, Grund, Kern, Schritt};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

type Archiv = zip::ZipArchive<File>;

const FRIST: Duration = Duration::from_secs(3600);
const EINTRAG_HOECHSTENS: u64 = 512 << 20;

/// Fertig eingerichteter Lader samt der Dateien, die es nirgends zu laden gibt.
#[derive(Serialize, Deserialize)]
struct Fertig {
    manifest: Manifest,
    dateien: Vec<Erzeugt>,
}

#[derive(Serialize, Deserialize)]
struct Erzeugt {
    /// Unter `libraries`, mit `/` getrennt
    pfad: String,
    sha1: String,
    groesse: u64,
}

/// `install_profile.json` ab 1.13 (und späte Installer für 1.12.2)
#[derive(Deserialize)]
struct Neu {
    minecraft: String,
    json: String,
    #[serde(default)]
    data: BTreeMap<String, JeSeite>,
    #[serde(default)]
    processors: Vec<Verarbeitung>,
    #[serde(default)]
    libraries: Vec<Bibliothek>,
}

#[derive(Deserialize)]
struct JeSeite {
    client: String,
}

#[derive(Deserialize)]
struct Verarbeitung {
    sides: Option<Vec<String>>,
    jar: String,
    #[serde(default)]
    classpath: Vec<String>,
    #[serde(default)]
    args: Vec<String>,
    #[serde(default)]
    outputs: BTreeMap<String, String>,
}

/// `install_profile.json` davor
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Alt {
    install: AltInstall,
    version_info: serde_json::Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AltInstall {
    minecraft: String,
    /// Maven-Name der beigelegten Forge-Datei
    path: String,
    file_path: String,
}

/// Verschwindet samt Inhalt, wenn die Einrichtung endet, egal wie.
struct Arbeitsordner(PathBuf);

impl Arbeitsordner {
    fn neu(oben: &Path) -> Ergebnis<Self> {
        static NUMMER: AtomicU64 = AtomicU64::new(0);
        // Reste abgestürzter Vorgänge; jüngere könnten einem laufenden Launcher gehören.
        for e in fs::read_dir(oben).into_iter().flatten().flatten() {
            let alter = e.metadata().and_then(|m| m.modified()).ok();
            if alter
                .and_then(|z| z.elapsed().ok())
                .is_some_and(|a| a > Duration::from_secs(86_400))
            {
                let _ = fs::remove_dir_all(e.path());
            }
        }
        let nummer = NUMMER.fetch_add(1, Ordering::Relaxed);
        let ordner = oben.join(format!("{}-{nummer}", std::process::id()));
        let _ = fs::remove_dir_all(&ordner);
        let bibliotheken = ordner.join("libraries");
        fs::create_dir_all(&bibliotheken).map_err(|e| Fehler::datei(&bibliotheken, e))?;
        Ok(Self(ordner))
    }
}

impl Drop for Arbeitsordner {
    fn drop(&mut self) {
        // Unter Windows hält ein gerade beendetes Java seine Dateien noch einen Moment fest.
        for _ in 0..20 {
            if fs::remove_dir_all(&self.0).is_ok() || !self.0.exists() {
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }
}

/// Anfang der NeoForge-Versionen für eine Minecraft-Version, bei Snapshots dazu der Zusatz hinter `+`.
/// 1.21.1 → `21.1.`, 1.21 → `21.0.`, 26.1 → `26.1.0.`, 26.1-snapshot-3 → `26.1.0.` und `snapshot-3`
fn neoforge_zweig(minecraft: &str) -> Option<(String, Option<&str>)> {
    let (haupt, zusatz) = match minecraft.split_once('-') {
        Some((h, z)) => (h, Some(z)),
        None => (minecraft, None),
    };
    let zahlen: Vec<u32> = haupt
        .split('.')
        .map(|t| t.parse().ok())
        .collect::<Option<_>>()?;
    let zweig = match zahlen[..] {
        [1, a] => format!("{a}.0."),
        [1, a, b] => format!("{a}.{b}."),
        [j, a] => format!("{j}.{a}.0."),
        [j, a, b] => format!("{j}.{a}.{b}."),
        _ => return None,
    };
    Some((zweig, zusatz))
}

/// Die erste NeoForge-Fassung hieß noch wie Forge.
fn neoforge_paket(minecraft: &str) -> &'static str {
    match minecraft {
        "1.20.1" => "forge",
        _ => "neoforge",
    }
}

type Forgeliste = BTreeMap<String, Vec<String>>;

impl Kern {
    pub(crate) async fn neoforge_versionen(&self, minecraft: &str) -> Ergebnis<Vec<Laderversion>> {
        #[derive(Deserialize)]
        struct Liste {
            versions: Vec<String>,
        }
        let paket = neoforge_paket(minecraft);
        let url = format!(
            "{}/api/maven/versions/releases/net/neoforged/{paket}",
            self.adressen.neoforge
        );
        let speicher = self
            .ordner
            .versionen()
            .join(format!("neoforge-{paket}.json"));
        let liste: Liste = self.lader.json_gemerkt(&url, &speicher, FRIST).await?;
        let zweig = neoforge_zweig(minecraft);
        let passend = |v: &String| match (paket, &zweig) {
            ("forge", _) => v.strip_prefix("1.20.1-").map(str::to_owned),
            (_, Some((anfang, zusatz))) => (v.starts_with(anfang)
                && v.split_once('+').map(|t| t.1) == *zusatz)
                .then(|| v.clone()),
            _ => None,
        };
        Ok(liste
            .versions
            .iter()
            .filter_map(passend)
            .map(|version| Laderversion {
                stabil: !version.contains('-'),
                version,
            })
            .collect())
    }

    /// Volle Versionsnamen wie `1.8.9-11.15.1.2318-1.8.9`
    async fn forge_liste(&self, minecraft: &str) -> Ergebnis<Vec<String>> {
        // 1.5.2 hat zwar Installer, braucht aber eine umgebaute Spieldatei; davor gibt es keine.
        if vergleichen(minecraft, "1.6").is_lt() {
            return Err(Fehler::ForgeZuAlt {
                minecraft: minecraft.into(),
            });
        }
        let url = format!("{}/maven-metadata.json", self.adressen.forge_liste);
        let speicher = self.ordner.versionen().join("forge-versionen.json");
        let mut alle: Forgeliste = self.lader.json_gemerkt(&url, &speicher, FRIST).await?;
        Ok(alle.remove(minecraft).unwrap_or_default())
    }

    pub(crate) async fn forge_versionen(&self, minecraft: &str) -> Ergebnis<Vec<Laderversion>> {
        #[derive(Deserialize)]
        struct Empfehlungen {
            promos: BTreeMap<String, String>,
        }
        let liste = self.forge_liste(minecraft).await?;
        let url = format!("{}/promotions_slim.json", self.adressen.forge_liste);
        let speicher = self.ordner.versionen().join("forge-empfohlen.json");
        let empfohlen = self
            .lader
            .json_gemerkt::<Empfehlungen>(&url, &speicher, FRIST)
            .await?
            .promos
            .remove(&format!("{minecraft}-recommended"));
        // 1.8.9-11.15.1.2318-1.8.9 → 11.15.1.2318
        let kurz = |v: &String| {
            let v = v.strip_prefix(minecraft)?.strip_prefix('-')?;
            Some(v.split('-').next()?.to_owned())
        };
        Ok(liste
            .iter()
            .filter_map(kurz)
            .map(|version| Laderversion {
                stabil: empfohlen.as_ref() == Some(&version),
                version,
            })
            .collect())
    }

    async fn installer_adresse(&self, l: &Modlader, minecraft: &str) -> Ergebnis<String> {
        let (basis, paket, version) = if l.art == Laderart::NeoForge {
            let paket = neoforge_paket(minecraft);
            let version = match paket {
                "forge" => format!("{minecraft}-{}", l.version),
                _ => l.version.clone(),
            };
            let basis = format!("{}/releases/net/neoforged", self.adressen.neoforge);
            (basis, paket, version)
        } else {
            let kurz = format!("{minecraft}-{}", l.version);
            let voll = self
                .forge_liste(minecraft)
                .await?
                .into_iter()
                .find(|v| {
                    v.strip_prefix(&kurz)
                        .is_some_and(|rest| rest.is_empty() || rest.starts_with('-'))
                })
                .ok_or_else(|| Fehler::LaderVersionFehlt {
                    lader: l.clone(),
                    minecraft: minecraft.into(),
                })?;
            let basis = format!("{}/net/minecraftforge", self.adressen.forge);
            (basis, "forge", voll)
        };
        crate::pfade::name_pruefen(&version)?;
        Ok(format!(
            "{basis}/{paket}/{version}/{paket}-{version}-installer.jar"
        ))
    }

    /// Profil des Laders; richtet ihn ein, wenn er fehlt oder eine Datei nicht mehr stimmt.
    pub(crate) async fn forge_profil(
        &self,
        l: &Modlader,
        basis: &Manifest,
        java: &Java,
        spiel: Auftrag,
    ) -> Ergebnis<Manifest> {
        let beschreibung = self.lader_datei(l, &basis.id);
        let (pfad, wurzel) = (beschreibung.clone(), self.ordner.bibliotheken());
        let vorhanden = im_hintergrund(move || {
            let fertig = fs::read(&pfad)
                .ok()
                .and_then(|d| serde_json::from_slice::<Fertig>(&d).ok());
            Ok(fertig.filter(|f| f.dateien.iter().all(|d| d.stimmt(&wurzel))))
        })
        .await?;
        if let Some(f) = vorhanden {
            return Ok(f.manifest);
        }
        let fertig = self
            .einrichten(l, basis, java, spiel)
            .await
            .map_err(|e| match e {
                Fehler::Netz { .. } => Fehler::LaderOffline {
                    art: l.art,
                    minecraft: basis.id.clone(),
                },
                e => e,
            })?;
        let daten = serde_json::to_vec_pretty(&fertig).expect("Manifest ist JSON");
        datei::schreiben(&beschreibung, &daten)?;
        Ok(fertig.manifest)
    }

    async fn einrichten(
        &self,
        l: &Modlader,
        basis: &Manifest,
        java: &Java,
        spiel: Auftrag,
    ) -> Ergebnis<Fertig> {
        let laden = |auftraege| self.lader.alle(Schritt::Modlader, auftraege);
        let url = self.installer_adresse(l, &basis.id).await?;
        let summe = self.pruefsumme(&url).await.map_err(|e| match e {
            Fehler::NichtGefunden { .. } => Fehler::LaderVersionFehlt {
                lader: l.clone(),
                minecraft: basis.id.clone(),
            },
            e => e,
        })?;
        let ordner = Arbeitsordner::neu(&self.ordner.meta.join("installer"))?;
        let arbeit = &ordner.0;
        let installer = arbeit.join("installer.jar");
        let spieldatei = spiel.ziel.clone();
        laden(vec![
            Auftrag {
                url: url.clone(),
                ziel: installer.clone(),
                summe: Some(Pruefsumme::Sha1(summe)),
                groesse: None,
                gruendlich: true,
            },
            spiel,
        ])
        .await?;

        let (a, b) = (arbeit.clone(), basis.clone());
        let mut plan = im_hintergrund(move || Plan::lesen(&a, &b)).await?;
        let bibliotheken = &self.adressen.bibliotheken;
        self.summen_ergaenzen(&mut plan.manifest.libraries, bibliotheken, false)
            .await?;

        let wurzel = self.ordner.bibliotheken();
        laden(
            plan.werkzeuge
                .iter()
                .map(|d| Auftrag {
                    url: d.url.clone(),
                    ziel: wurzel.join(&d.pfad),
                    summe: d.summe.clone(),
                    groesse: d.groesse,
                    gruendlich: true,
                })
                .collect(),
        )
        .await?;

        let namen = Namen {
            geladen: plan.werkzeuge.iter().map(|d| d.pfad.clone()).collect(),
            werte: [
                ("SIDE", "client".into()),
                ("MINECRAFT_VERSION", basis.id.clone()),
                ("MINECRAFT_JAR", spieldatei.to_string_lossy().into_owned()),
                ("INSTALLER", installer.to_string_lossy().into_owned()),
                ("ROOT", arbeit.to_string_lossy().into_owned()),
            ]
            .map(|(k, v)| (k.to_owned(), v))
            .into(),
            wurzel: wurzel.clone(),
            arbeit: arbeit.clone(),
        };
        let (namen, erzeugt) = namen.mit_daten(&plan.daten)?;
        let schritte = plan.schritte.len();
        for (i, v) in plan.schritte.iter().enumerate() {
            self.melden(Ereignis::Fortschritt {
                schritt: Schritt::Modlader,
                dateien: i,
                dateien_gesamt: schritte,
                bytes: 0,
                bytes_gesamt: 0,
            });
            self.verarbeiten(l, basis, java, v, &namen)
                .await
                .map_err(|e| match e {
                    Fehler::LaderEinrichten { lader, grund } => Fehler::LaderEinrichten {
                        lader,
                        grund: (
                            format!("Schritt {} von {schritte}: {}", i + 1, grund.de),
                            format!("step {} of {schritte}: {}", i + 1, grund.en),
                        )
                            .into(),
                    },
                    e => e,
                })?;
        }
        if schritte > 0 {
            self.melden(Ereignis::Fortschritt {
                schritt: Schritt::Modlader,
                dateien: schritte,
                dateien_gesamt: schritte,
                bytes: 0,
                bytes_gesamt: 0,
            });
        }

        let mut pfade = plan.beigelegt;
        pfade.extend(erzeugt);
        let (a, manifest) = (arbeit.join("libraries"), plan.manifest);
        im_hintergrund(move || uebernehmen(&a, &wurzel, pfade, manifest)).await
    }

    async fn verarbeiten(
        &self,
        l: &Modlader,
        basis: &Manifest,
        java: &Java,
        v: &Verarbeitung,
        namen: &Namen,
    ) -> Ergebnis<()> {
        let gescheitert = |grund: Grund| Fehler::LaderEinrichten {
            lader: l.clone(),
            grund,
        };
        let args: Vec<_> = v
            .args
            .iter()
            .map(|a| namen.einsetzen(a))
            .collect::<Ergebnis<_>>()?;

        // Diesen Download macht der Launcher selbst, mit Prüfsumme aus dem Mojang-Manifest.
        let namensliste = basis.downloads.get("client_mappings");
        let ziel = args.iter().skip_while(|a| *a != "--output").nth(1);
        if let (true, Some(liste), Some(ziel)) = (
            args.iter().any(|a| a == "DOWNLOAD_MOJMAPS"),
            namensliste,
            ziel,
        ) {
            let auftrag = Auftrag {
                url: liste.url.clone(),
                ziel: ziel.into(),
                summe: liste.sha1.clone().map(Pruefsumme::Sha1),
                groesse: liste.size,
                gruendlich: true,
            };
            self.lader.alle(Schritt::Modlader, vec![auftrag]).await?;
            return Ok(());
        }

        let jar = namen.ort(&v.jar)?;
        let hauptklasse = hauptklasse(&jar)?;
        let mut klassenpfad = vec![jar];
        for k in &v.classpath {
            klassenpfad.push(namen.ort(k)?);
        }
        let trenner = Plattform::dieser_rechner().pfadtrenner();
        let klassenpfad: Vec<_> = klassenpfad.iter().map(|p| p.to_string_lossy()).collect();
        let mut befehl = konsolenbefehl(&java.programm);
        befehl
            .args(["-cp", &klassenpfad.join(trenner), &hauptklasse])
            .args(&args)
            .current_dir(&namen.arbeit);
        let ausgabe = self
            .lader
            .abbrechbar(async {
                befehl
                    .output()
                    .await
                    .map_err(|e| gescheitert(e.to_string().into()))
            })
            .await?;
        if !ausgabe.status.success() {
            let text = [ausgabe.stdout, ausgabe.stderr].concat();
            let protokoll = self.ordner.wurzel.join("logs").join("modlader.log");
            datei::schreiben(&protokoll, &text)?;
            return Err(gescheitert(
                (
                    format!("{}, Ausgabe in „{}“", ausgabe.status, protokoll.display()),
                    format!("{}, output in “{}”", ausgabe.status, protokoll.display()),
                )
                    .into(),
            ));
        }
        for (datei, summe) in &v.outputs {
            let pfad = PathBuf::from(namen.einsetzen(datei)?);
            let summe = Pruefsumme::Sha1(namen.einsetzen(summe)?);
            let name = pfad.file_name().unwrap_or_default().to_string_lossy();
            let grund = (
                format!("„{name}“ ist nicht wie erwartet"),
                format!("“{name}” is not as expected"),
            );
            let p = pfad.clone();
            if !im_hintergrund(move || Ok(datei::stimmt(&p, None, Some(&summe), true))).await? {
                return Err(gescheitert(grund.into()));
            }
        }
        Ok(())
    }
}

impl Erzeugt {
    fn stimmt(&self, wurzel: &Path) -> bool {
        relativ(&self.pfad).is_ok_and(|p| {
            let summe = Pruefsumme::Sha1(self.sha1.clone());
            datei::stimmt(&wurzel.join(p), Some(self.groesse), Some(&summe), true)
        })
    }
}

/// Was der Installer vorhat, unabhängig von seinem Alter.
struct Plan {
    manifest: Manifest,
    /// Lädt der Launcher: Werkzeuge der Schritte und deren Eingaben
    werkzeuge: Vec<Paketdatei>,
    schritte: Vec<Verarbeitung>,
    daten: BTreeMap<String, String>,
    /// Aus dem Installer ausgepackt, liegt schon im Arbeitsordner unter `libraries`.
    beigelegt: Vec<PathBuf>,
}

impl Plan {
    fn lesen(arbeit: &Path, basis: &Manifest) -> Ergebnis<Self> {
        let jar = arbeit.join("installer.jar");
        let mut archiv = archiv_oeffnen(&jar)?;
        let profil: serde_json::Value = json_aus(&mut archiv, "install_profile.json")?;
        let ergebnis = if profil.get("install").is_some() {
            Self::alt(&mut archiv, arbeit, json_wert(profil)?, basis)?
        } else {
            Self::neu(&mut archiv, arbeit, json_wert(profil)?)?
        };
        if ergebnis.manifest.inherits_from.as_ref() != Some(&basis.id) {
            return Err(unbrauchbar((
                "andere Minecraft-Version",
                "different Minecraft version",
            )));
        }
        Ok(ergebnis)
    }

    fn neu(archiv: &mut Archiv, arbeit: &Path, profil: Neu) -> Ergebnis<Self> {
        let manifest: Manifest = json_aus(archiv, profil.json.trim_start_matches('/'))?;
        if manifest.inherits_from.as_ref() != Some(&profil.minecraft) {
            return Err(unbrauchbar((
                "andere Minecraft-Version",
                "different Minecraft version",
            )));
        }
        let mut werkzeuge = vec![];
        let mut beigelegt = vec![];
        for (b, fuer_schritte) in (profil.libraries.iter().map(|b| (b, true)))
            .chain(manifest.libraries.iter().map(|b| (b, false)))
        {
            let Some(d) = b.hauptdatei("")? else {
                continue;
            };
            if !d.url.is_empty() {
                if fuer_schritte {
                    werkzeuge.push(d);
                }
                continue;
            }
            // Ohne Adresse liegt die Datei bei, oder sie entsteht erst in einem der Schritte.
            let innen = format!("maven/{}", pfadtext(&d.pfad));
            if beigelegt.contains(&d.pfad) || archiv.index_for_name(&innen).is_none() {
                continue;
            }
            let ziel = arbeit.join("libraries").join(&d.pfad);
            auspacken(archiv, &innen, &ziel)?;
            if !datei::stimmt(&ziel, d.groesse, d.summe.as_ref(), true) {
                return Err(Fehler::Beschaedigt { datei: innen });
            }
            beigelegt.push(d.pfad);
        }
        let mut daten = BTreeMap::new();
        for (name, wert) in profil.data {
            let mut wert = wert.client;
            if let Some(innen) = wert.strip_prefix('/') {
                let ziel = arbeit.join("daten").join(relativ(innen)?);
                auspacken(archiv, innen, &ziel)?;
                wert = format!("'{}'", ziel.display());
            }
            daten.insert(name, wert);
        }
        let fuer_client = |v: &Verarbeitung| {
            v.sides
                .as_ref()
                .is_none_or(|s| s.iter().any(|s| s == "client"))
        };
        Ok(Self {
            manifest,
            werkzeuge,
            schritte: profil.processors.into_iter().filter(fuer_client).collect(),
            daten,
            beigelegt,
        })
    }

    /// Vor 1.13 (bis auf späte 1.12.2): Forge liegt fertig bei und ändert das Spiel erst beim Laden.
    fn alt(
        archiv: &mut Archiv,
        arbeit: &Path,
        mut profil: Alt,
        basis: &Manifest,
    ) -> Ergebnis<Self> {
        if let Some(alle) = profil.version_info["libraries"].as_array_mut() {
            // Manche Bibliotheken braucht nur der Server.
            alle.retain(|b| b["clientreq"] != false);
            for b in alle {
                // Die erste Summe gilt dem Jar, die zweite einer gepackten Fassung.
                if let Some(summe) = b["checksums"].get(0).cloned() {
                    b["sha1"] = summe;
                }
            }
        }
        let mut manifest: Manifest = json_wert(profil.version_info)?;
        manifest.inherits_from = Some(profil.install.minecraft);
        // Bis 1.6 zählen die Installer auch die Bibliotheken des Spiels auf, aber ohne Adressen und
        // Prüfsummen. Da gelten die Angaben von Mojang.
        manifest
            .libraries
            .retain(|b| !basis.libraries.iter().any(|m| m.name == b.name));

        let forge = profil.install.path;
        let pfad = relativ(&Koordinate::lesen(&forge)?.pfad())?;
        let ziel = arbeit.join("libraries").join(&pfad);
        auspacken(archiv, &profil.install.file_path, &ziel)?;
        let summe = datei::sha1_datei(&ziel)?;
        for b in manifest.libraries.iter_mut().filter(|b| b.name == forge) {
            b.sha1 = Some(summe.clone());
        }
        Ok(Self {
            manifest,
            werkzeuge: vec![],
            schritte: vec![],
            daten: BTreeMap::new(),
            beigelegt: vec![pfad],
        })
    }
}

/// Löst die Namen in den Schritten auf: `{NAME}`, `[maven:name:version]`, `'Text'`.
struct Namen {
    geladen: HashSet<PathBuf>,
    werte: BTreeMap<String, String>,
    wurzel: PathBuf,
    arbeit: PathBuf,
}

impl Namen {
    /// Nimmt die Daten des Installers auf. Liefert dazu, welche Dateien dabei entstehen sollen.
    fn mit_daten(mut self, daten: &BTreeMap<String, String>) -> Ergebnis<(Self, Vec<PathBuf>)> {
        let mut entsteht = vec![];
        for (name, wert) in daten {
            let fertig = if let Some(text) = in_klammern(wert, '\'', '\'') {
                text.to_owned()
            } else {
                let ort = PathBuf::from(self.einsetzen(wert)?);
                if let Ok(pfad) = ort.strip_prefix(self.arbeit.join("libraries")) {
                    entsteht.push(pfad.to_owned());
                    let oben = ort.parent().unwrap_or(&self.arbeit);
                    fs::create_dir_all(oben).map_err(|e| Fehler::datei(oben, e))?;
                }
                ort.to_string_lossy().into_owned()
            };
            self.werte.insert(name.clone(), fertig);
        }
        Ok((self, entsteht))
    }

    /// Geladenes liegt unter `libraries`, alles andere entsteht im Arbeitsordner.
    fn ort(&self, name: &str) -> Ergebnis<PathBuf> {
        let pfad = relativ(&Koordinate::lesen(name)?.pfad())?;
        Ok(if self.geladen.contains(&pfad) {
            self.wurzel.join(pfad)
        } else {
            self.arbeit.join("libraries").join(pfad)
        })
    }

    fn einsetzen(&self, text: &str) -> Ergebnis<String> {
        if let Some(name) = in_klammern(text, '[', ']') {
            return Ok(self.ort(name)?.to_string_lossy().into_owned());
        }
        let mut raus = String::new();
        let mut rest = text;
        while let Some((vorn, hinten)) = rest.split_once('{') {
            let (name, danach) = hinten
                .split_once('}')
                .ok_or_else(|| unbrauchbar(format!("Argument {text}")))?;
            let wert = self.werte.get(name);
            raus += vorn;
            raus += wert.ok_or_else(|| {
                unbrauchbar((
                    format!("unbekannter Name „{name}“"),
                    format!("unknown name “{name}”"),
                ))
            })?;
            rest = danach;
        }
        Ok(raus + rest)
    }
}

fn in_klammern(text: &str, auf: char, zu: char) -> Option<&str> {
    text.strip_prefix(auf)?.strip_suffix(zu)
}

/// Verschiebt alles Entstandene nach `libraries` und merkt sich die Prüfsummen für spätere Starts.
fn uebernehmen(
    arbeit: &Path,
    wurzel: &Path,
    mut pfade: Vec<PathBuf>,
    manifest: Manifest,
) -> Ergebnis<Fertig> {
    // Was das Profil ohne Adresse nennt, muss jetzt da sein.
    for b in &manifest.libraries {
        if let Some(d) = b.hauptdatei("https://nirgends/")? {
            let da = arbeit.join(&d.pfad);
            if d.url.is_empty() && !datei::stimmt(&da, d.groesse, d.summe.as_ref(), true) {
                return Err(unbrauchbar((
                    format!("„{}“ fehlt", pfadtext(&d.pfad)),
                    format!("“{}” is missing", pfadtext(&d.pfad)),
                )));
            }
        }
    }
    pfade.sort();
    pfade.dedup();
    // Zwischenergebnisse für den Server entstehen beim Client nicht.
    pfade.retain(|p| arbeit.join(p).is_file());
    let mut dateien = vec![];
    for p in pfade {
        let (von, nach) = (arbeit.join(&p), wurzel.join(&p));
        let e = Erzeugt {
            sha1: datei::sha1_datei(&von)?,
            groesse: fs::metadata(&von)
                .map_err(|e| Fehler::datei(&von, e))?
                .len(),
            pfad: pfadtext(&p),
        };
        // Gleiches nicht anfassen, ein laufendes Spiel könnte es benutzen.
        if !e.stimmt(wurzel) {
            datei::verschieben(&von, &nach)?;
        }
        dateien.push(e);
    }
    Ok(Fertig { manifest, dateien })
}

fn pfadtext(p: &Path) -> String {
    let teile: Vec<_> = p.iter().map(|t| t.to_string_lossy()).collect();
    teile.join("/")
}

fn unbrauchbar(grund: impl Into<Grund>) -> Fehler {
    let g = grund.into();
    Fehler::Manifest {
        grund: (
            format!("Installer: {}", g.de),
            format!("Installer: {}", g.en),
        )
            .into(),
    }
}

fn json_wert<T: DeserializeOwned>(wert: serde_json::Value) -> Ergebnis<T> {
    serde_json::from_value(wert).map_err(|e| unbrauchbar(e.to_string()))
}

fn archiv_oeffnen(jar: &Path) -> Ergebnis<Archiv> {
    let datei = File::open(jar).map_err(|e| Fehler::datei(jar, e))?;
    Archiv::new(datei).map_err(|e| Fehler::archiv(jar, e))
}

fn json_aus<T: DeserializeOwned>(archiv: &mut Archiv, name: &str) -> Ergebnis<T> {
    let text = text_aus(archiv, name)?;
    serde_json::from_str(&text).map_err(|e| unbrauchbar(format!("{name}: {e}")))
}

fn text_aus(archiv: &mut Archiv, name: &str) -> Ergebnis<String> {
    let mut text = String::new();
    archiv
        .by_name(name)
        .map_err(|e| unbrauchbar(format!("{name}: {e}")))?
        .take(16 << 20)
        .read_to_string(&mut text)
        .map_err(|e| unbrauchbar(format!("{name}: {e}")))?;
    Ok(text)
}

fn auspacken(archiv: &mut Archiv, name: &str, ziel: &Path) -> Ergebnis<()> {
    let eintrag = archiv
        .by_name(name)
        .map_err(|e| unbrauchbar(format!("{name}: {e}")))?;
    if eintrag.size() > EINTRAG_HOECHSTENS {
        return Err(unbrauchbar((
            format!("{name} ist zu groß"),
            format!("{name} is too large"),
        )));
    }
    let oben = ziel.parent().unwrap_or(Path::new("."));
    fs::create_dir_all(oben)
        .and_then(|()| File::create(ziel))
        .and_then(|mut raus| std::io::copy(&mut eintrag.take(EINTRAG_HOECHSTENS), &mut raus))
        .map(drop)
        .map_err(|e| Fehler::datei(ziel, e))
}

/// `Main-Class` aus dem Jar. Lange Zeilen gehen dort mit einem Leerzeichen in der nächsten weiter.
fn hauptklasse(jar: &Path) -> Ergebnis<String> {
    let text = text_aus(&mut archiv_oeffnen(jar)?, "META-INF/MANIFEST.MF")?;
    let text = text.replace("\r\n", "\n").replace("\n ", "");
    text.lines()
        .find_map(|z| z.strip_prefix("Main-Class:"))
        .map(|k| k.trim().to_owned())
        .ok_or_else(|| unbrauchbar(("Werkzeug ohne Hauptklasse", "tool without a main class")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn neoforge_zweige() {
        for (minecraft, zweig, zusatz) in [
            ("1.21", "21.0.", None),
            ("1.21.11", "21.11.", None),
            ("26.1", "26.1.0.", None),
            ("26.4.1", "26.4.1.", None),
            ("26.1-snapshot-3", "26.1.0.", Some("snapshot-3")),
        ] {
            let soll = Some((zweig.to_owned(), zusatz));
            assert_eq!(neoforge_zweig(minecraft), soll, "{minecraft}");
        }
        assert_eq!(neoforge_zweig("b1.7.3"), None);
        assert_eq!(neoforge_zweig("25w14craftmine"), None);
    }

    #[test]
    fn namen_in_schritten() {
        let o = tempfile::tempdir().unwrap();
        let n = Namen {
            geladen: [PathBuf::from("a/b/1/b-1.zip")].into(),
            werte: [("SIDE".to_owned(), "client".to_owned())].into(),
            wurzel: "/lib".into(),
            arbeit: o.path().into(),
        };
        let daten = [("X", "[a:b:1:srg]"), ("X_SHA", "'ab{c}'")]
            .map(|(k, v)| (k.to_owned(), v.to_owned()))
            .into();
        let (n, entsteht) = n.mit_daten(&daten).unwrap();
        assert_eq!(entsteht, [PathBuf::from("a/b/1/b-1-srg.jar")]);
        let x = o.path().join("libraries/a/b/1/b-1-srg.jar");
        assert_eq!(PathBuf::from(n.einsetzen("{X}").unwrap()), x);
        assert_eq!(n.einsetzen("{X_SHA}").unwrap(), "ab{c}");
        assert_eq!(n.einsetzen("--{SIDE}!").unwrap(), "--client!");
        let zip = PathBuf::from(n.einsetzen("[a:b:1@zip]").unwrap());
        assert_eq!(zip, Path::new("/lib/a/b/1/b-1.zip"));
        for boese in ["{FEHLT}", "{offen", "[a:../../../../x:1]", "[kaputt]"] {
            assert!(n.einsetzen(boese).is_err(), "{boese}");
        }
    }
}
