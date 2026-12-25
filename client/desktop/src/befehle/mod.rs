//! Die Befehle der Brücke, dünn: Angaben prüfen, Kern rufen, Änderung melden.
//! Alle sind `async`, damit keiner das Fenster anhält; was blockiert, läuft in [`blockierend`].

pub mod clips;
pub mod dienste_freunde;
pub mod dienste_quests;
pub mod dienste_shop;
pub mod dienste_teilen;
pub mod einstellungen;
pub mod hilfe;
pub mod inhalte;
pub mod konten;
pub mod modpacks;
pub mod neues;
pub mod profile;
pub mod programm;
pub mod sicherung;
pub mod skins;
pub mod spiel;
pub mod stick;
pub mod welten;

use crate::fehler::{Fehler, R};
use crate::programm::Programm;
use salami_app_kern::App;
use salami_daten::modell::Profil;
use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::{Map, Value};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::State;
use uuid::Uuid;

pub type P<'a> = State<'a, Arc<Programm>>;

pub async fn blockierend<T: Send + 'static>(
    arbeit: impl FnOnce() -> R<T> + Send + 'static,
) -> R<T> {
    let fertig = tauri::async_runtime::spawn_blocking(arbeit).await;
    fertig.map_err(Fehler::system)?
}

pub async fn profil(app: &App, id: Uuid) -> R<Profil> {
    Ok(app.lesen(move |d| d.profil(id)).await?)
}

pub async fn spielordner(app: &App, id: Uuid) -> R<PathBuf> {
    let p = profil(app, id).await?;
    Ok(app.daten.ordner.spielordner(&p)?)
}

/// Nicht jeder Speicherdialog hängt die Endung selbst an.
pub fn mit_endung(ziel: PathBuf, endung: &str) -> PathBuf {
    match ziel.extension() {
        Some(e) if e.eq_ignore_ascii_case(endung) => ziel,
        _ => PathBuf::from(format!("{}.{endung}", ziel.display())),
    }
}

/// Übernimmt aus `aenderung` nur erlaubte Felder; `unter` nennt Objekte, die ebenso feldweise gelten.
/// Alles andere ist ein Fehler, damit nichts Heikles still durchrutscht.
fn mischen<T: Serialize + DeserializeOwned>(
    alt: &T,
    aenderung: &Map<String, Value>,
    erlaubt: &[&str],
    unter: (&str, &[&str]),
) -> R<T> {
    let falsch = |name: &str| Fehler::eingabe(name);
    let mut neu = serde_json::to_value(alt).map_err(Fehler::system)?;
    for (name, wert) in aenderung {
        if name == unter.0 {
            let felder = wert.as_object().ok_or_else(|| falsch(name))?;
            for (n, w) in felder {
                if !unter.1.contains(&n.as_str()) {
                    return Err(falsch(n));
                }
                neu[name][n] = w.clone();
            }
        } else if erlaubt.contains(&name.as_str()) {
            neu[name] = wert.clone();
        } else {
            return Err(falsch(name));
        }
    }
    serde_json::from_value(neu).map_err(|e| Fehler::eingabe(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use salami_daten::modell::Lader;
    use serde_json::json;

    fn m(aenderung: Value) -> R<Profil> {
        let mut p = Profil::neu("A", "1.21", Lader::Fabric);
        p.group = Some("g".into());
        p.settings.fullscreen = true;
        p.settings.java_path = Some("/alt".into());
        let a = aenderung.as_object().unwrap();
        mischen(&p, a, profile::FELDER, ("settings", profile::UNTERFELDER))
    }

    #[test]
    fn nur_erlaubte_felder() {
        let p =
            m(json!({"name": "B", "group": null, "settings": {"memory": {"min": 1, "max": 2}}}))
                .unwrap();
        assert_eq!((p.name.as_str(), p.group), ("B", None));
        assert!(p.settings.fullscreen, "Ungenanntes bleibt");
        assert_eq!(p.settings.java_path.as_deref(), Some("/alt"));
        assert_eq!(p.settings.memory.unwrap().max, 2);
        for boese in [
            json!({"path": "../x"}),
            json!({"game_folder": {"type": "fremder", "path": "/"}}),
            json!({"id": Uuid::nil()}),
            json!({"banner": {"source": {"type": "absolutePath", "path": "/etc/passwd"}}}),
            json!({"settings": {"java_path": "/tmp/x"}}),
            json!({"settings": null}),
            json!({"unbekannt": 1}),
            json!({"pinned": "ja"}),
        ] {
            assert!(m(boese.clone()).is_err(), "{boese}");
        }
    }
}
