//! Lokaler Update-Server zum Ausprobieren im echten Fenster, mit eigenen Schlüsseln:
//! `./bauen.sh run -p salami-neues --example probeserver -- <gut|langsam|aktuell|fehler|haengt|signatur>`
//! Gibt die Umgebung für den Entwicklungsbau aus und läuft bis Strg+C.

#[path = "../tests/hilfe/mod.rs"]
mod hilfe;

use hilfe::{sha256, Antwort::*, Schluessel, Server};
use serde_json::json;
use std::time::Duration;

#[tokio::main]
async fn main() {
    let art = std::env::args().nth(1).unwrap_or_else(|| "gut".into());
    let (server, schluessel) = (Server::neu().await, Schluessel::neu());
    let a = schluessel.adressen(&server.basis);
    println!("export SALAMI_NEUES={}", server.basis);
    println!("export SALAMI_UPDATE_SCHLUESSEL={}", a.update_schluessel);
    println!("export SALAMI_MOD_SCHLUESSEL={}", a.mod_schluessel);

    let version = if art == "aktuell" { "0.1.0" } else { "9.9.9" };
    let mut paket = b"\x7fELF".to_vec();
    paket.resize(48_000_000, 7);
    let mut signatur = schluessel.paket(&paket, &format!("timestamp:1\tversion:{version}"));
    if art == "signatur" {
        signatur = Schluessel::neu().paket(&paket, &format!("version:{version}"));
    }
    let ziel = json!({"url": format!("{}/paket", server.basis), "signature": signatur});
    let grund = format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH);
    let latest = json!({"version": version, "notes": "**Neu:** Probe", "platforms": {grund: ziel}});
    // Etwas gebremst, damit im Fenster auch das Suchen zu sehen ist
    let langsam = |d: Vec<u8>| Langsam(d, Duration::from_millis(350));
    let latest = match art.as_str() {
        "fehler" => langsam(b"<html>Bitte im WLAN anmelden</html>".to_vec()),
        "haengt" => Haengt,
        _ => langsam(latest.to_string().into_bytes()),
    };
    server.legen("/releases/latest/download/latest.json", latest);
    server.legen(
        "/paket",
        match art.as_str() {
            "langsam" => Langsam(paket, Duration::from_secs(2)),
            _ => Gut(paket),
        },
    );

    let jar = hilfe::mod_jar("9.9.9+1.21.11");
    let summe = sha256(&jar);
    let liste = json!({"format": 1, "channel": "stable", "sequence": 1, "mod_version": "9.9.9", "jars": {
        "1.21.11": {"file": "salami-core-1.21.11.jar", "url": format!("{}/jar", server.basis),
                    "sha256": summe, "size": jar.len(), "minecraft": ["1.21.11"]}}});
    server.legen("/jar", Gut(jar));
    let liste = Gut(schluessel.liste(&liste));
    server.legen("/releases/download/mod-latest/mod-manifest.json", liste);

    let mut bisher = 0;
    loop {
        tokio::time::sleep(Duration::from_millis(200)).await;
        let fragen = server.fragen();
        for f in &fragen[bisher..] {
            eprintln!("{f}");
        }
        bisher = fragen.len();
    }
}
