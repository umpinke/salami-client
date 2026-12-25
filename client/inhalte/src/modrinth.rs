//! Modrinth API v2, nach docs.modrinth.com.

use crate::archiv::name_erlaubt;
use crate::netz::Dienst;
use crate::plattform::*;
use crate::Ergebnis;
use salami_daten::modell::Lader;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;

/// So viele Kennungen passen bequem in eine Adresse.
const STAPEL: usize = 100;

fn typ(b: Bereich) -> &'static str {
    match b {
        Bereich::Mod => "mod",
        Bereich::Ressourcenpaket => "resourcepack",
        Bereich::Shader => "shader",
        Bereich::Datenpaket => "datapack",
        Bereich::Modpack => "modpack",
    }
}

fn bereich(typ: &str) -> Option<Bereich> {
    [
        Bereich::Mod,
        Bereich::Ressourcenpaket,
        Bereich::Shader,
        Bereich::Datenpaket,
        Bereich::Modpack,
    ]
    .into_iter()
    .find(|b| self::typ(*b) == typ)
}

/// Modrinth mischt Loader und Kategorien.
fn trennen(namen: Vec<String>) -> (Vec<Lader>, Vec<String>) {
    let mut lader = vec![];
    let mut rest = vec![];
    for n in namen {
        match n.parse() {
            Ok(l) => lader.push(l),
            Err(_) => rest.push(n),
        }
    }
    (lader, rest)
}

#[derive(Deserialize)]
struct Suchantwort {
    hits: Vec<Info>,
    total_hits: u64,
}

/// Suchtreffer und Projekt sind fast gleich aufgebaut.
#[derive(Deserialize)]
struct Info {
    #[serde(alias = "project_id")]
    id: String,
    slug: Option<String>,
    #[serde(default)]
    project_type: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    description: String,
    author: Option<String>,
    icon_url: Option<String>,
    #[serde(default)]
    downloads: u64,
    updated: Option<String>,
    date_modified: Option<String>,
    game_versions: Option<Vec<String>>,
    /// Im Treffer Minecraft-Versionen, im Projekt dagegen Kennungen.
    #[serde(default)]
    versions: Vec<String>,
    #[serde(default)]
    categories: Vec<String>,
    #[serde(default)]
    loaders: Vec<String>,
}

impl From<Info> for Kurzinfo {
    fn from(i: Info) -> Self {
        let (lader, kategorien) = trennen([i.categories, i.loaders].concat());
        Self {
            plattform: Plattform::Modrinth,
            webseite: Some(format!(
                "https://modrinth.com/project/{}",
                i.slug.as_ref().unwrap_or(&i.id)
            )),
            projekt: i.id,
            titel: i.title,
            beschreibung: i.description,
            autor: i.author,
            bild: weblink(i.icon_url),
            downloads: i.downloads,
            geaendert: i.updated.or(i.date_modified),
            minecraft: i.game_versions.unwrap_or(i.versions),
            lader,
            kategorien,
            bereich: bereich(&i.project_type),
        }
    }
}

pub async fn suche(d: &Dienst, s: &Suche) -> Ergebnis<Trefferliste> {
    let mut facetten = vec![vec![format!("project_type:{}", typ(s.bereich))]];
    let mut oder = |name: &str, werte: Vec<&str>| {
        if !werte.is_empty() {
            facetten.push(werte.iter().map(|w| format!("{name}:{w}")).collect());
        }
    };
    oder("versions", s.minecraft.iter().map(|m| m.as_str()).collect());
    if matches!(s.bereich, Bereich::Mod | Bereich::Modpack) {
        oder("categories", s.lader.iter().map(|l| l.als_text()).collect());
    }
    for k in &s.kategorien {
        oder("categories", vec![k]);
    }
    const BEIDE: [&str; 5] = [
        "client_and_server",
        "client_only_server_optional",
        "server_only_client_optional",
        "client_or_server",
        "client_or_server_prefers_both",
    ];
    if let Some(seite) = s.seite {
        let nur: &[&str] = match seite {
            Seite::Client => &["client_only", "singleplayer_only"],
            Seite::Server => &["server_only", "dedicated_server_only"],
        };
        oder("environment", [&BEIDE, nur].concat());
    }
    let sortierung = match s.sortierung {
        Sortierung::Relevanz => "relevance",
        Sortierung::Downloads => "downloads",
        Sortierung::Beliebt => "follows",
        Sortierung::Neu => "newest",
        Sortierung::Aktualisiert => "updated",
    };
    let a: Suchantwort = d
        .holen(
            &["search"],
            &[
                ("query", s.text.clone()),
                ("facets", json!(facetten).to_string()),
                ("index", sortierung.into()),
                ("offset", s.ab.to_string()),
                ("limit", s.anzahl.clamp(1, 100).to_string()),
            ],
        )
        .await?;
    Ok(Trefferliste {
        treffer: a.hits.into_iter().map(Into::into).collect(),
        gesamt: a.total_hits,
    })
}

pub async fn projekt(d: &Dienst, id: &str) -> Ergebnis<Projekt> {
    #[derive(Deserialize)]
    struct Voll {
        #[serde(flatten)]
        info: Info,
        #[serde(default)]
        body: String,
        license: Option<Lizenz>,
        #[serde(default)]
        gallery: Vec<Bild>,
        source_url: Option<String>,
        issues_url: Option<String>,
        wiki_url: Option<String>,
        discord_url: Option<String>,
        client_side: Option<String>,
        server_side: Option<String>,
    }
    #[derive(Deserialize)]
    struct Lizenz {
        id: String,
        #[serde(default)]
        name: String,
    }
    #[derive(Deserialize)]
    struct Bild {
        url: String,
        title: Option<String>,
    }
    #[derive(Deserialize)]
    struct Mitglied {
        user: Benutzer,
        role: Option<String>,
    }
    #[derive(Deserialize)]
    struct Benutzer {
        username: String,
        avatar_url: Option<String>,
    }
    let pfad = ["project", id, "members"];
    let (p, m) = tokio::join!(
        d.holen::<Voll>(&pfad[..2], &[]),
        d.holen::<Vec<Mitglied>>(&pfad, &[])
    );
    let p = p?;
    let link = |art, url| weblink(url).map(|url| Link { art, url });
    Ok(Projekt {
        info: p.info.into(),
        text: p.body,
        text_ist_html: false,
        seiten: Seiten::neu(p.client_side.as_deref(), p.server_side.as_deref()),
        lizenz: p
            .license
            .map(|l| if l.name.is_empty() { l.id } else { l.name }),
        galerie: p
            .gallery
            .into_iter()
            .filter_map(|b| {
                Some(Galeriebild {
                    url: weblink(Some(b.url))?,
                    titel: b.title,
                })
            })
            .collect(),
        links: [
            link("quelltext", p.source_url),
            link("fehler", p.issues_url),
            link("wiki", p.wiki_url),
            link("discord", p.discord_url),
        ]
        .into_iter()
        .flatten()
        .collect(),
        // Ohne Team bleibt die Seite trotzdem brauchbar.
        mitwirkende: m
            .unwrap_or_default()
            .into_iter()
            .map(|m| Mitwirkender {
                name: m.user.username,
                rolle: m.role,
                bild: weblink(m.user.avatar_url),
            })
            .collect(),
    })
}

pub async fn projekte(d: &Dienst, ids: &[String]) -> Ergebnis<Vec<Kurzinfo>> {
    let mut alle = vec![];
    for stapel in ids.chunks(STAPEL) {
        let l: Vec<Info> = d
            .holen(&["projects"], &[("ids", json!(stapel).to_string())])
            .await?;
        alle.extend(l.into_iter().map(Into::into));
    }
    Ok(alle)
}

#[derive(Clone, Deserialize)]
struct Roh {
    id: String,
    project_id: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    version_number: String,
    #[serde(default)]
    version_type: String,
    #[serde(default)]
    game_versions: Vec<String>,
    #[serde(default)]
    loaders: Vec<String>,
    #[serde(default)]
    date_published: String,
    #[serde(default)]
    files: Vec<RohDatei>,
    #[serde(default)]
    dependencies: Vec<RohAbhaengigkeit>,
}

#[derive(Clone, Deserialize)]
struct RohDatei {
    hashes: HashMap<String, String>,
    url: String,
    filename: String,
    #[serde(default)]
    primary: bool,
    size: u64,
}

#[derive(Clone, Deserialize)]
struct RohAbhaengigkeit {
    version_id: Option<String>,
    project_id: Option<String>,
    file_name: Option<String>,
    dependency_type: String,
}

/// `sha1` wählt genau diese Datei der Version, sonst zählt die Hauptdatei.
fn umwandeln(r: Roh, sha1: Option<&str>) -> Option<Version> {
    let nummer = match sha1 {
        Some(s) => r
            .files
            .iter()
            .position(|f| f.hashes.get("sha1").is_some_and(|h| h == s))?,
        None => r.files.iter().position(|f| f.primary).unwrap_or(0),
    };
    let datei = r.files.into_iter().nth(nummer)?;
    if !name_erlaubt(&datei.filename) {
        return None;
    }
    let (lader, rest) = trennen(r.loaders);
    let mut summen = datei.hashes;
    Some(Version {
        plattform: Plattform::Modrinth,
        projekt: r.project_id,
        id: r.id,
        name: r.name,
        nummer: r.version_number,
        reife: match r.version_type.as_str() {
            "alpha" => Reife::Alpha,
            "beta" => Reife::Beta,
            _ => Reife::Fertig,
        },
        minecraft: r.game_versions,
        lader,
        datenpaket: rest.iter().any(|l| l == "datapack"),
        veroeffentlicht: r.date_published,
        datei: Datei {
            name: datei.filename,
            url: Some(datei.url),
            groesse: Some(datei.size),
            sha1: summen.remove("sha1"),
            sha512: summen.remove("sha512"),
            fingerabdruck: None,
        },
        abhaengigkeiten: r
            .dependencies
            .into_iter()
            .filter_map(|a| {
                Some(Abhaengigkeit {
                    bezug: match a.dependency_type.as_str() {
                        "required" => Bezug::Noetig,
                        "optional" => Bezug::Optional,
                        "incompatible" => Bezug::Unvertraeglich,
                        _ => return None,
                    },
                    projekt: a.project_id,
                    version: a.version_id,
                    datei: a.file_name,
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
    let mut fragen = vec![("include_changelog", "false".to_owned())];
    if let Some(m) = minecraft {
        fragen.push(("game_versions", json!([m]).to_string()));
    }
    if !lader.is_empty() {
        fragen.push(("loaders", json!(lader).to_string()));
    }
    let l: Vec<Roh> = d.holen(&["project", projekt, "version"], &fragen).await?;
    Ok(l.into_iter().filter_map(|r| umwandeln(r, None)).collect())
}

pub async fn versionen_nach_id(d: &Dienst, ids: &[String]) -> Ergebnis<Vec<Version>> {
    let mut alle = vec![];
    for stapel in ids.chunks(STAPEL) {
        let l: Vec<Roh> = d
            .holen(&["versions"], &[("ids", json!(stapel).to_string())])
            .await?;
        alle.extend(l.into_iter().filter_map(|r| umwandeln(r, None)));
    }
    Ok(alle)
}

pub async fn aenderungen(d: &Dienst, id: &str) -> Ergebnis<String> {
    let v: Value = d.holen(&["version", id], &[]).await?;
    Ok(v["changelog"].as_str().unwrap_or_default().into())
}

pub async fn kategorien(d: &Dienst, bereich: Bereich) -> Ergebnis<Vec<Kategorie>> {
    #[derive(Deserialize)]
    struct Roh {
        name: String,
        project_type: String,
        header: Option<String>,
    }
    // Datenpakete haben dieselben Kategorien wie Mods.
    let gesucht = match bereich {
        Bereich::Datenpaket => "mod",
        b => typ(b),
    };
    let l: Vec<Roh> = d.holen(&["tag", "category"], &[]).await?;
    Ok(l.into_iter()
        .filter(|k| k.project_type == gesucht)
        .map(|k| Kategorie {
            id: k.name.clone(),
            name: k.name,
            gruppe: k.header,
        })
        .collect())
}

pub async fn erkennen(d: &Dienst, spuren: &[Spur]) -> Ergebnis<Vec<Option<Version>>> {
    let mut alle = vec![];
    for stapel in spuren.chunks(500) {
        let summen: Vec<&str> = stapel.iter().map(|s| s.sha1.as_str()).collect();
        let gefunden: HashMap<String, Roh> = d
            .senden(
                &["version_files"],
                json!({"hashes": summen, "algorithm": "sha1"}),
            )
            .await?;
        alle.extend(
            stapel
                .iter()
                .map(|s| umwandeln(gefunden.get(&s.sha1).cloned()?, Some(&s.sha1))),
        );
    }
    Ok(alle)
}

/// Neueste passende Version je SHA-1 der vorhandenen Datei.
pub async fn neueste(
    d: &Dienst,
    sha1: &[&str],
    lader: &[&str],
    minecraft: &str,
    reife: Reife,
) -> Ergebnis<HashMap<String, Version>> {
    let arten = &["release", "beta", "alpha"][..match reife {
        Reife::Fertig => 1,
        Reife::Beta => 2,
        Reife::Alpha => 3,
    }];
    let mut alle = HashMap::new();
    for stapel in sha1.chunks(500) {
        let gefunden: HashMap<String, Roh> = d
            .senden(
                &["version_files", "update"],
                json!({"hashes": stapel, "algorithm": "sha1", "loaders": lader,
                    "game_versions": [minecraft], "version_types": arten}),
            )
            .await?;
        alle.extend(
            gefunden
                .into_iter()
                .filter_map(|(s, r)| Some((s, umwandeln(r, None)?))),
        );
    }
    Ok(alle)
}
