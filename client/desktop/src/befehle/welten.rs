use super::programm::datei;
use super::{blockierend, spielordner, P};
use crate::bild::ordner_oeffnen;
use crate::fehler::{Fehler, R};
use salami_app_kern::App;
use salami_welten::abfrage::Status;
use salami_welten::screenshots::{self, Screenshot};
use salami_welten::serverliste::{self, Angaben, Serverliste};
use salami_welten::welten::{self, NeueWelt, Welt};
use salami_welten::Lauf;
use serde::Deserialize;
use std::path::Path;
use tauri_plugin_clipboard_manager::ClipboardExt;
use uuid::Uuid;

#[tauri::command]
pub async fn welten_liste(p: P<'_>, profil: Uuid) -> R<Vec<Welt>> {
    let o = spielordner(&p.app().await?, profil).await?;
    blockierend(move || Ok(welten::liste(&o)?)).await
}

#[tauri::command]
pub async fn welt_kopieren(
    p: P<'_>,
    profil: Uuid,
    welt: String,
    nach: Uuid,
    name: String,
    vorgang: Uuid,
) -> R<NeueWelt> {
    let v = p.vorgang(vorgang)?;
    let app = p.app().await?;
    let von = spielordner(&app, profil).await?;
    let ziel = spielordner(&app, nach).await?;
    let (abbruch, melden) = (v.abbruch.clone(), v.bytes());
    blockierend(move || {
        let lauf = Lauf {
            abbruch: &abbruch,
            melden: &melden,
        };
        Ok(welten::kopieren(&von, &welt, &ziel, &name, lauf)?)
    })
    .await
}

#[tauri::command]
pub async fn welt_importieren(p: P<'_>, profil: Uuid, datei: Uuid, vorgang: Uuid) -> R<NeueWelt> {
    let quelle = self::datei(&p, datei)?;
    let v = p.vorgang(vorgang)?;
    let ziel = spielordner(&p.app().await?, profil).await?;
    let (abbruch, melden) = (v.abbruch.clone(), v.bytes());
    blockierend(move || {
        let lauf = Lauf {
            abbruch: &abbruch,
            melden: &melden,
        };
        Ok(welten::importieren(&quelle, &ziel, lauf)?)
    })
    .await
}

#[tauri::command]
pub async fn welt_loeschen(p: P<'_>, profil: Uuid, welt: String) -> R<String> {
    let app = p.app().await?;
    let (o, korb) = (spielordner(&app, profil).await?, app.papierkorb());
    blockierend(move || {
        let ziel = welten::loeschen(&o, &welt, &korb)?;
        let name = ziel.file_name().unwrap_or_default();
        Ok(name.to_string_lossy().into_owned())
    })
    .await
}

/// `abgelegt` kommt von [`welt_loeschen`].
#[tauri::command]
pub async fn welt_zurueckholen(
    p: P<'_>,
    profil: Uuid,
    welt: String,
    abgelegt: String,
) -> R<String> {
    let app = p.app().await?;
    let (o, korb) = (spielordner(&app, profil).await?, app.papierkorb());
    blockierend(move || Ok(welten::zurueckholen(&o, &welt, &korb, &abgelegt)?)).await
}

#[tauri::command]
pub async fn welt_ordner_oeffnen(p: P<'_>, profil: Uuid, welt: String) -> R<()> {
    let o = spielordner(&p.app().await?, profil).await?;
    blockierend(move || {
        let da = welten::liste(&o)?.into_iter().any(|w| w.ordner == welt);
        if !da {
            return Err(salami_welten::Fehler::Verschwunden { name: welt }.into());
        }
        ordner_oeffnen(o.join("saves").join(welt))
    })
    .await
}

#[derive(Deserialize)]
pub struct Serverangaben {
    name: String,
    adresse: String,
    #[serde(default)]
    pakete: Option<bool>,
}

/// Das Spiel überschreibt die Liste beim Beenden; auch Profile mit demselben Ordner zählen.
fn im_spiel(app: &App, ordner: &Path) -> bool {
    app.laufende().iter().any(|l| l.spielordner == ordner)
}

async fn serverliste_aendern(
    p: &P<'_>,
    profil: Uuid,
    arbeit: impl FnOnce(&Path, bool) -> salami_welten::Ergebnis<Serverliste> + Send + 'static,
) -> R<Serverliste> {
    let app = p.app().await?;
    let o = spielordner(&app, profil).await?;
    blockierend(move || Ok(arbeit(&o, im_spiel(&app, &o))?)).await
}

#[tauri::command]
pub async fn server_liste(p: P<'_>, profil: Uuid) -> R<Serverliste> {
    let o = spielordner(&p.app().await?, profil).await?;
    blockierend(move || Ok(serverliste::lesen(&o)?)).await
}

#[tauri::command]
pub async fn server_speichern(
    p: P<'_>,
    profil: Uuid,
    stand: String,
    stelle: Option<usize>,
    angaben: Serverangaben,
) -> R<Serverliste> {
    serverliste_aendern(&p, profil, move |o, laeuft| {
        let a = Angaben {
            name: &angaben.name,
            adresse: &angaben.adresse,
            pakete: angaben.pakete,
        };
        match stelle {
            Some(s) => serverliste::aendern(o, laeuft, &stand, s, &a),
            None => serverliste::hinzufuegen(o, laeuft, &a),
        }
    })
    .await
}

#[tauri::command]
pub async fn server_loeschen(
    p: P<'_>,
    profil: Uuid,
    stand: String,
    stelle: usize,
) -> R<Serverliste> {
    let weg = move |o: &Path, laeuft| serverliste::loeschen(o, laeuft, &stand, stelle);
    serverliste_aendern(&p, profil, weg).await
}

#[tauri::command]
pub async fn server_sortieren(
    p: P<'_>,
    profil: Uuid,
    stand: String,
    reihenfolge: Vec<usize>,
) -> R<Serverliste> {
    let neu = move |o: &Path, laeuft| serverliste::sortieren(o, laeuft, &stand, &reihenfolge);
    serverliste_aendern(&p, profil, neu).await
}

#[tauri::command]
pub async fn server_status(p: P<'_>, adresse: String) -> R<Status> {
    Ok(p.abfrage.status(&adresse).await?)
}

#[tauri::command]
pub async fn screenshots_liste(p: P<'_>, profil: Uuid) -> R<Vec<Screenshot>> {
    let o = spielordner(&p.app().await?, profil).await?;
    blockierend(move || Ok(screenshots::liste(&o)?)).await
}

#[tauri::command]
pub async fn screenshots_loeschen(p: P<'_>, profil: Uuid, namen: Vec<String>) -> R<()> {
    let app = p.app().await?;
    let (o, korb) = (spielordner(&app, profil).await?, app.papierkorb());
    blockierend(move || {
        for n in &namen {
            screenshots::loeschen(&o, n, &korb)?;
        }
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn screenshot_kopieren(p: P<'_>, profil: Uuid, name: String) -> R<()> {
    /// Ein winziges PNG kann sich zu Gigabytes entpacken.
    const BILDPUNKTE: u64 = 64_000_000;
    let o = spielordner(&p.app().await?, profil).await?;
    let griff = p.griff.clone();
    blockierend(move || {
        let s = screenshots::finden(&o, &name)?;
        let klein = s
            .masse
            .is_some_and(|(b, h)| u64::from(b) * u64::from(h) <= BILDPUNKTE);
        if !klein {
            return Err(salami_welten::Fehler::BildUnlesbar { name }.into());
        }
        let bild = tauri::image::Image::from_path(&s.pfad).map_err(Fehler::system)?;
        griff.clipboard().write_image(&bild).map_err(Fehler::system)
    })
    .await
}
