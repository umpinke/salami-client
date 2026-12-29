//! Clips: Aufnahme, Liste, Schneiden, Einstellungen

use super::{blockierend, P};
use crate::aussen::netzpfad;
use crate::bild::ordner_oeffnen;
use crate::clips::Clipstand;
use crate::fehler::{t, Fehler, R};
use crate::programm::dateiname;
use base64::{engine::general_purpose::STANDARD, Engine};
use salami_clips::bibliothek::{Bibliothek, Clip, Einzelheiten};
use salami_clips::mikrofone::{self, Mikrofon};
use salami_clips::protokoll::Befehl;
use salami_clips::Einstellungen;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::path::Path;
use uuid::Uuid;

#[tauri::command]
pub async fn clips_stand(p: P<'_>) -> R<Clipstand> {
    Ok(p.clips.stand())
}

#[derive(Serialize)]
pub struct Clipliste {
    clips: Vec<Clip>,
    belegt: u64,
    /// `None`: ohne Grenze
    hoechstens: Option<u64>,
}

async fn mit<T: Send + 'static>(
    p: &P<'_>,
    arbeit: impl FnOnce(&Bibliothek) -> salami_clips::Ergebnis<T> + Send + 'static,
) -> R<T> {
    let (b, _) = p.app().await?.clips().await?;
    blockierend(move || Ok(arbeit(&b)?)).await
}

#[tauri::command]
pub async fn clips_liste(p: P<'_>) -> R<Clipliste> {
    let (b, e) = p.app().await?.clips().await?;
    blockierend(move || {
        let clips = b.liste()?;
        Ok(Clipliste {
            belegt: clips.iter().map(|c| c.groesse).sum(),
            clips,
            hoechstens: e.hoechstens(),
        })
    })
    .await
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Aufnahmebefehl {
    Speichern,
    Pause,
    Weiter,
    /// Nach einem Fehler
    Neu,
}

#[tauri::command]
pub async fn clips_aufnahme(p: P<'_>, was: Aufnahmebefehl) -> R<()> {
    let b = match was {
        Aufnahmebefehl::Speichern => Befehl::Speichern,
        Aufnahmebefehl::Pause => Befehl::Pause,
        Aufnahmebefehl::Weiter => Befehl::Weiter,
        Aufnahmebefehl::Neu => {
            let app = p.app().await?;
            p.clips.abgleichen(&app, true).await;
            return Ok(());
        }
    };
    let programm = p.inner().clone();
    let da = blockierend(move || Ok(programm.clips.befehl(b))).await?;
    da.then_some(()).ok_or_else(|| {
        Fehler::neu(
            "keine_aufnahme",
            t(
                "Gerade wird nichts aufgenommen.",
                "Nothing is being recorded right now.",
            ),
            t("Starte zuerst ein Spiel.", "Start a game first."),
        )
    })
}

#[tauri::command]
pub async fn clips_ordner_oeffnen(p: P<'_>) -> R<()> {
    let (b, e) = p.app().await?.clips().await?;
    blockierend(move || {
        // Den eigenen gibt es erst nach dem ersten Clip. Einen gewählten, der fehlt, legen wir nicht heimlich neu an.
        if e.output_dir.is_none() {
            std::fs::create_dir_all(&b.ordner).map_err(Fehler::system)?;
        }
        ordner_oeffnen(b.ordner)
    })
    .await
}

/// Die Stelle in den Systemeinstellungen, an der macOS die Bildschirmaufnahme erlaubt
#[tauri::command]
pub async fn clips_rechte_oeffnen() -> R<()> {
    const ORT: &str =
        "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture";
    if !cfg!(target_os = "macos") {
        return Ok(());
    }
    blockierend(|| open::that_detached(ORT).map_err(Fehler::system)).await
}

#[tauri::command]
pub async fn clips_mikrofone() -> R<Vec<Mikrofon>> {
    blockierend(|| Ok(mikrofone::liste())).await
}

#[tauri::command]
pub async fn clips_einstellungen(p: P<'_>) -> R<Value> {
    Ok(p.app().await?.clips().await?.1.zeigen())
}

/// Nach jeder Änderung: Aufnahme anpassen, Oberfläche und Liste auffrischen
async fn geaendert(p: &P<'_>, e: &Einstellungen) -> R<Value> {
    let app = p.app().await?;
    p.senden("einstellungen_geaendert", ());
    p.senden("clips_geaendert", ());
    // Beim Umstellen kann erst ein Clip fertig werden; darauf wartet hier niemand.
    let q = p.inner().clone();
    tauri::async_runtime::spawn(async move { q.clips.abgleichen(&app, false).await });
    Ok(e.zeigen())
}

#[tauri::command]
pub async fn clips_einstellungen_aendern(p: P<'_>, aenderung: Map<String, Value>) -> R<Value> {
    let e = p.app().await?.clip_einstellungen_aendern(aenderung).await?;
    geaendert(&p, &e).await
}

/// `None`: im Dialog abgebrochen
#[tauri::command]
pub async fn clips_ordner_waehlen(p: P<'_>) -> R<Option<Value>> {
    let titel = t("Ordner für Clips wählen", "Choose a folder for clips");
    let Some(o) = p.ordner_waehlen(titel).await else {
        return Ok(None);
    };
    let geprueft = o.clone();
    blockierend(move || ordner_taugt(&geprueft)).await?;
    let e = p.app().await?.clip_ordner_setzen(Some(o)).await?;
    geaendert(&p, &e).await.map(Some)
}

#[tauri::command]
pub async fn clips_ordner_zuruecksetzen(p: P<'_>) -> R<Value> {
    let e = p.app().await?.clip_ordner_setzen(None).await?;
    geaendert(&p, &e).await
}

fn ordner_taugt(o: &Path) -> R<()> {
    let nein = |de: &str, en: &str| {
        Err(Fehler::neu(
            "ordner_geht_nicht",
            t("Dieser Ordner geht nicht.", "This folder does not work."),
            t(de, en),
        ))
    };
    if !o.is_absolute() || netzpfad(o) {
        return nein(
            "Nimm einen Ordner auf diesem Rechner.",
            "Choose a folder on this computer.",
        );
    }
    let probe = o.join(format!(".salami-{}", Uuid::new_v4()));
    let r = std::fs::write(&probe, b"");
    let _ = std::fs::remove_file(&probe);
    match r {
        Ok(()) => Ok(()),
        Err(_) => nein(
            "Der Launcher darf dort nichts speichern. Nimm einen anderen Ordner.",
            "The launcher is not allowed to save there. Choose another folder.",
        ),
    }
}

#[tauri::command]
pub async fn clip_einzelheiten(p: P<'_>, clip: String) -> R<Einzelheiten> {
    mit(&p, move |b| b.einzelheiten(&clip)).await
}

#[tauri::command]
pub async fn clip_umbenennen(p: P<'_>, clip: String, name: String) -> R<Clip> {
    let c = mit(&p, move |b| b.umbenennen(&clip, &name)).await?;
    p.senden("clips_geaendert", ());
    Ok(c)
}

#[tauri::command]
pub async fn clip_favorit(p: P<'_>, clip: String, an: bool) -> R<Clip> {
    let c = mit(&p, move |b| b.favorit(&clip, an)).await?;
    p.senden("clips_geaendert", ());
    Ok(c)
}

#[tauri::command]
pub async fn clip_loeschen(p: P<'_>, clip: String) -> R<Uuid> {
    let g = mit(&p, move |b| b.loeschen(&clip)).await?;
    p.senden("clips_geaendert", ());
    Ok(p.geloeschte_clips.merken(g))
}

#[tauri::command]
pub async fn clip_wiederherstellen(p: P<'_>, marke: Uuid) -> R<Clip> {
    let g = p.geloeschte_clips.holen(marke)?;
    let c = mit(&p, move |b| b.zurueckholen(&g)).await?;
    p.senden("clips_geaendert", ());
    Ok(c)
}

/// `bild`: JPEG in Base64. Meldet nichts: Die Oberfläche hat das Bild schon.
#[tauri::command]
pub async fn clip_titelbild(p: P<'_>, clip: String, bild: String) -> R<Clip> {
    const HOECHSTENS: usize = 2 << 20;
    let bild = (bild.len() <= HOECHSTENS)
        .then(|| STANDARD.decode(bild).ok())
        .flatten()
        .unwrap_or_default();
    mit(&p, move |b| b.titelbild_nachreichen(&clip, &bild)).await
}

/// `ton`: Nummern der Tonspuren, die bleiben; leer heißt ohne Ton.
#[tauri::command]
pub async fn clip_schneiden(
    p: P<'_>,
    clip: String,
    ab: f64,
    bis: f64,
    ton: Vec<usize>,
    vorgang: Uuid,
) -> R<Clip> {
    let v = p.vorgang(vorgang)?;
    let app = p.app().await?;
    let (b, e) = app.clips().await?;
    let abbruch = v.abbruch.clone();
    let c = blockierend(move || {
        let halt = abbruch.clone();
        let c = b.schneiden(&clip, ab, bis, &ton, &|| !halt.is_cancelled());
        if abbruch.is_cancelled() && c.is_err() {
            return Err(salami_core::Fehler::Abgebrochen.into());
        }
        let c = c?;
        if let Some(h) = e.hoechstens() {
            let neu = b.finden(&c.id)?;
            let _ = b.grenze(h, Some(&neu));
        }
        Ok(c)
    })
    .await?;
    p.senden("clips_geaendert", ());
    app.salami.clips_anstossen();
    Ok(c)
}

#[derive(Serialize)]
pub struct Clipanhang {
    datei: Uuid,
    name: String,
    groesse: u64,
}

/// Eine Marke, mit der `chat_anhang_senden` den Clip verschickt
#[tauri::command]
pub async fn clip_anhaengen(p: P<'_>, clip: String) -> R<Clipanhang> {
    let pfad = mit(&p, move |b| b.finden(&clip)).await?;
    let groesse = std::fs::metadata(&pfad).map_err(Fehler::system)?.len();
    Ok(Clipanhang {
        name: dateiname(&pfad),
        datei: p.dateien.merken(pfad),
        groesse,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nur_brauchbare_ordner() {
        let t = tempfile::tempdir().unwrap();
        assert!(ordner_taugt(t.path()).is_ok());
        assert_eq!(std::fs::read_dir(t.path()).unwrap().count(), 0);
        for boese in [
            "x",
            "//rechner/clips",
            "\\\\rechner\\clips",
            "/gibt/es/nicht",
        ] {
            assert!(ordner_taugt(Path::new(boese)).is_err(), "{boese}");
        }
    }
}
