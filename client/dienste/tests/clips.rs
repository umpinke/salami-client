//! Clips zur Handy-App gegen den echten App-Server auf 127.0.0.1. Braucht ffmpeg.

#[allow(dead_code)]
mod gemeinsam;

use gemeinsam::*;
use salami_dienste::app::Halt;
use salami_dienste::clips::Clip;
use serde_json::json;
use sha2::{Digest, Sha256};
use std::fs;
use std::process::Command;
use std::sync::atomic::Ordering;
use std::time::{Duration, SystemTime};

const WEG: &str = "PUT /app/v1/sync/clips/";

fn clip(l: &Launcher, name: &str, farbe: &str, alter: u64) -> Clip {
    let pfad = l.pfad(name);
    let gut = Command::new("ffmpeg")
        .args(["-v", "error", "-y", "-f", "lavfi", "-i"])
        .arg(format!("color={farbe}:s=320x180:d=1:r=10"))
        .args(["-pix_fmt", "yuv420p"])
        .arg(&pfad)
        .status();
    assert!(gut.expect("ffmpeg fehlt").success());
    let t = SystemTime::now() - Duration::from_secs(alter);
    let d = fs::File::options().write(true).open(&pfad).unwrap();
    d.set_modified(t).unwrap();
    let zeit = t.duration_since(SystemTime::UNIX_EPOCH).unwrap();
    Clip {
        pfad,
        spiel: Some("Minecraft".into()),
        zeit: zeit.as_millis() as i64,
        spieler: Some(uuid("Anna")),
    }
}

/// Der eine Weg, auf dem dieser Clip hinausgeht
fn weg(c: &Clip) -> String {
    let h = Sha256::digest(fs::read(&c.pfad).unwrap());
    let h: String = h.iter().map(|b| format!("{b:02x}")).collect();
    format!("/app/v1/sync/clips/{h}")
}

async fn koppeln(p: &Pruefstand, l: &Launcher) {
    let k = l.salami.app_koppeln().await.unwrap();
    let geraet = json!({ "code": k.code, "geraet": "Handy" });
    p.steuern("koppeln", geraet).await;
    l.ereignis("app_gekoppelt").await;
}

/// Zählt, bis `soll` erreicht ist, und noch etwas länger.
async fn hoch(p: &Pruefstand, soll: usize) {
    let mut n = 0;
    for _ in 0..200 {
        let a = p.anfragen().await;
        n += a.iter().filter(|a| a.starts_with(WEG)).count();
        if n >= soll {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    tokio::time::sleep(Duration::from_millis(1200)).await;
    let a = p.anfragen().await;
    n += a.iter().filter(|a| a.starts_with(WEG)).count();
    assert_eq!(n, soll);
}

#[tokio::test(flavor = "multi_thread")]
async fn nur_mit_schalter_und_kopplung() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    let setzen = |c: &[Clip]| *l.umfeld.clips.lock().unwrap() = Some(c.to_vec());
    let a = clip(&l, "Erster ö.mp4", "red", 100);
    let b = clip(&l, "Zweiter.mp4", "blue", 50);
    let frisch = clip(&l, "Frisch.mp4", "green", 3);
    let kein = Clip {
        pfad: l.pfad("kein.mp4"),
        ..a.clone()
    };
    fs::write(&kein.pfad, "das ist kein Video").unwrap();
    let d = fs::File::options().write(true).open(&kein.pfad).unwrap();
    d.set_modified(SystemTime::now() - Duration::from_secs(99))
        .unwrap();

    setzen(&[a.clone(), b.clone(), frisch.clone(), kein]);
    l.salami.starten();
    hoch(&p, 0).await;
    *l.umfeld.clips.lock().unwrap() = None;
    koppeln(&p, &l).await;
    hoch(&p, 0).await;

    // Was Ben gespielt hat oder niemand sicher weiß, bleibt hier.
    let bens = Clip {
        spieler: Some(uuid("Ben")),
        ..clip(&l, "Ben.mp4", "white", 70)
    };
    let unklar = Clip {
        spieler: None,
        ..clip(&l, "Unklar.mp4", "black", 60)
    };
    setzen(&[a.clone(), b.clone(), frisch, bens, unklar]);
    l.salami.clips_anstossen();
    hoch(&p, 2).await;
    let s = l.salami.clips_abgleich();
    assert_eq!((s.laeuft, s.dateien, s.dateien_gesamt), (false, 2, 2));
    assert_eq!(s.halt, None);

    // Schon oben: nicht noch einmal, auch nicht nach einem Neustart und nicht für Ben am selben Rechner.
    l.salami.clips_anstossen();
    hoch(&p, 0).await;
    let l = l.neustart(&p, Some("Anna")).await;
    *l.umfeld.clips.lock().unwrap() = Some(vec![a, b]);
    l.salami.starten();
    hoch(&p, 0).await;
    l.wechseln(Some("Ben")).await;
    koppeln(&p, &l).await;
    hoch(&p, 0).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn voll_und_abgelehnt() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    let mut alle = vec![clip(&l, "A.mp4", "red", 90)];
    *l.umfeld.clips.lock().unwrap() = Some(alle.clone());
    l.umfeld.startet.store(true, Ordering::SeqCst);
    p.stoeren(json!({ "weg": weg(&alle[0]), "status": 415 }))
        .await;
    l.salami.starten();
    koppeln(&p, &l).await;
    let halt = |h| move |l: &Launcher| l.salami.clips_abgleich().halt == Some(h);
    let da = |f: &dyn Fn(&Launcher) -> bool, l: &Launcher| f(l).then_some(());
    let f = halt(Halt::SpielStartet);
    warten("Spiel startet", || da(&f, &l)).await;
    hoch(&p, 0).await;
    l.umfeld.startet.store(false, Ordering::SeqCst);

    // Abgelehnt heißt: nicht noch einmal versuchen.
    hoch(&p, 1).await;
    l.salami.clips_anstossen();
    hoch(&p, 0).await;

    alle.push(clip(&l, "B.mp4", "blue", 60));
    p.stoeren(json!({ "weg": weg(&alle[1]), "status": 507 }))
        .await;
    *l.umfeld.clips.lock().unwrap() = Some(alle);
    l.salami.clips_anstossen();
    let f = halt(Halt::Voll);
    warten("voll", || da(&f, &l)).await;
    p.stoeren(json!({})).await;
    p.anfragen().await;
    l.salami.clips_anstossen();
    hoch(&p, 0).await;
}
