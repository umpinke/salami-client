//! Verbindet die Salami-Dienste mit Konten, Profilen und Spielen.

use crate::laeufe::dauer;
use crate::{im_hintergrund, App, Ergebnis, Modpackdatei, Vorgang};
use salami_auth::{Abbruch, Geheim, Kontenverwaltung};
use salami_core::lauf::Lauf;
use salami_core::Kern;
use salami_daten::einstellungen::Einstellungsdatei;
use salami_daten::modell::{InhaltArt, Lader, Quelle};
use salami_daten::Daten;
use salami_dienste::app::Screenshot;
use salami_dienste::spielzeit::Sitzung;
use salami_dienste::teilen::{Freigabe, Geteilt, Teilcode};
use salami_dienste::{Aktiv, Ausweis, Code, Umfeld};
use salami_inhalte::modpack::Format;
use salami_inhalte::plattform::Plattform;
use salami_inhalte::schreiben::{beschreibung, Export};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::ErrorKind;
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use uuid::Uuid;

/// Wer spielt, steht nicht im Lauf selbst.
const SPIELER: &str = "spieler.json";
/// Liegt im Laufordner, sobald die Dienste die Spielzeit haben.
const GEMELDET: &str = "gemeldet";

pub(crate) struct Kontenausweis(pub Arc<Kontenverwaltung>);

impl Ausweis for Kontenausweis {
    fn aktiv(&self) -> salami_dienste::Ergebnis<Option<Aktiv>> {
        let Some(k) = self.0.konten()?.into_iter().find(|k| k.aktiv) else {
            return Ok(None);
        };
        Ok(Some(Aktiv {
            abgelaufen: self.0.neuanmeldung_noetig(k.id)?,
            uuid: k.id,
            name: k.name,
        }))
    }

    fn beitritt(&self, spieler: Uuid) -> salami_dienste::Ergebnis<(String, Geheim)> {
        let s = self.0.spielstart(Some(spieler), &Abbruch::neu())?;
        // Gibt es das Konto nicht mehr, käme hier das aktive.
        if s.id != spieler {
            return Err(Code::KeinKonto.into());
        }
        match s.hinweis {
            // Mit einem abgelaufenen Token sagt Mojang nur nein.
            Some(f) if s.ablauf <= chrono::Utc::now().timestamp() => Err(f.into()),
            _ => Ok((s.name, s.token)),
        }
    }
}

pub(crate) struct Nahes {
    pub kern: Kern,
    pub daten: Arc<Daten>,
    pub einstellungen: Einstellungsdatei,
    pub startet: Startende,
}

impl Umfeld for Nahes {
    fn abgleich_an(&self) -> bool {
        // Unlesbare Einstellungen heißen nie „ja, hochladen“.
        let e = self.einstellungen.laden();
        e.is_ok_and(|e| e.werte.salami_app_sync)
    }

    fn laufende(&self) -> Vec<Sitzung> {
        let jetzt = chrono::Utc::now().timestamp_millis();
        let l = self.kern.laufende();
        l.iter()
            .filter_map(|l| sitzung(l, &self.kern.ordner.laeufe().join(&l.id), jetzt))
            .collect()
    }

    fn startet(&self) -> bool {
        self.startet.0.load(Ordering::SeqCst) > 0
    }

    fn screenshots(&self) -> Vec<Screenshot> {
        let Ok(profile) = self.daten.profile() else {
            return vec![];
        };
        let mut schon = HashSet::new();
        let mut raus = vec![];
        for p in profile.profile {
            let Ok(o) = self.daten.ordner.spielordner(&p) else {
                continue;
            };
            // Profile einer Gruppe können sich den Ordner teilen.
            let l = salami_welten::screenshots::liste(&o).unwrap_or_default();
            raus.extend(l.into_iter().filter_map(|s| {
                let echt = s.pfad.canonicalize().ok()?;
                schon.insert(echt).then(|| Screenshot {
                    pfad: s.pfad,
                    profil: p.name.clone(),
                    zeit: s.geaendert,
                })
            }));
        }
        raus
    }

    fn clips(&self) -> Option<Vec<salami_dienste::clips::Clip>> {
        let e = self.einstellungen.laden().ok()?.werte;
        crate::clips::zur_app(&e, &self.daten.ordner.wurzel)
    }
}

/// Zählt Spiele, die gerade starten.
#[derive(Clone, Default)]
pub(crate) struct Startende(Arc<AtomicUsize>);

pub(crate) struct Startet(Startende);

impl Startende {
    pub fn beginnt(&self) -> Startet {
        self.0.fetch_add(1, Ordering::SeqCst);
        Startet(self.clone())
    }
}

impl Drop for Startet {
    fn drop(&mut self) {
        self.0 .0.fetch_sub(1, Ordering::SeqCst);
    }
}

#[derive(Serialize, Deserialize)]
struct Spielerdatei {
    spieler: Uuid,
    #[serde(default)]
    name: String,
    /// Heißt das Profil später anders oder ist es weg, zählt der Name beim Spielen.
    profil: String,
}

pub(crate) fn spieler_merken(ordner: &Path, spieler: Uuid, name: &str, profil: &str) {
    let s = Spielerdatei {
        spieler,
        name: name.into(),
        profil: profil.into(),
    };
    let json = serde_json::to_vec(&s).expect("nur einfache Werte");
    // Das Spiel läuft schon; ohne die Datei fehlt höchstens diese Runde bei Quests und Handy-App.
    if let Err(f) = salami_core::datei::schreiben(&ordner.join(SPIELER), &json) {
        log::warn!("Spieler des Laufs nicht gemerkt: {}", f.code());
    }
}

/// Name des Spielers, wenn der Lauf ihn kennt
pub(crate) fn spielername(ordner: &Path) -> Option<String> {
    let s: Spielerdatei = serde_json::from_slice(&fs::read(ordner.join(SPIELER)).ok()?).ok()?;
    Some(s.name).filter(|n| !n.is_empty())
}

fn sitzung(l: &Lauf, ordner: &Path, ende: i64) -> Option<Sitzung> {
    let s: Spielerdatei = serde_json::from_slice(&fs::read(ordner.join(SPIELER)).ok()?).ok()?;
    Some(Sitzung {
        id: Sitzung::kennung(&l.id, l.begonnen),
        spieler: s.spieler,
        start: l.begonnen,
        ende: ende.max(l.begonnen),
        profil: s.profil,
        minecraft: l.minecraft.clone(),
    })
}

/// Was von einem Profil geteilt wird und was nicht
#[derive(Debug, PartialEq, Serialize)]
pub struct Teilumfang {
    pub name: String,
    pub minecraft: String,
    pub lader: Lader,
    pub lader_version: Option<String>,
    pub mods: Vec<Teilmod>,
    pub ausgelassen: Vec<Ausgelassen>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Teilmod {
    pub titel: String,
    pub plattform: Plattform,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Ausgelassen {
    pub name: String,
    pub grund: Auslassgrund,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Auslassgrund {
    EigeneDatei,
    KeinePlattform,
    KeineMod,
    Ausgeschaltet,
}

impl App {
    /// Gibt beendete Spiele an die Dienste weiter. Was sich nicht speichern lässt, kommt beim nächsten Mal.
    pub(crate) fn spielzeit_melden(&self) {
        for l in self.kern.laeufe().iter().filter(|l| !l.laeuft()) {
            let ordner = self.kern.ordner.laeufe().join(&l.id);
            let marke = ordner.join(GEMELDET);
            if marke.exists() {
                continue;
            }
            let ende = l.begonnen + dauer(l, &ordner) as i64 * 1000;
            let Some(s) = sitzung(l, &ordner, ende) else {
                continue;
            };
            // Erst merken, dann die Marke: Doppelt schadet nicht, der Server erkennt die Kennung.
            if let Err(f) = self.salami.gespielt(s) {
                log::warn!("Spielzeit nicht gemerkt: {}", f.code());
                continue;
            }
            match File::create_new(&marke) {
                Err(e) if e.kind() != ErrorKind::AlreadyExists => {
                    log::warn!("Marke im Lauf fehlt: {:?}", e.kind());
                }
                _ => {}
            }
        }
        self.salami.anstossen();
    }

    pub async fn teilen_vorschau(&self, id: Uuid) -> Ergebnis<Teilumfang> {
        let (liste, eigene) = self.inhalte(id).await?;
        let mut p = self.lesen(move |d| d.profil(id)).await?;
        let (mods, mut ausgelassen) = aufteilen(liste.inhalte);
        // Auch was der Spieler selbst in den Ordner gelegt hat, kommt beim anderen nicht an.
        ausgelassen.extend(eigene.into_iter().map(|e| Ausgelassen {
            name: e.datei.name,
            grund: Auslassgrund::EigeneDatei,
        }));
        Ok(Teilumfang {
            name: std::mem::take(&mut p.name),
            minecraft: p.game_version,
            lader: p.loader,
            lader_version: p.loader_version,
            mods: mods
                .into_iter()
                .map(|(i, plattform)| Teilmod {
                    titel: crate::start::titel(&i),
                    plattform,
                })
                .collect(),
            ausgelassen,
        })
    }

    /// Verschickt nur, was [`App::teilen_vorschau`] unter `mods` zeigt.
    pub async fn teilen_erstellen(
        &self,
        id: Uuid,
        name: String,
        freigabe: Freigabe,
    ) -> Ergebnis<Teilcode> {
        let titel = name.trim().to_owned();
        let heisst = titel.clone();
        let profil = self
            .lesen(move |d| {
                let p = d.profil(id)?;
                let mods: Vec<_> = aufteilen(d.inhalte(id)?.inhalte)
                    .0
                    .into_iter()
                    .map(|m| m.0)
                    .collect();
                let ordner = d.ordner.spielordner(&p)?;
                Ok(beschreibung(&Export {
                    format: Format::Geteilt,
                    name: &heisst,
                    version: "",
                    beschreibung: None,
                    minecraft: &p.game_version,
                    lader: p.loader,
                    lader_version: p.loader_version.as_deref(),
                    inhalte: &mods,
                    spielordner: &ordner,
                    auswahl: &[],
                }))
            })
            .await?;
        Ok(self
            .salami
            .teilen_erstellen(titel, freigabe, profil)
            .await?)
    }

    /// Öffnet ein geteiltes Profil wie ein Modpack; anlegen geht mit [`App::modpack_anlegen`].
    pub async fn teilen_einloesen(
        &self,
        code: String,
        v: &Vorgang,
    ) -> Ergebnis<(salami_dienste::Spieler, Modpackdatei)> {
        let g = tokio::select! {
            g = self.salami.teilen_oeffnen(code) => g?,
            _ = v.abbruch.cancelled() => return Err(salami_core::Fehler::Abgebrochen.into()),
        };
        let Geteilt { name, von, profil } = g;
        let meta = self.kern.ordner.meta.clone();
        let ordner = im_hintergrund(move || {
            let fehler = |e| salami_core::Fehler::datei(&meta, e);
            fs::create_dir_all(&meta).map_err(fehler)?;
            let o = tempfile::Builder::new()
                .prefix(".modpack-")
                .tempdir_in(&meta)
                .map_err(fehler)?;
            salami_inhalte::schreiben::geteilt_packen(&o.path().join("pack"), &name, profil)?;
            Ok(o)
        })
        .await?;
        let mut m = self.modpack_oeffnen(&ordner.path().join("pack"), v).await?;
        m.paket.als_geteilt();
        Ok((von, m))
    }

    pub fn dienstadressen(&self) -> &salami_dienste::Adressen {
        &self.dienstadressen
    }
}

type Mods = Vec<(salami_daten::modell::Inhalt, Plattform)>;

fn aufteilen(inhalte: Vec<salami_daten::modell::Inhalt>) -> (Mods, Vec<Ausgelassen>) {
    let (mut mods, mut aus) = (vec![], vec![]);
    for i in inhalte {
        let plattform = match &i.source {
            Quelle::Modrinth { .. } => Ok(Plattform::Modrinth),
            Quelle::CurseForge { .. } => Ok(Plattform::CurseForge),
            Quelle::Local { .. } | Quelle::Embedded { .. } => Err(Auslassgrund::EigeneDatei),
            _ => Err(Auslassgrund::KeinePlattform),
        };
        let grund = match plattform {
            _ if i.kind != InhaltArt::Mod => Auslassgrund::KeineMod,
            Err(g) => g,
            Ok(_) if !i.enabled => Auslassgrund::Ausgeschaltet,
            Ok(p) => {
                mods.push((i, p));
                continue;
            }
        };
        aus.push(Ausgelassen {
            name: crate::start::titel(&i),
            grund,
        });
    }
    (mods, aus)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testfeld::Feld;
    use salami_daten::modell::Inhalt;
    use serde_json::{json, Value};

    fn mr(name: &str) -> Quelle {
        let v = json!({ "type": "modrinth", "project_id": "p", "version_id": name, "file_name": format!("{name}.jar") });
        serde_json::from_value(v).unwrap()
    }

    fn lokal() -> Quelle {
        serde_json::from_value(json!({ "type": "local", "file_name": "geheim.jar" })).unwrap()
    }

    #[tokio::test]
    async fn teilt_nur_mods_der_plattformen() {
        let f = Feld::neu().await;
        let (id, _) = f.profil("Meins");
        let mut aus = Inhalt::neu(InhaltArt::Mod, mr("aus"));
        aus.enabled = false;
        let l = [
            Inhalt::neu(InhaltArt::Mod, mr("drin")),
            aus,
            Inhalt::neu(InhaltArt::Mod, lokal()),
            Inhalt::neu(InhaltArt::Ressourcenpaket, mr("paket")),
        ];
        f.app.daten.inhalte_aendern(id, |i| i.extend(l)).unwrap();
        let t = f.app.teilen_vorschau(id).await.unwrap();
        assert_eq!(t.mods.len(), 1);
        let gruende: Vec<_> = t.ausgelassen.iter().map(|a| a.grund).collect();
        use Auslassgrund::*;
        assert_eq!(gruende.len(), 3);
        for g in [Ausgeschaltet, EigeneDatei, KeineMod] {
            assert!(gruende.contains(&g), "{g:?}");
        }
    }

    #[tokio::test]
    async fn spielzeit_mit_spieler() {
        let f = Feld::neu().await;
        let (id, _) = f.profil("Meins");
        let (mit, ohne) = (f.lauf("a", id, 1000, ""), f.lauf("b", id, 1000, ""));
        let wer = Uuid::from_u128(7);
        spieler_merken(&mit, wer, "Anna", "Meins");
        f.app.spielzeit_melden();
        assert!(mit.join(GEMELDET).exists() && !ohne.join(GEMELDET).exists());
        let l = f.app.laeufe();
        let l = l.iter().find(|l| l.id == "a").unwrap();
        let s = sitzung(l, &mit, 5000).unwrap();
        assert_eq!((s.spieler, s.start, s.ende), (wer, 1000, 5000));
        assert_eq!(s.id, Sitzung::kennung("a", 1000));
    }

    #[tokio::test]
    async fn geteiltes_bleibt_ohne_eigenes() {
        let f = Feld::neu().await;
        let (id, _) = f.profil("Meins");
        let i = Inhalt::neu(InhaltArt::Mod, lokal());
        f.app.daten.inhalte_aendern(id, |l| l.push(i)).unwrap();
        let p = f.app.daten.profil(id).unwrap();
        let mods = aufteilen(f.app.daten.inhalte(id).unwrap().inhalte).0;
        let mods: Vec<_> = mods.into_iter().map(|m| m.0).collect();
        let v: Value = beschreibung(&Export {
            format: Format::Geteilt,
            name: "X",
            version: "",
            beschreibung: None,
            minecraft: &p.game_version,
            lader: p.loader,
            lader_version: None,
            inhalte: &mods,
            spielordner: f.o.path(),
            auswahl: &[],
        });
        assert!(!v.to_string().contains("geheim"));
    }
}
