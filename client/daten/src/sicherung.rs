//! Gestaffelte Sicherungen der Profildaten (Datenbank, nicht die Spieldateien).

use crate::datenbank::{kopie_umstellen, verbinden, Daten};
use crate::ordner::{anlegen, umbenennen};
use crate::profile::{inhalte_ersetzen, profil_speichern, profile_lesen};
use crate::{gemeinsam, zeitstempel, Datenordner, Ergebnis, Fehler, ZEITFORM};
use chrono::{DateTime, Datelike, NaiveDateTime, TimeDelta, Utc};
use rusqlite::{params, Connection};
use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use uuid::Uuid;

const ABSTAND: TimeDelta = TimeDelta::minutes(10);

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Sicherung {
    /// Dateiname, dient als Kennung.
    pub name: String,
    pub zeit: DateTime<Utc>,
}

/// Ergebnis von [`Daten::sicherung_wiederherstellen`].
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Wiederhergestellt {
    pub profile: usize,
    /// Nicht lesbare Einträge der Sicherung.
    pub kaputt: usize,
    /// Sicherung des Stands davor; fehlt, wenn es keine Profile gab.
    pub vorher: Option<String>,
    /// Profile, die es davor nicht gab.
    pub neu: Vec<Uuid>,
}

fn ablage(ordner: &Datenordner) -> PathBuf {
    ordner.meta.join("backups").join("salami")
}

/// Neueste zuerst.
pub(crate) fn liste(ordner: &Datenordner) -> Vec<Sicherung> {
    let mut raus: Vec<_> = fs::read_dir(ablage(ordner))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?;
            let zeit = name.strip_prefix("profile-")?.strip_suffix(".db")?;
            let zeit = NaiveDateTime::parse_from_str(zeit, ZEITFORM)
                .ok()?
                .and_utc();
            Some(Sicherung { name, zeit })
        })
        .collect();
    raus.sort_by(|a, b| b.name.cmp(&a.name));
    raus
}

pub(crate) fn schreiben(ordner: &Datenordner, db: &Connection) -> Ergebnis<()> {
    let ablage = ablage(ordner);
    anlegen(&ablage)?;
    let zwischen = tempfile::Builder::new()
        .prefix(".neu-")
        .tempdir_in(&ablage)
        .map_err(|e| Fehler::datei(&ablage, e))?;
    let datei = zwischen.path().join("neu.db");
    db.execute("VACUUM INTO ?1", [datei.to_string_lossy()])?;
    umbenennen(
        &datei,
        &ablage.join(format!("profile-{}.db", zeitstempel())),
    )?;
    for alt in ueberzaehlig(&liste(ordner)) {
        let _ = fs::remove_file(ablage.join(alt));
    }
    Ok(())
}

/// Vor Änderungen, höchstens alle zehn Minuten.
pub(crate) fn faellig(ordner: &Datenordner, db: &Connection) -> Ergebnis<()> {
    let jung = liste(ordner)
        .first()
        .is_some_and(|s| (Utc::now() - s.zeit).abs() < ABSTAND);
    if jung {
        return Ok(());
    }
    schreiben_wenn_gefuellt(ordner, db)
}

/// Ein leerer Stand soll nach dem Zurücksetzen nicht als neueste Sicherung oben stehen.
fn schreiben_wenn_gefuellt(ordner: &Datenordner, db: &Connection) -> Ergebnis<()> {
    if db.query_row("SELECT EXISTS (SELECT 1 FROM profil)", [], |z| z.get(0))? {
        schreiben(ordner, db)?;
    }
    Ok(())
}

/// Behalten: die letzten 10, dazu die jeweils letzte von 14 Tagen und von 8 Wochen.
fn ueberzaehlig(liste: &[Sicherung]) -> Vec<&str> {
    let (mut tage, mut wochen) = (HashSet::new(), HashSet::new());
    liste
        .iter()
        .enumerate()
        .filter(|(i, s)| {
            let tag = tage.len() < 14 && tage.insert(s.zeit.date_naive());
            let w = s.zeit.iso_week();
            let woche = wochen.len() < 8 && wochen.insert((w.year(), w.week()));
            *i >= 10 && !tag && !woche
        })
        .map(|(_, s)| s.name.as_str())
        .collect()
}

impl Daten {
    /// Neueste zuerst.
    pub fn sicherungen(&self) -> Vec<Sicherung> {
        liste(&self.ordner)
    }

    pub fn sichern(&self) -> Ergebnis<()> {
        schreiben_wenn_gefuellt(&self.ordner, &self.db())
    }

    /// Setzt alle Profile der Sicherung auf den damaligen Stand. Später angelegte Profile bleiben.
    /// Der Stand von jetzt wird vorher gesichert, Spieldateien werden nicht angefasst.
    pub fn sicherung_wiederherstellen(&self, name: &str) -> Ergebnis<Wiederhergestellt> {
        if !self.sicherungen().iter().any(|s| s.name == name) {
            return Err(Fehler::SicherungFehlt);
        }
        // Eine Kopie, damit eine Umstellung die Sicherung nicht verändert.
        let zwischen = tempfile::Builder::new()
            .prefix(".lesen-")
            .tempdir_in(&self.ordner.meta)
            .map_err(|e| Fehler::datei(&self.ordner.meta, e))?;
        let kopie = zwischen.path().join("kopie.db");
        let quelle = ablage(&self.ordner).join(name);
        fs::copy(&quelle, &kopie).map_err(|e| Fehler::datei(&quelle, e))?;
        let mut alt = verbinden(&kopie)?;
        kopie_umstellen(&mut alt)?;

        self.sichern()?;
        let vorher = self.sicherungen().into_iter().next().map(|s| s.name);
        let profile = profile_lesen(&alt)?;
        let ergebnis = self.schreiben(|t| {
            let mut kaputt = profile.kaputt.len();
            for g in gemeinsam::alle(&alt, &mut kaputt)? {
                gemeinsam::speichern(t, &g)?;
            }
            let jetzige = profile_lesen(t)?.profile;
            for p in &profile.profile {
                let mut p = p.clone();
                // Hat inzwischen ein neueres Profil seinen Ordner bekommen, braucht es einen anderen.
                let vergeben = jetzige.iter().any(|j| {
                    j.path == p.path
                        && !profile.profile.iter().any(|a| a.id == j.id && a.path == j.path)
                });
                if vergeben && !p.path.is_empty() {
                    self.ordner_vergeben(t, &mut p)?;
                }
                profil_speichern(t, &p)?;
                let inhalte = crate::profile::inhalte_lesen(&alt, p.id)?;
                kaputt += inhalte.kaputt.len();
                inhalte_ersetzen(t, p.id, &inhalte.inhalte)?;
                t.execute("DELETE FROM zuordnung WHERE profil = ?1", [p.id.to_string()])?;
                for (platz, g) in gemeinsam::zuordnungen(&alt, p.id)?.iter().enumerate() {
                    t.execute(
                        "INSERT OR IGNORE INTO zuordnung SELECT ?1, id, ?3 FROM gemeinsam WHERE id = ?2",
                        params![p.id.to_string(), g, platz as i64],
                    )?;
                }
            }
            let gab_es = |id| jetzige.iter().any(|j| j.id == id);
            let neu = profile.profile.iter().map(|p| p.id);
            Ok(Wiederhergestellt {
                profile: profile.profile.len(),
                kaputt,
                vorher: vorher.filter(|_| !jetzige.is_empty()),
                neu: neu.filter(|id| !gab_es(*id)).collect(),
            })
        })?;
        drop(alt);
        self.papierkorb_abgleichen()?;
        Ok(ergebnis)
    }

    /// Nach dem Zurücksetzen einer kaputten Datenbank: holt die neueste Sicherung zurück. Der fast leere Stand
    /// dazwischen bleibt nicht als neueste Sicherung stehen, sonst käme beim nächsten Mal nur er wieder.
    pub fn neueste_sicherung_laden(&self) -> Ergebnis<Option<Wiederhergestellt>> {
        let Some(neueste) = self.sicherungen().into_iter().next() else {
            return Ok(None);
        };
        let w = self.sicherung_wiederherstellen(&neueste.name)?;
        if let Some(v) = w.vorher.as_ref().filter(|v| **v != neueste.name) {
            let _ = fs::remove_file(ablage(&self.ordner).join(v));
        }
        Ok(Some(w))
    }

    /// Macht [`Daten::sicherung_wiederherstellen`] rückgängig. Profile, die dadurch dazukamen, gehen wieder in
    /// den Papierkorb.
    pub fn sicherung_zuruecknehmen(&self, w: &Wiederhergestellt) -> Ergebnis<()> {
        for id in &w.neu {
            match self.loeschen(*id) {
                Ok(_) | Err(Fehler::ProfilFehlt | Fehler::StandardFest) => {}
                Err(f) => return Err(f),
            }
        }
        if let Some(name) = &w.vorher {
            self.sicherung_wiederherstellen(name)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn staffelung() {
        let anfang = NaiveDateTime::parse_from_str("20261224-120000-000", ZEITFORM)
            .unwrap()
            .and_utc();
        // Ein Jahr lang alle vier Stunden, neueste zuerst.
        let alle: Vec<_> = (0..365 * 6)
            .map(|i| {
                let zeit = anfang - TimeDelta::hours(4 * i);
                Sicherung {
                    name: format!("profile-{}.db", zeit.format(ZEITFORM)),
                    zeit,
                }
            })
            .collect();
        let weg: HashSet<_> = ueberzaehlig(&alle).into_iter().collect();
        let da: Vec<_> = alle
            .iter()
            .filter(|s| !weg.contains(s.name.as_str()))
            .collect();
        assert!((25..=32).contains(&da.len()), "{}", da.len());
        assert_eq!(da[..10], alle.iter().take(10).collect::<Vec<_>>());
        let aelteste = anfang - da.last().unwrap().zeit;
        assert!(aelteste > TimeDelta::days(45), "{aelteste}");
    }
}
