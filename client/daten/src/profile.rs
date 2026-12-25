use crate::datenbank::{als_json, aus_json, Daten};
use crate::modell::{Inhalt, Lader, Profil, Spielordner, STANDARDPROFIL};
use crate::ordner::{
    self, anlegen, baum_loeschen, eintraege, ist_ordner, ordnername, ueberlappt, umbenennen,
    vorhanden, Kopierer, Kopierstand,
};
use crate::sicherheit::{self, profil_risiken};
use crate::{gemeinsam, Bestaetigung, Ergebnis, Fehler};
use rusqlite::{params, Connection, OptionalExtension};
use salami_core::pfade::{name_pruefen, relativ};
use salami_core::Abbruch;
use serde::Serialize;
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

/// Eintrag, der sich nicht lesen lässt. Er bleibt unverändert in der Datenbank.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Kaputt {
    pub id: String,
    pub grund: String,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Profilliste {
    pub profile: Vec<Profil>,
    pub kaputt: Vec<Kaputt>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Inhaltsliste {
    pub inhalte: Vec<Inhalt>,
    pub kaputt: Vec<Kaputt>,
}

/// Was beim Duplizieren mitkommt.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Auswahl {
    Alles,
    /// Dateien und Ordner, mit `/` getrennt, relativ zum Spielordner.
    Teile(Vec<String>),
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Kopie {
    pub profil: Profil,
    /// Verknüpfungen und Sonderdateien, die nicht mitkamen.
    pub ausgelassen: Vec<PathBuf>,
}

pub(crate) fn profile_lesen(db: &Connection) -> Ergebnis<Profilliste> {
    let mut raus = Profilliste::default();
    let mut abfrage = db.prepare("SELECT id, daten FROM profil ORDER BY rowid")?;
    let mut zeilen = abfrage.query([])?;
    while let Some(z) = zeilen.next()? {
        match aus_json(&z.get::<_, String>(1)?) {
            Ok(p) => raus.profile.push(p),
            Err(e) => raus.kaputt.push(Kaputt {
                id: z.get(0)?,
                grund: e.to_string(),
            }),
        }
    }
    Ok(raus)
}

pub(crate) fn profil_lesen(db: &Connection, id: Uuid) -> Ergebnis<Profil> {
    let text: Option<String> = db
        .query_row(
            "SELECT daten FROM profil WHERE id = ?1",
            [id.to_string()],
            |z| z.get(0),
        )
        .optional()?;
    aus_json(&text.ok_or(Fehler::ProfilFehlt)?)
}

pub(crate) fn profil_speichern(db: &Connection, p: &Profil) -> Ergebnis<()> {
    db.execute(
        "INSERT INTO profil (id, daten) VALUES (?1, ?2) ON CONFLICT (id) DO UPDATE SET daten = excluded.daten",
        [p.id.to_string(), als_json(p)?],
    )?;
    Ok(())
}

pub(crate) fn inhalte_lesen(db: &Connection, profil: Uuid) -> Ergebnis<Inhaltsliste> {
    let mut raus = Inhaltsliste::default();
    let mut abfrage =
        db.prepare("SELECT id, daten FROM inhalt WHERE profil = ?1 ORDER BY platz, id")?;
    let mut zeilen = abfrage.query([profil.to_string()])?;
    while let Some(z) = zeilen.next()? {
        match aus_json(&z.get::<_, String>(1)?) {
            Ok(i) => raus.inhalte.push(i),
            Err(e) => raus.kaputt.push(Kaputt {
                id: z.get(0)?,
                grund: e.to_string(),
            }),
        }
    }
    Ok(raus)
}

/// Unlesbare Einträge bleiben stehen.
pub(crate) fn inhalte_ersetzen(db: &Connection, profil: Uuid, inhalte: &[Inhalt]) -> Ergebnis<()> {
    let id = profil.to_string();
    for alt in inhalte_lesen(db, profil)?.inhalte {
        db.execute(
            "DELETE FROM inhalt WHERE profil = ?1 AND id = ?2",
            [&id, &alt.id.to_string()],
        )?;
    }
    for (platz, i) in inhalte.iter().enumerate() {
        db.execute(
            "INSERT OR REPLACE INTO inhalt (profil, id, platz, daten) VALUES (?1, ?2, ?3, ?4)",
            params![id, i.id.to_string(), platz as i64, als_json(i)?],
        )?;
    }
    Ok(())
}

/// Benutzt ein anderes Profil diesen Ordner, einen darüber oder einen darin?
pub(crate) fn ordner_benutzt(db: &Connection, pfad: &str, ausser: Uuid) -> Ergebnis<bool> {
    let liste = profile_lesen(db)?;
    // Wer kaputt ist, könnte ihn benutzen; dann lieber liegen lassen.
    let kaputt = liste.kaputt.iter().any(|k| k.id != ausser.to_string());
    Ok(kaputt
        || liste.profile.iter().filter(|p| p.id != ausser).any(|p| {
            let gemeinsam = match &p.game_folder {
                Spielordner::Gemeinsamer { path } => ueberlappt(path, pfad),
                _ => false,
            };
            gemeinsam || !p.path.is_empty() && ueberlappt(&p.path, pfad)
        }))
}

/// Prüft, was der Spieler oder ein Paket ins Profil schreibt, und rückt Speicherwerte zurecht.
fn pruefen(p: &mut Profil) -> Ergebnis<()> {
    p.name = p.name.trim().to_owned();
    if p.name.is_empty() || p.name.chars().count() > 100 {
        return Err(Fehler::eingabe((
            "Der Name braucht 1 bis 100 Zeichen.",
            "The name needs 1 to 100 characters.",
        )));
    }
    p.group = p.group.take().filter(|g| !g.trim().is_empty());
    name_pruefen(&p.game_version)?;
    if let Some(v) = &p.loader_version {
        name_pruefen(v)?;
    }
    if let Some(s) = &mut p.settings.memory {
        *s = s.begrenzt(None);
    }
    Ok(())
}

fn ordner_pruefen(ordner: &crate::Datenordner, p: &Profil) -> Ergebnis<()> {
    match &p.game_folder {
        Spielordner::Eigener => Ok(()),
        Spielordner::Gemeinsamer { .. } if p.modpack_info.is_some() => Err(Fehler::eingabe((
            "Modpacks haben immer einen eigenen Ordner.",
            "Modpacks always have their own folder.",
        ))),
        Spielordner::Gemeinsamer { path } => {
            relativ(path)?;
            if path.starts_with("salamiclient/") || path.starts_with("groups/") {
                Ok(())
            } else {
                Err(Fehler::eingabe((
                    format!("gemeinsamer Ordner „{path}“"),
                    format!("shared folder “{path}”"),
                )))
            }
        }
        Spielordner::Fremder { path } => {
            let pfad = Path::new(path);
            let netz = path.starts_with("\\\\") || path.starts_with("//");
            // Der Launcher legt seine eigenen Ordner nur über die beiden anderen Arten fest.
            if !pfad.is_absolute()
                || netz
                || pfad.starts_with(&ordner.wurzel)
                || pfad.starts_with(&ordner.profile)
                || ordner.wurzel.starts_with(pfad)
                || !pfad.is_dir()
            {
                return Err(Fehler::eingabe((
                    format!("Der Ordner „{path}“ geht nicht als Spielordner."),
                    format!("The folder “{path}” cannot be used as a game folder."),
                )));
            }
            Ok(())
        }
    }
}

/// Hat einen eigenen Ordner wie jedes andere Profil; die Gruppe allein teilt nichts.
pub(crate) fn standard_vorlage() -> Profil {
    let mut p = Profil::neu("Salami Client 1.21.11", "1.21.11", Lader::Fabric);
    p.id = STANDARDPROFIL;
    p.path = "salamiclient/1.21.11".into();
    p.group = Some("SALAMI CLIENT".into());
    p.is_standard_version = true;
    p.client_pack = true;
    p
}

impl Daten {
    /// Alle Profile; ein kaputtes verhindert die anderen nicht.
    pub fn profile(&self) -> Ergebnis<Profilliste> {
        profile_lesen(&self.db())
    }

    pub fn profil(&self, id: Uuid) -> Ergebnis<Profil> {
        profil_lesen(&self.db(), id)
    }

    /// Sucht in Name und Gruppe; angeheftete zuerst.
    pub fn suchen(&self, text: &str) -> Ergebnis<Vec<Profil>> {
        let text = text.trim().to_lowercase();
        let mut treffer = self.profile()?.profile;
        treffer.retain(|p| {
            [Some(&p.name), p.group.as_ref()]
                .into_iter()
                .flatten()
                .any(|t| t.to_lowercase().contains(&text))
        });
        treffer.sort_by_key(|p| !p.pinned);
        Ok(treffer)
    }

    /// Gruppen mit der Zahl ihrer Profile.
    pub fn gruppen(&self) -> Ergebnis<BTreeMap<String, usize>> {
        let mut raus = BTreeMap::new();
        for g in self.profile()?.profile.into_iter().filter_map(|p| p.group) {
            *raus.entry(g).or_default() += 1;
        }
        Ok(raus)
    }

    /// Legt das Profil samt Ordner an; `path` vergibt die Datenbank.
    pub fn anlegen(
        &self,
        mut p: Profil,
        inhalte: &[Inhalt],
        bestaetigung: Option<&Bestaetigung>,
    ) -> Ergebnis<Profil> {
        p.is_standard_version = false;
        pruefen(&mut p)?;
        ordner_pruefen(&self.ordner, &p)?;
        sicherheit::pruefen(&[], profil_risiken(&p), bestaetigung)?;
        let mut neu = None;
        let ergebnis = self.schreiben(|t| {
            if profil_lesen(t, p.id).is_ok() || p.id == STANDARDPROFIL {
                return Err(Fehler::eingabe((
                    "Dieses Profil gibt es schon.",
                    "This profile already exists.",
                )));
            }
            neu = Some(self.ordner_vergeben(t, &mut p)?);
            profil_speichern(t, &p)?;
            inhalte_ersetzen(t, p.id, inhalte)
        });
        if let (Err(_), Some(pfad)) = (&ergebnis, neu) {
            let _ = fs::remove_dir(pfad);
        }
        ergebnis.map(|()| p)
    }

    /// Sucht einen freien Namen und legt den Ordner an.
    pub(crate) fn ordner_vergeben(&self, db: &Connection, p: &mut Profil) -> Ergebnis<PathBuf> {
        let wurzel = &self.ordner.profile;
        anlegen(wurzel)?;
        let belegt: HashSet<_> = eintraege(wurzel)?
            .iter()
            .filter_map(|e| Some(e.file_name()?.to_string_lossy().to_lowercase()))
            .collect();
        let basis = ordnername(&p.name);
        for i in 1..10_000 {
            let name = match i {
                1 => basis.clone(),
                i => format!("{basis} ({i})"),
            };
            if belegt.contains(&name.to_lowercase()) || ordner_benutzt_genau(db, &name)? {
                continue;
            }
            let pfad = wurzel.join(&name);
            match fs::create_dir(&pfad) {
                Ok(()) => {
                    p.path = name;
                    return Ok(pfad);
                }
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
                Err(e) => return Err(Fehler::datei(&pfad, e)),
            }
        }
        Err(Fehler::eingabe((
            "Es gibt zu viele Profile mit diesem Namen.",
            "There are too many profiles with this name.",
        )))
    }

    /// Das mitgelieferte Standardprofil; fehlt es, wird es angelegt.
    pub fn standardprofil(&self) -> Ergebnis<Profil> {
        self.schreiben(|t| match profil_lesen(t, STANDARDPROFIL) {
            Err(Fehler::ProfilFehlt) => {
                let p = standard_vorlage();
                anlegen(&self.ordner.eigener(&p)?)?;
                profil_speichern(t, &p)?;
                Ok(p)
            }
            anderes => anderes,
        })
    }

    /// Ändert ein Profil in einem Schritt. Kennung, Ordner und Standard-Merkmal bleiben fest.
    /// Neue heikle Werte verlangen eine Bestätigung ([`Fehler::BestaetigungNoetig`]).
    pub fn aendern(
        &self,
        id: Uuid,
        bestaetigung: Option<&Bestaetigung>,
        aenderung: impl FnOnce(&mut Profil),
    ) -> Ergebnis<Profil> {
        let mut neuer_ordner = None;
        let ergebnis = self.schreiben(|t| {
            let alt = profil_lesen(t, id)?;
            let mut p = alt.clone();
            aenderung(&mut p);
            p.id = alt.id;
            p.path = alt.path.clone();
            p.is_standard_version = alt.is_standard_version;
            pruefen(&mut p)?;
            // Was aus dem alten Bestand kam, darf bleiben, auch wenn der Ordner gerade fehlt.
            if p.game_folder != alt.game_folder {
                ordner_pruefen(&self.ordner, &p)?;
            }
            sicherheit::pruefen(&profil_risiken(&alt), profil_risiken(&p), bestaetigung)?;
            if p.game_folder == Spielordner::Eigener && p.path.is_empty() {
                neuer_ordner = Some(self.ordner_vergeben(t, &mut p)?);
            }
            profil_speichern(t, &p)?;
            Ok(p)
        });
        if let (Err(_), Some(pfad)) = (&ergebnis, neuer_ordner) {
            let _ = fs::remove_dir(pfad);
        }
        ergebnis
    }

    /// Schreibt eine Spielrunde gut. `beginn` in Unix-Millisekunden.
    pub fn gespielt(&self, id: Uuid, beginn: i64, sekunden: u64) -> Ergebnis<Profil> {
        self.schreiben(|t| {
            let mut p = profil_lesen(t, id)?;
            p.playtime_seconds = p.playtime_seconds.saturating_add(sekunden);
            p.last_played = p.last_played.max(Some(beginn));
            profil_speichern(t, &p)?;
            Ok(p)
        })
    }

    pub fn inhalte(&self, profil: Uuid) -> Ergebnis<Inhaltsliste> {
        let db = self.db();
        profil_lesen(&db, profil)?;
        inhalte_lesen(&db, profil)
    }

    /// Ändert die Liste der Inhalte in einem Schritt; die Reihenfolge zählt. Dateien fasst das nicht an.
    pub fn inhalte_aendern(
        &self,
        profil: Uuid,
        aenderung: impl FnOnce(&mut Vec<Inhalt>),
    ) -> Ergebnis<Vec<Inhalt>> {
        self.schreiben(|t| {
            profil_lesen(t, profil)?;
            let mut inhalte = inhalte_lesen(t, profil)?.inhalte;
            aenderung(&mut inhalte);
            let mut ids = HashSet::new();
            if !inhalte.iter().all(|i| ids.insert(i.id)) {
                return Err(Fehler::eingabe((
                    "Ein Inhalt kommt doppelt vor.",
                    "An item appears twice.",
                )));
            }
            inhalte_ersetzen(t, profil, &inhalte)?;
            Ok(inhalte)
        })
    }

    /// Dupliziert ein Profil in einen eigenen Ordner, auch wenn das Original einen gemeinsamen benutzt.
    /// Geteilte Ordner bleiben geteilt und werden beim nächsten Start neu verknüpft.
    pub fn kopieren(
        &self,
        id: Uuid,
        name: &str,
        auswahl: &Auswahl,
        abbruch: &Abbruch,
        melden: &dyn Fn(Kopierstand),
    ) -> Ergebnis<Kopie> {
        let vorlage = self.profil(id)?;
        if let Some(pfad) = self.ordner.vermisst(&vorlage) {
            return Err(Fehler::OrdnerFehlt { pfad });
        }
        let von = self.ordner.spielordner(&vorlage)?;
        let mut p = Profil {
            id: Uuid::new_v4(),
            name: name.into(),
            path: String::new(),
            game_folder: Spielordner::Eigener,
            created: crate::jetzt(),
            last_played: None,
            playtime_seconds: 0,
            pinned: false,
            is_standard_version: false,
            ..vorlage
        };
        pruefen(&mut p)?;
        anlegen(&self.ordner.profile)?;
        let zwischen = tempfile::Builder::new()
            .prefix(".neu-")
            .tempdir_in(&self.ordner.profile)
            .map_err(|e| Fehler::datei(&self.ordner.profile, e))?;
        let bau = zwischen.path().join("profil");
        anlegen(&bau)?;
        let mut k = Kopierer::neu(abbruch, melden);
        let mut wege = vec![];
        match auswahl {
            Auswahl::Alles if vorhanden(&von) => {
                // Der Spielordner selbst darf eine Verknüpfung sein, alles darin nicht.
                for e in eintraege(&von)? {
                    let ziel = bau.join(e.file_name().unwrap_or_default());
                    wege.push((e, ziel));
                }
            }
            Auswahl::Alles => {}
            Auswahl::Teile(teile) => {
                for teil in teile {
                    let teil = relativ(teil)?;
                    if ueber_link(&von, &teil) {
                        k.ausgelassen.push(von.join(teil));
                    } else if vorhanden(&von.join(&teil)) {
                        wege.push((von.join(&teil), bau.join(&teil)));
                    }
                }
            }
        }
        for (e, _) in &wege {
            k.zaehlen(e)?;
        }
        for (e, ziel) in &wege {
            k.kopieren(e, ziel)?;
        }
        let ausgelassen = k.ausgelassen;
        let mut fertig = None;
        let ergebnis = self.schreiben(|t| {
            let ziel = self.ordner_vergeben(t, &mut p)?;
            fertig = Some(ziel.clone());
            // Windows benennt nicht über einen vorhandenen Ordner um.
            fs::remove_dir(&ziel).map_err(|e| Fehler::datei(&ziel, e))?;
            umbenennen(&bau, &ziel)?;
            profil_speichern(t, &p)?;
            inhalte_ersetzen(t, p.id, &inhalte_lesen(t, id)?.inhalte)?;
            gemeinsam::zuordnungen_kopieren(t, id, p.id)
        });
        if let Err(e) = ergebnis {
            match fertig {
                // Noch nicht umbenannt: höchstens der leere Platzhalter ist da.
                Some(ziel) if vorhanden(&bau) => drop(fs::remove_dir(ziel)),
                Some(ziel) => drop(baum_loeschen(&ziel)),
                None => {}
            }
            return Err(e);
        }
        Ok(Kopie {
            profil: p,
            ausgelassen,
        })
    }

    /// Räumt nur die vom Launcher zusammengestellten Mod-Ordner dieses Profils weg, damit der nächste Start
    /// sie neu holt. Welten, Einstellungen und eigene Mods bleiben. Nur bei beendetem Spiel aufrufen.
    pub fn reparieren(&self, id: Uuid) -> Ergebnis<Vec<PathBuf>> {
        let p = self.profil(id)?;
        let mods = self.ordner.spielordner(&p)?.join("mods");
        if !ist_ordner(&mods) {
            return Ok(vec![]);
        }
        let enden = ["salami", "nrc"].map(|v| format!("{v}-{}-{}", p.game_version, p.loader));
        let mut weg = vec![];
        for e in eintraege(&mods)? {
            let name = e.file_name().unwrap_or_default().to_string_lossy();
            let unserer = enden.iter().any(|a| {
                name.strip_prefix(a.as_str())
                    .is_some_and(|r| r.is_empty() || r.starts_with('-'))
            });
            if unserer && ist_ordner(&e) {
                baum_loeschen(&e)?;
                weg.push(e);
            }
        }
        Ok(weg)
    }
}

fn ordner_benutzt_genau(db: &Connection, name: &str) -> Ergebnis<bool> {
    Ok(profile_lesen(db)?
        .profile
        .iter()
        .any(|p| p.path.eq_ignore_ascii_case(name)))
}

/// Liegt auf dem Weg zu `teil` (ohne das letzte Stück) eine Verknüpfung?
pub(crate) fn ueber_link(wurzel: &Path, teil: &Path) -> bool {
    teil.ancestors()
        .skip(1)
        .filter(|a| !a.as_os_str().is_empty())
        .any(|a| ordner::ist_link(&wurzel.join(a)))
}
