use super::*;
use crate::bild::{als_adresse, png};
use hickory_resolver::config::{ConnectionConfig, NameServerConfig, ResolverConfig};
use hickory_resolver::net::runtime::TokioRuntimeProvider;
use serde_json::json;
use std::sync::atomic::{AtomicUsize, Ordering};
use tokio::net::{TcpListener, UdpSocket};

fn abfrage() -> Abfrage {
    Abfrage::neu(None, Duration::from_millis(900))
}

async fn horcher() -> (TcpListener, String) {
    let h = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let a = h.local_addr().unwrap().to_string();
    (h, a)
}

fn antwort(json: &str) -> Vec<u8> {
    let mut inhalt = vec![0];
    varint(json.len() as u32, &mut inhalt);
    inhalt.extend(json.as_bytes());
    paket(&inhalt)
}

/// Liest Handschlag und Frage und liefert Namen und Port aus dem Handschlag.
async fn begruessen(s: &mut TcpStream) -> Option<(String, u16)> {
    let gruss = paket_lesen(s).await.ok()?;
    let mut r = &gruss[..];
    assert_eq!(varint_lesen(&mut r).await.ok()?, 0);
    assert_eq!(varint_lesen(&mut r).await.ok()?, u32::MAX);
    let n = varint_lesen(&mut r).await.ok()? as usize;
    let name = String::from_utf8(r[..n].to_vec()).unwrap();
    let port = u16::from_be_bytes([r[n], r[n + 1]]);
    assert_eq!(&r[n + 2..], [1]);
    assert_eq!(paket_lesen(s).await.ok()?, [0]);
    Some((name, port))
}

/// Server, der auf jede Verbindung dieselben Bytes schickt, danach je nach `offen` schweigt oder schließt.
async fn starr(bytes: Vec<u8>, offen: bool) -> String {
    let (h, a) = horcher().await;
    tokio::spawn(async move {
        while let Ok((mut s, _)) = h.accept().await {
            let bytes = bytes.clone();
            tokio::spawn(async move {
                let _ = s.read(&mut [0; 512]).await;
                let _ = s.write_all(&bytes).await;
                if offen {
                    tokio::time::sleep(Duration::from_secs(30)).await;
                }
            });
        }
    });
    a
}

#[tokio::test]
async fn heutiger_server() {
    let (h, a) = horcher().await;
    let port = h.local_addr().unwrap().port();
    let bild = als_adresse(&png(64, 64));
    let json = json!({
        "version": {"name": "§aPaper 26.3", "protocol": 800},
        "players": {"online": 3, "max": 20, "sample": [{"name": "§6Alex", "id": "x"}, {"id": 1}, 7]},
        "description": {"text": "Hallo ", "extra": [{"text": "Welt", "color": "red"}]},
        "favicon": bild, "enforcesSecureChat": true
    });
    tokio::spawn(async move {
        let (mut s, _) = h.accept().await.unwrap();
        assert_eq!(begruessen(&mut s).await, Some(("127.0.0.1".into(), port)));
        // In Stücken und mit Rechenzeit, die nicht als Ping zählen darf
        tokio::time::sleep(Duration::from_millis(300)).await;
        for t in antwort(&json.to_string()).chunks(700) {
            s.write_all(t).await.unwrap();
            s.flush().await.unwrap();
        }
        let ping = paket_lesen(&mut s).await.ok().unwrap();
        s.write_all(&paket(&ping)).await.unwrap();
    });
    let s = abfrage().status(&a).await.unwrap();
    assert_eq!(s.version.as_deref(), Some("Paper 26.3"));
    assert_eq!(
        (s.protokoll, s.spieler, s.plaetze),
        (Some(800), Some(3), Some(20))
    );
    assert_eq!(s.beispiele, ["Alex"]);
    assert_eq!(s.beschreibung.len(), 2);
    assert_eq!(s.bild, Some(bild));
    assert!((1..250).contains(&s.ping_ms), "{}", s.ping_ms);
}

#[tokio::test]
async fn unvollstaendige_antworten() {
    for (json, spieler) in [
        ("{}", None),
        (r#"{"players":{"online":-5,"max":99999999999}}"#, Some(0)),
        (
            r#"{"players":"x","version":7,"description":null,"favicon":[]}"#,
            None,
        ),
    ] {
        let a = starr(antwort(json), false).await;
        let s = abfrage().status(&a).await.unwrap();
        assert_eq!(s.spieler, spieler);
        assert!(s.bild.is_none() && s.ping_ms > 0);
    }
}

#[tokio::test]
async fn boese_antworten() {
    let mut gelogen = vec![];
    varint(100, &mut gelogen);
    gelogen.push(0);
    varint(u32::MAX, &mut gelogen);
    gelogen.extend([b'x'; 200]);
    for bytes in [
        b"HTTP/1.1 400 Bad Request\r\n\r\n".to_vec(),
        vec![0xff; 100],
        vec![0; 10],
        vec![0xff, 0xff, 0xff, 0x7f, 1],
        vec![5, 0],
        vec![],
        gelogen,
        antwort("[]"),
        antwort("{\"a\":"),
        antwort(&"[".repeat(100_000)),
        // Alter Rauswurf ohne brauchbare Felder
        [&[0xff, 0, 3][..], &utf16("abc")].concat(),
        [&[0xff, 0, 4][..], &utf16("§1\0x")].concat(),
    ] {
        let a = starr(bytes.clone(), false).await;
        let f = abfrage().status(&a).await;
        let anfang = &bytes[..bytes.len().min(20)];
        assert!(
            matches!(f, Err(Fehler::ServerUnverstaendlich { .. })),
            "{anfang:?} {f:?}"
        );
    }
}

#[tokio::test]
async fn stumme_und_tropfende_server() {
    let start = Instant::now();
    let a = starr(vec![], true).await;
    let f = abfrage().status(&a).await;
    assert!(matches!(f, Err(Fehler::ServerStumm { .. })));
    // Ein Byte nach dem anderen hält uns nicht fest.
    let (h, a) = horcher().await;
    tokio::spawn(async move {
        while let Ok((mut s, _)) = h.accept().await {
            tokio::spawn(async move {
                let ganz = antwort(&format!("{{\"a\":\"{}\"}}", "x".repeat(5000)));
                for b in ganz {
                    if s.write_all(&[b]).await.is_err() {
                        return;
                    }
                    tokio::time::sleep(Duration::from_millis(20)).await;
                }
            });
        }
    });
    let f = abfrage().status(&a).await;
    assert!(matches!(f, Err(Fehler::ServerStumm { .. })));
    // Niemand da
    let (h, a) = horcher().await;
    drop(h);
    let f = abfrage().status(&a).await;
    assert!(matches!(f, Err(Fehler::ServerStumm { .. })));
    assert!(start.elapsed() < Duration::from_secs(6));
    let f = abfrage().status("gibt-es-nicht.invalid").await;
    assert!(matches!(f, Err(Fehler::ServerUnbekannt { .. })));
}

/// Vor 1.7: heutiger Handschlag wird fallen gelassen, die alte Frage beantwortet.
async fn alter_server(ganz_alt: bool, text: &'static str) -> String {
    let (h, a) = horcher().await;
    tokio::spawn(async move {
        while let Ok((mut s, _)) = h.accept().await {
            let mut b = vec![0; 512];
            let n = s.read(&mut b).await.unwrap_or(0);
            let passt = if ganz_alt {
                b[..n] == [0xfe]
            } else {
                b.starts_with(&[0xfe, 1, 0xfa])
            };
            if passt {
                let t = utf16(text);
                let kopf = [&[0xff][..], &(t.len() as u16 / 2).to_be_bytes()].concat();
                let _ = s.write_all(&[kopf, t].concat()).await;
            }
        }
    });
    a
}

#[tokio::test]
async fn alte_server() {
    let a = alter_server(false, "§1\x0074\x001.6.2\0§aAlter Server\x005\x0010").await;
    let s = abfrage().status(&a).await.unwrap();
    assert_eq!(
        (s.protokoll, s.version.as_deref()),
        (Some(74), Some("1.6.2"))
    );
    assert_eq!((s.spieler, s.plaetze), (Some(5), Some(10)));
    assert_eq!(s.beschreibung[0].text, "Alter Server");
    let a = alter_server(true, "A Minecraft Server§0§20").await;
    let s = abfrage().status(&a).await.unwrap();
    assert_eq!(
        (s.protokoll, s.spieler, s.plaetze),
        (None, Some(0), Some(20))
    );
    assert_eq!(s.beschreibung[0].text, "A Minecraft Server");
}

#[test]
fn lange_anfrage_wie_im_wiki() {
    let b = lange_anfrage(&Adresse::lesen("ab:255").unwrap());
    assert_eq!(b[..5], [0xfe, 1, 0xfa, 0, 11]);
    assert_eq!(b[27..], [0, 11, 74, 0, 2, 0, b'a', 0, b'b', 0, 0, 0, 255]);
}

#[test]
fn adressen() {
    for (roh, soll) in [
        ("Play.Example.org", "play.example.org"),
        (" a.de:25565 ", "a.de"),
        ("a.de.:1", "a.de:1"),
        ("münchen.de", "xn--mnchen-3ya.de"),
        ("1.2.3.4:5", "1.2.3.4:5"),
        ("::1", "[::1]"),
        ("[2001:db8::1]:7", "[2001:db8::1]:7"),
        ("[::1]", "[::1]"),
        ("mein_server", "mein_server"),
    ] {
        assert_eq!(Adresse::lesen(roh).unwrap().to_string(), soll, "{roh}");
    }
    let lang = "a".repeat(300);
    for boese in [
        "", " ", ":25565", "a:", "a:0", "a:65536", "a:+5", "a:x", "a b", "a/b", "http://a", "[::1",
        "a:1:2", "a@b", "a\0", ".", &lang,
    ] {
        assert!(Adresse::lesen(boese).is_err(), "{boese:?}");
    }
}

#[tokio::test]
async fn ipv6() {
    let Ok(h) = TcpListener::bind("[::1]:0").await else {
        return;
    };
    let a = h.local_addr().unwrap().to_string();
    tokio::spawn(async move {
        let (mut s, _) = h.accept().await.unwrap();
        assert_eq!(begruessen(&mut s).await.unwrap().0, "::1");
        s.write_all(&antwort("{}")).await.unwrap();
    });
    assert!(abfrage().status(&a).await.is_ok());
}

/// Namensserver, der auf jede Frage dieselben SRV-Einträge nennt: Rang, Gewicht, Port, Ziel.
async fn namensserver(eintraege: Vec<(u16, u16, u16, &'static str)>) -> TokioResolver {
    let u = UdpSocket::bind("127.0.0.1:0").await.unwrap();
    let ort = u.local_addr().unwrap();
    tokio::spawn(async move {
        let mut b = [0; 512];
        while let Ok((n, von)) = u.recv_from(&mut b).await {
            // Kopf zwölf Bytes, dann Name bis zur Null, Art und Klasse
            let ende = 12 + b[12..n].iter().position(|b| *b == 0).unwrap() + 5;
            let mut raus = b[..ende].to_vec();
            raus[2..4].copy_from_slice(&[0x81, 0x80]);
            raus[6..8].copy_from_slice(&(eintraege.len() as u16).to_be_bytes());
            raus[8..12].fill(0);
            for (rang, gewicht, port, ziel) in &eintraege {
                let mut d = vec![];
                for z in [rang, gewicht, port] {
                    d.extend(z.to_be_bytes());
                }
                for t in ziel.split('.').filter(|t| !t.is_empty()) {
                    d.push(t.len() as u8);
                    d.extend(t.as_bytes());
                }
                d.push(0);
                raus.extend([0xc0, 12, 0, 33, 0, 1, 0, 0, 0, 60]);
                raus.extend((d.len() as u16).to_be_bytes());
                raus.extend(d);
            }
            let _ = u.send_to(&raus, von).await;
        }
    });
    let mut weg = ConnectionConfig::udp();
    weg.port = ort.port();
    let server = NameServerConfig::new(ort.ip(), true, vec![weg]);
    TokioResolver::builder_with_config(
        ResolverConfig::from_name_servers(vec![server]),
        TokioRuntimeProvider::default(),
    )
    .build()
    .unwrap()
}

#[tokio::test]
async fn srv_eintrag() {
    let (h, a) = horcher().await;
    let port = h.local_addr().unwrap().port();
    tokio::spawn(async move {
        while let Ok((mut s, _)) = h.accept().await {
            if begruessen(&mut s).await == Some(("localhost".into(), port)) {
                s.write_all(&antwort(r#"{"version":{"name":"SRV"}}"#))
                    .await
                    .unwrap();
            }
        }
    });
    let eintraege = vec![
        (10, 50, 1, "falsch.invalid"),
        (5, 1, 2, "falsch.invalid"),
        (5, 9, port, "localhost"),
    ];
    let namen = namensserver(eintraege).await;
    let mit = Abfrage::neu(Some(namen), Duration::from_secs(2));
    let s = mit.status("play.salami.test").await.unwrap();
    assert_eq!(s.version.as_deref(), Some("SRV"));
    // Mit eigenem Port gilt der Eintrag nicht.
    let f = mit.status("play.salami.test:4").await;
    assert!(matches!(f, Err(Fehler::ServerUnbekannt { .. })));
    // „.“ heißt: kein Dienst. Dann zählt die Adresse selbst.
    let keiner = namensserver(vec![(0, 0, 0, ".")]).await;
    let ohne = Abfrage::neu(Some(keiner), Duration::from_secs(2));
    let ziel = Adresse::lesen("play.salami.test").unwrap();
    assert_eq!(ohne.srv(&ziel).await, ziel);
    drop(a);
}

#[tokio::test]
async fn hoechstens_acht_gleichzeitig() {
    static OFFEN: AtomicUsize = AtomicUsize::new(0);
    static MEISTE: AtomicUsize = AtomicUsize::new(0);
    let (h, a) = horcher().await;
    tokio::spawn(async move {
        while let Ok((mut s, _)) = h.accept().await {
            tokio::spawn(async move {
                begruessen(&mut s).await.unwrap();
                MEISTE.fetch_max(OFFEN.fetch_add(1, Ordering::SeqCst) + 1, Ordering::SeqCst);
                tokio::time::sleep(Duration::from_millis(50)).await;
                OFFEN.fetch_sub(1, Ordering::SeqCst);
                s.write_all(&antwort("{}")).await.unwrap();
            });
        }
    });
    let b = abfrage();
    let alle = (0..30).map(|_| {
        let (b, a) = (b.clone(), a.clone());
        async move { b.status(&a).await }
    });
    let alle = futures_util::future::join_all(alle).await;
    assert!(alle.iter().all(Result::is_ok));
    assert_eq!(MEISTE.load(Ordering::SeqCst), GLEICHZEITIG);
}

/// Echter öffentlicher Server; nur von Hand: `./bauen.sh test -p salami-welten -- --ignored`
#[tokio::test]
#[ignore]
async fn oeffentlicher_server() {
    let s = Abfrage::default().status("mc.hypixel.net").await.unwrap();
    println!("{:?} {:?} {} ms", s.version, s.spieler, s.ping_ms);
    assert!(s.plaetze.unwrap() > 0 && s.bild.is_some());
}
