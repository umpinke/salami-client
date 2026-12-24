//! Der CurseForge-Schlüssel mit echten Rechnernamen über TLS. Ein kleiner Proxy spielt alle Rechner.
//! Ein eigenes Testprogramm mit nur einem Test, weil Proxy und Zertifikat über die Umgebung kommen.

use salami_core::laden::{Auftrag, Lader};
use salami_core::{Abbruch, Fehler, Ordner, Schritt, Sprache};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio_rustls::rustls::crypto::ring;
use tokio_rustls::rustls::pki_types::PrivateKeyDer;
use tokio_rustls::rustls::ServerConfig;
use tokio_rustls::TlsAcceptor;

const SCHLUESSEL: &str = "streng-geheim-42";
const EDGE: &str = "edge.forgecdn.net";
const MEDIA: &str = "mediafilez.forgecdn.net";

async fn kopf_lesen(s: &mut (impl AsyncRead + Unpin)) -> String {
    let mut kopf = vec![];
    while !kopf.ends_with(b"\r\n\r\n") {
        match s.read_u8().await {
            Ok(b) => kopf.push(b),
            Err(_) => break,
        }
    }
    String::from_utf8(kopf).unwrap()
}

#[tokio::test]
async fn schluessel_geht_nur_an_curseforge() {
    let o = tempfile::tempdir().unwrap();
    let aehnlich = "edge.forgecdn.net.boese.example";
    let namen = [EDGE, MEDIA, "boese.example", aehnlich].map(String::from);
    let zertifikat = rcgen::generate_simple_self_signed(namen).unwrap();
    let pem = o.path().join("wurzel.pem");
    std::fs::write(&pem, zertifikat.cert.pem()).unwrap();
    #[allow(deprecated)] // nur für den nachgebauten Rechner
    let tls = ServerConfig::builder_with_provider(ring::default_provider().into())
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_no_client_auth()
        .with_single_cert(
            vec![zertifikat.cert.der().clone()],
            PrivateKeyDer::try_from(zertifikat.signing_key.serialize_der()).unwrap(),
        )
        .unwrap();
    let annehmen = TlsAcceptor::from(Arc::new(tls));
    let horcher = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let proxy = format!("http://{}", horcher.local_addr().unwrap());
    // Je Anfrage: Rechner, Pfad, Schlüssel dabei?
    let gesehen: Arc<Mutex<Vec<(String, String, bool)>>> = Default::default();
    let g = gesehen.clone();
    tokio::spawn(async move {
        while let Ok((mut roh, _)) = horcher.accept().await {
            let (annehmen, g) = (annehmen.clone(), g.clone());
            tokio::spawn(async move {
                let ziel = kopf_lesen(&mut roh).await;
                let mut worte = ziel.split_whitespace();
                if worte.next() != Some("CONNECT") {
                    // Unverschlüsselte Anfrage: darf es nie geben.
                    let schluessel = ziel.contains(SCHLUESSEL);
                    g.lock().unwrap().push((ziel, "http".into(), schluessel));
                    return;
                }
                let rechner = worte.next().unwrap().trim_end_matches(":443").to_owned();
                roh.write_all(b"HTTP/1.1 200 OK\r\n\r\n").await.unwrap();
                let Ok(mut s) = annehmen.accept(roh).await else {
                    return;
                };
                let kopf = kopf_lesen(&mut s).await;
                let pfad = kopf.split(' ').nth(1).unwrap().to_owned();
                let schluessel = kopf.contains(&format!("x-api-key: {SCHLUESSEL}"));
                g.lock().unwrap().push((rechner, pfad.clone(), schluessel));
                // `/nach/<Ziel>` leitet um, `/status/<Zahl>` antwortet so, alles andere ist die Datei.
                let antwort = if let Some(ziel) = pfad.strip_prefix("/nach/") {
                    format!("HTTP/1.1 302 X\r\nLocation: {ziel}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                } else if let Some(status) = pfad.strip_prefix("/status/") {
                    format!("HTTP/1.1 {status} X\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                } else {
                    "HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok".into()
                };
                let _ = s.write_all(antwort.as_bytes()).await;
                let _ = s.shutdown().await;
            });
        }
    });
    std::env::set_var("SSL_CERT_FILE", &pem);
    std::env::set_var("HTTPS_PROXY", &proxy);
    std::env::set_var("HTTP_PROXY", &proxy);
    std::env::remove_var("NO_PROXY");
    std::env::remove_var("no_proxy");

    let ordner = Ordner::neu(o.path()).unwrap();
    let ohne = Lader::neu(&ordner, Arc::new(|_| {}), Abbruch::new()).unwrap();
    let mut mit = ohne.clone().curseforge_schluessel(Some(SCHLUESSEL));
    mit.pause = Duration::from_millis(1);
    let laden = |l: &Lader, url: String| {
        let l = l.clone();
        let auftrag = Auftrag {
            url,
            ziel: o.path().join("ziel"),
            summe: None,
            groesse: Some(2),
            gruendlich: false,
        };
        let gesehen = gesehen.clone();
        async move {
            let _ = std::fs::remove_file(&auftrag.ziel);
            let r = l.alle(Schritt::Mods, vec![auftrag]).await;
            (r, std::mem::take(&mut *gesehen.lock().unwrap()))
        }
    };
    let wer = |l: &[(String, String, bool)]| -> Vec<(String, bool)> {
        l.iter().map(|(r, _, s)| (r.clone(), *s)).collect()
    };
    let soll = |l: &[(&str, bool)]| -> Vec<(String, bool)> {
        l.iter().map(|(r, s)| (r.to_string(), *s)).collect()
    };

    // Direkt und über die übliche Umleitung kommt er an.
    let (r, g) = laden(&mit, format!("https://{EDGE}/nach/https://{MEDIA}/a.jar")).await;
    assert_eq!(r.unwrap(), 1);
    assert_eq!(wer(&g), soll(&[(EDGE, true), (MEDIA, true)]));
    // Fremde und ähnlich heißende Ziele bekommen die Anfrage ohne ihn, der Rückweg wieder mit.
    for fremd in ["boese.example", aehnlich] {
        let (r, g) = laden(&mit, format!("https://{EDGE}/nach/https://{fremd}/a.jar")).await;
        assert_eq!(r.unwrap(), 1);
        assert_eq!(wer(&g), soll(&[(EDGE, true), (fremd, false)]));
        let (_, g) = laden(&mit, format!("https://{fremd}/nach/https://{EDGE}/a.jar")).await;
        assert_eq!(wer(&g), soll(&[(fremd, false), (EDGE, true)]));
    }
    // Ohne Schlüssel geht auch keiner mit.
    let (_, g) = laden(&ohne, format!("https://{EDGE}/a.jar")).await;
    assert_eq!(wer(&g), soll(&[(EDGE, false)]));

    // Herabstufen auf http wird gar nicht erst angefragt, und kein Fehler verrät den Schlüssel.
    let mut fehler = vec![];
    for ziel in [format!("http://{EDGE}/a"), "http://127.0.0.1:1/a".into()] {
        let (r, g) = laden(&mit, format!("https://{EDGE}/nach/{ziel}")).await;
        assert_eq!(wer(&g), soll(&[(EDGE, true)]));
        fehler.push(r.unwrap_err());
    }
    let (r, g) = laden(&mit, format!("http://{EDGE}/a.jar")).await;
    assert!(g.is_empty());
    fehler.push(r.unwrap_err());
    // Umleitung ohne Rechnernamen bleibt beim selben; im Kreis endet sie mit einem Fehler.
    let (r, g) = laden(&mit, format!("https://{EDGE}/nach//nach//a.jar")).await;
    assert_eq!(r.unwrap(), 1);
    assert_eq!(wer(&g), soll(&[(EDGE, true); 3]));
    let (r, _) = laden(&mit, format!("https://{EDGE}/nach//nach/x")).await;
    fehler.push(r.unwrap_err());
    for status in [401, 403, 404] {
        let (r, g) = laden(&mit, format!("https://{EDGE}/status/{status}")).await;
        assert_eq!(g.len(), 1);
        let f = r.unwrap_err();
        assert!(matches!(f, Fehler::NichtGefunden { .. }), "{f:?}");
        fehler.push(f);
    }
    fehler.push(
        laden(&mit, format!("https://{EDGE}/status/503"))
            .await
            .0
            .unwrap_err(),
    );
    for f in fehler {
        let texte = format!("{f:?} {f} {:?}", f.meldung(Sprache::Englisch));
        assert!(!texte.contains(SCHLUESSEL), "{texte}");
    }
}
