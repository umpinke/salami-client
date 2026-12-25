//! CurseForge API v1, nach docs.curseforge.com.

use crate::archiv::name_erlaubt;
use crate::netz::Dienst;
use crate::plattform::*;
use crate::Ergebnis;
use salami_core::Fehler as Kern;
use salami_daten::modell::Lader;
use serde::Deserialize;
use serde_json::json;
use std::collections::HashMap;

/// Kennung von Minecraft bei CurseForge
const SPIEL: u32 = 432;
const SEITE: u32 = 50;
/// Mehr als 500 Versionen blättert niemand durch.
const SEITEN: u32 = 10;

fn klasse(b: Bereich) -> u32 {
    match b {
        Bereich::Mod => 6,
        Bereich::Ressourcenpaket => 12,
        Bereich::Shader => 6552,
        Bereich::Datenpaket => 6945,
        Bereich::Modpack => 4471,
    }
}

fn bereich(klasse: Option<u32>) -> Option<Bereich> {
    [
        Bereich::Mod,
        Bereich::Ressourcenpaket,
        Bereich::Shader,
        Bereich::Datenpaket,
        Bereich::Modpack,
    ]
    .into_iter()
    .find(|b| Some(self::klasse(*b)) == klasse)
}

fn ladernummer(l: Lader) -> u32 {
    match l {
        Lader::Vanilla => 0,
        Lader::Forge => 1,
        Lader::Fabric => 4,
        Lader::Quilt => 5,
        Lader::NeoForge => 6,
    }
}

fn lader(nummer: Option<u32>) -> Option<Lader> {
    [Lader::Forge, Lader::Fabric, Lader::Quilt, Lader::NeoForge]
        .into_iter()
        .find(|l| Some(ladernummer(*l)) == nummer)
}

/// Kennungen sind bei CurseForge Zahlen.
pub(crate) fn zahl(id: &str) -> Ergebnis<u64> {
    Ok(id.parse().map_err(|_| Kern::Eingabe {
        grund: (
            format!("„{id}“ ist keine CurseForge-Nummer."),
            format!("“{id}” is not a CurseForge number."),
        )
            .into(),
    })?)
}

fn zahlen(ids: &[String]) -> Ergebnis<Vec<u64>> {
    ids.iter().map(|i| zahl(i)).collect()
}

/// Die Liste mischt Minecraft-Versionen, Loader, Java und „Client/Server“.
fn trennen(namen: Vec<String>) -> (Vec<String>, Vec<Lader>) {
    let mut minecraft = vec![];
    let mut lader = vec![];
    for n in namen {
        if n.starts_with(|c: char| c.is_ascii_digit()) {
            minecraft.push(n);
        } else if let Some(l) = n.parse().ok().filter(|l| *l != Lader::Vanilla) {
            lader.push(l);
        }
    }
    (minecraft, lader)
}

#[derive(Deserialize)]
struct Antwort<T> {
    data: T,
    pagination: Option<Blatt>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Blatt {
    total_count: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Mod {
    id: u64,
    name: String,
    #[serde(default)]
    summary: String,
    links: Option<Verweise>,
    #[serde(default)]
    download_count: f64,
    #[serde(default)]
    categories: Vec<RohKategorie>,
    class_id: Option<u32>,
    #[serde(default)]
    authors: Vec<Autor>,
    logo: Option<Bild>,
    #[serde(default)]
    screenshots: Vec<Bild>,
    date_modified: Option<String>,
    #[serde(default)]
    latest_files_indexes: Vec<Neuestes>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Verweise {
    website_url: Option<String>,
    wiki_url: Option<String>,
    issues_url: Option<String>,
    source_url: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RohKategorie {
    id: u32,
    name: String,
    #[serde(default)]
    is_class: Option<bool>,
}

#[derive(Deserialize)]
struct Autor {
    name: String,
}

#[derive(Deserialize)]
struct Bild {
    title: Option<String>,
    url: Option<String>,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Neuestes {
    game_version: String,
    file_id: u64,
    #[serde(default)]
    release_type: u32,
    mod_loader: Option<u32>,
}

impl From<Mod> for Kurzinfo {
    fn from(m: Mod) -> Self {
        let mut minecraft = vec![];
        let mut alle_lader = vec![];
        for n in m.latest_files_indexes {
            if !minecraft.contains(&n.game_version) {
                minecraft.push(n.game_version);
            }
            if let Some(l) = lader(n.mod_loader).filter(|l| !alle_lader.contains(l)) {
                alle_lader.push(l);
            }
        }
        Self {
            plattform: Plattform::CurseForge,
            projekt: m.id.to_string(),
            titel: m.name,
            beschreibung: m.summary,
            autor: m.authors.into_iter().next().map(|a| a.name),
            bild: weblink(m.logo.and_then(|b| b.url)),
            downloads: m.download_count as u64,
            geaendert: m.date_modified,
            minecraft,
            lader: alle_lader,
            kategorien: m.categories.into_iter().map(|k| k.name).collect(),
            bereich: bereich(m.class_id),
            webseite: weblink(m.links.and_then(|l| l.website_url)),
        }
    }
}

pub async fn suche(d: &Dienst, s: &Suche) -> Ergebnis<Trefferliste> {
    let anzahl = s.anzahl.clamp(1, SEITE);
    // Weiter hinten antwortet CurseForge nicht mehr.
    if s.ab > 10_000 - anzahl {
        return Ok(Trefferliste::default());
    }
    let sortierung = match s.sortierung {
        Sortierung::Relevanz => None,
        Sortierung::Downloads => Some(6),
        Sortierung::Beliebt => Some(2),
        Sortierung::Neu => Some(11),
        Sortierung::Aktualisiert => Some(3),
    };
    let mut fragen = vec![
        ("gameId", SPIEL.to_string()),
        ("classId", klasse(s.bereich).to_string()),
        ("searchFilter", s.text.clone()),
        ("index", s.ab.to_string()),
        ("pageSize", anzahl.to_string()),
    ];
    if let Some(n) = sortierung {
        fragen.push(("sortField", n.to_string()));
        fragen.push(("sortOrder", "desc".into()));
    }
    let minecraft = &s.minecraft[..s.minecraft.len().min(4)];
    if !minecraft.is_empty() {
        fragen.push(("gameVersions", json!(minecraft).to_string()));
    }
    if matches!(s.bereich, Bereich::Mod | Bereich::Modpack) {
        match &s.lader[..] {
            [] => {}
            [einer] => fragen.push(("modLoaderType", ladernummer(*einer).to_string())),
            mehrere => {
                let namen: Vec<_> = mehrere.iter().map(|l| format!("{l:?}")).collect();
                fragen.push(("modLoaderTypes", format!("[{}]", namen.join(","))));
            }
        }
    }
    if !s.kategorien.is_empty() {
        let k = zahlen(&s.kategorien[..s.kategorien.len().min(10)])?;
        fragen.push(("categoryIds", json!(k).to_string()));
    }
    let a: Antwort<Vec<Mod>> = d.holen(&["mods", "search"], &fragen).await?;
    Ok(Trefferliste {
        gesamt: a.pagination.map_or(0, |b| b.total_count),
        treffer: a.data.into_iter().map(Into::into).collect(),
    })
}

pub async fn projekt(d: &Dienst, id: &str) -> Ergebnis<Projekt> {
    zahl(id)?;
    let pfad = ["mods", id, "description"];
    let (m, text) = tokio::join!(
        d.holen::<Antwort<Mod>>(&pfad[..2], &[]),
        d.holen::<Antwort<String>>(&pfad, &[])
    );
    let mut m = m?.data;
    let link = |art, url| weblink(url).map(|url| Link { art, url });
    let links = m.links.as_mut().map_or(vec![], |l| {
        [
            link("quelltext", l.source_url.take()),
            link("fehler", l.issues_url.take()),
            link("wiki", l.wiki_url.take()),
        ]
        .into_iter()
        .flatten()
        .collect()
    });
    Ok(Projekt {
        text: text?.data,
        text_ist_html: true,
        seiten: None,
        lizenz: None,
        galerie: std::mem::take(&mut m.screenshots)
            .into_iter()
            .filter_map(|b| {
                Some(Galeriebild {
                    url: weblink(b.url)?,
                    titel: b.title,
                })
            })
            .collect(),
        links,
        mitwirkende: m
            .authors
            .iter()
            .map(|a| Mitwirkender {
                name: a.name.clone(),
                rolle: None,
                bild: None,
            })
            .collect(),
        info: m.into(),
    })
}

async fn mods(d: &Dienst, ids: &[String]) -> Ergebnis<Vec<Mod>> {
    let mut alle = vec![];
    for stapel in zahlen(ids)?.chunks(500) {
        let a: Antwort<Vec<Mod>> = d
            .senden(&["mods"], json!({"modIds": stapel, "filterPcOnly": true}))
            .await?;
        alle.extend(a.data);
    }
    Ok(alle)
}

pub async fn projekte(d: &Dienst, ids: &[String]) -> Ergebnis<Vec<Kurzinfo>> {
    Ok(mods(d, ids).await?.into_iter().map(Into::into).collect())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Roh {
    id: u64,
    mod_id: u64,
    #[serde(default)]
    display_name: String,
    file_name: String,
    #[serde(default)]
    release_type: u32,
    #[serde(default)]
    hashes: Vec<Summe>,
    #[serde(default)]
    file_date: String,
    file_length: Option<u64>,
    download_url: Option<String>,
    #[serde(default)]
    game_versions: Vec<String>,
    #[serde(default)]
    dependencies: Vec<RohAbhaengigkeit>,
    file_fingerprint: Option<u64>,
}

#[derive(Deserialize)]
struct Summe {
    value: String,
    algo: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RohAbhaengigkeit {
    mod_id: u64,
    relation_type: u32,
}

fn reife(art: u32) -> Reife {
    match art {
        3 => Reife::Alpha,
        2 => Reife::Beta,
        _ => Reife::Fertig,
    }
}

fn umwandeln(r: Roh) -> Option<Version> {
    if !name_erlaubt(&r.file_name) {
        return None;
    }
    let (minecraft, lader) = trennen(r.game_versions);
    Some(Version {
        plattform: Plattform::CurseForge,
        projekt: r.mod_id.to_string(),
        id: r.id.to_string(),
        nummer: r.display_name.clone(),
        name: r.display_name,
        reife: reife(r.release_type),
        minecraft,
        lader,
        datenpaket: false,
        veroeffentlicht: r.file_date,
        datei: Datei {
            name: r.file_name,
            url: r.download_url.filter(|u| !u.is_empty()),
            groesse: r.file_length,
            sha1: r
                .hashes
                .into_iter()
                .find(|s| s.algo == 1)
                .map(|s| s.value.to_lowercase()),
            sha512: None,
            fingerabdruck: r.file_fingerprint,
        },
        abhaengigkeiten: r
            .dependencies
            .into_iter()
            .filter_map(|a| {
                Some(Abhaengigkeit {
                    bezug: match a.relation_type {
                        2 => Bezug::Optional,
                        3 => Bezug::Noetig,
                        5 => Bezug::Unvertraeglich,
                        _ => return None,
                    },
                    projekt: Some(a.mod_id.to_string()),
                    version: None,
                    datei: None,
                })
            })
            .collect(),
    })
}

pub async fn versionen(
    d: &Dienst,
    projekt: &str,
    minecraft: Option<&str>,
    lader: &[Lader],
) -> Ergebnis<Vec<Version>> {
    zahl(projekt)?;
    // Der Filter nimmt nur einen Loader auf einmal.
    let laeufe: Vec<Option<Lader>> = match lader {
        [] => vec![None],
        l => l.iter().copied().map(Some).collect(),
    };
    let mut alle: Vec<Version> = vec![];
    for l in laeufe {
        for seite in 0..SEITEN {
            let mut fragen = vec![
                ("index", (seite * SEITE).to_string()),
                ("pageSize", SEITE.to_string()),
            ];
            if let Some(m) = minecraft {
                fragen.push(("gameVersion", m.into()));
            }
            if let Some(l) = l {
                fragen.push(("modLoaderType", ladernummer(l).to_string()));
            }
            let a: Antwort<Vec<Roh>> = d.holen(&["mods", projekt, "files"], &fragen).await?;
            let voll = a.data.len() as u32 == SEITE;
            for v in a.data.into_iter().filter_map(umwandeln) {
                if !alle.iter().any(|x| x.id == v.id) {
                    alle.push(v);
                }
            }
            if !voll {
                break;
            }
        }
    }
    Ok(alle)
}

pub async fn versionen_nach_id(d: &Dienst, ids: &[String]) -> Ergebnis<Vec<Version>> {
    let mut alle = vec![];
    for stapel in zahlen(ids)?.chunks(500) {
        let a: Antwort<Vec<Roh>> = d
            .senden(&["mods", "files"], json!({"fileIds": stapel}))
            .await?;
        alle.extend(a.data.into_iter().filter_map(umwandeln));
    }
    Ok(alle)
}

pub async fn aenderungen(d: &Dienst, v: &Version) -> Ergebnis<String> {
    let a: Antwort<String> = d
        .holen(&["mods", &v.projekt, "files", &v.id, "changelog"], &[])
        .await?;
    Ok(a.data)
}

pub async fn kategorien(d: &Dienst, bereich: Bereich) -> Ergebnis<Vec<Kategorie>> {
    let a: Antwort<Vec<RohKategorie>> = d
        .holen(
            &["categories"],
            &[
                ("gameId", SPIEL.to_string()),
                ("classId", klasse(bereich).to_string()),
            ],
        )
        .await?;
    Ok(a.data
        .into_iter()
        .filter(|k| k.is_class != Some(true))
        .map(|k| Kategorie {
            id: k.id.to_string(),
            name: k.name,
            gruppe: None,
        })
        .collect())
}

pub async fn erkennen(d: &Dienst, spuren: &[Spur]) -> Ergebnis<Vec<Option<Version>>> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Funde {
        #[serde(default)]
        exact_matches: Vec<Fund>,
    }
    #[derive(Deserialize)]
    struct Fund {
        file: Roh,
    }
    let mut nach_sha1 = HashMap::new();
    for stapel in spuren.chunks(500) {
        let abdruecke: Vec<u32> = stapel.iter().map(|s| s.fingerabdruck).collect();
        let a: Antwort<Funde> = d
            .senden(
                &["fingerprints", &SPIEL.to_string()],
                json!({"fingerprints": abdruecke}),
            )
            .await?;
        for v in a
            .data
            .exact_matches
            .into_iter()
            .filter_map(|f| umwandeln(f.file))
        {
            if let Some(s) = v.datei.sha1.clone() {
                nach_sha1.insert(s, v);
            }
        }
    }
    // 32 Bit lassen sich fälschen. Erkannt ist nur, was auch dieselbe SHA-1 hat.
    Ok(spuren
        .iter()
        .map(|s| nach_sha1.get(&s.sha1).cloned())
        .collect())
}

/// Kennung der neuesten passenden Datei je Projekt.
pub async fn neueste(
    d: &Dienst,
    ids: &[String],
    lader_erlaubt: Option<&[Lader]>,
    minecraft: &str,
) -> Ergebnis<HashMap<String, Vec<(u64, Reife)>>> {
    Ok(mods(d, ids)
        .await?
        .into_iter()
        .map(|m| {
            let passend = m
                .latest_files_indexes
                .iter()
                .filter(|n| n.game_version == minecraft)
                .filter(|n| {
                    lader_erlaubt
                        .is_none_or(|e| lader(n.mod_loader).is_some_and(|l| e.contains(&l)))
                })
                .map(|n| (n.file_id, reife(n.release_type)))
                .collect();
            (m.id.to_string(), passend)
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gemischte_versionsliste() {
        let l = [
            "1.21.1",
            "Client",
            "Fabric",
            "Java 21",
            "NeoForge",
            "1.21-Snapshot",
            "Server",
        ];
        let (m, l) = trennen(l.map(Into::into).to_vec());
        assert_eq!(m, ["1.21.1", "1.21-Snapshot"]);
        assert_eq!(l, [Lader::Fabric, Lader::NeoForge]);
    }
}
