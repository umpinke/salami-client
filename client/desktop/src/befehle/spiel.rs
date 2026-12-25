use super::{blockierend, P};
use crate::bild::ordner_oeffnen;
use crate::fehler::{Fehler, R};
use crate::programm::Direkt;
use salami_app_kern::{Kontowahl, Startwunsch};
use salami_core::abschnitt::Abschnitt;
use salami_core::lauf::{Endegrund, Lauf};
use salami_core::protokoll::Schwaerzer;
use salami_daten::Text;
use serde::Serialize;
use std::fs::File;
use std::io::Read;
use uuid::Uuid;

#[derive(Serialize)]
pub struct Laufansicht {
    #[serde(flatten)]
    lauf: Lauf,
    laeuft: bool,
    speicher: Option<u64>,
}

#[derive(Serialize)]
pub struct Gestartet {
    lauf: Lauf,
    hinweise: Vec<Text>,
}

fn kontowahl(konto: Option<Uuid>) -> Kontowahl {
    #[cfg(feature = "testkonto")]
    if cfg!(debug_assertions) && std::env::var_os("SALAMI_TESTKONTO").is_some() {
        return Kontowahl::Test;
    }
    konto.map_or(Kontowahl::Profil, Kontowahl::Fest)
}

#[tauri::command]
pub async fn spiel_starten(
    p: P<'_>,
    profil: Uuid,
    konto: Option<Uuid>,
    direkt: Option<Direkt>,
    ordner_anlegen: bool,
    vorgang: Uuid,
) -> R<Gestartet> {
    let direkt = direkt.map(|d| d.pruefen()).transpose()?;
    let v = p.vorgang(vorgang)?;
    let app = p.app().await?;
    p.java_anhalten();
    let wunsch = Startwunsch {
        konto: kontowahl(konto),
        direkt,
        ordner_anlegen,
    };
    let g = app.starten(profil, wunsch, &v).await?;
    p.beobachten(&app, g.lauf.id.clone());
    for e in ["laeufe_geaendert", "profile_geaendert"] {
        p.senden(e, ());
    }
    if app
        .einstellungen
        .laden()
        .is_ok_and(|e| e.werte.hide_on_process_start)
    {
        p.verstecken();
    }
    Ok(Gestartet {
        lauf: g.lauf,
        hinweise: g.hinweise,
    })
}

#[tauri::command]
pub async fn laeufe_liste(p: P<'_>) -> R<Vec<Laufansicht>> {
    let app = p.app().await?;
    blockierend(move || {
        let ansicht = |lauf: Lauf| {
            let laeuft = lauf.laeuft();
            Laufansicht {
                laeuft,
                speicher: laeuft.then(|| lauf.speicher()).flatten(),
                lauf,
            }
        };
        Ok(app.laeufe().into_iter().map(ansicht).collect())
    })
    .await
}

#[tauri::command]
pub async fn lauf_beenden(p: P<'_>, lauf: String) -> R<()> {
    Ok(p.app().await?.beenden(&lauf).await?)
}

#[tauri::command]
pub async fn laeufe_beenden(p: P<'_>) -> R<()> {
    let app = p.app().await?;
    let mut ergebnis = Ok(());
    // Klemmt eines, sollen die anderen trotzdem enden.
    for l in app.laufende() {
        ergebnis = ergebnis.and(app.beenden(&l.id).await);
    }
    Ok(ergebnis?)
}

/// Mehr auf einmal hielte die Oberfläche an.
pub const STUECK: usize = 4 << 20;

#[tauri::command]
pub async fn lauf_protokoll(p: P<'_>, lauf: String, marke: i64, menge: usize) -> R<Abschnitt> {
    let app = p.app().await?;
    blockierend(move || Ok(app.protokoll(&lauf, marke, menge.min(STUECK))?)).await
}

#[tauri::command]
pub async fn lauf_ordner_oeffnen(p: P<'_>, lauf: String) -> R<()> {
    let ordner = p.app().await?.laufordner(&lauf)?;
    blockierend(move || ordner_oeffnen(ordner)).await
}

#[tauri::command]
pub async fn lauf_absturzbericht(p: P<'_>, lauf: String) -> R<Option<String>> {
    const HOECHSTENS: u64 = 4 << 20;
    let app = p.app().await?;
    blockierend(move || {
        let Some(l) = app.laeufe().into_iter().find(|l| l.id == lauf) else {
            return Err(Fehler::verfallen());
        };
        let Some(Endegrund::Absturz { bericht: Some(b) }) = l.ende.map(|e| e.grund) else {
            return Ok(None);
        };
        // Der Pfad steht in einer Datei; ausgegeben wird nur, was im Spielordner liegt.
        let echt = b.canonicalize().ok();
        let echt = echt.filter(|b| {
            let ordner = l.spielordner.canonicalize();
            ordner.is_ok_and(|o| b.starts_with(o)) && b.is_file()
        });
        let Some(datei) = echt.and_then(|b| File::open(b).ok()) else {
            return Ok(None);
        };
        let mut bytes = vec![];
        let gelesen = datei.take(HOECHSTENS).read_to_end(&mut bytes);
        gelesen.map_err(Fehler::system)?;
        let text = String::from_utf8_lossy(&bytes);
        Ok(Some(Schwaerzer::neu(vec![]).text(&text)))
    })
    .await
}

#[tauri::command]
pub async fn lauf_protokoll_hochladen(p: P<'_>, lauf: String) -> R<String> {
    Ok(p.app().await?.protokoll_hochladen(&lauf).await?)
}
