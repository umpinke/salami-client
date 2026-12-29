//! Die Clips auf der Platte. Die Oberfläche kennt nur Kennungen, nie Pfade; welcher Clip gemeint ist, ergibt sich
//! daraus, was gerade im Ordner liegt.

use crate::angaben::{self, klein_lesen, Angaben, Streifen, Video, TEIL};
use crate::fehler::{Ergebnis, Fehler};
use crate::film;
use crate::mp4::{self, Art, Film};
use crate::sichern::frei;
use crate::vorschau;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{self, BufReader, BufWriter, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const VIDEOS: [&str; 4] = ["mp4", "webm", "mkv", "mov"];
const BILDER: [&str; 4] = ["jpg", "jpeg", "png", "webp"];
const NAMENSLAENGE: usize = 100;

pub struct Bibliothek {
    /// Dorthin kommen neue Clips.
    pub ordner: PathBuf,
    /// Weiterer Ordner zum Anzeigen: Nach einem Umzug liegen die alten Clips noch am alten Ort.
    pub weiterer: Option<PathBuf>,
    pub angaben: PathBuf,
    pub papierkorb: PathBuf,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Clip {
    pub id: String,
    pub name: String,
    pub groesse: u64,
    /// Millisekunden seit 1970
    pub zeit: u64,
    pub sekunden: Option<f64>,
    pub breite: Option<u32>,
    pub hoehe: Option<u32>,
    pub bilder: Option<f64>,
    pub spiel: Option<String>,
    pub favorit: bool,
    /// Vom Launcher aufgenommen. Nur solche löscht die Speichergrenze.
    pub eigen: bool,
    pub titelbild: bool,
    pub streifen: Option<Streifen>,
    #[serde(skip)]
    pub spieler: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Einzelheiten {
    pub sekunden: f64,
    /// Sekunden, an denen ein Schnitt beginnen kann. Leer: nicht zu schneiden
    pub schnittstellen: Vec<f64>,
    pub ton: Vec<Tonzeile>,
    pub pegelschritt: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Tonzeile {
    /// `mix`, `game` oder der Name aus der Datei
    pub name: String,
    /// 0 bis 1
    pub pegel: Vec<f32>,
}

/// Ein gelöschter Clip, für „Rückgängig“: jede Datei mit ihrem alten Platz und dem im Papierkorb, das Video zuerst
#[derive(Clone, Debug)]
pub struct Geloescht(Vec<(PathBuf, PathBuf)>);

struct Fund {
    pfad: PathBuf,
    id: String,
    groesse: u64,
    zeit: SystemTime,
}

fn kennung(pfad: &Path) -> String {
    let h = Sha256::digest(pfad.as_os_str().as_encoded_bytes());
    h.iter().take(8).map(|b| format!("{b:02x}")).collect()
}

fn endung(p: &Path) -> String {
    let e = p.extension().unwrap_or_default().to_string_lossy();
    e.to_ascii_lowercase()
}

fn stamm(p: &Path) -> String {
    p.file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

fn millis(t: SystemTime) -> u64 {
    t.duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

impl Bibliothek {
    fn ordner(&self) -> impl Iterator<Item = &PathBuf> {
        let weiterer = self.weiterer.iter().filter(|w| **w != self.ordner);
        std::iter::once(&self.ordner).chain(weiterer)
    }

    fn funde(&self) -> Ergebnis<Vec<Fund>> {
        let mut raus = vec![];
        for o in self.ordner() {
            let eintraege = match fs::read_dir(o) {
                Ok(e) => e,
                Err(e) if e.kind() == io::ErrorKind::NotFound => continue,
                Err(e) => return Err(Fehler::datei(o, e)),
            };
            for e in eintraege.flatten() {
                let pfad = e.path();
                let verdeckt = e.file_name().as_encoded_bytes().starts_with(b".");
                // Verknüpfungen zählen nicht: Löschen und Umbenennen träfen etwas anderes, als man sieht.
                let Some(m) = e.metadata().ok().filter(fs::Metadata::is_file) else {
                    continue;
                };
                if !verdeckt && VIDEOS.contains(&endung(&pfad).as_str()) {
                    raus.push(Fund {
                        id: kennung(&pfad),
                        groesse: m.len(),
                        zeit: m.modified().unwrap_or(UNIX_EPOCH),
                        pfad,
                    });
                }
            }
        }
        Ok(raus)
    }

    /// Neueste zuerst
    pub fn liste(&self) -> Ergebnis<Vec<Clip>> {
        let mut funde = self.funde()?;
        funde.sort_by(|a, b| b.zeit.cmp(&a.zeit).then_with(|| a.pfad.cmp(&b.pfad)));
        let nebenan = Nebenan::lesen(&self.angaben);
        Ok(funde.iter().map(|f| self.clip(f, &nebenan)).collect())
    }

    /// Nur selbst aufgenommene MP4-Clips, mit Pfad. Was sonst im Ordner liegt, geht die Handy-App nichts an.
    pub fn eigene(&self) -> Ergebnis<Vec<(PathBuf, Clip)>> {
        let nebenan = Nebenan::lesen(&self.angaben);
        let alle = self
            .funde()?
            .into_iter()
            .filter(|f| endung(&f.pfad) == "mp4");
        let mit = alle.map(|f| (f.pfad.clone(), self.clip(&f, &nebenan)));
        Ok(mit.filter(|(_, c)| c.eigen).collect())
    }

    fn clip(&self, f: &Fund, nebenan: &Nebenan) -> Clip {
        let d = self.dazu(nebenan, f);
        let mut a = d.angaben.clone().unwrap_or_default();
        if a.duration_seconds <= 0.0 {
            aus_der_datei(&f.pfad, &mut a);
        }
        let etwas = |z: u32| (z > 0).then_some(z);
        Clip {
            id: f.id.clone(),
            name: stamm(&f.pfad),
            groesse: f.groesse,
            zeit: millis(f.zeit),
            sekunden: (a.duration_seconds > 0.0).then_some(a.duration_seconds),
            breite: etwas(a.width),
            hoehe: etwas(a.height),
            bilder: (a.fps > 0.0).then_some(a.fps),
            spiel: a.game,
            favorit: a.favourite,
            eigen: d.eigen,
            titelbild: d.titelbild().is_some(),
            streifen: a.strip.filter(|_| d.streifen().is_some()),
            spieler: a.player,
        }
    }

    /// Dateien heißen wie das Video, mit oder ohne dessen Endung. Der Name allein reicht aber nicht: Daneben kann ein
    /// anderes Video desselben Namens liegen, mit anderer Endung oder im anderen Ordner.
    fn dazu<'a>(&self, nebenan: &'a Nebenan, f: &Fund) -> Dazu<'a> {
        let mut d = Dazu {
            nebenan,
            namen: vec![],
            angaben: None,
            eigen: false,
        };
        let s = stamm(&f.pfad);
        let ganz = f.pfad.file_name().unwrap_or_default().to_string_lossy();
        for (name, video, rest) in [
            (s.clone(), format!("{s}.mp4"), String::new()),
            (
                ganz.clone().into(),
                ganz.into(),
                format!(".{}", endung(&f.pfad)),
            ),
        ] {
            if let Some(a) = nebenan.angaben(&name) {
                let eindeutig = match &a.file {
                    Some(v) if v.ist(&f.pfad, f.groesse, &self.angaben) => true,
                    Some(_) => continue,
                    // Alte Angaben nennen kein Video. Gibt es mehrere, kommt keines sicher von uns.
                    None => {
                        let alle = self.ordner().map(|o| o.join(&video));
                        let alle: Vec<_> = alle.filter(|p| p.is_file()).collect();
                        if alle.first().is_some_and(|p| *p != f.pfad) {
                            continue;
                        }
                        alle.len() < 2
                    }
                };
                if d.angaben.is_none() {
                    d.eigen =
                        eindeutig && endung(&f.pfad) == "mp4" && !a.weitere.contains_key(FREMD);
                    d.angaben = Some(a);
                }
            }
            d.namen.push((name, rest));
        }
        d
    }

    /// Hält fest, zu welchem Video die Angaben gehören.
    fn festhalten(&self, a: &mut Angaben, eigen: bool, pfad: &Path, groesse: u64) {
        a.file = Some(Video::neu(pfad, groesse, &self.angaben));
        // Fremdes löscht die Speichergrenze nie, und es geht nie zur Handy-App.
        if !eigen {
            a.weitere.insert(FREMD.into(), true.into());
        }
    }

    fn fund(&self, id: &str) -> Ergebnis<Fund> {
        let mut alle = self.funde()?.into_iter();
        alle.find(|f| f.id == id).ok_or(Fehler::GibtEsNicht)
    }

    fn einer(&self, pfad: &Path) -> Ergebnis<Clip> {
        let id = kennung(pfad);
        Ok(self.clip(&self.fund(&id)?, &Nebenan::lesen(&self.angaben)))
    }

    pub fn finden(&self, id: &str) -> Ergebnis<PathBuf> {
        Ok(self.fund(id)?.pfad)
    }

    pub fn titelbild(&self, id: &str) -> Ergebnis<PathBuf> {
        let nebenan = Nebenan::lesen(&self.angaben);
        let d = self.dazu(&nebenan, &self.fund(id)?);
        d.titelbild().ok_or(Fehler::GibtEsNicht)
    }

    /// Vorschaubild für einen Clip, der keins hat, etwa aus einem anderen Programm. Ein vorhandenes bleibt.
    pub fn titelbild_nachreichen(&self, id: &str, jpeg: &[u8]) -> Ergebnis<Clip> {
        let f = self.fund(id)?;
        let nebenan = Nebenan::lesen(&self.angaben);
        let d = self.dazu(&nebenan, &f);
        if d.titelbild().is_some() {
            return self.einer(&f.pfad);
        }
        // Mit Endung, damit es nicht auch bei einem gleichnamigen Video anderer Art erscheint
        let ganz = f.pfad.file_name().unwrap_or_default().to_string_lossy();
        let doppelt = self.ordner().filter(|o| o.join(&*ganz).is_file()).count() > 1;
        if doppelt || !d.namen.iter().any(|(n, _)| *n == ganz) {
            return Err(Fehler::NameBelegt);
        }
        let bild = vorschau::nachgereicht(jpeg).ok_or(Fehler::Unlesbar)?;
        angaben::datei_schreiben(&self.angaben.join(format!("{ganz}.jpg")), &bild)?;
        self.einer(&f.pfad)
    }

    pub fn streifen(&self, id: &str) -> Ergebnis<PathBuf> {
        let nebenan = Nebenan::lesen(&self.angaben);
        let d = self.dazu(&nebenan, &self.fund(id)?);
        d.streifen().ok_or(Fehler::GibtEsNicht)
    }

    pub fn einzelheiten(&self, id: &str) -> Ergebnis<Einzelheiten> {
        let f = self.fund(id)?;
        let a = self.dazu(&Nebenan::lesen(&self.angaben), &f).angaben;
        let a = a.unwrap_or_default();
        let film = film_lesen(&f.pfad)?;
        let namen = film
            .iter()
            .flat_map(|f| &f.spuren)
            .filter(|s| s.art == Art::Ton);
        let ton = namen.enumerate().map(|(i, s)| match a.audio_tracks.get(i) {
            Some(t) => Tonzeile {
                name: t.label.clone(),
                pegel: gestreckt(&t.peaks),
            },
            None => Tonzeile {
                name: s.name.clone(),
                pegel: vec![],
            },
        });
        Ok(Einzelheiten {
            sekunden: film.as_ref().map_or(a.duration_seconds, Film::dauer),
            ton: ton.collect(),
            schnittstellen: film.as_ref().map(film::schnittstellen).unwrap_or_default(),
            pegelschritt: f64::from(a.peak_step_ms) / 1000.0,
        })
    }

    pub fn umbenennen(&self, id: &str, name: &str) -> Ergebnis<Clip> {
        let f = self.fund(id)?;
        let alt = &f.pfad;
        let name = gueltiger_name(name)?;
        if name == stamm(alt) {
            return self.einer(alt);
        }
        let neu = alt.with_file_name(format!("{name}.{}", endung(alt)));
        // Nur Groß- und Kleinschreibung geändert: Auf Windows ist das dieselbe Datei.
        let selbst = name.to_lowercase() == stamm(alt).to_lowercase();
        if !selbst && (neu.exists() || self.vergeben(&name)) {
            return Err(Fehler::NameBelegt);
        }
        let nebenan = Nebenan::lesen(&self.angaben);
        let d = self.dazu(&nebenan, &f);
        fs::rename(alt, &neu).map_err(|e| Fehler::datei(alt, e))?;
        for (pfad, rest) in d.alle() {
            let ziel = self.angaben.join(format!("{name}{rest}"));
            if let Err(e) = fs::rename(&pfad, ziel) {
                log::warn!("{}: {e}", pfad.display());
            }
        }
        if let Some(mut a) = d.angaben {
            self.festhalten(&mut a, d.eigen, &neu, f.groesse);
            // Der Clip heißt schon neu. Ohne die Angaben gilt er als fremd und bleibt damit liegen.
            if let Err(e) =
                angaben::schreiben(&self.angaben.join(format!("{name}.salami.json")), &a)
            {
                log::warn!("Angaben zu {name}: {e}");
            }
        }
        self.einer(&neu)
    }

    /// Angaben mit diesem Namen gehören schon einem anderen Clip, vielleicht im anderen Ordner.
    fn vergeben(&self, name: &str) -> bool {
        let gleich = |p: &Path| stamm(p).to_lowercase() == name.to_lowercase();
        self.funde()
            .is_ok_and(|f| f.iter().any(|f| gleich(&f.pfad)))
            || self.angaben.join(format!("{name}.salami.json")).exists()
    }

    pub fn favorit(&self, id: &str, an: bool) -> Ergebnis<Clip> {
        let f = self.fund(id)?;
        let nebenan = Nebenan::lesen(&self.angaben);
        let d = self.dazu(&nebenan, &f);
        // Die Angaben eines anderen Videos nie überschreiben
        let (name, _) = d.namen.first().ok_or(Fehler::NameBelegt)?;
        let ziel = self.angaben.join(format!("{name}.salami.json"));
        let mut a = d.angaben.clone().unwrap_or_else(|| {
            let mut a = Angaben::default();
            aus_der_datei(&f.pfad, &mut a);
            a
        });
        self.festhalten(&mut a, d.eigen, &f.pfad, f.groesse);
        a.favourite = an;
        angaben::schreiben(&ziel, &a)?;
        self.einer(&f.pfad)
    }

    /// In den Papierkorb des Launchers, samt Angaben und Vorschaubild
    pub fn loeschen(&self, id: &str) -> Ergebnis<Geloescht> {
        let f = self.fund(id)?;
        let nebenan = Nebenan::lesen(&self.angaben);
        let nebenan = self.dazu(&nebenan, &f).alle();
        let pfad = f.pfad;
        fs::create_dir_all(&self.papierkorb).map_err(|e| Fehler::datei(&self.papierkorb, e))?;
        let vorn = chrono::Utc::now().format("%Y%m%d-%H%M%S-%3f").to_string();
        let ziel = |p: &Path| {
            let name = p.file_name().unwrap_or_default().to_string_lossy();
            self.papierkorb.join(format!("{vorn}-{name}"))
        };
        verschieben(&pfad, &ziel(&pfad))?;
        let mut weg = vec![(pfad.clone(), ziel(&pfad))];
        for (p, _) in nebenan {
            match verschieben(&p, &ziel(&p)) {
                Ok(()) => weg.push((p.clone(), ziel(&p))),
                Err(e) => log::warn!("{}: {e}", p.display()),
            }
        }
        Ok(Geloescht(weg))
    }

    /// Macht [`Self::loeschen`] rückgängig. Überschreibt nichts: Ist der alte Platz belegt, bleibt alles im Papierkorb.
    pub fn zurueckholen(&self, g: &Geloescht) -> Ergebnis<Clip> {
        let (film, _) = g.0.first().ok_or(Fehler::GibtEsNicht)?;
        if !g.0[0].1.exists() {
            return Err(Fehler::GibtEsNicht);
        }
        if g.0.iter().any(|(alt, _)| alt.exists()) {
            return Err(Fehler::NameBelegt);
        }
        // Angaben und Bild zuerst: Taucht der Film auf, gehören sie schon dazu.
        for (alt, korb) in g.0.iter().skip(1) {
            if let Err(e) = verschieben(korb, alt) {
                log::warn!("{}: {e}", alt.display());
            }
        }
        if let Some(o) = film.parent() {
            fs::create_dir_all(o).map_err(|e| Fehler::datei(o, e))?;
        }
        verschieben(&g.0[0].1, film)?;
        self.einer(film)
    }

    /// Schneidet einen neuen Clip heraus; der alte bleibt. `ton`: Nummern der Tonspuren, die bleiben.
    pub fn schneiden(
        &self,
        id: &str,
        ab: f64,
        bis: f64,
        ton: &[usize],
        weiter: &dyn Fn() -> bool,
    ) -> Ergebnis<Clip> {
        let f = self.fund(id)?;
        let pfad = &f.pfad;
        let film = film_lesen(pfad)?.ok_or(Fehler::Unlesbar)?;
        if bis.min(film.dauer()) - ab < 0.999 {
            return Err(Fehler::ZuKurz);
        }
        let teil = film::schneiden(&film, ab, bis, ton).ok_or(Fehler::Unlesbar)?;
        let ab = film::schnittstellen(&film)
            .into_iter()
            .rfind(|t| *t <= ab + 0.001);
        let ab = ab.unwrap_or(0.0);
        let bytes: u64 = teil
            .spuren
            .iter()
            .flat_map(|s| &s.proben)
            .map(|p| u64::from(p.groesse))
            .sum();
        fs::create_dir_all(&self.ordner).map_err(|e| Fehler::datei(&self.ordner, e))?;
        if frei(&self.ordner).is_some_and(|f| f < bytes + 100_000_000) {
            return Err(Fehler::PlatteVoll);
        }
        let mut name = String::new();
        for n in 2.. {
            name = format!("{} ({n})", stamm(pfad));
            if !self.vergeben(&name) && !self.ordner.join(format!("{name}.mp4")).exists() {
                break;
            }
        }
        let neu = self.ordner.join(format!("{name}.mp4"));
        let halb = self.ordner.join(format!("{name}.mp4{TEIL}"));
        let schreiben = || -> io::Result<()> {
            let mut quelle = File::open(pfad)?;
            let mut d = BufWriter::new(File::create(&halb)?);
            let jetzt = chrono::Utc::now().timestamp().max(0) as u64;
            mp4::schreiben(&teil, Some(&mut quelle), &mut d, jetzt, weiter)?;
            d.flush()?;
            d.get_ref().sync_all()?;
            let bytes = fs::metadata(&halb)?.len();
            self.angaben_zum_teil(&f, &teil, film.dauer(), ab, ton, (&neu, bytes));
            fs::rename(&halb, &neu)
        };
        schreiben().map_err(|e| {
            let _ = fs::remove_file(&halb);
            Fehler::datei(&neu, e)
        })?;
        self.einer(&neu)
    }

    fn angaben_zum_teil(
        &self,
        alt: &Fund,
        teil: &Film,
        ganz: f64,
        ab: f64,
        ton: &[usize],
        (neu, bytes): (&Path, u64),
    ) {
        let name = stamm(neu);
        let nebenan = Nebenan::lesen(&self.angaben);
        let d = self.dazu(&nebenan, alt);
        let mut a = d.angaben.clone().unwrap_or_default();
        let dauer = teil.bild().map_or(0.0, mp4::Spur::dauer);
        let bis = ab + dauer;
        let schritt = f64::from(a.peak_step_ms.max(1)) / 1000.0;
        let stelle = |t: f64| (t / schritt).round() as usize;
        let mut nummer = 0;
        a.audio_tracks.retain(|_| {
            nummer += 1;
            ton.contains(&(nummer - 1))
        });
        for (i, t) in a.audio_tracks.iter_mut().enumerate() {
            t.stream = i as u32;
            let von = stelle(ab).min(t.peaks.len());
            let nach = stelle(bis).clamp(von, t.peaks.len());
            t.peaks = t.peaks[von..nach].to_vec();
        }
        a.duration_seconds = (dauer * 1000.0).round() / 1000.0;
        a.favourite = false;
        self.festhalten(&mut a, d.eigen, neu, bytes);
        let titel = self.angaben.join(format!("{name}.jpg"));
        let bilder =
            a.strip.take().zip(d.streifen()).and_then(|(s, p)| {
                vorschau::ausschnitt(&klein_lesen(&p)?, s, ab / ganz, bis / ganz)
            });
        let r = match bilder {
            Some((bild, streifen, s)) => {
                a.strip = Some(s);
                let ziel = self.angaben.join(format!("{name}{STREIFEN}"));
                angaben::datei_schreiben(&titel, &bild)
                    .and_then(|()| angaben::datei_schreiben(&ziel, &streifen))
            }
            None => Ok(()),
        };
        let ziel = self.angaben.join(format!("{name}.salami.json"));
        if let Err(e) = r.and_then(|()| angaben::schreiben(&ziel, &a)) {
            log::warn!("Angaben zu {name}: {e}");
        }
    }

    pub fn belegt(&self) -> Ergebnis<u64> {
        Ok(self.funde()?.iter().map(|f| f.groesse).sum())
    }

    /// Löscht die ältesten eigenen Clips, bis alles unter die Grenze passt. Favoriten, Fremdes und `behalten` nie.
    /// Diese gehen nicht in den Papierkorb, sonst würde kein Platz frei. Liefert ihre Namen.
    pub fn grenze(&self, hoechstens: u64, behalten: Option<&Path>) -> Ergebnis<Vec<String>> {
        let mut funde = self.funde()?;
        let mut belegt: u64 = funde.iter().map(|f| f.groesse).sum();
        funde.sort_by_key(|f| f.zeit);
        let nebenan = Nebenan::lesen(&self.angaben);
        let mut weg = vec![];
        // Vorher zuordnen: Fehlt erst einer von zweien gleichen Namens, wirkte der andere wie unserer.
        let dazu: Vec<_> = funde.iter().map(|f| self.dazu(&nebenan, f)).collect();
        for (f, d) in funde.iter().zip(dazu) {
            if belegt <= hoechstens {
                break;
            }
            let favorit = d.angaben.as_ref().is_some_and(|a| a.favourite);
            if !d.eigen || favorit || behalten == Some(&*f.pfad) {
                continue;
            }
            if let Err(e) = fs::remove_file(&f.pfad) {
                log::warn!("{}: {e}", f.pfad.display());
                continue;
            }
            belegt -= f.groesse;
            for (p, _) in d.alle() {
                let _ = fs::remove_file(p);
            }
            weg.push(stamm(&f.pfad));
        }
        Ok(weg)
    }
}

const FREMD: &str = "salamiFremd";
const STREIFEN: &str = ".streifen.jpg";

/// Der Ordner mit den Angaben, einmal gelesen
struct Nebenan {
    dateien: Vec<(String, PathBuf)>,
}

impl Nebenan {
    fn lesen(ordner: &Path) -> Self {
        let eintraege = fs::read_dir(ordner).into_iter().flatten().flatten();
        let mut dateien: Vec<_> = eintraege
            .map(|e| (e.file_name().to_string_lossy().into_owned(), e.path()))
            .filter(|(n, _)| !n.ends_with(TEIL))
            .collect();
        dateien.sort();
        Self { dateien }
    }

    fn datei(&self, name: &str) -> Option<&PathBuf> {
        let i = self
            .dateien
            .binary_search_by(|(n, _)| n.as_str().cmp(name))
            .ok()?;
        Some(&self.dateien[i].1)
    }

    fn angaben(&self, name: &str) -> Option<Angaben> {
        let mut arten = [".salami.json", ".nrc.json"].into_iter();
        let p = arten.find_map(|art| self.datei(&format!("{name}{art}")))?;
        let a = klein_lesen(p).and_then(|b| serde_json::from_slice(&b).ok());
        // Eine kaputte beweist nicht, dass der Clip von uns ist.
        Some(a.unwrap_or_else(|| {
            let mut a = Angaben::default();
            a.weitere.insert(FREMD.into(), true.into());
            a
        }))
    }
}

/// Was neben einem Video liegt und wirklich zu ihm gehört
struct Dazu<'a> {
    nebenan: &'a Nebenan,
    /// So beginnen die Dateinamen; dazu, was davon beim Umbenennen bleibt
    namen: Vec<(String, String)>,
    angaben: Option<Angaben>,
    /// Vom Launcher aufgenommen; im Zweifel nicht
    eigen: bool,
}

impl Dazu<'_> {
    fn titelbild(&self) -> Option<PathBuf> {
        let mut alle = self
            .namen
            .iter()
            .flat_map(|(n, _)| BILDER.map(|e| format!("{n}.{e}")));
        alle.find_map(|n| self.nebenan.datei(&n).cloned())
    }

    fn streifen(&self) -> Option<PathBuf> {
        let mut alle = self.namen.iter().map(|(n, _)| format!("{n}{STREIFEN}"));
        alle.find_map(|n| self.nebenan.datei(&n).cloned())
    }

    /// Alles, mit dem Teil des Namens hinter dem des Videos
    fn alle(&self) -> Vec<(PathBuf, String)> {
        let mut raus = vec![];
        for (n, rest) in &self.namen {
            let enden = [".salami.json", ".nrc.json", STREIFEN].map(String::from);
            for ende in enden.into_iter().chain(BILDER.map(|e| format!(".{e}"))) {
                if let Some(p) = self.nebenan.datei(&format!("{n}{ende}")) {
                    raus.push((p.clone(), format!("{rest}{ende}")));
                }
            }
        }
        raus
    }
}

/// Alte Dateien könnten Pegel von 0 bis 100 oder 0 bis 255 enthalten; gezeigt wird immer 0 bis 1.
fn gestreckt(p: &[f32]) -> Vec<f32> {
    let hoch = p
        .iter()
        .copied()
        .filter(|x| x.is_finite())
        .fold(1.0, f32::max);
    p.iter()
        .map(|x| {
            if x.is_finite() {
                (x / hoch).max(0.0)
            } else {
                0.0
            }
        })
        .collect()
}

fn film_lesen(pfad: &Path) -> Ergebnis<Option<Film>> {
    if !matches!(endung(pfad).as_str(), "mp4" | "mov") {
        return Ok(None);
    }
    let d = File::open(pfad).map_err(|e| Fehler::datei(pfad, e))?;
    mp4::lesen(&mut BufReader::new(d)).map_err(|e| Fehler::datei(pfad, e))
}

fn aus_der_datei(pfad: &Path, a: &mut Angaben) {
    let Ok(Some(f)) = film_lesen(pfad) else {
        return;
    };
    a.duration_seconds = (f.dauer() * 1000.0).round() / 1000.0;
    let Some(b) = f.bild() else { return };
    if let Art::Bild { breite, hoehe } = b.art {
        (a.width, a.height) = (breite, hoehe);
    }
    a.fps = (b.proben.len() as f64 / b.dauer().max(0.001) * 10.0).round() / 10.0;
}

fn verschieben(von: &Path, nach: &Path) -> Ergebnis<()> {
    match fs::rename(von, nach) {
        Err(e) if e.kind() == io::ErrorKind::CrossesDevices => {
            let r = fs::copy(von, nach).and_then(|_| fs::remove_file(von));
            r.map_err(|e| {
                // Liegt das Original noch da, ist die Kopie überflüssig.
                if von.exists() {
                    let _ = fs::remove_file(nach);
                }
                Fehler::datei(von, e)
            })
        }
        r => r.map_err(|e| Fehler::datei(von, e)),
    }
}

/// Gibt den Namen ohne Leerraum am Rand zurück, wenn er auf jedem System geht.
fn gueltiger_name(name: &str) -> Ergebnis<String> {
    let n = name.trim();
    let geraet = n
        .split('.')
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_uppercase();
    let gesperrt = ["CON", "PRN", "AUX", "NUL"].contains(&geraet.as_str())
        || (geraet.len() == 4
            && (geraet.starts_with("COM") || geraet.starts_with("LPT"))
            && geraet.ends_with(|c: char| c.is_ascii_digit()));
    let schlecht = |c: char| c.is_control() || r#"<>:"/\|?*"#.contains(c);
    let gut = !n.is_empty()
        && n.chars().count() <= NAMENSLAENGE
        && n.len() <= 200
        && !n.starts_with('.')
        && !n.ends_with('.')
        && !n.contains(schlecht)
        && !gesperrt;
    match gut {
        true => Ok(n.into()),
        false => Err(Fehler::NameUngueltig),
    }
}

/// Reste eines Absturzes. Was gerade erst geschrieben wird, bleibt.
pub fn angefangenes_weg(ordner: &Path) {
    let alt = |m: fs::Metadata| {
        let alter = m.modified().ok().and_then(|t| t.elapsed().ok());
        m.is_file() && alter.is_some_and(|a| a > Duration::from_secs(120))
    };
    for e in fs::read_dir(ordner).into_iter().flatten().flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        if name.ends_with(&format!(".mp4{TEIL}")) && e.metadata().is_ok_and(alt) {
            let _ = fs::remove_file(e.path());
        }
    }
}
