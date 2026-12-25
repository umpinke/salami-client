//! Gemeinsame Ordner, Dateien und Mods.
//!
//! Das Original liegt unter `meta/sync_packs/<id>/master/<path>` oder an `external_path`; im Profil steht eine
//! Verknüpfung. Einzelne Dateien werden vor und nach dem Spiel abgeglichen. Vorhandenes wird nie gelöscht,
//! sondern in das Original verschoben oder unter `<Name>.eigene-<Zeit>` beiseitegelegt.

use crate::datenbank::{als_json, aus_json, Daten};
use crate::fehler::text;
use crate::modell::{Gemeinsam, Inhalt, Mischformat, Profil, Quelle, Versionswahl, Ziel, ZielArt};
use crate::ordner::{
    anlegen, eintraege, ist_link, ist_ordner, link_loesen, link_setzen, umbenennen, vorhanden,
    Kopierer,
};
use crate::profile::{profil_lesen, ueber_link};
use crate::sicherheit::{self, risiko, RisikoArt};
use crate::{zeitstempel, Bestaetigung, Ergebnis, Fehler, Text};
use rusqlite::{params, Connection, OptionalExtension};
use salami_core::datei::schreiben as datei_schreiben;
use salami_core::pfade::relativ;
use salami_core::Abbruch;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

/// Geteilte Mod für ein bestimmtes Profil.
#[derive(Clone, Debug, PartialEq)]
pub struct ModFuerProfil {
    pub gemeinsam: String,
    /// Mit fester Fassung schon eingesetzt.
    pub inhalt: Inhalt,
    /// Hat der Spieler für diese Minecraft-Version eine Fassung festgelegt?
    pub fest: bool,
    /// Hier liegen lokale Dateien der geteilten Mods.
    pub ordner: PathBuf,
}

#[derive(Clone, Copy, PartialEq)]
enum Wann {
    Vorher,
    Nachher,
}

pub(crate) fn alle(db: &Connection, kaputt: &mut usize) -> Ergebnis<Vec<Gemeinsam>> {
    let mut abfrage = db.prepare("SELECT daten FROM gemeinsam ORDER BY rowid")?;
    let texte = abfrage
        .query_map([], |z| z.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?;
    let mut raus: Vec<Gemeinsam> = vec![];
    for t in texte {
        match aus_json(&t) {
            Ok(g) => raus.push(g),
            Err(_) => *kaputt += 1,
        }
    }
    raus.sort_by_key(|g| g.sort_order);
    Ok(raus)
}

pub(crate) fn speichern(db: &Connection, g: &Gemeinsam) -> Ergebnis<()> {
    db.execute(
        "INSERT INTO gemeinsam (id, daten) VALUES (?1, ?2) ON CONFLICT (id) DO UPDATE SET daten = excluded.daten",
        [&g.id, &als_json(g)?],
    )?;
    Ok(())
}

pub(crate) fn zuordnungen(db: &Connection, profil: Uuid) -> Ergebnis<Vec<String>> {
    let mut abfrage =
        db.prepare("SELECT gemeinsam FROM zuordnung WHERE profil = ?1 ORDER BY platz, gemeinsam")?;
    let raus = abfrage
        .query_map([profil.to_string()], |z| z.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(raus)
}

pub(crate) fn zuordnungen_kopieren(db: &Connection, von: Uuid, nach: Uuid) -> Ergebnis<()> {
    db.execute(
        "INSERT INTO zuordnung SELECT ?2, gemeinsam, platz FROM zuordnung WHERE profil = ?1",
        [von.to_string(), nach.to_string()],
    )?;
    Ok(())
}

fn lesen(db: &Connection, id: &str) -> Ergebnis<Gemeinsam> {
    let daten: Option<String> = db
        .query_row("SELECT daten FROM gemeinsam WHERE id = ?1", [id], |z| {
            z.get(0)
        })
        .optional()?;
    aus_json(&daten.ok_or_else(|| {
        Fehler::eingabe((
            "Diese gemeinsamen Ordner gibt es nicht mehr.",
            "These shared folders no longer exist.",
        ))
    })?)
}

/// Kennungen landen in Pfaden.
pub(crate) fn kennung_pruefen(id: &str) -> Ergebnis<()> {
    let ok = !id.is_empty()
        && id.len() <= 100
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b));
    if ok {
        Ok(())
    } else {
        Err(Fehler::eingabe(id))
    }
}

/// Prüft den Pfad im Spielordner. Diese Ordner stellt der Launcher selbst zusammen.
fn zielpfad(z: &Ziel) -> Ergebnis<PathBuf> {
    let pfad = relativ(&z.path)?;
    let erster = pfad.iter().next().unwrap_or_default().to_string_lossy();
    let verboten = ["mods", "versions", "libraries", "assets"];
    if verboten.iter().any(|v| erster.eq_ignore_ascii_case(v)) {
        return Err(Fehler::eingabe((
            format!("„{}“ lässt sich nicht teilen.", z.path),
            format!("“{}” cannot be shared.", z.path),
        )));
    }
    Ok(pfad)
}

impl Daten {
    /// Alle gemeinsamen Ordner, in der Reihenfolge des Spielers.
    pub fn gemeinsame(&self) -> Ergebnis<Vec<Gemeinsam>> {
        alle(&self.db(), &mut 0)
    }

    /// Legt an oder ändert. Ein neuer Ort außerhalb des Launchers verlangt eine Bestätigung.
    pub fn gemeinsame_speichern(
        &self,
        g: &Gemeinsam,
        bestaetigung: Option<&Bestaetigung>,
    ) -> Ergebnis<()> {
        kennung_pruefen(&g.id)?;
        for z in g.targets.iter().filter(|z| z.kind != ZielArt::Mods) {
            zielpfad(z)?;
        }
        let orte = |g: &Gemeinsam| -> Vec<_> {
            g.targets
                .iter()
                .filter_map(|z| Some(risiko(RisikoArt::Ordner, z.external_path.as_ref()?)))
                .collect()
        };
        self.schreiben(|t| {
            let alt = lesen(t, &g.id).map(|a| orte(&a)).unwrap_or_default();
            sicherheit::pruefen(&alt, orte(g), bestaetigung)?;
            speichern(t, g)
        })
    }

    /// Entfernt gemeinsame Ordner, die kein Profil mehr benutzt. Das Original wird nur beiseitegelegt.
    pub fn gemeinsame_entfernen(&self, id: &str) -> Ergebnis<()> {
        kennung_pruefen(id)?;
        self.schreiben(|t| {
            let benutzt: bool = t.query_row(
                "SELECT EXISTS (SELECT 1 FROM zuordnung WHERE gemeinsam = ?1)",
                [id],
                |z| z.get(0),
            )?;
            if benutzt {
                return Err(Fehler::eingabe((
                    "Löse zuerst alle Profile von diesen gemeinsamen Ordnern.",
                    "Disconnect all profiles from these shared folders first.",
                )));
            }
            t.execute("DELETE FROM gemeinsam WHERE id = ?1", [id])?;
            let ort = self.paketordner(id);
            if vorhanden(&ort) {
                umbenennen(
                    &ort,
                    &ort.with_file_name(format!("{id}.entfernt-{}", zeitstempel())),
                )?;
            }
            Ok(())
        })
    }

    pub fn zuordnungen(&self, profil: Uuid) -> Ergebnis<Vec<String>> {
        zuordnungen(&self.db(), profil)
    }

    /// Wirkt beim nächsten [`Daten::vor_dem_spiel`].
    pub fn zuordnen(&self, profil: Uuid, gemeinsam: &str) -> Ergebnis<()> {
        self.schreiben(|t| {
            profil_lesen(t, profil)?;
            lesen(t, gemeinsam)?;
            t.execute(
                "INSERT OR IGNORE INTO zuordnung SELECT ?1, ?2, count(*) FROM zuordnung WHERE profil = ?1",
                [&profil.to_string(), gemeinsam],
            )?;
            Ok(())
        })
    }

    /// Löst die Zuordnung. Mit `behalten` bekommt das Profil eine eigene Kopie der geteilten Ordner.
    /// Das Original bleibt immer. Nur bei beendetem Spiel aufrufen.
    pub fn loesen(
        &self,
        profil: Uuid,
        gemeinsam: &str,
        behalten: bool,
        abbruch: &Abbruch,
    ) -> Ergebnis<()> {
        let (p, g, andere) = {
            let db = self.db();
            let p = profil_lesen(&db, profil)?;
            let g = lesen(&db, gemeinsam)?;
            // Profile im selben Spielordner brauchen die Verknüpfung noch.
            let mut andere = false;
            for q in crate::profile::profile_lesen(&db)?.profile {
                andere |= q.id != p.id
                    && self.ordner.spielordner(&q).ok() == self.ordner.spielordner(&p).ok()
                    && zuordnungen(&db, q.id)?.iter().any(|z| z == gemeinsam);
            }
            (p, g, andere)
        };
        let spiel = self.ordner.spielordner(&p)?;
        for z in g.targets.iter().filter(|z| z.kind == ZielArt::DirLink) {
            let Ok(teil) = zielpfad(z) else { continue };
            let (hier, original) = (spiel.join(&teil), self.original(&g.id, z, &teil));
            if andere || ueber_link(&spiel, &teil) || !zeigt_auf(&hier, &original, &g.id, &teil) {
                continue;
            }
            if behalten && original.is_dir() {
                let ort = hier.parent().unwrap_or(&spiel);
                let zwischen = tempfile::Builder::new()
                    .prefix(".neu-")
                    .tempdir_in(ort)
                    .map_err(|e| Fehler::datei(ort, e))?;
                let kopie = zwischen.path().join("kopie");
                anlegen(&kopie)?;
                let mut k = Kopierer::neu(abbruch, &|_| {});
                for e in eintraege(&original)? {
                    k.kopieren(&e, &kopie.join(e.file_name().unwrap_or_default()))?;
                }
                link_loesen(&hier)?;
                umbenennen(&kopie, &hier)?;
            } else {
                link_loesen(&hier)?;
            }
        }
        self.schreiben(|t| {
            t.execute(
                "DELETE FROM zuordnung WHERE profil = ?1 AND gemeinsam = ?2",
                [&profil.to_string(), gemeinsam],
            )?;
            for z in &g.targets {
                t.execute(
                    "DELETE FROM abgleich WHERE profil = ?1 AND ziel = ?2",
                    [&profil.to_string(), &z.id],
                )?;
            }
            Ok(())
        })
    }

    /// Setzt Verknüpfungen und holt geteilte Dateien. Was nicht geht, steht in den Hinweisen; das Spiel
    /// kann trotzdem starten. [`Fehler::OrdnerFehlt`] heißt: Der Ordner eines schon gespielten Profils ist weg;
    /// dann nicht starten, sondern fragen.
    pub fn vor_dem_spiel(&self, profil: Uuid) -> Ergebnis<Vec<Text>> {
        self.abgleichen(profil, Wann::Vorher)
    }

    /// Gibt Änderungen an geteilten Dateien weiter.
    pub fn nach_dem_spiel(&self, profil: Uuid) -> Ergebnis<Vec<Text>> {
        self.abgleichen(profil, Wann::Nachher)
    }

    /// Geteilte Mods für die Minecraft-Version des Profils, ohne die abgeschalteten.
    pub fn geteilte_mods(&self, profil: Uuid) -> Ergebnis<Vec<ModFuerProfil>> {
        let db = self.db();
        let p = profil_lesen(&db, profil)?;
        let mut raus = vec![];
        for g in aktive(&db, profil)? {
            let mut schalter = g
                .targets
                .iter()
                .filter(|z| z.kind == ZielArt::Mods)
                .peekable();
            if schalter.peek().is_some() && !schalter.any(|z| z.enabled) {
                continue;
            }
            for m in g.mods.iter().filter(|m| m.data.enabled) {
                let wahl = m.version_overrides.get(&p.game_version);
                if wahl == Some(&Versionswahl::Disabled) {
                    continue;
                }
                let mut inhalt = m.data.clone();
                if let Some(Versionswahl::Pin { version_id }) = wahl {
                    fassung_setzen(&mut inhalt, version_id);
                }
                raus.push(ModFuerProfil {
                    gemeinsam: g.id.clone(),
                    inhalt,
                    fest: wahl.is_some(),
                    ordner: self.paketordner(&g.id).join("mods"),
                });
            }
        }
        Ok(raus)
    }

    fn paketordner(&self, id: &str) -> PathBuf {
        self.ordner.gemeinsam.join(id)
    }

    fn original(&self, id: &str, z: &Ziel, teil: &Path) -> PathBuf {
        match &z.external_path {
            Some(p) => p.into(),
            None => self.paketordner(id).join("master").join(teil),
        }
    }

    fn abgleichen(&self, profil: Uuid, wann: Wann) -> Ergebnis<Vec<Text>> {
        self.schreiben(|t| {
            let p = profil_lesen(t, profil)?;
            if let Some(pfad) = self.ordner.vermisst(&p) {
                return Err(Fehler::OrdnerFehlt { pfad });
            }
            let spiel = self.ordner.spielordner(&p)?;
            let mut hinweise = vec![];
            let mut fertig = HashSet::new();
            for g in aktive(t, profil)? {
                for z in g.targets.iter().filter(|z| z.enabled) {
                    if z.kind == ZielArt::Mods {
                        continue;
                    }
                    let ergebnis = self.ziel_abgleichen(t, &p, &spiel, &g, z, wann, &mut fertig);
                    match ergebnis {
                        Ok(h) => hinweise.extend(h),
                        Err(e) => {
                            let m = |s| e.meldung(s).text;
                            hinweise.push(text(
                                format!("„{}“: {}", z.path, m(salami_core::Sprache::Deutsch)),
                                format!("“{}”: {}", z.path, m(salami_core::Sprache::Englisch)),
                            ));
                        }
                    }
                }
            }
            Ok(hinweise)
        })
    }

    #[allow(clippy::too_many_arguments)]
    fn ziel_abgleichen(
        &self,
        db: &Connection,
        p: &Profil,
        spiel: &Path,
        g: &Gemeinsam,
        z: &Ziel,
        wann: Wann,
        fertig: &mut HashSet<PathBuf>,
    ) -> Ergebnis<Option<Text>> {
        kennung_pruefen(&g.id)?;
        let teil = zielpfad(z)?;
        if !fertig.insert(teil.clone()) {
            return Ok(Some(text(
                format!(
                    "„{}“ wird schon von anderen gemeinsamen Ordnern geteilt.",
                    z.path
                ),
                format!("“{}” is already shared by another set.", z.path),
            )));
        }
        if ueber_link(spiel, &teil) {
            return Ok(Some(text(
                format!(
                    "„{}“ liegt hinter einer eigenen Verknüpfung und wurde ausgelassen.",
                    z.path
                ),
                format!("“{}” is behind a link of your own and was skipped.", z.path),
            )));
        }
        let (hier, original) = (spiel.join(&teil), self.original(&g.id, z, &teil));
        if z.kind == ZielArt::DirLink {
            return match wann {
                Wann::Vorher => verknuepfen(&hier, &original, z, &g.id, &teil),
                Wann::Nachher => Ok(None),
            };
        }
        if ist_link(&hier) || hier.is_dir() || original.is_dir() {
            return Ok(Some(text(
                format!(
                    "„{}“ ist keine normale Datei und wurde ausgelassen.",
                    z.path
                ),
                format!("“{}” is not a regular file and was skipped.", z.path),
            )));
        }
        let schluessel = (p.id.to_string(), &z.id);
        let stand: Option<String> = db
            .query_row(
                "SELECT stand FROM abgleich WHERE profil = ?1 AND ziel = ?2",
                params![schluessel.0, schluessel.1],
                |z| z.get(0),
            )
            .optional()?;
        let (lokal, geteilt) = (datei_lesen(&hier)?, datei_lesen(&original)?);
        let neu = match &z.kind {
            ZielArt::FileMerge { format, local_keys } => {
                let als_text = |d: &Option<Vec<u8>>| match d {
                    None => Some(None),
                    Some(b) => String::from_utf8(b.clone()).ok().map(Some),
                };
                let (Some(l), Some(s)) = (als_text(&lokal), als_text(&geteilt)) else {
                    return Ok(Some(text(
                        format!("„{}“ ist nicht lesbar und wurde ausgelassen.", z.path),
                        format!("“{}” is not readable and was skipped.", z.path),
                    )));
                };
                let basis = stand.as_deref().and_then(|s| serde_json::from_str(s).ok());
                mischen(l, s, basis, *format, local_keys, wann)?
            }
            _ => ganze_datei(&lokal, &geteilt, stand.as_deref(), wann),
        };
        let Some(neu) = neu else { return Ok(None) };
        // Beim ersten Teilen, oder wenn beide Seiten neu sind, bleibt der verdrängte Stand als Kopie.
        for (pfad, alt, neu, verdraengt) in [
            (
                &original,
                &geteilt,
                &neu.geteilt,
                neu.verdraengt == Verdraengt::Geteilt,
            ),
            (
                &hier,
                &lokal,
                &neu.lokal,
                neu.verdraengt == Verdraengt::Lokal,
            ),
        ] {
            if alt.as_ref() == Some(neu) {
                continue;
            }
            if let (true, Some(alt)) = (verdraengt, alt) {
                let mut name = pfad.file_name().unwrap_or_default().to_owned();
                name.push(format!(".eigene-{}", zeitstempel()));
                datei_schreiben(&pfad.with_file_name(name), alt)?;
            }
            datei_schreiben(pfad, neu)?;
        }
        db.execute(
            "INSERT OR REPLACE INTO abgleich (profil, ziel, stand) VALUES (?1, ?2, ?3)",
            params![schluessel.0, schluessel.1, neu.stand],
        )?;
        Ok(None)
    }
}

fn aktive(db: &Connection, profil: Uuid) -> Ergebnis<Vec<Gemeinsam>> {
    let mut raus = vec![];
    for id in zuordnungen(db, profil)? {
        // Ein kaputter Eintrag darf den Start nicht verhindern.
        raus.extend(lesen(db, &id).ok().filter(|g| g.enabled));
    }
    Ok(raus)
}

fn fassung_setzen(inhalt: &mut Inhalt, fassung: &str) {
    match &mut inhalt.source {
        Quelle::Modrinth {
            version_id,
            download_url,
            file_hash_sha1,
            file_hash_sha512,
            ..
        } if version_id != fassung => {
            // Adresse und Prüfsummen gehören zur alten Fassung.
            *version_id = fassung.into();
            (*download_url, *file_hash_sha1, *file_hash_sha512) = (None, None, None);
            inhalt.version = None;
        }
        Quelle::CurseForge {
            file_id,
            download_url,
            file_hash_sha1,
            file_fingerprint,
            ..
        } => {
            if let Some(neu) = fassung.parse().ok().filter(|n| n != file_id) {
                *file_id = neu;
                (*download_url, *file_hash_sha1, *file_fingerprint) = (None, None, None);
                inhalt.version = None;
            }
        }
        _ => {}
    }
}

/// Ist `hier` unsere Verknüpfung? Auch dann, wenn der Launcher (z. B. auf einem Stick) umgezogen ist.
fn zeigt_auf(hier: &Path, original: &Path, id: &str, teil: &Path) -> bool {
    if !ist_link(hier) {
        return false;
    }
    if let (Ok(a), Ok(b)) = (hier.canonicalize(), original.canonicalize()) {
        return a == b;
    }
    let ende = Path::new("sync_packs").join(id).join("master").join(teil);
    fs::read_link(hier).is_ok_and(|z| z == original || z.ends_with(ende))
}

/// Auf einem Stick gibt es keine Verknüpfungen. Das muss feststehen, bevor etwas verschoben wird.
fn link_moeglich(hier: &Path, original: &Path) -> Ergebnis<bool> {
    let probe = hier.with_file_name(".salami-link-probe");
    if let Some(o) = probe.parent() {
        anlegen(o)?;
    }
    if ist_link(&probe) {
        link_loesen(&probe)?;
    }
    Ok(link_setzen(original, &probe)
        .and_then(|()| link_loesen(&probe))
        .is_ok())
}

fn verknuepfen(
    hier: &Path,
    original: &Path,
    z: &Ziel,
    id: &str,
    teil: &Path,
) -> Ergebnis<Option<Text>> {
    if z.external_path.is_some() && !original.is_dir() {
        return Err(Fehler::OrdnerFehlt {
            pfad: original.to_owned(),
        });
    }
    if zeigt_auf(hier, original, id, teil) {
        if hier.is_dir() {
            return Ok(None);
        }
        // Zeigt ins Leere: Original fehlt oder der Launcher ist umgezogen.
        link_loesen(hier)?;
    }
    if vorhanden(hier) && !ist_ordner(hier) {
        return Ok(Some(text(
            format!(
                "„{}“ ist im Profil schon anders belegt und bleibt so.",
                z.path
            ),
            format!(
                "“{}” is already used differently in this profile and stays as it is.",
                z.path
            ),
        )));
    }
    anlegen(original)?;
    // Sonst würde der Ordner in sich selbst verschoben.
    if let (Ok(h), Ok(o)) = (hier.canonicalize(), original.canonicalize()) {
        if h.starts_with(&o) || o.starts_with(&h) {
            return Err(Fehler::eingabe((
                format!("„{}“ und sein gemeinsamer Ort liegen ineinander.", z.path),
                format!(
                    "“{}” and its shared location are inside each other.",
                    z.path
                ),
            )));
        }
    }
    if (!vorhanden(hier) || ist_ordner(hier)) && !link_moeglich(hier, original)? {
        return Ok(Some(text(
            format!(
                "„{}“ lässt sich auf diesem Datenträger nicht teilen und bleibt im Profil.",
                z.path
            ),
            format!(
                "“{}” cannot be shared on this drive and stays in the profile.",
                z.path
            ),
        )));
    }
    let mut hinweis = None;
    if ist_ordner(hier) {
        for e in eintraege(hier)? {
            let ziel = original.join(e.file_name().unwrap_or_default());
            if !vorhanden(&ziel) {
                // Auf einem anderen Datenträger geht das nicht; dann wird der Ordner unten beiseitegelegt.
                let _ = fs::rename(&e, &ziel);
            }
        }
        if fs::remove_dir(hier).is_err() {
            let mut name = hier.file_name().unwrap_or_default().to_owned();
            name.push(format!(".eigene-{}", zeitstempel()));
            let beiseite = hier.with_file_name(&name);
            umbenennen(hier, &beiseite)?;
            let name = name.to_string_lossy();
            hinweis = Some(text(
                format!(
                    "Aus „{}“ gab es manches doppelt. Der Rest liegt in „{name}“.",
                    z.path
                ),
                format!(
                    "Parts of “{}” existed twice. The rest is in “{name}”.",
                    z.path
                ),
            ));
        }
    }
    if let Some(o) = hier.parent() {
        anlegen(o)?;
    }
    link_setzen(original, hier)?;
    Ok(hinweis)
}

fn datei_lesen(pfad: &Path) -> Ergebnis<Option<Vec<u8>>> {
    match fs::read(pfad) {
        Ok(d) => Ok(Some(d)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(Fehler::datei(pfad, e)),
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Verdraengt {
    Nichts,
    Lokal,
    Geteilt,
}

#[derive(Debug, PartialEq)]
struct Abgeglichen {
    lokal: Vec<u8>,
    geteilt: Vec<u8>,
    stand: String,
    verdraengt: Verdraengt,
}

/// Datei als Ganzes. Hat sich nur eine Seite geändert, gewinnt sie; sonst vor dem Spiel die geteilte,
/// nach dem Spiel die gerade benutzte.
fn ganze_datei(
    lokal: &Option<Vec<u8>>,
    geteilt: &Option<Vec<u8>>,
    stand: Option<&str>,
    wann: Wann,
) -> Option<Abgeglichen> {
    let summe = |d: &[u8]| {
        Sha256::digest(d)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect::<String>()
    };
    let (gewinner, verdraengt) = match (lokal, geteilt) {
        (None, None) => return None,
        (Some(l), None) => (l, Verdraengt::Nichts),
        (None, Some(s)) => (s, Verdraengt::Nichts),
        (Some(l), Some(s)) if l == s => (l, Verdraengt::Nichts),
        (Some(l), Some(s)) => {
            let lokal_neu = stand != Some(&summe(l));
            let geteilt_neu = stand != Some(&summe(s));
            match (lokal_neu, geteilt_neu, wann) {
                (true, false, _) => (l, Verdraengt::Nichts),
                (false, _, _) => (s, Verdraengt::Nichts),
                (true, true, Wann::Vorher) => (s, Verdraengt::Lokal),
                (true, true, Wann::Nachher) => (l, Verdraengt::Geteilt),
            }
        }
    };
    Some(Abgeglichen {
        lokal: gewinner.clone(),
        geteilt: gewinner.clone(),
        stand: summe(gewinner),
        verdraengt,
    })
}

type Werte = BTreeMap<String, String>;

/// Fassung der Datei; bleibt je Profil, sonst rechnet Minecraft Werte falsch um.
const FASSUNG: &str = "version";

fn paar(zeile: &str, format: Mischformat) -> Option<(&str, char, &str)> {
    let trenner = match format {
        Mischformat::MinecraftOptions => zeile.find(':'),
        Mischformat::PlainKeyValue if zeile.trim_start().starts_with(['#', ';', '[']) => None,
        Mischformat::PlainKeyValue => zeile.find(['=', ':']),
    }?;
    let schluessel = zeile[..trenner].trim();
    let zeichen = zeile[trenner..].chars().next()?;
    (!schluessel.is_empty()).then_some((schluessel, zeichen, &zeile[trenner + 1..]))
}

fn werte(text: &str, format: Mischformat) -> Werte {
    text.lines()
        .filter_map(|z| paar(z, format))
        .map(|(k, _, w)| (k.into(), w.into()))
        .collect()
}

/// Ersetzt Werte, lässt alles andere stehen und hängt Neues an.
fn einsetzen(text: &str, neu: &Werte, format: Mischformat) -> String {
    let mut offen = neu.clone();
    let mut zeichen = ':';
    let mut raus = String::new();
    for zeile in text.lines() {
        match paar(zeile, format) {
            Some((k, z, _)) if neu.contains_key(k) => {
                zeichen = z;
                offen.remove(k);
                raus.push_str(&format!("{k}{z}{}\n", neu[k]));
            }
            treffer => {
                zeichen = treffer.map_or(zeichen, |t| t.1);
                raus.push_str(zeile);
                raus.push('\n');
            }
        }
    }
    if text.trim().is_empty() && format == Mischformat::PlainKeyValue {
        zeichen = '=';
    }
    for (k, w) in offen {
        raus.push_str(&format!("{k}{zeichen}{w}\n"));
    }
    raus
}

/// Bis 1.12 stehen Tasten als Zahlen in der Datei, danach als Namen.
fn tasten_als_zahl(w: &Werte) -> Option<bool> {
    let mut tasten = w.iter().filter(|(k, _)| k.starts_with("key_")).peekable();
    tasten.peek()?;
    Some(tasten.any(|(_, w)| w.trim().parse::<i32>().is_ok()))
}

/// Mischt Schlüssel für Schlüssel nach denselben Regeln wie [`ganze_datei`].
fn mischen(
    lokal: Option<String>,
    geteilt: Option<String>,
    basis: Option<Werte>,
    format: Mischformat,
    nur_lokal: &[String],
    wann: Wann,
) -> Ergebnis<Option<Abgeglichen>> {
    let ohne = |w: &mut Werte| w.retain(|k, _| !nur_lokal.contains(k));
    let (lokal, geteilt) = match (lokal, geteilt) {
        (None, None) => return Ok(None),
        // Die erste Datei wird ganz übernommen, samt ihrer Fassung.
        (Some(l), None) => {
            let mut w = werte(&l, format);
            ohne(&mut w);
            let s = einsetzen("", &w, format);
            (l, s)
        }
        (None, Some(s)) => {
            let mut w = werte(&s, format);
            ohne(&mut w);
            (einsetzen("", &w, format), s)
        }
        (Some(l), Some(s)) => (l, s),
    };
    let (mut l, mut s) = (werte(&lokal, format), werte(&geteilt, format));
    let fassung = |w: &Werte| w.get(FASSUNG).and_then(|v| v.trim().parse::<i64>().ok());
    let neuere = (fassung(&l) > fassung(&s)).then(|| l[FASSUNG].clone());
    let tasten = tasten_als_zahl(&l);
    let tasten_passen =
        tasten.is_none() || tasten == tasten_als_zahl(&s) || tasten_als_zahl(&s).is_none();
    for w in [&mut l, &mut s] {
        ohne(w);
        w.retain(|k, _| {
            !(format == Mischformat::MinecraftOptions && k == FASSUNG)
                && (tasten_passen || !k.starts_with("key_"))
        });
    }
    let mut stand = basis.clone().unwrap_or_default();
    let mut verdraengt = Verdraengt::Nichts;
    let schluessel: HashSet<String> = l.keys().chain(s.keys()).cloned().collect();
    for k in schluessel {
        let wert = match (l.get(&k), s.get(&k)) {
            (Some(a), Some(b)) if a != b => {
                let alt = basis.as_ref().and_then(|w| w.get(&k));
                match (alt == Some(b), alt == Some(a), wann) {
                    (true, _, _) => a,
                    (_, true, _) => b,
                    (_, _, Wann::Vorher) => {
                        if basis.is_none() {
                            verdraengt = Verdraengt::Lokal;
                        }
                        b
                    }
                    (_, _, Wann::Nachher) => {
                        if basis.is_none() {
                            verdraengt = Verdraengt::Geteilt;
                        }
                        a
                    }
                }
            }
            (Some(w), _) | (None, Some(w)) => w,
            (None, None) => continue,
        }
        .clone();
        stand.insert(k.clone(), wert.clone());
        l.insert(k.clone(), wert.clone());
        s.insert(k, wert);
    }
    let mut lokal_neu = einsetzen(&lokal, &l, format);
    if werte(&lokal_neu, format) == werte(&lokal, format) {
        lokal_neu = lokal;
    }
    if let (Mischformat::MinecraftOptions, Some(v)) = (format, neuere) {
        s.insert(FASSUNG.into(), v);
    }
    let mut geteilt_neu = einsetzen(&geteilt, &s, format);
    if werte(&geteilt_neu, format) == werte(&geteilt, format) {
        geteilt_neu = geteilt;
    }
    Ok(Some(Abgeglichen {
        lokal: lokal_neu.into(),
        geteilt: geteilt_neu.into(),
        stand: als_json(&stand)?,
        verdraengt,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modell::nur_lokal;
    use Mischformat::*;

    fn misch(l: &str, s: &str, basis: Option<&str>, wann: Wann) -> (String, String, String) {
        let basis = basis.map(|b| serde_json::from_str(b).unwrap());
        let a = mischen(
            Some(l.into()),
            Some(s.into()),
            basis,
            MinecraftOptions,
            &nur_lokal(),
            wann,
        )
        .unwrap()
        .unwrap();
        (
            String::from_utf8(a.lokal).unwrap(),
            String::from_utf8(a.geteilt).unwrap(),
            a.stand,
        )
    }

    #[test]
    fn optionen_mischen() {
        let l = "version:4000\nfov:0.5\nlang:de_de\nresourcePacks:[\"a\"]\nkaputt\nnur:1\n";
        let s = "version:4100\nfov:0.7\nlang:de_de\nresourcePacks:[\"b\"]\nneu:x:y\n";
        let (l1, s1, basis) = misch(l, s, None, Wann::Vorher);
        assert_eq!(
            l1,
            "version:4000\nfov:0.7\nlang:de_de\nresourcePacks:[\"a\"]\nkaputt\nnur:1\nneu:x:y\n"
        );
        assert_eq!(
            s1,
            "version:4100\nfov:0.7\nlang:de_de\nresourcePacks:[\"b\"]\nneu:x:y\nnur:1\n"
        );
        // Im Spiel geändert: geht in die geteilte Datei, danach ist Ruhe.
        let l2 = l1.replace("lang:de_de", "lang:en_us");
        let (l3, s3, basis) = misch(&l2, &s1, Some(&basis), Wann::Nachher);
        assert!(s3.contains("lang:en_us") && l3 == l2);
        assert_eq!(
            misch(&l3, &s3, Some(&basis), Wann::Vorher),
            (l3.clone(), s3.clone(), basis.clone())
        );
        // Beide geändert: verschiedene Schlüssel vertragen sich.
        let l4 = l3.replace("nur:1", "nur:2");
        let s4 = s3.replace("fov:0.7", "fov:0.9");
        let (l5, s5, _) = misch(&l4, &s4, Some(&basis), Wann::Vorher);
        assert!(l5.contains("nur:2") && l5.contains("fov:0.9"), "{l5}");
        assert!(s5.contains("nur:2") && s5.contains("fov:0.9"), "{s5}");
    }

    #[test]
    fn tasten_alter_versionen_bleiben_getrennt() {
        let alt = "key_key.jump:57\nfov:0.1\n";
        let neu = "key_key.jump:key.keyboard.space\nkey_key.x:key.keyboard.x\nfov:0.2\n";
        let (l, s, _) = misch(alt, neu, None, Wann::Vorher);
        assert_eq!(l, "key_key.jump:57\nfov:0.2\n");
        assert_eq!(s, neu);
    }

    #[test]
    fn erste_datei_und_gleichheitszeichen() {
        let a = mischen(
            None,
            Some("version:9\nresourcePacks:[]\nfov:1\n".into()),
            None,
            MinecraftOptions,
            &nur_lokal(),
            Wann::Vorher,
        )
        .unwrap()
        .unwrap();
        assert_eq!(a.lokal, b"fov:1\nversion:9\n");
        assert_eq!(a.verdraengt, Verdraengt::Nichts);
        let text = "# Kopf: x\na = 1\n[teil]\n";
        assert_eq!(werte(text, PlainKeyValue).len(), 1);
        let neu = Werte::from([("a".into(), "2".into()), ("b".into(), "3".into())]);
        assert_eq!(
            einsetzen(text, &neu, PlainKeyValue),
            "# Kopf: x\na=2\n[teil]\nb=3\n"
        );
    }
}
