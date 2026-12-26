mod hilfe;
use hilfe::*;
use salami_auth::*;
use serde_json::json;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[test]
fn ganzer_ablauf_ueber_ipv4_und_ipv6() {
    for v6 in [false, true] {
        let (o, n) = (Ordner::neu(), Nachbau::neu());
        let v = verwaltung(&o, &n);
        let (ergebnis, seite) = anmelden_mit(&v, &n, move |a| {
            assert_eq!(a.felder["client_id"], CLIENT_ID);
            assert_eq!(a.felder["response_type"], "code");
            assert_eq!(a.felder["code_challenge_method"], "S256");
            assert_eq!(a.felder["scope"], "XboxLive.signin offline_access");
            assert_eq!(
                a.felder["redirect_uri"],
                format!("http://localhost:{}", a.port)
            );
            assert!(a.state.len() >= 43);
            let ziel = if v6 { "[::1]" } else { "127.0.0.1" };
            abrufen(
                &format!("{ziel}:{}", a.port),
                &format!("/?code=CODE-geheim&state={}", a.state),
                &format!("localhost:{}", a.port),
            )
        });
        let konto = ergebnis.unwrap();
        assert_eq!((konto.id, konto.name.as_str()), (id(ID), "Testspieler"));
        assert!(konto.aktiv);
        let seite = seite.unwrap();
        assert!(seite.contains("Angemeldet") && seite.contains("no-store"));
        ohne_geheimnisse(&seite);

        // Anfragen wie in der Doku beschrieben
        n.letzte("/token", |a| {
            assert_eq!(feld(&a.inhalt, "code").unwrap(), "CODE-geheim");
            assert!(feld(&a.inhalt, "redirect_uri")
                .unwrap()
                .starts_with("http://localhost:"));
            assert!(feld(&a.inhalt, "client_secret").is_none());
        });
        n.letzte("/xbox", |a| {
            assert!(a.inhalt.contains("\"d=MSZUGRIFF-geheim\""))
        });
        n.letzte("/xsts", |a| {
            assert!(a.inhalt.contains("rp://api.minecraftservices.com/"));
            assert!(a.inhalt.contains("[\"XBL-geheim\"]"));
        });
        n.letzte("/minecraft", |a| {
            assert!(a.inhalt.contains("XBL3.0 x=UHS-geheim;XSTS-geheim"))
        });
        for pfad in ["/besitz", "/profil"] {
            n.letzte(pfad, |a| {
                assert!(a.kopf.to_lowercase().contains("bearer mctoken-geheim-1"))
            });
        }

        // Nach außen nur Kennung, Name, aktiv, Ablauf
        let sicht = serde_json::to_value(v.konten().unwrap()).unwrap();
        let felder: Vec<&String> = sicht[0].as_object().unwrap().keys().collect();
        assert_eq!(felder.len(), 4);
        ohne_geheimnisse(&sicht.to_string());
        let start = v.spielstart(None, &Abbruch::neu()).unwrap();
        assert_eq!(start.token.offenlegen(), "MCTOKEN-geheim-1");
        assert!(start.hinweis.is_none());
        ohne_geheimnisse(&format!("{start:?}"));
        assert_eq!(n.anzahl("/token"), 1, "frisches Token wird nicht erneuert");
    }
}

#[test]
fn falsche_rueckrufe_stoeren_die_echte_antwort_nicht() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let v = verwaltung(&o, &n);
    let (ergebnis, seiten) = anmelden_mit(&v, &n, |a| {
        let ziel = format!("127.0.0.1:{}", a.port);
        let host = format!("localhost:{}", a.port);
        let echt = format!("/?code=CODE-geheim&state={}", a.state);
        // Leere Verbindung wie bei Browsern, die auf Vorrat verbinden
        let _leer = std::net::TcpStream::connect(&ziel).unwrap();
        let seiten = [
            abrufen(&ziel, "/?code=FREMD&state=falsch", &host),
            abrufen(&ziel, "/?code=FREMD", &host),
            abrufen(&ziel, "/?error=access_denied&state=falsch", &host),
            abrufen(&ziel, "/favicon.ico", &host),
            abrufen(&ziel, &echt, "boese.example"),
        ];
        (seiten, abrufen(&ziel, &echt, &host))
    });
    ergebnis.unwrap();
    let (falsch, richtig) = seiten.unwrap();
    for s in &falsch[..3] {
        assert!(s.starts_with("HTTP/1.1 400") && s.contains("gehört nicht"));
    }
    for s in &falsch[3..] {
        assert!(s.starts_with("HTTP/1.1 404"));
    }
    assert!(richtig.contains("Angemeldet"));
    assert_eq!(n.anzahl("/token"), 1);
}

#[test]
fn ablehnung_und_falsche_app_im_browser() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let v = verwaltung(&o, &n);
    for (fehler, code) in [
        ("access_denied", "im_browser_abgelehnt"),
        ("unauthorized_client", "app_falsch_eingerichtet"),
        ("server_error", "dienst_gestoert"),
        ("<script>MCTOKEN-geheim", "app_falsch_eingerichtet"),
    ] {
        let (e, seite) = anmelden_mit(&v, &n, move |a| {
            abrufen(
                &format!("127.0.0.1:{}", a.port),
                &format!(
                    "/?error={fehler}&error_description=XBL-geheim&state={}",
                    a.state
                ),
                &format!("localhost:{}", a.port),
            )
        });
        let e = e.unwrap_err();
        assert_eq!(e.code(), code);
        let seite = seite.unwrap();
        assert!(seite.contains("nicht geklappt") && !seite.contains("<script>"));
        ohne_geheimnisse(&format!("{seite}{e}{e:?}"));
    }
    assert!(v.konten().unwrap().is_empty());
}

#[test]
fn abbruch_ablauf_und_kein_browser() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let mut e = n.einstellungen();
    e.ablauf = Duration::from_millis(300);
    let v = Kontenverwaltung::neu(&o.0, Box::new(Offen), e);
    let schritte = Mutex::new(Vec::new());
    let auftrag = |abbruch: &Abbruch| {
        v.anmelden(&Anmeldeauftrag {
            sprache: Sprache::Englisch,
            browser: &|_| Err(std::io::ErrorKind::NotFound.into()),
            abbruch: abbruch.clone(),
            fortschritt: &|s| schritte.lock().unwrap().push(s),
        })
    };
    assert_eq!(auftrag(&Abbruch::neu()), Err(Fehler::Abgelaufen));
    assert!(matches!(
        &schritte.lock().unwrap()[0],
        Schritt::BrowserFehlgeschlagen { adresse } if adresse.contains("code_challenge=")
    ));
    let abbruch = Abbruch::neu();
    abbruch.abbrechen();
    assert_eq!(auftrag(&abbruch), Err(Fehler::Abgebrochen));
}

#[test]
fn abbruch_wirkt_auch_waehrend_einer_haengenden_anfrage() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    n.setze("/xbox", Antwort::Warten(Duration::from_secs(30)));
    let mut e = n.einstellungen();
    e.zeiten = Zeiten::default();
    let v = Kontenverwaltung::neu(&o.0, Box::new(Offen), e);
    let abbruch = Abbruch::neu();
    let (n2, ab2) = (n.clone(), abbruch.clone());
    let zeit = Arc::new(Mutex::new(None));
    let z2 = zeit.clone();
    std::thread::spawn(move || {
        while n2.anzahl("/xbox") == 0 {
            std::thread::sleep(Duration::from_millis(10));
        }
        *z2.lock().unwrap() = Some(Instant::now());
        ab2.abbrechen();
    });
    let n3 = n.clone();
    let ergebnis = v.anmelden(&Anmeldeauftrag {
        sprache: Sprache::Deutsch,
        browser: &move |adresse| {
            let a = browseranfrage(adresse);
            n3.merke_probe(a.felder["code_challenge"].clone());
            std::thread::spawn(move || zustimmen(a));
            Ok(())
        },
        abbruch,
        fortschritt: &|_| {},
    });
    assert_eq!(ergebnis, Err(Fehler::Abgebrochen));
    assert!(zeit.lock().unwrap().unwrap().elapsed() < Duration::from_secs(3));
}

#[test]
fn ohne_client_id_klare_meldung_und_kein_browser() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    for kennung in [None, Some(""), Some("keine-guid")] {
        let mut e = n.einstellungen();
        e.client_id = kennung.map(str::to_owned);
        let v = Kontenverwaltung::neu(&o.0, Box::new(Offen), e);
        let r = v.anmelden(&Anmeldeauftrag {
            sprache: Sprache::Deutsch,
            browser: &|_| panic!("Browser darf nicht aufgehen"),
            abbruch: Abbruch::neu(),
            fortschritt: &|_| {},
        });
        assert_eq!(r, Err(Fehler::KeineClientId));
    }
    assert!(Fehler::KeineClientId
        .text(Sprache::Deutsch)
        .contains("Client-ID"));
}

#[test]
fn jede_ablehnung_hat_ihren_klartext() {
    let xerr = |x: u64| {
        Antwort::Json(
            401,
            json!({"XErr": x, "Message": "XBL-geheim", "Redirect": "https://boese.example"}),
        )
    };
    let app = json!({"errorMessage": "Invalid app registration, see https://aka.ms/AppRegInfo for more information"});
    let ms = |e: &str| {
        Antwort::Json(
            400,
            json!({"error": e, "error_description": "MSZUGRIFF-geheim"}),
        )
    };
    let faelle = [
        ("/xsts", xerr(2148916227), "xbox_gesperrt", "gesperrt"),
        ("/xsts", xerr(2148916233), "kein_xbox_profil", "Xbox-Profil"),
        ("/xsts", xerr(2148916235), "land_nicht_unterstuetzt", "Land"),
        (
            "/xsts",
            xerr(2148916236),
            "altersnachweis_noetig",
            "Altersnachweis",
        ),
        ("/xsts", xerr(2148916238), "kinderkonto", "Elternteil"),
        ("/xsts", xerr(4711), "xbox_abgelehnt", "4711"),
        (
            "/minecraft",
            Antwort::Json(403, app),
            "app_nicht_freigeschaltet",
            "freigeschaltet",
        ),
        (
            "/besitz",
            besitz_antwort(&[]),
            "kein_minecraft",
            "kein Minecraft",
        ),
        (
            "/besitz",
            besitz_antwort(&["product_minecraft_bedrock", "game_minecraft_bedrock"]),
            "nur_bedrock",
            "Java-Edition",
        ),
        (
            "/profil",
            Antwort::Json(404, json!({"error": "NOT_FOUND"})),
            "kein_spielername",
            "Spielernamen",
        ),
        (
            "/token",
            ms("invalid_grant"),
            "code_verfallen",
            "noch einmal",
        ),
        (
            "/token",
            ms("unauthorized_client"),
            "app_falsch_eingerichtet",
            "unauthorized_client",
        ),
        (
            "/xbox",
            Antwort::Roh(400, "", ""),
            "unerwartete_antwort",
            "400",
        ),
        (
            "/profil",
            profil_antwort(ID, "zwei namen"),
            "unerwartete_antwort",
            "200",
        ),
    ];
    for (pfad, antwort, code, wort) in faelle {
        let (o, n) = (Ordner::neu(), Nachbau::neu());
        n.setze(pfad, antwort);
        let v = verwaltung(&o, &n);
        let (e, seite) = anmelden_mit(&v, &n, zustimmen);
        let e = e.unwrap_err();
        assert_eq!(e.code(), code);
        assert!(e.to_string().contains(wort), "{e}");
        assert!(!e.text(Sprache::Englisch).is_empty());
        let seite = seite.unwrap();
        assert!(seite.contains(wort), "{seite}");
        ohne_geheimnisse(&format!("{seite}{e}{e:?}"));
        assert!(v.konten().unwrap().is_empty());
        assert_eq!(n.anzahl(pfad), 1, "Ablehnungen werden nicht wiederholt");
    }
}

#[test]
fn game_pass_zaehlt_als_java() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    n.setze("/besitz", besitz_antwort(&["product_game_pass_pc"]));
    anmelden(&verwaltung(&o, &n), &n).unwrap();
}

#[test]
fn gesperrte_adressen_und_andere_netzfehler() {
    let filterseite = "<html>Diese Seite ist gesperrt</html>";
    let html = "Content-Type: text/html\r\n";
    let gesperrt = [
        Antwort::Roh(200, html, filterseite),
        Antwort::Roh(403, html, filterseite),
        Antwort::Roh(302, "Location: http://127.0.0.1:1/anmelden\r\n", ""),
        Antwort::Roh(511, html, filterseite),
    ];
    let netz = |grund| Fehler::Netz {
        adresse: "127.0.0.1".into(),
        grund,
    };
    for antwort in gesperrt {
        let (o, n) = (Ordner::neu(), Nachbau::neu());
        n.setze("/xbox", antwort);
        let e = anmelden(&verwaltung(&o, &n), &n).unwrap_err();
        assert_eq!(e, netz(Netzgrund::Gesperrt));
        assert!(e.to_string().contains("127.0.0.1") && e.to_string().contains("Schulen"));
        assert_eq!(n.anzahl("/xbox"), 1);
    }

    // hängt
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    n.setze("/xsts", Antwort::Warten(Duration::from_secs(60)));
    let start = Instant::now();
    let e = anmelden(&verwaltung_knapp(&o, &n), &n).unwrap_err();
    assert_eq!(e, netz(Netzgrund::Zeitueberschreitung));
    assert!(start.elapsed() < Duration::from_secs(20));

    // eine Adresse abgelehnt, der Rest geht: nicht „offline“
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    // Windows klopft an einem toten Port mehrmals an, die knappe Frist reicht dafür nicht.
    let mut e = n.einstellungen();
    e.adressen.xbox = toter_port();
    let v = Kontenverwaltung::neu(&o.0, Box::new(Offen), e);
    assert_eq!(anmelden(&v, &n).unwrap_err(), netz(Netzgrund::Abgelehnt));
}

#[test]
#[allow(deprecated)] // ring reicht für den Testserver
fn fremdes_zertifikat() {
    // Selbst ausgestellt, wie bei einem Filter, der die Verbindung aufbricht
    let zert = rcgen::generate_simple_self_signed(vec!["127.0.0.1".into()]).unwrap();
    let schluessel =
        rustls::pki_types::PrivateKeyDer::Pkcs8(zert.signing_key.serialize_der().into());
    let konfig = Arc::new(
        rustls::ServerConfig::builder_with_provider(
            rustls::crypto::ring::default_provider().into(),
        )
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_no_client_auth()
        .with_single_cert(vec![zert.cert.der().clone()], schluessel)
        .unwrap(),
    );
    let horcher = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = horcher.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for mut s in horcher.incoming().flatten() {
            let mut v = rustls::ServerConnection::new(konfig.clone()).unwrap();
            while v.is_handshaking() && v.complete_io(&mut s).is_ok() {}
        }
    });
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let mut e = n.einstellungen();
    e.adressen.xbox = url::Url::parse(&format!("https://127.0.0.1:{port}")).unwrap();
    let v = Kontenverwaltung::neu(&o.0, Box::new(Offen), e);
    let f = anmelden(&v, &n).unwrap_err();
    assert_eq!(f.code(), "netz_zertifikat", "{f:?}");
}

#[test]
fn kurze_aussetzer_werden_wiederholt() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let html = "Content-Type: text/html\r\n";
    n.zuerst(
        "/xbox",
        vec![
            Antwort::Roh(503, html, "<html>"),
            Antwort::Json(500, json!({})),
        ],
    );
    n.zuerst(
        "/minecraft",
        vec![Antwort::Roh(429, "Retry-After: 0\r\n", "")],
    );
    anmelden(&verwaltung(&o, &n), &n).unwrap();
    assert_eq!((n.anzahl("/xbox"), n.anzahl("/minecraft")), (3, 2));

    // dauerhaft: begrenzt
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    n.setze("/minecraft", Antwort::Roh(429, "Retry-After: 3600\r\n", ""));
    let e = anmelden(&verwaltung(&o, &n), &n).unwrap_err();
    assert_eq!((e, n.anzahl("/minecraft")), (Fehler::ZuVieleAnfragen, 1));
    let start = Instant::now();
    n.setze("/minecraft", Antwort::Json(502, json!({})));
    let e = anmelden(&verwaltung_knapp(&o, &n), &n).unwrap_err();
    assert_eq!(e.code(), "dienst_gestoert");
    assert!(start.elapsed() < Duration::from_secs(20));
}

#[test]
#[should_panic(expected = "https")]
fn token_gehen_nie_unverschluesselt_ins_netz() {
    let n = Nachbau::neu();
    let mut e = n.einstellungen();
    e.adressen.xbox = "http://user.auth.xboxlive.example/".parse().unwrap();
    Kontenverwaltung::neu(std::env::temp_dir(), Box::new(Offen), e);
}
