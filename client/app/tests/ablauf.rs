//! Ganze Abläufe gegen nachgebaute Dienste. Java ist ein Shell-Skript, der Begleiter ist echt; deshalb
//! ein eigenes `main`: Dieses Programm ruft sich selbst als Begleiter auf.

#[cfg(not(unix))]
fn main() {}

#[cfg(unix)]
#[path = "../../inhalte/tests/hilfe/mod.rs"]
mod hilfe;

#[cfg(unix)]
fn main() {
    salami_core::begleiter::aufruf();
    let laufzeit = tokio::runtime::Runtime::new().unwrap();
    macro_rules! alle {
        ($($name:ident),*) => {$(
            laufzeit.block_on(ablauf::$name());
            println!("{} ... ok", stringify!($name));
        )*};
    }
    alle!(
        start_mit_mods_und_spielzeit,
        launcher_zu_waehrend_des_spiels,
        eigene_befehle,
        fehlender_ordner_und_altes_spiel,
        fehlender_ordner_beim_umstieg,
        fabric_version_fuer_das_pack,
        modpack_ganz_oder_gar_nicht,
        wechsel_der_version,
        aktualisieren_laesst_ausgeschaltetes_aus,
        konten,
        teilen_und_einloesen,
        java_und_reparieren,
        quilt_und_forge,
        eigene_dateien,
        nachgeladene_mod
    );
}

#[cfg(unix)]
mod ablauf {
    use super::hilfe::{mod_jar, mr_projekt, sha512, zip, Server};
    use salami_app_kern::*;
    use salami_auth::Systemschutz;
    use salami_core::datei::sha1_hex;
    use salami_core::lauf::{Endegrund, Lauf};
    use salami_core::pack::Pack;
    use salami_core::Fehler as Kernfehler;
    use salami_daten::modell::{InhaltArt, Lader, PackMod, Profil, Speicher};
    use salami_daten::{Bestaetigung, Daten};
    use salami_inhalte::modpack::Format;
    use salami_inhalte::plattform::Plattform;
    use salami_inhalte::Wunsch;
    use serde_json::{json, Value};
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::sync::Arc;
    use std::time::Duration;
    use tempfile::TempDir;
    use uuid::Uuid;

    const MC: &str = "1.21.11";
    const JAVA: &str = r#"#!/bin/sh
cp "${1#@}" argumente.log
echo "Spiel laeuft"
while [ -e warten ]; do sleep 0.1; done
if [ -e absturz ]; then mkdir -p crash-reports; echo Bericht > crash-reports/c.txt; exit 1; fi
"#;

    struct Feld {
        s: Server,
        o: TempDir,
    }

    impl Feld {
        async fn neu() -> Self {
            let f = Self {
                s: Server::neu().await,
                o: tempfile::tempdir().unwrap(),
            };
            fs::create_dir_all(f.wurzel()).unwrap();
            fs::create_dir_all(f.o.path().join("beilagen")).unwrap();
            fs::write(
                f.o.path().join("beilagen/salami.jar"),
                mod_jar("salami", "1"),
            )
            .unwrap();
            fs::write(f.o.path().join("beilagen/licht.jar"), mod_jar("licht", "1")).unwrap();
            for mc in [MC, "1.21.4"] {
                f.minecraft(mc);
            }
            f.versionen();
            f.java("alt");
            f
        }

        fn wurzel(&self) -> PathBuf {
            self.o.path().join("Jörgs Daten")
        }

        fn verweis(&self, weg: &str, daten: &[u8]) -> Value {
            self.s.datei(weg, daten);
            json!({"url": format!("{}{weg}", self.s.basis), "sha1": sha1_hex(daten), "size": daten.len()})
        }

        fn minecraft(&self, mc: &str) {
            let mut index = self.verweis("/index", br#"{"objects":{}}"#);
            index["id"] = "5".into();
            let v = json!({"id": mc, "type": "release", "mainClass": "Main", "arguments": {"game": [], "jvm": []},
                "assetIndex": index, "downloads": {"client": self.verweis("/client", b"client")},
                "javaVersion": {"component": "java-test", "majorVersion": 21}, "libraries": []});
            self.s.json(&format!("/version/{mc}"), v);
            // 0.19.5 reicht dem Pack, ist aber noch nicht als stabil markiert.
            self.s.json(&format!("/fabric/versions/loader/{mc}"), json!([
                {"loader": {"version": "0.19.5", "stable": false}}, {"loader": {"version": "0.19.0", "stable": true}}]));
            for l in ["0.19.0", "0.19.5"] {
                self.s.json(&format!("/fabric/versions/loader/{mc}/{l}/profile/json"), json!({
                    "id": format!("fabric-loader-{l}-{mc}"), "inheritsFrom": mc, "type": "release", "mainClass": "Knot",
                    "arguments": {"game": [], "jvm": []}, "libraries": []}));
            }
        }

        fn versionen(&self) {
            let l: Vec<Value> = [MC, "1.21.4"].iter().map(|mc| {
                let mut index = self.verweis("/index", br#"{"objects":{}}"#);
                index["id"] = "5".into();
                let v = json!({"id": mc, "type": "release", "mainClass": "Main", "arguments": {"game": [], "jvm": []},
                    "assetIndex": index, "downloads": {"client": self.verweis("/client", b"client")},
                    "javaVersion": {"component": "java-test", "majorVersion": 21}, "libraries": []}).to_string();
                let mut j = self.verweis(&format!("/version/{mc}"), v.as_bytes());
                for (n, w) in [("id", *mc), ("type", "release"), ("time", ""), ("releaseTime", "2026")] {
                    j[n] = w.into();
                }
                j
            }).collect();
            self.s.json(
                "/liste",
                json!({"latest": {"release": MC, "snapshot": MC}, "versions": l}),
            );
        }

        /// Java, wie Mojang es anbietet. `fassung` steht in einer der Dateien.
        fn java(&self, fassung: &str) {
            let datei = |weg: &str, d: &str, x: bool| json!({"type": "file", "executable": x, "downloads": {"raw": self.verweis(weg, d.as_bytes())}});
            let m = json!({"files": {
                "bin/java": datei("/java/bin", JAVA, true),
                "release": datei("/java/release", "JAVA_VERSION=\"21.0.1\"\n", false),
                "fassung": datei(&format!("/java/{fassung}"), fassung, false)}})
            .to_string();
            let m = self.verweis("/java/manifest", m.as_bytes());
            let je = json!({"java-test": [{"manifest": m}]});
            self.s.json(
                "/java",
                json!({"linux": je, "mac-os": je, "mac-os-arm64": je}),
            );
        }

        fn aufbau(&self) -> Aufbau {
            let mut a = Aufbau::neu(self.wurzel(), self.o.path().join("beilagen"));
            let b = &self.s.basis;
            a.schutz = Box::new(Systemschutz::mit_speicher(self.wurzel(), None));
            a.anmeldung = salami_auth::Einstellungen::neu(None);
            a.anmeldung.adressen.proben.clear();
            a.salami = salami_dienste::Adressen {
                dienste: format!("{b}/salami"),
                mojang: format!("{b}/salami"),
            };
            a.adressen.versionsliste = format!("{b}/liste");
            a.adressen.assets = format!("{b}/assets");
            a.adressen.fabric = format!("{b}/fabric");
            a.adressen.quilt = format!("{b}/quilt");
            a.adressen.forge = format!("{b}/forge");
            a.adressen.forge_liste = format!("{b}/forge-liste");
            a.adressen.java = format!("{b}/java");
            a.adressen.adoptium = format!("{b}/adoptium");
            a.plattformen.modrinth = format!("{b}/mr");
            a.plattformen.pack_rechner = vec!["127.0.0.1".into()];
            a.pack = Pack::lesen(&serde_json::to_vec(&json!({"format": 1, "id": "salami", "name": "Salami", "mods": [
                {"id": "salami", "name": "Salami Client", "dateien": [{"minecraft": [MC], "fabric_ab": "0.19.5",
                    "datei": "salami.jar", "quelle": {"art": "mitgeliefert"}}]},
                {"id": "licht", "name": "Licht", "dateien": [{"minecraft": [MC], "datei": "licht.jar", "quelle": {"art": "mitgeliefert"}}]}]})).unwrap()).unwrap();
            a
        }

        async fn app(&self) -> App {
            let (a, o) = App::oeffnen(self.aufbau()).await.unwrap();
            assert!(o.fehler.is_empty(), "{:?}", o.fehler);
            a
        }
    }

    fn v() -> Vorgang {
        Vorgang::neu(Arc::new(|_| {}))
    }

    fn test() -> Startwunsch {
        Startwunsch {
            konto: Kontowahl::Test,
            ..Default::default()
        }
    }

    async fn anlegen(a: &App, name: &str, lader: Lader) -> (Uuid, PathBuf) {
        let p = Profil::neu(name, MC, lader);
        let p = a.lesen(move |d| d.anlegen(p, &[], None)).await.unwrap();
        (p.id, a.daten.ordner.eigener(&p).unwrap())
    }

    async fn profil(a: &App, id: Uuid) -> Profil {
        a.lesen(move |d| d.profil(id)).await.unwrap()
    }

    /// Dateinamen aus der Liste, die der Modlader bekommt
    fn geladen(a: &App, l: &Lauf) -> Vec<String> {
        let ordner = a.daten.ordner.wurzel.join("logs/game").join(&l.id);
        let text = fs::read_to_string(ordner.join("mods.txt")).unwrap_or_default();
        text.lines()
            .map(|z| z.rsplit('/').next().unwrap().to_owned())
            .collect()
    }

    async fn spielen(a: &App, id: Uuid) -> (Gestartet, Spielende) {
        let g = a.starten(id, test(), &v()).await.unwrap();
        let e = a.spielende(&g.lauf.id).await.unwrap();
        (g, e)
    }

    fn wunsch(projekt: &str) -> Wunsch {
        Wunsch {
            plattform: Plattform::Modrinth,
            projekt: projekt.into(),
            version: None,
            art: InhaltArt::Mod,
        }
    }

    pub async fn start_mit_mods_und_spielzeit() {
        let f = Feld::neu().await;
        let a = f.app().await;
        let (id, ordner) = anlegen(&a, "Spaß", Lader::Fabric).await;
        a.profil_aendern(id, None, |p| {
            p.client_pack = true;
            p.settings.memory = Some(Speicher { min: 600, max: 900 });
        })
        .await
        .unwrap();
        // Das Profil bringt eine eigene Fassung von „licht“ mit, der Spieler legt „eigen“ dazu.
        let b1 = f.s.mr_version(
            "B",
            "b1",
            "release",
            "bib.jar",
            &mod_jar("bib", "1"),
            json!([]),
        );
        let braucht = json!([{"project_id": "B", "dependency_type": "required"}]);
        let l1 = f.s.mr_version(
            "L",
            "l1",
            "release",
            "licht-neu.jar",
            &mod_jar("licht", "2"),
            braucht,
        );
        f.s.json("/mr/project/L/version", json!([l1]));
        f.s.json("/mr/project/B/version", json!([b1]));
        f.s.json(
            "/mr/projects",
            json!([
                mr_projekt("L", "Licht", "mod"),
                mr_projekt("B", "Bib", "mod")
            ]),
        );
        let plan = a.planen(id, &[wunsch("L")], &v()).await.unwrap();
        assert_eq!(plan.posten.len(), 2);
        assert!(a.installieren(id, &plan, &v()).await.unwrap().is_empty());
        for (o, id) in [
            ("custom_mods", "eigen"),
            ("mods", "selbst"),
            ("custom_mods", "aus"),
        ] {
            fs::create_dir_all(ordner.join(o)).unwrap();
            fs::write(ordner.join(o).join(format!("{id}.jar")), mod_jar(id, "1")).unwrap();
        }
        fs::rename(
            ordner.join("custom_mods/aus.jar"),
            ordner.join("custom_mods/aus.jar.disabled"),
        )
        .unwrap();
        fs::write(ordner.join("warten"), b"").unwrap();

        let g = a.starten(id, test(), &v()).await.unwrap();
        assert_eq!(
            geladen(&a, &g.lauf),
            ["eigen.jar", "licht-neu.jar", "bib.jar", "salami.jar"]
        );
        assert_eq!(
            g.lauf.lader.as_ref().unwrap().version,
            "0.19.5",
            "reicht dem Pack"
        );
        assert!(g.hinweise.is_empty(), "{:?}", g.hinweise);
        // Zweiter Klick und Eingriffe
        let nochmal = a.starten(id, test(), &v()).await.unwrap_err();
        assert!(matches!(
            nochmal,
            Fehler::Kern(Kernfehler::LaeuftSchon { .. })
        ));
        assert!(matches!(a.loeschen(id).await, Err(Fehler::SpielLaeuft)));
        assert!(matches!(
            a.reparieren(id, &v()).await,
            Err(Fehler::SpielLaeuft)
        ));
        assert!(matches!(
            a.java_aktualisieren(&v()).await,
            Err(Fehler::SpielLaeuft)
        ));
        assert_eq!(a.laufende().len(), 1);
        tokio::time::sleep(Duration::from_millis(2200)).await;
        let args = fs::read_to_string(ordner.join("argumente.log")).unwrap();
        for t in [
            "-Xmx900M",
            "-Dsalami.cape=builtin:neon",
            "-Dsalami.capes.url=http://127.0.0.1:",
            "salami_profiles",
            "-Dfabric.addMods=@",
        ] {
            assert!(args.contains(t), "{t} fehlt in {args}");
        }
        fs::remove_file(ordner.join("warten")).unwrap();
        let e = a.spielende(&g.lauf.id).await.unwrap();
        assert_eq!(e.lauf.ende.unwrap().grund, Endegrund::Normal);
        let p = profil(&a, id).await;
        assert!(
            (2..5).contains(&p.playtime_seconds),
            "{}",
            p.playtime_seconds
        );
        assert_eq!(p.last_played, Some(g.lauf.begonnen));
        assert_eq!(
            a.einstellungen.laden().unwrap().werte.last_played_profile,
            Some(id.to_string())
        );

        // Abgeschaltete Pack-Mod, Absturz
        a.profil_aendern(id, None, |p| {
            p.disabled_pack_mods = vec![PackMod {
                mod_id: "salami".into(),
                game_version: MC.into(),
                loader: Lader::Fabric,
            }]
        })
        .await
        .unwrap();
        fs::write(ordner.join("absturz"), b"").unwrap();
        let (g, e) = spielen(&a, id).await;
        assert_eq!(
            geladen(&a, &g.lauf),
            ["eigen.jar", "licht-neu.jar", "bib.jar"]
        );
        assert_eq!(
            g.lauf.lader.unwrap().version,
            "0.19.0",
            "ohne Pack-Mod die empfohlene"
        );
        let Endegrund::Absturz { bericht: Some(b) } = e.lauf.ende.unwrap().grund else {
            panic!()
        };
        assert!(b.ends_with("crash-reports/c.txt"));

        // Abbruch vor dem Start
        let ab = v();
        ab.abbruch.cancel();
        assert!(a.starten(id, test(), &ab).await.unwrap_err().ist_abbruch());
        assert!(a.loeschen(id).await.is_ok());
        assert!(!ordner.exists());
    }

    pub async fn launcher_zu_waehrend_des_spiels() {
        let f = Feld::neu().await;
        let a = f.app().await;
        let (id, ordner) = anlegen(&a, "x", Lader::Vanilla).await;
        fs::write(ordner.join("warten"), b"").unwrap();
        let lauf = a.starten(id, test(), &v()).await.unwrap().lauf;
        drop(a);
        let b = f.app().await;
        assert_eq!(b.laufende()[0].id, lauf.id, "wiedererkannt");
        drop(b);
        tokio::time::sleep(Duration::from_millis(1200)).await;
        fs::remove_file(ordner.join("warten")).unwrap();
        tokio::time::sleep(Duration::from_millis(1500)).await;
        let c = f.app().await;
        let zeit = profil(&c, id).await.playtime_seconds;
        assert!((1..5).contains(&zeit), "{zeit}");
        c.spielende(&lauf.id).await.unwrap();
        let d = f.app().await;
        assert_eq!(profil(&d, id).await.playtime_seconds, zeit, "nur einmal");
    }

    pub async fn eigene_befehle() {
        let f = Feld::neu().await;
        let a = f.app().await;
        let (id, ordner) = anlegen(&a, "x", Lader::Vanilla).await;
        let skript = f.o.path().join("befehl ä.sh");
        fs::write(
            &skript,
            "touch \"$1\"; shift; [ $# = 0 ] || \"$@\"; exit $?",
        )
        .unwrap();
        let setzen = |vor: &str, um: &str, nach: &str| {
            let zeile = |t: &str| {
                (!t.is_empty()).then(|| t.replace("S", &format!("sh '{}'", skript.display())))
            };
            let (vor, um, nach) = (zeile(vor), zeile(um), zeile(nach));
            let mut probe = a.einstellungen.laden().unwrap().werte;
            (
                probe.hooks.pre_launch,
                probe.hooks.wrapper,
                probe.hooks.post_exit,
            ) = (vor.clone(), um.clone(), nach.clone());
            assert!(
                a.einstellungen
                    .aendern(None, |e| e.hooks = probe.hooks.clone())
                    .is_err()
                    || probe.risiken().is_empty()
            );
            let ja = Bestaetigung::erfragen(probe.risiken(), |_| true);
            a.einstellungen
                .aendern(ja.as_ref(), |e| e.hooks = probe.hooks)
                .unwrap();
        };
        setzen("S vor", "S um", "S nach");
        spielen(&a, id).await;
        tokio::time::sleep(Duration::from_millis(500)).await;
        for d in ["vor", "um", "nach", "argumente.log"] {
            assert!(ordner.join(d).is_file(), "{d}");
        }
        // „Beenden“ trifft auch das Spiel hinter der Hülle.
        fs::write(ordner.join("warten"), b"").unwrap();
        fs::remove_file(ordner.join("argumente.log")).unwrap();
        let g = a.starten(id, test(), &v()).await.unwrap();
        while !ordner.join("argumente.log").exists() {
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        let gruppe = g.lauf.spiel.as_ref().unwrap().pid.to_string();
        let mitglieder = || {
            let r = std::process::Command::new("ps")
                .args(["-eo", "pgid=,stat="])
                .output()
                .unwrap();
            let t = String::from_utf8(r.stdout).unwrap();
            t.lines()
                .filter(|z| {
                    let mut w = z.split_whitespace();
                    w.next() == Some(&gruppe) && !w.next().unwrap().starts_with('Z')
                })
                .count()
        };
        assert!(mitglieder() >= 2, "Hülle und Spiel");
        a.beenden(&g.lauf.id).await.unwrap();
        let e = a.spielende(&g.lauf.id).await.unwrap();
        assert_eq!(e.lauf.ende.unwrap().grund, Endegrund::Beendet);
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(mitglieder(), 0);
        fs::remove_file(ordner.join("warten")).unwrap();

        fs::remove_file(ordner.join("argumente.log")).unwrap();
        setzen("false", "", "");
        let r = a.starten(id, test(), &v()).await.unwrap_err();
        assert!(matches!(r, Fehler::Befehl { .. }), "{r}");
        assert!(
            !ordner.join("argumente.log").exists(),
            "Spiel startet dann nicht"
        );
        // Ein hängender Befehl lässt sich abbrechen.
        setzen("sleep 60", "", "");
        let ab = v();
        let stopp = ab.abbruch.clone();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(500)).await;
            stopp.cancel();
        });
        assert!(a.starten(id, test(), &ab).await.unwrap_err().ist_abbruch());
    }

    pub async fn fehlender_ordner_und_altes_spiel() {
        let f = Feld::neu().await;
        let a = f.app().await;
        let (id, ordner) = anlegen(&a, "x", Lader::Vanilla).await;
        spielen(&a, id).await;
        a.lesen(move |d| d.gespielt(id, 1, 1)).await.unwrap();
        fs::rename(&ordner, f.o.path().join("weg")).unwrap();
        let r = a.starten(id, test(), &v()).await.unwrap_err();
        assert!(
            matches!(&r, Fehler::OrdnerFehlt { pfad } if *pfad == ordner),
            "{r}"
        );
        assert!(!ordner.exists(), "nichts still angelegt");
        let neu = Startwunsch {
            ordner_anlegen: true,
            ..test()
        };
        let g = a.starten(id, neu, &v()).await.unwrap();
        a.spielende(&g.lauf.id).await.unwrap();

        // Ein Spiel aus dem alten Launcher: hier ein beliebiger eigener Prozess.
        let mut kind = std::process::Command::new("sleep")
            .arg("60")
            .spawn()
            .unwrap();
        let jetzt = salami_app_zeit();
        let eintrag = |profil: Uuid| json!([{"id": Uuid::from_u128(1), "profile_id": profil, "state": "Running", "pid": kind.id(), "start_time": jetzt}]);
        let datei = f.wurzel().join("processes.json");
        fs::write(&datei, eintrag(id).to_string()).unwrap();
        assert!(matches!(
            a.starten(id, test(), &v()).await,
            Err(Fehler::AltesSpielLaeuft)
        ));
        assert!(matches!(
            a.loeschen(id).await,
            Err(Fehler::AltesSpielLaeuft)
        ));
        assert!(matches!(
            a.reparieren(id, &v()).await,
            Err(Fehler::AltesSpielLaeuft)
        ));
        assert!(matches!(
            a.gemeinsam_loesen(id, "g".into(), true, Default::default())
                .await,
            Err(Fehler::AltesSpielLaeuft)
        ));
        // Ein anderes Profil mit eigenem Ordner ist frei.
        let (anderes, _) = anlegen(&a, "y", Lader::Vanilla).await;
        a.loeschen(anderes).await.unwrap();
        kind.kill().unwrap();
        kind.wait().unwrap();
        a.loeschen(id).await.unwrap();
    }

    /// Der Umstieg meldet ein Profil ohne Ordner genau einmal, nicht bei jedem Öffnen aufs Neue.
    pub async fn fehlender_ordner_beim_umstieg() {
        let f = Feld::neu().await;
        let id = Uuid::from_u128(7);
        fs::write(
            f.wurzel().join("profiles.json"),
            json!({"profiles": [{"id": id, "name": "Fabric 1.21.11", "path": "Fabric 1.21.11", "game_version": MC,
                "loader": "fabric", "created": "2024-05-01T10:00:00Z", "last_played": "2024-06-01T10:00:00Z"}]})
            .to_string(),
        )
        .unwrap();
        let (a, o) = App::oeffnen(f.aufbau()).await.unwrap();
        assert_eq!(o.uebernahme.profile, ["Fabric 1.21.11"]);
        assert_eq!(o.uebernahme.vermisst.len(), 1);
        drop(a);
        let (a, o) = App::oeffnen(f.aufbau()).await.unwrap();
        assert!(o.uebernahme.vermisst.is_empty(), "{:?}", o.uebernahme);
        // Wer spielen will, wird weiter gefragt.
        assert!(matches!(
            a.starten(id, test(), &v()).await,
            Err(Fehler::OrdnerFehlt { .. })
        ));
    }

    fn salami_app_zeit() -> u64 {
        let z = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH);
        z.unwrap().as_millis() as u64
    }

    pub async fn fabric_version_fuer_das_pack() {
        let f = Feld::neu().await;
        let a = f.app().await;
        let (id, _) = anlegen(&a, "x", Lader::Fabric).await;
        a.profil_aendern(id, None, |p| {
            p.client_pack = true;
            p.loader_version = Some("0.19.0".into());
        })
        .await
        .unwrap();
        let r = a.starten(id, test(), &v()).await.unwrap_err();
        assert!(
            matches!(&r, Fehler::Kern(Kernfehler::FabricZuAlt { noetig, .. }) if noetig == "0.19.5"),
            "{r}"
        );
        a.profil_aendern(id, None, |p| p.client_pack = false)
            .await
            .unwrap();
        let (g, _) = spielen(&a, id).await;
        assert_eq!(
            g.lauf.lader.unwrap().version,
            "0.19.0",
            "feste Version gilt"
        );
    }

    fn mrpack(o: &Path, f: &Feld, mc: &str, mods: &[(&str, &[u8])], options: &[u8]) -> PathBuf {
        let l: Vec<Value> = mods.iter().map(|(name, d)| {
            let weg = format!("/pack/{name}");
            f.s.datei(&weg, d);
            json!({"path": format!("mods/{name}"), "hashes": {"sha1": sha1_hex(d), "sha512": sha512(d)},
                "downloads": [format!("{}{weg}", f.s.basis)], "fileSize": d.len()})
        }).collect();
        let index = json!({"formatVersion": 1, "game": "minecraft", "versionId": "1", "name": "Testpack", "files": l,
            "dependencies": {"minecraft": mc, "fabric-loader": "0.19.0"}});
        let p = o.join("pack.mrpack");
        fs::write(
            &p,
            zip(&[
                ("modrinth.index.json", index.to_string().as_bytes()),
                ("overrides/options.txt", options),
            ]),
        )
        .unwrap();
        p
    }

    fn ordner(d: &Daten) -> Vec<String> {
        let l = fs::read_dir(&d.ordner.profile)
            .into_iter()
            .flatten()
            .flatten();
        let mut l: Vec<String> = l.map(|e| e.file_name().into_string().unwrap()).collect();
        l.retain(|n| n != ".papierkorb");
        l.sort();
        l
    }

    pub async fn modpack_ganz_oder_gar_nicht() {
        let f = Feld::neu().await;
        let a = f.app().await;
        let eins = mod_jar("eins", "1");
        let e1 =
            f.s.mr_version("E", "e1", "release", "eins.jar", &eins, json!([]));
        f.s.json("POST /mr/version_files", json!({sha1_hex(&eins): e1}));
        f.s.json("/mr/versions", json!([e1]));
        f.s.json("/mr/projects", json!([mr_projekt("E", "Eins", "mod")]));
        let datei = mrpack(f.o.path(), &f, MC, &[("eins.jar", &eins)], b"alt");
        let vorher = ordner(&a.daten);

        // Abbruch und kaputter Download hinterlassen nichts.
        let m = a.modpack_oeffnen(&datei, &v()).await.unwrap();
        f.s.datei("/pack/eins.jar", b"kaputt");
        f.s.datei("/lade/e1/eins.jar", b"kaputt");
        assert!(a
            .modpack_anlegen(&m, &Packwahl::default(), &v())
            .await
            .is_err());
        let ab = v();
        ab.abbruch.cancel();
        assert!(a
            .modpack_anlegen(&m, &Packwahl::default(), &ab)
            .await
            .unwrap_err()
            .ist_abbruch());
        assert_eq!(ordner(&a.daten), vorher);
        assert_eq!(
            a.lesen(|d| d.profile()).await.unwrap().profile.len(),
            1,
            "nur das Standardprofil"
        );
        f.s.datei("/pack/eins.jar", &eins);
        f.s.datei("/lade/e1/eins.jar", &eins);

        let n = a
            .modpack_anlegen(&m, &Packwahl::default(), &v())
            .await
            .unwrap();
        let (id, p) = (n.profil.id, n.profil);
        assert_eq!(
            (
                p.name.as_str(),
                p.game_version.as_str(),
                p.loader_version.as_deref()
            ),
            ("Testpack", MC, Some("0.19.0"))
        );
        let ziel = a.daten.ordner.eigener(&p).unwrap();
        assert_eq!(fs::read(ziel.join("options.txt")).unwrap(), b"alt");
        let (g, _) = spielen(&a, id).await;
        assert_eq!(geladen(&a, &g.lauf), ["eins.jar"]);

        // Weitergeben und wieder einlesen
        let raus = f.o.path().join("x.salamipack");
        a.exportieren(
            id,
            Format::Salamipack,
            "Weitergabe",
            "1",
            &["options.txt".into()],
            &raus,
            Arc::new(|_| {}),
            &v(),
        )
        .await
        .unwrap();
        let zurueck = a.modpack_oeffnen(&raus, &v()).await.unwrap();
        assert_eq!(zurueck.paket.vorschau().inhalte.len(), 1);
        assert_eq!(zurueck.paket.vorschau().name, "Weitergabe");

        // Umstellen: Welt und eigene Mod bleiben, die Pack-Mod wechselt.
        fs::create_dir_all(ziel.join("saves/Welt")).unwrap();
        fs::write(ziel.join("saves/Welt/level.dat"), b"w").unwrap();
        let zwei = mod_jar("zwei", "1");
        f.s.json("POST /mr/version_files", json!({}));
        let datei = mrpack(f.o.path(), &f, "1.21.4", &[("zwei.jar", &zwei)], b"neu");
        let m = a.modpack_oeffnen(&datei, &v()).await.unwrap();
        let zustimmung = m.paket.zustimmen(|_| true);
        a.modpack_umstellen(
            id,
            &m,
            &Packwahl {
                zustimmung,
                ..Default::default()
            },
            &v(),
        )
        .await
        .unwrap();
        assert_eq!(profil(&a, id).await.game_version, "1.21.4");
        assert!(ziel.join("saves/Welt/level.dat").exists());
        let namen: Vec<String> = a
            .lesen(move |d| d.inhalte(id))
            .await
            .unwrap()
            .inhalte
            .iter()
            .map(|i| i.dateiname().unwrap().into())
            .collect();
        assert!(!namen.contains(&"eins.jar".into()), "{namen:?}");
        let (g, _) = spielen(&a, id).await;
        assert!(!geladen(&a, &g.lauf).contains(&"eins.jar".into()));
    }

    pub async fn wechsel_der_version() {
        let f = Feld::neu().await;
        let a = f.app().await;
        let (id, _) = anlegen(&a, "x", Lader::Fabric).await;
        let g1 = f.s.mr_version(
            "G",
            "g1",
            "release",
            "geht-1.jar",
            &mod_jar("geht", "1"),
            json!([]),
        );
        let n1 = f.s.mr_version(
            "N",
            "n1",
            "release",
            "nie.jar",
            &mod_jar("nie", "1"),
            json!([]),
        );
        let mut g2 = f.s.mr_version(
            "G",
            "g2",
            "release",
            "geht-2.jar",
            &mod_jar("geht", "2"),
            json!([]),
        );
        g2["game_versions"] = json!(["1.21.4"]);
        f.s.json("/mr/versions?ids=%5B%22g2%22%5D", json!([g2]));
        f.s.json("/mr/project/G/version", json!([g1]));
        f.s.json("/mr/project/N/version", json!([n1]));
        f.s.json(
            "/mr/projects",
            json!([
                mr_projekt("G", "Geht", "mod"),
                mr_projekt("N", "Nie", "mod")
            ]),
        );
        let plan = a
            .planen(id, &[wunsch("G"), wunsch("N")], &v())
            .await
            .unwrap();
        a.installieren(id, &plan, &v()).await.unwrap();

        f.s.json("/mr/versions", json!([g1, n1]));
        f.s.json(
            "POST /mr/version_files/update",
            json!({sha1_hex(&mod_jar("geht", "1")): g2}),
        );
        let w = a
            .wechsel_pruefen(id, "1.21.4", Lader::Fabric, None, &v())
            .await
            .unwrap();
        assert_eq!(
            (w.neu.len(), &w.fehlt[..], w.bleibt.len()),
            (1, &["Nie".to_string()][..], 0)
        );
        assert_eq!(
            profil(&a, id).await.game_version,
            MC,
            "Prüfen ändert nichts"
        );
        a.wechseln(id, w, &v()).await.unwrap();
        let (g, _) = spielen(&a, id).await;
        assert_eq!(
            (g.lauf.minecraft.as_str(), geladen(&a, &g.lauf)),
            ("1.21.4", vec!["geht-2.jar".to_string()])
        );
        assert!(g.hinweise[0].de.contains("Nie"), "{:?}", g.hinweise);
        assert!(a
            .wechsel_pruefen(id, "9.9", Lader::Fabric, None, &v())
            .await
            .is_err());
    }

    pub async fn aktualisieren_laesst_ausgeschaltetes_aus() {
        let f = Feld::neu().await;
        let a = f.app().await;
        let (id, _) = anlegen(&a, "x", Lader::Fabric).await;
        let braucht_b = json!([{"project_id": "B", "dependency_type": "required"}]);
        let version = |projekt, id, nummer: &str, braucht| {
            let datei = format!("{projekt}-{nummer}.jar");
            f.s.mr_version(
                projekt,
                id,
                "release",
                &datei,
                &mod_jar(projekt, nummer),
                braucht,
            )
        };
        let l1 = version("L", "l1", "1", braucht_b.clone());
        let l2 = version("L", "l2", "2", braucht_b);
        let b1 = version("B", "b1", "1", json!([]));
        f.s.json("/mr/project/L/version", json!([l1]));
        f.s.json("/mr/project/B/version", json!([b1]));
        f.s.json(
            "/mr/projects",
            json!([mr_projekt("L", "L", "mod"), mr_projekt("B", "B", "mod")]),
        );
        let plan = a.planen(id, &[wunsch("L")], &v()).await.unwrap();
        a.installieren(id, &plan, &v()).await.unwrap();
        let stand = || async {
            let mut l: Vec<_> = a
                .lesen(move |d| d.inhalte(id))
                .await
                .unwrap()
                .inhalte
                .into_iter()
                .map(|i| (i.dateiname().unwrap().to_owned(), i.enabled, i.id))
                .collect();
            l.sort();
            l
        };
        let b = stand().await[0].2;
        a.schalten(id, b, false).await.unwrap();

        f.s.json("/mr/versions", json!([l1, b1]));
        f.s.json(
            "POST /mr/version_files/update",
            json!({sha1_hex(&mod_jar("L", "1")): l2, sha1_hex(&mod_jar("B", "1")): b1}),
        );
        a.aktualisieren(id, None, &v()).await.unwrap();
        let danach: Vec<_> = stand().await.into_iter().map(|x| (x.0, x.1)).collect();
        assert_eq!(
            danach,
            [("B-1.jar".into(), false), ("L-2.jar".into(), true)]
        );
    }

    pub async fn konten() {
        let f = Feld::neu().await;
        let token = format!("eyJhbGciOi.{}.unterschrift", "a".repeat(80));
        // Reicht noch 30 Minuten, erneuern geht nicht: Es gilt mit Hinweis.
        let ende = salami_app_zeit() / 1000 + 1800;
        let id = Uuid::from_u128(9);
        fs::write(
            f.wurzel().join("accounts.json"),
            json!({"accounts": [{"id": id, "username": "Alex", "active": true,
            "access_token": token, "mc_access_token_expires": ende}]})
            .to_string(),
        )
        .unwrap();
        let (a, o) = App::oeffnen(f.aufbau()).await.unwrap();
        assert_eq!((o.konten, o.fehler.len()), (1, 0));
        let (p, ordner) = anlegen(&a, "x", Lader::Vanilla).await;
        let g = a.starten(p, Startwunsch::default(), &v()).await.unwrap();
        assert_eq!(g.hinweise.len(), 1, "{:?}", g.hinweise);
        a.spielende(&g.lauf.id).await.unwrap();
        assert!(ordner.join("argumente.log").exists());
        a.konto(&Default::default(), move |k, _| k.entfernen(id))
            .await
            .unwrap();
        let r = a
            .starten(p, Startwunsch::default(), &v())
            .await
            .unwrap_err();
        assert!(matches!(r, Fehler::Konto(salami_auth::Fehler::KeinKonto)));
    }

    pub async fn teilen_und_einloesen() {
        let f = Feld::neu().await;
        let token = format!("eyJhbGciOi.{}.unterschrift", "a".repeat(80));
        let id = Uuid::from_u128(9);
        fs::write(
            f.wurzel().join("accounts.json"),
            json!({"accounts": [{"id": id, "username": "Alex", "active": true, "access_token": token,
            "mc_access_token_expires": salami_app_zeit() / 1000 + 86_400}]})
            .to_string(),
        )
        .unwrap();
        let eins = mod_jar("eins", "1");
        let e1 =
            f.s.mr_version("E", "e1", "release", "eins.jar", &eins, json!([]));
        f.s.json("POST /mr/version_files", json!({sha1_hex(&eins): e1}));
        f.s.json("/mr/versions", json!([e1]));
        f.s.json("/mr/projects", json!([mr_projekt("E", "Eins", "mod")]));
        let datei = mrpack(f.o.path(), &f, MC, &[("eins.jar", &eins)], b"alt");
        let a = f.app().await;
        let m = a.modpack_oeffnen(&datei, &v()).await.unwrap();
        let n = a.modpack_anlegen(&m, &Packwahl::default(), &v()).await;
        let p = n.unwrap().profil.id;
        // Eine eigene Datei bleibt hier.
        let eigene = f.o.path().join("Privat.jar");
        fs::write(&eigene, mod_jar("privat", "1")).unwrap();
        a.eigene_hinzufuegen(p, vec![eigene]).await.unwrap();
        let t = a.teilen_vorschau(p).await.unwrap();
        assert_eq!((t.mods.len(), t.ausgelassen.len()), (1, 1));

        let kennung = format!("salami-{}", "ab".repeat(16));
        f.s.json(
            "POST /salami/capes/v1/auth/challenge",
            json!({"serverId": kennung}),
        );
        f.s.json("POST /salami/session/minecraft/join", json!({}));
        f.s.json(
            "POST /salami/capes/v1/friends/session",
            json!({"token": "sitzung-1", "uuid": id}),
        );
        let code = json!({"code": "ABCDEFGH", "kind": "profile", "name": "Für dich", "access": "everyone",
            "at": "2026-12-01T00:00:00Z", "expires": "2026-12-31T00:00:00Z"});
        f.s.json("POST /salami/capes/v1/shares", code);
        a.teilen_erstellen(p, "Für dich".into(), salami_dienste::teilen::Freigabe::Alle)
            .await
            .unwrap();
        let g = f.s.gefragt("/v1/shares");
        assert!(!g[0].inhalt.contains("rivat") && !g[0].inhalt.contains("options"));
        let geschickt: Value = serde_json::from_str(&g[0].inhalt).unwrap();
        f.s.json(
            "POST /salami/capes/v1/shares/open",
            json!({"kind": "profile", "name": "Für dich", "from": {"uuid": id, "name": "Alex"},
            "data": geschickt["data"]}),
        );
        let (von, m) = a.teilen_einloesen("abcd-efgh".into(), &v()).await.unwrap();
        assert_eq!(von.name, "Alex");
        assert_eq!(m.paket.vorschau().format, Format::Geteilt);
        let n = a.modpack_anlegen(&m, &Packwahl::default(), &v()).await;
        let neu = n.unwrap().profil;
        assert_eq!(
            (neu.name.as_str(), neu.game_version.as_str()),
            ("Für dich", MC)
        );
        let (g, _) = spielen(&a, neu.id).await;
        assert_eq!(geladen(&a, &g.lauf), ["eins.jar"]);
        // Das Minecraft-Token geht nur zu Mojang.
        for g in f.s.gefragt("/salami/") {
            let drin = g.kopf.contains(&token) || g.inhalt.contains(&token);
            assert_eq!(
                drin,
                g.weg.ends_with("/session/minecraft/join"),
                "{}",
                g.weg
            );
        }
    }

    pub async fn java_und_reparieren() {
        let f = Feld::neu().await;
        // Verlegte Spieldaten: Neu Ladbares liegt direkt dort, Java bleibt am normalen Ort.
        let platte = f.o.path().join("platte");
        fs::create_dir(&platte).unwrap();
        fs::write(
            f.wurzel().join("launcher_config.json"),
            json!({"custom_game_directory": platte}).to_string(),
        )
        .unwrap();
        let a = f.app().await;
        let (id, ordner) = anlegen(&a, "x", Lader::Vanilla).await;
        assert!(ordner.starts_with(platte.join("profiles")));
        spielen(&a, id).await;
        let client = platte.join("versions").join(MC).join(format!("{MC}.jar"));
        assert!(client.is_file());
        fs::write(&client, b"KAPUTT").unwrap();
        a.reparieren(id, &v()).await.unwrap();
        assert_eq!(fs::read(&client).unwrap(), b"client");

        let java = fs::read_dir(f.wurzel().join("meta/java"))
            .unwrap()
            .flatten()
            .find(|e| e.path().is_dir())
            .unwrap()
            .path();
        assert_eq!(fs::read(java.join("fassung")).unwrap(), b"alt");
        f.java("neu");
        fs::remove_file(f.wurzel().join("meta/java/mojang.json")).unwrap();
        f.s.datei("/java/neu", b"defekt");
        assert!(a.java_aktualisieren(&v()).await.is_err());
        assert_eq!(
            fs::read(java.join("fassung")).unwrap(),
            b"alt",
            "alte Fassung bleibt"
        );
        assert!(java.join(".fertig").exists());
        // Wie nach einem Schließen mittendrin: Die alte läuft weiter, die halbe daneben wird fertig geladen.
        spielen(&a, id).await;
        let halb = java.with_file_name(format!(
            ".neu-{}",
            java.file_name().unwrap().to_str().unwrap()
        ));
        assert!(halb.is_dir() && !halb.join(".fertig").exists());
        f.java("neu");
        a.java_aktualisieren(&v()).await.unwrap();
        assert_eq!(fs::read(java.join("fassung")).unwrap(), b"neu");
        assert!(!halb.exists());
        // Ist alles aktuell, bleibt der Ordner unberührt.
        fs::write(java.join("eigenes"), "").unwrap();
        a.java_aktualisieren(&v()).await.unwrap();
        assert!(java.join("eigenes").exists());
        // Auch das Java von Adoptium wird nachgesehen, selbst wenn Mojang gerade ausfällt.
        let neben = java.with_file_name("adoptium-21").join(format!(
            "{}-{}/bin/java",
            std::env::consts::OS,
            if cfg!(target_arch = "aarch64") {
                "aarch64"
            } else {
                "x64"
            }
        ));
        fs::create_dir_all(neben.parent().unwrap()).unwrap();
        fs::write(&neben, "").unwrap();
        fs::remove_file(f.wurzel().join("meta/java/mojang.json")).unwrap();
        f.s.datei("/java", b"defekt");
        assert!(a.java_aktualisieren(&v()).await.is_err());
        assert!(!f.s.gefragt("/adoptium/assets/latest/21/").is_empty());
        assert!(neben.exists());
        f.java("neu");
        spielen(&a, id).await;

        fs::rename(&platte, f.o.path().join("woanders")).unwrap();
        assert!(matches!(
            App::oeffnen(f.aufbau()).await,
            Err(Fehler::OrdnerFehlt { .. })
        ));
    }

    fn namen(ordner: &Path) -> Vec<String> {
        let l = fs::read_dir(ordner).into_iter().flatten().flatten();
        let mut l: Vec<String> = l.map(|e| e.file_name().into_string().unwrap()).collect();
        l.sort();
        l
    }

    pub async fn eigene_dateien() {
        let f = Feld::neu().await;
        let a = f.app().await;
        let (id, ordner) = anlegen(&a, "x", Lader::Fabric).await;
        let quelle = f.o.path().join("eigen.jar");
        fs::write(&quelle, mod_jar("eigen", "1")).unwrap();
        a.eigene_hinzufuegen(id, vec![quelle]).await.unwrap();
        let da = a.inhalte(id).await.unwrap().1;
        assert_eq!(da.len(), 1);
        let kennung = da[0].kennung.clone();
        a.eigene_schalten(id, vec![kennung.clone()], false)
            .await
            .unwrap();
        let aus = a.inhalte(id).await.unwrap().1.remove(0);
        assert!(!aus.datei.an);
        fs::write(ordner.join("options.txt"), "x").unwrap();
        for boese in ["options.txt", "../x/options.txt", kennung.as_str(), ""] {
            let r = a
                .eigene_loeschen(id, vec![aus.kennung.clone(), boese.into()])
                .await;
            assert!(r.is_err(), "{boese}");
        }
        assert!(ordner.join("options.txt").exists() && aus.datei.pfad.exists());
        let mut weg = Weggelegt {
            dateien: a.eigene_loeschen(id, vec![aus.kennung]).await.unwrap(),
            ..Default::default()
        };
        assert!(!aus.datei.pfad.exists());
        a.weggelegtes_holen(id, weg.clone()).await.unwrap();
        assert!(aus.datei.pfad.exists());
        // Zweimal geht nicht, und was schon da ist, bleibt.
        assert!(a.weggelegtes_holen(id, weg.clone()).await.is_err());
        weg.dateien.clear();
        a.weggelegtes_holen(id, weg).await.unwrap();
    }

    pub async fn quilt_und_forge() {
        let f = Feld::neu().await;
        let s = &f.s;
        s.json(
            &format!("/quilt/versions/loader/{MC}"),
            json!([{"loader": {"version": "0.30.0-beta.1"}}, {"loader": {"version": "0.29.1"}}]),
        );
        s.json(&format!("/quilt/versions/loader/{MC}/0.29.1/profile/json"),
            json!({"id": format!("quilt-loader-0.29.1-{MC}"), "inheritsFrom": MC, "mainClass": "Quilt", "libraries": []}));
        s.json(
            "/forge-liste/maven-metadata.json",
            json!({MC: [format!("{MC}-61.0.1"), format!("{MC}-61.0.2")]}),
        );
        s.json("/forge-liste/promotions_slim.json", json!({"promos": {format!("{MC}-recommended"): "61.0.1", format!("{MC}-latest"): "61.0.2"}}));
        let anleitung = json!({"spec": 1, "minecraft": MC, "json": "/version.json", "data": {}, "processors": [], "libraries": []});
        let version = json!({"id": format!("{MC}-forge-61.0.1"), "inheritsFrom": MC, "mainClass": "Forge", "libraries": []});
        let installer = zip(&[
            ("install_profile.json", anleitung.to_string().as_bytes()),
            ("version.json", version.to_string().as_bytes()),
        ]);
        let weg =
            format!("/forge/net/minecraftforge/forge/{MC}-61.0.1/forge-{MC}-61.0.1-installer.jar");
        s.datei(&weg, &installer);
        s.datei(&format!("{weg}.sha1"), sha1_hex(&installer).as_bytes());
        // „fab“ gibt es für Fabric, „for“ für Forge.
        let fab = s.mr_version(
            "FAB",
            "fab1",
            "release",
            "fab.jar",
            &mod_jar("fab", "1"),
            json!([]),
        );
        let mut fo = s.mr_version(
            "FOR",
            "for1",
            "release",
            "for.jar",
            &mod_jar("for", "1"),
            json!([]),
        );
        fo["loaders"] = json!(["forge"]);
        s.json("/mr/project/FAB/version", json!([fab]));
        s.json("/mr/project/FOR/version", json!([fo]));
        s.json(
            "/mr/projects",
            json!([
                mr_projekt("FAB", "Fab", "mod"),
                mr_projekt("FOR", "For", "mod")
            ]),
        );

        let a = f.app().await;
        let (quilt, _) = anlegen(&a, "Quilt", Lader::Quilt).await;
        a.profil_aendern(quilt, None, |p| p.client_pack = true)
            .await
            .unwrap();
        let plan = a.planen(quilt, &[wunsch("FAB")], &v()).await.unwrap();
        a.installieren(quilt, &plan, &v()).await.unwrap();
        let (g, _) = spielen(&a, quilt).await;
        assert_eq!(g.lauf.lader.as_ref().unwrap().to_string(), "Quilt 0.29.1");
        assert_eq!(
            geladen(&a, &g.lauf),
            ["fab.jar"],
            "Fabric-Mod ja, Salami-Pack nur mit Fabric"
        );

        let (forge, ordner) = anlegen(&a, "Forge", Lader::Forge).await;
        assert!(
            a.planen(forge, &[wunsch("FAB")], &v()).await.is_err(),
            "keine Fassung für Forge"
        );
        let plan = a.planen(forge, &[wunsch("FOR")], &v()).await.unwrap();
        a.installieren(forge, &plan, &v()).await.unwrap();
        fs::create_dir_all(ordner.join("mods")).unwrap();
        fs::write(ordner.join("mods/meine.jar"), zip(&[("x", b"x")])).unwrap();
        // Zweimal: Was der Launcher selbst nach `mods` legte, ist beim nächsten Start keine eigene Mod.
        for _ in 0..2 {
            let (g, _) = spielen(&a, forge).await;
            assert_eq!(g.lauf.lader.as_ref().unwrap().to_string(), "Forge 61.0.1");
            assert_eq!(namen(&ordner.join("mods")), ["for.jar", "meine.jar"]);
            assert!(g.hinweise.is_empty(), "{:?}", g.hinweise);
        }
        // Ausgeschaltet verschwindet sie; eine gleichnamige Datei des Spielers bleibt und wird gemeldet.
        let i = a.lesen(move |d| d.inhalte(forge)).await.unwrap().inhalte[0].id;
        a.schalten(forge, i, false).await.unwrap();
        spielen(&a, forge).await;
        assert_eq!(namen(&ordner.join("mods")), ["meine.jar"]);
        a.schalten(forge, i, true).await.unwrap();
        let meine = zip(&[("y", b"y")]);
        fs::write(ordner.join("mods/for.jar"), &meine).unwrap();
        let (g, _) = spielen(&a, forge).await;
        assert!(
            g.hinweise.iter().any(|h| h.de.contains("for.jar")),
            "{:?}",
            g.hinweise
        );
        assert_eq!(fs::read(ordner.join("mods/for.jar")).unwrap(), meine);

        // Entfernte Einträge sind auch aus dem Profil weg.
        let mut weg = Weggelegt::default();
        a.inhalt_loeschen(forge, i, &mut weg).await.unwrap();
        assert_eq!(weg.inhalte.len(), 1);
        assert!(a
            .lesen(move |d| d.inhalte(forge))
            .await
            .unwrap()
            .inhalte
            .is_empty());
    }

    /// Eine neuere, unterschriebene Mod ersetzt nur die mitgelieferte. Klappt das Nachladen nicht, startet das
    /// Spiel trotzdem.
    pub async fn nachgeladene_mod() {
        use ring::signature::{Ed25519KeyPair, KeyPair};
        let base64 =
            |d: &[u8]| base64::Engine::encode(&base64::engine::general_purpose::STANDARD, d);
        let f = Feld::neu().await;
        let zufall = ring::rand::SystemRandom::new();
        let schluessel = Ed25519KeyPair::generate_pkcs8(&zufall).unwrap();
        let schluessel = Ed25519KeyPair::from_pkcs8(schluessel.as_ref()).unwrap();
        let beilagen = f.o.path().join("beilagen");
        fs::write(beilagen.join("salami.jar"), mod_jar("salami", "3.0.0+x")).unwrap();
        let nachladen = |wurzel: &str| {
            Arc::new(salami_neues::Nachladen::neu(
                salami_neues::Netz::neu(Duration::from_millis(500)),
                Some(salami_neues::Adressen {
                    github: f.s.basis.clone(),
                    capes: String::new(),
                    update_schluessel: String::new(),
                    mod_schluessel: base64(schluessel.public_key().as_ref()),
                }),
                "3.0.0".parse().unwrap(),
                f.o.path().join(wurzel),
                beilagen.clone(),
                vec!["salami.jar".into()],
            ))
        };
        let neu = mod_jar("salami", "3.0.1+x");
        let summe: String = <sha2::Sha256 as sha2::Digest>::digest(&neu)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        f.s.datei("/neu.jar", &neu);
        let inhalt = json!({"format": 1, "channel": "stable", "sequence": 1, "mod_version": "3.0.1", "jars": {
            MC: {"file": "salami.jar", "url": format!("{}/neu.jar", f.s.basis), "sha256": summe,
                 "size": neu.len(), "minecraft": [MC]}}})
        .to_string();
        let unterschrift = schluessel.sign(format!("salami-mod-manifest-v1\n{inhalt}").as_bytes());
        let liste = "/releases/download/mod-latest/mod-manifest.json";

        let mut erwartet = fs::read(beilagen.join("salami.jar")).unwrap();
        // Erst ohne Liste, dann mit.
        for wurzel in ["ohne", "mit"] {
            let mut a = f.aufbau();
            a.wurzel = f.o.path().join(format!("daten-{wurzel}"));
            fs::create_dir_all(&a.wurzel).unwrap();
            a.schutz = Box::new(Systemschutz::mit_speicher(a.wurzel.clone(), None));
            a.nachladen = Some(nachladen(wurzel));
            let (a, _) = App::oeffnen(a).await.unwrap();
            let (id, _) = anlegen(&a, "Neu", Lader::Fabric).await;
            a.profil_aendern(id, None, |p| p.client_pack = true)
                .await
                .unwrap();
            let (g, _) = spielen(&a, id).await;
            let mut da = geladen(&a, &g.lauf);
            da.sort();
            assert_eq!(da, ["licht.jar", "salami.jar"], "{wurzel}");
            let ordner = a.daten.ordner.wurzel.join("logs/game").join(&g.lauf.id);
            let text = fs::read_to_string(ordner.join("mods.txt")).unwrap();
            let pfad = text.lines().find(|z| z.ends_with("salami.jar")).unwrap();
            assert_eq!(fs::read(pfad).unwrap(), erwartet, "{wurzel}");
            f.s.json(
                liste,
                json!({"payload": inhalt, "signature": base64(unterschrift.as_ref())}),
            );
            erwartet = neu.clone();
        }
    }
}
