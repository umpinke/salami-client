mod hilfe;
use base64::{engine::general_purpose::STANDARD, Engine};
use hilfe::*;
use salami_auth::*;
use serde_json::json;
use std::fs;
use std::sync::{Arc, Mutex};
use std::time::Duration;

const ZWEI: &str = "22222222-bbbb-cccc-dddd-eeeeeeeeeeee";

fn ab() -> Abbruch {
    Abbruch::neu()
}

/// Verwaltung mit einem Konto, dessen Minecraft-Token noch `dauer` Sekunden gilt.
fn mit_konto(o: &Ordner, n: &Nachbau, dauer: i64) -> Kontenverwaltung {
    let v = verwaltung(o, n);
    n.setze("/minecraft", mc_antwort("MCTOKEN-geheim-1", dauer));
    anmelden(&v, n).unwrap();
    n.setze("/minecraft", mc_antwort("MCTOKEN-geheim-2", TAG));
    n.setze("/token", token_antwort("ERNEUERUNG-geheim-2"));
    v
}

fn inhalt(o: &Ordner) -> String {
    fs::read_to_string(o.datei()).unwrap()
}

#[test]
fn stilles_erneuern_deutlich_vor_ablauf() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let v = mit_konto(&o, &n, TAG / 2 - 60);
    n.setze("/profil", profil_antwort(ID, "NeuerName"));
    assert_eq!(v.vorsorglich_erneuern(&ab()).unwrap(), vec![]);
    n.letzte("/token", |a| {
        assert_eq!(feld(&a.inhalt, "grant_type").unwrap(), "refresh_token");
        assert_eq!(
            feld(&a.inhalt, "refresh_token").unwrap(),
            "ERNEUERUNG-geheim-1"
        );
    });
    let s = v.spielstart(None, &ab()).unwrap();
    assert_eq!(
        (s.token.offenlegen(), s.name.as_str()),
        ("MCTOKEN-geheim-2", "NeuerName")
    );
    assert!(inhalt(&o).contains("ERNEUERUNG-geheim-2"));
    assert_eq!(n.anzahl("/token"), 2, "danach nichts mehr zu erneuern");
}

#[test]
fn gleichzeitig_nur_ein_erneuern() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let v = Arc::new(mit_konto(&o, &n, 100));
    let faeden: Vec<_> = (0..6)
        .map(|_| {
            let v = v.clone();
            std::thread::spawn(move || v.spielstart(None, &ab()).unwrap().hinweis)
        })
        .collect();
    for f in faeden {
        assert_eq!(f.join().unwrap(), None);
    }
    assert_eq!(n.anzahl("/token"), 2);
}

#[test]
fn stoerung_behaelt_konto_und_startet_mit_gespeichertem() {
    // auch mit abgelaufenem Token
    for dauer in [3600, 0] {
        for antwort in [
            Antwort::Json(503, json!({})),
            Antwort::Roh(200, "", "<html>WLAN-Anmeldung</html>"),
            Antwort::Roh(429, "Retry-After: 99\r\n", ""),
            Antwort::Json(400, json!({"error": "temporarily_unavailable"})),
            Antwort::Json(418, json!({})),
        ] {
            let (o, n) = (Ordner::neu(), Nachbau::neu());
            mit_konto(&o, &n, dauer);
            let v = verwaltung_knapp(&o, &n);
            n.setze("/token", antwort);
            let s = v.spielstart(None, &ab()).unwrap();
            assert_eq!(s.token.offenlegen(), "MCTOKEN-geheim-1");
            let h = s.hinweis.unwrap();
            assert!(h.voruebergehend() && h != Fehler::Offline);
            assert!(!v.neuanmeldung_noetig(id(ID)).unwrap());
        }
    }
}

#[test]
fn wirklich_offline() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    mit_konto(&o, &n, 0);
    let mut e = n.knapp();
    let tot = toter_port();
    e.adressen = Adressen {
        anmeldeseite: tot.clone(),
        token: tot.clone(),
        xbox: tot.clone(),
        xsts: tot.clone(),
        minecraft: tot.clone(),
        besitz: tot.clone(),
        profil: tot.clone(),
        proben: vec![tot],
    };
    let v = Kontenverwaltung::neu(&o.0, Box::new(Offen), e);
    let s = v.spielstart(None, &ab()).unwrap();
    assert_eq!(s.hinweis, Some(Fehler::Offline));
    assert_eq!(v.konten().unwrap().len(), 1);
}

#[test]
fn nur_echte_ablehnung_verlangt_neuanmeldung() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let v = mit_konto(&o, &n, 3600);
    n.setze(
        "/token",
        Antwort::Json(400, json!({"error": "invalid_grant"})),
    );
    // Token gilt noch: starten, aber Bescheid sagen
    let s = v.spielstart(None, &ab()).unwrap();
    assert_eq!(s.hinweis, Some(Fehler::NeuanmeldungNoetig));
    assert!(v.neuanmeldung_noetig(id(ID)).unwrap());
    // kein zweiter vergeblicher Versuch
    let _ = v.spielstart(None, &ab());
    assert_eq!(n.anzahl("/token"), 2);

    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let v = mit_konto(&o, &n, 0);
    n.setze(
        "/token",
        Antwort::Json(400, json!({"error": "invalid_grant"})),
    );
    assert_eq!(
        v.spielstart(None, &ab()).unwrap_err(),
        Fehler::NeuanmeldungNoetig
    );
    assert_eq!(v.konten().unwrap().len(), 1, "Konto bleibt in der Liste");
}

#[test]
fn neues_erneuerungstoken_ueberlebt_spaetere_fehler() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    mit_konto(&o, &n, 0);
    let v = verwaltung_knapp(&o, &n);
    n.setze("/xsts", Antwort::Json(503, json!({})));
    assert!(v.spielstart(None, &ab()).unwrap().hinweis.is_some());
    assert!(inhalt(&o).contains("ERNEUERUNG-geheim-2"));
    assert!(!inhalt(&o).contains("ERNEUERUNG-geheim-1"));
}

#[test]
fn verlorener_besitz_und_andere_client_id() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let v = mit_konto(&o, &n, 3600);
    n.setze("/besitz", besitz_antwort(&[]));
    assert_eq!(
        v.spielstart(None, &ab()).unwrap_err(),
        Fehler::KeinMinecraft
    );

    let (o, n) = (Ordner::neu(), Nachbau::neu());
    mit_konto(&o, &n, 0);
    let mut e = n.einstellungen();
    e.client_id = Some("99999999-2222-3333-4444-555555555555".into());
    let v = Kontenverwaltung::neu(&o.0, Box::new(Offen), e);
    assert_eq!(
        v.spielstart(None, &ab()).unwrap_err(),
        Fehler::NeuanmeldungNoetig
    );
    assert_eq!(
        n.anzahl("/token"),
        1,
        "fremdes Erneuerungs-Token wird nicht verschickt"
    );
}

#[test]
fn mehrere_konten_genau_eins_aktiv() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let v = verwaltung(&o, &n);
    assert_eq!(v.spielstart(None, &ab()).unwrap_err(), Fehler::KeinKonto);
    anmelden(&v, &n).unwrap();
    n.setze("/profil", profil_antwort(ZWEI, "Zweiter"));
    n.setze("/minecraft", mc_antwort("MCTOKEN-geheim-Z", TAG));
    anmelden(&v, &n).unwrap();
    // dasselbe Konto noch einmal: kein Doppel
    anmelden(&v, &n).unwrap();
    let aktiv = || -> Vec<_> {
        let k = v.konten().unwrap();
        k.iter().filter(|k| k.aktiv).map(|k| k.id).collect()
    };
    assert_eq!((v.konten().unwrap().len(), aktiv()), (2, vec![id(ZWEI)]));
    let start = |w| v.spielstart(w, &ab()).unwrap().id;
    assert_eq!(start(Some(id(ID))), id(ID), "bevorzugtes Konto des Profils");
    assert_eq!(
        start(Some(uuid::Uuid::nil())),
        id(ZWEI),
        "gibt es nicht: das aktive"
    );
    v.aktiv_setzen(id(ID)).unwrap();
    assert_eq!(aktiv(), vec![id(ID)]);
    assert_eq!(v.aktiv_setzen(uuid::Uuid::nil()), Err(Fehler::KeinKonto));
    v.entfernen(id(ID)).unwrap();
    assert_eq!(aktiv(), vec![id(ZWEI)]);
    v.entfernen(id(ZWEI)).unwrap();
    assert!(v.konten().unwrap().is_empty());
    assert!(!inhalt(&o).contains("geheim"));
}

// ---- Datei und Schutz ----

#[derive(Default)]
struct Bund {
    wert: Mutex<Option<Vec<u8>>>,
    gesperrt: Mutex<bool>,
}
struct Griff(Arc<Bund>);
impl Schluesselspeicher for Griff {
    fn lesen(&self) -> Result<Option<Vec<u8>>, SpeicherFehler> {
        if *self.0.gesperrt.lock().unwrap() {
            return Err(SpeicherFehler::NichtErreichbar);
        }
        Ok(self.0.wert.lock().unwrap().clone())
    }
    fn schreiben(&self, s: &[u8]) -> Result<(), SpeicherFehler> {
        if *self.0.gesperrt.lock().unwrap() {
            return Err(SpeicherFehler::NichtErreichbar);
        }
        *self.0.wert.lock().unwrap() = Some(s.to_vec());
        Ok(())
    }
}

fn mit_bund(o: &Ordner, n: &Nachbau, b: &Arc<Bund>) -> Kontenverwaltung {
    let s = Systemschutz::mit_speicher(&o.0, Some(Box::new(Griff(b.clone()))));
    Kontenverwaltung::neu(&o.0, Box::new(s), n.einstellungen())
}

#[test]
fn schluesselbund_mit_ausweichweg() {
    let (o, n, b) = (Ordner::neu(), Nachbau::neu(), Arc::new(Bund::default()));
    *b.gesperrt.lock().unwrap() = true;
    anmelden(&mit_bund(&o, &n, &b), &n).unwrap();
    assert!(inhalt(&o).contains("schluesseldatei"));
    ohne_geheimnisse(&inhalt(&o));
    assert!(!inhalt(&o).contains("Testspieler"));
    #[cfg(unix)]
    for p in [o.datei(), o.0.join("konten.schluessel")] {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(fs::metadata(p).unwrap().permissions().mode() & 0o777, 0o600);
    }
    // Schlüsselbund wieder da: Datei bleibt lesbar und zieht beim nächsten Speichern um
    *b.gesperrt.lock().unwrap() = false;
    let v = mit_bund(&o, &n, &b);
    assert_eq!(v.konten().unwrap().len(), 1);
    v.aktiv_setzen(id(ID)).unwrap();
    assert!(inhalt(&o).contains("\"schluesselbund\""));
    // gesperrt: nichts anfassen
    *b.gesperrt.lock().unwrap() = true;
    let vorher = inhalt(&o);
    let v = mit_bund(&o, &n, &b);
    assert_eq!(v.konten(), Err(Fehler::SchluesselbundGesperrt));
    assert_eq!(anmelden(&v, &n), Err(Fehler::SchluesselbundGesperrt));
    assert_eq!((inhalt(&o), o.unlesbare()), (vorher, 0));
    // Schlüssel endgültig weg: beiseitelegen
    *b.gesperrt.lock().unwrap() = false;
    *b.wert.lock().unwrap() = None;
    assert_eq!(mit_bund(&o, &n, &b).konten(), Ok(vec![]));
    assert_eq!(o.unlesbare(), 1);
}

#[test]
fn kaputte_datei_wird_beiseitegelegt() {
    for kaputt in [
        "",
        "{\"format\":\"salami-kon",
        "[1,2]",
        "{\"format\":\"salami-konten-v2\",\"huelle\":{\"art\":\"offen\",\"daten\":\"quatsch\"}}",
    ] {
        let (o, n) = (Ordner::neu(), Nachbau::neu());
        fs::write(o.datei(), kaputt).unwrap();
        let v = verwaltung(&o, &n);
        assert_eq!(v.konten(), Ok(vec![]));
        let weg = v.beiseitegelegte_dateien();
        assert_eq!(weg.len(), 1);
        assert_eq!(fs::read_to_string(&weg[0]).unwrap(), kaputt);
        anmelden(&v, &n).unwrap();
        assert_eq!(v.konten().unwrap().len(), 1);
    }
    // neuere Fassung: nicht anfassen
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    fs::write(
        o.datei(),
        r#"{"format":"salami-konten-v3","huelle":{"art":"x","daten":""}}"#,
    )
    .unwrap();
    assert_eq!(verwaltung(&o, &n).konten(), Err(Fehler::KontodateiZuNeu));
    assert_eq!(o.unlesbare(), 0);
}

#[test]
fn stick_mit_passwort() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let mit = |p: &str| {
        let s = Passwortschutz::neu(Geheim::neu(p)).unwrap();
        Kontenverwaltung::neu(&o.0, Box::new(s), n.einstellungen())
    };
    anmelden(&mit("richtig"), &n).unwrap();
    ohne_geheimnisse(&inhalt(&o));
    let datei: serde_json::Value = serde_json::from_str(&inhalt(&o)).unwrap();
    assert_eq!(datei["huelle"]["runden"], 600_000);
    assert_eq!(mit("falsch").konten(), Err(Fehler::PasswortFalsch));
    assert_eq!(o.unlesbare(), 0);
    assert_eq!(mit("richtig").konten().unwrap().len(), 1);
    let system = Systemschutz::mit_speicher(&o.0, None);
    // Unter Windows heißt `None` DPAPI; auch dort wird nach dem Passwort gefragt.
    let v = Kontenverwaltung::neu(&o.0, Box::new(system), n.einstellungen());
    assert_eq!(v.konten(), Err(Fehler::PasswortNoetig));
    assert!(Passwortschutz::neu(Geheim::neu("")).is_err());
}

// ---- Übernahme ----

fn alte_konten(ablauf: serde_json::Value) -> String {
    json!({
        "accounts": [
            {"id": ID, "username": "Alt_Eins", "access_token": "MCTOKEN-geheim-alt", "refresh_token": "ERNEUERUNG-geheim-alt",
             "expires": "2020-01-01T00:00:00Z", "mc_access_token_expires": ablauf, "active": false,
             "auth_flow": "Sisu", "norisk_credentials": {}},
            {"id": ZWEI.replace('-', ""), "username": "Alt_Zwei", "access_token": "MCTOKEN-geheim-tot", "refresh_token": "x",
             "expires": "2020-01-01T00:00:00Z", "mc_access_token_expires": "2020-01-01T00:00:00.123456789Z", "active": true},
            {"id": "kaputt", "username": "Kaputt"},
            {"username": "ohne id"}
        ],
        "token": {"privat": "XBL-geheim"}
    })
    .to_string()
}

fn quelle(o: &Ordner, inhalt: &str) -> AlteQuelle {
    let pfad = o.0.join("accounts.json");
    fs::write(&pfad, inhalt).unwrap();
    AlteQuelle {
        pfad,
        dpapi_zusatz: None,
        stick_passwort: None,
    }
}

fn in_einer_stunde() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs() as i64
        + 3600
}

#[test]
fn uebernahme_nur_lesend_und_einmalig() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let v = verwaltung(&o, &n);
    let alt = alte_konten("2999-01-01T00:00:00+00:00".into());
    let q = quelle(&o, &alt);
    assert_eq!(v.alte_uebernehmen(&q), Ok(2));
    let k = v.konten().unwrap();
    let kurz: Vec<_> = k
        .iter()
        .map(|k| (k.name.as_str(), k.aktiv, k.ablauf > 0))
        .collect();
    assert_eq!(kurz, [("Alt_Eins", false, true), ("Alt_Zwei", true, false)]);
    assert_eq!(fs::read_to_string(&q.pfad).unwrap(), alt);
    assert!(
        !inhalt(&o).contains("ERNEUERUNG-geheim"),
        "altes Erneuerungs-Token bleibt draußen"
    );
    assert!(!inhalt(&o).contains("MCTOKEN-geheim-tot"));
    // noch gültiges Token startet, abgelaufenes verlangt die Anmeldung
    let s = v.spielstart(Some(id(ID)), &ab()).unwrap();
    assert_eq!(s.token.offenlegen(), "MCTOKEN-geheim-alt");
    assert_eq!(
        v.spielstart(None, &ab()).unwrap_err(),
        Fehler::NeuanmeldungNoetig
    );
    // Neuanmeldung ersetzt den Eintrag, entfernte Konten kommen nicht zurück
    anmelden(&v, &n).unwrap();
    assert_eq!(v.konten().unwrap()[0].name, "Testspieler");
    v.entfernen(id(ZWEI)).unwrap();
    assert_eq!(v.alte_uebernehmen(&q), Ok(0));
    assert_eq!(v.konten().unwrap().len(), 1);
}

#[test]
fn uebernahme_kurz_gueltig_startet_mit_hinweis() {
    for ablauf in [json!(in_einer_stunde()), json!(in_einer_stunde() * 1000)] {
        let (o, n) = (Ordner::neu(), Nachbau::neu());
        let v = verwaltung(&o, &n);
        assert_eq!(v.alte_uebernehmen(&quelle(&o, &alte_konten(ablauf))), Ok(2));
        let s = v.spielstart(Some(id(ID)), &ab()).unwrap();
        assert_eq!(s.token.offenlegen(), "MCTOKEN-geheim-alt");
        assert_eq!(s.hinweis, Some(Fehler::NeuanmeldungNoetig));
    }
}

#[test]
fn uebernahme_vom_stick_und_geschuetzt() {
    use aes_gcm::{aead::Aead, Aes256Gcm, KeyInit};
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let v = verwaltung(&o, &n);
    // Hülle unabhängig vom Code gebaut
    let mut schluessel = [0u8; 32];
    pbkdf2::pbkdf2_hmac::<sha2::Sha256>(b"stickwort", b"salzsalzsalzsalz", 1000, &mut schluessel);
    let klar = alte_konten("2999-01-01T00:00:00Z".into());
    let daten = Aes256Gcm::new(&schluessel.into())
        .encrypt(&[7u8; 12].into(), klar.as_bytes())
        .unwrap();
    let huelle = json!({"format": "salami-stick-v1", "rounds": 1000, "salt": STANDARD.encode("salzsalzsalzsalz"),
        "nonce": STANDARD.encode([7u8; 12]), "data": STANDARD.encode(daten)});
    let mut q = quelle(&o, &huelle.to_string());
    assert_eq!(v.alte_uebernehmen(&q), Err(Fehler::PasswortNoetig));
    q.stick_passwort = Some(Geheim::neu("falsch"));
    assert_eq!(v.alte_uebernehmen(&q), Err(Fehler::PasswortFalsch));
    q.stick_passwort = Some(Geheim::neu("stickwort"));
    assert_eq!(v.alte_uebernehmen(&q), Ok(2));

    // Windows-Hülle ohne Zusatzwert, kaputte und fehlende Datei: melden, nichts verändern
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let v = verwaltung(&o, &n);
    let q = quelle(&o, r#"{"format":"salami-dpapi-v1","data":"AAAA"}"#);
    assert_eq!(v.alte_uebernehmen(&q), Err(Fehler::AlteDateiGeschuetzt));
    let q = quelle(&o, "{\"accounts\": [");
    assert_eq!(v.alte_uebernehmen(&q), Err(Fehler::KontodateiKaputt));
    assert_eq!(fs::read_to_string(&q.pfad).unwrap(), "{\"accounts\": [");
    fs::remove_file(&q.pfad).unwrap();
    assert_eq!(v.alte_uebernehmen(&q), Ok(0));
    assert_eq!(o.unlesbare(), 0);
    // später gelingt es noch
    let q = quelle(&o, &alte_konten(json!(null)));
    assert_eq!(v.alte_uebernehmen(&q), Ok(2));
}

#[test]
fn unlesbare_alte_konten_melden_sich_nicht_bei_jedem_start() {
    for alt in [
        r#"{"format":"salami-dpapi-v1","data":"AAAA"}"#,
        "{\"accounts\": [",
    ] {
        let (o, n) = (Ordner::neu(), Nachbau::neu());
        let q = quelle(&o, alt);
        // Ohne Konto: Es erklärt, warum man sich anmelden soll.
        assert!(verwaltung(&o, &n).alte_uebernehmen(&q).is_err());
        let v = mit_konto(&o, &n, TAG);
        let vorher = v.konten().unwrap();
        for _ in 0..2 {
            let v = verwaltung(&o, &n);
            assert_eq!(v.alte_uebernehmen(&q), Ok(0));
            assert_eq!(v.konten().unwrap(), vorher);
            assert!(!v.neuanmeldung_noetig(id(ID)).unwrap());
        }
        assert_eq!(fs::read_to_string(&q.pfad).unwrap(), alt);
    }
}

#[test]
fn zwei_programme_verlieren_keine_konten() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let (a, b) = (verwaltung(&o, &n), verwaltung(&o, &n));
    anmelden(&a, &n).unwrap();
    n.setze("/profil", profil_antwort(ZWEI, "Zweiter"));
    anmelden(&b, &n).unwrap();
    std::thread::scope(|s| {
        for v in [&a, &b] {
            s.spawn(move || {
                for _ in 0..20 {
                    v.aktiv_setzen(id(ID)).unwrap();
                    std::thread::sleep(Duration::from_millis(1));
                }
            });
        }
    });
    assert_eq!(a.konten().unwrap().len(), 2);
}

/// Nur in einer eigenen D-Bus-Sitzung mit leerem Schlüsselbund starten, sonst landet ein Eintrag im echten.
#[test]
#[ignore = "braucht einen Test-Schlüsselbund"]
fn echter_schluesselbund() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let neu = || Kontenverwaltung::neu(&o.0, Box::new(Systemschutz::neu(&o.0)), n.einstellungen());
    anmelden(&neu(), &n).unwrap();
    assert!(inhalt(&o).contains("\"schluesselbund\""));
    assert_eq!(neu().konten().unwrap().len(), 1);
}

// ---- Stick ----

#[test]
fn stick_bekommt_konten_nur_verschlossen() {
    let (hier, n) = (Ordner::neu(), Nachbau::neu());
    let dort = hier.0.join("stick");
    let v = verwaltung(&hier, &n);
    anmelden(&v, &n).unwrap();
    n.setze("/profil", profil_antwort(ZWEI, "Zweiter"));
    anmelden(&v, &n).unwrap();
    let auf_stick = |p: &str| {
        let s = Passwortschutz::neu(Geheim::neu(p)).unwrap();
        Kontenverwaltung::neu(&dort, Box::new(s), n.einstellungen())
    };
    assert_eq!(v.mitgeben(&[id(ID)], &auf_stick("stickwort")), Ok(1));
    ohne_geheimnisse(&fs::read_to_string(dort.join("konten.json")).unwrap());
    let k = auf_stick("stickwort").konten().unwrap();
    assert_eq!((k.len(), k[0].aktiv), (1, true));
    // Ein zweites dazu, mit falschem Passwort nicht
    let falsch = v.mitgeben(&[id(ZWEI)], &auf_stick("falsches"));
    assert_eq!(falsch, Err(Fehler::PasswortFalsch));
    assert_eq!(v.mitgeben(&[id(ZWEI)], &auf_stick("stickwort")), Ok(1));
    let k = auf_stick("stickwort").konten().unwrap();
    assert_eq!((k.len(), k.iter().filter(|k| k.aktiv).count()), (2, 1));
    let s = auf_stick("stickwort").spielstart(Some(id(ZWEI)), &ab());
    assert_eq!(s.unwrap().name, "Zweiter");
}

#[test]
fn passwortwechsel_ganz_oder_gar_nicht() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let g = |t: &str| Geheim::neu(t);
    let mit = |p: &str| {
        let s = Passwortschutz::neu(g(p)).unwrap();
        Kontenverwaltung::neu(&o.0, Box::new(s), n.einstellungen())
    };
    assert_eq!(stick::gesperrt(&o.0), Ok(false));
    let ohne = Kontenverwaltung::neu(&o.0, Box::new(stick::OhnePasswort), n.einstellungen());
    assert_eq!(ohne.konten(), Ok(vec![]));
    assert_eq!(ohne.festschreiben(), Err(Fehler::PasswortNoetig));
    assert!(!o.datei().exists());

    mit("altes-wort").festschreiben().unwrap();
    assert_eq!(stick::gesperrt(&o.0), Ok(true));
    anmelden(&mit("altes-wort"), &n).unwrap();
    // Datei des alten Launchers in dessen Hülle, unabhängig gebaut
    use aes_gcm::{aead::Aead, Aes256Gcm, KeyInit};
    let mut schluessel = [0u8; 32];
    pbkdf2::pbkdf2_hmac::<sha2::Sha256>(b"altes-wort", b"salz", 1000, &mut schluessel);
    let daten = Aes256Gcm::new(&schluessel.into())
        .encrypt(&[7u8; 12].into(), &br#"{"accounts":[]}"#[..])
        .unwrap();
    let huelle = json!({"format": "salami-stick-v1", "rounds": 1000, "salt": STANDARD.encode("salz"),
        "nonce": STANDARD.encode([7u8; 12]), "data": STANDARD.encode(daten)});
    let q = quelle(&o, &huelle.to_string());

    let vorher = inhalt(&o);
    assert_eq!(
        stick::wechseln(&o.0, &g("falsches-wort"), &g("neues-wort")),
        Err(Fehler::PasswortFalsch)
    );
    assert_eq!(
        stick::wechseln(&o.0, &g("altes-wort"), &g("kurz")),
        Err(Fehler::PasswortKurz)
    );
    assert_eq!(inhalt(&o), vorher);
    stick::wechseln(&o.0, &g("altes-wort"), &g("neues-wort")).unwrap();
    assert_eq!(
        stick::pruefen(&o.0, &g("altes-wort")),
        Err(Fehler::PasswortFalsch)
    );
    assert_eq!(stick::pruefen(&o.0, &g("neues-wort")), Ok(()));
    assert_eq!(mit("neues-wort").konten().unwrap().len(), 1);
    let alt = |p: &str| {
        alte_datei_lesen(&AlteQuelle {
            stick_passwort: Some(g(p)),
            ..q.clone()
        })
    };
    assert_eq!(
        &alt("neues-wort").unwrap().unwrap()[..],
        br#"{"accounts":[]}"#
    );
    assert!(alt("altes-wort").is_err());

    // Strom weg, bevor der Merkzettel stand: Das alte gilt, der Rest verschwindet.
    let neben = o.0.join("konten.json.passwort-neu");
    let jetzt = inhalt(&o);
    fs::write(&neben, &vorher).unwrap();
    // Nur ansehen räumt nichts weg: Es könnte gerade jemand wechseln.
    assert_eq!(stick::hat_passwort(&o.0), Ok(true));
    assert!(neben.exists());
    assert_eq!(stick::gesperrt(&o.0), Ok(true));
    assert!(!neben.exists() && inhalt(&o) == jetzt);
    // Strom weg danach: Es wird zu Ende gebracht.
    fs::write(&neben, &vorher).unwrap();
    fs::write(o.0.join("passwort-wechsel.json"), r#"["konten.json"]"#).unwrap();
    assert_eq!(stick::gesperrt(&o.0), Ok(true));
    assert!(!neben.exists() && !o.0.join("passwort-wechsel.json").exists());
    assert_eq!(inhalt(&o), vorher);

    // Vergessen: beiseite, nicht gelöscht
    assert_eq!(stick::zuruecksetzen(&o.0), Ok(2));
    assert_eq!(stick::gesperrt(&o.0), Ok(false));
    assert_eq!(o.unlesbare(), 2);
}

#[test]
fn laufender_passwortwechsel_wird_nicht_gestoert() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let s = Passwortschutz::neu(Geheim::neu("altes-wort")).unwrap();
    let v = Kontenverwaltung::neu(&o.0, Box::new(s), n.einstellungen());
    v.festschreiben().unwrap();
    // So sieht es mitten im Wechsel aus: gesperrt, neue Dateien, noch kein Merkzettel.
    let neben = o.0.join("konten.json.passwort-neu");
    fs::write(&neben, inhalt(&o)).unwrap();
    let sperre = fs::File::options()
        .write(true)
        .open(o.0.join("konten.sperre"))
        .unwrap();
    sperre.lock().unwrap();
    let laufen = |f: fn(&std::path::Path) -> bool| {
        let (an, fertig) = std::sync::mpsc::channel();
        let ordner = o.0.clone();
        std::thread::spawn(move || an.send(f(&ordner)));
        fertig
    };
    let kurz = std::time::Duration::from_millis(400);
    let blick = laufen(|o| stick::gesperrt(o).unwrap());
    let weg = laufen(|o| stick::zuruecksetzen(o).is_ok());
    assert!(blick.recv_timeout(kurz).is_err() && weg.recv_timeout(kurz).is_err());
    assert!(neben.exists() && o.datei().exists());
    // Reines Ansehen wartet nicht.
    assert_eq!(stick::hat_passwort(&o.0), Ok(true));
    drop(sperre);
    blick.recv().unwrap();
    assert!(weg.recv().unwrap() && !neben.exists());
}

#[test]
fn ohne_sperrdatei_nur_lesen() {
    let (o, n) = (Ordner::neu(), Nachbau::neu());
    let s = Passwortschutz::neu(Geheim::neu("altes-wort")).unwrap();
    let v = Kontenverwaltung::neu(&o.0, Box::new(s), n.einstellungen());
    v.festschreiben().unwrap();
    let neben = o.0.join("konten.json.passwort-neu");
    fs::write(&neben, "{}").unwrap();
    // Wie bei Schreibschutz: Die Sperre lässt sich nicht öffnen.
    let sperre = o.0.join("konten.sperre");
    fs::remove_file(&sperre).unwrap();
    fs::create_dir(&sperre).unwrap();
    assert_eq!(stick::gesperrt(&o.0), Ok(true));
    assert!(neben.exists());
    assert!(stick::zuruecksetzen(&o.0).is_err());
    assert!(o.datei().exists());
}
