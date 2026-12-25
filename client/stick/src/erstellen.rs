//! Einen Stick erstellen oder einen vorhandenen auffrischen.
//!
//! Erst wird alles unter Zwischennamen geschrieben und geprüft, dann eingesetzt. Bis dahin lässt sich abbrechen, ohne
//! dass am Stick etwas anders ist.

use crate::kopie::{sichern, Kopierer, Stand};
use crate::laufwerke::{laufwerke, Laufwerk};
use crate::ort::{DATEN, KENNZEICHEN};
use crate::umfang::{belegt, namen, Baum, Profilumfang};
use crate::{Ergebnis, Fehler, Programm};
use salami_auth::AlteQuelle;
use salami_auth::Geheim;
use salami_auth::{stick as passwort, Kontenverwaltung, Passwortschutz};
use salami_core::{Abbruch, Ordner};
use salami_daten::einstellungen::Einstellungsdatei;
use salami_daten::modell::{Bildquelle, Inhalt, Profil, Quelle as Inhaltsquelle, Spielordner};
use salami_daten::modell::{InhaltArt, STANDARDPROFIL};
use salami_daten::sicherheit::profil_risiken;
use salami_daten::{Daten, Datenordner};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

const NAME: &str = "Salami Client";
const UNFERTIG: &str = ".salami-stick-unfertig";
/// Bleibt frei, damit der Launcher auf dem Stick arbeiten kann.
const RESERVE: u64 = 64 << 20;

/// Woher alles kommt: der Launcher auf diesem Rechner
pub struct Quelle<'a> {
    pub daten: &'a Daten,
    pub konten: &'a Kontenverwaltung,
    pub kern: &'a Ordner,
    pub programm: &'a Programm,
}

pub struct Auftrag {
    /// [`Laufwerk::pfad`]; gilt nur, wenn es in der frischen Liste steht.
    pub laufwerk: PathBuf,
    pub profile: Vec<Uuid>,
    pub konten: Vec<Uuid>,
    /// Neuer Stick: das künftige. Vorhandener: seins. Fehlt es, kommen keine Konten mit.
    pub passwort: Option<Geheim>,
    /// Minecraft, Java und Mods; sonst lädt der Stick sie beim ersten Start.
    pub spieldateien: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Umfang {
    pub programm: u64,
    pub spieldateien: u64,
    pub profile: Vec<Profilumfang>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Fertig {
    pub ordner: PathBuf,
    pub neu: bool,
    /// Auf dem Stick lief schon eine neuere Fassung; die bleibt.
    pub programm_behalten: bool,
    pub profile: Vec<String>,
    /// Waren schon auf dem Stick und sind unverändert.
    pub vorhanden: Vec<String>,
    /// Hatten Java-Argumente, die auf dem Rechner etwas suchen würden; auf dem Stick fehlen sie.
    pub ohne_argumente: Vec<String>,
    pub ausgelassen: Vec<String>,
    pub ausgelassen_gesamt: usize,
    pub konten: usize,
    pub dateien: usize,
    pub bytes: u64,
}

fn spielbaum(daten: &Daten, p: &Profil, nach: &Path, abbruch: &Abbruch) -> Ergebnis<Baum> {
    let mut b = Baum::default();
    let spiel = daten.ordner.spielordner(p)?;
    if spiel.is_dir() {
        b.lesen(&spiel, nach, abbruch)?;
    } else {
        b.ordner.push(nach.to_owned());
    }
    // Eigene Bilder liegen immer beim Profil, auch wenn das Spiel woanders läuft.
    if let Some(o) = daten.ordner.eigener(p).ok().filter(|o| *o != spiel) {
        for bild in bildpfade(p) {
            let von = o.join(&bild);
            if von.is_file() && !spiel.join(&bild).exists() {
                b.lesen(&von, &nach.join(bild), abbruch)?;
            }
        }
    }
    let da: Vec<_> = b.dateien.iter().map(|d| d.nach.clone()).collect();
    for m in daten.geteilte_mods(p.id)? {
        let Some(name) = m.inhalt.dateiname().filter(|_| lokal(&m.inhalt)) else {
            continue;
        };
        let (von, ziel) = (m.ordner.join(name), nach.join("mods").join(name));
        if von.is_file() && !da.contains(&ziel) {
            b.lesen(&von, &ziel, abbruch)?;
        }
    }
    Ok(b)
}

fn lokal(i: &Inhalt) -> bool {
    matches!(i.source, Inhaltsquelle::Local { .. })
}

fn bildpfade(p: &Profil) -> Vec<PathBuf> {
    let bilder = [&p.banner, &p.background].into_iter().flatten();
    bilder
        .filter_map(|b| match &b.source {
            Bildquelle::RelativeProfile { path } => salami_core::pfade::relativ(path).ok(),
            _ => None,
        })
        .collect()
}

/// Was sich neu laden ließe, relativ zum Datenordner auf dem Stick
fn spieldateien(kern: &Ordner, abbruch: &Abbruch) -> Ergebnis<Baum> {
    let ziel = Ordner::neu(std::env::temp_dir().join(DATEN))?;
    let mut b = Baum::default();
    for (von, nach) in [
        (kern.versionen(), ziel.versionen()),
        (kern.bibliotheken(), ziel.bibliotheken()),
        (kern.assets(), ziel.assets()),
        (kern.java(), ziel.java()),
        (kern.mods(), ziel.mods()),
    ] {
        if von.is_dir() {
            let nach = nach.strip_prefix(&ziel.wurzel).expect("liegt darunter");
            b.lesen(&von, nach, abbruch)?;
        }
    }
    Ok(b)
}

/// Rechnet vor, wie viel Platz was braucht. Liest nur.
pub fn umfang(q: &Quelle, abbruch: &Abbruch) -> Ergebnis<Umfang> {
    let mut u = Umfang {
        programm: q.programm.baum(abbruch)?.platz(32_768) + RESERVE,
        spieldateien: spieldateien(q.kern, abbruch)?.platz(32_768),
        profile: vec![],
    };
    for p in q.daten.profile()?.profile {
        let b = spielbaum(q.daten, &p, Path::new(""), abbruch)?;
        u.profile.push(b.als_umfang(p.id));
    }
    Ok(u)
}

/// Liest nur; ein Stick wird nicht schon dadurch verändert, dass er in der Liste steht.
pub(crate) fn profile_auf(daten: &Path) -> Vec<Uuid> {
    salami_daten::datenbank::profile_ansehen(&daten.join("meta"))
}

struct Bauplan {
    profil: Profil,
    inhalte: Vec<Inhalt>,
    baum: Baum,
    zwischen: PathBuf,
}

/// `melden` kommt oft; wer anzeigt, drosselt selbst.
pub fn erstellen(
    q: &Quelle,
    a: &Auftrag,
    abbruch: &Abbruch,
    melden: &(dyn Fn(Stand) + Sync),
) -> Ergebnis<Fertig> {
    let l = laufwerke(None).into_iter().find(|l| l.pfad == a.laufwerk);
    let l = l.ok_or(Fehler::LaufwerkFehlt)?;
    auf_laufwerk(q, a, &l, abbruch, melden).map_err(|f| f.oder_weg(&l.pfad))
}

pub(crate) fn auf_laufwerk(
    q: &Quelle,
    a: &Auftrag,
    l: &Laufwerk,
    abbruch: &Abbruch,
    melden: &(dyn Fn(Stand) + Sync),
) -> Ergebnis<Fertig> {
    if l.schreibgeschuetzt {
        return Err(Fehler::Schreibgeschuetzt);
    }
    let (ordner, frisch) = zielordner(l);
    let daten = ordner.join(DATEN);
    // Vor allem anderen: Ein falsches Passwort soll nicht erst nach dem Kopieren auffallen.
    if let Some(p) = &a.passwort {
        match l.vorhanden.is_some() && passwort::gesperrt(&daten)? {
            true => passwort::pruefen(&daten, p)?,
            false => passwort::laenge_pruefen(p)?,
        }
    } else if !a.konten.is_empty() {
        return Err(salami_auth::Fehler::PasswortNoetig.into());
    }
    let mut k = Kopierer::neu(abbruch, melden);
    match bauen(q, a, l, &ordner, &mut k, abbruch) {
        Ok(f) => Ok(f),
        Err(f) => {
            k.aufraeumen();
            // Den Ordner gab es vor diesem Lauf nicht; darin liegt also nichts Fremdes.
            if frisch {
                let _ = fs::remove_dir_all(&ordner);
            }
            Err(f)
        }
    }
}

/// Der vorhandene Stick, ein halbfertiger von uns oder ein neuer Ordner. `true`: gibt es noch nicht.
fn zielordner(l: &Laufwerk) -> (PathBuf, bool) {
    if let Some(v) = &l.vorhanden {
        return (v.ordner.clone(), false);
    }
    let mut i = 1;
    loop {
        let name = match i {
            1 => NAME.to_owned(),
            i => format!("{NAME} {i}"),
        };
        let o = l.pfad.join(name);
        if !o.exists() {
            return (o, true);
        }
        let leer = fs::read_dir(&o).is_ok_and(|mut l| l.next().is_none());
        if leer || o.join(UNFERTIG).is_file() {
            return (o, false);
        }
        i += 1;
    }
}

fn bauen(
    q: &Quelle,
    a: &Auftrag,
    l: &Laufwerk,
    ordner: &Path,
    k: &mut Kopierer,
    abbruch: &Abbruch,
) -> Ergebnis<Fertig> {
    let neu = l.vorhanden.is_none();
    let daten = ordner.join(DATEN);
    let mut f = Fertig {
        ordner: ordner.to_owned(),
        neu,
        ..Default::default()
    };
    // ---- Planen
    let da = profile_auf(&daten);
    let mut weg = vec![];
    let mut fertigmachen = |mut b: Baum| {
        if l.bis_4_gb {
            b.fuer_fat();
        }
        weg.append(&mut b.ausgelassen);
        b
    };
    let programm = match q.programm.noetig(&daten) {
        true => Some(fertigmachen(q.programm.baum(abbruch)?)),
        false => None,
    };
    f.programm_behalten = programm.is_none();
    let ziel = Datenordner::neu(&daten, None)?;
    let mut plaene = vec![];
    for p in q.daten.profile()?.profile {
        if !a.profile.contains(&p.id) {
            continue;
        }
        if da.contains(&p.id) && !(p.id == STANDARDPROFIL && unbenutzt(&ziel, &p)) {
            f.vorhanden.push(p.name);
            continue;
        }
        if let Some(pfad) = q.daten.ordner.vermisst(&p) {
            return Err(salami_daten::Fehler::OrdnerFehlt { pfad }.into());
        }
        let zwischen = PathBuf::from(format!(".neu-{}", p.id));
        let mut baum = spielbaum(q.daten, &p, Path::new(""), abbruch)?;
        if l.bis_4_gb {
            baum.fuer_fat();
        }
        for d in &mut baum.ausgelassen {
            *d = Path::new(&p.name).join(&*d);
        }
        let mut inhalte = q.daten.inhalte(p.id)?.inhalte;
        let geteilt = q.daten.geteilte_mods(p.id)?.into_iter().map(|m| m.inhalt);
        inhalte.extend(geteilt.filter(|i| !lokal(i)).map(|mut i| {
            i.id = Uuid::new_v4();
            i.kind = InhaltArt::Mod;
            i
        }));
        let (profil, gekuerzt) = fuer_den_stick(p);
        if gekuerzt {
            f.ohne_argumente.push(profil.name.clone());
        }
        plaene.push(Bauplan {
            profil,
            inhalte,
            baum: fertigmachen(baum),
            zwischen,
        });
    }
    let mut beiwerk = Baum::default();
    if neu {
        for name in ["salami_capes", "salami_profiles", "minecraft_skins.json"] {
            let von = q.daten.ordner.wurzel.join(name);
            if von.exists() {
                beiwerk.lesen(&von, Path::new(name), abbruch)?;
            }
        }
    }
    if a.spieldateien {
        let s = spieldateien(q.kern, abbruch)?;
        beiwerk.dateien.extend(s.dateien);
        beiwerk.ausgelassen.extend(s.ausgelassen);
    }
    beiwerk.dateien.retain(|d| !daten.join(&d.nach).exists());
    let beiwerk = fertigmachen(beiwerk);
    f.ausgelassen_gesamt = weg.len();
    f.ausgelassen = namen(weg.iter());

    // ---- Platz
    let alle = programm.iter().chain([&beiwerk]);
    let alle: Vec<&Baum> = alle.chain(plaene.iter().map(|p| &p.baum)).collect();
    let noetig = alle.iter().map(|b| b.platz(l.block)).sum::<u64>() + belegt(RESERVE, l.block);
    if noetig > l.frei {
        return Err(Fehler::ZuVoll {
            noetig,
            frei: l.frei,
        });
    }
    let dateien = alle.iter().flat_map(|b| &b.dateien);
    k.stand.dateien_gesamt = dateien.clone().count();
    k.stand.bytes_gesamt = dateien.map(|d| d.groesse).sum();

    // ---- Schreiben
    k.ordner(ordner)?;
    let unfertig = ordner.join(UNFERTIG);
    if neu && !unfertig.exists() {
        k.text("", &unfertig)?;
    }
    k.ordner(&daten)?;
    let bereit = match &programm {
        Some(b) => Some(q.programm.schreiben(b, ordner, k)?),
        None => None,
    };
    for d in &beiwerk.dateien {
        k.datei(d, &daten)?;
    }
    for p in &plaene {
        let ort = ziel.profile.join(&p.zwischen);
        // Rest eines früheren Laufs, der mittendrin den Stick verlor
        if ort.exists() {
            fs::remove_dir_all(&ort).map_err(|e| Fehler::datei(&ort, e))?;
        }
        k.ordner(&ort)?;
        for o in &p.baum.ordner {
            k.ordner(&ort.join(o))?;
        }
        for d in &p.baum.dateien {
            k.datei(d, &ort)?;
        }
    }
    let menge = k.stand;
    k.pruefen(ordner)?;

    // ---- Einsetzen, ab hier ohne Abbruch
    let dort = Daten::oeffnen(ziel)?;
    dort.uebernehmen(false)?;
    for p in plaene {
        f.profile.push(p.profil.name.clone());
        einsetzen(&dort, p)?;
    }
    drop(dort);
    if neu {
        einstellungen_mitgeben(q, &daten)?;
    }
    if let Some(p) = &a.passwort {
        let auf =
            |schutz| Kontenverwaltung::neu(&daten, schutz, salami_auth::Einstellungen::neu(None));
        let auf = auf(Box::new(Passwortschutz::neu(p.clone())?));
        // Sonst gingen die Konten eines alten Sticks unter, sobald es eine neue Kontodatei gibt.
        auf.alte_uebernehmen(&AlteQuelle {
            pfad: daten.join("accounts.json"),
            dpapi_zusatz: None,
            stick_passwort: Some(p.clone()),
        })?;
        f.konten = q.konten.mitgeben(&a.konten, &auf)?;
    }
    if let Some(b) = bereit {
        b.einsetzen(ordner, &daten)?;
    }
    if neu {
        let text = "Salami Client: Dieser Ordner ist ein Stick. / This folder is a stick.\n";
        salami_core::datei::schreiben(&ordner.join(KENNZEICHEN), text.as_bytes())?;
        let _ = fs::remove_file(&unfertig);
    }
    sichern(ordner).map_err(|e| Fehler::datei(ordner, e))?;
    (f.dateien, f.bytes) = (menge.dateien, menge.bytes);
    Ok(f)
}

/// Das Standardprofil legt jeder Launcher an. Solange nichts darin liegt, darf das vom Rechner seinen Platz haben.
fn unbenutzt(ziel: &Datenordner, p: &Profil) -> bool {
    let o = ziel.eigener(p);
    o.is_ok_and(|o| fs::read_dir(o).map_or(true, |mut l| l.next().is_none()))
}

/// Ohne alles, was auf diesen Rechner zeigt. `true`: Java-Argumente fielen weg.
fn fuer_den_stick(mut p: Profil) -> (Profil, bool) {
    p.game_folder = Spielordner::Eigener;
    p.settings.use_custom_java_path = false;
    p.settings.java_path = None;
    for bild in [&mut p.banner, &mut p.background] {
        let bleibt = |b: &salami_daten::modell::Bild| {
            !matches!(
                b.source,
                Bildquelle::AbsolutePath { .. } | Bildquelle::RelativePath { .. }
            )
        };
        *bild = bild.take().filter(bleibt);
    }
    let gekuerzt = !profil_risiken(&p).is_empty();
    if gekuerzt {
        p.settings.custom_jvm_args = None;
        p.settings.extra_game_args.clear();
    }
    (p, gekuerzt)
}

fn einsetzen(dort: &Daten, b: Bauplan) -> Ergebnis<()> {
    let von = dort.ordner.profile.join(&b.zwischen);
    let p = if b.profil.id == STANDARDPROFIL {
        dort.standardprofil()?;
        let neu = b.profil;
        let p = dort.aendern(STANDARDPROFIL, None, |p| *p = neu)?;
        dort.inhalte_aendern(p.id, |l| *l = b.inhalte)?;
        p
    } else {
        dort.anlegen(b.profil, &b.inhalte, None)?
    };
    let ziel = dort.ordner.eigener(&p)?;
    if let Some(o) = ziel.parent() {
        fs::create_dir_all(o).map_err(|e| Fehler::datei(o, e))?;
    }
    // Der Platzhalter ist leer; liegt doch etwas darin, schlägt das hier fehl und nichts geht verloren.
    let tausch = match fs::remove_dir(&ziel) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
        _ => fs::rename(&von, &ziel),
    };
    tausch.map_err(|e| {
        let _ = fs::create_dir(&ziel);
        Fehler::datei(&ziel, e)
    })
}

fn einstellungen_mitgeben(q: &Quelle, daten: &Path) -> Ergebnis<()> {
    let mut e = Einstellungsdatei::neu(&q.daten.ordner.wurzel, None)
        .laden()?
        .werte;
    e.hooks = Default::default();
    e.custom_game_directory = None;
    e.last_played_profile = None;
    // Auch die Felder neuerer Teile, etwa der Ordner für Clips
    e.weitere.retain(|_, w| ohne_pfade(w));
    if !e.risiken().is_empty() {
        e.global_custom_jvm_args = None;
    }
    Einstellungsdatei::neu(daten, None).aendern(None, |alt| *alt = e)?;
    Ok(())
}

/// Wirft Pfade auf diesen Rechner heraus. `false`: Der Wert ist selbst einer.
fn ohne_pfade(w: &mut serde_json::Value) -> bool {
    match w {
        serde_json::Value::String(t) => !Path::new(t).is_absolute(),
        serde_json::Value::Object(o) => {
            o.retain(|_, w| ohne_pfade(w));
            true
        }
        _ => true,
    }
}

#[test]
fn pfade_bleiben_auf_dem_rechner() {
    let mut w = serde_json::json!({"output_dir": std::env::temp_dir(), "fps": 60, "taste": "F8"});
    assert!(ohne_pfade(&mut w));
    assert_eq!(w, serde_json::json!({"fps": 60, "taste": "F8"}));
}
