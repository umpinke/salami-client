//! Laufende und beendete Spiele: wiedererkennen, Spielzeit gutschreiben, Schutz vor Eingriffen.

use crate::{alt, im_hintergrund, App, Ergebnis, Fehler};
use salami_core::abschnitt::Abschnitt;
use salami_core::lauf::Lauf;
use salami_core::start::Startsperre;
use salami_daten::modell::Profil;
use salami_daten::Text;
use std::fs::{self, File};
use std::io::ErrorKind;
use std::path::Path;
use uuid::Uuid;

/// Liegt im Laufordner, sobald die Spielzeit im Profil steht.
pub(crate) const VERBUCHT: &str = "verbucht";

#[derive(Debug)]
pub struct Spielende {
    /// `ende` nennt Dauer, Code und Absturzbericht. Es fehlt nur, wenn auch der Begleiter wegbrach.
    pub lauf: Lauf,
    pub hinweise: Vec<Text>,
}

impl App {
    /// Laufende Spiele, auch solche von vor dem Öffnen. Für jedes [`App::spielende`] aufrufen.
    pub fn laufende(&self) -> Vec<Lauf> {
        self.kern.laufende()
    }

    /// Laufende und beendete, neueste zuerst
    pub fn laeufe(&self) -> Vec<Lauf> {
        self.kern.laeufe()
    }

    pub async fn beenden(&self, lauf: &str) -> Ergebnis<()> {
        Ok(self.kern.beenden(lauf).await?)
    }

    /// Protokoll ab einer Marke, siehe [`salami_core::Kern::protokoll`].
    pub fn protokoll(&self, lauf: &str, marke: i64, menge: usize) -> Ergebnis<Abschnitt> {
        Ok(self.kern.protokoll(lauf, marke, menge)?)
    }

    /// Wartet auf das Ende, schreibt die Spielzeit gut und gleicht gemeinsame Ordner ab.
    pub async fn spielende(&self, lauf: &str) -> Ergebnis<Spielende> {
        let lauf = self.kern.warten(lauf).await?;
        let app = self.clone();
        let hinweise = im_hintergrund(move || {
            let h = app.abrechnen();
            app.spielzeit_melden();
            h
        })
        .await?;
        Ok(Spielende { lauf, hinweise })
    }

    /// Schreibt jedes beendete Spiel genau einmal gut, egal wie viele Launcher offen sind.
    pub(crate) fn abrechnen(&self) -> Ergebnis<Vec<Text>> {
        let mut hinweise = vec![];
        for l in self.kern.laeufe().iter().filter(|l| !l.laeuft()) {
            let ordner = self.kern.ordner.laeufe().join(&l.id);
            let marke = ordner.join(VERBUCHT);
            // Erst die Marke: Lieber geht bei einem Absturz genau hier eine Runde verloren, als dass sie doppelt zählt.
            match File::create_new(&marke) {
                Ok(_) => {}
                Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
                Err(e) => return Err(salami_core::Fehler::datei(&marke, e).into()),
            }
            if let Some(name) = crate::salami::spielername(&ordner) {
                self.mini_me_abholen(&l.spielordner, &name);
            }
            let Ok(profil) = l.profil.parse::<Uuid>() else {
                continue;
            };
            let sekunden = dauer(l, &ordner);
            match self.daten.gespielt(profil, l.begonnen, sekunden) {
                Ok(_) => {}
                // Inzwischen gelöscht
                Err(salami_daten::Fehler::ProfilFehlt) => continue,
                Err(f) => {
                    let _ = fs::remove_file(&marke);
                    return Err(f.into());
                }
            }
            match self.daten.nach_dem_spiel(profil) {
                Ok(h) => hinweise.extend(h),
                Err(f) => {
                    let m = |s| f.meldung(s).text;
                    hinweise.push(crate::text(
                        m(salami_core::Sprache::Deutsch),
                        m(salami_core::Sprache::Englisch),
                    ));
                }
            }
        }
        Ok(hinweise)
    }

    /// Hält das Profil besetzt, solange an Dateien gearbeitet wird. Verweigert bei jedem Spiel im selben Ordner.
    pub(crate) fn besetzen(&self, p: &Profil) -> Ergebnis<Startsperre> {
        let sperre = self.kern.sperren(&p.id.to_string()).map_err(|f| match f {
            salami_core::Fehler::LaeuftSchon { .. } => Fehler::SpielLaeuft,
            f => f.into(),
        })?;
        let ordner = self.daten.ordner.spielordner(p).ok();
        if self
            .kern
            .laufende()
            .iter()
            .any(|l| Some(&l.spielordner) == ordner.as_ref())
        {
            return Err(Fehler::SpielLaeuft);
        }
        for a in alt::laufende(&self.daten.ordner.wurzel) {
            let anderes = a.profil.filter(|id| *id != p.id);
            let anderer_ordner = anderes.is_some_and(|id| {
                let q = self.daten.profil(id).ok();
                q.is_some_and(|q| self.daten.ordner.spielordner(&q).ok() != ordner)
            });
            if !anderer_ordner {
                return Err(Fehler::AltesSpielLaeuft);
            }
        }
        Ok(sperre)
    }

    /// Für Eingriffe, die alle Profile betreffen.
    pub(crate) fn nichts_laeuft(&self) -> Ergebnis<()> {
        if !self.kern.laufende().is_empty() {
            return Err(Fehler::SpielLaeuft);
        }
        if !alt::laufende(&self.daten.ordner.wurzel).is_empty() {
            return Err(Fehler::AltesSpielLaeuft);
        }
        Ok(())
    }

    pub(crate) fn altes_spiel(&self, profil: Uuid) -> bool {
        let alte = alt::laufende(&self.daten.ordner.wurzel);
        alte.iter().any(|a| a.profil.is_none_or(|p| p == profil))
    }
}

/// Sekunden
pub(crate) fn dauer(l: &Lauf, ordner: &Path) -> u64 {
    let e = l.ende.as_ref();
    e.map_or_else(|| geschaetzt(l, ordner), |e| e.dauer_sekunden)
}

/// Ohne Ende (Strom weg, Begleiter beendet) zählt die letzte Zeile des Protokolls.
fn geschaetzt(l: &Lauf, ordner: &Path) -> u64 {
    fs::metadata(ordner.join("spiel.log"))
        .and_then(|m| m.modified())
        .ok()
        .map(|z| chrono::DateTime::<chrono::Utc>::from(z).timestamp_millis() - l.begonnen)
        // Eine umgestellte Uhr darf keine Fantasiewerte liefern.
        .filter(|ms| (0..86_400_000).contains(ms))
        .map_or(0, |ms| ms as u64 / 1000)
}
