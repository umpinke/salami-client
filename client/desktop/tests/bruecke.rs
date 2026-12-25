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

/// Im Vertrag, aber noch nicht im Programm. Wer einen Befehl umsetzt, streicht ihn hier; am Ende sind beide Listen leer.
const FEHLT_DIENSTE: &[&str] = &[
    "katalog_lesen",
    "belohnungen_lesen",
    "angelegtes_lesen",
    "angelegtes_aendern",
    "salamicapes_liste",
    "salamicape_hinzufuegen",
    "salamicape_umbenennen",
    "salamicape_loeschen",
    "salamicape_waehlen",
    "salamicape_einreichen",
    "salamicape_vorlage_speichern",
    "galerie_lesen",
    "galerie_uebernehmen",
    "galerie_melden",
    "freunde_stand",
    "freunde_schalten",
    "freunde_anrufe_schalten",
    "freunde_verbinden",
    "freund_anfragen",
    "freund_annehmen",
    "freund_ablehnen",
    "freund_entfernen",
    "freund_skin",
    "chat_lesen",
    "chat_gelesen",
    "chat_senden",
    "chat_anhang_senden",
    "chat_anhang_laden",
    "chat_anhang_speichern",
    "anruf_ticket",
    "anruf_ablehnen",
    "anruf_mikrofon",
    "teilen_vorschau",
    "teilen_erstellen",
    "teilen_liste",
    "teilen_aendern",
    "teilen_loeschen",
    "teilen_einloesen",
    "app_stand",
    "app_koppeln",
    "app_koppeln_beenden",
    "app_geraete",
    "app_geraet_trennen",
    "app_alles_loeschen",
    "quests_lesen",
    "quests_schalten",
    "quest_abholen",
    "online_zahl",
];
const FEHLT_NEUES: &[&str] = &[
    "update_stand",
    "update_suchen",
    "update_installieren",
    "update_neuigkeiten",
    "kanal_stand",
    "modstand_lesen",
    "modstand_suchen",
    "discord_stand",
];

/// Namen der Methoden einer Schnittstelle in TypeScript
fn methoden(ts: &str, schnittstelle: &str) -> Vec<String> {
    let ts = ts.replace("\r\n", "\n");
    let ab = ts.split_once(&format!("export interface {schnittstelle} "));
    let block = ab.unwrap().1.split_once("{\n").unwrap().1;
    let block = block.split_once("\n}").unwrap().0;
    let name = |z: &str| {
        let rest = z.strip_prefix("  ")?;
        let ende = rest.find('(')?;
        let name = &rest[..ende];
        let gut = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_';
        (!name.is_empty() && name.chars().all(gut)).then(|| name.to_owned())
    };
    block.lines().filter_map(name).collect()
}

#[test]
fn oberflaeche_kennt_genau_diese_befehle() {
    let befehle = include_str!("../../ui/src/bruecke/befehle.ts");
    assert!(befehle.contains("export interface Befehle extends Dienstbefehle, Neuesbefehle {"));
    let mut da = methoden(befehle, "Befehle");
    for (ts, schnittstelle, fehlt) in [
        (
            include_str!("../../ui/src/bruecke/dienste.ts"),
            "Dienstbefehle",
            FEHLT_DIENSTE,
        ),
        (
            include_str!("../../ui/src/bruecke/neues.ts"),
            "Neuesbefehle",
            FEHLT_NEUES,
        ),
    ] {
        let alle = methoden(ts, schnittstelle);
        for f in fehlt {
            assert!(alle.iter().any(|n| n == f), "{f} steht nicht im Vertrag");
            assert!(!NAMEN.contains(f), "{f} ist umgesetzt: hier streichen");
        }
        da.extend(alle.into_iter().filter(|n| !fehlt.contains(&n.as_str())));
    }
    vergleichen("Oberfläche", da);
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
