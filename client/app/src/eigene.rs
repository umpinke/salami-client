//! Dateien, die der Spieler selbst in den Spielordner gelegt hat.

use crate::inhalte::still;
use crate::{im_hintergrund, App, Ergebnis};
use salami_core::Fehler as Kernfehler;
use salami_daten::profile::Inhaltsliste;
use salami_inhalte::bestand::{self, EigeneDatei};
use serde::Serialize;
use std::path::PathBuf;
use uuid::Uuid;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Eigene {
    /// Pfad im Spielordner mit `/`, z. B. `mods/a.jar`. Kennung für [`App::eigene_schalten`].
    pub kennung: String,
    #[serde(flatten)]
    pub datei: EigeneDatei,
}

impl App {
    /// Einträge des Profils und dazu alles, was der Spieler selbst hineingelegt hat.
    pub async fn inhalte(&self, id: Uuid) -> Ergebnis<(Inhaltsliste, Vec<Eigene>)> {
        let dienste = self.dienste(&still())?;
        let app = self.clone();
        im_hintergrund(move || {
            let liste = app.daten.inhalte(id)?;
            let ordner = app.daten.ordner.spielordner(&app.daten.profil(id)?)?;
            let dateien = dienste.eigene_dateien(&ordner, &liste.inhalte)?;
            let kennung = |d: &EigeneDatei| {
                let rest = d.pfad.strip_prefix(&ordner).unwrap_or(&d.pfad);
                rest.to_string_lossy().replace('\\', "/")
            };
            let eigene = dateien.into_iter().map(|datei| Eigene {
                kennung: kennung(&datei),
                datei,
            });
            Ok((liste, eigene.collect()))
        })
        .await
    }

    /// Nur was wirklich in der Liste steht; eine erfundene Kennung erreicht keine Datei.
    async fn eigene_finden(&self, id: Uuid, kennungen: Vec<String>) -> Ergebnis<Vec<EigeneDatei>> {
        let (_, da) = self.inhalte(id).await?;
        let suchen = |k: String| match da.iter().find(|e| e.kennung == k) {
            Some(e) => Ok(e.datei.clone()),
            None => Err(Kernfehler::Eingabe { grund: k }.into()),
        };
        kennungen.into_iter().map(suchen).collect()
    }

    pub async fn eigene_schalten(
        &self,
        id: Uuid,
        kennungen: Vec<String>,
        an: bool,
    ) -> Ergebnis<()> {
        let dateien = self.eigene_finden(id, kennungen).await?;
        im_hintergrund(move || {
            for d in &dateien {
                bestand::eigene_schalten(d, an)?;
            }
            Ok(())
        })
        .await
    }

    /// Verschiebt die Dateien in den Papierkorb.
    pub async fn eigene_loeschen(&self, id: Uuid, kennungen: Vec<String>) -> Ergebnis<()> {
        let dateien = self.eigene_finden(id, kennungen).await?;
        let korb = self.papierkorb();
        im_hintergrund(move || {
            for d in &dateien {
                bestand::eigene_loeschen(d, &korb)?;
            }
            Ok(())
        })
        .await
    }

    /// Kopiert vom Spieler gewählte Dateien an die passende Stelle.
    pub async fn eigene_hinzufuegen(&self, id: Uuid, dateien: Vec<PathBuf>) -> Ergebnis<()> {
        let app = self.clone();
        im_hintergrund(move || {
            let ordner = app.daten.ordner.spielordner(&app.daten.profil(id)?)?;
            for d in dateien {
                bestand::hinzufuegen(&d, &ordner)?;
            }
            Ok(())
        })
        .await
    }
}
