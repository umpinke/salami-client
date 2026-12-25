mod hilfe;

use hilfe::{Antwort::*, *};
use salami_neues::update::{Abgelehnt, Ende, Fund, Hindernis};
use salami_neues::Kanal::{self, *};
use salami_neues::*;
use semver::Version;
use serde_json::json;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const ZIEL: &str = "linux-x86_64";
const NORMAL: &str = "/releases/latest/download/latest.json";
const BETA: &str = "/releases/download/beta/latest.json";
const OWNER: &str = "/releases/download/owner/latest.json";

#[derive(Default)]
struct Welt {
    gemeldet: Mutex<Vec<Stand>>,
    haelt: Mutex<Option<Haelt>>,
    eingebaut: Mutex<Vec<(String, Vec<u8>)>>,
    einbau_scheitert: AtomicBool,
    einbau_haengt: AtomicBool,
}

impl Umgebung for Welt {
    fn melden(&self, s: Stand) {
        self.gemeldet.lock().unwrap().push(s);
    }
    fn haelt_auf(&self) -> Option<Haelt> {
        *self.haelt.lock().unwrap()
    }
    fn einbauen(&self, f: &Fund, p: &[u8]) -> Result<(), String> {
        if self.einbau_haengt.load(SeqCst) {
            std::thread::sleep(Duration::from_secs(2));
        }
        if self.einbau_scheitert.load(SeqCst) {
            return Err("ging nicht".into());
        }
        let e = (f.version.to_string(), p.to_vec());
        self.eingebaut.lock().unwrap().push(e);
        Ok(())
    }
}

struct Feld {
    server: Server,
    schluessel: Schluessel,
    ordner: tempfile::TempDir,
    welt: Arc<Welt>,
}

impl Feld {
    async fn neu() -> Self {
        Self {
            server: Server::neu().await,
            schluessel: Schluessel::neu(),
            ordner: tempfile::tempdir().unwrap(),
            welt: Default::default(),
        }
    }

    fn pfad(&self, name: &str) -> PathBuf {
        self.ordner.path().join("update").join(name)
    }

    /// Ein frisch gestarteter Launcher
    fn launcher(&self, version: &str) -> Arc<Selbstupdate> {
        Arc::new(Selbstupdate::neu(
            netz(),
            self.schluessel.adressen(&self.server.basis),
            Version::parse(version).unwrap(),
            vec![format!("{ZIEL}-appimage"), ZIEL.into()],
            self.ordner.path().join("update"),
            self.welt.clone(),
        ))
    }

    /// Stellt ein echtes, unterschriebenes Update bereit.
    fn anbieten(&self, wo: &str, version: &str) -> Vec<u8> {
        let daten = format!("Programm {version} ").repeat(2000).into_bytes();
        let s = self.schluessel.paket(
            &daten,
            &format!("timestamp:1\tfile:Salami-Client_{version}_Linux.AppImage"),
        );
        self.angaben(wo, version, &s);
        self.server
            .legen(&format!("/p/{version}"), Gut(daten.clone()));
        daten
    }

    fn angaben(&self, wo: &str, version: &str, signatur: &str) {
        let url = format!("{}/p/{version}", self.server.basis);
        let j = json!({
            "version": version,
            "notes": format!("Neu in {version}"),
            "pub_date": "2026-12-25T00:00:00Z",
            "platforms": {ZIEL: {"signature": signatur, "url": url}},
        });
        self.server.legen(wo, Gut(j.to_string().into_bytes()));
    }

    async fn start(&self, s: &Arc<Selbstupdate>) -> Vorstart {
        self.start_mit(s, vec![Normal], fristen()).await
    }

    async fn start_mit(&self, s: &Arc<Selbstupdate>, k: Vec<Kanal>, f: Fristen) -> Vorstart {
        s.vor_dem_start(async { k }, async {}, true, f).await
    }

    fn eingebaut(&self) -> Vec<String> {
        let e = self.welt.eingebaut.lock().unwrap();
        e.iter().map(|(v, _)| v.clone()).collect()
    }

    fn reste(&self) -> Vec<String> {
        let d = std::fs::read_dir(self.ordner.path().join("update"));
        let namen = d.into_iter().flatten().flatten();
        let namen = namen.map(|d| d.file_name().into_string().unwrap());
        namen.filter(|n| !n.ends_with(".json")).collect()
    }
}

fn fristen() -> Fristen {
    Fristen {
        pruefen: Duration::from_secs(3),
        laden: Duration::from_secs(5),
        einbauen: Duration::from_secs(5),
    }
}

fn code(s: &Selbstupdate) -> String {
    match s.stand() {
        Stand::Fehler { fehler, .. } => fehler.code().into(),
        s => format!("{s:?}"),
    }
}

fn bereit(s: &Selbstupdate) -> Option<(String, Kanal, bool)> {
    match s.stand() {
        Stand::Bereit {
            version,
            kanal,
            geladen,
            ..
        } => Some((version, kanal, geladen)),
        _ => None,
    }
}

#[tokio::test]
async fn neues_wird_vor_dem_start_eingebaut() {
    let f = Feld::neu().await;
    let daten = f.anbieten(NORMAL, "3.1.0");
    let s = f.launcher("3.0.0");
    assert_eq!(f.start(&s).await, Vorstart::Neustart);
    assert_eq!(
        *f.welt.eingebaut.lock().unwrap(),
        [("3.1.0".to_owned(), daten)]
    );
    assert!(f.reste().is_empty(), "{:?}", f.reste());

    let gemeldet = f.welt.gemeldet.lock().unwrap().clone();
    let arten: Vec<String> = gemeldet
        .iter()
        .map(|s| serde_json::to_value(s.clone().mit(|f| f.code())).unwrap()["art"].to_string())
        .collect();
    for (n, art) in ["prueft", "bereit", "laedt", "installiert"]
        .iter()
        .enumerate()
    {
        let wo = arten.iter().position(|a| *a == format!("\"{art}\""));
        assert!(wo.is_some_and(|w| w >= n), "{arten:?}");
    }

    // Nach dem Neustart: aktuell, und die Neuigkeiten sind auch ohne Netz da.
    let s = f.launcher("3.1.0");
    assert_eq!(s.neuigkeiten().unwrap().text, "Neu in 3.1.0");
    assert!(!f.pfad("versuch.json").exists());
    assert_eq!(f.start(&s).await, Vorstart::Weiter);
    assert!(matches!(s.stand(), Stand::Aktuell { .. }));
}

#[tokio::test]
async fn nie_zurueck_auf_eine_aeltere() {
    for (laufend, angeboten) in [
        ("3.1.0", "3.0.9"),
        ("3.1.0", "3.1.0"),
        ("3.1.0", "3.1.0-beta.9"),
        ("3.2.0-beta.1", "3.1.9"),
        ("3.1.0", "3.1.0+neu"),
    ] {
        let f = Feld::neu().await;
        f.anbieten(NORMAL, angeboten);
        let s = f.launcher(laufend);
        assert_eq!(f.start(&s).await, Vorstart::Weiter, "{laufend} {angeboten}");
        assert!(matches!(s.stand(), Stand::Aktuell { .. }));
        assert_eq!(s.installieren().await, Err(Abgelehnt::Verfallen));
        assert!(f.eingebaut().is_empty());
        assert_eq!(s.wartet(), laufend.contains('-'));
    }
}

#[tokio::test]
async fn altes_paket_als_neu_ausgegeben() {
    let f = Feld::neu().await;
    // Das Paket ist echt und unterschrieben, aber die Angaben nennen eine höhere Version.
    let alt = b"altes Programm".to_vec();
    for kommentar in [
        "timestamp:1\tversion:2.0.0",
        "timestamp:1\tfile:Salami-Client_2.0.0_Linux.AppImage",
        "timestamp:1\tfile:x",
    ] {
        let sig = f.schluessel.paket(&alt, kommentar);
        f.angaben(NORMAL, "9.0.0", &sig);
        f.server.legen("/p/9.0.0", Gut(alt.clone()));
        let s = f.launcher("3.0.0");
        assert_eq!(f.start(&s).await, Vorstart::Fehler);
        assert_eq!(code(&s), "signatur");
    }
    assert!(f.eingebaut().is_empty() && f.reste().is_empty());
}

#[tokio::test]
async fn falsche_signatur_wird_nicht_eingebaut_und_nicht_ewig_geladen() {
    let f = Feld::neu().await;
    let daten = f.anbieten(NORMAL, "3.1.0");
    let fremd = Schluessel::neu().paket(&daten, "version:3.1.0");
    f.angaben(NORMAL, "3.1.0", &fremd);
    let s = f.launcher("3.0.0");
    assert_eq!(f.start(&s).await, Vorstart::Fehler);
    assert_eq!(code(&s), "signatur");
    assert!(f.reste().is_empty());
    // Der nächste Start lädt das nicht noch einmal von selbst.
    let s = f.launcher("3.0.0");
    assert_eq!(f.start(&s).await, Vorstart::Weiter);
    assert_eq!(f.server.gefragt("/p/3.1.0"), 1);
    // Auch auf Klick kommt es nicht durch.
    assert_eq!(s.installieren().await, Ok(Ende::Bleibt));
    assert!(f.eingebaut().is_empty());

    // Unterwegs verändert
    let f = Feld::neu().await;
    let mut daten = f.anbieten(NORMAL, "3.1.0");
    daten[5] ^= 1;
    f.server.legen("/p/3.1.0", Gut(daten));
    let s = f.launcher("3.0.0");
    assert_eq!(f.start(&s).await, Vorstart::Fehler);
    assert_eq!(code(&s), "signatur");
}

#[tokio::test]
async fn ohne_netz_geht_es_weiter() {
    let f = Feld::neu().await;
    let mut a = f.schluessel.adressen("http://127.0.0.1:1");
    a.capes = String::new();
    let s = Arc::new(Selbstupdate::neu(
        netz(),
        a,
        Version::new(3, 0, 0),
        vec![ZIEL.into()],
        f.ordner.path().join("update"),
        f.welt.clone(),
    ));
    assert_eq!(f.start(&s).await, Vorstart::Fehler);
    assert_eq!(code(&s), "dienst_weg");
}

#[tokio::test]
async fn haengender_server_haelt_nicht_auf() {
    let f = Feld::neu().await;
    f.server.legen(NORMAL, Haengt);
    let s = f.launcher("3.0.0");
    let beginn = Instant::now();
    assert_eq!(f.start(&s).await, Vorstart::Fehler);
    assert!(beginn.elapsed() < Duration::from_secs(2));

    // Die eigene Frist greift auch, wenn das Netz seine nicht einhält; danach steht nicht ewig „prüft“.
    let s = f.launcher("3.0.0");
    let kurz = Fristen {
        pruefen: Duration::from_millis(100),
        ..fristen()
    };
    let r = f.start_mit(&s, vec![Normal], kurz).await;
    assert_eq!(r, Vorstart::ZeitAbgelaufen);
    assert!(matches!(s.stand(), Stand::Ungeprueft));

    // Auch wenn die Freigabe-Abfrage oder das Öffnen des Datenbestands hängt
    let s = f.launcher("3.0.0");
    let ewig = std::future::pending::<Vec<Kanal>>();
    let r = s.vor_dem_start(ewig, async {}, true, kurz).await;
    assert_eq!(r, Vorstart::ZeitAbgelaufen);
    let ewig = std::future::pending::<()>();
    let r = s.vor_dem_start(async { vec![Normal] }, ewig, true, kurz);
    assert_eq!(r.await, Vorstart::ZeitAbgelaufen);
}

#[tokio::test]
async fn kaputte_antworten() {
    let f = Feld::neu().await;
    let gross = vec![b' '; 2 << 20];
    for (a, soll) in [
        (Gut(b"<html>Anmelden</html>".to_vec()), "antwort"),
        (Gut(vec![]), "antwort"),
        (Gut(vec![0xff, 0xfe, 0]), "antwort"),
        (Gut(b"[]".to_vec()), "antwort"),
        (
            Gut(br#"{"version":"neu","platforms":{}}"#.to_vec()),
            "antwort",
        ),
        (Gut(br#"{"version":"9.0.0"}"#.to_vec()), "antwort"),
        (Gut(gross), "antwort"),
        (Fehler(500), "dienst_weg"),
        (Fehler(404), "gibt_es_nicht"),
        (HalbWeg(br#"{"version":"9.0.0"}"#.to_vec()), "dienst_weg"),
        (HalbHaengt(br#"{"version":"9.0.0"}"#.to_vec()), "dienst_weg"),
    ] {
        f.server.legen(NORMAL, a);
        let s = f.launcher("3.0.0");
        assert_eq!(f.start(&s).await, Vorstart::Fehler);
        assert_eq!(code(&s), soll);
    }
    // Ein Ziel ohne Adresse ist kein Update, aber auch kein Absturz.
    let j = json!({"version": "9.0.0", "platforms": {ZIEL: {"url": 5}}});
    f.server.legen(NORMAL, Gut(j.to_string().into_bytes()));
    let s = f.launcher("3.0.0");
    assert_eq!(f.start(&s).await, Vorstart::Weiter);
}

#[tokio::test]
async fn abbruch_mitten_im_laden() {
    let f = Feld::neu().await;
    let daten = f.anbieten(NORMAL, "3.1.0");
    for a in [
        HalbWeg(daten.clone()),
        HalbHaengt(daten.clone()),
        Fehler(404),
    ] {
        f.server.legen("/p/3.1.0", a);
        let s = f.launcher("3.0.0");
        assert_eq!(f.start(&s).await, Vorstart::Fehler);
        assert!(f.reste().is_empty(), "{:?}", f.reste());
        assert!(f.eingebaut().is_empty());
        // Ein Netzfehler zählt nicht als Versuch: Mit Netz klappt es sofort.
        f.server.legen("/p/3.1.0", Gut(daten.clone()));
        assert_eq!(s.installieren().await, Ok(Ende::Neustart));
        f.welt.eingebaut.lock().unwrap().clear();
        let _ = std::fs::remove_file(f.pfad("versuch.json"));
    }
}

#[tokio::test]
async fn langsames_laden_geht_im_hintergrund_weiter() {
    let f = Feld::neu().await;
    let daten = f.anbieten(NORMAL, "3.1.0");
    f.server
        .legen("/p/3.1.0", Langsam(daten, Duration::from_millis(80)));
    let s = f.launcher("3.0.0");
    let kurz = Fristen {
        laden: Duration::from_millis(200),
        ..fristen()
    };
    let r = f.start_mit(&s, vec![Normal], kurz).await;
    assert_eq!(r, Vorstart::ZeitAbgelaufen);
    assert_eq!(s.installieren().await, Err(Abgelehnt::LaeuftSchon));
    assert!(!s.suchen(&[Normal], false).await, "stört das Laden nicht");
    tokio::time::sleep(Duration::from_millis(1500)).await;
    assert_eq!(bereit(&s), Some(("3.1.0".into(), Normal, true)));
    // Ohne Klick wird jetzt nichts eingebaut; das Hauptfenster ist ja schon offen.
    assert!(f.eingebaut().is_empty());
    assert_eq!(s.installieren().await, Ok(Ende::Neustart));
    assert_eq!(f.server.gefragt("/p/3.1.0"), 1, "schon geladen");
}

#[tokio::test]
async fn programmende_mittendrin() {
    let f = Feld::neu().await;
    f.anbieten(NORMAL, "3.1.0");
    std::fs::create_dir_all(f.ordner.path().join("update")).unwrap();
    // Halbes Laden, ein halbes Paket unter fertigem Namen und eins von früher
    for n in ["paket.teil", "3.1.0.paket", "2.0.0.paket"] {
        std::fs::write(f.pfad(n), b"halb").unwrap();
    }
    std::fs::write(f.pfad("versuch.json"), b"{\"ver").unwrap();
    std::fs::write(f.pfad("neuigkeiten.json"), b"").unwrap();
    let s = f.launcher("3.0.0");
    assert!(!f.pfad("paket.teil").exists());
    assert_eq!(s.neuigkeiten(), None);
    assert_eq!(f.start(&s).await, Vorstart::Neustart);
    assert!(f.reste().is_empty(), "{:?}", f.reste());
}

/// Ein Update, das sich nicht einbauen lässt oder nichts bewirkt, darf den Launcher nicht in eine Schleife schicken.
#[tokio::test]
async fn nur_ein_versuch_von_selbst() {
    let f = Feld::neu().await;
    f.anbieten(NORMAL, "3.1.0");
    f.welt.einbau_scheitert.store(true, SeqCst);
    let s = f.launcher("3.0.0");
    assert_eq!(f.start(&s).await, Vorstart::Fehler);
    assert_eq!(code(&s), "update_einbau");

    f.welt.einbau_scheitert.store(false, SeqCst);
    let s = f.launcher("3.0.0");
    assert_eq!(f.start(&s).await, Vorstart::Weiter);
    assert_eq!(bereit(&s).unwrap().0, "3.1.0", "auf Klick geht es weiter");
    assert_eq!(s.installieren().await, Ok(Ende::Neustart));

    // „Erfolgreich“, aber die alte Version läuft wieder
    let s = f.launcher("3.0.0");
    assert_eq!(f.start(&s).await, Vorstart::Weiter);
    assert_eq!(f.eingebaut().len(), 1);

    // Die nächste Version bekommt wieder ihren Versuch.
    f.anbieten(NORMAL, "3.1.1");
    let s = f.launcher("3.0.0");
    assert_eq!(f.start(&s).await, Vorstart::Neustart);
}

#[tokio::test]
async fn haengender_einbau() {
    let f = Feld::neu().await;
    f.anbieten(NORMAL, "3.1.0");
    f.welt.einbau_haengt.store(true, SeqCst);
    let s = f.launcher("3.0.0");
    let kurz = Fristen {
        einbauen: Duration::from_millis(300),
        ..fristen()
    };
    let r = f.start_mit(&s, vec![Normal], kurz).await;
    assert_eq!(r, Vorstart::ZeitAbgelaufen);
}

/// `/dev/full` nimmt nichts an, genau wie eine volle Platte.
#[cfg(target_os = "linux")]
#[tokio::test]
async fn volle_platte() {
    let f = Feld::neu().await;
    f.anbieten(NORMAL, "3.1.0");
    let s = f.launcher("3.0.0");
    s.suchen(&[Normal], false).await;
    std::fs::create_dir_all(f.ordner.path().join("update")).unwrap();
    std::os::unix::fs::symlink("/dev/full", f.pfad("paket.teil")).unwrap();
    assert_eq!(s.installieren().await, Ok(Ende::Bleibt));
    assert_eq!(code(&s), "speicherplatz");
    assert!(f.eingebaut().is_empty() && f.reste().is_empty());
}

/// Lässt sich der Versuch nicht merken, wird nicht eingebaut: Sonst wäre die Schleife wieder möglich.
#[tokio::test]
async fn unbeschreibbarer_ordner() {
    let f = Feld::neu().await;
    f.anbieten(NORMAL, "3.1.0");
    std::fs::write(f.ordner.path().join("update"), b"kein Ordner").unwrap();
    let s = f.launcher("3.0.0");
    assert_eq!(f.start(&s).await, Vorstart::Fehler);

    let f = Feld::neu().await;
    f.anbieten(NORMAL, "3.1.0");
    std::fs::create_dir_all(f.pfad("versuch.json")).unwrap();
    let s = f.launcher("3.0.0");
    assert_eq!(f.start(&s).await, Vorstart::Fehler);
    assert!(f.eingebaut().is_empty());
}

#[tokio::test]
async fn laufendes_spiel_haelt_auf() {
    let f = Feld::neu().await;
    f.anbieten(NORMAL, "3.1.0");
    *f.welt.haelt.lock().unwrap() = Some(Haelt::Spiel);
    let s = f.launcher("3.0.0");
    assert_eq!(f.start(&s).await, Vorstart::Weiter);
    assert_eq!(s.installieren().await, Err(Abgelehnt::Haelt(Haelt::Spiel)));
    assert!(f.eingebaut().is_empty());

    // Das Ende des Spiels wird bemerkt und genau einmal gemeldet.
    *f.welt.haelt.lock().unwrap() = None;
    let vorher = f.welt.gemeldet.lock().unwrap().len();
    s.nachsehen().await;
    s.nachsehen().await;
    assert_eq!(f.welt.gemeldet.lock().unwrap().len(), vorher + 1);

    // Fängt beim Laden ein Vorgang an, bleibt das Geladene liegen.
    let daten = f.anbieten(NORMAL, "3.1.0");
    f.server
        .legen("/p/3.1.0", Langsam(daten, Duration::from_millis(50)));
    let (w, s2) = (f.welt.clone(), s.clone());
    let klick = tokio::spawn(async move { s2.installieren().await });
    tokio::time::sleep(Duration::from_millis(200)).await;
    *w.haelt.lock().unwrap() = Some(Haelt::Vorgang);
    assert_eq!(klick.await.unwrap(), Ok(Ende::Bleibt));
    assert_eq!(bereit(&s), Some(("3.1.0".into(), Normal, true)));
    assert!(f.eingebaut().is_empty());
}

#[tokio::test]
async fn kanaele_und_vorrang() {
    let f = Feld::neu().await;
    f.anbieten(NORMAL, "3.1.0");
    f.anbieten(BETA, "3.2.0-beta.1");
    f.anbieten(OWNER, "3.3.0-owner.1");
    let s = f.launcher("3.0.0");
    s.suchen(&[Normal], false).await;
    assert_eq!(bereit(&s).unwrap().0, "3.1.0");
    assert_eq!(f.server.gefragt(BETA) + f.server.gefragt(OWNER), 0);
    s.suchen(&[Beta, Normal], false).await;
    assert_eq!(bereit(&s).unwrap(), ("3.2.0-beta.1".into(), Beta, false));
    s.suchen(&[Owner, Normal], false).await;
    assert_eq!(bereit(&s).unwrap().1, Owner);

    // Die Freigabe ist weg und das Netz auch: Die Testfassung ist nicht mehr zu haben.
    f.server.legen(NORMAL, Fehler(500));
    s.suchen(&[Normal], true).await;
    assert_eq!(s.installieren().await, Err(Abgelehnt::Verfallen));

    // Überholt die normale den Testkanal, geht es mit ihr weiter.
    f.anbieten(NORMAL, "3.4.0");
    let s = f.launcher("3.2.0-beta.1");
    s.suchen(&[Beta, Normal], false).await;
    assert_eq!(bereit(&s).unwrap(), ("3.4.0".into(), Normal, false));

    // Ein leerer oder kaputter Testkanal stört das nicht.
    for a in [Fehler(404), Fehler(500), Gut(b"x".to_vec())] {
        f.server.legen(BETA, a);
        s.suchen(&[Beta, Normal], false).await;
        assert_eq!(bereit(&s).unwrap().0, "3.4.0");
    }
    // Eine Testfassung, die versehentlich im normalen Kanal steht, geht nicht an alle.
    f.anbieten(NORMAL, "3.5.0-beta.1");
    let s = f.launcher("3.4.0");
    s.suchen(&[Normal], false).await;
    assert!(matches!(s.stand(), Stand::Aktuell { .. }));
}

#[tokio::test]
async fn bereit_bleibt_bereit_wenn_das_netz_wegfaellt() {
    let f = Feld::neu().await;
    f.anbieten(NORMAL, "3.1.0");
    let s = f.launcher("3.0.0");
    s.suchen(&[Normal], false).await;
    f.server.legen(NORMAL, Fehler(500));
    let vorher = f.welt.gemeldet.lock().unwrap().len();
    s.suchen(&[Normal], true).await;
    assert!(bereit(&s).is_some());
    let g = f.welt.gemeldet.lock().unwrap();
    assert!(!g[vorher..].iter().any(|s| matches!(s, Stand::Prueft)));
}

#[tokio::test]
async fn kein_paket_fuer_diese_installation() {
    let f = Feld::neu().await;
    f.anbieten(NORMAL, "3.1.0");
    let s = Selbstupdate::neu(
        netz(),
        f.schluessel.adressen(&f.server.basis),
        Version::new(3, 0, 0),
        vec!["linux-x86_64-deb".into()],
        f.ordner.path().join("update"),
        f.welt.clone(),
    );
    s.suchen(&[Normal], false).await;
    assert!(matches!(
        s.stand(),
        Stand::NichtMoeglich {
            grund: Hindernis::Paket
        }
    ));
}

/// Form der Brücke: `Updatestand` in `ui/src/bruecke/neues.ts`
#[test]
fn form_fuer_die_oberflaeche() {
    let s: Stand<()> = Stand::Bereit {
        version: "3.1.0".into(),
        kanal: Beta,
        neuigkeiten: "x".into(),
        geladen: true,
        haelt_auf: Some(Haelt::Vorgang),
    };
    assert_eq!(
        serde_json::to_value(&s).unwrap(),
        json!({"art": "bereit", "version": "3.1.0", "kanal": "beta", "neuigkeiten": "x",
               "geladen": true, "haelt_auf": "vorgang"})
    );
    let s: Stand<()> = Stand::ZeitAbgelaufen;
    assert_eq!(
        serde_json::to_value(&s).unwrap(),
        json!({"art": "zeit_abgelaufen"})
    );
}
