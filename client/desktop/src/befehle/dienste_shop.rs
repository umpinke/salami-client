//! Shop, Angelegtes, eigene Capes und Galerie

use super::programm::datei;
use super::{blockierend, P};
use crate::fehler::{t, R};
use crate::programm::dateiname;
use crate::rueckfrage::{als_pfad, ergebnis};
use base64::{engine::general_purpose::STANDARD, Engine};
use salami_dienste::angelegtes::{Angelegtes, Platz, Schritt};
use salami_dienste::capebild::vorlage;
use salami_dienste::capes::{Capesammlung, EigenesCape, Pruefstand, Quelle};
use salami_dienste::galerie::{Galerie, Gemeldet, Meldegrund};
use salami_dienste::katalog::{Belohnungen, Katalog};
use salami_dienste::pruefen::Wartend;
use salami_dienste::Code;
use serde::Deserialize;
use std::sync::Arc;
use uuid::Uuid;

/// Mehr nimmt die Prüfung ohnehin nicht an; so landet nichts Riesiges im Speicher.
const PNG_HOECHSTENS: usize = 4 << 20;

#[tauri::command]
pub async fn katalog_lesen(p: P<'_>, neu: bool) -> R<Arc<Katalog>> {
    Ok(p.app().await?.salami.katalog_lesen(neu))
}

#[tauri::command]
pub async fn belohnungen_lesen(p: P<'_>, neu: bool) -> R<Belohnungen> {
    Ok(p.app().await?.salami.belohnungen_lesen(neu))
}

#[tauri::command]
pub async fn angelegtes_lesen(p: P<'_>) -> R<Angelegtes> {
    let s = p.app().await?.salami;
    blockierend(move || Ok(s.angelegtes_lesen()?)).await
}

#[tauri::command]
pub async fn angelegtes_aendern(p: P<'_>, schritte: Vec<Schritt>) -> R<Angelegtes> {
    Ok(p.app().await?.salami.angelegtes_aendern(schritte).await?)
}

#[tauri::command]
pub async fn mini_me_lesen(p: P<'_>) -> R<Option<Platz>> {
    Ok(p.app().await?.mini_me().await?)
}

#[tauri::command]
pub async fn mini_me_setzen(p: P<'_>, platz: Option<Platz>) -> R<()> {
    Ok(p.app().await?.mini_me_setzen(platz).await?)
}

#[tauri::command]
pub async fn salamicapes_liste(p: P<'_>) -> R<Capesammlung> {
    Ok(p.app().await?.salami.salamicapes_liste().await?)
}

#[derive(Deserialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Capequelle {
    Datei { datei: Uuid },
    Gemalt { png: String },
}

#[tauri::command]
pub async fn salamicape_hinzufuegen(
    p: P<'_>,
    quelle: Capequelle,
    name: Option<String>,
    ersetzt: Option<String>,
) -> R<EigenesCape> {
    let quelle = match quelle {
        Capequelle::Datei { datei: d } => Quelle::Datei(datei(&p, d)?),
        Capequelle::Gemalt { png } if png.len() / 4 * 3 > PNG_HOECHSTENS + 3 => {
            return Err(salami_dienste::Fehler::from(Code::ZuGross).into());
        }
        Capequelle::Gemalt { png } => {
            let bytes = STANDARD.decode(png);
            Quelle::Png(bytes.map_err(|_| salami_dienste::Fehler::from(Code::PasstNicht))?)
        }
    };
    let s = p.app().await?.salami;
    Ok(s.salamicape_hinzufuegen(quelle, name, ersetzt).await?)
}

#[tauri::command]
pub async fn salamicape_umbenennen(p: P<'_>, cape: String, name: String) -> R<()> {
    let s = p.app().await?.salami;
    Ok(s.salamicape_umbenennen(cape, name).await?)
}

#[tauri::command]
pub async fn salamicape_loeschen(p: P<'_>, cape: String) -> R<()> {
    Ok(p.app().await?.salami.salamicape_loeschen(cape).await?)
}

#[tauri::command]
pub async fn salamicape_waehlen(p: P<'_>, cape: Option<String>) -> R<()> {
    Ok(p.app().await?.salami.salamicape_waehlen(cape).await?)
}

#[tauri::command]
pub async fn salamicape_einreichen(p: P<'_>, cape: String) -> R<Pruefstand> {
    Ok(p.app().await?.salami.salamicape_einreichen(cape).await?)
}

#[tauri::command]
pub async fn salamicape_vorlage_speichern(p: P<'_>) -> R<Option<String>> {
    let d = p
        .dateidialog(t("Vorlage speichern", "Save template"))
        .set_file_name(t("salami-cape-vorlage.png", "salami-cape-template.png"))
        .add_filter("PNG", &["png"]);
    let Some(ziel) = ergebnis(|s| d.save_file(s)).await.and_then(als_pfad) else {
        return Ok(None);
    };
    let ziel = super::mit_endung(ziel, "png");
    let name = dateiname(&ziel);
    blockierend(move || Ok(salami_core::datei::schreiben(&ziel, &vorlage())?)).await?;
    Ok(Some(name))
}

#[tauri::command]
pub async fn galerie_lesen(p: P<'_>, neu: bool) -> R<Galerie> {
    Ok(p.app().await?.salami.galerie_lesen(neu).await?)
}

#[tauri::command]
pub async fn galerie_uebernehmen(p: P<'_>, bild: String, waehlen: bool) -> R<EigenesCape> {
    let s = p.app().await?.salami;
    Ok(s.galerie_uebernehmen(bild, waehlen).await?)
}

#[tauri::command]
pub async fn galerie_melden(
    p: P<'_>,
    bild: String,
    grund: Meldegrund,
    notiz: Option<String>,
) -> R<Gemeldet> {
    let s = p.app().await?.salami;
    Ok(s.galerie_melden(bild, grund, notiz).await?)
}

#[tauri::command]
pub async fn pruefliste_lesen(p: P<'_>) -> R<Option<Vec<Wartend>>> {
    Ok(p.app().await?.salami.pruefliste().await?)
}

#[tauri::command]
pub async fn cape_annehmen(p: P<'_>, bild: String) -> R<()> {
    Ok(p.app().await?.salami.cape_annehmen(&bild).await?)
}

#[tauri::command]
pub async fn cape_ablehnen(p: P<'_>, bild: String, grund: String) -> R<()> {
    Ok(p.app().await?.salami.cape_ablehnen(&bild, &grund).await?)
}
