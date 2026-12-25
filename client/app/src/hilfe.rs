//! „Log für Hilfe“: ein Text, den der Spieler gefahrlos weitergeben kann.

use crate::hochladen::schluss;
use crate::{logbuch, App, Ergebnis};
use salami_core::abschnitt;
use salami_core::protokoll::fuer_hochladen;
use std::fmt::Write;
use std::path::Path;

const LAUNCHER: usize = 300 << 10;
const LAUF: usize = 600 << 10;
const ZEILEN: usize = 5000;

/// `kopf` sind Angaben zum Programm. Ohne `app` (Daten lassen sich nicht öffnen) fehlt nur ihr Teil. Blockiert kurz.
pub fn hilfetext(
    wurzel: &Path,
    app: Option<&App>,
    lauf: Option<&str>,
    kopf: &str,
) -> Ergebnis<String> {
    let mut t = format!("==== Salami Client ====\n{kopf}\n");
    let system = sysinfo::System::long_os_version().unwrap_or_default();
    let _ = writeln!(t, "System: {system} ({})", std::env::consts::ARCH);
    let _ = writeln!(t, "Arbeitsspeicher: {} MiB", crate::arbeitsspeicher());
    let _ = writeln!(
        t,
        "Zeit: {}",
        chrono::Local::now().format("%Y-%m-%d %H:%M:%S %:z")
    );
    if let Some(a) = app {
        einstellungen(a, &mut t);
    }
    if let Some((a, id)) = app.zip(lauf) {
        lauf_beschreiben(a, id, &mut t)?;
    }
    let pfad = logbuch::pfad(wurzel);
    // Kurz nach einem Wechsel stünde sonst fast nichts da.
    for p in [pfad.with_extension("1.log"), pfad] {
        if let Ok(a) = abschnitt::lesen(&p, -(LAUNCHER as i64), LAUNCHER, true) {
            let name = p.file_name().unwrap_or_default().to_string_lossy();
            let _ = write!(
                t,
                "\n==== {name} ====\n{}",
                schluss(&a.text, LAUNCHER, ZEILEN)
            );
        }
    }
    let namen = app.map(App::kontonamen).transpose()?.unwrap_or_default();
    Ok(fuer_hochladen(&t, &namen))
}

/// Eigene Befehle, Argumente und Ordner können Geheimes enthalten: nur sagen, ob es sie gibt.
fn einstellungen(a: &App, t: &mut String) {
    if let Ok(l) = a.daten.profile() {
        let _ = writeln!(
            t,
            "Profile: {}, davon unlesbar: {}",
            l.profile.len(),
            l.kaputt.len()
        );
    }
    let Ok(e) = a.einstellungen() else {
        let _ = writeln!(t, "Einstellungen: unlesbar");
        return;
    };
    let ja = |w: bool| if w { "ja" } else { "nein" };
    let befehle = &e.hooks;
    let eigene = [&befehle.pre_launch, &befehle.wrapper, &befehle.post_exit];
    let _ = writeln!(
        t,
        "Speicher: {}-{} MiB, Downloads: {}, schnelle Grafikkarte: {}, eigene Startbefehle: {}, eigene Java-Argumente: {}, verlegte Spieldaten: {}",
        e.global_memory_settings.min,
        e.global_memory_settings.max,
        e.concurrent_downloads,
        ja(e.prefer_high_performance_gpu),
        ja(eigene.iter().any(|b| b.is_some())),
        ja(e.global_custom_jvm_args.is_some()),
        ja(e.custom_game_directory.is_some()),
    );
}

fn lauf_beschreiben(a: &App, id: &str, t: &mut String) -> Ergebnis<()> {
    let l = a.kern.lauf(id)?;
    let lader = l.lader.as_ref().map_or("ohne".into(), |l| l.to_string());
    let _ = writeln!(
        t,
        "\n==== Spiel {id} ====\nMinecraft {}, Modlader: {lader}",
        l.minecraft
    );
    match &l.ende {
        Some(e) => {
            let _ = writeln!(
                t,
                "Ende nach {} s, Code {:?}, Signal {:?}, {}",
                e.dauer_sekunden,
                e.code,
                e.signal,
                match e.grund {
                    salami_core::lauf::Endegrund::Normal => "normal",
                    salami_core::lauf::Endegrund::Beendet => "beendet",
                    salami_core::lauf::Endegrund::Absturz { .. } => "Absturz",
                }
            );
        }
        None => t.push_str("Kein Ende bekannt\n"),
    }
    if let Ok(p) = l.profil.parse().map(|id| a.daten.inhalte(id)) {
        let namen: Vec<String> = p?
            .inhalte
            .into_iter()
            .filter(|i| i.enabled)
            .filter_map(|i| {
                Some(format!(
                    "{} {}",
                    i.display_name?,
                    i.version.unwrap_or_default()
                ))
            })
            .collect();
        let _ = writeln!(t, "Inhalte ({}): {}", namen.len(), namen.join(", "));
    }
    t.push_str(&a.gesaeubert(&a.kern.protokolldatei(id)?, LAUF, ZEILEN)?);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testfeld::Feld;
    use std::fs;

    #[tokio::test]
    async fn nichts_geheimes() {
        let f = Feld::neu().await;
        let (id, _) = f.profil("Geheimer Name");
        f.lauf(
            "20261224-1",
            id,
            1,
            "Spielzeile a@b.de\n--accessToken 0123456789abcdef0123\n",
        );
        let wurzel = f.app.daten.ordner.wurzel.clone();
        let log = logbuch::pfad(&wurzel);
        fs::create_dir_all(log.parent().unwrap()).unwrap();
        fs::write(&log, "Launcherzeile\n").unwrap();
        fs::write(log.with_extension("1.log"), "davor\n").unwrap();
        fs::write(
            wurzel.join("launcher_config.json"),
            r#"{"hooks": {"pre_launch": "sag passwort123"}, "global_custom_jvm_args": "-Dgeheim=abc"}"#,
        )
        .unwrap();
        let t = hilfetext(&wurzel, Some(&f.app), Some("20261224-1"), "Version 9").unwrap();
        for da in [
            "Version 9",
            "Launcherzeile",
            "davor",
            "Spielzeile <E-Mail>",
            "Startbefehle: ja",
            "Minecraft 1.21",
        ] {
            assert!(t.contains(da), "{da}: {t}");
        }
        for weg in [
            "passwort123",
            "geheim=abc",
            "0123456789abcdef",
            "Geheimer Name",
        ] {
            assert!(!t.contains(weg), "{weg}");
        }
        assert!(hilfetext(&wurzel, Some(&f.app), Some("../x"), "").is_err());
        assert!(hilfetext(&wurzel, None, None, "")
            .unwrap()
            .contains("Launcherzeile"));
    }
}
