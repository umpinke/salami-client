use crate::ordner::{anlegen, umbenennen, vorhanden};
use crate::{zeitstempel, Datenordner, Ergebnis, Fehler};
use rusqlite::{Connection, OptionalExtension, Transaction, TransactionBehavior};
use serde::de::DeserializeOwned;
use serde::Serialize;
use std::fs::{self, File};
use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

const KENNUNG: i32 = 0x5a1a_da7a;

/// Je Eintrag ein Schritt; die Versionsnummer der Datenbank ist die Zahl der erledigten Schritte.
/// Nur anhängen, nie ändern. Unbekannte Felder und neue Profilfelder brauchen keinen Schritt, sie stehen im JSON.
const UMSTELLUNGEN: &[&str] = &["
CREATE TABLE profil (id TEXT PRIMARY KEY NOT NULL, daten TEXT NOT NULL);
CREATE TABLE inhalt (
    profil TEXT NOT NULL REFERENCES profil(id) ON DELETE CASCADE,
    id TEXT NOT NULL, platz INTEGER NOT NULL, daten TEXT NOT NULL,
    PRIMARY KEY (profil, id));
CREATE TABLE gemeinsam (id TEXT PRIMARY KEY NOT NULL, daten TEXT NOT NULL);
CREATE TABLE zuordnung (
    profil TEXT NOT NULL REFERENCES profil(id) ON DELETE CASCADE,
    gemeinsam TEXT NOT NULL REFERENCES gemeinsam(id) ON DELETE CASCADE,
    platz INTEGER NOT NULL,
    PRIMARY KEY (profil, gemeinsam));
CREATE TABLE abgleich (
    profil TEXT NOT NULL REFERENCES profil(id) ON DELETE CASCADE,
    ziel TEXT NOT NULL, stand TEXT NOT NULL,
    PRIMARY KEY (profil, ziel));
CREATE TABLE uebernommen (art TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (art, id));
CREATE TABLE angabe (schluessel TEXT PRIMARY KEY NOT NULL, wert TEXT NOT NULL);
"];

/// Zugang zu den Profildaten. Mehrere Fäden und mehrere Programme gleichzeitig sind erlaubt.
pub struct Daten {
    pub ordner: Datenordner,
    db: Mutex<Connection>,
    sperre: File,
}

/// Reihum schreiben. SQLite allein fragt beim Warten nur alle 100 ms nach; auf einer langsamen Platte kam ein
/// zweites Programm so über 30 s nicht dran, wenn das erste viel zu speichern hatte.
struct Dran<'a>(&'a File);

impl<'a> Dran<'a> {
    fn warten(datei: &'a File) -> Self {
        // Kann ein Datenträger das nicht, schützt weiterhin SQLite.
        let _ = datei.lock();
        Self(datei)
    }
}

impl Drop for Dran<'_> {
    fn drop(&mut self) {
        let _ = self.0.unlock();
    }
}

fn sperrdatei(ordner: &Datenordner) -> Ergebnis<File> {
    let pfad = ordner.meta.join("salami.lock");
    File::create(&pfad).map_err(|e| Fehler::datei(&pfad, e))
}

fn bereitstellen(ordner: &Datenordner) -> Ergebnis<Connection> {
    let pfad = ordner.meta.join("salami.db");
    let leer = fs::metadata(&pfad).is_ok_and(|m| m.len() == 0);
    if leer && !crate::sicherung::liste(ordner).is_empty() {
        return Err(Fehler::DatenbankKaputt);
    }
    let mut db = verbinden(&pfad)?;
    umstellen(&mut db, UMSTELLUNGEN, |db| {
        crate::sicherung::schreiben(ordner, db)
    })?;
    Ok(db)
}

impl Daten {
    /// Legt die Datenbank bei Bedarf an. [`Fehler::DatenbankKaputt`] führt zu [`Daten::zuruecksetzen`].
    pub fn oeffnen(ordner: Datenordner) -> Ergebnis<Self> {
        anlegen(&ordner.meta)?;
        let sperre = sperrdatei(&ordner)?;
        let db = {
            let _dran = Dran::warten(&sperre);
            bereitstellen(&ordner)?
        };
        let daten = Self {
            ordner,
            db: Mutex::new(db),
            sperre,
        };
        daten.papierkorb_abgleichen()?;
        Ok(daten)
    }

    /// Legt eine kaputte Datenbank beiseite und beginnt leer. Danach eine Sicherung wiederherstellen
    /// oder den alten Bestand neu übernehmen. Eine heile Datenbank bleibt, wie sie ist.
    pub fn zuruecksetzen(ordner: Datenordner) -> Ergebnis<Self> {
        anlegen(&ordner.meta)?;
        let sperre = sperrdatei(&ordner)?;
        {
            let _dran = Dran::warten(&sperre);
            if let Err(Fehler::DatenbankKaputt) = bereitstellen(&ordner) {
                let weg = format!("salami.db.kaputt-{}", zeitstempel());
                for endung in ["-journal", "-wal", "-shm", ""] {
                    let von = ordner.meta.join(format!("salami.db{endung}"));
                    if vorhanden(&von) {
                        umbenennen(&von, &ordner.meta.join(format!("{weg}{endung}")))?;
                    }
                }
            }
        }
        Self::oeffnen(ordner)
    }

    /// Bringt alles in die eine Datei, bevor ein Stick abgezogen wird.
    pub fn abschliessen(&self) -> Ergebnis<()> {
        let db = self.db();
        db.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))?;
        Ok(())
    }

    pub(crate) fn db(&self) -> MutexGuard<'_, Connection> {
        // Eine Panik mitten im Schreiben hat ihre Transaktion schon zurückgerollt.
        self.db.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Alles oder nichts, auch gegenüber anderen Programmen.
    pub(crate) fn schreiben<T>(
        &self,
        arbeit: impl FnOnce(&Transaction) -> Ergebnis<T>,
    ) -> Ergebnis<T> {
        let mut db = self.db();
        let _dran = Dran::warten(&self.sperre);
        crate::sicherung::faellig(&self.ordner, &db)?;
        let t = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let ergebnis = arbeit(&t)?;
        t.commit()?;
        Ok(ergebnis)
    }
}

/// Öffnet und prüft.
/// Kennungen der Profile in einem fremden `meta`, etwa auf einem Stick. Schreibt dort nichts; im Zweifel leer.
pub fn profile_ansehen(meta: &Path) -> Vec<uuid::Uuid> {
    let lesen = || -> rusqlite::Result<Vec<String>> {
        // `immutable`: sonst legt schon das Lesen Dateien neben die Datenbank.
        let pfad = meta.join("salami.db");
        let pfad = pfad.to_string_lossy().replace('%', "%25");
        let pfad = pfad.replace('?', "%3f").replace('#', "%23");
        let pfad = pfad.replace('\\', "/");
        let strich = if pfad.starts_with('/') { "" } else { "/" };
        let arten =
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_URI;
        let db = Connection::open_with_flags(format!("file:{strich}{pfad}?immutable=1"), arten)?;
        let mut s = db.prepare("SELECT id FROM profil")?;
        let zeilen = s.query_map([], |z| z.get(0))?;
        zeilen.collect()
    };
    let l = lesen().unwrap_or_default();
    l.iter().filter_map(|i| i.parse().ok()).collect()
}

pub(crate) fn verbinden(pfad: &Path) -> Ergebnis<Connection> {
    let db = Connection::open(pfad).map_err(|e| Fehler::datei(pfad, e))?;
    db.busy_timeout(Duration::from_secs(30))?;
    // Ein Schreibzugriff auf die Platte je Speicherung statt vier; auf einer langsamen HDD 80 statt 340 ms.
    db.pragma_update(None, "journal_mode", "WAL")?;
    db.pragma_update(None, "foreign_keys", true)?;
    let befund: String = db.query_row("PRAGMA quick_check(1)", [], |z| z.get(0))?;
    let kennung: i32 = db.query_row("PRAGMA application_id", [], |z| z.get(0))?;
    let tabellen: i64 = db.query_row("SELECT count(*) FROM sqlite_master", [], |z| z.get(0))?;
    if befund != "ok" || kennung != KENNUNG && tabellen > 0 {
        return Err(Fehler::DatenbankKaputt);
    }
    Ok(db)
}

fn stand(db: &Connection) -> Ergebnis<usize> {
    Ok(db.query_row("PRAGMA user_version", [], |z| z.get(0))?)
}

/// Bringt eine Kopie (z. B. eine Sicherung) auf den aktuellen Stand.
pub(crate) fn kopie_umstellen(db: &mut Connection) -> Ergebnis<()> {
    umstellen(db, UMSTELLUNGEN, |_| Ok(()))
}

fn umstellen(
    db: &mut Connection,
    schritte: &[&str],
    sichern: impl FnOnce(&Connection) -> Ergebnis<()>,
) -> Ergebnis<()> {
    let alt = stand(db)?;
    if alt > 0 && alt < schritte.len() {
        sichern(db)?;
    }
    let t = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    // Erst jetzt gilt der Stand: Ein zweites Programm kann schneller gewesen sein.
    let alt = stand(&t)?;
    if alt > schritte.len() {
        return Err(Fehler::DatenbankNeuer);
    }
    if alt < schritte.len() {
        for schritt in &schritte[alt..] {
            t.execute_batch(schritt)?;
        }
        t.pragma_update(None, "user_version", schritte.len())?;
        t.pragma_update(None, "application_id", KENNUNG)?;
    }
    Ok(t.commit()?)
}

pub(crate) fn als_json(wert: &impl Serialize) -> Ergebnis<String> {
    serde_json::to_string(wert).map_err(|e| Fehler::eingabe(e.to_string()))
}

pub(crate) fn aus_json<T: DeserializeOwned>(text: &str) -> Ergebnis<T> {
    serde_json::from_str(text).map_err(|e| Fehler::EintragKaputt {
        grund: e.to_string(),
    })
}

pub(crate) fn angabe(db: &Connection, schluessel: &str) -> Ergebnis<Option<String>> {
    Ok(db
        .query_row(
            "SELECT wert FROM angabe WHERE schluessel = ?1",
            [schluessel],
            |z| z.get(0),
        )
        .optional()?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn umstellung_sichert_vorher_und_bricht_sauber_ab() {
        let t = tempfile::tempdir().unwrap();
        let pfad = t.path().join("x.db");
        let mut db = verbinden(&pfad).unwrap();
        let mut gesichert = 0;
        let mut lauf = |db: &mut Connection, s: &[&str]| {
            umstellen(db, s, |_| {
                gesichert += 1;
                Ok(())
            })
        };
        let eins = "CREATE TABLE a (x)";
        lauf(&mut db, &[eins]).unwrap();
        lauf(&mut db, &[eins]).unwrap();
        assert!(lauf(&mut db, &[eins, "CREATE TABLE b (x); quatsch"]).is_err());
        assert_eq!(stand(&db).unwrap(), 1);
        lauf(&mut db, &[eins, "CREATE TABLE b (x)"]).unwrap();
        assert_eq!(stand(&db).unwrap(), 2);
        assert!(matches!(
            lauf(&mut db, &[eins]),
            Err(Fehler::DatenbankNeuer)
        ));
        assert_eq!(gesichert, 2);
    }
}
