//! Dateien, die der Spieler selbst in den Spielordner gelegt hat.

use crate::inhalte::still;
use crate::{im_hintergrund, App, Ergebnis};
use salami_core::Fehler as Kernfehler;
use salami_daten::modell::Inhalt;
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

/// Eine Datei im Papierkorb und ihr alter Platz
#[derive(Clone, Debug)]
pub struct Verschoben {
    pub liegt: PathBuf,
    pub war: PathBuf,
}

/// Alles, was [`App::weggelegtes_holen`] zum Rückgängigmachen braucht
#[derive(Clone, Debug, Default)]
pub struct Weggelegt {
    pub inhalte: Vec<Inhalt>,
    pub dateien: Vec<Verschoben>,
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
            None => Err(Kernfehler::Eingabe { grund: k.into() }.into()),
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
    pub async fn eigene_loeschen(
        &self,
        id: Uuid,
        kennungen: Vec<String>,
    ) -> Ergebnis<Vec<Verschoben>> {
        let dateien = self.eigene_finden(id, kennungen).await?;
        let korb = self.papierkorb();
        im_hintergrund(move || {
            let mut weg = vec![];
            for d in dateien {
                weg.push(Verschoben {
                    liegt: bestand::eigene_loeschen(&d, &korb)?,
                    war: d.pfad,
                });
            }
            Ok(weg)
        })
        .await
    }

    /// Holt Gelöschtes zurück. Was inzwischen wieder da ist, wird nicht doppelt.
    pub async fn weggelegtes_holen(&self, id: Uuid, w: Weggelegt) -> Ergebnis<()> {
        let app = self.clone();
        im_hintergrund(move || {
            for v in &w.dateien {
                bestand::zurueckholen(&v.liegt, &v.war)?;
            }
            app.daten.inhalte_aendern(id, |l| {
                for i in w.inhalte {
                    if !l.iter().any(|x| x.id == i.id) {
                        l.push(i);
                    }
                }
            })?;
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
