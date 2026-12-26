//! Modpacks ins Profil bringen: neu anlegen oder ein vorhandenes auf eine andere Version umstellen.
//!
//! Alles entsteht zuerst in einem Zwischenordner. Bricht etwas ab, bleibt das Profil, wie es war.

use crate::beschaffen::{pruefsumme, Handladung, Zwischen};
use crate::modpack::{getarnt, im_hintergrund, Paket, Zustimmung, VERZEICHNIS};
use crate::plan::herkunft;
use crate::plattform::{Dienste, Spur};
use crate::{Ergebnis, Fehler};
use salami_core::laden::Auftrag;
use salami_core::system::freier_platz;
use salami_core::{datei, Ereignis, Fehler as Kern, Schritt};
use salami_daten::modell::{Inhalt, InhaltArt, Quelle};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use uuid::Uuid;

/// Bleibt beim Entpacken frei.
const RESERVE: u64 = 200_000_000;
/// Gehören dem Spieler; ein Pack bringt nur die erste Fassung mit.
const EINSTELLUNGEN: [&str; 4] = [
    "options.txt",
    "optionsof.txt",
    "optionsshaders.txt",
    "servers.dat",
];
const SICHERUNG: &str = ".salami-sicherung";

#[derive(Debug)]
pub struct Eingebaut {
    pub inhalte: Vec<Inhalt>,
    /// Muss der Spieler selbst laden; siehe [`crate::beschaffen::uebernehmen`].
    pub hand: Vec<Handladung>,
    /// Hier liegen vom Spieler geänderte Dateien, die das Pack ersetzt hat.
    pub sicherung: Option<PathBuf>,
}

/// Was der Spieler beim Import gewählt hat.
#[derive(Clone, Copy, Default)]
pub struct Wahl<'a> {
    /// Abgewählte Einträge aus [`crate::modpack::Vorschau::optional`]
    pub ohne: &'a [Uuid],
    pub zustimmung: Option<&'a Zustimmung>,
    /// Kommt als `modpack_origin` an die Einträge, damit ein späteres Umstellen sie findet.
    pub kennung: Option<&'a str>,
}

/// Dateien aus dem Pack mit SHA-1, so wie sie geliefert wurden.
#[derive(Default, Serialize, Deserialize)]
struct Verzeichnis {
    dateien: BTreeMap<String, String>,
}

impl Dienste {
    /// Baut das Pack in einen neuen Ordner. `ziel` darf fehlen oder leer sein.
    pub async fn importieren(&self, p: &Paket, ziel: &Path, wahl: Wahl<'_>) -> Ergebnis<Eingebaut> {
        let belegt = fs::read_dir(ziel).is_ok_and(|mut l| l.next().is_some());
        if belegt || ziel.is_file() {
            return Err(Fehler::SchonDa {
                name: ziel.display().to_string(),
            });
        }
        let mut inhalte = auswahl(p, &wahl)?;
        let bau = Zwischen::neben(ziel)?;
        let mut hand = self.aufbauen(p, &bau.pfad, &mut inhalte).await?;
        if ziel.exists() {
            fs::remove_dir(ziel).map_err(|e| Fehler::datei(ziel, e))?;
        }
        fs::rename(&bau.pfad, ziel).map_err(|e| Fehler::datei(ziel, e))?;
        umziehen(&mut hand, &bau.pfad, ziel);
        Ok(Eingebaut {
            inhalte,
            hand,
            sicherung: None,
        })
    }

    /// Ersetzt die Teile des alten Packs (`modpack_origin` = `alt`) durch die des neuen. Eigene
    /// Einträge, Welten und Einstellungen bleiben. `inhalte` ändert sich nur bei Erfolg.
    pub async fn umstellen(
        &self,
        p: &Paket,
        spielordner: &Path,
        inhalte: &mut Vec<Inhalt>,
        alt: &str,
        wahl: Wahl<'_>,
    ) -> Ergebnis<Eingebaut> {
        let (vom_pack, eigene): (Vec<_>, Vec<_>) = inhalte
            .iter()
            .cloned()
            .partition(|i| i.modpack_origin.as_deref() == Some(alt));
        let mut neu = auswahl(p, &wahl)?;
        let projekt = |i: &Inhalt| herkunft(i).map(|(s, _)| s);
        // Was der Spieler selbst in anderer Version dazugelegt hat, geht vor.
        let selbst: HashSet<_> = eigene.iter().filter_map(projekt).collect();
        neu.retain(|i| !projekt(i).is_some_and(|s| selbst.contains(&s)));
        for i in &mut neu {
            let vorher = vom_pack
                .iter()
                .find(|a| projekt(a).is_some() && projekt(a) == projekt(i));
            if let Some(a) = vorher {
                i.enabled = a.enabled;
                i.updates_enabled = a.updates_enabled;
            }
        }
        let geschuetzt: BTreeSet<String> = eigene
            .iter()
            .filter(|i| i.kind != InhaltArt::Mod)
            .filter_map(|i| self.pfad(i, spielordner).ok().flatten())
            .map(|p| relativ(&p, spielordner))
            .collect();
        neu.retain(|i| {
            let pfad = self.pfad(i, spielordner).ok().flatten();
            !pfad.is_some_and(|p| geschuetzt.contains(&relativ(&p, spielordner)))
        });
        // Der Zwischenordner liegt im Profil, damit Umbenennen auf demselben Datenträger bleibt.
        let bau = Zwischen::neben(&spielordner.join("neu"))?;
        let mut hand = self.aufbauen(p, &bau.pfad, &mut neu).await?;
        umziehen(&mut hand, &bau.pfad, spielordner);

        // Dateien alter Pack-Einträge verschwinden, auch wenn sie umbenannt (ausgeschaltet) sind.
        let mut weg: BTreeMap<String, String> = BTreeMap::new();
        for i in vom_pack.iter().filter(|i| i.kind != InhaltArt::Mod) {
            let pfad = self.pfad(i, spielordner)?.filter(|p| p.is_file());
            if let (Some(pfad), Some(_)) = (pfad, pruefsumme(&i.source)) {
                weg.insert(relativ(&pfad, spielordner), Spur::von_datei(&pfad)?.sha1);
            }
        }
        let (quelle, ziel) = (bau.pfad.clone(), spielordner.to_owned());
        let sicherung = im_hintergrund(move || einsetzen(&quelle, &ziel, weg, &geschuetzt)).await?;

        *inhalte = eigene.into_iter().chain(neu).collect();
        Ok(Eingebaut {
            inhalte: inhalte.clone(),
            hand,
            sicherung,
        })
    }

    async fn aufbauen(
        &self,
        p: &Paket,
        bau: &Path,
        inhalte: &mut [Inhalt],
    ) -> Ergebnis<Vec<Handladung>> {
        let noetig = p.vorschau.groesse_entpackt + p.vorschau.groesse_download + RESERVE;
        if let Some(frei) = freier_platz(bau).filter(|f| *f < noetig) {
            return Err(Kern::Speicherplatz { noetig, frei }.into());
        }
        let (archiv, beilagen) = (p.archiv.clone(), p.beilagen.clone());
        let (ordner, abbruch) = (bau.to_owned(), self.lader.abbruch.clone());
        let (melder, bytes_gesamt) = (self.lader.melder.clone(), p.vorschau.groesse_entpackt);
        im_hintergrund(move || {
            fs::create_dir_all(&ordner).map_err(|e| Fehler::datei(&ordner, e))?;
            let mut archiv = archiv.lock().unwrap();
            let mut bytes = 0;
            let mut gemeldet: Option<Instant> = None;
            for (n, (pfad, e)) in beilagen.iter().enumerate() {
                if abbruch.is_cancelled() {
                    return Err(Kern::Abgebrochen.into());
                }
                archiv.entpacken(e, &ordner.join(pfad))?;
                bytes += e.groesse;
                let fertig = n + 1 == beilagen.len();
                if fertig || gemeldet.is_none_or(|z| z.elapsed() >= Duration::from_millis(100)) {
                    gemeldet = Some(Instant::now());
                    melder(Ereignis::Fortschritt {
                        schritt: Schritt::Entpacken,
                        dateien: n + 1,
                        dateien_gesamt: beilagen.len(),
                        bytes,
                        bytes_gesamt,
                    });
                }
            }
            Ok(())
        })
        .await?;

        // Liegt dieselbe Datei schon im Archiv, gilt die aus dem Archiv.
        let mut laden = vec![];
        let mut fraglich: Vec<(String, PathBuf)> = vec![];
        for z in &p.zusaetze {
            let ziel = bau.join(&z.pfad);
            if !ziel.exists() {
                if !z.geklaert {
                    fraglich.push((z.pfad.clone(), ziel.clone()));
                }
                let auftrag = Auftrag {
                    url: String::new(),
                    ziel,
                    summe: Some(z.summe.clone()),
                    groesse: Some(z.groesse),
                    gruendlich: true,
                };
                laden.push((auftrag, z.adressen.clone()));
            }
        }
        for i in inhalte
            .iter()
            .filter(|i| i.enabled || i.kind != InhaltArt::Mod)
        {
            if let (Some(adressen), Some(ziel)) = (p.ausweich.get(&i.id), self.pfad(i, bau)?) {
                if i.kind != InhaltArt::Mod {
                    fraglich.push((relativ(&ziel, bau), ziel.clone()));
                }
                let auftrag = Auftrag {
                    url: String::new(),
                    ziel,
                    summe: pruefsumme(&i.source),
                    groesse: p.groessen.get(&i.id).copied(),
                    gruendlich: true,
                };
                laden.push((auftrag, adressen.clone()));
            }
        }
        self.mit_ausweichadressen(laden).await?;
        let hand = self.besorgen_mit(inhalte, bau, &p.groessen).await?;

        let ordner = bau.to_owned();
        im_hintergrund(move || {
            for (pfad, datei) in &fraglich {
                getarnt(pfad, datei)?;
            }
            let mut v = Verzeichnis::default();
            for pfad in dateien_in(&ordner)? {
                let summe = Spur::von_datei(&ordner.join(&pfad))?.sha1;
                v.dateien.insert(pfad, summe);
            }
            let json = serde_json::to_vec(&v).expect("nur Texte");
            Ok(datei::schreiben(&ordner.join(VERZEICHNIS), &json)?)
        })
        .await?;
        Ok(hand)
    }

    /// Ein Pack darf mehrere Adressen je Datei nennen; die nächste kommt dran, wenn eine ausfällt.
    async fn mit_ausweichadressen(&self, l: Vec<(Auftrag, Vec<String>)>) -> Ergebnis<()> {
        let runden = l.iter().map(|(_, a)| a.len()).max().unwrap_or(0);
        let mut ergebnis = Ok(0);
        for n in 0..runden {
            let auftraege = l
                .iter()
                .map(|(auftrag, adressen)| Auftrag {
                    url: adressen[n.min(adressen.len() - 1)].clone(),
                    ..auftrag.clone()
                })
                .collect();
            ergebnis = self.lader.alle(Schritt::Mods, auftraege).await;
            if !matches!(&ergebnis, Err(e) if e.ist_netz() || matches!(e, Kern::Beschaedigt { .. }))
            {
                break;
            }
        }
        ergebnis?;
        Ok(())
    }
}

/// Prüft die Zustimmung und stellt die Einträge zusammen.
fn auswahl(p: &Paket, wahl: &Wahl) -> Ergebnis<Vec<Inhalt>> {
    let zugestimmt = wahl.zustimmung.is_some_and(|z| z.0 == p.summe);
    if p.vorschau.braucht_zustimmung() && !zugestimmt {
        return Err(Fehler::NichtBestaetigt);
    }
    let mut l = p.vorschau.inhalte.clone();
    l.retain(|i| !(p.vorschau.optional.contains(&i.id) && wahl.ohne.contains(&i.id)));
    for i in &mut l {
        i.modpack_origin = wahl.kennung.map(Into::into);
    }
    // Zwei Pakete dürfen nicht dieselbe Datei meinen.
    let mut namen = HashSet::new();
    l.retain(|i| {
        i.kind == InhaltArt::Mod
            || namen.insert((i.kind, i.dateiname().unwrap_or_default().to_lowercase()))
    });
    debug_assert!(!l.iter().any(|i| matches!(i.source, Quelle::Unbekannt(_))));
    Ok(l)
}

fn umziehen(hand: &mut [Handladung], von: &Path, nach: &Path) {
    for h in hand {
        if let Ok(rest) = h.ziel.strip_prefix(von) {
            h.ziel = nach.join(rest);
        }
    }
}

fn relativ(pfad: &Path, ordner: &Path) -> String {
    let rest = pfad.strip_prefix(ordner).unwrap_or(pfad);
    let teile: Vec<_> = rest.iter().map(|t| t.to_string_lossy()).collect();
    teile.join("/")
}

/// Alle echten Dateien unter `ordner` als relative Pfade mit `/`. Verknüpfungen zählen nicht.
pub(crate) fn dateien_in(ordner: &Path) -> Ergebnis<Vec<String>> {
    let mut l = vec![];
    let mut offen = vec![ordner.to_owned()];
    while let Some(o) = offen.pop() {
        for e in fs::read_dir(&o).map_err(|e| Fehler::datei(&o, e))? {
            let e = e.map_err(|e| Fehler::datei(&o, e))?;
            let art = e.file_type().map_err(|f| Fehler::datei(&e.path(), f))?;
            if art.is_dir() {
                offen.push(e.path());
            } else if art.is_file() {
                l.push(relativ(&e.path(), ordner));
            }
        }
    }
    l.sort();
    Ok(l)
}

/// Schiebt den fertigen Bau ins Profil. Scheitert ein Schritt, werden alle bisherigen zurückgenommen.
/// `weg`: weitere Dateien des alten Packs mit ihrer jetzigen Prüfsumme.
fn einsetzen(
    bau: &Path,
    ziel: &Path,
    weg: BTreeMap<String, String>,
    geschuetzt: &BTreeSet<String>,
) -> Ergebnis<Option<PathBuf>> {
    let mut alt: Verzeichnis = fs::read(ziel.join(VERZEICHNIS))
        .ok()
        .and_then(|d| serde_json::from_slice(&d).ok())
        .unwrap_or_default();
    // Das Verzeichnis liegt beim Spieler und könnte verändert sein.
    alt.dateien
        .retain(|p, _| crate::archiv::pfad_pruefen(p).is_ok_and(|x| x == *p));
    alt.dateien.extend(weg);
    let neu = dateien_in(bau)?;
    let sekunden = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs());
    let sicherung = ziel.join(SICHERUNG).join(sekunden.to_string());
    let summe = |p: &Path| Spur::von_datei(p).map(|s| s.sha1);
    let welt = |p: &str| {
        let mut t = p.split('/');
        (t.next() == Some("saves")).then(|| t.next().unwrap_or_default().to_owned())
    };
    let vorhandene_welten: HashSet<String> = neu
        .iter()
        .filter_map(|p| welt(p))
        .filter(|w| ziel.join("saves").join(w).exists())
        .collect();

    let mut schritte: Vec<(PathBuf, PathBuf)> = vec![];
    let mut unveraendert: Vec<PathBuf> = vec![];
    let arbeit = (|| {
        let mut schieben = |von: PathBuf, nach: PathBuf| -> Ergebnis<()> {
            let ordner = nach.parent().unwrap_or(ziel);
            fs::create_dir_all(ordner).map_err(|e| Fehler::datei(ordner, e))?;
            fs::rename(&von, &nach).map_err(|e| Fehler::datei(&von, e))?;
            schritte.push((von, nach));
            Ok(())
        };
        for (pfad, geliefert) in &alt.dateien {
            let da = ziel.join(pfad);
            let bleibt = neu.contains(pfad)
                || geschuetzt.contains(pfad)
                || welt(pfad).is_some()
                || EINSTELLUNGEN.contains(&pfad.as_str());
            // Vom Spieler Geändertes bleibt liegen.
            if !bleibt && da.is_file() && summe(&da)? == *geliefert {
                let platz = sicherung.join(pfad);
                schieben(da, platz.clone())?;
                unveraendert.push(platz);
            }
        }
        for pfad in &neu {
            let da = ziel.join(pfad);
            if da.symlink_metadata().is_ok() {
                let seins = EINSTELLUNGEN.contains(&pfad.as_str()) || geschuetzt.contains(pfad);
                if seins || welt(pfad).is_some() {
                    continue;
                }
                let jetzt = if da.is_file() {
                    Some(summe(&da)?)
                } else {
                    None
                };
                if jetzt.is_some() && jetzt == Some(summe(&bau.join(pfad))?) {
                    continue;
                }
                let platz = sicherung.join(pfad);
                schieben(da.clone(), platz.clone())?;
                if pfad == VERZEICHNIS || jetzt.is_some() && jetzt.as_ref() == alt.dateien.get(pfad)
                {
                    unveraendert.push(platz);
                }
            } else if welt(pfad).is_some_and(|w| vorhandene_welten.contains(&w)) {
                continue;
            }
            schieben(bau.join(pfad), da)?;
        }
        Ok(())
    })();
    if let Err(e) = arbeit {
        for (von, nach) in schritte.iter().rev() {
            let _ = fs::rename(nach, von);
        }
        leere_ordner_weg(&ziel.join(SICHERUNG));
        return Err(e);
    }
    for p in unveraendert {
        let _ = fs::remove_file(p);
    }
    leere_ordner_weg(&ziel.join(SICHERUNG));
    Ok(sicherung.exists().then_some(sicherung))
}

/// `remove_dir` löscht nur Leeres, deshalb kann hier nichts verloren gehen.
fn leere_ordner_weg(ordner: &Path) {
    for e in fs::read_dir(ordner).into_iter().flatten().flatten() {
        if e.file_type().is_ok_and(|t| t.is_dir()) {
            leere_ordner_weg(&e.path());
        }
    }
    let _ = fs::remove_dir(ordner);
}
