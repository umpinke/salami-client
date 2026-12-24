//! Downloads und Installation gegen einen lokalen Server, der auch Unsinn antwortet.

use salami_core::datei::{sha1_hex, Pruefsumme};
use salami_core::fabric::FabricWahl;
use salami_core::installieren::Installationswunsch;
use salami_core::laden::Auftrag;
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
    let java = verweis("/java-datei", "#!/bin/sh\n");
    let laufzeit = verweis(
        "/java-manifest",
        &format!(
            r#"{{"files":{{"bin":{{"type":"directory"}},"bin/java":{{"type":"file","executable":true,"downloads":{{"raw":{{{java}}}}}}},
               "bin/javaw.exe":{{"type":"file","downloads":{{"raw":{{{java}}}}}}},"legal/l":{{"type":"link","target":"../bin/java"}}}}}}"#
        ),
    );
    let namen = ["linux", "mac-os", "mac-os-arm64", "windows-x64"];
    let je = namen.map(|n| format!(r#""{n}":{{"java-test":[{{"manifest":{{{laufzeit}}}}}]}}"#));
    s.gut("/java", format!("{{{}}}", je.join(",")));
}

fn wunsch() -> Installationswunsch {
    Installationswunsch {
        minecraft: "1.0".into(),
        fabric: Some(FabricWahl::Empfohlen),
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
    assert_eq!(i.fabric.as_deref(), Some("0.20"));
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
    assert_eq!(i.fabric.as_deref(), Some("0.20"));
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
        Err(Fehler::FabricFehlt { .. })
    ));
    let fest = Installationswunsch {
        fabric: Some(FabricWahl::Fest("0.1".into())),
        ..wunsch()
    };
    assert!(matches!(
        k.installieren(&fest).await,
        Err(Fehler::FabricVersionFehlt { .. })
    ));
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
