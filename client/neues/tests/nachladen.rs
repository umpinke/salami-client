mod hilfe;

use hilfe::{Antwort::*, *};
use salami_neues::nachladen::Nachladen;
use salami_neues::*;
use semver::Version;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};
use uuid::Uuid;

const NORMAL: &str = "/releases/download/mod-latest/mod-manifest.json";
const BETA: &str = "/releases/download/mod-beta/mod-manifest.json";
const JAR: &str = "salami-core-1.21.11.jar";
const JAR2: &str = "salami-core-26.4.jar";

struct Feld {
    server: Server,
    schluessel: Schluessel,
    ordner: tempfile::TempDir,
}

impl Feld {
    async fn neu() -> Self {
        let f = Self {
            server: Server::neu().await,
            schluessel: Schluessel::neu(),
            ordner: tempfile::tempdir().unwrap(),
        };
        std::fs::create_dir_all(f.ordner.path().join("beilagen")).unwrap();
        for (n, mc) in [(JAR, "1.21.11"), (JAR2, "26.4")] {
            let jar = mod_jar(&format!("3.0.0+{mc}"));
            std::fs::write(f.ordner.path().join("beilagen").join(n), jar).unwrap();
        }
        f
    }

    fn launcher(&self) -> Arc<Nachladen> {
        Arc::new(Nachladen::neu(
            netz(),
            Some(self.schluessel.adressen(&self.server.basis)),
            Version::new(3, 0, 0),
            self.dort(""),
            self.ordner.path().join("beilagen"),
            vec![JAR.into(), JAR2.into()],
        ))
    }

    fn dort(&self, weg: &str) -> PathBuf {
        self.ordner.path().join("mod_hotupdate").join(weg)
    }

    fn inhalt(&self, version: &str, nummer: u64, kanal: &str) -> (Value, Vec<u8>) {
        let mut jars = serde_json::Map::new();
        let erste = mod_jar(&format!("{version}+1.21.11"));
        for (n, mc) in [(JAR, "1.21.11"), (JAR2, "26.4")] {
            let d = mod_jar(&format!("{version}+{mc}"));
            let summe = sha256(&d);
            jars.insert(
                mc.into(),
                json!({"file": n, "url": format!("{}/{summe}", self.server.basis),
                       "sha256": summe, "size": d.len(), "minecraft": [mc]}),
            );
            self.server.legen(&format!("/{summe}"), Gut(d));
        }
        let l = json!({"format": 1, "channel": kanal, "sequence": nummer, "mod_version": version,
                       "min_launcher": "3.0.0", "published_at": "2026-12-25T00:00:00Z", "jars": jars});
        (l, erste)
    }

    fn anbieten(&self, wo: &str, version: &str, nummer: u64, kanal: &str) -> Vec<u8> {
        let (l, jar) = self.inhalt(version, nummer, kanal);
        self.server.legen(wo, Gut(self.schluessel.liste(&l)));
        jar
    }

    async fn code(&self, n: &Arc<Nachladen>) -> &'static str {
        n.pruefen().await.unwrap_err().code()
    }
}

async fn start(n: &Arc<Nachladen>) -> Option<Vec<u8>> {
    let p = n.fuer_start(JAR, "1.21.11").await?;
    Some(std::fs::read(p).unwrap())
}

#[tokio::test]
async fn neue_mod_beim_start() {
    let f = Feld::neu().await;
    let jar = f.anbieten(NORMAL, "3.0.0.2", 5, "stable");
    let n = f.launcher();
    assert_eq!(n.stand().version, "3.0.0");
    assert_eq!(start(&n).await, Some(jar.clone()));
    assert!(n.stand().nachgeladen);
    assert_eq!(n.stand().version, "3.0.0.2");
    // Gleich danach wird nicht noch einmal gefragt.
    assert_eq!(start(&n).await, Some(jar.clone()));
    assert_eq!(f.server.gefragt(NORMAL), 1);
    // Andere Minecraft-Version, fremder Name
    assert_eq!(n.fuer_start(JAR, "1.21.10").await, None);
    assert_eq!(n.fuer_start("sodium.jar", "1.21.11").await, None);

    // Nach einem Neustart ohne Netz gilt der letzte geprüfte Stand.
    f.server.legen(NORMAL, Fehler(500));
    let n = f.launcher();
    assert_eq!(start(&n).await, Some(jar));
    assert_eq!(n.stand().fehler.unwrap().code(), "dienst_weg");
}

#[tokio::test]
async fn nie_aeltere_listen() {
    let f = Feld::neu().await;
    let neu = f.anbieten(NORMAL, "3.0.2", 7, "stable");
    let n = f.launcher();
    assert_eq!(start(&n).await, Some(neu.clone()));
    f.anbieten(NORMAL, "3.0.9", 6, "stable");
    assert_eq!(f.code(&n).await, "antwort");
    assert_eq!(start(&n).await, Some(neu.clone()));
    // Auch nach einem Neustart
    assert_eq!(f.code(&f.launcher()).await, "antwort");
    // Dieselbe Nummer darf wiederkommen.
    f.anbieten(NORMAL, "3.0.2", 7, "stable");
    n.pruefen().await.unwrap();
    // Nie älter als die mitgelieferte, selbst mit höherer Nummer
    f.anbieten(NORMAL, "2.9.0", 8, "stable");
    n.pruefen().await.unwrap();
    assert_eq!(start(&n).await, None);
    assert!(!n.stand().nachgeladen);
}

#[tokio::test]
async fn falsche_unterschrift() {
    let f = Feld::neu().await;
    let (l, _) = f.inhalt("3.0.1", 5, "stable");
    f.server.legen(NORMAL, Gut(Schluessel::neu().liste(&l)));
    let n = f.launcher();
    assert_eq!(f.code(&n).await, "signatur");
    assert_eq!(start(&n).await, None);
    // Nichts aus der falschen Liste wurde geladen oder gemerkt.
    assert!(f.server.fragen().iter().all(|w| w == NORMAL));
    assert!(!f.dort("state.json").exists());

    // Echte Liste, aber eine andere Datei dahinter
    let (l, _) = f.inhalt("3.0.1", 5, "stable");
    f.server.legen(NORMAL, Gut(f.schluessel.liste(&l)));
    let j = &l["jars"]["1.21.11"];
    let mut falsch = mod_jar("3.0.1+1.21.11");
    let ende = falsch.len() - 1;
    falsch[ende] ^= 1;
    let weg = format!("/{}", j["sha256"].as_str().unwrap());
    f.server.legen(&weg, Gut(falsch));
    let n = f.launcher();
    assert_eq!(start(&n).await, None);
    assert_eq!(n.stand().fehler.unwrap().code(), "signatur");
    let reste = std::fs::read_dir(f.dort("jars")).unwrap().count();
    assert_eq!(reste, 0);
}

#[tokio::test]
async fn kaputte_antworten() {
    let f = Feld::neu().await;
    let mit = |k: &str, w: Value| {
        let (mut l, _) = f.inhalt("3.0.1", 5, "stable");
        l[k] = w;
        Gut(f.schluessel.liste(&l))
    };
    for (a, soll) in [
        (Gut(b"<html>".to_vec()), "antwort"),
        (Gut(vec![b' '; 300 << 10]), "antwort"),
        (Fehler(503), "dienst_weg"),
        (Fehler(404), "gibt_es_nicht"),
        (Haengt, "dienst_weg"),
        (HalbHaengt(vec![b'{'; 100]), "dienst_weg"),
        (mit("format", 2.into()), "antwort"),
        (mit("channel", "beta".into()), "antwort"),
        (mit("jars", 5.into()), "antwort"),
    ] {
        f.server.legen(NORMAL, a);
        let n = f.launcher();
        assert_eq!(f.code(&n).await, soll);
        assert_eq!(start(&n).await, None);
    }
}

#[tokio::test]
async fn haengende_datei_haelt_den_start_nicht_auf() {
    let f = Feld::neu().await;
    let jar = f.anbieten(NORMAL, "3.0.1", 5, "stable");
    let weg = format!("/{}", sha256(&jar));
    f.server.legen(&weg, HalbHaengt(jar.clone()));
    let n = f.launcher();
    let beginn = Instant::now();
    assert_eq!(start(&n).await, None);
    assert!(beginn.elapsed() < Duration::from_secs(3));

    // Tröpfelt es, greift die Frist des Starts; geladen wird trotzdem zu Ende.
    f.server
        .legen(&weg, Langsam(jar.clone(), Duration::from_millis(400)));
    let n = f.launcher();
    assert_eq!(start(&n).await, Some(jar));
}

/// Wartet echte acht Sekunden.
#[tokio::test]
async fn hoechstens_acht_sekunden() {
    let f = Feld::neu().await;
    let jar = f.anbieten(NORMAL, "3.0.1", 5, "stable");
    let weg = format!("/{}", sha256(&jar));
    let a = Langsam(jar.clone(), Duration::from_millis(1000));
    f.server.legen(&weg, a);
    let n = Arc::new(Nachladen::neu(
        Netz::neu(Duration::from_secs(5)),
        Some(f.schluessel.adressen(&f.server.basis)),
        Version::new(3, 0, 0),
        f.dort(""),
        f.ordner.path().join("beilagen"),
        vec![JAR.into()],
    ));
    let beginn = Instant::now();
    assert_eq!(start(&n).await, None);
    let dauer = beginn.elapsed();
    assert!((7..10).contains(&dauer.as_secs()), "{dauer:?}");
    tokio::time::sleep(Duration::from_secs(4)).await;
    assert!(n.stand().nachgeladen, "im Hintergrund fertig geladen");
}

#[tokio::test]
async fn zu_alter_launcher() {
    let f = Feld::neu().await;
    let jar = f.anbieten(NORMAL, "3.0.1", 5, "stable");
    let n = f.launcher();
    n.pruefen().await.unwrap();
    let (mut l, _) = f.inhalt("3.0.2", 6, "stable");
    l["min_launcher"] = "3.1.0".into();
    f.server.legen(NORMAL, Gut(f.schluessel.liste(&l)));
    n.pruefen().await.unwrap();
    assert_eq!(n.stand().braucht_launcher.as_deref(), Some("3.1.0"));
    assert_eq!(start(&n).await, Some(jar), "die bisherige gilt weiter");
}

#[tokio::test]
async fn beta_nur_wenn_eingestellt() {
    let f = Feld::neu().await;
    let normal = f.anbieten(NORMAL, "3.0.1", 5, "stable");
    let beta = f.anbieten(BETA, "3.0.2-beta.1", 2, "beta");
    let n = f.launcher();
    assert_eq!(start(&n).await, Some(normal.clone()));
    assert!(n.einstellen(true, true));
    assert_eq!(start(&n).await, Some(beta));
    // Zurück: Die Beta gilt sofort nicht mehr, die normale kommt wieder.
    assert!(n.einstellen(false, false));
    assert_eq!(start(&n).await, None);
    n.einstellen(false, true);
    assert_eq!(start(&n).await, Some(normal));
}

#[tokio::test]
async fn abgeschaltet_wird_nicht_gefragt() {
    let f = Feld::neu().await;
    let jar = f.anbieten(NORMAL, "3.0.1", 5, "stable");
    let n = f.launcher();
    n.einstellen(false, false);
    assert_eq!(start(&n).await, None);
    assert!(f.server.fragen().is_empty());
    n.pruefen().await.unwrap();
    assert_eq!(start(&n).await, Some(jar));
}

#[tokio::test]
async fn zurueckgezogen_und_beschaedigt() {
    let f = Feld::neu().await;
    f.anbieten(NORMAL, "3.0.1", 5, "stable");
    let n = f.launcher();
    n.pruefen().await.unwrap();
    // Auf der Platte verändert: mitgelieferte nehmen
    for d in std::fs::read_dir(f.dort("jars")).unwrap() {
        std::fs::write(d.unwrap().path(), b"kaputt").unwrap();
    }
    assert_eq!(start(&n).await, None);
    // Leere Liste mit höherer Nummer zieht alles zurück.
    let (mut l, _) = f.inhalt("3.0.1", 6, "stable");
    l["jars"] = json!({});
    l["mod_version"] = Value::Null;
    f.server.legen(NORMAL, Gut(f.schluessel.liste(&l)));
    n.pruefen().await.unwrap();
    assert_eq!(std::fs::read_dir(f.dort("jars")).unwrap().count(), 0);
    assert!(!n.stand().nachgeladen);
}

#[tokio::test]
async fn programmende_mittendrin_und_alter_bestand() {
    let f = Feld::neu().await;
    let jar = f.anbieten(NORMAL, "3.0.1", 5, "stable");
    std::fs::create_dir_all(f.dort("jars")).unwrap();
    std::fs::write(
        f.dort("jars").join(format!("{}.0.teil", sha256(&jar))),
        b"halb",
    )
    .unwrap();
    std::fs::write(f.dort("state.json"), b"{\"seq").unwrap();
    let n = f.launcher();
    assert_eq!(std::fs::read_dir(f.dort("jars")).unwrap().count(), 0);
    assert_eq!(start(&n).await, Some(jar.clone()));

    // Bestand des alten Launchers: ohne `minecraft`, mit unbekannten Feldern
    let summe = sha256(&jar);
    let alt = json!({"sequences": {"stable": 9}, "beta": false, "fremd": 1, "jars": {JAR: {
        "mod_version": "3.0.1", "sha256": summe, "size": jar.len(), "min_launcher": "2.0.0",
        "channel": "stable", "sequence": 9}}});
    std::fs::write(f.dort("state.json"), alt.to_string()).unwrap();
    let n = f.launcher();
    n.einstellen(false, false);
    assert_eq!(start(&n).await, Some(jar));
    f.anbieten(NORMAL, "3.0.2", 10, "stable");
    n.pruefen().await.unwrap();
    let z: Value = serde_json::from_slice(&std::fs::read(f.dort("state.json")).unwrap()).unwrap();
    assert_eq!(
        (&z["fremd"], &z["sequences"]["stable"]),
        (&json!(1), &json!(10))
    );
}

/// Der Ordner lässt sich nicht anlegen, etwa bei voller Platte.
#[tokio::test]
async fn nichts_speicherbar() {
    let f = Feld::neu().await;
    f.anbieten(NORMAL, "3.0.1", 5, "stable");
    std::fs::write(f.ordner.path().join("mod_hotupdate"), b"").unwrap();
    let n = f.launcher();
    assert_eq!(start(&n).await, None);
    assert!(n.stand().fehler.is_some());
}

// ---- Freigaben

#[tokio::test]
async fn freigabe_des_kontos() {
    let f = Feld::neu().await;
    let (a, b) = (Uuid::from_u128(1), Uuid::from_u128(2));
    let weg = format!("/capes/v1/beta/{a}");
    f.server
        .legen(&weg, Gut(br#"{"beta":true,"owner":false}"#.to_vec()));
    let datei = f.ordner.path().join("kanal-freigabe.json");
    let basis = Some(format!("{}/capes", f.server.basis));
    let neu = || Freigaben::neu(netz(), basis.clone(), datei.clone());
    let fr = neu();
    assert_eq!(fr.holen(None).await, None);
    let ja = Some(Freigabe {
        beta: true,
        owner: false,
    });
    assert_eq!(fr.holen(Some(a)).await, ja);
    // Gemerkt über den Neustart, aber nur für dieses Konto
    assert_eq!(neu().stand(Some(a)), ja);
    assert_eq!(neu().stand(Some(b)), None);
    assert_eq!(neu().holen(Some(b)).await, None);
    // Dienst weg: Die frische Antwort gilt weiter.
    for kaputt in [Fehler(500), Fehler(429), Gut(b"{}".to_vec()), Haengt] {
        f.server.legen(&weg, kaputt);
        assert_eq!(fr.holen(Some(a)).await, ja);
    }
    // Entzogen
    f.server
        .legen(&weg, Gut(br#"{"beta":false,"owner":false}"#.to_vec()));
    assert!(!fr.holen(Some(a)).await.unwrap().beta);
    // Zu alt oder aus der Zukunft
    for t in [jetzt() - 5 * 3600 * 1000, jetzt() + 3600 * 1000] {
        let j = json!({"konto": a, "beta": true, "owner": true, "geprueft": t});
        std::fs::write(&datei, j.to_string()).unwrap();
        assert_eq!(neu().stand(Some(a)), None);
    }
}
