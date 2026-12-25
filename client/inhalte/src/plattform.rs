//! Gemeinsame Sicht auf Modrinth und CurseForge.

use crate::fingerabdruck::fingerabdruck;
use crate::netz::{client, Dienst};
use crate::{curseforge, modrinth, Ergebnis, Fehler};
use salami_core::laden::Lader as Downloads;
use salami_core::Ordner;
use salami_daten::modell::{Inhalt, InhaltArt, Lader, Quelle};
use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};
use std::fs::File;
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Plattform {
    Modrinth,
    CurseForge,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Bereich {
    #[default]
    Mod,
    Ressourcenpaket,
    Shader,
    Datenpaket,
    Modpack,
}

impl From<InhaltArt> for Bereich {
    fn from(a: InhaltArt) -> Self {
        match a {
            InhaltArt::Mod => Self::Mod,
            InhaltArt::Ressourcenpaket => Self::Ressourcenpaket,
            InhaltArt::Shader => Self::Shader,
            InhaltArt::Datenpaket => Self::Datenpaket,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Sortierung {
    #[default]
    Relevanz,
    Downloads,
    Beliebt,
    Neu,
    Aktualisiert,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Seite {
    Client,
    Server,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Suche {
    pub text: String,
    pub bereich: Bereich,
    /// Eine davon genügt; ebenso bei `lader`.
    pub minecraft: Vec<String>,
    pub lader: Vec<Lader>,
    /// Kennungen aus [`Dienste::kategorien`]; alle müssen passen (CurseForge: eine genügt).
    pub kategorien: Vec<String>,
    /// CurseForge kennt diesen Filter nicht und übergeht ihn.
    pub seite: Option<Seite>,
    pub sortierung: Sortierung,
    pub ab: u32,
    pub anzahl: u32,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Trefferliste {
    pub treffer: Vec<Kurzinfo>,
    pub gesamt: u64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Kurzinfo {
    pub plattform: Plattform,
    pub projekt: String,
    pub titel: String,
    pub beschreibung: String,
    pub autor: Option<String>,
    pub bild: Option<String>,
    pub downloads: u64,
    pub geaendert: Option<String>,
    pub minecraft: Vec<String>,
    pub lader: Vec<Lader>,
    pub kategorien: Vec<String>,
    pub bereich: Option<Bereich>,
    /// Seite im Browser
    pub webseite: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Projekt {
    pub info: Kurzinfo,
    /// Fremder Text, vor dem Anzeigen bereinigen. Modrinth schickt Markdown, CurseForge HTML.
    pub text: String,
    pub text_ist_html: bool,
    /// Fehlt, wenn die Plattform dazu nichts sagt.
    pub seiten: Option<Seiten>,
    pub lizenz: Option<String>,
    pub galerie: Vec<Galeriebild>,
    pub links: Vec<Link>,
    pub mitwirkende: Vec<Mitwirkender>,
}

/// Ob ein Projekt im Spiel des Spielers und auf dem Server gebraucht wird
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct Seiten {
    pub client: Bedarf,
    pub server: Bedarf,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Bedarf {
    Noetig,
    Moeglich,
    Nie,
}

impl Seiten {
    /// Mit den Angaben von Modrinth; nur, wenn beide bekannt sind.
    pub(crate) fn neu(client: Option<&str>, server: Option<&str>) -> Option<Self> {
        let bedarf = |t: Option<&str>| match t? {
            "required" => Some(Bedarf::Noetig),
            "optional" => Some(Bedarf::Moeglich),
            "unsupported" => Some(Bedarf::Nie),
            _ => None,
        };
        let s = Self {
            client: bedarf(client)?,
            server: bedarf(server)?,
        };
        // „Nirgends“ ist keine Auskunft.
        (s.client != Bedarf::Nie || s.server != Bedarf::Nie).then_some(s)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Galeriebild {
    pub url: String,
    pub titel: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Link {
    /// `quelltext`, `fehler`, `wiki` oder `discord`
    pub art: &'static str,
    pub url: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Mitwirkender {
    pub name: String,
    pub rolle: Option<String>,
    pub bild: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Kategorie {
    pub id: String,
    pub name: String,
    /// Überschrift, unter der sie steht
    pub gruppe: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Reife {
    Alpha,
    Beta,
    Fertig,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Version {
    pub plattform: Plattform,
    pub projekt: String,
    pub id: String,
    pub name: String,
    pub nummer: String,
    pub reife: Reife,
    pub minecraft: Vec<String>,
    pub lader: Vec<Lader>,
    /// Modrinth führt Datenpakete als eigene Loader-Angabe.
    pub datenpaket: bool,
    pub veroeffentlicht: String,
    pub datei: Datei,
    pub abhaengigkeiten: Vec<Abhaengigkeit>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Datei {
    pub name: String,
    /// Fehlt, wenn der Autor bei CurseForge Downloads außerhalb der Webseite sperrt.
    pub url: Option<String>,
    pub groesse: Option<u64>,
    pub sha1: Option<String>,
    pub sha512: Option<String>,
    pub fingerabdruck: Option<u64>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Bezug {
    Noetig,
    Optional,
    Unvertraeglich,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Abhaengigkeit {
    pub bezug: Bezug,
    /// Fehlt, wenn nur eine Version oder nur ein Dateiname angegeben ist.
    pub projekt: Option<String>,
    pub version: Option<String>,
    pub datei: Option<String>,
}

impl Version {
    /// Läuft diese Version mit diesem Minecraft und diesem Modloader?
    pub fn passt(&self, art: InhaltArt, minecraft: &str, lader: Lader) -> bool {
        self.minecraft.iter().any(|m| m == minecraft)
            && match art {
                InhaltArt::Mod => passende_lader(lader).iter().any(|l| self.lader.contains(l)),
                InhaltArt::Datenpaket => self.datenpaket || self.plattform == Plattform::CurseForge,
                _ => true,
            }
    }

    /// Eintrag fürs Profil.
    pub fn inhalt(&self, art: InhaltArt, titel: &str) -> Ergebnis<Inhalt> {
        let d = &self.datei;
        let quelle = match self.plattform {
            Plattform::Modrinth => Quelle::Modrinth {
                project_id: self.projekt.clone(),
                version_id: self.id.clone(),
                file_name: d.name.clone(),
                download_url: d.url.clone(),
                file_hash_sha1: d.sha1.clone(),
                file_hash_sha512: d.sha512.clone(),
                weitere: Default::default(),
            },
            Plattform::CurseForge => Quelle::CurseForge {
                project_id: curseforge::zahl(&self.projekt)?,
                file_id: curseforge::zahl(&self.id)?,
                file_name: d.name.clone(),
                download_url: d.url.clone(),
                file_hash_sha1: d.sha1.clone(),
                file_fingerprint: d.fingerabdruck,
                weitere: Default::default(),
            },
        };
        let mut i = Inhalt::neu(art, quelle);
        i.display_name = Some(titel.into());
        i.version = Some(self.nummer.clone());
        i.game_versions = self.minecraft.clone();
        i.loader = self.lader.first().copied();
        Ok(i)
    }
}

/// Quilt lädt auch Fabric-Mods.
pub fn passende_lader(lader: Lader) -> &'static [Lader] {
    match lader {
        Lader::Vanilla => &[],
        Lader::Fabric => &[Lader::Fabric],
        Lader::Quilt => &[Lader::Quilt, Lader::Fabric],
        Lader::Forge => &[Lader::Forge],
        Lader::NeoForge => &[Lader::NeoForge],
    }
}

/// Fremde Links dürfen im Browser landen, aber nur echte Webadressen.
pub(crate) fn weblink(url: Option<String>) -> Option<String> {
    url.filter(|u| u.starts_with("https://") || u.starts_with("http://"))
}

/// Woran Plattformen eine Datei wiedererkennen.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Spur {
    pub sha1: String,
    pub fingerabdruck: u32,
}

impl Spur {
    pub fn von_datei(pfad: &Path) -> Ergebnis<Self> {
        let fehler = |e| Fehler::datei(pfad, e);
        let mut datei = File::open(pfad).map_err(fehler)?;
        let mut sha1 = Sha1::new();
        std::io::copy(&mut datei, &mut sha1).map_err(fehler)?;
        Ok(Self {
            sha1: hex(&sha1.finalize()),
            fingerabdruck: fingerabdruck(&datei).map_err(fehler)?,
        })
    }

    pub(crate) fn von_bytes(daten: &[u8]) -> Self {
        Self {
            sha1: salami_core::datei::sha1_hex(daten),
            fingerabdruck: fingerabdruck(std::io::Cursor::new(daten)).unwrap_or_default(),
        }
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Ergebnis je gefragter Datei in derselben Reihenfolge, dazu ausgefallene Plattformen.
#[derive(Debug, Default)]
pub struct Erkannt {
    pub versionen: Vec<Option<Version>>,
    pub fehler: Vec<(Plattform, Fehler)>,
}

/// Adressen der Dienste; in Tests zeigen sie auf einen lokalen Server.
#[derive(Clone)]
pub struct Adressen {
    pub modrinth: String,
    pub curseforge: String,
    /// Kommt beim Bauen aus `SALAMI_CURSEFORGE_KEY`.
    pub curseforge_schluessel: Option<String>,
    /// Von hier dürfen Modpacks Dateien nachladen (Liste aus der Modrinth-Doku).
    pub pack_rechner: Vec<String>,
}

impl Default for Adressen {
    fn default() -> Self {
        Self {
            modrinth: "https://api.modrinth.com/v2".into(),
            curseforge: "https://api.curseforge.com/v1".into(),
            curseforge_schluessel: option_env!("SALAMI_CURSEFORGE_KEY").map(Into::into),
            pack_rechner: [
                "cdn.modrinth.com",
                "github.com",
                "raw.githubusercontent.com",
                "gitlab.com",
            ]
            .map(Into::into)
            .to_vec(),
        }
    }
}

/// Zugang zu beiden Plattformen. Billig zu klonen; Abbruch und Fortschritt kommen vom Lader.
#[derive(Clone)]
pub struct Dienste {
    pub(crate) modrinth: Dienst,
    pub(crate) curseforge: Dienst,
    pub(crate) lader: Downloads,
    pub(crate) mods: PathBuf,
    pub(crate) pack_rechner: Vec<String>,
}

impl Dienste {
    pub fn neu(ordner: &Ordner, adressen: &Adressen, lader: Downloads) -> Ergebnis<Self> {
        let client = client()?;
        let dienst = |basis: &str| {
            let mut d = Dienst::neu(client.clone(), basis, lader.abbruch.clone())?;
            d.pause = lader.pause;
            Ok::<_, Fehler>(d)
        };
        Ok(Self {
            modrinth: dienst(&adressen.modrinth)?,
            curseforge: dienst(&adressen.curseforge)?
                .mit_schluessel(adressen.curseforge_schluessel.as_deref()),
            mods: ordner.mods(),
            pack_rechner: adressen.pack_rechner.clone(),
            lader: lader.curseforge_schluessel(adressen.curseforge_schluessel.as_deref()),
        })
    }

    pub async fn suche(&self, plattform: Plattform, s: &Suche) -> Ergebnis<Trefferliste> {
        match plattform {
            Plattform::Modrinth => modrinth::suche(&self.modrinth, s).await,
            Plattform::CurseForge => curseforge::suche(self.cf()?, s).await,
        }
    }

    /// Beide gleichzeitig; jede antwortet oder scheitert für sich.
    pub async fn suche_ueberall(&self, s: &Suche) -> [(Plattform, Ergebnis<Trefferliste>); 2] {
        let (m, c) = tokio::join!(
            self.suche(Plattform::Modrinth, s),
            self.suche(Plattform::CurseForge, s)
        );
        [(Plattform::Modrinth, m), (Plattform::CurseForge, c)]
    }

    pub async fn projekt(&self, plattform: Plattform, id: &str) -> Ergebnis<Projekt> {
        match plattform {
            Plattform::Modrinth => modrinth::projekt(&self.modrinth, id).await,
            Plattform::CurseForge => curseforge::projekt(self.cf()?, id).await,
        }
    }

    /// Kurzangaben zu mehreren Projekten; Unbekannte fehlen.
    pub async fn projekte(&self, plattform: Plattform, ids: &[String]) -> Ergebnis<Vec<Kurzinfo>> {
        if ids.is_empty() {
            return Ok(vec![]);
        }
        match plattform {
            Plattform::Modrinth => modrinth::projekte(&self.modrinth, ids).await,
            Plattform::CurseForge => curseforge::projekte(self.cf()?, ids).await,
        }
    }

    /// Versionen eines Projekts, neueste zuerst. Leere Angaben filtern nicht.
    pub async fn versionen(
        &self,
        plattform: Plattform,
        projekt: &str,
        minecraft: Option<&str>,
        lader: &[Lader],
    ) -> Ergebnis<Vec<Version>> {
        let mut v = match plattform {
            Plattform::Modrinth => {
                modrinth::versionen(&self.modrinth, projekt, minecraft, lader).await?
            }
            Plattform::CurseForge => {
                curseforge::versionen(self.cf()?, projekt, minecraft, lader).await?
            }
        };
        v.sort_by(|a, b| b.veroeffentlicht.cmp(&a.veroeffentlicht));
        Ok(v)
    }

    /// Einzelne Versionen nach Kennung; Unbekannte fehlen.
    pub async fn versionen_nach_id(
        &self,
        plattform: Plattform,
        ids: &[String],
    ) -> Ergebnis<Vec<Version>> {
        if ids.is_empty() {
            return Ok(vec![]);
        }
        match plattform {
            Plattform::Modrinth => modrinth::versionen_nach_id(&self.modrinth, ids).await,
            Plattform::CurseForge => curseforge::versionen_nach_id(self.cf()?, ids).await,
        }
    }

    /// Änderungstext; Modrinth schickt Markdown, CurseForge HTML. Vor dem Anzeigen bereinigen.
    pub async fn aenderungen(&self, v: &Version) -> Ergebnis<String> {
        match v.plattform {
            Plattform::Modrinth => modrinth::aenderungen(&self.modrinth, &v.id).await,
            Plattform::CurseForge => curseforge::aenderungen(self.cf()?, v).await,
        }
    }

    pub async fn kategorien(
        &self,
        plattform: Plattform,
        bereich: Bereich,
    ) -> Ergebnis<Vec<Kategorie>> {
        match plattform {
            Plattform::Modrinth => modrinth::kategorien(&self.modrinth, bereich).await,
            Plattform::CurseForge => curseforge::kategorien(self.cf()?, bereich).await,
        }
    }

    /// Ordnet Dateien ihren Projekten zu, erst bei Modrinth, den Rest bei CurseForge.
    pub async fn erkennen(&self, spuren: &[Spur]) -> Erkannt {
        let mut e = Erkannt {
            versionen: vec![None; spuren.len()],
            fehler: vec![],
        };
        if spuren.is_empty() {
            return e;
        }
        match modrinth::erkennen(&self.modrinth, spuren).await {
            Ok(v) => e.versionen = v,
            Err(f) => e.fehler.push((Plattform::Modrinth, f)),
        }
        let offen: Vec<usize> = (0..spuren.len())
            .filter(|i| e.versionen[*i].is_none())
            .collect();
        if offen.is_empty() || !self.curseforge.hat_schluessel() {
            return e;
        }
        let rest: Vec<Spur> = offen.iter().map(|i| spuren[*i].clone()).collect();
        match curseforge::erkennen(&self.curseforge, &rest).await {
            Ok(v) => offen.iter().zip(v).for_each(|(i, v)| e.versionen[*i] = v),
            Err(f) => e.fehler.push((Plattform::CurseForge, f)),
        }
        e
    }

    pub(crate) fn cf(&self) -> Ergebnis<&Dienst> {
        if self.curseforge.hat_schluessel() {
            Ok(&self.curseforge)
        } else {
            Err(Fehler::KeinSchluessel)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seiten_nur_mit_beiden_angaben() {
        assert_eq!(
            Seiten::neu(Some("required"), Some("unsupported")),
            Some(Seiten {
                client: Bedarf::Noetig,
                server: Bedarf::Nie
            })
        );
        for (c, s) in [
            (Some("required"), Some("unknown")),
            (None, Some("optional")),
            (Some("unsupported"), Some("unsupported")),
        ] {
            assert_eq!(Seiten::neu(c, s), None);
        }
    }
}
