//! Der Launcher auf einem USB-Stick: erstellen, entsperren, Passwort, sicher beenden.

use super::{blockierend, P};
use crate::fehler::{t, Fehler, R};
use crate::programm::Programm;
use salami_auth::Geheim;
use salami_auth::{stick as passwort, Kontenverwaltung, Passwortschutz};
use salami_stick as stick;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Arc;
use uuid::Uuid;

#[derive(Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Schloss {
    Offen,
    Gesperrt,
    /// Noch kein Passwort; Konten lassen sich so nicht speichern.
    Ohne,
}

#[derive(Serialize)]
pub struct Stand {
    /// `None`: Der Launcher läuft vom Rechner.
    schloss: Option<Schloss>,
    ordner: Option<PathBuf>,
    /// Warum sich von hier aus kein Stick erstellen lässt
    hindernis: Option<&'static str>,
}

#[tauri::command]
pub async fn stick_stand(p: P<'_>) -> R<Stand> {
    let Some(s) = &p.stick else {
        let flatpak = std::env::var_os("FLATPAK_ID").is_some();
        return Ok(Stand {
            schloss: None,
            ordner: None,
            hindernis: flatpak.then_some("flatpak"),
        });
    };
    let schloss = match s.passwort().is_some() {
        true => Schloss::Offen,
        false => {
            let daten = s.ort.daten.clone();
            match blockierend(move || Ok(passwort::gesperrt(&daten)?)).await {
                Ok(true) => Schloss::Gesperrt,
                // Was nicht lesbar ist, meldet das Öffnen besser.
                _ => Schloss::Ohne,
            }
        }
    };
    Ok(Stand {
        schloss: Some(schloss),
        ordner: Some(s.ort.ordner.clone()),
        hindernis: Some("stick"),
    })
}

fn vom_stick(p: &Arc<Programm>) -> R<PathBuf> {
    match &p.stick {
        Some(s) => {
            s.bereit()?;
            Ok(s.ort.daten.clone())
        }
        None => Err(Fehler::eingabe("stick")),
    }
}

/// Ein falsches Passwort ändert nichts, und es gibt beliebig viele Versuche.
#[tauri::command]
pub async fn stick_entsperren(p: P<'_>, passwort: String) -> R<()> {
    let daten = vom_stick(&p)?;
    let geheim = Geheim::neu(passwort);
    let g = geheim.clone();
    blockierend(move || Ok(passwort::pruefen(&daten, &g)?)).await?;
    p.stick_passwort(Some(geheim));
    p.neu_oeffnen().await.map(|_| ())
}

/// `alt` fehlt nur, solange der Stick noch kein Passwort hat.
#[tauri::command]
pub async fn stick_passwort_setzen(p: P<'_>, alt: Option<String>, neu: String) -> R<()> {
    let daten = vom_stick(&p)?;
    let (alt, neu) = (alt.map(Geheim::neu), Geheim::neu(neu));
    let (a, n, d) = (alt.clone(), neu.clone(), daten.clone());
    let gesperrt = blockierend(move || {
        passwort::laenge_pruefen(&n)?;
        let gesperrt = passwort::gesperrt(&d)?;
        if gesperrt {
            let alt = a.ok_or(salami_auth::Fehler::PasswortNoetig)?;
            passwort::pruefen(&d, &alt)?;
        }
        Ok(gesperrt)
    })
    .await?;
    let zu = p.stick_zuhalten().await?;
    let n = neu.clone();
    let gewechselt = blockierend(move || {
        match alt.filter(|_| gesperrt) {
            Some(alt) => passwort::wechseln(&daten, &alt, &n)?,
            None => {
                let schutz = Box::new(Passwortschutz::neu(n)?);
                Kontenverwaltung::neu(&daten, schutz, salami_auth::Einstellungen::neu(None))
                    .festschreiben()?;
            }
        }
        let _ = stick::sichern(&daten);
        Ok(())
    })
    .await;
    if gewechselt.is_ok() {
        p.stick_passwort(Some(neu));
    }
    drop(zu);
    let offen = p.geoeffnet().await;
    p.senden("konten_geaendert", ());
    gewechselt?;
    offen.map(|_| ())
}

/// Passwort vergessen: Die Konten werden beiseitegelegt, alles andere bleibt. `false`: Rückfrage abgelehnt.
#[tauri::command]
pub async fn stick_zuruecksetzen(p: P<'_>) -> R<bool> {
    let daten = vom_stick(&p)?;
    p.ruhe().await?;
    let ja = p.fragen(
        t("Ohne Konten weitermachen?", "Continue without accounts?"),
        t(
            "Du meldest dich danach neu an. Profile, Welten und Einstellungen bleiben. Die verschlossenen Konten bleiben als Datei auf dem Stick liegen, falls dir das Passwort wieder einfällt.",
            "You will sign in again afterwards. Profiles, worlds and settings stay. The locked accounts stay on the stick as a file in case you remember the password.",
        ),
        t("Ohne Konten weiter", "Continue without accounts"),
    );
    if !ja.await? {
        return Ok(false);
    }
    let zu = p.stick_zuhalten().await?;
    blockierend(move || Ok(passwort::zuruecksetzen(&daten)?)).await?;
    p.stick_passwort(None);
    drop(zu);
    p.geoeffnet().await?;
    p.senden("konten_geaendert", ());
    Ok(true)
}

fn nur_vom_rechner(p: &Arc<Programm>) -> R<()> {
    match &p.stick {
        Some(_) => Err(Fehler::neu(
            "stick_vom_stick",
            t(
                "Das geht nur an deinem eigenen Rechner.",
                "This only works on your own computer.",
            ),
            t(
                "Öffne dort den installierten Launcher und stecke den Stick ein.",
                "Open the installed launcher there and plug in the stick.",
            ),
        )),
        None => Ok(()),
    }
}

#[tauri::command]
pub async fn stick_laufwerke(p: P<'_>) -> R<Vec<stick::Laufwerk>> {
    nur_vom_rechner(&p)?;
    blockierend(|| Ok(stick::laufwerke(None))).await
}

fn dieses_programm(beilagen: PathBuf) -> R<stick::Programm> {
    let version = env!("CARGO_PKG_VERSION").to_owned();
    if let Some(bild) = std::env::var_os("APPIMAGE").filter(|_| cfg!(target_os = "linux")) {
        return Ok(stick::Programm {
            version,
            datei: bild.into(),
            beilagen: None,
        });
    }
    let exe = std::env::current_exe().map_err(Fehler::system)?;
    let app = exe
        .ancestors()
        .find(|a| a.extension().is_some_and(|e| e == "app"));
    Ok(stick::Programm {
        version,
        beilagen: Some(beilagen).filter(|b| app.is_none() && b.is_dir()),
        datei: app.unwrap_or(&exe).to_owned(),
    })
}

/// Zählt alle Dateien; das kann dauern und lässt sich abbrechen.
#[tauri::command]
pub async fn stick_umfang(p: P<'_>, vorgang: Uuid) -> R<stick::Umfang> {
    nur_vom_rechner(&p)?;
    let v = p.vorgang(vorgang)?;
    let app = p.app().await?;
    let programm = dieses_programm(p.beilagen.clone())?;
    let abbruch = v.abbruch.clone();
    let (daten, kern) = (app.daten.clone(), app.kernordner());
    let zaehlen = move |konten: &Kontenverwaltung, _: &salami_auth::Abbruch| {
        let q = stick::Quelle {
            daten: &daten,
            konten,
            kern: &kern,
            programm: &programm,
        };
        Ok(stick::umfang(&q, &abbruch))
    };
    Ok(app.konto(&v.abbruch, zaehlen).await??)
}

#[derive(Deserialize)]
pub struct Wunsch {
    /// Pfad aus `stick_laufwerke`; gilt nur, wenn dort immer noch so ein Stick steckt.
    laufwerk: PathBuf,
    profile: Vec<Uuid>,
    konten: Vec<Uuid>,
    passwort: Option<String>,
    spieldateien: bool,
}

#[tauri::command]
pub async fn stick_erstellen(p: P<'_>, wunsch: Wunsch, vorgang: Uuid) -> R<stick::Fertig> {
    nur_vom_rechner(&p)?;
    let v = p.vorgang(vorgang)?;
    let app = p.app().await?;
    let laeuft = app.laufende();
    if laeuft
        .iter()
        .any(|l| wunsch.profile.iter().any(|w| w.to_string() == l.profil))
    {
        return Err(salami_app_kern::Fehler::SpielLaeuft.into());
    }
    let programm = dieses_programm(p.beilagen.clone())?;
    let auftrag = stick::Auftrag {
        laufwerk: wunsch.laufwerk,
        profile: wunsch.profile,
        konten: wunsch.konten,
        passwort: wunsch.passwort.map(Geheim::neu),
        spieldateien: wunsch.spieldateien,
    };
    let (abbruch, melden) = (v.abbruch.clone(), v.stick());
    let (daten, kern) = (app.daten.clone(), app.kernordner());
    let erstellen = move |konten: &Kontenverwaltung, _: &salami_auth::Abbruch| {
        let q = stick::Quelle {
            daten: &daten,
            konten,
            kern: &kern,
            programm: &programm,
        };
        Ok(stick::erstellen(&q, &auftrag, &abbruch, &melden))
    };
    Ok(app.konto(&v.abbruch, erstellen).await??)
}

/// Schließt alles und wartet, bis es auf dem Stick steht. Danach lässt sich nur noch das Fenster schließen.
#[tauri::command]
pub async fn stick_beenden(p: P<'_>) -> R<()> {
    let daten = vom_stick(&p)?;
    p.ruhe().await?;
    p.stick_beendet();
    p.schliessen().await;
    blockierend(move || stick::sichern(&daten).map_err(Fehler::system)).await
}
