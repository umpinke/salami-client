//! Discord als nachgebauter Gegenpart an einem eigenen Socket
#![cfg(unix)]

use salami_neues::discord::{betreiben, Anzeige, Zustand, ANWENDUNG};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{UnixListener, UnixStream};
use tokio::sync::Notify;
use tokio::time::{sleep, timeout};

async fn lesen(s: &mut UnixStream) -> (u32, Value) {
    let lies = async {
        let art = s.read_u32_le().await.unwrap();
        let mut d = vec![0; s.read_u32_le().await.unwrap() as usize];
        s.read_exact(&mut d).await.unwrap();
        (art, serde_json::from_slice(&d).unwrap())
    };
    timeout(Duration::from_secs(12), lies).await.unwrap()
}

async fn schreiben(s: &mut UnixStream, art: u32, v: Value) {
    let t = v.to_string();
    s.write_u32_le(art).await.unwrap();
    s.write_u32_le(t.len() as u32).await.unwrap();
    s.write_all(t.as_bytes()).await.unwrap();
}

async fn annehmen(l: &UnixListener) -> UnixStream {
    let (mut s, _) = timeout(Duration::from_secs(12), l.accept())
        .await
        .unwrap()
        .unwrap();
    let (art, gruss) = lesen(&mut s).await;
    assert_eq!((art, gruss), (0, json!({"v": 1, "client_id": ANWENDUNG})));
    s
}

fn zeile(t: &str) -> Option<Anzeige> {
    Some(Anzeige {
        zeile: t.into(),
        knopf: "Laden".into(),
        ..Default::default()
    })
}

/// Ein einziger Test, denn `SALAMI_DISCORD` gilt für den ganzen Prozess.
#[tokio::test]
async fn gespraech() {
    let o = tempfile::tempdir().unwrap();
    let ort = o.path().join("discord-ipc-0");
    std::env::set_var("SALAMI_DISCORD", &ort);
    let anzeige = Arc::new(Mutex::new(None));
    let zustaende = Arc::new(Mutex::new(vec![]));
    let wecker = Arc::new(Notify::new());
    let (a, z) = (anzeige.clone(), zustaende.clone());
    tokio::spawn(betreiben(
        Arc::new(move || a.lock().unwrap().clone()),
        Arc::new(move |n| {
            let mut z = z.lock().unwrap();
            if z.last() != Some(&n) {
                z.push(n);
            }
        }),
        wecker.clone(),
        Duration::from_millis(50),
    ));
    let zuletzt = || zustaende.lock().unwrap().last().copied();

    sleep(Duration::from_millis(100)).await;
    assert_eq!(zuletzt(), Some(Zustand::Aus));
    *anzeige.lock().unwrap() = zeile("Im Launcher");
    wecker.notify_one();
    sleep(Duration::from_millis(100)).await;
    assert_eq!(zuletzt(), Some(Zustand::NichtGefunden));

    // Discord startet später und lehnt erst einmal ab.
    let l = UnixListener::bind(&ort).unwrap();
    let mut s = annehmen(&l).await;
    schreiben(&mut s, 2, json!({"code": 4000})).await;
    sleep(Duration::from_millis(100)).await;
    assert_eq!(zuletzt(), Some(Zustand::NichtGefunden));

    let mut s = annehmen(&l).await;
    schreiben(&mut s, 1, json!({"cmd": "DISPATCH", "evt": "READY"})).await;
    let (art, b) = lesen(&mut s).await;
    assert_eq!(art, 1);
    assert_eq!(b["args"]["activity"]["details"], "Im Launcher");
    assert_eq!(b["args"]["pid"], std::process::id());
    assert_eq!(zuletzt(), Some(Zustand::Verbunden));

    schreiben(&mut s, 3, json!({"x": 1})).await;
    assert_eq!(lesen(&mut s).await, (4, json!({"x": 1})));

    // Schnelle Wechsel: Nur der letzte Stand kommt an.
    *anzeige.lock().unwrap() = zeile("Kurz");
    sleep(Duration::from_millis(200)).await;
    *anzeige.lock().unwrap() = zeile("Spielt");
    assert_eq!(
        lesen(&mut s).await.1["args"]["activity"]["details"],
        "Spielt"
    );

    // Discord stürzt ab: Der Launcher verbindet sich neu.
    drop(s);
    let mut s = annehmen(&l).await;
    schreiben(&mut s, 1, json!({"evt": "READY"})).await;
    assert_eq!(lesen(&mut s).await.0, 1);

    // Ausschalten verabschiedet sich.
    *anzeige.lock().unwrap() = None;
    assert_eq!(lesen(&mut s).await.0, 2);
    sleep(Duration::from_millis(100)).await;
    assert_eq!(zuletzt(), Some(Zustand::Aus));
}
