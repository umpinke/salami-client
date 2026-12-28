//! Downloads und Installation gegen einen lokalen Server, der auch Unsinn antwortet.

use salami_core::datei::{sha1_hex, Pruefsumme};
use salami_core::installieren::Installationswunsch;
use salami_core::laden::Auftrag;
use salami_core::lader::{Laderart, Laderwahl, Laderwunsch};
use salami_core::{Abbruch, Ereignis, Fehler, Hinweis, Kern, Ordner, Schritt};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

#[derive(Clone)]
enum Antwort {
    Gut(Vec<u8>),
    Status(u16),
    /// Verspricht alles, bricht aber nach der Hälfte ab.
    Halb(Vec<u8>),
    /// Schickt den Anfang und dann nichts mehr.
    Haengt,
}

struct Server {
    basis: String,
    /// Je Pfad die Antworten der Reihe nach; die letzte bleibt.
    antworten: Arc<Mutex<HashMap<String, Vec<Antwort>>>>,
    anfragen: Arc<Mutex<Vec<String>>>,
    lauf: tokio::task::JoinHandle<()>,
}

impl Server {
    async fn neu() -> Self {
        let horcher = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let basis = format!("http://{}", horcher.local_addr().unwrap());
        let antworten: Arc<Mutex<HashMap<String, Vec<Antwort>>>> = Default::default();
        let anfragen: Arc<Mutex<Vec<String>>> = Default::default();
        let (a, f) = (antworten.clone(), anfragen.clone());
        let lauf = tokio::spawn(async move {
            while let Ok((mut s, _)) = horcher.accept().await {
                let (a, f) = (a.clone(), f.clone());
                tokio::spawn(async move {
                    let mut kopf = vec![];
                    while !kopf.ends_with(b"\r\n\r\n") {
                        let Ok(b) = s.read_u8().await else { return };
                        kopf.push(b);
                    }
                    let kopf = String::from_utf8(kopf).unwrap();
                    let pfad = kopf.split(' ').nth(1).unwrap().to_owned();
                    f.lock().unwrap().push(pfad.clone());
                    let antwort = match a.lock().unwrap().get_mut(&pfad) {
                        Some(l) if l.len() > 1 => l.remove(0),
                        Some(l) => l[0].clone(),
                        None => Antwort::Status(404),
                    };
                    let kopf = |status, laenge| {
                        format!("HTTP/1.1 {status} X\r\nContent-Length: {laenge}\r\nConnection: close\r\n\r\n").into_bytes()
                    };
                    let _ = match antwort {
                        Antwort::Gut(d) => s.write_all(&[kopf(200, d.len()), d].concat()).await,
                        Antwort::Status(st) => s.write_all(&kopf(st, 0)).await,
                        Antwort::Halb(d) => {
                            s.write_all(&[kopf(200, d.len()), d[..d.len() / 2].to_vec()].concat())
                                .await
                        }
                        Antwort::Haengt => {
                            let _ = s
                                .write_all(&[kopf(200, 100), b"anfang".to_vec()].concat())
                                .await;
                            tokio::time::sleep(Duration::from_secs(60)).await;
                            Ok(())
                        }
                    };
                });
            }
        });
        Self {
            basis,
            antworten,
            anfragen,
            lauf,
        }
    }

    fn legen(&self, pfad: &str, antworten: Vec<Antwort>) {
        self.antworten
            .lock()
            .unwrap()
            .insert(pfad.into(), antworten);
    }
    fn gut(&self, pfad: &str, daten: impl AsRef<[u8]>) {
        self.legen(pfad, vec![Antwort::Gut(daten.as_ref().to_vec())]);
    }
    fn auftrag(&self, pfad: &str, ziel: &Path, inhalt: &[u8]) -> Auftrag {
        Auftrag {
            url: format!("{}{pfad}", self.basis),
            ziel: ziel.to_owned(),
            summe: Some(Pruefsumme::Sha1(sha1_hex(inhalt))),
            groesse: Some(inhalt.len() as u64),
            gruendlich: true,
        }
    }
    fn zahl(&self, pfad: &str) -> usize {
        self.anfragen
            .lock()
            .unwrap()
            .iter()
            .filter(|p| *p == pfad)
            .count()
    }
}

type Ereignisse = Arc<Mutex<Vec<Ereignis>>>;

fn kern(ordner: &Path, s: &Server) -> (Kern, Ereignisse) {
    let ereignisse = Ereignisse::default();
    let e = ereignisse.clone();
    let melder = Arc::new(move |x| e.lock().unwrap().push(x));
    let mut k = Kern::neu(Ordner::neu(ordner).unwrap(), melder, Abbruch::new()).unwrap();
    k.lader.pause = Duration::from_millis(5);
    let a = &mut k.adressen;
    a.versionsliste = format!("{}/liste", s.basis);
    a.assets = format!("{}/assets", s.basis);
    a.fabric = format!("{}/fabric", s.basis);
    a.quilt = format!("{}/quilt", s.basis);
    a.neoforge = format!("{}/neo", s.basis);
    a.forge = format!("{}/forge", s.basis);
    a.forge_liste = format!("{}/forge-liste", s.basis);
    a.bibliotheken = format!("{}/maven/", s.basis);
    a.java = format!("{}/java", s.basis);
    a.adoptium = format!("{}/adoptium", s.basis);
    (k, ereignisse)
}

fn dateien(ordner: &Path) -> Vec<String> {
    let mut n: Vec<_> = fs::read_dir(ordner)
        .unwrap()
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .collect();
    n.sort();
    n
}

#[tokio::test]
async fn kaputte_halbe_und_gestoerte_downloads_werden_wiederholt() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let (k, ereignisse) = kern(o.path(), &s);
    let gut = b"der richtige Inhalt".to_vec();
    let falsch = b"der falsche  Inhalt".to_vec();
    s.legen(
        "/a",
        vec![
            Antwort::Gut(falsch.clone()),
            Antwort::Halb(gut.clone()),
            Antwort::Status(503),
            Antwort::Gut(gut.clone()),
        ],
    );
    s.legen(
        "/lang",
        vec![
            Antwort::Gut([gut.clone(), gut.clone()].concat()),
            Antwort::Gut(gut.clone()),
        ],
    );
    let auftraege = vec![
        s.auftrag("/a", &o.path().join("x/a"), &gut),
        s.auftrag("/lang", &o.path().join("x/b"), &gut),
    ];
    assert_eq!(
        k.lader
            .alle(Schritt::Mods, auftraege.clone())
            .await
            .unwrap(),
        2
    );
    assert_eq!(fs::read(o.path().join("x/a")).unwrap(), gut);
    assert_eq!(s.zahl("/a"), 4);
    let letztes = ereignisse.lock().unwrap().last().cloned().unwrap();
    let n = gut.len() as u64 * 2;
    assert_eq!(
        letztes,
        Ereignis::Fortschritt {
            schritt: Schritt::Mods,
            dateien: 2,
            dateien_gesamt: 2,
            bytes: n,
            bytes_gesamt: n
        }
    );
    // Vorhandenes nicht neu laden, Beschädigtes schon.
    assert_eq!(
        k.lader
            .alle(Schritt::Mods, auftraege.clone())
            .await
            .unwrap(),
        0
    );
    fs::write(o.path().join("x/a"), &falsch).unwrap();
    assert_eq!(k.lader.alle(Schritt::Mods, auftraege).await.unwrap(), 1);
}

#[tokio::test]
async fn dauerhaft_kaputt_hinterlaesst_nichts() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let (k, _) = kern(o.path(), &s);
    s.gut("/a", "xxxx");
    s.legen("/halb", vec![Antwort::Halb(b"abcd".to_vec())]);
    let ziel = o.path().join("x/a");
    let r = k
        .lader
        .alle(Schritt::Mods, vec![s.auftrag("/a", &ziel, b"abcd")])
        .await;
    assert!(matches!(r, Err(Fehler::Beschaedigt { .. })), "{r:?}");
    let r = k
        .lader
        .alle(Schritt::Mods, vec![s.auftrag("/halb", &ziel, b"abcd")])
        .await;
    assert!(matches!(r, Err(Fehler::Netz { .. })), "{r:?}");
    let r = k
        .lader
        .alle(Schritt::Mods, vec![s.auftrag("/fehlt", &ziel, b"abcd")])
        .await;
    assert!(matches!(r, Err(Fehler::NichtGefunden { .. })), "{r:?}");
    assert_eq!((s.zahl("/a"), s.zahl("/fehlt")), (4, 1));
    assert!(dateien(&o.path().join("x")).is_empty());
}

#[tokio::test]
async fn abbruch_raeumt_auf() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let (k, _) = kern(o.path(), &s);
    s.legen("/a", vec![Antwort::Haengt]);
    let mut auftrag = s.auftrag("/a", &o.path().join("x/a"), b"");
    auftrag.groesse = Some(100);
    let abbruch = k.lader.abbruch.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(200)).await;
        abbruch.cancel();
    });
    let r = tokio::time::timeout(
        Duration::from_secs(5),
        k.lader.alle(Schritt::Mods, vec![auftrag]),
    )
    .await;
    assert!(matches!(r, Ok(Err(Fehler::Abgebrochen))));
    assert!(dateien(&o.path().join("x")).is_empty());
}

#[tokio::test]
async fn unverschluesselte_fremde_adresse_abgelehnt() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let (k, _) = kern(o.path(), &s);
    assert!(matches!(
        k.lader.bytes("http://example.org/x").await,
        Err(Fehler::Manifest { .. })
    ));
}

#[tokio::test]
async fn zu_voller_datentraeger_wird_vorher_gemeldet() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let (k, _) = kern(o.path(), &s);
    let mut auftrag = s.auftrag("/a", &o.path().join("a"), b"x");
    auftrag.groesse = Some(1 << 60);
    let r = k.lader.alle(Schritt::Mods, vec![auftrag]).await;
    assert!(matches!(r, Err(Fehler::Speicherplatz { .. })));
    assert_eq!(s.zahl("/a"), 0);
}

#[tokio::test]
async fn dateien_des_offiziellen_launchers_werden_uebernommen() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let (mut k, _) = kern(o.path(), &s);
    let fremd = o.path().join("fremd");
    fs::create_dir_all(fremd.join("libraries")).unwrap();
    fs::write(fremd.join("libraries/gut.jar"), "gut").unwrap();
    fs::write(fremd.join("libraries/schlecht.jar"), "boe").unwrap();
    k.lader.vorlage = Some(fremd);
    s.gut("/b", "gut");
    let auftraege = ["gut.jar", "schlecht.jar"]
        .map(|n| s.auftrag("/b", &k.ordner.bibliotheken().join(n), b"gut"))
        .to_vec();
    assert_eq!(
        k.lader
            .alle(Schritt::Bibliotheken, auftraege)
            .await
            .unwrap(),
        1
    );
    assert_eq!(
        fs::read(k.ordner.bibliotheken().join("schlecht.jar")).unwrap(),
        b"gut"
    );
}

/// Spielt die Werkzeuge der Installer nach: `java -cp <pfad> <klasse> <was> <datei> <inhalt>`
const JAVA: &str = r#"#!/bin/sh
shift 3
case "$1" in
  schreiben) printf %s "$3" > "$2" ;;
  scheitern) echo "geht nicht" >&2; exit 3 ;;
  warten) printf halb > "$2"; echo $$ > "$3"; exec sleep 60 ;;
esac
"#;

/// Kleine Nachbildung von Mojang und Fabric mit einer Version „1.0“.
fn dienste_aufbauen(s: &Server) {
    let b = &s.basis;
    let verweis = |pfad: &str, daten: &str| {
        s.gut(pfad, daten);
        format!(
            r#""url":"{b}{pfad}","sha1":"{}","size":{}"#,
            sha1_hex(daten.as_bytes()),
            daten.len()
        )
    };
    let ton = "ton";
    let hash = sha1_hex(ton.as_bytes());
    s.gut(&format!("/assets/{}/{hash}", &hash[..2]), ton);
    let index = verweis(
        "/index",
        &format!(r#"{{"objects":{{"a/b.ogg":{{"hash":"{hash}","size":3}}}}}}"#),
    );
    let version = format!(
        r#"{{"id":"1.0","type":"release","mainClass":"Main","arguments":{{"game":[],"jvm":[]}},
          "assetIndex":{{"id":"5",{index}}},"downloads":{{"client":{{{}}}}},
          "javaVersion":{{"component":"java-test","majorVersion":21}},
          "logging":{{"client":{{"argument":"-Dlog=${{path}}","file":{{"id":"c.xml",{}}}}}}},
          "libraries":[{{"name":"a:b:1","downloads":{{"artifact":{{"path":"a/b/1/b-1.jar",{}}}}}}}]}}"#,
        verweis("/client", "client"),
        verweis("/log", "<x/>"),
        verweis("/lib", "lib"),
    );
    let version = verweis("/version", &version);
    s.gut(
        "/liste",
        format!(
            r#"{{"latest":{{"release":"1.0","snapshot":"1.0"}},"versions":[{{"id":"1.0","type":"release","time":"","releaseTime":"2026",{version}}}]}}"#
        ),
    );
    s.gut(
        "/fabric/versions/loader/1.0",
        r#"[{"loader":{"version":"0.21-beta","stable":false}},{"loader":{"version":"0.20","stable":true}}]"#,
    );
    s.gut(
        "/fabric/versions/loader/1.0/0.20/profile/json",
        format!(
            r#"{{"id":"fabric-loader-0.20-1.0","inheritsFrom":"1.0","type":"release","mainClass":"Knot","arguments":{{"game":[],"jvm":[]}},
              "libraries":[{{"name":"net.fabricmc:fabric-loader:0.20","url":"{b}/maven/"}}]}}"#
        ),
    );
    let loader = "/maven/net/fabricmc/fabric-loader/0.20/fabric-loader-0.20.jar";
    s.gut(loader, "loader");
    s.gut(&format!("{loader}.sha1"), sha1_hex(b"loader"));
    let java = verweis("/java-datei", JAVA);
    let laufzeit = verweis(
        "/java-manifest",
        &format!(
            r#"{{"files":{{"bin":{{"type":"directory"}},"bin/java":{{"type":"file","executable":true,"downloads":{{"raw":{{{java}}}}}}},
               "bin/javaw.exe":{{"type":"file","executable":true,"downloads":{{"raw":{{{java}}}}}}},"legal/l":{{"type":"link","target":"../bin/java"}}}}}}"#
        ),
    );
    let namen = ["linux", "mac-os", "mac-os-arm64", "windows-x64"];
    let je = namen.map(|n| format!(r#""{n}":{{"java-test":[{{"manifest":{{{laufzeit}}}}}]}}"#));
    s.gut("/java", format!("{{{}}}", je.join(",")));
}

fn lader(art: Laderart, version: Option<&str>) -> Option<Laderwunsch> {
    let wahl = version.map_or(Laderwahl::Empfohlen, |v| Laderwahl::Fest(v.into()));
    Some(Laderwunsch { art, wahl })
}

fn wunsch() -> Installationswunsch {
    Installationswunsch {
        minecraft: "1.0".into(),
        lader: lader(Laderart::Fabric, None),
        ..Default::default()
    }
}

#[tokio::test]
async fn ganze_installation_und_danach_offline() {
    let s = Server::neu().await;
    dienste_aufbauen(&s);
    let o = tempfile::tempdir().unwrap();
    let ordner = o.path().join("Dätön ordner");
    let (k, _) = kern(&ordner, &s);
    let i = k.installieren(&wunsch()).await.unwrap();
    assert_eq!(i.lader.unwrap().to_string(), "Fabric 0.20");
    assert_eq!((i.manifest.main_class.as_str(), i.java.haupt), ("Knot", 21));
    assert!(i.klassenpfad.iter().all(|p| p.is_file()) && i.klassenpfad.len() == 3);
    assert!(i.java.programm.is_file() && i.protokoll.unwrap().ends_with("c.xml"));

    // Beschädigte Bibliothek wird beim nächsten Mal ersetzt.
    let lib = ordner.join("meta/libraries/a/b/1/b-1.jar");
    fs::write(&lib, "bil").unwrap();
    k.installieren(&wunsch()).await.unwrap();
    assert_eq!(fs::read(&lib).unwrap(), b"lib");

    // Server weg und Zwischenspeicher veraltet: Installiertes startet trotzdem.
    s.lauf.abort();
    let _ = s.lauf.await;
    let alt = std::time::SystemTime::now() - Duration::from_secs(90_000);
    for datei in [
        "versions/version_manifest_v2.json",
        "versions/1.0/fabric-loader.json",
    ] {
        let d = fs::File::options()
            .append(true)
            .open(ordner.join("meta").join(datei))
            .unwrap();
        d.set_modified(alt).unwrap();
    }
    let anfragen = s.anfragen.clone();
    let rest = Server {
        basis: s.basis,
        antworten: s.antworten,
        anfragen,
        lauf: tokio::spawn(async {}),
    };
    let (k, ereignisse) = kern(&ordner, &rest);
    let i = k.installieren(&wunsch()).await.unwrap();
    assert_eq!(i.lader.unwrap().to_string(), "Fabric 0.20");
    let hinweise = ereignisse
        .lock()
        .unwrap()
        .iter()
        .filter(|e| {
            matches!(
                e,
                Ereignis::Hinweis {
                    hinweis: Hinweis::Offline { .. }
                }
            )
        })
        .count();
    assert_eq!(hinweise, 2);

    // Nicht Installiertes dagegen nicht.
    let leer = o.path().join("leer");
    let (k, _) = kern(&leer, &rest);
    assert!(matches!(
        k.installieren(&wunsch()).await,
        Err(Fehler::VersionOffline { .. })
    ));
}

#[tokio::test]
async fn anmeldeseite_statt_json_zerstoert_den_zwischenspeicher_nicht() {
    let s = Server::neu().await;
    dienste_aufbauen(&s);
    let o = tempfile::tempdir().unwrap();
    let (k, _) = kern(o.path(), &s);
    k.versionsliste().await.unwrap();
    let pfad = o.path().join("meta/versions/version_manifest_v2.json");
    let vorher = fs::read(&pfad).unwrap();
    fs::File::options()
        .append(true)
        .open(&pfad)
        .unwrap()
        .set_modified(std::time::SystemTime::now() - Duration::from_secs(9999))
        .unwrap();
    s.gut("/liste", "<html>Bitte anmelden</html>");
    assert_eq!(k.versionsliste().await.unwrap().versions.len(), 1);
    assert_eq!(fs::read(&pfad).unwrap(), vorher);
    let (k, _) = kern(&o.path().join("neu"), &s);
    assert!(matches!(
        k.versionsliste().await,
        Err(Fehler::Antwort { .. })
    ));
}

#[tokio::test]
async fn unbekannte_versionen() {
    let s = Server::neu().await;
    dienste_aufbauen(&s);
    let o = tempfile::tempdir().unwrap();
    let (k, _) = kern(o.path(), &s);
    assert!(matches!(
        k.version("9.9").await,
        Err(Fehler::VersionUnbekannt { .. })
    ));
    assert!(k.version("../1.0").await.is_err());
    assert!(matches!(
        k.fabric_versionen("9.9").await,
        Err(Fehler::LaderFehlt { .. })
    ));
    let fest = Installationswunsch {
        lader: lader(Laderart::Fabric, Some("0.1")),
        ..wunsch()
    };
    assert!(matches!(
        k.installieren(&fest).await,
        Err(Fehler::LaderVersionFehlt { .. })
    ));
}

#[tokio::test]
async fn quilt_nimmt_die_neueste_stabile() {
    let s = Server::neu().await;
    dienste_aufbauen(&s);
    let b = &s.basis;
    s.gut(
        "/quilt/versions/loader/1.0",
        r#"[{"loader":{"version":"0.21.0-beta.1"}},{"loader":{"version":"0.9.2"}},{"loader":{"version":"0.20.1"}},{"loader":{"version":"../x"}}]"#,
    );
    s.gut(
        "/quilt/versions/loader/1.0/0.20.1/profile/json",
        format!(
            r#"{{"id":"quilt-loader-0.20.1-1.0","inheritsFrom":"1.0","mainClass":"Quilt","libraries":[{{"name":"org.quiltmc:quilt-loader:0.20.1","url":"{b}/maven/"}}]}}"#
        ),
    );
    let jar = "/maven/org/quiltmc/quilt-loader/0.20.1/quilt-loader-0.20.1.jar";
    s.gut(jar, "quilt");
    s.gut(&format!("{jar}.sha1"), sha1_hex(b"quilt"));
    let o = tempfile::tempdir().unwrap();
    let (k, _) = kern(o.path(), &s);
    let liste = k.lader_versionen(Laderart::Quilt, "1.0").await.unwrap();
    let namen: Vec<_> = liste.iter().map(|v| v.version.as_str()).collect();
    assert_eq!(namen, ["0.21.0-beta.1", "0.20.1", "0.9.2"]);
    let mit = |version| Installationswunsch {
        lader: lader(Laderart::Quilt, version),
        ..wunsch()
    };
    let i = k.installieren(&mit(None)).await.unwrap();
    assert_eq!(i.lader.unwrap().to_string(), "Quilt 0.20.1");
    assert_eq!(i.manifest.main_class, "Quilt");
    assert!(matches!(
        k.installieren(&mit(Some("0.1"))).await,
        Err(Fehler::LaderVersionFehlt { .. })
    ));
}

fn archiv(dateien: &[(&str, &[u8])]) -> Vec<u8> {
    use std::io::Write;
    let mut z = zip::ZipWriter::new(std::io::Cursor::new(vec![]));
    for (name, inhalt) in dateien {
        z.start_file(*name, zip::write::SimpleFileOptions::default())
            .unwrap();
        z.write_all(inhalt).unwrap();
    }
    z.finish().unwrap().into_inner()
}

const FORGE_VERSION: &str = r#"{"id":"1.0-forge-5","inheritsFrom":"1.0","mainClass":"Forge","libraries":[
  {"name":"f:bei:1","downloads":{"artifact":{"path":"f/bei/1/bei-1.jar","url":"","sha1":"SUMME","size":3}}}]}"#;

/// Stellt Forge 1.6-5 mit einem Installer bereit, der diese Schritte und Daten hat.
fn forge_aufbauen(s: &Server, schritte: &str, daten: &str) {
    dienste_aufbauen(s);
    // Der Launcher bietet Forge erst ab 1.6 an, also heißt die Version hier anders.
    let liste = s.antworten.lock().unwrap()["/liste"][0].clone();
    let Antwort::Gut(liste) = liste else {
        unreachable!()
    };
    let version = s.antworten.lock().unwrap()["/version"][0].clone();
    let Antwort::Gut(version) = version else {
        unreachable!()
    };
    let neu = String::from_utf8(version.clone())
        .unwrap()
        .replace(r#""id":"1.0""#, r#""id":"1.6""#);
    s.gut("/version", &neu);
    s.gut(
        "/liste",
        String::from_utf8(liste)
            .unwrap()
            .replace("1.0", "1.6")
            .replace(&sha1_hex(&version), &sha1_hex(neu.as_bytes())),
    );
    s.gut(
        "/forge-liste/maven-metadata.json",
        r#"{"1.6":["1.6-4","1.6-5-1.6","1.6-6"]}"#,
    );
    s.gut(
        "/forge-liste/promotions_slim.json",
        r#"{"promos":{"1.6-recommended":"5","1.6-latest":"6"}}"#,
    );
    let werkzeug = archiv(&[(
        "META-INF/MANIFEST.MF",
        b"Manifest-Version: 1.0\r\nMain-Class: w.Haupt\r\n klasse\r\n",
    )]);
    s.gut("/werkzeug", &werkzeug);
    let profil = format!(
        r#"{{"spec":1,"minecraft":"1.6","json":"/version.json","data":{{{daten}}},"processors":[{schritte}],"libraries":[
          {{"name":"w:w:1","downloads":{{"artifact":{{"path":"w/w/1/w-1.jar","url":"{}/werkzeug","sha1":"{}","size":{}}}}}}}]}}"#,
        s.basis,
        sha1_hex(&werkzeug),
        werkzeug.len()
    );
    let version = FORGE_VERSION
        .replace("1.0", "1.6")
        .replace("SUMME", &sha1_hex(b"bei"));
    installer_legen(
        s,
        &archiv(&[
            ("install_profile.json", profil.as_bytes()),
            ("version.json", version.as_bytes()),
            ("maven/f/bei/1/bei-1.jar", b"bei"),
            ("data/p.lzma", b"flicken"),
        ]),
    );
}

const INSTALLER: &str = "/forge/net/minecraftforge/forge/1.6-5-1.6/forge-1.6-5-1.6-installer.jar";

fn installer_legen(s: &Server, jar: &[u8]) {
    s.gut(INSTALLER, jar);
    s.gut(&format!("{INSTALLER}.sha1"), sha1_hex(jar));
}

fn forge(version: Option<&str>) -> Installationswunsch {
    Installationswunsch {
        minecraft: "1.6".into(),
        lader: lader(Laderart::Forge, version),
        ..Default::default()
    }
}

/// Nichts Halbes: weder Beschreibung noch Erzeugtes noch Arbeitsordner.
fn nichts_uebrig(ordner: &Path) {
    let meta = ordner.join("meta");
    assert!(!meta.join("versions/forge-5-1.6").exists());
    assert!(!meta.join("libraries/f").exists());
    assert!(dateien(&meta.join("installer")).is_empty());
}

#[cfg(unix)]
#[tokio::test]
async fn forge_einrichten_reparieren_und_offline_starten() {
    let s = Server::neu().await;
    let schritte = r#"{"sides":["server"],"jar":"w:w:1","args":["scheitern"]},
        {"jar":"w:w:1","classpath":["w:w:1"],"args":["schreiben","{PATCHED}","gepatcht"],"outputs":{"{PATCHED}":"{SUMME}"}}"#;
    let daten = format!(
        r#""PATCHED":{{"client":"[f:neu:1:client]"}},"SUMME":{{"client":"'{}'"}},"P":{{"client":"/data/p.lzma"}},"NIE":{{"client":"[f:nie:1]"}}"#,
        sha1_hex(b"gepatcht")
    );
    forge_aufbauen(&s, schritte, &daten);
    let o = tempfile::tempdir().unwrap();
    let ordner = o.path().join("Dätön ordner");
    let (k, ereignisse) = kern(&ordner, &s);
    let i = k.installieren(&forge(None)).await.unwrap();
    assert_eq!(
        i.lader.unwrap().to_string(),
        "Forge 5",
        "empfohlen, nicht neueste"
    );
    assert_eq!(i.manifest.main_class, "Forge");
    let lib = ordner.join("meta/libraries");
    let neu = lib.join("f/neu/1/neu-1-client.jar");
    assert_eq!(fs::read(&neu).unwrap(), b"gepatcht");
    assert!(i.klassenpfad.contains(&lib.join("f/bei/1/bei-1.jar")));
    assert!(dateien(&ordner.join("meta/installer")).is_empty());
    assert!(ereignisse.lock().unwrap().iter().any(|e| matches!(
        e,
        Ereignis::Fortschritt {
            schritt: Schritt::Modlader,
            dateien: 1,
            dateien_gesamt: 1,
            bytes_gesamt: 0,
            ..
        }
    )));

    // Zweiter Start ohne Installer; Beschädigtes wird neu erzeugt.
    k.installieren(&forge(Some("1.6-5"))).await.unwrap();
    assert_eq!(s.zahl(INSTALLER), 1);
    fs::write(&neu, "kaputt!!").unwrap();
    k.installieren(&forge(None)).await.unwrap();
    assert_eq!(fs::read(&neu).unwrap(), b"gepatcht");
    assert_eq!(s.zahl(INSTALLER), 2);

    // Forge ganz weg und Zwischenspeicher leer: Installiertes geht, anderes nicht.
    for datei in ["forge-versionen.json", "forge-empfohlen.json"] {
        fs::remove_file(ordner.join("meta/versions").join(datei)).unwrap();
    }
    for pfad in ["maven-metadata.json", "promotions_slim.json"] {
        s.legen(&format!("/forge-liste/{pfad}"), vec![Antwort::Status(503)]);
    }
    let i = k.installieren(&forge(None)).await.unwrap();
    assert_eq!(i.lader.unwrap().version, "5");
    assert!(matches!(
        k.installieren(&forge(Some("6"))).await,
        Err(Fehler::LaderOffline { .. })
    ));
}

#[cfg(unix)]
#[tokio::test]
async fn gescheiterte_schritte_hinterlassen_nichts() {
    let neu = r#""PATCHED":{"client":"[f:neu:1:client]"}"#;
    let falsch = "0".repeat(40);
    for schritt in [
        r#"{"jar":"w:w:1","args":["scheitern"]}"#.to_owned(),
        format!(
            r#"{{"jar":"w:w:1","args":["schreiben","{{PATCHED}}","x"],"outputs":{{"{{PATCHED}}":"'{falsch}'"}}}}"#
        ),
        r#"{"jar":"w:w:1","args":["schreiben","{FEHLT}"]}"#.to_owned(),
        r#"{"jar":"../../w:w:1","args":[]}"#.to_owned(),
    ] {
        let s = Server::neu().await;
        let gut = r#"{"jar":"w:w:1","args":["schreiben","{PATCHED}","x"]},"#;
        forge_aufbauen(&s, &format!("{gut}{schritt}"), neu);
        let o = tempfile::tempdir().unwrap();
        let (k, _) = kern(o.path(), &s);
        let r = k.installieren(&forge(None)).await;
        assert!(
            matches!(
                r,
                Err(Fehler::LaderEinrichten { .. } | Fehler::Manifest { .. })
            ),
            "{schritt}: {r:?}"
        );
        assert!(!format!("{r:?}").contains("os error"), "{r:?}");
        nichts_uebrig(o.path());
    }
}

#[cfg(unix)]
#[tokio::test]
async fn abbruch_beendet_den_schritt() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let nummer = o.path().join("nummer");
    forge_aufbauen(
        &s,
        &format!(
            r#"{{"jar":"w:w:1","args":["warten","{{PATCHED}}","{}"]}}"#,
            nummer.display()
        ),
        r#""PATCHED":{"client":"[f:neu:1:client]"}"#,
    );
    let (k, _) = kern(o.path(), &s);
    let (abbruch, n) = (k.lader.abbruch.clone(), nummer.clone());
    tokio::spawn(async move {
        while fs::read(&n).unwrap_or_default().is_empty() {
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        abbruch.cancel();
    });
    let r = tokio::time::timeout(Duration::from_secs(20), k.installieren(&forge(None))).await;
    assert!(matches!(r, Ok(Err(Fehler::Abgebrochen))), "{r:?}");
    nichts_uebrig(o.path());
    let pid: u32 = fs::read_to_string(&nummer).unwrap().trim().parse().unwrap();
    for _ in 0..50 {
        if salami_core::system::Prozessmarke::von(pid).is_none() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    panic!("Der Schritt läuft weiter");
}

#[tokio::test]
async fn boeser_oder_beschaedigter_installer() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    forge_aufbauen(&s, "", r#""P":{"client":"/../../../../boese"}"#);
    let (k, _) = kern(o.path(), &s);
    let r = k.installieren(&forge(None)).await;
    assert!(matches!(r, Err(Fehler::Manifest { .. })), "{r:?}");

    let version = FORGE_VERSION
        .replace("1.0", "1.6")
        .replace("f/bei/1/bei-1.jar", "../../../boese.jar");
    let profil = br#"{"minecraft":"1.6","json":"/version.json"}"#;
    installer_legen(
        &s,
        &archiv(&[
            ("install_profile.json", profil),
            ("version.json", version.as_bytes()),
            ("maven/../../../boese.jar", b"bei"),
        ]),
    );
    let r = k.installieren(&forge(None)).await;
    assert!(matches!(r, Err(Fehler::Manifest { .. })), "{r:?}");

    s.gut(INSTALLER, "etwas anderes");
    let r = k.installieren(&forge(None)).await;
    assert!(matches!(r, Err(Fehler::Beschaedigt { .. })), "{r:?}");
    nichts_uebrig(o.path());
}

#[tokio::test]
async fn alte_forge_und_fehlende_versionen() {
    let s = Server::neu().await;
    forge_aufbauen(&s, "", "");
    let b = &s.basis;
    let profil = format!(
        r#"{{"install":{{"minecraft":"1.6","path":"net.minecraftforge:forge:1.6-5","filePath":"universal.jar"}},
          "versionInfo":{{"id":"1.6-Forge5","mainClass":"Launch","minecraftArguments":"--tweakClass F","libraries":[
            {{"name":"net.minecraftforge:forge:1.6-5","url":"{b}/maven/"}},
            {{"name":"a:b:1"}},
            {{"name":"l:launch:1","serverreq":true}},
            {{"name":"ohne:summe:1","url":"{b}/maven/","checksums":["{}","{}"]}},
            {{"name":"nur:server:1","clientreq":false}}]}}}}"#,
        sha1_hex(b"summe"),
        "0".repeat(40)
    );
    s.gut("/maven/ohne/summe/1/summe-1.jar", "summe");
    installer_legen(
        &s,
        &archiv(&[
            ("install_profile.json", profil.as_bytes()),
            ("universal.jar", b"universal"),
        ]),
    );
    s.gut("/maven/l/launch/1/launch-1.jar", "launch");
    s.gut("/maven/l/launch/1/launch-1.jar.sha1", sha1_hex(b"launch"));
    let o = tempfile::tempdir().unwrap();
    let (k, _) = kern(o.path(), &s);
    let i = k.installieren(&forge(None)).await.unwrap();
    let lib = k.ordner.bibliotheken();
    let pfade = [
        "net/minecraftforge/forge/1.6-5/forge-1.6-5.jar",
        "l/launch/1/launch-1.jar",
        "ohne/summe/1/summe-1.jar",
        "a/b/1/b-1.jar",
    ];
    assert_eq!(i.klassenpfad[..4], pfade.map(|p| lib.join(p)));
    assert_eq!(fs::read(lib.join(pfade[0])).unwrap(), b"universal");
    k.installieren(&forge(None)).await.unwrap();
    assert_eq!(s.zahl(INSTALLER), 1);

    for v in ["4", "77"] {
        let r = k.installieren(&forge(Some(v))).await;
        assert!(
            matches!(r, Err(Fehler::LaderVersionFehlt { .. })),
            "{v}: {r:?}"
        );
    }
    let r = k.lader_versionen(Laderart::Forge, "1.5.2").await;
    assert!(matches!(r, Err(Fehler::ForgeZuAlt { .. })), "{r:?}");
}

#[tokio::test]
async fn neoforge_versionen_je_minecraft() {
    let s = Server::neu().await;
    let liste = "/neo/api/maven/versions/releases/net/neoforged";
    s.gut(
        &format!("{liste}/neoforge"),
        r#"{"versions":["21.1.9","21.1.10","21.1.11-beta","21.10.1","26.1.0.0-alpha.1+snapshot-1","26.1.0.3-beta"]}"#,
    );
    s.gut(
        &format!("{liste}/forge"),
        r#"{"versions":["1.20.1-47.1.5","1.20.1-47.1.106","47.1.82"]}"#,
    );
    let o = tempfile::tempdir().unwrap();
    let (k, _) = kern(o.path(), &s);
    for (minecraft, soll) in [
        ("1.21.1", vec!["21.1.11-beta", "21.1.10", "21.1.9"]),
        ("1.20.1", vec!["47.1.106", "47.1.5"]),
        ("26.1", vec!["26.1.0.3-beta"]),
        ("26.1-snapshot-1", vec!["26.1.0.0-alpha.1+snapshot-1"]),
    ] {
        let l = k.lader_versionen(Laderart::NeoForge, minecraft).await;
        let l: Vec<_> = l.unwrap().into_iter().map(|v| v.version).collect();
        assert_eq!(l, soll, "{minecraft}");
    }
    let w = lader(Laderart::NeoForge, None).unwrap();
    let l = k.lader_aufloesen("1.21.1", &w).await.unwrap();
    assert_eq!(l.version, "21.1.10");
    assert!(matches!(
        k.lader_aufloesen("1.19", &w).await,
        Err(Fehler::LaderFehlt { .. })
    ));
}

/// Legt Java 21 in dieser Fassung bei Adoptium aus. `sagt` ist, was das Programm selbst meldet.
#[cfg(unix)]
fn adoptium_anbieten(s: &Server, fassung: &str, sagt: &str) {
    let (system, bauart) = match (std::env::consts::OS, std::env::consts::ARCH) {
        ("macos", a) => ("mac", if a == "aarch64" { a } else { "x64" }),
        (o, a) => (o, if a == "aarch64" { a } else { "x64" }),
    };
    let programm = format!(
        "#!/bin/sh\necho '  java.version = {sagt}' >&2\necho '  os.arch = {}' >&2\n",
        std::env::consts::ARCH
    );
    let gz = flate2::write::GzEncoder::new(vec![], Default::default());
    let mut t = tar::Builder::new(gz);
    for (name, inhalt) in [
        ("bin/java", programm),
        ("release", format!("JAVA_VERSION=\"{fassung}\"\n")),
    ] {
        let mut kopf = tar::Header::new_gnu();
        kopf.set_size(inhalt.len() as u64);
        kopf.set_mode(0o755);
        t.append_data(&mut kopf, format!("jdk-jre/{name}"), inhalt.as_bytes())
            .unwrap();
    }
    let archiv = t.into_inner().unwrap().finish().unwrap();
    let summe: String = <sha2::Sha256 as sha2::Digest>::digest(&archiv)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    s.gut("/jre.tar.gz", &archiv);
    let j = serde_json::json!([{
        "binary": {"package": {"checksum": summe, "link": format!("{}/jre.tar.gz", s.basis),
            "name": "jre.tar.gz", "size": archiv.len()}},
        "version": {"openjdk_version": format!("{fassung}+2-LTS")},
    }]);
    let weg = format!("/adoptium/assets/latest/21/hotspot?architecture={bauart}&image_type=jre&os={system}&vendor=eclipse");
    s.gut(&weg, j.to_string());
}

#[cfg(unix)]
#[tokio::test]
async fn adoptium_wird_erneuert_und_bleibt_bei_pannen() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let (k, _) = kern(o.path(), &s);
    let angabe = salami_core::manifest::JavaAngabe {
        component: "java-runtime-delta".into(),
        major_version: 21,
    };
    adoptium_anbieten(&s, "21.0.7", "21.0.7");
    let java = k.java(Some(&angabe), None).await.unwrap();
    assert_eq!(java.version.as_deref(), Some("21.0.7"));
    let ordner = java.programm.ancestors().nth(3).unwrap().to_owned();
    let jetzt = || async { k.java(Some(&angabe), None).await.unwrap().version.unwrap() };

    // Aktuell: nichts wird geladen.
    k.adoptium_erneuern(21).await.unwrap();
    assert_eq!(s.zahl("/jre.tar.gz"), 1);

    // Startet nicht, meldet etwas Altes, kommt beschädigt an: Die alte Fassung bleibt.
    for sagt in ["kaputt", "21.0.7"] {
        adoptium_anbieten(&s, "21.0.13.1", sagt);
        assert!(k.adoptium_erneuern(21).await.is_err());
        assert_eq!(jetzt().await, "21.0.7");
    }
    adoptium_anbieten(&s, "21.0.13.1", "21.0.13.1");
    s.gut("/jre.tar.gz", b"defekt");
    assert!(k.adoptium_erneuern(21).await.is_err());
    assert_eq!(jetzt().await, "21.0.7");
    assert_eq!(dateien(&ordner).len(), 1, "keine Reste");

    // Offline
    s.antworten.lock().unwrap().clear();
    let _ = k.adoptium_erneuern(21).await;
    assert_eq!(jetzt().await, "21.0.7");

    adoptium_anbieten(&s, "21.0.13.1", "21.0.13.1");
    k.adoptium_erneuern(21).await.unwrap();
    assert_eq!(jetzt().await, "21.0.13.1");
    assert_eq!(dateien(&ordner).len(), 1, "alte Fassung ist weg");

    // Programm endete mitten im Umschalten: Die beiseitegelegte Fassung springt ein.
    let da = ordner.join(&dateien(&ordner)[0]);
    fs::rename(&da, da.with_extension("alt")).unwrap();
    s.antworten.lock().unwrap().clear();
    assert_eq!(jetzt().await, "21.0.13.1");
}

/// Braucht Internet: `./bauen.sh test -p salami-core -- --ignored adoptium`
#[tokio::test]
#[ignore]
async fn adoptium_springt_ein_wenn_mojang_ausfaellt() {
    let s = Server::neu().await;
    let o = tempfile::tempdir().unwrap();
    let (mut k, _) = kern(o.path(), &s);
    k.adressen.adoptium = salami_core::Adressen::default().adoptium;
    let angabe = salami_core::manifest::JavaAngabe {
        component: "java-runtime-delta".into(),
        major_version: 21,
    };
    let java = k.java(Some(&angabe), None).await.unwrap();
    let geprueft = salami_core::java::pruefen(&java.programm).await.unwrap();
    assert_eq!(geprueft.haupt, 21);
    assert_eq!(geprueft.bauart, java.bauart);
}
