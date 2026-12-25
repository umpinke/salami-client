use super::programm::datei;
use super::{blockierend, P};
use crate::fehler::{plattformfehler, t, Fehler, Handladungen, Plattformfehler, HAND, R};
use crate::programm::{still, Programm};
use salami_app_kern::{Eigene, Ersetzt, Modort, Weggelegt};
use salami_daten::modell::{Inhalt, Lader};
use salami_daten::profile::Kaputt;
use salami_inhalte::beschaffen::downloads_durchsuchen;
use salami_inhalte::plan::{Aktualisierung, Plan, Wunsch};
use salami_inhalte::plattform::{
    Bereich, Dienste, Kategorie, Kurzinfo, Plattform, Projekt, Suche, Trefferliste, Version,
};
use salami_inhalte::Handladung;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Arc;
use uuid::Uuid;

fn geaendert(p: &Programm, profil: Uuid) {
    p.senden("inhalte_geaendert", serde_json::json!({ "profil": profil }));
}

#[derive(Serialize)]
pub struct Profilinhalte {
    inhalte: Vec<Inhalt>,
    eigene: Vec<Eigene>,
    kaputt: Vec<Kaputt>,
}

#[tauri::command]
pub async fn inhalte_liste(p: P<'_>, profil: Uuid) -> R<Profilinhalte> {
    let (l, eigene) = p.app().await?.inhalte(profil).await?;
    Ok(Profilinhalte {
        inhalte: l.inhalte,
        eigene,
        kaputt: l.kaputt,
    })
}

#[tauri::command]
pub async fn inhalte_schalten(p: P<'_>, profil: Uuid, inhalte: Vec<Uuid>, an: bool) -> R<()> {
    let app = p.app().await?;
    let mut ergebnis = Ok(());
    for i in inhalte {
        ergebnis = app.schalten(profil, i, an).await;
        if ergebnis.is_err() {
            break;
        }
    }
    // Auch nach einem Fehler: Ein Teil kann schon umgeschaltet sein.
    geaendert(&p, profil);
    Ok(ergebnis?)
}

#[tauri::command]
pub async fn inhalte_loeschen(
    p: P<'_>,
    profil: Uuid,
    inhalte: Vec<Uuid>,
    kennungen: Vec<String>,
) -> R<Uuid> {
    let app = p.app().await?;
    let mut weg = Weggelegt::default();
    let mut ergebnis = Ok(());
    for i in inhalte {
        ergebnis = app.inhalt_loeschen(profil, i, &mut weg).await;
        if ergebnis.is_err() {
            break;
        }
    }
    if ergebnis.is_ok() && !kennungen.is_empty() {
        let eigene = app.eigene_loeschen(profil, kennungen).await;
        ergebnis = eigene.map(|l| weg.dateien.extend(l));
    }
    geaendert(&p, profil);
    ergebnis?;
    Ok(p.weggelegt.merken((profil, weg)))
}

/// Nimmt [`inhalte_loeschen`] zurück.
#[tauri::command]
pub async fn inhalte_zurueckholen(p: P<'_>, zurueck: Uuid) -> R<()> {
    let (profil, weg) = p.weggelegt.holen(zurueck)?;
    let ergebnis = p.app().await?.weggelegtes_holen(profil, weg).await;
    geaendert(&p, profil);
    Ok(ergebnis?)
}

#[tauri::command]
pub async fn inhalte_aktualisieren_erlauben(
    p: P<'_>,
    profil: Uuid,
    inhalte: Vec<Uuid>,
    erlaubt: bool,
) -> R<()> {
    let app = p.app().await?;
    app.lesen(move |d| {
        d.inhalte_aendern(profil, |l| {
            for i in l.iter_mut().filter(|i| inhalte.contains(&i.id)) {
                i.updates_enabled = erlaubt;
            }
        })
    })
    .await?;
    geaendert(&p, profil);
    Ok(())
}

#[derive(Serialize)]
pub struct Aktualisierungen {
    neu: Vec<Aktualisierung>,
    fehler: Vec<Plattformfehler>,
}

#[tauri::command]
pub async fn inhalte_aktualisierungen(
    p: P<'_>,
    profil: Uuid,
    vorgang: Uuid,
) -> R<Aktualisierungen> {
    let v = p.vorgang(vorgang)?;
    let a = p.app().await?.aktualisierungen(profil, &v).await?;
    Ok(Aktualisierungen {
        neu: a.neu,
        fehler: plattformfehler(a.fehler),
    })
}

#[derive(Serialize)]
pub struct Aktualisiert {
    neu: Vec<String>,
    hand: Option<Handladungen>,
    fehler: Vec<Plattformfehler>,
}

#[tauri::command]
pub async fn inhalte_aktualisieren(
    p: P<'_>,
    profil: Uuid,
    inhalte: Option<Vec<Uuid>>,
    vorgang: Uuid,
) -> R<Aktualisiert> {
    let v = p.vorgang(vorgang)?;
    let app = p.app().await?;
    let a = app.aktualisieren(profil, inhalte.as_deref(), &v).await;
    geaendert(&p, profil);
    let a = a?;
    Ok(Aktualisiert {
        neu: a.neu,
        hand: Handladungen::neu(a.hand),
        fehler: plattformfehler(a.fehler),
    })
}

#[derive(Serialize)]
pub struct Planansicht {
    plan: Uuid,
    #[serde(flatten)]
    inhalt: Plan,
}

#[tauri::command]
pub async fn inhalte_planen(
    p: P<'_>,
    profil: Uuid,
    wuensche: Vec<Wunsch>,
    vorgang: Uuid,
) -> R<Planansicht> {
    let v = p.vorgang(vorgang)?;
    let inhalt = p.app().await?.planen(profil, &wuensche, &v).await?;
    Ok(Planansicht {
        plan: p.plaene.merken((profil, inhalt.clone())),
        inhalt,
    })
}

#[tauri::command]
pub async fn inhalte_installieren(p: P<'_>, plan: Uuid, vorgang: Uuid) -> R<Option<Handladungen>> {
    let v = p.vorgang(vorgang)?;
    let (profil, plan) = p.plaene.holen(plan)?;
    let hand = p.app().await?.installieren(profil, &plan, &v).await?;
    geaendert(&p, profil);
    Ok(Handladungen::neu(hand))
}

#[tauri::command]
pub async fn eigene_hinzufuegen(p: P<'_>, profil: Uuid, dateien: Vec<Uuid>) -> R<()> {
    let pfade: R<Vec<PathBuf>> = dateien.into_iter().map(|d| datei(&p, d)).collect();
    let ergebnis = p.app().await?.eigene_hinzufuegen(profil, pfade?).await;
    geaendert(&p, profil);
    Ok(ergebnis?)
}

#[tauri::command]
pub async fn eigene_schalten(p: P<'_>, profil: Uuid, kennungen: Vec<String>, an: bool) -> R<()> {
    let ergebnis = p.app().await?.eigene_schalten(profil, kennungen, an).await;
    geaendert(&p, profil);
    Ok(ergebnis?)
}

/// Namen der eingeschalteten Mods, denen ohne diese etwas fehlt
#[tauri::command]
pub async fn mods_gebraucht(
    p: P<'_>,
    profil: Uuid,
    inhalte: Vec<Uuid>,
    kennungen: Vec<String>,
    paket: Vec<String>,
) -> R<Vec<String>> {
    let inhalte = inhalte.into_iter().map(|id| Modort::Inhalt { id });
    let eigene = kennungen
        .into_iter()
        .map(|kennung| Modort::Eigene { kennung });
    let paket = paket.into_iter().map(|id| Modort::Paket { id });
    let weg = inhalte.chain(eigene).chain(paket).collect();
    Ok(p.app().await?.gebraucht_von(profil, weg).await?)
}

#[tauri::command]
pub async fn paket_ersetzt(p: P<'_>, profil: Uuid) -> R<Vec<Ersetzt>> {
    Ok(p.app().await?.paket_ersetzt(profil).await?)
}

async fn hand_suchen(hand: Uuid, ordner: PathBuf) -> R<Vec<Handladung>> {
    blockierend(move || {
        let rest = downloads_durchsuchen(&ordner, HAND.holen(hand)?)?;
        HAND.ersetzen(hand, rest.clone());
        Ok(rest)
    })
    .await
}

#[tauri::command]
pub async fn handladung_pruefen(hand: Uuid) -> R<Vec<Handladung>> {
    match dirs::download_dir() {
        Some(o) if o.is_dir() => hand_suchen(hand, o).await,
        _ => HAND.holen(hand),
    }
}

#[tauri::command]
pub async fn handladung_ordner_waehlen(p: P<'_>, hand: Uuid) -> R<Vec<Handladung>> {
    let offen = HAND.holen(hand)?;
    let titel = t(
        "In welchem Ordner liegen die Downloads?",
        "Which folder contains the downloads?",
    );
    match p.ordner_waehlen(titel).await {
        Some(o) => hand_suchen(hand, o).await,
        None => Ok(offen),
    }
}

async fn dienste(p: &Arc<Programm>) -> R<Dienste> {
    Ok(p.app().await?.dienste(&still())?)
}

#[tauri::command]
pub async fn plattform_suche(p: P<'_>, plattform: Plattform, mut suche: Suche) -> R<Trefferliste> {
    suche.anzahl = suche.anzahl.clamp(1, 100);
    Ok(dienste(&p).await?.suche(plattform, &suche).await?)
}

#[tauri::command]
pub async fn plattform_projekt(p: P<'_>, plattform: Plattform, projekt: String) -> R<Projekt> {
    Ok(dienste(&p).await?.projekt(plattform, &projekt).await?)
}

#[tauri::command]
pub async fn plattform_projekte(
    p: P<'_>,
    plattform: Plattform,
    projekte: Vec<String>,
) -> R<Vec<Kurzinfo>> {
    Ok(dienste(&p).await?.projekte(plattform, &projekte).await?)
}

#[tauri::command]
pub async fn plattform_versionen(
    p: P<'_>,
    plattform: Plattform,
    projekt: String,
    minecraft: Option<String>,
    lader: Vec<Lader>,
) -> R<Vec<Version>> {
    let d = dienste(&p).await?;
    let liste = d.versionen(plattform, &projekt, minecraft.as_deref(), &lader);
    Ok(liste.await?)
}

/// Eine Version anhand ihrer Kennung
pub async fn version(d: &Dienste, plattform: Plattform, id: String) -> R<Version> {
    let gefunden = d.versionen_nach_id(plattform, &[id]).await?;
    gefunden.into_iter().next().ok_or_else(Fehler::verfallen)
}

#[tauri::command]
pub async fn plattform_aenderungen(p: P<'_>, plattform: Plattform, version: String) -> R<String> {
    let d = dienste(&p).await?;
    let v = self::version(&d, plattform, version).await?;
    Ok(d.aenderungen(&v).await?)
}

#[tauri::command]
pub async fn plattform_kategorien(
    p: P<'_>,
    plattform: Plattform,
    bereich: Bereich,
) -> R<Vec<Kategorie>> {
    Ok(dienste(&p).await?.kategorien(plattform, bereich).await?)
}
