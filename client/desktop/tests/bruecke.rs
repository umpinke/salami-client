//! Die Befehlsliste steht an drei Stellen: im Programm, in den Rechten und in der Oberfläche.

use salami_desktop::befehlsliste::NAMEN;
use std::collections::BTreeSet;

fn vergleichen(wo: &str, gefunden: Vec<String>) {
    let da: BTreeSet<_> = gefunden.iter().map(String::as_str).collect();
    let soll: BTreeSet<_> = NAMEN.iter().copied().collect();
    assert_eq!(da.len(), gefunden.len(), "{wo}: etwas steht doppelt");
    let fehlt: Vec<_> = soll.difference(&da).collect();
    let zu_viel: Vec<_> = da.difference(&soll).collect();
    assert!(
        fehlt.is_empty() && zu_viel.is_empty(),
        "{wo}: fehlt {fehlt:?}, zu viel {zu_viel:?}"
    );
}

#[test]
fn oberflaeche_kennt_genau_diese_befehle() {
    let ts = include_str!("../../ui/src/bruecke/befehle.ts").replace("\r\n", "\n");
    let ab = ts.split_once("export interface Befehle {\n").unwrap().1;
    let block = ab.split_once("\n}").unwrap().0;
    let name = |z: &str| {
        let rest = z.strip_prefix("  ")?;
        let ende = rest.find('(')?;
        let name = &rest[..ende];
        let gut = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_';
        (!name.is_empty() && name.chars().all(gut)).then(|| name.to_owned())
    };
    vergleichen("befehle.ts", block.lines().filter_map(name).collect());
}

#[test]
fn rechte_nennen_genau_diese_befehle() {
    let toml = include_str!("../permissions/befehle.toml");
    let liste = toml.split_once("commands.allow = [").unwrap().1;
    let namen = liste.split('"').skip(1).step_by(2).map(Into::into);
    vergleichen("befehle.toml", namen.collect());
}

#[test]
fn nur_das_hauptfenster_darf_etwas() {
    let text = include_str!("../capabilities/haupt.json");
    let c: serde_json::Value = serde_json::from_str(text).unwrap();
    assert_eq!(c["windows"], serde_json::json!(["haupt"]));
    assert!(c.get("webviews").is_none() && c.get("remote").is_none());
    let andere = std::fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/capabilities"));
    assert_eq!(andere.unwrap().count(), 1);
    // Kein Fremdzugriff auf Dateien, Shell oder das ganze Kernpaket
    for r in c["permissions"].as_array().unwrap() {
        let r = r.as_str().unwrap();
        assert!(
            r == "befehle"
                || r.starts_with("core:event:allow-")
                || r.starts_with("core:window:allow-"),
            "{r}"
        );
    }
}
