//! Kopieren in einen Zwischenordner, Mods zuordnen, dann in einem Schritt zum Profil machen.

use crate::herkunft::{angaben, eintrag, Angabe};
use crate::umfang::{Ausgelassen, Bereich, Grund, Posten, Umfang};
use crate::vorschau::{kennung, laeuft, MERKMAL, RESERVE};
use crate::{Ergebnis, Fehler, Instanz, Laderangabe};
use salami_core::datei::{self, sha512_datei, Pruefsumme};
use salami_core::system::freier_platz;
use salami_core::{Abbruch, Fehler as Kern};
use salami_daten::modell::{Inhalt, InhaltArt, Lader, Profil};
use salami_daten::Daten;
use salami_inhalte::metadaten::mod_lesen;
use salami_inhalte::plattform::{Plattform, Spur, Version};
use salami_inhalte::Dienste;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tempfile::TempDir;

const AUS: &str = ".disabled";

pub type Melder = Arc<dyn Fn(Fortschritt) + Send + Sync>;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Schritt {
    Kopieren,
    /// Prüfsummen der Mods bilden und bei den Plattformen nachfragen
    Zuordnen,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct Fortschritt {
    pub schritt: Schritt,
    pub dateien: usize,
    pub dateien_gesamt: usize,
    pub bytes: u64,
    pub bytes_gesamt: u64,
}

#[derive(Clone, Debug, Default, Deserialize)]
pub struct Auswahl {
    pub bereiche: Vec<Bereich>,
    /// Sonst der Name der Instanz
    pub name: Option<String>,
    /// Ersetzt die Angabe der Instanz; nötig, wenn sie fehlt. Ebenso `lader`.
    pub minecraft: Option<String>,
    pub lader: Option<Lader>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Import {
    pub profil: Profil,
    /// Als Mod oder Paket einer Plattform eingetragen
    pub zugeordnet: usize,
    /// Dateien, die niemand kennt; sie liegen wie bisher im Ordner.
    pub lokal: usize,
    /// Hier ließ sich nicht nachfragen; dann galten nur die Angaben des alten Launchers.
    pub unerreichbar: Vec<Plattform>,
    pub ausgelassen: Vec<Ausgelassen>,
}

struct Kandidat {
    pfad: PathBuf,
    /// Ohne die Endung für „aus“
    name: String,
    an: bool,
    art: InhaltArt,
    spur: Spur,
    sha512: String,
}

/// Bricht der Vorgang ab, bleibt kein Profil und kein halber Ordner zurück.
pub async fn importieren(
    daten: &Arc<Daten>,
    dienste: &Dienste,
    instanz: &Instanz,
    auswahl: &Auswahl,
    melder: Melder,
    abbruch: &Abbruch,
) -> Ergebnis<Import> {
    let profil = profil(instanz, auswahl)?;
    let (i, bereiche) = (instanz.clone(), auswahl.bereiche.clone());
    let (d, a, m) = (daten.clone(), abbruch.clone(), melder.clone());
    let (bau, ausgelassen, kandidaten, angaben) = im_hintergrund(move || {
        let (bau, ausgelassen) = kopieren(&d.ordner.profile, &i, &bereiche, &m, &a)?;
        let kandidaten = kandidaten(bau.path(), &m, &a)?;
        let angaben = if kandidaten.is_empty() {
            vec![]
        } else {
            angaben(&i)
        };
        Ok((bau, ausgelassen, kandidaten, angaben))
    })
    .await?;

    let spuren: Vec<Spur> = kandidaten.iter().map(|k| k.spur.clone()).collect();
    let erkannt = abbruch
        .run_until_cancelled(dienste.erkennen(&spuren))
        .await
        .ok_or(Kern::Abgebrochen)?;
    let unerreichbar = erkannt.fehler.iter().map(|(p, _)| *p).collect();

    let (d, a, dienste) = (daten.clone(), abbruch.clone(), dienste.clone());
    im_hintergrund(move || {
        let gesamt = kandidaten.len();
        let spielordner = bau.path().join("profil");
        let mut inhalte = vec![];
        for (k, v) in kandidaten.iter().zip(&erkannt.versionen) {
            if a.is_cancelled() {
                return Err(Kern::Abgebrochen.into());
            }
            let Some(i) = inhalt(k, v.as_ref(), &angaben, &profil) else {
                continue;
            };
            if ablegen(&dienste, &i, k, &spielordner)? {
                inhalte.push(i);
            }
        }
        let profil = einsetzen(&d, profil, &inhalte, bau)?;
        Ok(Import {
            profil,
            zugeordnet: inhalte.len(),
            lokal: gesamt - inhalte.len(),
            unerreichbar,
            ausgelassen,
        })
    })
    .await
}

async fn im_hintergrund<T: Send + 'static>(
    arbeit: impl FnOnce() -> Ergebnis<T> + Send + 'static,
) -> Ergebnis<T> {
    let faden = tokio::task::spawn_blocking(arbeit);
    faden.await.map_err(|e| Kern::Start {
        grund: e.to_string().into(),
    })?
}

fn profil(i: &Instanz, a: &Auswahl) -> Ergebnis<Profil> {
    let minecraft = a.minecraft.as_ref().or(i.minecraft.as_ref());
    let minecraft = minecraft.ok_or(Fehler::VersionUnbekannt)?;
    let (lader, version) = match (a.lader, &i.lader) {
        (Some(gewaehlt), Laderangabe::Bekannt { lader, version }) if gewaehlt == *lader => {
            (gewaehlt, version.clone())
        }
        (Some(gewaehlt), _) => (gewaehlt, None),
        (None, Laderangabe::Bekannt { lader, version }) => (*lader, version.clone()),
        (None, Laderangabe::Unbekannt { name }) => {
            return Err(Fehler::LaderUnbekannt { name: name.clone() })
        }
    };
    let mut p = Profil::neu(a.name.as_ref().unwrap_or(&i.name), minecraft, lader);
    // Die feste Version des Laders gehört zur Minecraft-Version der Instanz.
    p.loader_version = version.filter(|_| i.minecraft.as_ref() == Some(minecraft));
    p.settings.memory = i.speicher;
    p.weitere.insert(MERKMAL.into(), kennung(&i.ordner).into());
    Ok(p)
}

struct Zaehler<'a> {
    stand: Fortschritt,
    melder: &'a Melder,
    zuletzt: Instant,
}

impl<'a> Zaehler<'a> {
    fn neu(schritt: Schritt, dateien: usize, bytes: u64, melder: &'a Melder) -> Self {
        let stand = Fortschritt {
            schritt,
            dateien: 0,
            dateien_gesamt: dateien,
            bytes: 0,
            bytes_gesamt: bytes,
        };
        melder(stand);
        Self {
            stand,
            melder,
            zuletzt: Instant::now(),
        }
    }

    fn dazu(&mut self, dateien: usize, bytes: u64) {
        self.stand.dateien += dateien;
        self.stand.bytes += bytes;
        let fertig = self.stand.dateien == self.stand.dateien_gesamt;
        if fertig || self.zuletzt.elapsed() > Duration::from_millis(100) {
            self.zuletzt = Instant::now();
            (self.melder)(self.stand);
        }
    }
}

fn kopieren(
    profile: &Path,
    i: &Instanz,
    bereiche: &[Bereich],
    melder: &Melder,
    abbruch: &Abbruch,
) -> Ergebnis<(TempDir, Vec<Ausgelassen>)> {
    let mut u = Umfang::lesen(i, abbruch)?;
    u.posten.retain(|p| bereiche.contains(&p.bereich));
    // Erst prüfen, wenn es losgeht: Seit der Vorschau kann das Spiel gestartet sein.
    if laeuft(&i.spielordner) {
        return Err(Fehler::Laeuft);
    }
    fs::create_dir_all(profile).map_err(|e| Fehler::datei(profile, e))?;
    let noetig = u.posten.iter().filter_map(|p| p.bytes).sum::<u64>();
    if let Some(frei) = freier_platz(profile).filter(|f| *f < noetig + RESERVE) {
        return Err(Kern::Speicherplatz {
            noetig: noetig + RESERVE,
            frei,
        }
        .into());
    }
    // Reste mit diesem Anfang räumt `Daten::aufraeumen` nach einem Absturz weg.
    let bau = tempfile::Builder::new()
        .prefix(".neu-")
        .tempdir_in(profile)
        .map_err(|e| Fehler::datei(profile, e))?;
    let spielordner = bau.path().join("profil");
    fs::create_dir(&spielordner).map_err(|e| Fehler::datei(&spielordner, e))?;
    let dateien = u.posten.iter().filter(|p| p.bytes.is_some()).count();
    let mut zaehler = Zaehler::neu(Schritt::Kopieren, dateien, noetig, melder);
    for p in &u.posten {
        if abbruch.is_cancelled() {
            return Err(Kern::Abgebrochen.into());
        }
        let ziel = spielordner.join(&p.nach);
        let anlegen = |o: &Path| fs::create_dir_all(o).map_err(|e| Fehler::datei(o, e));
        if p.bytes.is_none() {
            anlegen(&ziel)?;
            continue;
        }
        if let Some(o) = ziel.parent() {
            anlegen(o)?;
        }
        if let Err(grund) = datei_kopieren(p, &ziel, &mut zaehler, abbruch)? {
            u.ausgelassen.push(Ausgelassen {
                pfad: p.von.clone(),
                grund,
            });
        }
        zaehler.dazu(1, 0);
    }
    Ok((bau, u.ausgelassen))
}

/// Unlesbares wird ausgelassen, ein Fehler am Ziel bricht ab.
fn datei_kopieren(
    p: &Posten,
    ziel: &Path,
    zaehler: &mut Zaehler,
    abbruch: &Abbruch,
) -> Ergebnis<Result<(), Grund>> {
    let am_ziel = |e: std::io::Error| match e.kind() {
        ErrorKind::StorageFull => Fehler::Kern(Kern::Speicherplatz {
            noetig: p.bytes.unwrap_or(0),
            frei: freier_platz(ziel).unwrap_or(0),
        }),
        _ => Fehler::datei(ziel, e),
    };
    let Ok(mut von) = File::open(&p.von) else {
        return Ok(Err(Grund::NichtLesbar));
    };
    let mut nach = match File::create_new(ziel) {
        Err(e) if e.kind() == ErrorKind::AlreadyExists => return Ok(Err(Grund::Doppelt)),
        r => r.map_err(am_ziel)?,
    };
    let mut puffer = vec![0; 1 << 20];
    loop {
        if abbruch.is_cancelled() {
            return Err(Kern::Abgebrochen.into());
        }
        let n = match von.read(&mut puffer) {
            Ok(0) => break,
            Ok(n) => n,
            Err(e) if e.kind() == ErrorKind::Interrupted => continue,
            Err(_) => {
                drop(nach);
                fs::remove_file(ziel).map_err(|e| Fehler::datei(ziel, e))?;
                return Ok(Err(Grund::NichtLesbar));
            }
        };
        nach.write_all(&puffer[..n]).map_err(am_ziel)?;
        zaehler.dazu(0, n as u64);
    }
    // Screenshots und Welten werden nach dem Datum sortiert.
    if let Ok(zeit) = von.metadata().and_then(|m| m.modified()) {
        let _ = nach.set_modified(zeit);
    }
    Ok(Ok(()))
}

/// Mods und gepackte Pakete, die eine Plattform kennen könnte.
fn kandidaten(bau: &Path, melder: &Melder, abbruch: &Abbruch) -> Ergebnis<Vec<Kandidat>> {
    let mut l = vec![];
    for (ordner, art, endung) in [
        ("mods", InhaltArt::Mod, ".jar"),
        ("resourcepacks", InhaltArt::Ressourcenpaket, ".zip"),
        ("shaderpacks", InhaltArt::Shader, ".zip"),
        ("datapacks", InhaltArt::Datenpaket, ".zip"),
    ] {
        let dateien = fs::read_dir(bau.join("profil").join(ordner));
        for e in dateien.into_iter().flatten().flatten() {
            let Ok(ganz) = e.file_name().into_string() else {
                continue;
            };
            let name = ganz.strip_suffix(AUS).unwrap_or(&ganz);
            if e.path().is_file() && name.ends_with(endung) {
                l.push((e.path(), name.to_owned(), name == ganz, art));
            }
        }
    }
    l.sort_by(|a, b| a.0.cmp(&b.0));
    let mut zaehler = Zaehler::neu(Schritt::Zuordnen, l.len(), 0, melder);
    let mut raus = vec![];
    for (pfad, name, an, art) in l {
        if abbruch.is_cancelled() {
            return Err(Kern::Abgebrochen.into());
        }
        raus.push(Kandidat {
            spur: Spur::von_datei(&pfad).map_err(|e| Fehler::datei(&pfad, e))?,
            sha512: sha512_datei(&pfad)?,
            pfad,
            name,
            an,
            art,
        });
        zaehler.dazu(1, 0);
    }
    Ok(raus)
}

fn inhalt(
    k: &Kandidat,
    erkannt: Option<&Version>,
    angaben: &[Angabe],
    p: &Profil,
) -> Option<Inhalt> {
    let aus_mod = match k.art {
        InhaltArt::Mod => mod_lesen(&k.pfad).unwrap_or_default(),
        _ => vec![],
    };
    // Eine Datei kann für mehrere Lader Angaben haben.
    let aus_mod = aus_mod
        .iter()
        .find(|m| m.lader == p.loader)
        .or(aus_mod.first());
    let titel = aus_mod.map(|m| m.name.clone());
    let alt = eintrag(angaben, k.art, &k.name, &k.spur, &k.sha512);
    let mut i = match erkannt {
        Some(v) => {
            let alter_titel = alt.and_then(|i| i.display_name);
            let titel = titel.or(alter_titel).unwrap_or_else(|| k.name.clone());
            let mut i = v.inhalt(k.art, &titel).ok()?;
            if v.lader.contains(&p.loader) {
                i.loader = Some(p.loader);
            }
            // Der Spieler benutzt sie so; der Launcher soll sie nicht aussortieren.
            if !i.game_versions.contains(&p.game_version) {
                i.force_include_versions = vec![p.game_version.clone()];
            }
            i
        }
        None => {
            let mut i = alt?;
            let titel = i.display_name.take().or(titel);
            i.display_name = titel.or_else(|| Some(k.name.clone()));
            i.version = aus_mod.map(|m| m.version.clone()).filter(|v| !v.is_empty());
            i
        }
    };
    i.enabled = k.an;
    // `options.txt` nennt Pakete mit dem Namen, den sie hier haben.
    i.file_name = (i.dateiname() != Some(&k.name)).then(|| k.name.clone());
    Some(i)
}

/// Bringt eine Mod in den gemeinsamen Zwischenspeicher, wo der Launcher sie erwartet; Pakete liegen schon richtig.
/// `false`: Der Dateiname taugt dafür nicht, die Datei bleibt lokal.
fn ablegen(dienste: &Dienste, i: &Inhalt, k: &Kandidat, spielordner: &Path) -> Ergebnis<bool> {
    let Ok(Some(ziel)) = dienste.pfad(i, spielordner) else {
        return Ok(false);
    };
    if k.art != InhaltArt::Mod {
        return Ok(ziel == k.pfad);
    }
    let summe = Pruefsumme::Sha1(k.spur.sha1.clone());
    if !datei::stimmt(&ziel, None, Some(&summe), true) {
        datei::kopieren(&k.pfad, &ziel)?;
    }
    fs::remove_file(&k.pfad).map_err(|e| Fehler::datei(&k.pfad, e))?;
    Ok(true)
}

/// Legt das Profil an und schiebt den fertigen Ordner an seinen Platz.
fn einsetzen(daten: &Daten, p: Profil, inhalte: &[Inhalt], bau: TempDir) -> Ergebnis<Profil> {
    let p = daten.anlegen(p, inhalte, None)?;
    let verschieben = || -> Ergebnis<()> {
        let ziel = daten.ordner.eigener(&p)?;
        // Windows benennt nicht über einen vorhandenen Ordner um.
        fs::remove_dir(&ziel).map_err(|e| Fehler::datei(&ziel, e))?;
        umbenennen(&bau.path().join("profil"), &ziel)
    };
    if let Err(e) = verschieben() {
        if let Ok(weg) = daten.loeschen(p.id) {
            let _ = daten.endgueltig_loeschen(&weg.name);
        }
        return Err(e);
    }
    Ok(p)
}

/// Virenscanner halten frisch kopierte Dateien unter Windows kurz fest.
fn umbenennen(von: &Path, nach: &Path) -> Ergebnis<()> {
    let mut versuch = 0;
    loop {
        match fs::rename(von, nach) {
            Err(e) if e.kind() == ErrorKind::PermissionDenied && versuch < 6 => {
                versuch += 1;
                std::thread::sleep(Duration::from_millis(100 << versuch));
            }
            r => return r.map_err(|e| Fehler::datei(von, e)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auswahl_aus_der_oberflaeche() {
        let a: Auswahl =
            serde_json::from_str(r#"{"bereiche":["welten"],"lader":"fabric"}"#).unwrap();
        assert_eq!((a.bereiche, a.name), (vec![Bereich::Welten], None));
        assert!(serde_json::from_str::<Auswahl>(r#"{"bereiche":["/etc"]}"#).is_err());
    }
}
