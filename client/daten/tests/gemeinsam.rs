#![cfg(unix)]
mod hilfe;

use hilfe::*;
use salami_core::Abbruch;
use salami_daten::modell::*;
use salami_daten::profile::Auswahl;
use salami_daten::{Bestaetigung, Daten, Fehler};
use serde_json::json;
use std::fs;
use uuid::Uuid;

fn satz(id: &str, ziele: serde_json::Value) -> Gemeinsam {
    serde_json::from_value(json!({"id": id, "name": id, "targets": ziele})).unwrap()
}

fn ordnerziel(pfad: &str) -> serde_json::Value {
    json!({"id": pfad, "path": pfad, "kind": {"type": "dir_link"}})
}

fn mit_satz(f: &Feld, g: &Gemeinsam, namen: &[&str]) -> (Daten, Vec<Uuid>) {
    let d = f.daten();
    d.gemeinsame_speichern(g, None).unwrap();
    let ids = namen
        .iter()
        .map(|n| {
            let id = d.anlegen(profil(n), &[], None).unwrap().id;
            d.zuordnen(id, &g.id).unwrap();
            id
        })
        .collect();
    (d, ids)
}

#[test]
fn welten_teilen_ohne_verlust() {
    let f = Feld::neu();
    let (d, ids) = mit_satz(&f, &satz("s", json!([ordnerziel("saves")])), &["A", "B"]);
    datei(&f.profile("A/saves/Eins/level.dat"), "a1");
    datei(&f.profile("A/saves/Beide/level.dat"), "a2");
    datei(&f.profile("B/saves/Zwei/level.dat"), "b1");
    datei(&f.profile("B/saves/Beide/level.dat"), "b2");
    assert!(d.vor_dem_spiel(ids[0]).unwrap().is_empty());
    assert_eq!(d.vor_dem_spiel(ids[1]).unwrap().len(), 1);
    assert!(d.vor_dem_spiel(ids[1]).unwrap().is_empty());
    let original = f.meta("sync_packs/s/master/saves");
    assert_eq!(namen(&original), ["Beide", "Eins", "Zwei"]);
    assert_eq!(lesen(f.profile("A/saves/Beide/level.dat")), "a2");
    let beiseite = namen(f.profile("B"))
        .into_iter()
        .find(|n| n.starts_with("saves.eigene-"))
        .unwrap();
    assert_eq!(
        lesen(f.profile("B").join(beiseite).join("Beide/level.dat")),
        "b2"
    );

    // Kopie: Verknüpfung nicht mitkopiert, aber weiter geteilt.
    let k = d
        .kopieren(ids[0], "K", &Auswahl::Alles, &Abbruch::new(), &|_| {})
        .unwrap()
        .profil;
    assert!(!f.profile("K/saves").exists());
    d.vor_dem_spiel(k.id).unwrap();
    assert_eq!(namen(f.profile("K/saves")).len(), 3);

    // Endgültig löschen lässt das Original in Ruhe.
    let g = d.loeschen(k.id).unwrap();
    d.endgueltig_loeschen(&g.name).unwrap();
    assert_eq!(namen(&original).len(), 3);

    assert!(d.gemeinsame_entfernen("s").is_err());
    d.loesen(ids[0], "s", true, &Abbruch::new()).unwrap();
    d.loesen(ids[1], "s", false, &Abbruch::new()).unwrap();
    assert!(!f.profile("A/saves").is_symlink());
    datei(&f.profile("A/saves/Eins/level.dat"), "neu");
    assert_eq!(lesen(original.join("Eins/level.dat")), "a1");
    assert!(!f.profile("B/saves").exists());
    d.gemeinsame_entfernen("s").unwrap();
    let rest = namen(f.meta("sync_packs"));
    assert!(rest[0].starts_with("s.entfernt-"), "{rest:?}");
    assert_eq!(
        lesen(
            f.meta("sync_packs")
                .join(&rest[0])
                .join("master/saves/Eins/level.dat")
        ),
        "a1"
    );
}

#[test]
fn eigene_verknuepfungen_und_umzug() {
    let f = Feld::neu();
    let g = satz("s", json!([ordnerziel("saves"), ordnerziel("config/x")]));
    let (d, ids) = mit_satz(&f, &g, &["A"]);
    let fremd = f.temp.path().join("fremd");
    datei(&fremd.join("x/a"), "a");
    link(&fremd, &f.profile("A/config"));
    // Verknüpfung von einem Stick, der vorher anders hieß.
    link(
        std::path::Path::new("/weg/meta/sync_packs/s/master/saves"),
        &f.profile("A/saves"),
    );
    datei(&f.meta("sync_packs/s/master/saves/W/level.dat"), "w");
    assert_eq!(d.vor_dem_spiel(ids[0]).unwrap().len(), 1);
    assert_eq!(lesen(f.profile("A/saves/W/level.dat")), "w");
    assert_eq!(namen(&fremd), ["x"]);
    assert!(!fremd.join("x").is_symlink());
    d.loesen(ids[0], "s", true, &Abbruch::new()).unwrap();
    assert_eq!(lesen(fremd.join("x/a")), "a");
}

#[test]
fn verbotene_ziele_und_fremde_orte() {
    let f = Feld::neu();
    let d = f.daten();
    for pfad in ["mods", "Versions/x", "../x", "/etc", ""] {
        let g = satz("s", json!([ordnerziel(pfad)]));
        assert!(d.gemeinsame_speichern(&g, None).is_err(), "{pfad}");
    }
    assert!(d
        .gemeinsame_speichern(&satz("../s", json!([])), None)
        .is_err());
    let aussen = f.temp.path().join("außen");
    let mut g = satz("s", json!([ordnerziel("saves")]));
    g.targets[0].external_path = Some(aussen.to_str().unwrap().into());
    let Err(Fehler::BestaetigungNoetig { risiken }) = d.gemeinsame_speichern(&g, None) else {
        panic!()
    };
    let ja = Bestaetigung::erfragen(risiken, |_| true);
    d.gemeinsame_speichern(&g, ja.as_ref()).unwrap();
    let id = d.anlegen(profil("A"), &[], None).unwrap().id;
    d.zuordnen(id, "s").unwrap();
    // Fehlt der Datenträger, startet das Spiel trotzdem und nichts wird angelegt.
    assert_eq!(d.vor_dem_spiel(id).unwrap().len(), 1);
    assert!(!aussen.exists());
    datei(&aussen.join("W/level.dat"), "w");
    assert!(d.vor_dem_spiel(id).unwrap().is_empty());
    assert_eq!(lesen(f.profile("A/saves/W/level.dat")), "w");

    // Ort im selben Ordner: nichts verschieben.
    let innen = f.profile("A/saves2");
    datei(&innen.join("W/level.dat"), "w");
    let mut g = satz("t", json!([ordnerziel("saves2")]));
    g.targets[0].external_path = Some(innen.to_str().unwrap().into());
    let Err(Fehler::BestaetigungNoetig { risiken }) = d.gemeinsame_speichern(&g, None) else {
        panic!()
    };
    let ja = Bestaetigung::erfragen(risiken, |_| true);
    d.gemeinsame_speichern(&g, ja.as_ref()).unwrap();
    d.zuordnen(id, "t").unwrap();
    assert_eq!(d.vor_dem_spiel(id).unwrap().len(), 1);
    assert_eq!(lesen(innen.join("W/level.dat")), "w");
}

#[test]
fn optionen_und_dateien_wandern() {
    let f = Feld::neu();
    let g = satz(
        "s",
        json!([
            {"id": "o", "path": "options.txt", "kind": {"type": "file_merge", "format": "minecraft_options"}},
            {"id": "d", "path": "servers.dat", "kind": {"type": "file_copy"}},
        ]),
    );
    let (d, ids) = mit_satz(&f, &g, &["A", "B"]);
    let opt = |p: &str| f.profile(p).join("options.txt");
    datei(
        &opt("A"),
        "version:1\nlang:de_de\nfov:1\nresourcePacks:[a]\n",
    );
    datei(&opt("B"), "version:2\nlang:en_us\nresourcePacks:[b]\n");
    fs::write(f.profile("A/servers.dat"), [0, 255, 1]).unwrap();
    fs::write(f.profile("B/servers.dat"), [7]).unwrap();
    d.vor_dem_spiel(ids[0]).unwrap();
    d.vor_dem_spiel(ids[1]).unwrap();
    assert_eq!(
        lesen(opt("B")),
        "version:2\nlang:de_de\nresourcePacks:[b]\nfov:1\n"
    );
    assert_eq!(fs::read(f.profile("B/servers.dat")).unwrap(), [0, 255, 1]);
    // Bs verdrängte Dateien liegen als Kopie daneben.
    let kopien: Vec<_> = namen(f.profile("B"))
        .into_iter()
        .filter(|n| n.contains(".eigene-"))
        .collect();
    assert_eq!(kopien.len(), 2, "{kopien:?}");

    fs::write(opt("B"), lesen(opt("B")).replace("fov:1", "fov:2")).unwrap();
    fs::write(f.profile("B/servers.dat"), [9]).unwrap();
    d.nach_dem_spiel(ids[1]).unwrap();
    d.vor_dem_spiel(ids[0]).unwrap();
    assert!(lesen(opt("A")).contains("fov:2"));
    assert!(lesen(opt("A")).contains("resourcePacks:[a]"));
    assert_eq!(fs::read(f.profile("A/servers.dat")).unwrap(), [9]);

    // Nicht lesbarer Text bleibt unangetastet.
    fs::write(opt("A"), [0xff, 0xfe, b':']).unwrap();
    assert_eq!(d.vor_dem_spiel(ids[0]).unwrap().len(), 1);
    assert_eq!(fs::read(opt("A")).unwrap(), [0xff, 0xfe, b':']);
}

#[test]
fn geteilte_mods_je_version() {
    let f = Feld::neu();
    let m = |id: &str, wahl: serde_json::Value| {
        json!({"id": id, "version_overrides": wahl, "data": {
            "id": Uuid::new_v4(), "source": {"type": "modrinth", "project_id": id, "version_id": "v1",
            "file_name": "x.jar", "download_url": "https://a", "file_hash_sha1": "00"}}})
    };
    let mut g = satz("s", json!([]));
    g.mods = serde_json::from_value(json!([
        m("a", json!({})),
        m("b", json!({"1.21.11": {"type": "disabled"}})),
        m("c", json!({"1.21.11": {"type": "pin", "version_id": "v2"}})),
    ]))
    .unwrap();
    let (d, ids) = mit_satz(&f, &g, &["A"]);
    let mods = d.geteilte_mods(ids[0]).unwrap();
    assert_eq!(
        mods.iter().map(|m| m.fest).collect::<Vec<_>>(),
        [false, true]
    );
    let Quelle::Modrinth {
        version_id,
        file_hash_sha1,
        ..
    } = &mods[1].inhalt.source
    else {
        panic!()
    };
    assert_eq!((version_id.as_str(), file_hash_sha1), ("v2", &None));
    g.enabled = false;
    d.gemeinsame_speichern(&g, None).unwrap();
    assert!(d.geteilte_mods(ids[0]).unwrap().is_empty());
}
