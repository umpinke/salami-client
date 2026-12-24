use super::*;
use crate::bild::png;
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio_rustls::rustls::crypto::ring;
use tokio_rustls::rustls::{pki_types::PrivateKeyDer, ServerConfig};
use tokio_rustls::TlsAcceptor;

const TOKEN: &str = "GEHEIMER-TOKEN";
const ID: &str = "aaaaaaaabbbbccccddddeeeeeeeeeeee";

struct Antwort(u16, String, Vec<u8>);

/// Weg, Kopf und Inhalt
type Anfrage = (String, String, Vec<u8>);

/// Nachgebaute Dienste; Wege wie `PUT /minecraft/profile/capes/active`.
#[derive(Clone, Default)]
struct Nachbau {
    antworten: Arc<Mutex<HashMap<String, Antwort>>>,
    anfragen: Arc<Mutex<Vec<Anfrage>>>,
}

impl Nachbau {
    fn legen(&self, weg: &str, status: u16, kopf: &str, daten: impl Into<Vec<u8>>) {
        let a = Antwort(status, kopf.into(), daten.into());
        self.antworten.lock().unwrap().insert(weg.into(), a);
    }
    fn anzahl(&self) -> usize {
        self.anfragen.lock().unwrap().len()
    }
    fn letzte(&self) -> Anfrage {
        self.anfragen.lock().unwrap().last().unwrap().clone()
    }

    async fn bedienen(&self, mut s: impl AsyncRead + AsyncWrite + Unpin) {
        let mut kopf = vec![];
        while !kopf.ends_with(b"\r\n\r\n") {
            let Ok(b) = s.read_u8().await else { return };
            kopf.push(b);
        }
        let kopf = String::from_utf8(kopf).unwrap().to_owned();
        let laenge = kopf.lines().find_map(|z| {
            let (n, w) = z.split_once(": ")?;
            n.eq_ignore_ascii_case("content-length")
                .then(|| w.parse().ok())?
        });
        let mut inhalt = vec![0; laenge.unwrap_or(0)];
        s.read_exact(&mut inhalt).await.unwrap();
        let weg = kopf.split(' ').take(2).collect::<Vec<_>>().join(" ");
        let raus = {
            let a = self.antworten.lock().unwrap();
            let leer = Antwort(404, String::new(), vec![]);
            let Antwort(status, mehr, daten) = a.get(&weg).unwrap_or(&leer);
            let kopf = format!(
                "HTTP/1.1 {status} X\r\nContent-Length: {}\r\n{mehr}Connection: close\r\n\r\n",
                daten.len()
            );
            [kopf.as_bytes(), daten].concat()
        };
        self.anfragen.lock().unwrap().push((weg, kopf, inhalt));
        let _ = s.write_all(&raus).await;
        let _ = s.shutdown().await;
    }
}

struct Aufbau {
    server: Nachbau,
    skins: Skins,
    ordner: tempfile::TempDir,
}

async fn aufbau() -> Aufbau {
    let horcher = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let basis = format!("http://{}", horcher.local_addr().unwrap());
    let server = Nachbau::default();
    let s = server.clone();
    tokio::spawn(async move {
        while let Ok((strom, _)) = horcher.accept().await {
            let s = s.clone();
            tokio::spawn(async move { s.bedienen(strom).await });
        }
    });
    let ordner = tempfile::tempdir().unwrap();
    let adressen = Adressen {
        dienste: basis.clone(),
        namen: basis.clone(),
        sitzung: basis.clone(),
        texturen: basis,
    };
    Aufbau {
        skins: Skins::neu(ordner.path(), adressen).unwrap(),
        server,
        ordner,
    }
}

fn token() -> Geheim {
    Geheim::neu(TOKEN)
}

fn profil(skin: &str, aktives_cape: &str) -> String {
    let cape = |id: &str| {
        json!({"id": id, "alias": id, "url": format!("http://textures.minecraft.net/texture/c{id}"),
               "state": if id == aktives_cape { "ACTIVE" } else { "INACTIVE" }})
    };
    json!({"id": ID, "name": "Alex", "capes": [cape("1"), cape("2")], "skins": [
        {"id": "x", "state": "INACTIVE", "url": "http://textures.minecraft.net/texture/dead", "variant": "CLASSIC"},
        {"id": "y", "state": "ACTIVE", "url": format!("http://textures.minecraft.net/texture/{skin}"), "variant": "SLIM"}
    ]})
    .to_string()
}

fn frei_von_token(f: &Fehler) {
    for t in [format!("{f}"), format!("{f:?}")] {
        assert!(!t.contains(TOKEN), "{t}");
    }
}

#[tokio::test]
async fn aussehen_und_letzter_stand() {
    let a = aufbau().await;
    a.server
        .legen("GET /minecraft/profile", 200, "", profil("ab", "1"));
    a.server.legen("GET /texture/ab", 200, "", png(64, 64));
    a.server.legen("GET /texture/c1", 200, "", png(64, 32));
    let s = a.skins.aussehen(&token(), ID).await.unwrap();
    assert_eq!(s.skin.as_deref(), Some(&als_adresse(&png(64, 64))[..]));
    assert_eq!((s.arme, s.veraltet, s.capes.len()), (Arme::Slim, false, 2));
    assert!(s.capes[0].aktiv && s.capes[0].bild.is_some());
    assert!(!s.capes[1].aktiv && s.capes[1].bild.is_none());
    let (_, kopf, _) = a.server.anfragen.lock().unwrap()[0].clone();
    assert!(kopf.contains(&format!("Bearer {TOKEN}")));
    for (weg, kopf, _) in a.server.anfragen.lock().unwrap().iter().skip(1) {
        assert!(!kopf.contains(TOKEN), "{weg}");
    }
    // Bekannte Bilder kommen nicht noch einmal, nur das fehlende.
    let vorher = a.server.anzahl();
    a.skins.aussehen(&token(), ID).await.unwrap();
    assert_eq!(a.server.anzahl() - vorher, 2);
    // Störung: letzter Stand, auch mit UUID in anderer Schreibweise
    a.server.legen("GET /minecraft/profile", 503, "", "");
    let mit_strichen = "AAAAAAAA-bbbb-cccc-dddd-eeeeeeeeeeee";
    let alt = a.skins.aussehen(&token(), mit_strichen).await.unwrap();
    assert!(alt.veraltet && alt.skin == s.skin && alt.capes == s.capes);
    assert!(a.skins.aussehen(&token(), "0").await.is_err());
    // Abgelaufene Anmeldung ist keine Störung.
    a.server.legen("GET /minecraft/profile", 401, "", TOKEN);
    let f = a.skins.aussehen(&token(), ID).await.unwrap_err();
    assert!(matches!(f, Fehler::Kern(Kern::AnmeldungAbgelaufen)));
    let datei = fs::read_to_string(a.ordner.path().join("active_skins.json")).unwrap();
    assert!(!datei.contains(TOKEN));
}

#[tokio::test]
async fn tragen_und_cape() {
    let a = aufbau().await;
    let skin = a.skins.aufnehmen("S", &png(64, 64), Arme::Slim).unwrap();
    a.server
        .legen("POST /minecraft/profile/skins", 200, "", profil("ab", ""));
    let s = a.skins.tragen(&token(), &skin.id).await.unwrap();
    assert!(s.skin.is_some() && !s.veraltet, "Bild ohne neues Laden");
    let anfragen = a.server.anfragen.lock().unwrap().clone();
    let (_, kopf, inhalt) = &anfragen[0];
    assert!(kopf.contains("multipart/form-data"));
    let bild = png(64, 64);
    assert!(inhalt.windows(bild.len()).any(|w| w == bild));
    let text = String::from_utf8_lossy(inhalt);
    assert!(text.contains("name=\"variant\"") && text.contains("slim"));
    assert!(text.contains("name=\"file\"") && text.contains("image/png"));

    let weg = "/minecraft/profile/capes/active";
    a.server
        .legen(&format!("PUT {weg}"), 200, "", profil("ab", "2"));
    let s = a.skins.cape_waehlen(&token(), Some("2")).await.unwrap();
    assert!(s.capes[1].aktiv && !s.capes[0].aktiv);
    let puts = a.server.anfragen.lock().unwrap().clone();
    let put = puts.iter().find(|p| p.0.starts_with("PUT")).unwrap();
    assert_eq!(put.2, br#"{"capeId":"2"}"#);
    // Neuer Skin, dessen Bild sich nicht laden lässt: Wechsel gilt, Bild als alt markiert.
    a.server
        .legen(&format!("DELETE {weg}"), 200, "", profil("ff", ""));
    let s = a.skins.cape_waehlen(&token(), None).await.unwrap();
    assert!(s.capes.iter().all(|c| !c.aktiv) && s.veraltet && s.skin.is_some());
    a.server
        .legen(&format!("PUT {weg}"), 400, "", format!("{TOKEN} not owned"));
    let f = a.skins.cape_waehlen(&token(), Some("9")).await.unwrap_err();
    assert!(matches!(f, Fehler::Abgelehnt { status: 400 }));
    frei_von_token(&f);
}

#[tokio::test]
async fn bremse_wird_beachtet() {
    let a = aufbau().await;
    let skin = a.skins.aufnehmen("S", &png(64, 64), Arme::Slim).unwrap();
    let weg = "POST /minecraft/profile/skins";
    a.server.legen(weg, 429, "Retry-After: 77\r\n", "");
    let f = a.skins.tragen(&token(), &skin.id).await.unwrap_err();
    assert!(matches!(f, Fehler::Gebremst { sekunden: 77 }));
    assert!(f.to_string().contains("77 Sekunden"));
    // Bis dahin geht keine Anfrage mehr hinaus, auch nicht aus einem Klon.
    let f = a.skins.clone().cape_waehlen(&token(), None).await;
    assert!(matches!(f, Err(Fehler::Gebremst { sekunden: 70..=77 })));
    assert_eq!(a.server.anzahl(), 1);
}

#[tokio::test]
async fn umleitung_bekommt_den_token_nicht() {
    let (a, ziel) = (aufbau().await, aufbau().await);
    let nach = &ziel.skins.netz.adressen.dienste;
    a.server.legen(
        "GET /minecraft/profile",
        302,
        &format!("Location: {nach}/minecraft/profile\r\n"),
        "",
    );
    let f = a.skins.aussehen(&token(), ID).await.unwrap_err();
    assert!(matches!(f, Fehler::Abgelehnt { status: 302 }));
    assert_eq!(ziel.server.anzahl(), 0);
    let tot = Adressen {
        dienste: "http://127.0.0.1:1".into(),
        ..Default::default()
    };
    let s = Skins::neu(a.ordner.path(), tot).unwrap();
    let f = s.aussehen(&token(), ID).await.unwrap_err();
    assert!(matches!(f, Fehler::Kern(Kern::Netz { .. })));
    frei_von_token(&f);
    for boese in [
        "http://example.org",
        "ftp://x",
        "",
        "http://127.0.0.1.evil.org",
    ] {
        let a = Adressen {
            dienste: boese.into(),
            ..Default::default()
        };
        assert!(Skins::neu("/x", a).is_err(), "{boese}");
    }
}

fn sitzung(textures: Value) -> String {
    let t = STANDARD.encode(json!({ "textures": textures }).to_string());
    json!({"id": ID, "name": "Alex", "properties": [{"name": "textures", "value": t}]}).to_string()
}

#[tokio::test]
async fn von_spieler() {
    let a = aufbau().await;
    let holen = |wer: &str| {
        let q = Skinquelle::Spieler(wer.into());
        let s = a.skins.clone();
        async move { s.hinzufuegen(&q, None, None).await }
    };
    let weg = &format!("GET /session/minecraft/profile/{ID}")[..];
    let id = json!({"id": ID, "name": "Alex"}).to_string();
    let skin = json!({"SKIN": {"url": "http://textures.minecraft.net/texture/ab", "metadata": {"model": "slim"}}});
    a.server.legen(weg, 200, "", sitzung(skin));
    a.server.legen("GET /texture/ab", 200, "", png(64, 64));
    a.server
        .legen("GET /users/profiles/minecraft/alex", 200, "", &id[..]);
    let s = holen("alex").await.unwrap();
    assert_eq!((&s.name[..], s.arme), ("Alex", Arme::Slim));
    assert!(holen("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee").await.is_ok());
    // Grundlose Ablehnung: zweite Adresse
    a.server
        .legen("GET /users/profiles/minecraft/Alex2", 403, "", "");
    a.server
        .legen("GET /minecraft/profile/lookup/name/Alex2", 200, "", id);
    assert!(holen("Alex2").await.is_ok());
    for wer in ["niemand", "a/../b", "", "zu_lang_fuer_einen_namen", "ä"] {
        let f = holen(wer).await;
        assert!(matches!(f, Err(Fehler::SpielerUnbekannt { .. })), "{wer}");
    }
    a.server.legen(weg, 204, "", "");
    assert!(matches!(
        holen(ID).await,
        Err(Fehler::SpielerUnbekannt { .. })
    ));
    a.server.legen(weg, 200, "", sitzung(json!({})));
    assert!(matches!(
        holen(ID).await,
        Err(Fehler::SpielerOhneSkin { .. })
    ));
    // Nur echte Textur-Adressen, sonst ließe sich hier jede Adresse unterschieben.
    for url in [
        "http://127.0.0.1/texture/ab",
        "http://textures.minecraft.net/x",
        "http://textures.minecraft.net/texture/../ab?x",
    ] {
        let t = json!({"SKIN": {"url": url}});
        a.server.legen(weg, 200, "", sitzung(t));
        assert!(holen(ID).await.is_err(), "{url}");
    }
    for muell in [
        "",
        "<html>",
        "{}",
        "[1]",
        r#"{"properties":[{"name":"textures","value":"%"}]}"#,
    ] {
        a.server.legen(weg, 200, "", muell);
        assert!(holen(ID).await.is_err(), "{muell}");
    }
    assert_eq!(a.skins.sammlung().unwrap().skins.len(), 3);
}

#[tokio::test]
async fn aus_datei() {
    let a = aufbau().await;
    let ablegen = |name: &str, daten: &[u8]| {
        let p = a.ordner.path().join(name);
        fs::write(&p, daten).unwrap();
        Skinquelle::Datei(p)
    };
    let gut = ablegen("Mein Skin.png", &png(64, 32));
    let s = a.skins.hinzufuegen(&gut, None, Some(Arme::Slim)).await;
    assert_eq!(s.unwrap().name, "Mein Skin");
    let s = a.skins.hinzufuegen(&gut, Some("Anders"), None).await;
    assert_eq!(s.unwrap().name, "Anders");
    for boese in [
        ablegen("gross.png", &vec![0; SKIN_HOECHSTENS + 1]),
        ablegen("hd.png", &png(128, 128)),
        Skinquelle::Datei("skin.png".into()),
        Skinquelle::Datei(a.ordner.path().into()),
    ] {
        assert!(a.skins.hinzufuegen(&boese, None, None).await.is_err());
    }
}

#[test]
fn interne_adressen() {
    for ip in [
        "0.0.0.0",
        "10.1.2.3",
        "100.64.0.1",
        "127.0.0.1",
        "127.9.9.9",
        "169.254.169.254",
        "172.16.0.1",
        "172.31.255.255",
        "192.168.178.1",
        "192.0.0.1",
        "192.0.2.1",
        "198.18.0.1",
        "224.0.0.1",
        "255.255.255.255",
        "::",
        "::1",
        "::127.0.0.1",
        "::ffff:192.168.0.1",
        "64:ff9b::a00:1",
        "64:ff9b:1::1",
        "2002:c0a8:1::",
        "2001::1",
        "2001:db8::1",
        "fc00::1",
        "fd12::1",
        "fe80::1",
        "fec0::1",
        "ff02::1",
        "3fff::1",
        "4000::1",
    ] {
        assert!(!oeffentlich(ip.parse().unwrap()), "{ip}");
    }
    for ip in [
        "1.1.1.1",
        "100.128.0.1",
        "172.32.0.1",
        "192.167.1.1",
        "2606:4700::1111",
        "2001:4860:4860::8888",
        "2a02:8071::1",
        "::ffff:8.8.8.8",
        "64:ff9b::808:808",
        "3ffe::1",
    ] {
        assert!(oeffentlich(ip.parse().unwrap()), "{ip}");
    }
}

/// Lokaler https-Server auf „localhost“ und ein Netz, das nur Loopback erlaubt.
async fn mit_https(ordner: &Path) -> (Nachbau, Skins, String) {
    let z = rcgen::generate_simple_self_signed(["localhost".to_owned()]).unwrap();
    let schluessel = PrivateKeyDer::Pkcs8(z.signing_key.serialize_der().into());
    // Der Nachbau braucht keine Verschlüsselung gegen Quantenrechner.
    #[allow(deprecated)]
    // Fest ring: Im ganzen Workspace sind zwei Anbieter eingebaut, dann wählt rustls nicht selbst.
    let config = ServerConfig::builder_with_provider(ring::default_provider().into())
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_no_client_auth()
        .with_single_cert(vec![z.cert.der().clone()], schluessel)
        .unwrap();
    let annahme = TlsAcceptor::from(Arc::new(config));
    let horcher = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let basis = format!("https://localhost:{}", horcher.local_addr().unwrap().port());
    let server = Nachbau::default();
    let s = server.clone();
    tokio::spawn(async move {
        while let Ok((strom, _)) = horcher.accept().await {
            let (s, annahme) = (s.clone(), annahme.clone());
            tokio::spawn(async move {
                if let Ok(strom) = annahme.accept(strom).await {
                    s.bedienen(strom).await;
                }
            });
        }
    });
    let mut skins = Skins::neu(ordner, Adressen::default()).unwrap();
    let wurzel = reqwest::Certificate::from_der(z.cert.der()).unwrap();
    let b = Client::builder().add_root_certificate(wurzel);
    skins.netz.fremd = fremd(b, |ip| ip.is_loopback()).unwrap();
    (server, skins, basis)
}

#[tokio::test]
async fn von_adresse_nur_oeffentlich() {
    let t = tempfile::tempdir().unwrap();
    let (server, skins, basis) = mit_https(t.path()).await;
    let holen = |url: String| {
        let s = skins.clone();
        async move { s.hinzufuegen(&Skinquelle::Adresse(url), None, None).await }
    };
    server.legen("GET /gut", 200, "", png(64, 64));
    server.legen("GET /weiter", 302, "Location: /gut\r\n", "");
    server.legen("GET /kreis", 302, "Location: /kreis\r\n", "");
    server.legen("GET /gross", 200, "", vec![0; SKIN_HOECHSTENS + 1]);
    server.legen("GET /html", 200, "", "<html>");
    assert_eq!(holen(format!("{basis}/gut")).await.unwrap().name, "Skin");
    assert!(holen(format!("{basis}/weiter")).await.is_ok());
    for (i, ziel) in [
        "http://localhost/x",
        "https://10.0.0.1/x",
        "https://169.254.169.254/latest",
        "https://[::ffff:192.168.0.1]/x",
        "https://a:b@localhost/x",
        "file:///etc/passwd",
    ]
    .iter()
    .enumerate()
    {
        server.legen(
            &format!("GET /{i}"),
            302,
            &format!("Location: {ziel}\r\n"),
            "",
        );
        let f = holen(format!("{basis}/{i}")).await;
        // file: verwirft schon reqwest und liefert die Umleitung selbst.
        let erlaubt = matches!(
            f,
            Err(Fehler::AdresseUnerlaubt | Fehler::Kern(Kern::NichtGefunden { .. }))
        );
        assert!(erlaubt, "{ziel} {f:?}");
    }
    assert!(matches!(
        holen(format!("{basis}/kreis")).await,
        Err(Fehler::AdresseUnerlaubt)
    ));
    for weg in ["gross", "html"] {
        let f = holen(format!("{basis}/{weg}")).await;
        assert!(matches!(f, Err(Fehler::KeinSkin)), "{weg}");
    }
    assert!(holen(format!("{basis}/fehlt")).await.is_err());

    // Mit der echten Prüfung kommt schon der Name nicht durch.
    let bisher = server.anzahl();
    let echt = Skins::neu(t.path(), Adressen::default()).unwrap();
    for url in [
        format!("{basis}/gut"),
        "http://example.org/a.png".into(),
        "https://127.0.0.1/a".into(),
        "https://2130706433/a".into(),
        "https://0x7f.1/a".into(),
        "https://[::1]/a".into(),
        "https://u:p@example.org/a".into(),
        "quatsch".into(),
    ] {
        let f = echt
            .hinzufuegen(&Skinquelle::Adresse(url.clone()), None, None)
            .await;
        assert!(matches!(f, Err(Fehler::AdresseUnerlaubt)), "{url}");
    }
    assert_eq!(server.anzahl(), bisher);
    assert_eq!(server.letzte().0, "GET /fehlt");
}
