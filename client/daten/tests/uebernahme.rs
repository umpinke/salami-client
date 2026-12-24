#![cfg(unix)]
mod hilfe;

use hilfe::*;
use rusqlite::{params, Connection};
use salami_core::datei::sha512_datei;
use salami_daten::modell::*;
use salami_daten::uebernahme::{EintragArt, Herkunft as Woher};
use salami_daten::{Daten, Fehler};
use serde_json::{json, Value};
use std::fs;
use uuid::Uuid;

const A: &str = "00000000-0000-4000-8000-00000000000a";
const B: &str = "00000000-0000-4000-8000-00000000000b";
const C: &str = "00000000-0000-4000-8000-00000000000c";

fn alte_db(f: &Feld) -> Connection {
    let db = Connection::open(f.meta("app.db")).unwrap();
    db.pragma_update(None, "journal_mode", "WAL").unwrap();
    db.execute_batch(
        "CREATE TABLE profiles (id TEXT PRIMARY KEY, name TEXT, path TEXT, game_version TEXT, loader TEXT,
            loader_version TEXT, created INTEGER, last_played INTEGER, state TEXT, selected_norisk_pack_id TEXT,
            source_standard_profile_id TEXT, group_name TEXT, use_shared_minecraft_folder INTEGER,
            is_standard_version INTEGER, description TEXT, preferred_account_id TEXT, playtime_seconds INTEGER,
            settings TEXT, banner TEXT, background TEXT, norisk_information TEXT, modpack_info TEXT, extra TEXT,
            updated_at INTEGER);
        CREATE TABLE profile_mods (profile_id TEXT, id TEXT, ordinal INTEGER, source TEXT, source_type TEXT,
            project_id TEXT, version_id TEXT, file_name TEXT, enabled INTEGER, display_name TEXT, version TEXT,
            game_versions TEXT, file_name_override TEXT, associated_loader TEXT, modpack_origin TEXT,
            updates_enabled INTEGER, force_include_versions TEXT, extra TEXT, PRIMARY KEY (profile_id, id));
        CREATE TABLE profile_disabled_norisk_mods (profile_id TEXT, pack_id TEXT, mod_id TEXT, game_version TEXT,
            loader TEXT);
        CREATE TABLE sync_packs (id TEXT PRIMARY KEY, name TEXT, description TEXT, icon TEXT, enabled INTEGER,
            sort_order INTEGER, created INTEGER, updated INTEGER);
        CREATE TABLE sync_pack_targets (id TEXT, pack_id TEXT, path TEXT, enabled INTEGER, kind TEXT,
            external_path TEXT);
        CREATE TABLE sync_pack_mods (pack_id TEXT, mod_id TEXT, data TEXT, version_overrides TEXT, icon_url TEXT);
        CREATE TABLE profile_sync_packs (profile_id TEXT, pack_id TEXT, ordinal INTEGER);
        CREATE TABLE _umstellungen (version INTEGER, checksum BLOB);",
    )
    .unwrap();
    db
}

fn alt_profil(db: &Connection, id: &str, name: &str, felder: Value) {
    let mut z = json!({"id": id, "name": name, "path": name, "game_version": "1.21.11", "loader": "fabric",
        "created": 1_700_000_000_123_456_789i64, "state": "installed", "settings": "{}", "extra": "{}"});
    z.as_object_mut()
        .unwrap()
        .extend(felder.as_object().unwrap().clone());
    let z = z.as_object().unwrap();
    let spalten: Vec<_> = z.keys().map(String::as_str).collect();
    let platz: Vec<_> = (1..=z.len()).map(|i| format!("?{i}")).collect();
    let werte = z.values().map(|v| match v {
        Value::String(s) => rusqlite::types::Value::Text(s.clone()),
        Value::Number(n) => rusqlite::types::Value::Integer(n.as_i64().unwrap()),
        _ => rusqlite::types::Value::Null,
    });
    db.execute(
        &format!(
            "INSERT INTO profiles ({}) VALUES ({})",
            spalten.join(","),
            platz.join(",")
        ),
        rusqlite::params_from_iter(werte),
    )
    .unwrap();
}

fn alt_mod(db: &Connection, profil: &str, platz: i64, source: &str) -> Uuid {
    let id = Uuid::new_v4();
    db.execute(
        "INSERT INTO profile_mods (profile_id, id, ordinal, source, enabled, display_name, extra)
         VALUES (?1, ?2, ?3, ?4, 0, 'Mod ' || ?3, '{\"zukunft\": 1, \"enabled\": 5}')",
        params![profil, id.to_string(), platz, source],
    )
    .unwrap();
    id
}

fn id(text: &str) -> Uuid {
    text.parse().unwrap()
}

/// Prüfsummen von `app.db` und `-wal`.
fn summen(f: &Feld) -> Vec<Option<String>> {
    ["app.db", "app.db-wal"]
        .iter()
        .map(|n| sha512_datei(&f.meta(n)).ok())
        .collect()
}

#[test]
fn voller_bestand_mit_offenem_wal() {
    let f = Feld::neu();
    let db = alte_db(&f);
    let einstellungen = json!({
        "java_path": "/opt/java", "use_custom_java_path": true, "memory": {"min": 1024, "max": 6000},
        "custom_jvm_args": "-javaagent:x.jar -Da=\"b c\"", "use_overwrite_loader_version": true,
        "overwrite_loader_version": "0.1", "overwrite_loader_versions": {"fabric": "0.17.5"},
        "fullscreen": "kaputt", "quick_play_path": "mc.example.org", "spaeter": [1],
    });
    alt_profil(
        &db,
        A,
        "Übermods",
        json!({
            "settings": einstellungen.to_string(), "last_played": 1_700_000_001_000_000_000i64,
            "playtime_seconds": 77, "selected_norisk_pack_id": "norisk-prod", "loader_version": "0.16.0",
            "group_name": "Freunde", "use_shared_minecraft_folder": 1,
            "extra": "{\"neu\": {\"x\": 1}, \"pinned\": \"alt\"}",
            "norisk_information": "{\"is_main_version\": true}",
            "banner": "{\"source\": {\"type\": \"relativeProfile\", \"path\": \"b.png\"}}",
        }),
    );
    alt_profil(
        &db,
        &STANDARDPROFIL.to_string(),
        "Salami Client 1.21.11",
        json!({"path": "noriskclient/1.21.11", "group_name": "SALAMI CLIENT", "is_standard_version": 1,
            "use_shared_minecraft_folder": 0, "loader_version": "0.16.0", "last_played": 1,
            "selected_norisk_pack_id": "salami", "settings": "{\"memory\": {\"min\": 1, \"max\": 2}}"}),
    );
    alt_profil(
        &db,
        B,
        "Pack",
        json!({"use_shared_minecraft_folder": 1, "group_name": "Modpacks", "playtime_seconds": 5,
            "modpack_info": "{\"source\": {\"type\": \"curse_forge\", \"project_id\": 5, \"file_id\": 6}}"}),
    );
    let zwei = alt_mod(&db, A, 2, r#"{"type": "local", "file_name": "ä.jar"}"#);
    let eins = alt_mod(
        &db,
        A,
        1,
        r#"{"type": "modrinth", "project_id": "p", "version_id": "v", "file_name": "m.jar"}"#,
    );
    alt_mod(&db, A, 3, "{kaputt");
    db.execute_batch(&format!(
        "INSERT INTO profile_disabled_norisk_mods VALUES
            ('{A}', 'p1', 'sodium', '1.21.11', 'fabric'), ('{A}', 'p2', 'sodium', '1.21.11', 'fabric');
         INSERT INTO sync_packs (id, name, enabled, sort_order) VALUES ('pack-1', 'Welten', 1, 0);
         INSERT INTO sync_pack_targets VALUES
            ('z1', 'pack-1', 'saves', 1, '{{\"type\": \"dir_link\"}}', NULL),
            ('z2', 'pack-1', 'options.txt', 1, '{{\"type\": \"file_merge\", \"format\": \"minecraft_options\"}}', NULL),
            ('z3', 'pack-1', 'x', 1, 'kaputt', NULL);
         INSERT INTO sync_pack_mods VALUES ('pack-1', 'm1',
            '{{\"id\": \"{C}\", \"source\": {{\"type\": \"local\", \"file_name\": \"g.jar\"}}, \"enabled\": true}}',
            '{{\"1.20\": {{\"type\": \"disabled\"}}}}', NULL);
         INSERT INTO profile_sync_packs VALUES ('{A}', 'pack-1', 0);"
    ))
    .unwrap();
    datei(&f.profile("noriskclient/1.21.11/saves/W/level.dat"), "w");
    datei(&f.profile("groups/freunde/options.txt"), "o");
    datei(&f.meta("sync_packs/pack-1/master/saves/G/level.dat"), "g");

    // Die Verbindung bleibt offen, der größte Teil steht also noch im WAL.
    let vorher = summen(&f);
    assert!(fs::metadata(f.meta("app.db-wal")).unwrap().len() > 0);
    let d = f.daten();
    let b = d.uebernehmen(false).unwrap();
    assert_eq!(summen(&f), vorher);
    assert_eq!((b.herkunft, b.vollstaendig), (Woher::Datenbank, true));
    assert_eq!(b.profile, ["Übermods", "Salami Client 1.21.11", "Pack"]);
    assert_eq!((b.inhalte, b.gemeinsame), (2, 1));
    let arten: Vec<_> = b.uebersprungen.iter().map(|u| u.art).collect();
    assert_eq!(arten, [EintragArt::Gemeinsam, EintragArt::Inhalt]);
    assert_eq!(b.uebersprungen[1].name, "Übermods: Mod 3");
    assert_eq!(b.hinweise.len(), 1, "{:?}", b.hinweise);

    let p = d.profil(id(A)).unwrap();
    assert_eq!(p.created, 1_700_000_000_123);
    assert_eq!(
        (p.last_played, p.playtime_seconds),
        (Some(1_700_000_001_000), 77)
    );
    assert_eq!(p.loader_version.as_deref(), Some("0.17.5"));
    assert_eq!(
        p.settings.memory,
        Some(Speicher {
            min: 1024,
            max: 6000
        })
    );
    assert_eq!(
        p.settings.custom_jvm_args.as_deref(),
        Some("-javaagent:x.jar -Da=\"b c\"")
    );
    assert_eq!(
        p.banner.as_ref().unwrap().source,
        Bildquelle::RelativeProfile {
            path: "b.png".into()
        }
    );
    assert_eq!(p.settings.weitere["spaeter"], json!([1]));
    assert_eq!(p.disabled_pack_mods.len(), 1);
    assert!(p.client_pack && !p.pinned);
    assert_eq!(p.weitere["neu"], json!({"x": 1}));
    assert_eq!(p.weitere["alt_pinned"], "alt");
    assert_eq!(p.weitere["norisk_information"]["is_main_version"], true);
    assert_eq!(
        p.game_folder,
        Spielordner::Gemeinsamer {
            path: "groups/freunde".into()
        }
    );
    // Bestand gilt als bestätigt.
    d.aendern(p.id, None, |p| p.pinned = true).unwrap();

    let i = d.inhalte(p.id).unwrap().inhalte;
    assert_eq!(i.iter().map(|i| i.id).collect::<Vec<_>>(), [eins, zwei]);
    assert!(!i[0].enabled);
    assert_eq!(i[0].weitere["alt_enabled"], 5);
    assert_eq!(i[0].weitere["zukunft"], 1);

    let s = d.profil(STANDARDPROFIL).unwrap();
    assert_eq!(s.path, "noriskclient/1.21.11");
    assert_eq!(s.settings.memory, None);
    assert_eq!(s.settings.weitere["alt_memory"]["max"], 2);
    assert_eq!(s.loader_version, None);
    let spiel = f.ordner.spielordner(&s).unwrap();
    assert_eq!(lesen(spiel.join("saves/W/level.dat")), "w");
    assert!(matches!(d.loeschen(s.id), Err(Fehler::StandardFest)));
    let pack = d.profil(id(B)).unwrap();
    assert_eq!(pack.game_folder, Spielordner::Eigener);
    // Gespielt, aber der Ordner ist weg: steht im Bericht, und niemand legt ihn leer an.
    assert_eq!(b.vermisst.len(), 1);
    assert_eq!(
        (&b.vermisst[0].name, &b.vermisst[0].gesucht),
        (&"Pack".to_owned(), &f.profile("Pack"))
    );
    assert!(!f.profile("Pack").exists());

    let g = &d.gemeinsame().unwrap()[0];
    assert_eq!((g.targets.len(), g.mods.len()), (2, 1));
    assert_eq!(d.zuordnungen(p.id).unwrap(), ["pack-1"]);
    d.vor_dem_spiel(p.id).unwrap();
    assert_eq!(lesen(f.profile("groups/freunde/saves/G/level.dat")), "g");

    // Einmalig; auf Wunsch wird nur Neues nachgeholt und Gelöschtes bleibt gelöscht.
    assert_eq!(d.uebernehmen(false).unwrap(), b);
    d.loeschen(id(B)).unwrap();
    alt_profil(&db, C, "Neu", json!({}));
    let zweiter = d.uebernehmen(true).unwrap();
    assert_eq!(zweiter.profile, ["Neu"]);
    assert_eq!(zweiter.gemeinsame, 0);
    assert!(d.profil(p.id).unwrap().pinned);
    assert_eq!(d.profile().unwrap().profile.len(), 3);
}

#[test]
fn alte_fassung_mit_fehlenden_spalten_und_kaputten_zeilen() {
    let f = Feld::neu();
    let db = Connection::open(f.meta("app.db")).unwrap();
    db.execute_batch(&format!(
        "CREATE TABLE profiles (id TEXT, name TEXT, path TEXT, game_version TEXT, loader TEXT, settings TEXT, extra TEXT);
         INSERT INTO profiles VALUES
            ('{A}', 'gut', 'gut', '1.12.2', 'Forge', '{{kaputt', 'auch kaputt'),
            ('keine-uuid', 'k', 'k', '1.20', 'fabric', NULL, NULL),
            ('{B}', 'fremder Loader', 'x', '1.20', 'liteloader', NULL, NULL),
            ('{C}', 'Ausbruch', '../../etc', '1.20', 'fabric', NULL, NULL),
            (NULL, NULL, NULL, NULL, NULL, NULL, NULL);
         INSERT INTO profiles (id, name, path, game_version, loader) VALUES
            ('{STANDARDPROFIL}', CAST(x'ff41' AS TEXT), 'std', '1.20', 'vanilla');"
    ))
    .unwrap();
    drop(db);
    let vorher = summen(&f);
    let d = f.daten();
    let b = d.uebernehmen(false).unwrap();
    assert_eq!(summen(&f), vorher);
    assert_eq!(b.profile, ["gut", "\u{fffd}A"]);
    assert_eq!(b.uebersprungen.len(), 4);
    assert!(b.uebersprungen[1].grund.de.contains("liteloader"));
    assert!(b.hinweise[0].de.contains("settings, extra"));
    let p = d.profil(id(A)).unwrap();
    assert_eq!(p.loader, Lader::Forge);
    assert_eq!(p.weitere["extra_unlesbar"], "auch kaputt");
}

#[test]
fn unlesbare_datenbank_nimmt_profiles_json() {
    let f = Feld::neu();
    fs::write(f.meta("app.db"), "keine Datenbank, nur Text und noch mehr").unwrap();
    let vorher = summen(&f);
    let d = f.daten();
    let b = d.uebernehmen(false).unwrap();
    assert!(!b.vollstaendig && b.profile.is_empty() && !b.hinweise.is_empty());
    assert_eq!(d.uebernahme_bericht().unwrap(), None);

    let liste = json!({"version": 3, "profiles": [
        {"id": A, "name": "Jörg", "path": "Jörg", "game_version": "1.21.11", "loader": "quilt",
         "created": "2024-05-01T10:00:00.5+02:00", "last_played": null, "group": "G", "settings": {"fullscreen": true},
         "mods": [{"id": B, "source": {"type": "url", "url": "https://a", "file_name": "u.jar"}, "enabled": false}],
         "sync_pack_ids": [], "anderes": true},
        5,
    ]});
    datei(
        &f.ordner.wurzel.join("profiles.json.migrated"),
        &liste.to_string(),
    );
    let b = d.uebernehmen(false).unwrap();
    assert_eq!((b.herkunft, b.vollstaendig), (Woher::ProfilesJson, true));
    assert_eq!(
        (b.profile.len(), b.inhalte, b.uebersprungen.len()),
        (1, 1, 1)
    );
    let p = d.profil(id(A)).unwrap();
    assert_eq!(p.created, 1_714_550_400_500);
    assert_eq!(p.group.as_deref(), Some("G"));
    assert!(p.settings.fullscreen);
    assert_eq!(p.weitere["anderes"], true);
    assert!(!d.inhalte(p.id).unwrap().inhalte[0].enabled);
    assert_eq!(summen(&f), vorher);
}

#[test]
fn teilweise_zerstoerte_datenbank_rettet_den_rest() {
    let f = Feld::neu();
    let db = alte_db(&f);
    for i in 0..200 {
        alt_profil(
            &db,
            &Uuid::from_u128(i + 1).to_string(),
            &format!("P{i}"),
            json!({"description": "x".repeat(500)}),
        );
    }
    db.pragma_update(None, "journal_mode", "DELETE").unwrap();
    drop(db);
    let mut bytes = fs::read(f.meta("app.db")).unwrap();
    let mitte = bytes.len() / 4096 * 3 / 4 * 4096;
    bytes[mitte..mitte + 4096].fill(0xEE);
    fs::write(f.meta("app.db"), &bytes).unwrap();
    let vorher = summen(&f);
    let d = f.daten();
    let b = d.uebernehmen(false).unwrap();
    assert_eq!(summen(&f), vorher);
    assert!(!b.vollstaendig);
    assert!(
        b.profile.len() > 50 && b.profile.len() < 200,
        "{}",
        b.profile.len()
    );
    // Noch einmal: keine Doppelten.
    assert!(d.uebernehmen(false).unwrap().profile.is_empty());
    assert_eq!(d.profile().unwrap().profile.len(), b.profile.len());
}

/// Jede Gruppe × geteilt × Version, mit einer Welt genau dort, wo der alte Launcher sie hatte.
#[test]
fn jede_welt_wird_wiedergefunden() {
    let lang = "ü".repeat(200);
    let lang_ordner = format!("groups/{}", "ü".repeat(127));
    // Gruppe, Ordner bis 1.12 und danach; `None`: eigener Ordner.
    let nrc = Some(("noriskclient/legacy", "noriskclient/new"));
    let gleich = |o: &'static str| Some((o, o));
    type Orte<'a> = Option<(&'a str, &'a str)>;
    let gruppen: Vec<(Option<&str>, Orte)> = vec![
        (None, None),
        (Some(""), None),
        (Some("server"), None),
        (Some("SERVER"), None),
        (Some("ModPacks"), None),
        (Some("NRC"), nrc),
        (Some("noriskclient"), nrc),
        (Some("NoRisk Client"), nrc),
        (Some("SALAMI CLIENT"), gleich("groups/salami client")),
        (Some("Freunde"), gleich("groups/freunde")),
        (Some("ÜBER/Mut: 1. "), gleich("groups/übermut 1")),
        (Some("Server 2"), gleich("groups/server 2")),
        (Some("con"), None),
        (Some("LPT1.x"), None),
        (Some("..."), None),
        (Some("?*"), None),
        (Some(&lang), Some((&lang_ordner, &lang_ordner))),
    ];
    let versionen = [
        ("1.7.10", true),
        ("1.12.2", true),
        ("1.13", false),
        ("1.21.11", false),
        ("25w14a", false),
        ("26.1", false),
    ];
    let f = Feld::neu();
    let db = alte_db(&f);
    let mut faelle = vec![];
    for (gruppe, ordner) in &gruppen {
        for geteilt in [0, 1] {
            for (version, alt) in versionen {
                let id = Uuid::from_u128(faelle.len() as u128 + 1);
                let name = format!("{gruppe:?} {geteilt} {version}");
                let pfad = format!("p{}", faelle.len());
                let felder = json!({"path": pfad, "group_name": gruppe, "game_version": version,
                    "use_shared_minecraft_folder": geteilt, "last_played": 1});
                alt_profil(&db, &id.to_string(), &name, felder);
                let hier = match ordner {
                    Some((legacy, neu)) if geteilt == 1 => {
                        if alt { legacy } else { neu }.to_string()
                    }
                    _ => pfad,
                };
                // Der Inhalt nennt den Ordner; so fällt jede Verwechslung auf.
                datei(&f.profile(&hier).join("saves/W/level.dat"), &hier);
                faelle.push((id, name, hier));
            }
        }
    }
    let d = f.daten();
    let b = d.uebernehmen(false).unwrap();
    assert_eq!(b.profile.len(), 17 * 2 * 6);
    assert!(b.vermisst.is_empty(), "{:?}", b.vermisst);
    assert!(b.hinweise.is_empty(), "{:?}", b.hinweise);
    for (id, name, hier) in faelle {
        let spiel = f.ordner.spielordner(&d.profil(id).unwrap()).unwrap();
        let welt = spiel.join("saves/W/level.dat");
        assert_eq!(
            fs::read_to_string(&welt).ok(),
            Some(hier),
            "{name}: {welt:?}"
        );
    }
    assert_eq!(namen(f.profile("salamiclient")), ["legacy", "new"]);
    assert!(!f.profile("noriskclient").exists());
}

#[test]
fn schreibweise_von_gruppenordnern() {
    let f = Feld::neu();
    let db = alte_db(&f);
    for (i, g) in [(A, "Freunde"), (B, "SALAMI CLIENT")] {
        let felder = json!({"group_name": g, "use_shared_minecraft_folder": 1, "last_played": 1,
            "modpack_info": r#"{"source": {"type": "modrinth", "project_id": "a", "version_id": "b"}}"#});
        alt_profil(&db, i, g, felder);
    }
    datei(&f.profile("groups/Freunde/x"), "falsch");
    datei(&f.profile("groups/FREUNDE/x"), "falsch");
    datei(&f.profile("groups/freunde/x"), "richtig");
    datei(&f.profile("groups/Salami Client/x"), "notlösung");
    let d = f.daten();
    d.uebernehmen(false).unwrap();
    for (i, soll) in [(A, "richtig"), (B, "notlösung")] {
        let spiel = f.ordner.spielordner(&d.profil(id(i)).unwrap()).unwrap();
        assert_eq!(lesen(spiel.join("x")), soll);
        // Ein geteiltes Modpack aus dem Bestand bleibt änderbar.
        d.aendern(id(i), None, |p| p.pinned = true).unwrap();
    }
}

#[test]
fn standardprofil_fehlt_im_bestand() {
    for (da, soll) in [
        (Some("salamiclient/1.21.11"), "salamiclient/1.21.11"),
        (Some("noriskclient/1.21.11"), "noriskclient/1.21.11"),
        (None, "salamiclient/1.21.11"),
    ] {
        let f = Feld::neu();
        alt_profil(&alte_db(&f), A, "a", json!({}));
        if let Some(o) = da {
            datei(&f.profile(o).join("saves/W/level.dat"), "w");
        }
        let d = f.daten();
        d.uebernehmen(false).unwrap();
        let s = d.standardprofil().unwrap();
        assert_eq!((s.id, s.path.as_str()), (STANDARDPROFIL, soll));
        assert_eq!(s.game_folder, Spielordner::Eigener);
        assert_eq!(f.profile(soll).exists(), da.is_some());
    }
}

#[test]
fn loader_version_fest_oder_automatisch() {
    let faelle = [
        // Pack, Modpack, Einstellungen, Ergebnis
        (Some("p"), false, json!({}), None),
        (Some("p"), true, json!({}), Some("0.1")),
        (None, false, json!({}), Some("0.1")),
        (
            Some("p"),
            false,
            json!({"use_overwrite_loader_version": true, "overwrite_loader_version": "2"}),
            Some("2"),
        ),
        (
            None,
            false,
            json!({"overwrite_loader_version": "2"}),
            Some("0.1"),
        ),
        (
            None,
            false,
            json!({"use_overwrite_loader_version": true, "overwrite_loader_version": "2",
            "overwrite_loader_versions": {"quilt": "3"}}),
            Some("0.1"),
        ),
        (
            None,
            false,
            json!({"use_overwrite_loader_version": true, "overwrite_loader_version": "2",
            "overwrite_loader_versions": {"fabric": "3"}}),
            Some("3"),
        ),
        (
            None,
            false,
            json!({"use_overwrite_loader_version": true, "overwrite_loader_version": "2",
            "overwrite_loader_versions": {}}),
            Some("2"),
        ),
    ];
    let f = Feld::neu();
    let db = alte_db(&f);
    for (i, (pack, modpack, einstellungen, _)) in faelle.iter().enumerate() {
        let herkunft = r#"{"source": {"type": "modrinth", "project_id": "a", "version_id": "b"}}"#;
        let felder = json!({"loader_version": "0.1", "selected_norisk_pack_id": pack,
            "settings": einstellungen.to_string(), "modpack_info": modpack.then_some(herkunft)});
        alt_profil(
            &db,
            &Uuid::from_u128(i as u128).to_string(),
            &i.to_string(),
            felder,
        );
    }
    let d = f.daten();
    d.uebernehmen(false).unwrap();
    for (i, (.., soll)) in faelle.iter().enumerate() {
        let p = d.profil(Uuid::from_u128(i as u128)).unwrap();
        assert_eq!(p.loader_version.as_deref(), *soll, "Fall {i}");
    }
}

#[test]
fn alte_ordner_nur_an_freie_plaetze() {
    let f = Feld::neu();
    let db = alte_db(&f);
    let nrc = json!({"group_name": "NRC", "use_shared_minecraft_folder": 1});
    alt_profil(&db, A, "a", nrc.clone());
    alt_profil(&db, B, "b", json!({"path": "noriskclient/b"}));
    datei(&f.profile("noriskclient/new/x"), "alt");
    datei(&f.profile("noriskclient/legacy/x"), "alt");
    datei(&f.profile("noriskclient/b/x"), "b");
    datei(&f.profile("salamiclient/new/x"), "neu");
    let d = f.daten();
    let b = d.uebernehmen(false).unwrap();
    assert_eq!(b.hinweise.len(), 1);
    let ort = |f: &Feld, d: &Daten, i: &str| {
        lesen(
            f.ordner
                .spielordner(&d.profil(id(i)).unwrap())
                .unwrap()
                .join("x"),
        )
    };
    assert_eq!((ort(&f, &d, A), ort(&f, &d, B)), ("neu".into(), "b".into()));
    assert_eq!(namen(f.profile("noriskclient")), ["b", "new"]);
    assert_eq!(namen(f.profile("salamiclient")), ["legacy", "new"]);

    // Ist der alte Ordner selbst eine Verknüpfung, bleibt alles, wie es ist, und wird trotzdem gefunden.
    let f = Feld::neu();
    let db = alte_db(&f);
    alt_profil(&db, A, "a", nrc);
    let fremd = f.temp.path().join("fremd");
    datei(&fremd.join("new/x"), "x");
    link(&fremd, &f.profile("noriskclient"));
    let d = f.daten();
    d.uebernehmen(false).unwrap();
    assert_eq!(ort(&f, &d, A), "x");
    assert_eq!(namen(&fremd), ["new"]);
    assert!(f.profile("noriskclient").is_symlink());
}

#[test]
fn abbruch_mittendrin_ist_unschaedlich() {
    let f = Feld::neu();
    let db = alte_db(&f);
    alt_profil(
        &db,
        A,
        "eins",
        json!({"group_name": "nrc", "use_shared_minecraft_folder": 1}),
    );
    alt_profil(&db, B, "zwei", json!({}));
    datei(&f.profile("noriskclient/new/x"), "x");
    let d = f.daten();
    // Bricht beim zweiten Profil ab, nachdem der Ordner schon umgezogen ist.
    let neu = Connection::open(f.meta("salami.db")).unwrap();
    neu.execute_batch(&format!(
        "CREATE TRIGGER stopp BEFORE INSERT ON profil WHEN NEW.id = '{B}'
         BEGIN SELECT RAISE(ABORT, 'Strom weg'); END;"
    ))
    .unwrap();
    assert!(d.uebernehmen(false).is_err());
    assert!(d.profile().unwrap().profile.is_empty());
    neu.execute_batch("DROP TRIGGER stopp").unwrap();
    let b = d.uebernehmen(false).unwrap();
    assert_eq!(b.profile, ["eins", "zwei"]);
    let ort = f.ordner.spielordner(&d.profil(id(A)).unwrap()).unwrap();
    assert_eq!(lesen(ort.join("x")), "x");
    // Keine Zwischenordner übrig.
    assert!(!namen(&f.ordner.meta).iter().any(|n| n.starts_with(".")));
}

#[test]
fn zwei_uebernahmen_gleichzeitig() {
    let f = Feld::neu();
    let db = alte_db(&f);
    for i in 0..20 {
        alt_profil(
            &db,
            &Uuid::from_u128(i).to_string(),
            &format!("P{i}"),
            json!({}),
        );
    }
    std::thread::scope(|s| {
        for _ in 0..3 {
            s.spawn(|| {
                let d = Daten::oeffnen(f.ordner.clone()).unwrap();
                assert_eq!(d.uebernehmen(false).unwrap().profile.len(), 20);
            });
        }
    });
    // Dazu das Standardprofil.
    assert_eq!(f.daten().profile().unwrap().profile.len(), 21);
}

#[test]
fn ohne_alten_launcher() {
    let f = Feld::neu();
    let d = f.daten();
    let b = d.uebernehmen(false).unwrap();
    assert_eq!((b.herkunft, b.vollstaendig), (Woher::Nichts, true));
    assert!(!f.meta("app.db").exists());
}
