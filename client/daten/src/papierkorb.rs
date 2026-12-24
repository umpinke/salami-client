//! Papierkorb für Profile: `.papierkorb/<Zeit>-<ID>/` im Profilordner, damit Verschieben immer in einem Schritt geht.
//! Darin `profil.json` und, wenn der Ordner nur diesem Profil gehörte, `ordner`.

use crate::datenbank::{als_json, aus_json, Daten};
use crate::modell::{Inhalt, Profil};
use crate::ordner::{
    anlegen, baum_loeschen, eintraege, ist_ordner, link_loesen, umbenennen, vorhanden,
};
use crate::profile::{
    inhalte_ersetzen, inhalte_lesen, ordner_benutzt, profil_lesen, profil_speichern,
};
use crate::{gemeinsam, jetzt, zeitstempel, Ergebnis, Fehler};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use uuid::Uuid;

pub const TAGE: i64 = 30;
const TAG_MS: i64 = 24 * 60 * 60 * 1000;

#[derive(Serialize, Deserialize)]
struct Akte {
    geloescht: i64,
    profil: Profil,
    inhalte: Vec<Inhalt>,
    gemeinsame: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Geloeschtes {
    /// Kennung für [`Daten::wiederherstellen`].
    pub name: String,
    pub geloescht: i64,
    pub profil: Profil,
    /// Sonst blieb der Ordner liegen, weil andere ihn mitbenutzen.
    pub mit_ordner: bool,
}

fn akte_lesen(eintrag: &Path) -> Ergebnis<Akte> {
    let pfad = eintrag.join("profil.json");
    aus_json(&fs::read_to_string(&pfad).map_err(|e| Fehler::datei(&pfad, e))?)
}

/// Räumt einen Eintrag ohne `ordner` weg.
fn akte_weg(eintrag: &Path) {
    let _ = fs::remove_file(eintrag.join("profil.json"));
    let _ = fs::remove_dir(eintrag);
}

/// Ordner, die nie einem einzelnen Profil gehören.
fn sammelordner(pfad: &str) -> bool {
    let klein = pfad.to_lowercase();
    let teile: Vec<_> = klein.split('/').collect();
    matches!(
        teile[..],
        ["salamiclient" | "noriskclient" | "groups"]
            | ["salamiclient" | "noriskclient", "new" | "legacy"]
            | ["groups", _]
    )
}

impl Daten {
    /// Legt das Profil in den Papierkorb. Benutzt noch ein Profil denselben Ordner, bleibt dieser liegen.
    /// Der Aufrufer stellt sicher, dass das Spiel nicht läuft (`salami_core::Kern::sperren`).
    pub fn loeschen(&self, id: Uuid) -> Ergebnis<Geloeschtes> {
        let name = format!("{}-{id}", zeitstempel());
        let eintrag = self.ordner.papierkorb().join(&name);
        let ergebnis = self.schreiben(|t| {
            let profil = profil_lesen(t, id)?;
            if profil.ist_standard() {
                return Err(Fehler::StandardFest);
            }
            let akte = Akte {
                geloescht: jetzt(),
                inhalte: inhalte_lesen(t, id)?.inhalte,
                gemeinsame: gemeinsam::zuordnungen(t, id)?,
                profil,
            };
            anlegen(&eintrag)?;
            salami_core::datei::schreiben(
                &eintrag.join("profil.json"),
                als_json(&akte)?.as_bytes(),
            )?;
            let p = akte.profil;
            // Ohne brauchbaren Pfad gibt es keinen eigenen Ordner.
            let ordner = self.ordner.eigener(&p).ok().filter(|o| vorhanden(o));
            let mit_ordner = match ordner {
                Some(o) if !sammelordner(&p.path) && !ordner_benutzt(t, &p.path, id)? => {
                    umbenennen(&o, &eintrag.join("ordner"))?;
                    true
                }
                _ => false,
            };
            t.execute("DELETE FROM profil WHERE id = ?1", [id.to_string()])?;
            Ok(Geloeschtes {
                name,
                geloescht: akte.geloescht,
                profil: p,
                mit_ordner,
            })
        });
        if ergebnis.is_err() {
            let _ = self.papierkorb_abgleichen();
        }
        ergebnis
    }

    /// Zuletzt Gelöschtes zuerst.
    pub fn papierkorb(&self) -> Ergebnis<Vec<Geloeschtes>> {
        let ort = self.ordner.papierkorb();
        if !ort.is_dir() {
            return Ok(vec![]);
        }
        let mut raus: Vec<_> = eintraege(&ort)?
            .into_iter()
            .filter_map(|e| {
                let akte = akte_lesen(&e).ok()?;
                Some(Geloeschtes {
                    name: e.file_name()?.to_str()?.into(),
                    geloescht: akte.geloescht,
                    profil: akte.profil,
                    mit_ordner: vorhanden(&e.join("ordner")),
                })
            })
            .collect();
        raus.sort_by_key(|g| std::cmp::Reverse(g.geloescht));
        Ok(raus)
    }

    fn eintrag(&self, name: &str) -> Ergebnis<PathBuf> {
        let ort = self.ordner.papierkorb();
        let pfad = ort.join(salami_core::pfade::relativ(name)?);
        if pfad.parent() == Some(&ort) && ist_ordner(&pfad) {
            Ok(pfad)
        } else {
            Err(Fehler::ProfilFehlt)
        }
    }

    pub fn wiederherstellen(&self, name: &str) -> Ergebnis<Profil> {
        let eintrag = self.eintrag(name)?;
        let ablage = eintrag.join("ordner");
        let mut bewegt = None;
        let ergebnis = self.schreiben(|t| {
            let akte = akte_lesen(&eintrag)?;
            let mut p = akte.profil;
            if !matches!(profil_lesen(t, p.id), Err(Fehler::ProfilFehlt)) {
                p.id = Uuid::new_v4();
            }
            if vorhanden(&ablage) {
                let ziel = self.ziel_freimachen(t, &mut p)?;
                umbenennen(&ablage, &ziel)?;
                bewegt = Some(ziel);
            }
            profil_speichern(t, &p)?;
            inhalte_ersetzen(t, p.id, &akte.inhalte)?;
            for (platz, g) in akte.gemeinsame.iter().enumerate() {
                t.execute(
                    "INSERT OR IGNORE INTO zuordnung SELECT ?1, id, ?3 FROM gemeinsam WHERE id = ?2",
                    params![p.id.to_string(), g, platz as i64],
                )?;
            }
            Ok(p)
        });
        match (&ergebnis, bewegt) {
            (Ok(_), _) => akte_weg(&eintrag),
            (Err(_), Some(ziel)) => {
                let _ = umbenennen(&ziel, &ablage);
            }
            _ => {}
        }
        ergebnis
    }

    /// Freier Platz für den Ordner: der alte, sonst ein neuer Name.
    fn ziel_freimachen(&self, db: &Connection, p: &mut Profil) -> Ergebnis<PathBuf> {
        let alt = self.ordner.eigener(p)?;
        if let Some(o) = alt.parent() {
            anlegen(o)?;
        }
        // Gelingt nur bei einem leeren Ordner.
        let _ = fs::remove_dir(&alt);
        if !vorhanden(&alt) && !ordner_benutzt(db, &p.path, p.id)? {
            return Ok(alt);
        }
        let neu = self.ordner_vergeben(db, p)?;
        fs::remove_dir(&neu).map_err(|e| Fehler::datei(&neu, e))?;
        Ok(neu)
    }

    /// Bringt Ordner und Datenbank nach einem Abbruch oder einer Wiederherstellung zusammen:
    /// Zu jedem vorhandenen Profil ohne Ordner kommt dieser aus dem Papierkorb zurück.
    pub(crate) fn papierkorb_abgleichen(&self) -> Ergebnis<()> {
        let ort = self.ordner.papierkorb();
        if !ort.is_dir() {
            return Ok(());
        }
        let mut alle = eintraege(&ort)?;
        // Zuletzt Gelöschtes zuerst; die Namen beginnen mit der Zeit.
        alle.sort_by(|a, b| b.cmp(a));
        self.schreiben(|t| {
            for e in alle {
                let Ok(akte) = akte_lesen(&e) else { continue };
                let Ok(p) = profil_lesen(t, akte.profil.id) else {
                    continue;
                };
                let (ablage, ziel) = (e.join("ordner"), self.ordner.eigener(&p));
                if let Ok(ziel) = ziel.as_ref().map(PathBuf::as_path) {
                    if vorhanden(&ablage) {
                        // Gelingt nur bei einem leeren Ordner.
                        let _ = fs::remove_dir(ziel);
                        if !vorhanden(ziel) {
                            umbenennen(&ablage, ziel)?;
                        }
                    }
                }
                if !vorhanden(&ablage) {
                    akte_weg(&e);
                }
            }
            Ok(())
        })
    }

    /// Löscht einen Eintrag des Papierkorbs für immer. Verknüpften Ordnern wird nicht gefolgt.
    pub fn endgueltig_loeschen(&self, name: &str) -> Ergebnis<()> {
        let eintrag = self.eintrag(name)?;
        // `profil.json` zuletzt, damit ein Rest erkennbar bleibt.
        let ablage = eintrag.join("ordner");
        if crate::ordner::ist_link(&ablage) {
            link_loesen(&ablage)?;
        }
        baum_loeschen(&ablage)?;
        akte_weg(&eintrag);
        Ok(())
    }

    /// Entfernt, was länger als 30 Tage im Papierkorb liegt, und Reste abgebrochener Kopien.
    /// Kann dauern; nach dem Start im Hintergrund aufrufen.
    pub fn aufraeumen(&self) -> Ergebnis<()> {
        for g in self.papierkorb()? {
            if jetzt() - g.geloescht > TAGE * TAG_MS {
                self.endgueltig_loeschen(&g.name)?;
            }
        }
        if !self.ordner.profile.is_dir() {
            return Ok(());
        }
        for e in eintraege(&self.ordner.profile)? {
            let rest = e
                .file_name()
                .is_some_and(|n| n.to_string_lossy().starts_with(".neu-"));
            // Kann auch gerade die Kopie eines zweiten Fensters sein.
            let alt = fs::metadata(&e)
                .and_then(|m| m.modified())
                .is_ok_and(|z| z.elapsed().is_ok_and(|d| d > Duration::from_secs(86_400)));
            if rest && alt && ist_ordner(&e) {
                baum_loeschen(&e)?;
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sammelordner_gehoeren_niemandem() {
        for ja in [
            "salamiclient",
            "groups/Freunde",
            "SalamiClient/New",
            "groups",
        ] {
            assert!(sammelordner(ja), "{ja}");
        }
        for nein in ["Mein Pack", "salamiclient/1.21.11", "groups/a/b", "new"] {
            assert!(!sammelordner(nein), "{nein}");
        }
    }
}
