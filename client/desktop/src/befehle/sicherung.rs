use super::P;
use crate::fehler::{t, Fehler, R};
use salami_daten::modell::{Gemeinsam, Profil};
use salami_daten::papierkorb::Geloeschtes;
use salami_daten::sicherung::{Sicherung, Wiederhergestellt};
use serde::Serialize;
use uuid::Uuid;

#[tauri::command]
pub async fn papierkorb_liste(p: P<'_>) -> R<Vec<Geloeschtes>> {
    Ok(p.app().await?.lesen(|d| d.papierkorb()).await?)
}

#[tauri::command]
pub async fn papierkorb_wiederherstellen(p: P<'_>, name: String) -> R<Profil> {
    let zurueck = move |d: &salami_daten::Daten| d.wiederherstellen(&name);
    let profil = p.app().await?.lesen(zurueck).await?;
    p.senden("profile_geaendert", ());
    Ok(profil)
}

#[tauri::command]
pub async fn papierkorb_loeschen(p: P<'_>, name: String) -> R<()> {
    let weg = move |d: &salami_daten::Daten| d.endgueltig_loeschen(&name);
    Ok(p.app().await?.lesen(weg).await?)
}

#[tauri::command]
pub async fn sicherungen_liste(p: P<'_>) -> R<Vec<Sicherung>> {
    Ok(p.app().await?.lesen(|d| Ok(d.sicherungen())).await?)
}

#[tauri::command]
pub async fn sicherung_erstellen(p: P<'_>) -> R<()> {
    Ok(p.app().await?.lesen(|d| d.sichern()).await?)
}

#[derive(Serialize)]
pub struct Zurueckgeholt {
    #[serde(flatten)]
    ergebnis: Wiederhergestellt,
    /// Für [`sicherung_zuruecknehmen`]
    zurueck: Uuid,
}

#[tauri::command]
pub async fn sicherung_wiederherstellen(p: P<'_>, name: String) -> R<Zurueckgeholt> {
    let app = p.app().await?;
    let ja = p
        .fragen(
            t("Sicherung wiederherstellen?", "Restore this backup?"),
            t(
                "Alle Profile bekommen den Stand der Sicherung. Welten und andere Dateien in den Ordnern bleiben. Der Stand von jetzt wird vorher gesichert.",
                "All profiles go back to the state of the backup. Worlds and other files in the folders stay. The current state is backed up first.",
            ),
            t("Wiederherstellen", "Restore"),
        )
        .await?;
    if !ja {
        return Err(Fehler::abgelehnt(vec![]));
    }
    let ergebnis = app.sicherung_wiederherstellen(name).await?;
    p.senden("profile_geaendert", ());
    Ok(Zurueckgeholt {
        zurueck: p.vor_sicherung.merken(ergebnis.clone()),
        ergebnis,
    })
}

/// Nimmt das letzte Wiederherstellen zurück; die Marke kommt von dort.
#[tauri::command]
pub async fn sicherung_zuruecknehmen(p: P<'_>, zurueck: Uuid) -> R<()> {
    let w = p.vor_sicherung.holen(zurueck)?;
    let ergebnis = p.app().await?.sicherung_zuruecknehmen(w).await;
    p.senden("profile_geaendert", ());
    Ok(ergebnis?)
}

#[tauri::command]
pub async fn gemeinsame_liste(p: P<'_>) -> R<Vec<Gemeinsam>> {
    Ok(p.app().await?.lesen(|d| d.gemeinsame()).await?)
}

#[tauri::command]
pub async fn gemeinsame_speichern(p: P<'_>, gemeinsam: Gemeinsam) -> R<()> {
    let app = p.app().await?;
    p.bestaetigt(|b| {
        let (app, g) = (app.clone(), gemeinsam.clone());
        async move {
            app.lesen(move |d| d.gemeinsame_speichern(&g, b.as_ref()))
                .await
        }
    })
    .await
}

#[tauri::command]
pub async fn gemeinsame_entfernen(p: P<'_>, gemeinsam: String) -> R<()> {
    let weg = move |d: &salami_daten::Daten| d.gemeinsame_entfernen(&gemeinsam);
    Ok(p.app().await?.lesen(weg).await?)
}

#[tauri::command]
pub async fn gemeinsame_zuordnungen(p: P<'_>, profil: Uuid) -> R<Vec<String>> {
    let app = p.app().await?;
    Ok(app.lesen(move |d| d.zuordnungen(profil)).await?)
}

#[tauri::command]
pub async fn gemeinsame_zuordnen(p: P<'_>, profil: Uuid, gemeinsam: String) -> R<()> {
    let app = p.app().await?;
    Ok(app.lesen(move |d| d.zuordnen(profil, &gemeinsam)).await?)
}

#[tauri::command]
pub async fn gemeinsame_loesen(
    p: P<'_>,
    profil: Uuid,
    gemeinsam: String,
    behalten: bool,
    vorgang: Uuid,
) -> R<()> {
    let v = p.vorgang(vorgang)?;
    let app = p.app().await?;
    let ende = app.gemeinsam_loesen(profil, gemeinsam, behalten, v.abbruch.clone());
    Ok(ende.await?)
}
