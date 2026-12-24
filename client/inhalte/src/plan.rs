//! Installieren und Aktualisieren: erst rechnen und zeigen, dann laden.

use crate::plattform::*;
use crate::{curseforge, modrinth, Ergebnis, Fehler};
use salami_daten::modell::{Inhalt, InhaltArt, Lader, Quelle};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct Wunsch {
    pub plattform: Plattform,
    pub projekt: String,
    /// Fest gewählt; sonst die beste passende.
    pub version: Option<String>,
    pub art: InhaltArt,
}

/// Wofür installiert wird.
#[derive(Clone, Copy)]
pub struct Umgebung<'a> {
    pub minecraft: &'a str,
    pub lader: Lader,
    pub inhalte: &'a [Inhalt],
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct Plan {
    pub posten: Vec<Posten>,
    /// Empfohlen, aber nicht nötig. Wer sie will, plant noch einmal mit weiteren Wünschen.
    pub optional: Vec<Kurzinfo>,
    pub konflikte: Vec<Konflikt>,
    /// Nötig, aber nicht zu bekommen.
    pub fehlt: Vec<Fehlt>,
    /// Schon da und nötig, aber gerade ausgeschaltet.
    pub einschalten: Vec<Uuid>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Posten {
    pub version: Version,
    pub titel: String,
    pub art: InhaltArt,
    /// Titel des Inhalts, der diesen braucht; ohne Angabe selbst gewünscht.
    pub fuer: Option<String>,
    pub ersetzt: Option<Uuid>,
    /// Fest gewählt, obwohl Minecraft-Version oder Loader nicht passen.
    pub unpassend: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Konflikt {
    pub titel: String,
    pub mit: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Fehlt {
    pub titel: String,
    pub fuer: String,
}

#[derive(Debug, Default)]
pub struct Aktualisierungen {
    pub neu: Vec<Aktualisierung>,
    /// Ausgefallene Plattformen; die andere hat trotzdem geantwortet.
    pub fehler: Vec<(Plattform, Fehler)>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Aktualisierung {
    pub inhalt: Uuid,
    pub art: InhaltArt,
    pub version: Version,
}

impl Aktualisierung {
    pub fn wunsch(&self) -> Wunsch {
        Wunsch {
            plattform: self.version.plattform,
            projekt: self.version.projekt.clone(),
            version: Some(self.version.id.clone()),
            art: self.art,
        }
    }
}

type Schluessel = (Plattform, String);

/// Plattform, Projekt und Version eines Eintrags.
pub(crate) fn herkunft(i: &Inhalt) -> Option<(Schluessel, String)> {
    match &i.source {
        Quelle::Modrinth {
            project_id,
            version_id,
            ..
        } => Some((
            (Plattform::Modrinth, project_id.clone()),
            version_id.clone(),
        )),
        Quelle::CurseForge {
            project_id,
            file_id,
            ..
        } => Some((
            (Plattform::CurseForge, project_id.to_string()),
            file_id.to_string(),
        )),
        _ => None,
    }
}

fn beste(versionen: Vec<Version>, art: InhaltArt, u: &Umgebung) -> Option<Version> {
    versionen
        .into_iter()
        .filter(|v| v.passt(art, u.minecraft, u.lader))
        .max_by(|a, b| (a.reife, &a.veroeffentlicht).cmp(&(b.reife, &b.veroeffentlicht)))
}

/// Etwas, das der Plan noch auflösen muss.
struct Offen {
    wunsch: Wunsch,
    fuer: Option<String>,
}

impl Dienste {
    pub async fn planen(&self, wuensche: &[Wunsch], u: Umgebung<'_>) -> Ergebnis<Plan> {
        let vorhanden: HashMap<Schluessel, (&Inhalt, String)> = u
            .inhalte
            .iter()
            .filter_map(|i| herkunft(i).map(|(s, v)| (s, (i, v))))
            .collect();
        let mut plan = Plan::default();
        let mut gesehen: HashSet<Schluessel> = HashSet::new();
        let mut optional: Vec<Schluessel> = vec![];
        let mut offen: Vec<Offen> = wuensche
            .iter()
            .map(|w| Offen {
                wunsch: w.clone(),
                fuer: None,
            })
            .collect();
        // Ebene für Ebene; `gesehen` beendet Kreise.
        while !offen.is_empty() {
            offen.retain(|o| gesehen.insert((o.wunsch.plattform, o.wunsch.projekt.clone())));
            let infos = self.infos(offen.iter().map(|o| &o.wunsch)).await?;
            let mut naechste = vec![];
            for Offen { wunsch, fuer } in offen {
                let schluessel = (wunsch.plattform, wunsch.projekt.clone());
                let da = vorhanden.get(&schluessel);
                if let (Some((i, _)), Some(_)) = (da, &fuer) {
                    if !i.enabled && !plan.einschalten.contains(&i.id) {
                        plan.einschalten.push(i.id);
                    }
                    continue;
                }
                let info = infos.get(&schluessel);
                let titel = info.map_or(&wunsch.projekt, |i| &i.titel).clone();
                let art = match (&fuer, info.and_then(|i| i.bereich)) {
                    (Some(_), Some(Bereich::Ressourcenpaket)) => InhaltArt::Ressourcenpaket,
                    (Some(_), Some(Bereich::Shader)) => InhaltArt::Shader,
                    (Some(_), Some(Bereich::Datenpaket)) => InhaltArt::Datenpaket,
                    _ => wunsch.art,
                };
                let version = match (self.waehlen(&wunsch, art, &fuer, &u).await, &fuer) {
                    (Ok(Some(v)), _) => v,
                    (Ok(None), None) => {
                        return Err(Fehler::KeineVersion {
                            titel,
                            minecraft: u.minecraft.into(),
                        })
                    }
                    (Ok(None), Some(f))
                    | (Err(Fehler::Kern(salami_core::Fehler::NichtGefunden { .. })), Some(f)) => {
                        plan.fehlt.push(Fehlt {
                            titel,
                            fuer: f.clone(),
                        });
                        continue;
                    }
                    (Err(e), _) => return Err(e),
                };
                if da.is_some_and(|(_, v)| *v == version.id) {
                    continue;
                }
                for a in &version.abhaengigkeiten {
                    let Some(projekt) = self.projekt_von(&version, a).await? else {
                        if a.bezug == Bezug::Noetig {
                            plan.fehlt.push(Fehlt {
                                titel: a.datei.clone().unwrap_or_else(|| "?".into()),
                                fuer: titel.clone(),
                            });
                        }
                        continue;
                    };
                    match a.bezug {
                        Bezug::Noetig => naechste.push(Offen {
                            wunsch: Wunsch {
                                plattform: version.plattform,
                                projekt,
                                version: a.version.clone(),
                                art: InhaltArt::Mod,
                            },
                            fuer: Some(titel.clone()),
                        }),
                        Bezug::Optional => optional.push((version.plattform, projekt)),
                        Bezug::Unvertraeglich => {}
                    }
                }
                plan.posten.push(Posten {
                    unpassend: !version.passt(art, u.minecraft, u.lader),
                    version,
                    titel,
                    art,
                    fuer,
                    ersetzt: da.map(|(i, _)| i.id),
                });
            }
            offen = naechste;
        }
        let mut schon = HashSet::new();
        optional.retain(|s| {
            !gesehen.contains(s) && !vorhanden.contains_key(s) && schon.insert(s.clone())
        });
        for p in [Plattform::Modrinth, Plattform::CurseForge] {
            let ids: Vec<String> = optional
                .iter()
                .filter(|s| s.0 == p)
                .map(|s| s.1.clone())
                .collect();
            plan.optional.extend(self.projekte(p, &ids).await?);
        }
        plan.konflikte = self.konflikte(&plan, &vorhanden).await;
        Ok(plan)
    }

    async fn infos(
        &self,
        wuensche: impl Iterator<Item = &Wunsch>,
    ) -> Ergebnis<HashMap<Schluessel, Kurzinfo>> {
        let mut ids: HashMap<Plattform, Vec<String>> = HashMap::new();
        for w in wuensche {
            ids.entry(w.plattform).or_default().push(w.projekt.clone());
        }
        let mut infos = HashMap::new();
        for (p, ids) in ids {
            for i in self.projekte(p, &ids).await? {
                infos.insert((p, i.projekt.clone()), i);
            }
        }
        Ok(infos)
    }

    async fn waehlen(
        &self,
        w: &Wunsch,
        art: InhaltArt,
        fuer: &Option<String>,
        u: &Umgebung<'_>,
    ) -> Ergebnis<Option<Version>> {
        if let Some(id) = &w.version {
            let v = self
                .versionen_nach_id(w.plattform, std::slice::from_ref(id))
                .await?
                .pop()
                .filter(|v| v.projekt == w.projekt);
            // Der Spieler darf alles wählen, eine Abhängigkeit muss passen.
            match (v, fuer) {
                (v, None) => return Ok(v),
                (Some(v), _) if v.passt(art, u.minecraft, u.lader) => return Ok(Some(v)),
                _ => {}
            }
        }
        let lader = match art {
            InhaltArt::Mod => passende_lader(u.lader),
            _ => &[],
        };
        if art == InhaltArt::Mod && lader.is_empty() {
            return Ok(None);
        }
        let v = self
            .versionen(w.plattform, &w.projekt, Some(u.minecraft), lader)
            .await?;
        Ok(beste(v, art, u))
    }

    /// Manche Angaben nennen nur die Version.
    async fn projekt_von(&self, v: &Version, a: &Abhaengigkeit) -> Ergebnis<Option<String>> {
        Ok(match (&a.projekt, &a.version) {
            (Some(p), _) => Some(p.clone()),
            (None, Some(id)) => self
                .versionen_nach_id(v.plattform, std::slice::from_ref(id))
                .await?
                .pop()
                .map(|v| v.projekt),
            _ => None,
        })
    }

    async fn konflikte(
        &self,
        plan: &Plan,
        vorhanden: &HashMap<Schluessel, (&Inhalt, String)>,
    ) -> Vec<Konflikt> {
        // Was danach da ist: Titel, Version und deren Angaben, sofern bekannt.
        let mut danach: HashMap<Schluessel, (String, String)> = vorhanden
            .iter()
            .filter(|(_, (i, _))| i.enabled)
            .map(|(s, (i, v))| {
                let titel = i.display_name.as_deref().or(i.dateiname());
                (s.clone(), (titel.unwrap_or(&s.1).to_owned(), v.clone()))
            })
            .collect();
        let mut versionen: Vec<Version> = vec![];
        for p in [Plattform::Modrinth, Plattform::CurseForge] {
            if !plan.posten.iter().any(|x| x.version.plattform == p) {
                continue;
            }
            let geplant = |s: &Schluessel| {
                plan.posten
                    .iter()
                    .any(|x| x.version.plattform == s.0 && x.version.projekt == s.1)
            };
            let ids: Vec<String> = danach
                .iter()
                .filter(|(s, _)| s.0 == p && !geplant(s))
                .map(|(_, (_, v))| v.clone())
                .collect();
            // Nur eine Zusatzprüfung: Ohne Antwort zählen die Angaben der neuen Versionen.
            versionen.extend(self.versionen_nach_id(p, &ids).await.unwrap_or_default());
        }
        for x in &plan.posten {
            versionen.push(x.version.clone());
            danach.insert(
                (x.version.plattform, x.version.projekt.clone()),
                (x.titel.clone(), x.version.id.clone()),
            );
        }
        let mut konflikte: Vec<Konflikt> = vec![];
        for v in &versionen {
            let Some((titel, _)) = danach.get(&(v.plattform, v.projekt.clone())) else {
                continue;
            };
            for a in v
                .abhaengigkeiten
                .iter()
                .filter(|a| a.bezug == Bezug::Unvertraeglich)
            {
                let gegner = danach.iter().find(|(s, (_, version))| {
                    s.0 == v.plattform
                        && (a.projekt.is_some() || a.version.is_some())
                        && a.projekt.as_ref().is_none_or(|p| *p == s.1)
                        && a.version.as_ref().is_none_or(|x| x == version)
                });
                let Some((_, (mit, _))) = gegner else {
                    continue;
                };
                let k = Konflikt {
                    titel: titel.clone(),
                    mit: mit.clone(),
                };
                if !konflikte
                    .iter()
                    .any(|x| *x == k || x.titel == k.mit && x.mit == k.titel)
                {
                    konflikte.push(k);
                }
            }
        }
        konflikte
    }

    /// Neuere passende Versionen für alles, was nicht gesperrt ist. Wer Fertiges benutzt, bekommt
    /// nur Fertiges angeboten; ein Rückschritt kommt nur vor, wenn die jetzige Version nicht passt.
    pub async fn aktualisierungen(&self, u: Umgebung<'_>) -> Aktualisierungen {
        let mut ergebnis = Aktualisierungen::default();
        for p in [Plattform::Modrinth, Plattform::CurseForge] {
            let eintraege: Vec<(&Inhalt, String)> = u
                .inhalte
                .iter()
                .filter(|i| i.updates_enabled)
                .filter_map(|i| herkunft(i).filter(|(s, _)| s.0 == p).map(|(_, v)| (i, v)))
                .collect();
            if eintraege.is_empty() {
                continue;
            }
            match self.neuere(p, &eintraege, &u).await {
                Ok(l) => ergebnis.neu.extend(l),
                Err(f) => ergebnis.fehler.push((p, f)),
            }
        }
        ergebnis
    }

    async fn neuere(
        &self,
        p: Plattform,
        eintraege: &[(&Inhalt, String)],
        u: &Umgebung<'_>,
    ) -> Ergebnis<Vec<Aktualisierung>> {
        let ids: Vec<String> = eintraege.iter().map(|(_, v)| v.clone()).collect();
        let jetzt: HashMap<String, Version> = self
            .versionen_nach_id(p, &ids)
            .await?
            .into_iter()
            .map(|v| (v.id.clone(), v))
            .collect();
        let paare: Vec<(&Inhalt, &Version)> = eintraege
            .iter()
            .filter_map(|(i, v)| Some((*i, jetzt.get(v)?)))
            .collect();
        let neu = match p {
            Plattform::Modrinth => self.neuere_modrinth(&paare, u).await?,
            Plattform::CurseForge => self.neuere_curseforge(&paare, u).await?,
        };
        Ok(paare
            .iter()
            .filter_map(|(i, alt)| {
                let v = neu.get(&i.id)?;
                let besser = v.veroeffentlicht > alt.veroeffentlicht
                    || !alt.passt(i.kind, u.minecraft, u.lader);
                (v.id != alt.id
                    && v.projekt == alt.projekt
                    && besser
                    && v.passt(i.kind, u.minecraft, u.lader))
                .then(|| Aktualisierung {
                    inhalt: i.id,
                    art: i.kind,
                    version: v.clone(),
                })
            })
            .collect())
    }

    async fn neuere_modrinth(
        &self,
        paare: &[(&Inhalt, &Version)],
        u: &Umgebung<'_>,
    ) -> Ergebnis<HashMap<Uuid, Version>> {
        let mut gruppen: HashMap<(InhaltArt, Reife), Vec<(Uuid, &str)>> = HashMap::new();
        for (i, v) in paare {
            if let Some(s) = &v.datei.sha1 {
                gruppen
                    .entry((i.kind, v.reife))
                    .or_default()
                    .push((i.id, s));
            }
        }
        let mut neu = HashMap::new();
        for ((art, reife), l) in gruppen {
            let lader: Vec<&str> = match art {
                InhaltArt::Mod => passende_lader(u.lader)
                    .iter()
                    .map(|l| l.als_text())
                    .collect(),
                InhaltArt::Ressourcenpaket => vec!["minecraft"],
                InhaltArt::Datenpaket => vec!["datapack"],
                InhaltArt::Shader => vec!["iris", "optifine", "canvas", "vanilla"],
            };
            let summen: Vec<&str> = l.iter().map(|(_, s)| *s).collect();
            let gefunden =
                modrinth::neueste(&self.modrinth, &summen, &lader, u.minecraft, reife).await?;
            neu.extend(
                l.iter()
                    .filter_map(|(id, s)| Some((*id, gefunden.get(*s)?.clone()))),
            );
        }
        Ok(neu)
    }

    async fn neuere_curseforge(
        &self,
        paare: &[(&Inhalt, &Version)],
        u: &Umgebung<'_>,
    ) -> Ergebnis<HashMap<Uuid, Version>> {
        let mut dateien: HashMap<Uuid, String> = HashMap::new();
        for mods in [true, false] {
            let l: Vec<_> = paare
                .iter()
                .filter(|(i, _)| (i.kind == InhaltArt::Mod) == mods)
                .collect();
            if l.is_empty() {
                continue;
            }
            let ids: Vec<String> = l.iter().map(|(_, v)| v.projekt.clone()).collect();
            let lader = mods.then(|| passende_lader(u.lader));
            let neueste = curseforge::neueste(self.cf()?, &ids, lader, u.minecraft).await?;
            for (i, v) in l {
                let kandidat = neueste
                    .get(&v.projekt)
                    .into_iter()
                    .flatten()
                    .filter(|(_, reife)| *reife >= v.reife)
                    .max_by_key(|(id, _)| *id);
                if let Some((id, _)) = kandidat {
                    dateien.insert(i.id, id.to_string());
                }
            }
        }
        let ids: Vec<String> = dateien.values().cloned().collect();
        let versionen = self.versionen_nach_id(Plattform::CurseForge, &ids).await?;
        Ok(dateien
            .into_iter()
            .filter_map(|(i, id)| Some((i, versionen.iter().find(|v| v.id == id)?.clone())))
            .collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wunsch_ohne_version() {
        let j = r#"{"plattform":"curse_forge","projekt":"1","art":"mod"}"#;
        let w: Wunsch = serde_json::from_str(j).unwrap();
        assert_eq!((w.plattform, w.version), (Plattform::CurseForge, None));
    }
}
