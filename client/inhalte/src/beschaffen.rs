//! Dateien zu Einträgen holen, geprüft ablegen und von Hand Geladenes übernehmen.
//!
//! Mods liegen nach Prüfsumme getrennt im Zwischenspeicher: gleiche Dateinamen stören sich nicht, und ein
//! Update nimmt keinem laufenden Spiel die Datei weg. Pakete liegen im Spielordner.

use crate::archiv::name_erlaubt;
use crate::bestand::{ordner_fuer, AUS};
use crate::plan::{herkunft, Plan};
use crate::plattform::*;
use crate::{Ergebnis, Fehler};
use salami_core::datei::{self, sha1_hex, Pruefsumme};
use salami_core::laden::Auftrag;
use salami_core::{Fehler as Kern, Schritt};
use salami_daten::modell::{Inhalt, InhaltArt, Quelle};
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

/// Eine Datei, die nur der Spieler selbst im Browser laden darf.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Handladung {
    pub inhalt: Uuid,
    pub titel: String,
    pub link: Option<String>,
    pub dateiname: String,
    pub groesse: Option<u64>,
    pub sha1: String,
    /// Hierhin kommt die geprüfte Datei.
    pub ziel: PathBuf,
}

pub(crate) struct Ladung {
    pub auftrag: Auftrag,
    pub inhalt: Uuid,
}

fn hexwert(s: &Option<String>, laenge: usize) -> Option<String> {
    s.clone()
        .filter(|s| s.len() == laenge && s.bytes().all(|b| b.is_ascii_hexdigit()))
}

/// Stärkste bekannte Prüfsumme. Bei `url` steht sie in den weiteren Feldern.
pub(crate) fn pruefsumme(q: &Quelle) -> Option<Pruefsumme> {
    let (sha1, sha512) = match q {
        Quelle::Modrinth {
            file_hash_sha1,
            file_hash_sha512,
            ..
        } => (file_hash_sha1.clone(), file_hash_sha512.clone()),
        Quelle::CurseForge { file_hash_sha1, .. } => (file_hash_sha1.clone(), None),
        Quelle::Url { weitere, .. } => {
            let feld = |n: &str| weitere.get(n)?.as_str().map(str::to_owned);
            (feld("file_hash_sha1"), feld("file_hash_sha512"))
        }
        _ => (None, None),
    };
    hexwert(&sha512, 128)
        .map(Pruefsumme::Sha512)
        .or(hexwert(&sha1, 40).map(Pruefsumme::Sha1))
}

fn adresse(q: &Quelle) -> Option<&str> {
    match q {
        Quelle::Url { url, .. } => Some(url),
        Quelle::Modrinth { download_url, .. } | Quelle::CurseForge { download_url, .. } => {
            download_url.as_deref()
        }
        _ => None,
    }
}

impl Dienste {
    /// Wo die Datei eines Eintrags liegt. `None` bei Einträgen ohne ladbare Quelle.
    pub fn pfad(&self, i: &Inhalt, spielordner: &Path) -> Ergebnis<Option<PathBuf>> {
        if herkunft(i).is_none() && !matches!(i.source, Quelle::Url { .. }) {
            return Ok(None);
        }
        let name = i.dateiname().unwrap_or_default();
        if !name_erlaubt(name) {
            return Err(Kern::Eingabe {
                grund: (format!("Dateiname {name:?}"), format!("file name {name:?}")).into(),
            }
            .into());
        }
        Ok(Some(match i.kind {
            InhaltArt::Mod => {
                let schluessel = match pruefsumme(&i.source) {
                    Some(s) => s.wert()[..32.min(s.wert().len())].to_lowercase(),
                    None => sha1_hex(adresse(&i.source).unwrap_or_default().as_bytes()),
                };
                self.mods.join(schluessel).join(name)
            }
            art => {
                let aus = if i.enabled { "" } else { AUS };
                spielordner
                    .join(ordner_fuer(art))
                    .join(format!("{name}{aus}"))
            }
        }))
    }

    /// Holt alles, was fehlt. Zurück kommt, was der Spieler selbst laden muss.
    /// Ausgeschaltete Mods brauchen keine Datei.
    pub async fn besorgen(
        &self,
        inhalte: &mut [Inhalt],
        spielordner: &Path,
    ) -> Ergebnis<Vec<Handladung>> {
        self.besorgen_mit(inhalte, spielordner, &HashMap::new())
            .await
    }

    pub(crate) async fn besorgen_mit(
        &self,
        inhalte: &mut [Inhalt],
        spielordner: &Path,
        groessen: &HashMap<Uuid, u64>,
    ) -> Ergebnis<Vec<Handladung>> {
        self.adressen_ergaenzen(inhalte, spielordner).await?;
        let mut frei = vec![];
        let mut curseforge = vec![];
        let mut hand = vec![];
        for i in inhalte.iter() {
            if i.kind == InhaltArt::Mod && !i.enabled {
                continue;
            }
            let Some(ziel) = self.pfad(i, spielordner)? else {
                continue;
            };
            let ist_cf = matches!(i.source, Quelle::CurseForge { .. });
            let summe = pruefsumme(&i.source);
            let Some(url) = adresse(&i.source) else {
                let da = summe.is_some() && datei::stimmt(&ziel, None, summe.as_ref(), true);
                if !da {
                    hand.push(i.id);
                }
                continue;
            };
            let ladung = Ladung {
                auftrag: Auftrag {
                    url: url.into(),
                    ziel,
                    groesse: groessen.get(&i.id).copied(),
                    summe,
                    gruendlich: true,
                },
                inhalt: i.id,
            };
            if ist_cf {
                curseforge.push(ladung);
            } else {
                frei.push(ladung.auftrag);
            }
        }
        self.lader.alle(Schritt::Mods, frei).await?;
        hand.extend(self.curseforge_laden(curseforge).await?);
        self.handladungen(inhalte, &hand, spielordner).await
    }

    /// CurseForge verweigert einzelne Dateien erst beim Laden; die gehen dann von Hand.
    async fn curseforge_laden(&self, mut offen: Vec<Ladung>) -> Ergebnis<Vec<Uuid>> {
        let mut hand = vec![];
        for _ in 0..3 {
            let auftraege = offen.iter().map(|l| l.auftrag.clone()).collect();
            match self.lader.alle(Schritt::Mods, auftraege).await {
                Ok(_) => return Ok(hand),
                Err(Kern::NichtGefunden { adresse }) => offen.retain(|l| {
                    let weg = l.auftrag.url == adresse;
                    if weg {
                        hand.push(l.inhalt);
                    }
                    !weg
                }),
                Err(e) => return Err(e.into()),
            }
        }
        // Mehrere Absagen hintereinander: Der Rest geht vermutlich auch nicht.
        hand.extend(
            offen
                .iter()
                .filter(|l| {
                    let a = &l.auftrag;
                    a.summe.is_none() || !datei::stimmt(&a.ziel, None, a.summe.as_ref(), true)
                })
                .map(|l| l.inhalt),
        );
        Ok(hand)
    }

    /// Alte Einträge kennen manchmal nur die Kennung. Schon Vorhandenes braucht keine Adresse.
    async fn adressen_ergaenzen(&self, inhalte: &mut [Inhalt], spielordner: &Path) -> Ergebnis<()> {
        let mut fehlend: HashMap<Plattform, Vec<(usize, String)>> = HashMap::new();
        for (n, i) in inhalte.iter().enumerate() {
            let Some(((p, _), version)) = herkunft(i) else {
                continue;
            };
            let summe = pruefsumme(&i.source);
            let gebraucht = i.enabled || i.kind != InhaltArt::Mod;
            let vollstaendig = summe.is_some() && adresse(&i.source).is_some();
            if !gebraucht || vollstaendig {
                continue;
            }
            let da = match self.pfad(i, spielordner)? {
                Some(z) if summe.is_some() => datei::stimmt(&z, None, summe.as_ref(), true),
                _ => false,
            };
            if !da {
                fehlend.entry(p).or_default().push((n, version));
            }
        }
        for (p, l) in fehlend {
            let ids: Vec<String> = l.iter().map(|(_, v)| v.clone()).collect();
            let versionen = match self.versionen_nach_id(p, &ids).await {
                // Mit bekannter Prüfsumme geht es auch von Hand.
                Err(Fehler::KeinSchluessel)
                    if l.iter()
                        .all(|(n, _)| pruefsumme(&inhalte[*n].source).is_some()) =>
                {
                    continue
                }
                r => r?,
            };
            for (n, id) in l {
                let Some(v) = versionen.iter().find(|v| v.id == id) else {
                    continue;
                };
                match &mut inhalte[n].source {
                    Quelle::Modrinth {
                        download_url,
                        file_hash_sha1,
                        file_hash_sha512,
                        ..
                    } => {
                        *download_url = v.datei.url.clone();
                        if hexwert(file_hash_sha1, 40).is_none() {
                            *file_hash_sha1 = v.datei.sha1.clone();
                            *file_hash_sha512 = v.datei.sha512.clone();
                        }
                    }
                    Quelle::CurseForge {
                        download_url,
                        file_hash_sha1,
                        file_fingerprint,
                        ..
                    } => {
                        *download_url = v.datei.url.clone();
                        if hexwert(file_hash_sha1, 40).is_none() {
                            *file_hash_sha1 = v.datei.sha1.clone();
                            *file_fingerprint = v.datei.fingerabdruck;
                        }
                    }
                    _ => {}
                }
            }
        }
        Ok(())
    }

    async fn handladungen(
        &self,
        inhalte: &[Inhalt],
        ids: &[Uuid],
        spielordner: &Path,
    ) -> Ergebnis<Vec<Handladung>> {
        let betroffen: Vec<&Inhalt> = inhalte.iter().filter(|i| ids.contains(&i.id)).collect();
        let kennungen = |p: Plattform| -> (Vec<String>, Vec<String>) {
            betroffen
                .iter()
                .filter_map(|i| herkunft(i))
                .filter(|(s, _)| s.0 == p)
                .map(|(s, v)| (s.1, v))
                .unzip()
        };
        // Links und Größen helfen nur. Ohne sie bleibt der Dateiname.
        let (projekte, versionen) = kennungen(Plattform::CurseForge);
        let infos = self
            .projekte(Plattform::CurseForge, &projekte)
            .await
            .unwrap_or_default();
        let versionen = self
            .versionen_nach_id(Plattform::CurseForge, &versionen)
            .await
            .unwrap_or_default();
        let mut l = vec![];
        for i in betroffen {
            let titel = i.display_name.as_deref().or(i.dateiname());
            let titel = titel.unwrap_or_default().to_owned();
            let schluessel = herkunft(i);
            let id = schluessel.as_ref().map(|(_, v)| v.as_str());
            let sha1 = match pruefsumme(&i.source) {
                Some(Pruefsumme::Sha1(s)) => s,
                // Ohne Prüfsumme ließe sich die Datei nicht sicher übernehmen.
                _ => {
                    return Err(Kern::NichtGefunden {
                        adresse: format!("curseforge.com/{titel}"),
                    }
                    .into())
                }
            };
            let Some(ziel) = self.pfad(i, spielordner)? else {
                continue;
            };
            l.push(Handladung {
                inhalt: i.id,
                titel,
                link: infos
                    .iter()
                    .find(|k| schluessel.as_ref().is_some_and(|(s, _)| s.1 == k.projekt))
                    .and_then(|k| k.webseite.as_ref())
                    .zip(id)
                    .map(|(w, id)| format!("{}/files/{id}", w.trim_end_matches('/'))),
                dateiname: i.dateiname().unwrap_or_default().into(),
                groesse: versionen
                    .iter()
                    .find(|v| Some(v.id.as_str()) == id)
                    .and_then(|v| v.datei.groesse),
                sha1,
                ziel,
            });
        }
        Ok(l)
    }

    /// Führt den Plan aus. `inhalte` ändert sich erst, wenn alles geladen ist; danach speichern.
    /// Ersetzte Einträge behalten Kennung, Platz, An/Aus und Sperre.
    pub async fn ausfuehren(
        &self,
        plan: &Plan,
        spielordner: &Path,
        inhalte: &mut Vec<Inhalt>,
    ) -> Ergebnis<Vec<Handladung>> {
        let mut neu = vec![];
        let mut groessen = HashMap::new();
        for p in &plan.posten {
            let mut i = p.version.inhalt(p.art, &p.titel)?;
            let alt = inhalte.iter().find(|a| Some(a.id) == p.ersetzt);
            if let Some(a) = alt {
                i.id = a.id;
                i.enabled = a.enabled;
                i.updates_enabled = a.updates_enabled;
                i.modpack_origin = a.modpack_origin.clone();
                i.force_include_versions = a.force_include_versions.clone();
                i.weitere = a.weitere.clone();
            }
            if i.kind != InhaltArt::Mod {
                let bisher = alt
                    .map(|a| self.pfad(a, spielordner))
                    .transpose()?
                    .flatten();
                self.name_ausweichen(&mut i, spielordner, bisher.as_deref())?;
            }
            if let Some(g) = p.version.datei.groesse {
                groessen.insert(i.id, g);
            }
            neu.push(i);
        }
        let hand = self.besorgen_mit(&mut neu, spielordner, &groessen).await?;
        // Abgelöste Pakete erst beiseitelegen. Klemmt eins (Spiel offen), kommt alles zurück.
        let mut beiseite: Vec<(PathBuf, Zwischen)> = vec![];
        for i in neu.iter().filter(|i| i.kind != InhaltArt::Mod) {
            let Some(a) = inhalte.iter().find(|a| a.id == i.id) else {
                continue;
            };
            let (alt, jetzt) = (self.pfad(a, spielordner)?, self.pfad(i, spielordner)?);
            let Some(alt) = alt.filter(|p| Some(p) != jetzt.as_ref() && p.exists()) else {
                continue;
            };
            let platz = Zwischen::neben(&alt)?;
            if let Err(e) = fs::rename(&alt, &platz.pfad) {
                for (alt, platz) in &beiseite {
                    let _ = fs::rename(&platz.pfad, alt);
                }
                return Err(Fehler::datei(&alt, e));
            }
            beiseite.push((alt, platz));
        }
        for i in neu {
            match inhalte.iter_mut().find(|a| a.id == i.id) {
                Some(a) => *a = i,
                None => inhalte.push(i),
            }
        }
        for i in inhalte
            .iter_mut()
            .filter(|i| plan.einschalten.contains(&i.id))
        {
            self.schalten(i, spielordner, true)?;
        }
        Ok(hand)
    }

    /// Liegt unter dem Namen schon etwas anderes, bekommt der neue Eintrag eine Nummer.
    fn name_ausweichen(
        &self,
        i: &mut Inhalt,
        spielordner: &Path,
        bisher: Option<&Path>,
    ) -> Ergebnis<()> {
        let name = i.dateiname().unwrap_or_default().to_owned();
        let summe = pruefsumme(&i.source);
        let (stamm, endung) = name.rsplit_once('.').unwrap_or((&name, "zip"));
        for n in 1..100 {
            if n > 1 {
                i.file_name = Some(format!("{stamm} ({n}).{endung}"));
            }
            let Some(ziel) = self.pfad(i, spielordner)? else {
                return Ok(());
            };
            let andere = |z: &Path| {
                z.exists()
                    && Some(z) != bisher
                    && !(summe.is_some() && datei::stimmt(z, None, summe.as_ref(), true))
            };
            if !andere(&ziel) {
                return Ok(());
            }
        }
        Err(Fehler::SchonDa { name })
    }
}

/// Übernimmt eine im Browser geladene Datei, wenn es genau die erwartete ist.
pub fn uebernehmen(h: &Handladung, geladen: &Path) -> Ergebnis<()> {
    let falsch = || Fehler::FalscheDatei {
        erwartet: h.dateiname.clone(),
    };
    let summe = hexwert(&Some(h.sha1.clone()), 40)
        .map(Pruefsumme::Sha1)
        .ok_or_else(falsch)?;
    // Erst kopieren, dann die Kopie prüfen: Das Original kann sich noch ändern.
    let zwischen = Zwischen::neben(&h.ziel)?;
    datei::kopieren(geladen, &zwischen.pfad)?;
    if !datei::stimmt(&zwischen.pfad, None, Some(&summe), true) {
        return Err(falsch());
    }
    fs::rename(&zwischen.pfad, &h.ziel).map_err(|e| Fehler::datei(&h.ziel, e))
}

/// Sucht im Download-Ordner nach den fehlenden Dateien und liefert, was noch offen ist.
/// Der Browser darf sie umbenannt haben; es zählt die Prüfsumme.
pub fn downloads_durchsuchen(ordner: &Path, offen: Vec<Handladung>) -> Ergebnis<Vec<Handladung>> {
    let dateien: Vec<(PathBuf, u64)> = fs::read_dir(ordner)
        .map_err(|e| Fehler::datei(ordner, e))?
        .flatten()
        .filter_map(|e| {
            let m = e.metadata().ok().filter(|m| m.is_file())?;
            Some((e.path(), m.len()))
        })
        .collect();
    let mut rest = vec![];
    for h in offen {
        let endung = Path::new(&h.dateiname).extension();
        let gefunden = dateien.iter().any(|(p, groesse)| {
            p.extension() == endung
                && h.groesse.is_none_or(|g| g == *groesse)
                && uebernehmen(&h, p).is_ok()
        });
        if !gefunden {
            rest.push(h);
        }
    }
    Ok(rest)
}

/// Datei oder Ordner neben dem Ziel; verschwindet samt Inhalt, wenn nichts daraus wird.
pub(crate) struct Zwischen {
    pub pfad: PathBuf,
}

impl Zwischen {
    pub fn neben(ziel: &Path) -> Ergebnis<Self> {
        let ordner = ziel.parent().unwrap_or(Path::new("."));
        fs::create_dir_all(ordner).map_err(|e| Fehler::datei(ordner, e))?;
        Ok(Self {
            pfad: ordner.join(format!(".salami-{}.tmp", Uuid::new_v4().simple())),
        })
    }
}

impl Drop for Zwischen {
    fn drop(&mut self) {
        if fs::remove_file(&self.pfad).is_err() {
            let _ = fs::remove_dir_all(&self.pfad);
        }
    }
}
