//! Alle Bereiche gegen die echten Server-Programme, die hier örtlich laufen. Schwerpunkt: was Spielerdaten
//! kosten könnte und was nie hinausgehen darf.

mod gemeinsam;

use gemeinsam::*;
use salami_dienste::angelegtes::Schritt;
use salami_dienste::app::{Halt, Lage, Screenshot};
use salami_dienste::capes::{Pruefung, Quelle};
use salami_dienste::freunde::{Angefragt, Status, Verbindung};
use salami_dienste::galerie::{Galerie, Gemeldet, Meldegrund};
use salami_dienste::katalog::{Belohnungsstand, Listenstand};
use salami_dienste::quests::Queststand;
use salami_dienste::spielzeit::Sitzung;
use salami_dienste::teilen::Freigabe;
use salami_dienste::Code;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Duration;
use uuid::Uuid;

fn jetzt() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64
}

fn schritt(v: Value) -> Schritt {
    serde_json::from_value(v).unwrap()
}

/// Zwei Launcher, verbunden und befreundet
async fn freunde(p: &Pruefstand) -> (Launcher, Launcher) {
    let (a, b) = (
        Launcher::neu(p, Some("Anna")),
        Launcher::neu(p, Some("Ben")),
    );
    for l in [&a, &b] {
        l.salami.starten();
        l.salami.freunde_schalten(true).await.unwrap();
        verbunden(l).await;
    }
    let r = a.salami.freund_anfragen("ben".into()).await.unwrap();
    assert_eq!(r, Angefragt::Angefragt);
    warten("Anfrage", || {
        wahr(!b.salami.freunde_stand().liste?.eingehend.is_empty())
    })
    .await;
    b.salami.freund_annehmen(uuid("Anna")).await.unwrap();
    for l in [&a, &b] {
        warten("Freund online", || {
            let s = l.salami.freunde_stand();
            wahr(s.liste?.freunde.first()?.status == Some(Status::Launcher))
        })
        .await;
    }
    (a, b)
}

async fn verbunden(l: &Launcher) {
    warten("Verbindung", || {
        wahr(l.salami.freunde_stand().verbindung == Verbindung::Verbunden)
    })
    .await;
}

/// Wartet, bis so viele Bilder oben sind, und kurz darüber hinaus, ob noch eins kommt.
async fn hochgeladen(p: &Pruefstand, l: &Launcher, soll: usize) {
    let mut n = 0;
    for _ in 0..150 {
        n += zaehlen(&p.anfragen().await, "PUT /app/v1/sync/screenshots/");
        if n >= soll && !l.salami.app_stand().abgleich.laeuft {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    tokio::time::sleep(Duration::from_millis(500)).await;
    n += zaehlen(&p.anfragen().await, "PUT ");
    assert_eq!(n, soll);
    assert_eq!(l.salami.app_stand().lage, Lage::Gekoppelt);
}

fn sitzung(name: &str, minuten: i64) -> Sitzung {
    Sitzung {
        id: Uuid::new_v4(),
        spieler: uuid(name),
        start: jetzt() - minuten * 60_000,
        ende: jetzt(),
        profil: "Prüfung ä".into(),
        minecraft: "26.3".into(),
    }
}

// ---------------------------------------------------------------- Anmeldung

#[tokio::test(flavor = "multi_thread")]
async fn gleichzeitige_anfragen_melden_sich_einmal_an() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    let viele = (0..8).map(|_| {
        let s = l.salami.clone();
        tokio::spawn(async move { s.teilen_liste().await })
    });
    for r in viele.collect::<Vec<_>>() {
        r.await.unwrap().unwrap();
    }
    let a = p.anfragen().await;
    assert_eq!(zaehlen(&a, "POST /capes/v1/auth/challenge"), 1, "{a:?}");
    assert_eq!(zaehlen(&a, "POST /capes/v1/friends/session"), 1);
    assert_eq!(zaehlen(&a, "GET /capes/v1/shares"), 8);

    // Auch nach einem Neustart gilt die Sitzung weiter.
    let l = l.neustart(&p, Some("Anna")).await;
    l.salami.teilen_liste().await.unwrap();
    let a = p.anfragen().await;
    assert_eq!(zaehlen(&a, "POST /capes/v1/auth/challenge"), 0, "{a:?}");
    assert_eq!(l.konten.gefragt.load(Ordering::SeqCst), 0);
}

#[tokio::test(flavor = "multi_thread")]
async fn bei_401_genau_ein_neuer_versuch() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    l.salami.teilen_liste().await.unwrap();
    p.anfragen().await;

    let weg = "/capes/v1/shares";
    p.stoeren(json!({ "weg": weg, "status": 401, "mal": 1 }))
        .await;
    l.salami.teilen_liste().await.unwrap();
    let a = p.anfragen().await;
    assert_eq!(zaehlen(&a, "POST /capes/v1/friends/session"), 1, "{a:?}");
    assert_eq!(zaehlen(&a, "GET /capes/v1/shares"), 2);

    p.stoeren(json!({ "weg": weg, "status": 401 })).await;
    let f = l.salami.teilen_liste().await.unwrap_err();
    assert_eq!(f.code(), "neuanmeldung_noetig");
    let a = p.anfragen().await;
    assert_eq!(zaehlen(&a, "GET /capes/v1/shares"), 2, "{a:?}");
}

#[tokio::test(flavor = "multi_thread")]
async fn fremde_kennung_wird_nicht_bestaetigt() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    for kennung in [
        "-1234567890abcdef1234567890abcdef1234567",
        "salami-kurz",
        "salami-1234567890abcdef1234567890ABCDEF",
    ] {
        p.stoeren(
            json!({ "weg": "/capes/v1/auth/challenge", "status": 200, "mal": 1,
            "text": json!({ "serverId": kennung }).to_string() }),
        )
        .await;
        let f = l.salami.teilen_liste().await.unwrap_err();
        assert_eq!(f.code(), "dienst_weg");
        // So lange gilt ein gescheiterter Versuch.
        tokio::time::sleep(Duration::from_millis(5100)).await;
    }
    let a = p.anfragen().await;
    assert_eq!(zaehlen(&a, "POST /mojang"), 0, "{a:?}");
}

#[tokio::test(flavor = "multi_thread")]
async fn kontowechsel_verwirft_die_antwort() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    l.salami.teilen_liste().await.unwrap();
    p.stoeren(json!({ "weg": "/capes/v1/shares", "warten": 1500 }))
        .await;
    let s = l.salami.clone();
    let anfrage = tokio::spawn(async move { s.teilen_liste().await });
    tokio::time::sleep(Duration::from_millis(300)).await;
    l.wechseln(Some("Ben")).await;
    let f = anfrage.await.unwrap().unwrap_err();
    assert_eq!(f.code(), "abgebrochen");
    for n in [
        "freunde",
        "app",
        "quests",
        "belohnungen",
        "angelegtes",
        "salamicapes",
        "katalog",
    ] {
        assert!(l.anzahl(&format!("{n}_geaendert")) >= 1, "{n}");
    }
    // Wechselt man wieder zurück, liegt für jeden sein eigenes Token bereit.
    p.stoeren(json!({})).await;
    l.salami.teilen_liste().await.unwrap();
    l.wechseln(Some("Anna")).await;
    p.anfragen().await;
    l.salami.teilen_liste().await.unwrap();
    assert_eq!(
        zaehlen(&p.anfragen().await, "POST /capes/v1/friends/session"),
        0
    );
    l.wechseln(None).await;
    assert_eq!(
        l.salami.teilen_liste().await.unwrap_err().code(),
        "kein_konto"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn abgelaufene_anmeldung() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    l.konten.abgelaufen.store(true, Ordering::SeqCst);
    let f = l.salami.teilen_liste().await.unwrap_err();
    assert_eq!(f.code(), "neuanmeldung_noetig");
    assert_eq!(l.salami.freunde_stand().verbindung, Verbindung::Abgelaufen);
    assert_eq!(l.salami.app_stand().lage, Lage::Abgelaufen);
    // Ohne Anmeldung lesen und anlegen geht weiter.
    l.salami.galerie_lesen(false).await.unwrap();
    l.salami
        .angelegtes_aendern(vec![schritt(
            json!({ "art": "alles_ablegen", "teil": "hat" }),
        )])
        .await
        .unwrap();
    assert_eq!(zaehlen(&p.anfragen().await, "POST /capes/v1/auth"), 0);
}

// ---------------------------------------------------------------- Was nie geschehen darf

#[tokio::test(flavor = "multi_thread")]
async fn ausgeschaltetes_fragt_nichts() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    l.umfeld.laufende.lock().unwrap().push(sitzung("Anna", 5));
    l.salami.starten();
    l.salami.gespielt(sitzung("Anna", 30)).unwrap();
    l.salami.anstossen();
    for f in [
        l.salami.chat_lesen(uuid("Ben")).await.map(drop),
        l.salami.freund_anfragen("Ben".into()).await.map(drop),
        l.salami.anruf_ticket().await.map(drop),
        l.salami.freunde_verbinden(),
        l.salami.quest_abholen("d-play5".into()).await.map(drop),
    ] {
        assert_eq!(f.unwrap_err().code(), "dienst_aus");
    }
    assert!(matches!(
        l.salami.quests_lesen(true).await.unwrap(),
        Queststand::Aus
    ));
    tokio::time::sleep(Duration::from_secs(3)).await;
    let a = p.anfragen().await;
    assert_eq!(zaehlen(&a, "GET /capes/v1/hats/catalog"), 1, "{a:?}");
    for weg in [
        "/app",
        "/mojang",
        "/capes/v1/friends",
        "/capes/v1/auth",
        "/capes/v1/shares",
    ] {
        assert!(
            !a.iter().any(|x| x.contains(&format!(" {weg}"))),
            "{weg}: {a:?}"
        );
    }
    assert_eq!(l.salami.app_stand().abgleich.sitzungen_offen, 0);

    // Ein- und wieder ausschalten: Danach ist auch die Live-Verbindung weg.
    l.salami.freunde_schalten(true).await.unwrap();
    verbunden(&l).await;
    l.salami.freunde_schalten(false).await.unwrap();
    assert_eq!(l.salami.freunde_stand().verbindung, Verbindung::Aus);
    assert!(l.salami.freunde_stand().liste.is_none());
    p.anfragen().await;
    tokio::time::sleep(Duration::from_secs(2)).await;
    let a = p.anfragen().await;
    assert!(!a.iter().any(|x| x.contains("/friends")), "{a:?}");
}

#[tokio::test(flavor = "multi_thread")]
async fn kein_token_in_dateien_ereignissen_und_fehlern() {
    use std::sync::{Mutex, OnceLock};
    static ZEILEN: OnceLock<Mutex<String>> = OnceLock::new();
    struct Protokoll;
    impl log::Log for Protokoll {
        fn enabled(&self, _: &log::Metadata) -> bool {
            true
        }
        fn log(&self, r: &log::Record) {
            let mut z = ZEILEN.get_or_init(Default::default).lock().unwrap();
            *z += &format!("{} {}\n", r.target(), r.args());
        }
        fn flush(&self) {}
    }
    log::set_max_level(log::LevelFilter::Trace);
    log::set_logger(&Protokoll).unwrap();

    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    l.salami.starten();
    l.salami.freunde_schalten(true).await.unwrap();
    verbunden(&l).await;
    l.salami.quests_schalten(true).await.unwrap();
    l.salami.quests_lesen(true).await.unwrap();
    let mut text = String::new();
    for wie in [
        json!({ "status": 500, "text": "{\"error\":\"kaputt\"}" }),
        json!({ "status": 200, "text": "{\"token\":\"geheim-vom-server\",\"shares\":7}" }),
        json!({ "trennen": true }),
        json!({ "status": 401 }),
    ] {
        let mut v = wie;
        v["weg"] = json!("/capes/v1/shares");
        p.stoeren(v).await;
        let f = l.salami.teilen_liste().await.unwrap_err();
        text += &format!("{f} {f:?}\n");
    }
    // Eine Anmeldung, die der Server falsch beantwortet, zitiert dessen Text nicht.
    l.wechseln(Some("Ben")).await;
    p.stoeren(json!({ "weg": "/capes/v1/friends/session", "status": 200,
        "text": "{\"token\":\"geheim-vom-server\",\"uuid\":3}" }))
        .await;
    let f = l.salami.teilen_liste().await.unwrap_err();
    text += &format!("{f} {f:?}\n");
    text += &format!("{:?}", l.ereignisse.lock().unwrap());
    text += &ZEILEN.get_or_init(Default::default).lock().unwrap();
    for f in fs::read_dir(l.pfad("salami_dienste")).unwrap() {
        text += &String::from_utf8_lossy(&fs::read(f.unwrap().path()).unwrap());
    }
    assert!(text.len() > 1000);
    for geheim in [
        "pruef-Anna",
        "pruef-Ben",
        "geheim-vom-server",
        "Bearer ",
        "\"L.",
    ] {
        assert!(!text.contains(geheim), "{geheim}");
    }
    let huelle = fs::read_to_string(l.pfad("salami_dienste/sitzungen.json")).unwrap();
    assert!(!huelle.contains("capes"), "{huelle}");
}

// ---------------------------------------------------------------- Alter Bestand

#[tokio::test(flavor = "multi_thread")]
async fn alte_kopplung_und_freunde_gelten_weiter() {
    let p = Pruefstand::neu().await;
    // Echte Token aus einem früheren Lauf, so wie sie der alte Launcher hatte
    let anna = uuid("Anna");
    let http = reqwest::Client::new();
    let anmelden = |dienst: &'static str, weg: &'static str| {
        let (http, p) = (http.clone(), &p);
        async move {
            let post = |url: String, v: Value| {
                let r = http.post(url).header("content-type", "application/json");
                async move {
                    r.body(v.to_string())
                        .send()
                        .await
                        .unwrap()
                        .text()
                        .await
                        .unwrap()
                }
            };
            let v = post(format!("{}{dienst}/v1/auth/challenge", p.dienste), nichts()).await;
            let v: Value = serde_json::from_str(&v).unwrap();
            let id = v["serverId"].clone();
            post(
                format!("{}/session/minecraft/join", p.adressen().mojang),
                json!({ "accessToken": "pruef-Anna", "selectedProfile": anna.simple().to_string(), "serverId": id }),
            )
            .await;
            let install = Uuid::new_v4();
            let v = post(
                format!("{}{dienst}{weg}", p.dienste),
                json!({ "name": "Anna", "serverId": id, "installId": install }),
            )
            .await;
            let v: Value = serde_json::from_str(&v).unwrap();
            v["token"].as_str().unwrap().to_owned()
        }
    };
    let app = anmelden("/app", "/v1/auth/launcher").await;
    let capes = anmelden("/capes", "/v1/friends/session").await;
    let ordner = Arc::new(tempfile::tempdir().unwrap());
    let install = Uuid::new_v4();
    let alt = json!({
        "install_id": install, "tokens": { anna.to_string(): app },
        "sessions": [{ "id": Uuid::new_v4(), "process": Uuid::new_v4(), "account": anna, "start": "2026-12-20T10:00:00.123456Z", "end": "2026-12-20T11:00:00Z", "profile": "Alt", "mc_version": "26.3", "open": false, "sent_end": null }],
        "paired_devices": { anna.to_string(): 1 }, "quest_accounts": [anna],
    })
    .to_string();
    fs::write(ordner.path().join("salami_app.json"), &alt).unwrap();
    fs::create_dir(ordner.path().join("salami_friends")).unwrap();
    let freunde =
        json!({ "enabled": true, "calls_off": true, "account": anna, "token": capes }).to_string();
    fs::write(
        ordner.path().join("salami_friends/friends_session.key"),
        &freunde,
    )
    .unwrap();
    p.anfragen().await;

    let l = Launcher::mit(p.adressen(), ordner.clone(), Some("Anna"));
    let s = l.salami.freunde_stand();
    assert_eq!((s.verbindung, s.anrufe), (Verbindung::Verbindet, false));
    assert_eq!(l.salami.app_stand().lage, Lage::Gekoppelt);
    assert_eq!(l.salami.app_stand().abgleich.sitzungen_offen, 1);
    l.salami.starten();
    verbunden(&l).await;
    warten("alte Spielzeit gemeldet", || {
        wahr(l.salami.app_stand().abgleich.sitzungen_offen == 0)
    })
    .await;
    let a = p.anfragen().await;
    assert_eq!(zaehlen(&a, "POST /mojang"), 0, "neu angemeldet: {a:?}");
    // Der alte Launcher findet alles unverändert vor.
    assert_eq!(
        fs::read_to_string(ordner.path().join("salami_app.json")).unwrap(),
        alt
    );
    assert_eq!(
        fs::read_to_string(ordner.path().join("salami_friends/friends_session.key")).unwrap(),
        freunde
    );
    let stand: Value =
        serde_json::from_slice(&fs::read(l.pfad("salami_dienste/stand.json")).unwrap()).unwrap();
    assert_eq!(stand["install_id"], json!(install));

    // Was der Spieler danach ändert, überschreibt der alte Stand nicht wieder.
    l.salami.freunde_schalten(false).await.unwrap();
    let l = l.neustart(&p, Some("Anna")).await;
    assert_eq!(l.salami.freunde_stand().verbindung, Verbindung::Aus);
    assert_eq!(l.salami.app_stand().abgleich.sitzungen_offen, 0);
}

// ---------------------------------------------------------------- Kataloge und Angelegtes

#[tokio::test(flavor = "multi_thread")]
async fn katalog_frisch_gespeichert_mitgeliefert() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, None);
    let erster = l.salami.katalog_lesen(false);
    assert_eq!(erster.stand, Listenstand::Mitgeliefert);
    l.ereignis("katalog_geaendert").await;
    let frisch = l.salami.katalog_lesen(false);
    assert_eq!(frisch.stand, Listenstand::Frisch);
    // Die Notfallkopie sagt dasselbe wie der Server.
    let ids = |k: &salami_dienste::katalog::Katalog| {
        let l = k.hats.iter().map(|h| h.id.clone());
        l.collect::<Vec<_>>()
    };
    assert_eq!(ids(&erster), ids(&frisch));
    assert_eq!(erster.emotes, frisch.emotes);
    // Nur die Bilder der Capes kennt allein der Server.
    let mut ohne_bild = frisch.bundles.clone();
    let capes = ohne_bild.iter_mut().flat_map(|b| &mut b.items);
    let capes: Vec<_> = capes.filter(|t| t.art == "cape").collect();
    assert!(!capes.is_empty());
    for t in capes {
        assert!(t.cape.take().is_some(), "{} ohne Bild", t.id);
    }
    assert_eq!(erster.bundles, ohne_bild);
    let mut ohne_bild = frisch.shop.clone();
    assert!(!ohne_bild.is_empty());
    for t in ohne_bild.iter_mut().filter(|t| t.art == "cape") {
        assert!(t.cape.take().is_some(), "{} ohne Bild", t.id);
    }
    assert_eq!(erster.shop, ohne_bild);

    let l = l.neustart(&p, None).await;
    p.stoeren(json!({ "weg": "/capes", "trennen": true })).await;
    let alt = l.salami.katalog_lesen(false);
    assert_eq!(alt.stand, Listenstand::Gespeichert);
    assert_eq!(alt.hats, frisch.hats);
    tokio::time::sleep(Duration::from_millis(500)).await;
    assert_eq!(l.anzahl("katalog_geaendert"), 0);
    assert_eq!(
        l.salami.belohnungen_lesen(false).stand,
        Belohnungsstand::Unbekannt
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn belohntes_erst_nach_der_belohnung() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    let k = l.salami.katalog_lesen(false);
    let hut = k.hats.iter().find(|h| h.reward.is_some()).unwrap();
    let an = || {
        vec![schritt(
            json!({ "art": "anlegen", "teil": "hat", "id": hut.id }),
        )]
    };
    let f = l.salami.angelegtes_aendern(an()).await.unwrap_err();
    assert_eq!(f.code(), "nicht_erlaubt");
    assert!(!l.pfad("salami_capes/cosmetics.json").exists());
    p.steuern(
        "belohnung",
        json!({ "uuid": uuid("Anna"), "reward": hut.reward }),
    )
    .await;
    tokio::time::sleep(Duration::from_millis(5100)).await;
    let a = l.salami.angelegtes_aendern(an()).await.unwrap();
    assert_eq!(a.hats, Some(vec![hut.id.clone()]));
    assert!(l.anzahl("belohnungen_geaendert") >= 1);
}

/// Spiel und Launcher schreiben gleichzeitig: Der Klick des Spielers überlebt, und was das Spiel
/// geändert hat, auch.
#[tokio::test(flavor = "multi_thread")]
async fn cosmetics_mit_dem_spiel_um_die_wette() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    l.salami.starten();
    let k = l.salami.katalog_lesen(false);
    let fluegel = k
        .wings
        .iter()
        .find(|w| w.reward.is_none())
        .unwrap()
        .id
        .clone();
    let datei = l.pfad("salami_capes/cosmetics.json");
    fs::create_dir_all(datei.parent().unwrap()).unwrap();
    let spiel = |runde: usize| {
        // Das Spiel kennt die neuen Flügel noch nicht und schreibt seinen eigenen Stand.
        let t = json!({ "hats": [format!("hut{runde}")], "belts": [], "wings": "", "buddies": [], "place": "hand", "neu": runde });
        let zwischen = datei.with_extension("json.game.tmp");
        fs::write(&zwischen, t.to_string()).unwrap();
        fs::rename(&zwischen, &datei).unwrap();
    };
    for runde in 0..5 {
        spiel(runde);
        let s = l.salami.clone();
        let schritte = vec![schritt(
            json!({ "art": "anlegen", "teil": "wings", "id": fluegel }),
        )];
        let klick = tokio::spawn(async move { s.angelegtes_aendern(schritte).await });
        // Einmal mitten hinein, zu wechselnden Zeiten
        tokio::time::sleep(Duration::from_millis(20 + 45 * runde as u64)).await;
        spiel(runde + 100);
        klick.await.unwrap().unwrap();
        let v: Value = serde_json::from_slice(&fs::read(&datei).unwrap()).unwrap();
        assert_eq!(v["wings"], json!(fluegel), "Runde {runde}: {v}");
        assert_eq!(
            v["hats"],
            json!([format!("hut{}", runde + 100)]),
            "Runde {runde}"
        );
        assert_eq!(v["neu"], json!(runde + 100));
        assert_eq!(v["place"], "hand");
    }
    // Ändert nur das Spiel etwas, erfährt es die Oberfläche.
    tokio::time::sleep(Duration::from_millis(1500)).await;
    let vorher = l.anzahl("angelegtes_geaendert");
    spiel(200);
    warten("Ereignis vom Spiel", || {
        wahr(l.anzahl("angelegtes_geaendert") > vorher)
    })
    .await;
    assert_eq!(
        l.salami.angelegtes_lesen().unwrap().hats,
        Some(vec!["hut200".into()])
    );
}

#[cfg(unix)]
#[tokio::test(flavor = "multi_thread")]
async fn volle_oder_gesperrte_platte_verliert_nichts() {
    use std::os::unix::fs::PermissionsExt;
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    l.salami.quests_schalten(true).await.unwrap();
    l.salami
        .salamicape_hinzufuegen(Quelle::Png(cape([1, 2, 3, 255])), None, None)
        .await
        .unwrap();
    let mut s = sitzung("Anna", 0);
    s.ende += 60_000;
    let sperren = |auf: u32| {
        for o in ["salami_dienste", "salami_capes"] {
            fs::set_permissions(l.pfad(o), fs::Permissions::from_mode(auf)).unwrap();
        }
    };
    sperren(0o500);
    // Der Lauf gilt nicht als gemeldet, also versucht es der Launcher später noch einmal.
    assert!(l.salami.gespielt(s.clone()).is_err());
    assert!(l.salami.freunde_schalten(true).await.is_err());
    assert_eq!(l.salami.freunde_stand().verbindung, Verbindung::Aus);
    let ab = vec![schritt(json!({ "art": "alles_ablegen", "teil": "hat" }))];
    assert!(l.salami.angelegtes_aendern(ab).await.is_err());
    let neu = l
        .salami
        .salamicape_hinzufuegen(Quelle::Png(cape([9, 9, 9, 255])), None, None);
    assert!(neu.await.is_err());
    assert_eq!(l.salami.salamicapes_liste().await.unwrap().capes.len(), 1);
    // Anmelden geht trotzdem, nur gemerkt wird die Sitzung nicht.
    l.salami.teilen_liste().await.unwrap();
    sperren(0o700);
    l.salami.gespielt(s.clone()).unwrap();
    l.salami.gespielt(s).unwrap();
    assert_eq!(l.salami.app_stand().abgleich.sitzungen_offen, 1);
    let l = l.neustart(&p, Some("Anna")).await;
    assert_eq!(l.salami.app_stand().abgleich.sitzungen_offen, 1);
    assert_eq!(l.salami.salamicapes_liste().await.unwrap().capes.len(), 1);
}

// ---------------------------------------------------------------- Capes und Galerie

#[tokio::test(flavor = "multi_thread")]
async fn cape_einreichen_bis_in_die_galerie() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    let c = l
        .salami
        .salamicape_hinzufuegen(
            Quelle::Png(cape([200, 20, 20, 255])),
            Some(" Rot ".into()),
            None,
        )
        .await
        .unwrap();
    assert_eq!((c.name.as_str(), c.breite, c.hoehe), ("Rot", 64, 32));
    l.salami
        .salamicape_waehlen(Some(c.id.clone()))
        .await
        .unwrap();
    let r = l.salami.salamicape_einreichen(c.id.clone()).await.unwrap();
    assert_eq!(r.stand, Pruefung::WirdGeprueft);
    let bild = c.bild.clone().unwrap();
    let steht = |g: Galerie| g.capes.iter().any(|c| c.bild == bild);
    assert!(!steht(l.salami.galerie_lesen(false).await.unwrap()));
    p.steuern("cape", json!({ "id": bild, "entscheidung": "approve" }))
        .await;
    // Sobald der Launcher davon weiß, zeigt auch seine Galerie es.
    let mut angenommen = false;
    for _ in 0..50 {
        let s = l.salami.salamicapes_liste().await.unwrap();
        angenommen = s.capes[0].pruefung.stand == Pruefung::Angenommen;
        if angenommen {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    assert!(angenommen);
    assert!(steht(l.salami.galerie_lesen(false).await.unwrap()));

    // Überarbeiten: Name und Auswahl gehen mit, die ID ist neu.
    let neu = l
        .salami
        .salamicape_hinzufuegen(
            Quelle::Png(cape([20, 200, 20, 255])),
            None,
            Some(c.id.clone()),
        )
        .await
        .unwrap();
    let s = l.salami.salamicapes_liste().await.unwrap();
    assert_eq!(s.capes.len(), 1);
    assert_eq!(s.selected.as_ref(), Some(&neu.id));
    assert_eq!(neu.name, "Rot");
    assert!(!l.pfad(&format!("salami_capes/{}.png", c.id)).exists());

    // Ein anderer Spieler sieht es, übernimmt es und meldet es.
    let b = Launcher::neu(&p, Some("Ben"));
    let g = b.salami.galerie_lesen(false).await.unwrap();
    let eintrag = g
        .capes
        .iter()
        .find(|g| g.bild == bild)
        .expect("steht nicht in der Galerie");
    assert_eq!(eintrag.eigenes, None);
    p.anfragen().await;
    let viele = (0..6).map(|_| {
        let (s, bild) = (b.salami.clone(), bild.clone());
        tokio::spawn(async move { s.galerie_bild(&bild).await })
    });
    for r in viele.collect::<Vec<_>>() {
        assert!(!r.await.unwrap().unwrap().is_empty());
    }
    assert_eq!(zaehlen(&p.anfragen().await, "GET /capes/v1/capes/img"), 1);
    let u = b
        .salami
        .galerie_uebernehmen(bild.clone(), true)
        .await
        .unwrap();
    let noch = b
        .salami
        .galerie_uebernehmen(bild.clone(), false)
        .await
        .unwrap();
    assert_eq!(u.id, noch.id);
    assert_eq!(
        b.salami.salamicapes_liste().await.unwrap().selected,
        Some(u.id.clone())
    );
    let g = b.salami.galerie_lesen(false).await.unwrap();
    assert_eq!(
        g.capes.iter().find(|g| g.bild == bild).unwrap().eigenes,
        Some(u.id)
    );
    let melden = |notiz| {
        b.salami
            .galerie_melden(bild.clone(), Meldegrund::Logo, notiz)
    };
    assert_eq!(melden(Some("x".into())).await.unwrap(), Gemeldet::Gemeldet);
    assert_eq!(melden(None).await.unwrap(), Gemeldet::SchonGemeldet);

    // Ein untergeschobenes Bild kommt nicht durch.
    let falsch = "ab".repeat(32);
    assert!(b.salami.galerie_bild(&falsch).await.is_err());
    assert!(b.salami.galerie_bild("../capes").await.is_err());
    assert!(b.salami.cape_png("../salami_dienste/stand").is_none());
}

#[tokio::test(flavor = "multi_thread")]
async fn capes_pruefen() {
    let p = Pruefstand::neu().await;
    let (anna, ben) = (
        Launcher::neu(&p, Some("Anna")),
        Launcher::neu(&p, Some("Ben")),
    );
    let mut bilder = vec![];
    for farbe in [[1, 2, 3, 255], [4, 5, 6, 255], [7, 8, 9, 255]] {
        let q = Quelle::Png(cape(farbe));
        let c = ben.salami.salamicape_hinzufuegen(q, None, None).await;
        let c = c.unwrap();
        ben.salami.salamicape_einreichen(c.id).await.unwrap();
        bilder.push(c.bild.unwrap());
    }

    // Wer nicht auf der Liste steht, merkt nichts davon, und Mojang wird gar nicht erst gefragt.
    p.anfragen().await;
    assert_eq!(anna.salami.pruefliste().await.unwrap(), None);
    assert_eq!(p.anfragen().await.len(), 1);
    let f = anna.salami.cape_annehmen(&bilder[0]).await.unwrap_err();
    assert_eq!(f.code(), "nicht_erlaubt");
    let niemand = Launcher::neu(&p, None);
    assert_eq!(niemand.salami.pruefliste().await.unwrap(), None);

    // Nach dem Fehlversuch gilt kurz dieselbe Antwort; ein frischer Launcher meldet sich gleich an.
    p.steuern("pruefer", json!({ "uuids": [uuid("Anna")] }))
        .await;
    let anna = anna.neustart(&p, Some("Anna")).await;
    let s = &anna.salami;
    let liste = s.pruefliste().await.unwrap().unwrap();
    let ids: Vec<_> = liste.iter().map(|c| c.bild.clone()).collect();
    assert_eq!(ids.len(), 3);
    assert!(bilder.iter().all(|b| ids.contains(b)));
    assert!(liste
        .iter()
        .all(|c| c.von.as_deref() == Some("Ben") && c.seit > 0));
    assert!(s
        .pruefbild(&bilder[0])
        .await
        .unwrap()
        .starts_with(b"\x89PNG"));
    assert!(s.pruefbild("../capes").await.is_err());

    s.cape_annehmen(&bilder[0]).await.unwrap();
    s.cape_ablehnen(&bilder[1], " Fremdes Logo ").await.unwrap();
    assert_eq!(s.pruefliste().await.unwrap().unwrap().len(), 1);
    let f = s.cape_annehmen(&bilder[1]).await.unwrap_err();
    assert_eq!(f.code(), "schon_erledigt");
    let g = s.galerie_lesen(true).await.unwrap();
    assert!(g.capes.iter().any(|c| c.bild == bilder[0]));

    // Kennt der Server die Sitzung nicht mehr, geht es mit einer neuen einfach weiter.
    p.steuern("neustart", json!({ "dienst": "capes" })).await;
    s.cape_annehmen(&bilder[2]).await.unwrap();
    assert_eq!(s.pruefliste().await.unwrap(), Some(vec![]));

    // Auf der Platte steht vom Prüfen nichts.
    let bild = anna.pfad("salami_capes/gallery");
    assert!(!bild.join(format!("{}.png", bilder[1])).exists());
    p.steuern("pruefer", json!({ "uuids": [] })).await;
    assert_eq!(s.pruefliste().await.unwrap(), None);
}

// ---------------------------------------------------------------- Freunde und Chat

#[tokio::test(flavor = "multi_thread")]
async fn freunde_chat_und_anhaenge() {
    let p = Pruefstand::neu().await;
    let (a, b) = freunde(&p).await;
    let f = a.salami.freund_anfragen("BEN".into()).await.unwrap_err();
    assert_eq!(f.code(), "schon_erledigt");
    let f = a
        .salami
        .freund_anfragen("Niemand".into())
        .await
        .unwrap_err();
    assert_eq!(f.code(), "gibt_es_nicht");
    let f = a.salami.freund_anfragen("../x".into()).await.unwrap_err();
    assert_eq!(f.code(), "passt_nicht");

    let n = a
        .salami
        .chat_senden(uuid("Ben"), " Hallo 🍕 ".into())
        .await
        .unwrap();
    assert_eq!(n.text, "Hallo 🍕");
    let e = b.ereignis("chat_nachricht").await;
    assert_eq!(
        (&e["name"], &e["spieler"]),
        (&json!("Anna"), &json!(uuid("Anna")))
    );
    assert_eq!(e["nachricht"]["id"], json!(n.id));
    let e = a.ereignis("chat_nachricht").await;
    assert_eq!(
        (&e["name"], &e["spieler"]),
        (&json!("Ben"), &json!(uuid("Ben")))
    );
    let ungelesen = || b.salami.freunde_stand().liste.unwrap().ungelesen;
    warten("ungelesen", || {
        wahr(ungelesen().get(&uuid("Anna")) == Some(&1))
    })
    .await;
    assert_eq!(b.salami.chat_lesen(uuid("Anna")).await.unwrap(), [n]);
    assert!(ungelesen().is_empty());
    let f = a
        .salami
        .chat_senden(uuid("Ben"), "x".repeat(257))
        .await
        .unwrap_err();
    assert_eq!(f.code(), "passt_nicht");

    // Anhang: hoch, beim anderen herunter
    let datei = a.pfad("bild.png");
    fs::write(&datei, cape([5, 6, 7, 255])).unwrap();
    let melder: salami_dienste::medien::Melder = Arc::new(|_, _| {});
    let ab = salami_core::Abbruch::new();
    let senden = |pfad, ab: &salami_core::Abbruch| {
        a.salami.chat_anhang_senden(
            uuid("Ben"),
            pfad,
            "Mein Bild.png".into(),
            ab.clone(),
            melder.clone(),
        )
    };
    let n = senden(datei.clone(), &ab).await.unwrap();
    let anhang = n.anhang.unwrap();
    assert!(anhang.da && anhang.name == "Mein Bild.png");
    let l = b.salami.chat_lesen(uuid("Anna")).await.unwrap();
    assert!(!l[1].anhang.as_ref().unwrap().da);
    let laden = |id: &str| {
        b.salami
            .chat_anhang_laden(id.into(), ab.clone(), melder.clone())
    };
    let geladen = laden(&anhang.id).await.unwrap();
    assert_eq!(fs::read(&geladen).unwrap(), fs::read(&datei).unwrap());
    assert_eq!(b.salami.anhang(&anhang.id).unwrap().1, "image/png");
    assert_eq!(b.salami.anhang_name(&anhang.id, &geladen), "Mein Bild.png");
    assert_eq!(
        laden(&"0".repeat(32)).await.unwrap_err().code(),
        "gibt_es_nicht"
    );
    fs::write(&datei, "MZ kein Bild").unwrap();
    assert_eq!(
        senden(datei.clone(), &ab).await.unwrap_err().code(),
        "passt_nicht"
    );
    fs::write(&datei, [&cape([1; 4])[..], &vec![0; 10 << 20]].concat()).unwrap();
    assert_eq!(
        senden(datei.clone(), &ab).await.unwrap_err().code(),
        "zu_gross"
    );
    let abgebrochen = salami_core::Abbruch::new();
    abgebrochen.cancel();
    assert_eq!(
        senden(datei, &abgebrochen).await.unwrap_err().code(),
        "abgebrochen"
    );

    // Entfernen gilt für beide.
    b.salami.freund_entfernen(uuid("Anna")).await.unwrap();
    warten("entfernt", || {
        wahr(a.salami.freunde_stand().liste?.freunde.is_empty())
    })
    .await;
    let f = a
        .salami
        .chat_senden(uuid("Ben"), "da?".into())
        .await
        .unwrap_err();
    assert_eq!(f.code(), "nicht_erlaubt");
}

#[tokio::test(flavor = "multi_thread")]
async fn verbindung_reisst_und_kommt_wieder() {
    let p = Pruefstand::neu().await;
    let (a, b) = freunde(&p).await;
    let weg = "/capes/v1/friends/events";
    p.stoeren(json!({ "weg": weg, "status": 503 })).await;
    p.steuern("trennen", json!({ "weg": weg })).await;
    let s = warten("getrennt", || {
        Some(a.salami.freunde_stand()).filter(|s| s.verbindung == Verbindung::Getrennt)
    })
    .await;
    assert!(s.fehler.is_some() && s.naechster_versuch.unwrap() > jetzt() - 1000);
    // Der letzte Stand bleibt sichtbar, ohne zu behaupten, jemand sei online.
    assert_eq!(s.liste.unwrap().freunde[0].status, None);
    b.salami
        .chat_senden(uuid("Anna"), "verpasst".into())
        .await
        .unwrap();
    p.stoeren(json!({})).await;
    a.salami.freunde_verbinden().unwrap();
    verbunden(&a).await;
    a.ereignis("chat_veraltet").await;
    let l = a.salami.freunde_stand().liste.unwrap();
    assert_eq!(l.ungelesen.get(&uuid("Ben")), Some(&1));

    // Wechselt das Konto, gehört nichts davon dem neuen.
    a.wechseln(Some("Cleo")).await;
    assert!(a
        .salami
        .freunde_stand()
        .liste
        .is_none_or(|l| l.ich.name == "Cleo"));
    verbunden(&a).await;
    let l = a.salami.freunde_stand().liste.unwrap();
    assert!(l.ich.name == "Cleo" && l.freunde.is_empty() && l.ungelesen.is_empty());
}

#[tokio::test(flavor = "multi_thread")]
async fn wacklige_verbindung_versucht_es_immer_seltener() {
    let p = Pruefstand::neu().await;
    let (a, b) = freunde(&p).await;
    b.salami.freunde_schalten(false).await.unwrap();
    verbunden(&a).await;
    p.anfragen().await;
    // Jede Verbindung steht kurz und reißt dann ab.
    let ende = std::time::Instant::now() + Duration::from_secs(14);
    let mut versuche = 0;
    while std::time::Instant::now() < ende {
        if a.salami.freunde_stand().verbindung == Verbindung::Verbunden {
            p.steuern("trennen", json!({ "weg": "/capes/v1/friends/events" }))
                .await;
        }
        versuche += zaehlen(&p.anfragen().await, "GET /capes/v1/friends/events");
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    assert!((1..=3).contains(&versuche), "{versuche}");
}

#[tokio::test(flavor = "multi_thread")]
async fn abgewiesenes_bild_geht_nur_einmal_hoch() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    for (n, status) in [(1, 413), (2, 415)] {
        let pfad = l.pfad(&format!("bild{n}.png"));
        fs::write(&pfad, cape([n, n, n, 255])).unwrap();
        let t = std::time::SystemTime::now() - Duration::from_secs(60);
        let datei = fs::File::options().write(true).open(&pfad).unwrap();
        datei.set_modified(t).unwrap();
        let hash = Sha256::digest(fs::read(&pfad).unwrap());
        let hash: String = hash.iter().map(|b| format!("{b:02x}")).collect();
        let weg = format!("/app/v1/sync/screenshots/{hash}");
        p.stoeren(json!({ "weg": weg, "status": status })).await;
        l.umfeld.bilder.lock().unwrap().push(Screenshot {
            pfad,
            profil: "P".into(),
            zeit: jetzt() - 60_000,
            spieler: Some(uuid("Anna")),
        });
    }
    l.salami.starten();
    let k = l.salami.app_koppeln().await.unwrap();
    p.steuern("koppeln", json!({ "code": k.code, "geraet": "Handy" }))
        .await;
    hochgeladen(&p, &l, 2).await;
    for _ in 0..2 {
        l.salami.anstossen();
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
    assert_eq!(zaehlen(&p.anfragen().await, "PUT "), 0);
}

#[tokio::test(flavor = "multi_thread")]
async fn entferntes_konto_laesst_keine_sitzung_zurueck() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    l.salami.freunde_schalten(true).await.unwrap();
    l.salami.starten();
    verbunden(&l).await;
    l.salami.app_koppeln().await.unwrap();
    let anmeldungen = |a: &[String]| {
        zaehlen(a, "POST /app/v1/auth/launcher") + zaehlen(a, "POST /capes/v1/friends/session")
    };
    assert_eq!(anmeldungen(&p.anfragen().await), 2);

    // Ohne Netz: Hier ist trotzdem alles weg.
    l.wechseln(Some("Ben")).await;
    verbunden(&l).await;
    l.konten.setzen(None);
    p.stoeren(json!({ "weg": "/", "status": 503 })).await;
    l.salami.konto_entfernt(uuid("Ben")).await;
    l.salami.konto_entfernt(uuid("Anna")).await;
    tokio::time::sleep(Duration::from_millis(500)).await;
    let a = p.anfragen().await;
    assert_eq!(zaehlen(&a, "DELETE /capes/v1/friends/session"), 2, "{a:?}");
    assert_eq!(zaehlen(&a, "DELETE /app/v1/auth/launcher"), 1, "{a:?}");
    p.stoeren(json!({})).await;

    // Kommt das Konto wieder, meldet es sich neu an, auch nach einem Neustart.
    let l = l.neustart(&p, Some("Anna")).await;
    p.anfragen().await;
    l.salami.starten();
    verbunden(&l).await;
    l.salami.app_geraete().await.unwrap();
    assert_eq!(anmeldungen(&p.anfragen().await), 2);
}

#[tokio::test(flavor = "multi_thread")]
async fn mikrofon_nur_im_anruf() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    l.salami.starten();
    let anruf = "0123456789abcdef";
    assert_eq!(
        l.salami.mikrofon_erlaubt(anruf).unwrap_err().code(),
        "dienst_aus"
    );
    l.salami.freunde_schalten(true).await.unwrap();
    assert_eq!(
        l.salami.mikrofon_erlaubt(anruf).unwrap_err().code(),
        "nicht_erlaubt"
    );
    let t = l.salami.anruf_ticket().await.unwrap();
    assert!(
        t.adresse.starts_with("ws://127.0.0.1:") && t.adresse.ends_with("/capes/v1/friends/call")
    );
    l.salami.mikrofon_erlaubt(anruf).unwrap();
    assert!(l.salami.mikrofon_erlaubt("irgendwas").is_err());
    l.salami.anruf_ablehnen(anruf.into()).await.unwrap();
    l.salami.freunde_schalten(false).await.unwrap();
    assert!(l.salami.mikrofon_erlaubt(anruf).is_err());
}

// ---------------------------------------------------------------- Teilen

#[tokio::test(flavor = "multi_thread")]
async fn teilen_und_einloesen() {
    let p = Pruefstand::neu().await;
    let (a, b) = (
        Launcher::neu(&p, Some("Anna")),
        Launcher::neu(&p, Some("Ben")),
    );
    let profil = json!({ "name": "PvP", "game_version": "1.21.11", "mods": [] });
    let neu = |f| a.salami.teilen_erstellen("PvP".into(), f, profil.clone());
    let c = neu(Freigabe::Alle).await.unwrap();
    assert_eq!(c.code.len(), 9);
    let klein = c.code.to_lowercase().replace('-', " ");
    let g = b.salami.teilen_oeffnen(klein).await.unwrap();
    assert_eq!((g.name.as_str(), g.von.name.as_str()), ("PvP", "Anna"));
    assert_eq!(Value::Object(g.profil), profil);
    let l = a.salami.teilen_liste().await.unwrap();
    assert_eq!(
        (l.codes.len(), l.codes[0].nutzungen, l.hoechstens),
        (1, 1, 20)
    );

    a.salami
        .teilen_aendern(c.code.clone(), Freigabe::Freunde)
        .await
        .unwrap();
    let f = b.salami.teilen_oeffnen(c.code.clone()).await.err().unwrap();
    assert_eq!(f.code(), "nicht_erlaubt");
    let leute = |n: &str| Freigabe::Leute {
        namen: vec![n.into()],
    };
    assert_eq!(
        neu(leute("Fremder")).await.unwrap_err().code(),
        "gibt_es_nicht"
    );
    assert_eq!(
        neu(leute("kein name")).await.unwrap_err().code(),
        "passt_nicht"
    );
    let c2 = a
        .salami
        .teilen_aendern(c.code.clone(), leute("Ben"))
        .await
        .unwrap();
    assert_eq!(c2.leute[0].name, "Ben");
    b.salami.teilen_oeffnen(c.code.clone()).await.unwrap();
    a.salami.teilen_loeschen(c.code.clone()).await.unwrap();
    a.salami.teilen_loeschen(c.code.clone()).await.unwrap();
    for code in [c.code.as_str(), "ZZZZ-ZZZZ", "quatsch"] {
        let f = b.salami.teilen_oeffnen(code.into()).await.err().unwrap();
        assert_eq!(f.code(), "gibt_es_nicht");
    }
    for _ in 0..20 {
        neu(Freigabe::Alle).await.unwrap();
    }
    assert_eq!(neu(Freigabe::Alle).await.unwrap_err().code(), "voll");
}

// ---------------------------------------------------------------- App und Quests

#[tokio::test(flavor = "multi_thread")]
async fn spielzeit_uebersteht_ausfall_und_neustart() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    l.salami.quests_schalten(true).await.unwrap();
    p.stoeren(json!({ "weg": "/app", "trennen": true })).await;
    l.salami.starten();
    // Zeit von vor dem Einschalten zählt nicht.
    let mut s = sitzung("Anna", 60);
    s.ende += 360_000;
    l.salami.gespielt(s.clone()).unwrap();
    // Ein anderer Spieler auf demselben Rechner hat nichts eingeschaltet.
    l.salami.gespielt(sitzung("Ben", 60)).unwrap();
    l.salami.anstossen();
    warten("Halt", || {
        wahr(l.salami.app_stand().abgleich.halt == Some(Halt::DienstWeg))
    })
    .await;
    let l = l.neustart(&p, Some("Anna")).await;
    assert_eq!(l.salami.app_stand().lage, Lage::NurQuests);
    assert_eq!(l.salami.app_stand().abgleich.sitzungen_offen, 1);
    p.stoeren(json!({})).await;
    // Kommt die Antwort nicht mehr an, wird noch einmal gemeldet; gezählt wird einmal.
    p.stoeren(json!({ "weg": "/app/v1/sync/sessions", "trennen": true, "mal": 1 }))
        .await;
    l.salami.starten();
    l.salami.anstossen();
    tokio::time::sleep(Duration::from_secs(1)).await;
    l.salami.anstossen();
    warten("gemeldet", || {
        wahr(l.salami.app_stand().abgleich.sitzungen_offen == 0)
    })
    .await;
    let Queststand::An { quests, .. } = l.salami.quests_lesen(true).await.unwrap() else {
        panic!("Quests aus");
    };
    let q = quests.liste.iter().find(|q| q.id == "d-play5").unwrap();
    assert!(
        q.fortschritt <= 1,
        "Zeit von vor dem Einschalten mitgezählt: {q:?}"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn faule_spielzeit_haelt_die_uebrige_nicht_auf() {
    let p = Pruefstand::neu().await;
    let ordner = std::sync::Arc::new(tempfile::tempdir().unwrap());
    let ab = jetzt() - 3_600_000;
    let mut l: Vec<Value> = (0..9u128)
        .map(|n| {
            let s = sitzung("Anna", 1);
            json!({ "id": Uuid::from_u128(n + 1), "spieler": s.spieler, "start": ab + n as i64 * 60_000,
                "ende": ab + n as i64 * 60_000 + 30_000, "profil": "PvP", "minecraft": "1.21.11" })
        })
        .collect();
    // Eine lehnt der Server ab (Jahr 0 und davor versteht er nicht), eine liegt in der Zukunft.
    l[4]["start"] = json!(-99_999_999_999_999i64);
    l[7]["start"] = json!(jetzt() + 86_400_000);
    l[7]["ende"] = json!(jetzt() + 86_460_000);
    fs::create_dir_all(ordner.path().join("salami_dienste")).unwrap();
    let datei = ordner.path().join("salami_dienste/spielzeit.json");
    fs::write(&datei, json!({ "sitzungen": l }).to_string()).unwrap();
    let l = Launcher::mit(p.adressen(), ordner, Some("Anna"));
    l.salami.quests_schalten(true).await.unwrap();
    // Auch das laufende Spiel begann nach der falschen Uhr in der Zukunft.
    let mut laeuft = sitzung("Anna", 1);
    laeuft.start = jetzt() + 86_400_000;
    laeuft.ende = laeuft.start + 1;
    l.umfeld.laufende.lock().unwrap().push(laeuft);
    l.salami.starten();
    warten("alles Gute gemeldet", || {
        let a = l.salami.app_stand().abgleich;
        wahr(a.sitzungen_offen == 0 && a.zuletzt.is_some() && a.halt.is_none())
    })
    .await;
    let da: Value = serde_json::from_slice(&fs::read(&datei).unwrap()).unwrap();
    let da = da["sitzungen"].as_array().unwrap();
    let rest: Vec<_> = da.iter().map(|s| s["id"].clone()).collect();
    assert_eq!(rest, [json!(Uuid::from_u128(5)), json!(Uuid::from_u128(8))]);
    // Die abgewiesene kommt in diesem Lauf nicht noch einmal.
    p.anfragen().await;
    l.salami.anstossen();
    tokio::time::sleep(Duration::from_secs(1)).await;
    assert_eq!(
        zaehlen(&p.anfragen().await, "POST /app/v1/sync/sessions"),
        0
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn quest_abholen() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    l.salami.quests_schalten(true).await.unwrap();
    // Als wäre es schon vor einer Stunde eingeschaltet worden
    let datei = l.pfad("salami_dienste/stand.json");
    let mut v: Value = serde_json::from_slice(&fs::read(&datei).unwrap()).unwrap();
    v["spieler"][uuid("Anna").to_string()]["quests_seit"] = json!(jetzt() - 3_600_000);
    fs::write(&datei, v.to_string()).unwrap();
    let l = l.neustart(&p, Some("Anna")).await;

    let f = l.salami.quest_abholen("d-play5".into()).await.unwrap_err();
    assert_eq!(f.code(), "nicht_erlaubt");
    // Vielleicht ist es gerade kurz nach Mitternacht; „heute“ gilt in Berlin.
    l.salami.gespielt(sitzung("Anna", 20)).unwrap();
    let r = l.salami.quest_abholen("d-play5".into()).await;
    let Queststand::An { quests, .. } = r.unwrap() else {
        panic!("Quests aus");
    };
    assert_eq!(quests.punkte, 10);
    let f = l.salami.quest_abholen("d-play5".into()).await.unwrap_err();
    assert_eq!(f.code(), "schon_erledigt");
    let f = l
        .salami
        .quest_abholen("gibtesnicht".into())
        .await
        .unwrap_err();
    assert_eq!(f.code(), "gibt_es_nicht");
    l.salami.quests_schalten(false).await.unwrap();
    assert!(matches!(
        l.salami.quests_lesen(true).await.unwrap(),
        Queststand::Aus
    ));
}

#[tokio::test(flavor = "multi_thread")]
async fn punkte_shop() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    let kaufen = |teil: &str, id: &str, preis| {
        let (s, teil, id) = (l.salami.clone(), teil.to_owned(), id.to_owned());
        async move { s.shopteil_kaufen(teil, id, preis).await }
    };
    let teil = l.salami.katalog_lesen(false).shop[0].clone();
    let (art, id, preis) = (teil.art.as_str(), teil.id.as_str(), teil.price);
    let code = |r: Result<Queststand, salami_dienste::Fehler>| r.unwrap_err().code();
    assert_eq!(code(kaufen(art, id, preis).await), "dienst_aus");
    l.salami.quests_schalten(true).await.unwrap();
    assert_eq!(code(kaufen(art, id, preis).await), "nicht_erlaubt");
    assert_eq!(code(kaufen(art, "../x", preis).await), "gibt_es_nicht");

    let geschenk = json!({ "uuid": uuid("Anna"), "punkte": preis + 5 });
    p.steuern("punkte", geschenk).await;
    // Zu einem anderen Preis als dem gezeigten wird nichts gekauft.
    assert_eq!(code(kaufen(art, id, preis - 1).await), "nicht_erlaubt");
    let Queststand::An { quests, .. } = kaufen(art, id, preis).await.unwrap() else {
        panic!("Quests aus");
    };
    assert_eq!((quests.punkte, quests.guthaben), (preis + 5, 5));
    assert_eq!(quests.gekauft, std::slice::from_ref(&teil.reward));
    warten("Belohnung", || {
        wahr(
            l.salami
                .belohnungen_lesen(false)
                .rewards
                .contains(&teil.reward),
        )
    })
    .await;
    assert_eq!(code(kaufen(art, id, preis).await), "schon_erledigt");
}

#[tokio::test(flavor = "multi_thread")]
async fn koppeln_hochladen_trennen_loeschen() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, Some("Anna"));
    let bild = |n: u8| {
        let pfad = l.pfad(&format!("bild{n} ö.png"));
        fs::write(&pfad, cape([n, n, n, 255])).unwrap();
        let datei = fs::File::options().write(true).open(&pfad).unwrap();
        let t = std::time::SystemTime::now() - Duration::from_secs(60);
        datei.set_modified(t).unwrap();
        l.umfeld.bilder.lock().unwrap().push(Screenshot {
            pfad,
            profil: "Größe 1".into(),
            zeit: jetzt() - 60_000,
            spieler: Some(uuid("Anna")),
        });
    };
    bild(1);
    bild(2);
    l.salami.quests_schalten(true).await.unwrap();
    l.salami.starten();
    let k = l.salami.app_koppeln().await.unwrap();
    assert_eq!(k.adresse, format!("salami://pair?code={}", k.code));
    p.anfragen().await;
    p.steuern(
        "koppeln",
        json!({ "code": k.code, "geraet": "Annas Handy" }),
    )
    .await;
    let g = l.ereignis("app_gekoppelt").await;
    assert_eq!(g["name"], "Annas Handy");
    hochgeladen(&p, &l, 2).await;
    // Screenshots zählen für Quests, also steht der neue Stand gleich da.
    let mut fertig = false;
    for _ in 0..50 {
        if let Queststand::An { quests, .. } = l.salami.quests_lesen(false).await.unwrap() {
            fertig = quests
                .liste
                .iter()
                .any(|q| q.id == "a-shot1" && q.geschafft);
        }
        if fertig {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    assert!(fertig);

    // Während ein Spiel startet, geht nichts hinaus.
    l.umfeld.startet.store(true, Ordering::SeqCst);
    bild(3);
    l.salami.anstossen();
    warten("Halt", || {
        wahr(l.salami.app_stand().abgleich.halt == Some(Halt::SpielStartet))
    })
    .await;
    tokio::time::sleep(Duration::from_millis(500)).await;
    assert_eq!(zaehlen(&p.anfragen().await, "PUT "), 0);
    l.umfeld.startet.store(false, Ordering::SeqCst);
    hochgeladen(&p, &l, 1).await;

    // Schalter aus: keine Bilder. Speicher voll: bis zum Neustart Ruhe.
    l.umfeld.abgleich.store(false, Ordering::SeqCst);
    bild(4);
    l.salami.anstossen();
    tokio::time::sleep(Duration::from_secs(1)).await;
    let a = p.anfragen().await;
    assert_eq!(
        zaehlen(&a, "PUT ") + zaehlen(&a, "POST /app/v1/sync"),
        0,
        "{a:?}"
    );
    l.umfeld.abgleich.store(true, Ordering::SeqCst);
    p.stoeren(json!({ "weg": "/app/v1/sync/screenshots/", "status": 507 }))
        .await;
    l.salami.anstossen();
    warten("voll", || {
        wahr(l.salami.app_stand().abgleich.halt == Some(Halt::Voll))
    })
    .await;
    p.stoeren(json!({})).await;
    p.anfragen().await;
    l.salami.anstossen();
    tokio::time::sleep(Duration::from_secs(1)).await;
    assert_eq!(zaehlen(&p.anfragen().await, "PUT "), 0);

    // Bilder von Anna gehen nicht zu Ben, der am selben Rechner spielt. Eins ist von ihm, eins ist unklar.
    bild(5);
    bild(6);
    {
        let mut b = l.umfeld.bilder.lock().unwrap();
        let n = b.len();
        (b[n - 2].spieler, b[n - 1].spieler) = (Some(uuid("Ben")), None);
    }
    l.wechseln(Some("Ben")).await;
    let k = l.salami.app_koppeln().await.unwrap();
    p.steuern("koppeln", json!({ "code": k.code, "geraet": "Bens Handy" }))
        .await;
    hochgeladen(&p, &l, 1).await;

    let geraete = l.salami.app_geraete().await.unwrap();
    assert_eq!(geraete.len(), 1);
    l.salami
        .app_geraet_trennen(geraete[0].id.clone())
        .await
        .unwrap();
    assert_eq!(l.salami.app_stand().lage, Lage::Aus);

    l.wechseln(Some("Anna")).await;
    l.salami.quests_schalten(true).await.unwrap();
    p.stoeren(json!({ "weg": "/app/v1/account", "status": 503 }))
        .await;
    p.anfragen().await;
    let f = l.salami.app_alles_loeschen().await.unwrap_err();
    assert_eq!(f.code(), "dienst_weg");
    // Ob es geklappt hat, weiß niemand: aus und aus bleibt es, auch wenn jemand nach den Geräten fragt.
    let aus = |l: &Launcher, offen: bool| {
        let s = l.salami.app_stand();
        assert_eq!((s.lage, s.loeschen_offen), (Lage::Aus, offen));
    };
    aus(&l, true);
    assert!(l.salami.app_geraete().await.is_err());
    bild(7);
    l.salami.anstossen();
    l.salami.clips_anstossen();
    tokio::time::sleep(Duration::from_secs(1)).await;
    aus(&l, true);
    let a = p.anfragen().await;
    let andere = a.iter().filter(|a| a.contains(" /app/"));
    let andere = andere.filter(|a| *a != "DELETE /app/v1/account");
    assert_eq!(andere.count(), 0, "{a:?}");
    // Auch nach einem Neustart wird es von selbst nachgeholt.
    let l = l.neustart(&p, Some("Anna")).await;
    aus(&l, true);
    p.stoeren(json!({})).await;
    l.salami.starten();
    warten("gelöscht", || wahr(!l.salami.app_stand().loeschen_offen)).await;
    aus(&l, false);
    assert_eq!(zaehlen(&p.anfragen().await, "DELETE /app/v1/account"), 1);
    p.anfragen().await;
    l.salami.anstossen();
    tokio::time::sleep(Duration::from_secs(1)).await;
    let a = p.anfragen().await;
    assert!(!a.iter().any(|a| a.contains(" /app")), "{a:?}");
}

#[tokio::test(flavor = "multi_thread")]
async fn online_zahl_und_abmelden() {
    let p = Pruefstand::neu().await;
    let l = Launcher::neu(&p, None);
    assert_eq!(l.salami.online_zahl(), None);
    l.salami.starten();
    assert_eq!(l.ereignis("online_zahl").await, json!(1));
    l.salami.beenden().await;
    assert_eq!(zaehlen(&p.anfragen().await, "POST /v1/leave"), 1);
}

#[test]
fn codes_wie_im_vertrag() {
    let ts = fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../ui/src/bruecke/dienste.ts"
    ))
    .unwrap();
    for c in [
        Code::DienstAus,
        Code::DienstWeg,
        Code::ZuVieleAnfragen,
        Code::Voll,
        Code::NichtErlaubt,
        Code::GibtEsNicht,
        Code::SchonErledigt,
        Code::ZuGross,
        Code::PasstNicht,
    ] {
        assert!(ts.contains(&format!("| '{}'", c.name())), "{}", c.name());
    }
}
