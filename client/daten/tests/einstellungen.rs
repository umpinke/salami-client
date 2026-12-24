mod hilfe;

use hilfe::*;
use salami_daten::einstellungen::{Einstellungen, Einstellungsdatei};
use salami_daten::modell::Speicher;
use salami_daten::{Bestaetigung, Fehler};
use serde_json::{json, Value};

#[test]
fn unbekanntes_und_unpassendes_bleibt_in_der_datei() {
    let t = tempfile::tempdir().unwrap();
    let pfad = t.path().join("launcher_config.json");
    let alt = json!({
        "version": 1, "concurrent_downloads": 99, "salami_theme": {"neu": 1}, "enable_analytics": false,
        "clips": {"enabled": true, "game_volume": 1, "hotkey_save": "F8"}, "log_level": "laut",
        "hooks": {"pre_launch": null, "wrapper": "gamemoderun", "post_exit": 7},
        "global_memory_settings": {"min": 1024, "max": 64000}, "auto_check_updates": false,
    });
    datei(&pfad, &format!("\u{feff}{alt}"));
    let e = Einstellungsdatei::neu(t.path(), Some(16000));
    let w = e.laden().unwrap().werte;
    assert_eq!(
        (w.concurrent_downloads, w.log_level.as_str()),
        (10, "debug")
    );
    assert_eq!(
        w.global_memory_settings,
        Speicher {
            min: 1024,
            max: 16000
        }
    );
    assert_eq!(w.hooks.wrapper.as_deref(), Some("gamemoderun"));
    assert!(!w.auto_check_updates && w.salami_theme.is_none());

    e.aendern(None, |w| w.hide_on_process_start = true).unwrap();
    let mut soll = alt.clone();
    soll["hide_on_process_start"] = json!(true);
    assert_eq!(serde_json::from_str::<Value>(&lesen(&pfad)).unwrap(), soll);
    e.aendern(None, |w| w.salami_theme = Some(true)).unwrap();
    assert_eq!(e.laden().unwrap().werte.salami_theme, Some(true));
}

#[test]
fn kaputte_datei_wird_gesichert() {
    let t = tempfile::tempdir().unwrap();
    let pfad = t.path().join("launcher_config.json");
    let e = Einstellungsdatei::neu(t.path(), None);
    assert_eq!(e.laden().unwrap().werte, Einstellungen::default());
    assert!(!pfad.exists());
    datei(&pfad, "{\"version\": 1, ");
    let g = e.laden().unwrap();
    assert_eq!(g.werte, Einstellungen::default());
    assert_eq!(lesen(g.kaputt.unwrap()), "{\"version\": 1, ");
    e.aendern(None, |_| {}).unwrap();
    let neu: Value = serde_json::from_str(&lesen(&pfad)).unwrap();
    assert_eq!(neu["concurrent_downloads"], 5);
    assert_eq!(neu["global_custom_jvm_args"], Value::Null);
    assert!(neu.get("salami_theme").is_none());
    assert_eq!(neu["profile_grouping_criterion"], "group");
}

#[test]
fn befehle_brauchen_bestaetigung() {
    let t = tempfile::tempdir().unwrap();
    let e = Einstellungsdatei::neu(t.path(), None);
    let setzen = |w: &mut Einstellungen| {
        w.hooks.pre_launch = Some("calc".into());
        w.global_custom_jvm_args = Some("-Xmn1G -agentpath:x".into());
        w.custom_game_directory = Some(t.path().into());
    };
    let Err(Fehler::BestaetigungNoetig { risiken }) = e.aendern(None, setzen) else {
        panic!()
    };
    assert_eq!(risiken.len(), 3);
    let ja = Bestaetigung::erfragen(risiken, |_| true);
    e.aendern(ja.as_ref(), setzen).unwrap();
    e.aendern(None, |w| w.log_level = "info".into()).unwrap();
    assert_eq!(e.laden().unwrap().werte.hooks.pre_launch.unwrap(), "calc");
}

#[test]
fn gleichzeitige_aenderungen_gehen_nicht_verloren() {
    let t = tempfile::tempdir().unwrap();
    std::thread::scope(|s| {
        for n in 0..4 {
            let ort = t.path();
            s.spawn(move || {
                let e = Einstellungsdatei::neu(ort, None);
                for i in 0..10 {
                    e.aendern(None, |w| {
                        w.weitere.insert(format!("x{n}_{i}"), json!(1));
                    })
                    .unwrap();
                }
            });
        }
    });
    let w = Einstellungsdatei::neu(t.path(), None)
        .laden()
        .unwrap()
        .werte;
    assert_eq!(w.weitere.len(), 40);
}
