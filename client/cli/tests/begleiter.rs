//! Echter Begleiter-Prozess mit einem Shell-Skript anstelle von Java.
#![cfg(unix)]

use salami_core::argumente::Spieloptionen;
use salami_core::installieren::Installation;
use salami_core::java::Java;
use salami_core::lauf::Endegrund;
use salami_core::start::Startauftrag;
use salami_core::system::Plattform;
use salami_core::{Abbruch, Ereignis, Fehler, Hinweis, Kern, Konto, Ordner};
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

fn token() -> String {
    format!("eyJhbGciOi.{}.unterschrift", "a".repeat(80))
}

fn aufbau(o: &Path, skript: &str) -> (Kern, Installation, Startauftrag) {
    let k = Kern::neu(Ordner::neu(o).unwrap(), Arc::new(|_| {}), Abbruch::new()).unwrap();
    let java = o.join("java");
    fs::write(&java, format!("#!/bin/sh\n{skript}")).unwrap();
    fs::set_permissions(&java, fs::Permissions::from_mode(0o755)).unwrap();
    let i = Installation {
        minecraft: "1.0".into(),
        lader: None,
        bibliotheken: "/".into(),
        manifest: serde_json::from_str(
            r#"{"id":"1.0","mainClass":"Main","minecraftArguments":"--accessToken ${auth_access_token}"}"#,
        )
        .unwrap(),
        plattform: Plattform::dieser_rechner(),
        java: Java {
            programm: java,
            haupt: 21,
            bauart: Plattform::dieser_rechner().bauart,
            version: None,
        },
        klassenpfad: vec![],
        natives: o.join("n"),
        assets: None,
        protokoll: None,
    };
    let a = Startauftrag {
        profil: "p".into(),
        spielordner: o.join("spiel ä"),
        optionen: Spieloptionen::default(),
        konto: Konto::neu("Alex", &"ab".repeat(16), &token(), i64::MAX).unwrap(),
        mods: vec![],
        papierkorb: o.join("korb"),
        umgebung: vec![],
        geheimordner: None,
        begleiter: Some(env!("CARGO_BIN_EXE_salami-cli").into()),
    };
    (k, i, a)
}

fn alles_ohne_token(ordner: &Path) {
    for e in fs::read_dir(ordner).unwrap().flatten() {
        if e.path().is_dir() {
            alles_ohne_token(&e.path());
        } else {
            let text = String::from_utf8_lossy(&fs::read(e.path()).unwrap()).into_owned();
            assert!(!text.contains(&token()), "Token in {}", e.path().display());
        }
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn token_bleibt_geheim_und_absturz_wird_erkannt() {
    let o = tempfile::tempdir().unwrap();
    // Erst alles lesen: Nach der ersten Zeile Ausgabe löscht der Begleiter die Datei.
    let skript = r#"datei="${1#@}"; alles="$(stat -c %a "$datei" 2>/dev/null || stat -f %Lp "$datei"; cat "$datei")"; printf '%s\n' "$alles"
        mkdir -p logs crash-reports; cat "$0" > /dev/null; tail -n 1 logs/latest.log 2>/dev/null
        echo "Session ID is token:$TOKEN" | tee logs/latest.log; echo Bericht > crash-reports/crash-1.txt; exit 255"#;
    let (k, i, mut a) = aufbau(o.path(), skript);
    a.umgebung = vec![("TOKEN".into(), token())];
    let sperre = k.sperren("p").unwrap();
    let l = k.starten(&i, a, sperre).await.unwrap();
    let l = k.warten(&l.id).await.unwrap();
    let e = l.ende.unwrap();
    assert_eq!(e.code, Some(255));
    let bericht = o.path().join("spiel ä/crash-reports/crash-1.txt");
    assert_eq!(
        e.grund,
        Endegrund::Absturz {
            bericht: Some(bericht)
        }
    );
    let text = k.protokoll(&l.id, 0, 1 << 20).unwrap().text;
    assert!(text.starts_with("600\n"), "{text}");
    assert!(
        text.contains("\"--accessToken\"\n\"<geheim>\"")
            && text.contains("Session ID is token:<geheim>"),
        "{text}"
    );
    alles_ohne_token(&o.path().join("logs"));
    alles_ohne_token(&o.path().join("spiel ä"));
    assert!(!o
        .path()
        .join("logs/game")
        .join(&l.id)
        .join("argumente.txt")
        .exists());
}

/// Vom Stick aus: Während das Spiel läuft, steht das Token in keiner Datei auf dem Stick.
#[tokio::test(flavor = "multi_thread")]
async fn token_kommt_nie_auf_den_stick() {
    let o = tempfile::tempdir().unwrap();
    let rechner = tempfile::tempdir().unwrap();
    let skript = r#"datei="${1#@}"; ort="$(dirname "$datei")"; echo "Rechte $(stat -c %a "$ort" 2>/dev/null || stat -f %Lp "$ort")"
        echo "java_command $TOKEN" > "$ort/hs_err_$$.log"
        grep -rlF -- "$TOKEN" "$STICK" && echo GEFUNDEN; echo gesucht; exit 134"#;
    let (k, i, mut a) = aufbau(o.path(), skript);
    a.geheimordner = Some(rechner.path().into());
    a.umgebung = vec![
        ("TOKEN".into(), token()),
        ("STICK".into(), o.path().display().to_string()),
    ];
    let sperre = k.sperren("p").unwrap();
    let l = k.starten(&i, a, sperre).await.unwrap();
    let l = k.warten(&l.id).await.unwrap();
    let text = k.protokoll(&l.id, 0, 1 << 20).unwrap().text;
    assert!(
        text.contains("Rechte 700") && text.contains("gesucht"),
        "{text}"
    );
    assert!(!text.contains("GEFUNDEN"), "{text}");
    let Endegrund::Absturz { bericht: Some(b) } = l.ende.unwrap().grund else {
        panic!("ohne Bericht")
    };
    assert!(b.starts_with(o.path()));
    assert_eq!(fs::read_to_string(b).unwrap(), "java_command <geheim>\n");
    alles_ohne_token(&o.path().join("logs"));
    assert_eq!(fs::read_dir(rechner.path()).unwrap().count(), 0);
}

#[tokio::test(flavor = "multi_thread")]
async fn laeuft_ohne_launcher_weiter_und_laesst_sich_beenden() {
    let o = tempfile::tempdir().unwrap();
    let (k, i, a) = aufbau(o.path(), "echo da; exec sleep 60");
    let sperre = k.sperren("p").unwrap();
    assert!(
        matches!(k.sperren("p"), Err(Fehler::LaeuftSchon { .. })),
        "Start läuft noch"
    );
    let l = k.starten(&i, a, sperre).await.unwrap();
    assert!(
        matches!(k.sperren("p"), Err(Fehler::LaeuftSchon { .. })),
        "Spiel läuft"
    );
    // Ein neuer Launcher erkennt das Spiel nur anhand der Dateien wieder.
    drop(k);
    let (neu, _, _) = aufbau(o.path(), "");
    assert_eq!(
        neu.laufende().iter().map(|l| &l.id).collect::<Vec<_>>(),
        [&l.id]
    );
    let pid = l.spiel.as_ref().unwrap().pid;
    let zeile = fs::read_to_string(format!("/proc/{pid}/cmdline")).unwrap_or_default();
    assert!(!zeile.contains(&token()));
    neu.beenden(&l.id).await.unwrap();
    let ende = tokio::time::timeout(Duration::from_secs(10), neu.warten(&l.id))
        .await
        .unwrap();
    assert_eq!(ende.unwrap().ende.unwrap().grund, Endegrund::Beendet);
    assert!(neu.laufende().is_empty() && neu.sperren("p").is_ok());
}

#[tokio::test(flavor = "multi_thread")]
async fn fehlendes_java_gibt_klaren_fehler() {
    let o = tempfile::tempdir().unwrap();
    let (k, mut i, a) = aufbau(o.path(), "");
    i.java.programm = o.path().join("fehlt");
    let sperre = k.sperren("p").unwrap();
    assert!(matches!(
        k.starten(&i, a, sperre).await,
        Err(Fehler::Start { .. })
    ));
    assert!(k.laeufe().is_empty());
}

#[tokio::test(flavor = "multi_thread")]
async fn abgelaufenes_konto_startet_nur_ausdruecklich_offline() {
    let o = tempfile::tempdir().unwrap();
    let (mut k, i, mut a) = aufbau(o.path(), "echo da");
    let hinweise = Arc::new(Mutex::new(vec![]));
    let h = hinweise.clone();
    k = Kern::neu(
        k.ordner,
        Arc::new(move |e| h.lock().unwrap().push(e)),
        Abbruch::new(),
    )
    .unwrap();
    let uuid = "ab".repeat(16);
    a.konto = Konto::neu("Alex", &uuid, &token(), 5).unwrap();
    let r = k.starten(&i, a.clone(), k.sperren("p").unwrap()).await;
    assert!(matches!(r, Err(Fehler::AnmeldungAbgelaufen)));
    assert!(k.laeufe().is_empty());
    a.konto = Konto::offline_zuletzt_bestaetigt("Alex", &uuid, &token(), 5).unwrap();
    let l = k.starten(&i, a, k.sperren("p").unwrap()).await.unwrap();
    assert_eq!(
        k.warten(&l.id).await.unwrap().ende.unwrap().grund,
        Endegrund::Normal
    );
    let offline = Ereignis::Hinweis {
        hinweis: Hinweis::KontoOffline,
    };
    assert!(hinweise.lock().unwrap().contains(&offline));
}
