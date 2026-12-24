use crate::laden::json_lesen;
use crate::manifest::Manifest;
use crate::pfade::name_pruefen;
use crate::{datei, Ergebnis, Fehler, Kern};
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Versionsliste {
    pub latest: Neueste,
    pub versions: Vec<Version>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Neueste {
    pub release: String,
    pub snapshot: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    pub id: String,
    /// `release`, `snapshot`, `old_beta`, `old_alpha`
    #[serde(rename = "type")]
    pub art: String,
    /// Nur zum Laden, die Oberfläche braucht beides nicht.
    #[serde(skip_serializing)]
    pub url: String,
    #[serde(skip_serializing)]
    pub sha1: String,
    pub release_time: String,
}

impl Kern {
    pub async fn versionsliste(&self) -> Ergebnis<Versionsliste> {
        self.liste(Duration::from_secs(300)).await
    }

    async fn liste(&self, frist: Duration) -> Ergebnis<Versionsliste> {
        let speicher = self.ordner.versionen().join("version_manifest_v2.json");
        self.lader
            .json_gemerkt(&self.adressen.versionsliste, &speicher, frist)
            .await
    }

    /// Manifest einer Minecraft-Version. Schon Installiertes geht auch offline.
    pub async fn version(&self, id: &str) -> Ergebnis<Manifest> {
        name_pruefen(id)?;
        let pfad = self.ordner.version(id).join(format!("{id}.json"));
        let lokal = std::fs::read(&pfad).ok();
        let lokal_lesen = || -> Option<Manifest> {
            let m: Manifest = serde_json::from_slice(lokal.as_ref()?).ok()?;
            (m.id == id).then_some(m)
        };
        let finden = |l: Versionsliste| l.versions.into_iter().find(|v| v.id == id);

        let mut eintrag = self.liste(Duration::from_secs(6 * 3600)).await.map(finden);
        if matches!(eintrag, Ok(None)) {
            eintrag = self.liste(Duration::ZERO).await.map(finden);
        }
        let eintrag = match eintrag {
            Ok(Some(e)) => e,
            Ok(None) => {
                return Err(Fehler::VersionUnbekannt { version: id.into() });
            }
            Err(e) if e.ist_netz() => {
                return lokal_lesen().ok_or(Fehler::VersionOffline { version: id.into() });
            }
            Err(e) => return Err(e),
        };
        if lokal
            .as_ref()
            .is_some_and(|d| datei::sha1_hex(d) == eintrag.sha1)
        {
            if let Some(m) = lokal_lesen() {
                return Ok(m);
            }
        }
        let daten = match self.lader.bytes(&eintrag.url).await {
            Ok(d) => d,
            Err(e) if e.ist_netz() => {
                return lokal_lesen().ok_or(Fehler::VersionOffline { version: id.into() });
            }
            Err(e) => return Err(e),
        };
        if datei::sha1_hex(&daten) != eintrag.sha1 {
            return lokal_lesen().ok_or(Fehler::Beschaedigt {
                datei: format!("{id}.json"),
            });
        }
        let m = json_lesen(&eintrag.url, &daten)?;
        datei::schreiben(&pfad, &daten)?;
        Ok(m)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn form_fuer_die_oberflaeche() {
        let mojang = json!({
            "latest": {"release": "1.21", "snapshot": "1.21"},
            "versions": [{"id": "1.21", "type": "release", "url": "https://x", "sha1": "00",
                "releaseTime": "2024-06-13T08:24:03+00:00"}],
        });
        let liste: Versionsliste = serde_json::from_value(mojang).unwrap();
        let v = &serde_json::to_value(&liste).unwrap()["versions"][0];
        let soll =
            json!({"id": "1.21", "type": "release", "releaseTime": "2024-06-13T08:24:03+00:00"});
        assert_eq!(*v, soll);
    }
}
