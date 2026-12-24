//! Was die Launcher über die Herkunft ihrer Mods aufschreiben. Eine Angabe zählt nur für genau die Datei,
//! deren Prüfsumme danebensteht.

use crate::{atlauncher, curseforge, modrinth, prism, Instanz, Launcher};
use salami_daten::modell::{Inhalt, InhaltArt, Quelle};
use salami_inhalte::plattform::Spur;
use serde_json::Value;

#[derive(Clone, Debug, PartialEq)]
pub enum Projekt {
    Modrinth { projekt: String, version: String },
    CurseForge { projekt: u64, datei: u64 },
}

#[derive(Clone, Debug)]
pub struct Angabe {
    pub titel: Option<String>,
    pub projekt: Projekt,
    /// SHA-1 oder SHA-512 als Hexzahl
    pub summen: Vec<String>,
    pub fingerabdruck: Option<u64>,
}

pub fn angaben(i: &Instanz) -> Vec<Angabe> {
    match i.launcher {
        Launcher::Prism | Launcher::MultiMc => prism::angaben(&i.spielordner),
        Launcher::Modrinth => modrinth::angaben(&i.ordner),
        Launcher::CurseForge => curseforge::angaben(&i.ordner),
        Launcher::AtLauncher => atlauncher::angaben(&i.ordner),
    }
}

/// Kennungen landen in Adressen.
pub fn modrinth_projekt(projekt: &Value, version: &Value) -> Option<Projekt> {
    let id = |w: &Value| {
        let t = w.as_str()?;
        let gut = !t.is_empty() && t.len() <= 64 && t.bytes().all(|b| b.is_ascii_alphanumeric());
        gut.then(|| t.to_owned())
    };
    Some(Projekt::Modrinth {
        projekt: id(projekt)?,
        version: id(version)?,
    })
}

impl Angabe {
    fn passt(&self, spur: &Spur, sha512: &str) -> bool {
        let gleich =
            |s: &String| s.eq_ignore_ascii_case(&spur.sha1) || s.eq_ignore_ascii_case(sha512);
        // Der Fingerabdruck ist kurz; eine echte Prüfsumme daneben entscheidet.
        if self.summen.is_empty() {
            self.fingerabdruck == Some(spur.fingerabdruck.into())
        } else {
            self.summen.iter().any(gleich)
        }
    }
}

/// Eintrag nach den Angaben des alten Launchers. Die Adresse zum Laden holt später die Plattform selbst.
pub fn eintrag(
    angaben: &[Angabe],
    art: InhaltArt,
    datei: &str,
    spur: &Spur,
    sha512: &str,
) -> Option<Inhalt> {
    let a = angaben.iter().find(|a| a.passt(spur, sha512))?;
    let quelle = match &a.projekt {
        Projekt::Modrinth { projekt, version } => Quelle::Modrinth {
            project_id: projekt.clone(),
            version_id: version.clone(),
            file_name: datei.into(),
            download_url: None,
            file_hash_sha1: Some(spur.sha1.clone()),
            file_hash_sha512: Some(sha512.into()),
            weitere: Default::default(),
        },
        Projekt::CurseForge {
            projekt,
            datei: nummer,
        } => Quelle::CurseForge {
            project_id: *projekt,
            file_id: *nummer,
            file_name: datei.into(),
            download_url: None,
            file_hash_sha1: Some(spur.sha1.clone()),
            file_fingerprint: Some(spur.fingerabdruck.into()),
            weitere: Default::default(),
        },
    };
    let mut i = Inhalt::neu(art, quelle);
    i.display_name = a.titel.clone();
    Some(i)
}
