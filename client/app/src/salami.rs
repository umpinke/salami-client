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
use std::path::{Path, PathBuf};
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
    pub konten: Arc<Kontenverwaltung>,
}

/// Ein Spiel und wer es gespielt hat. Bleibt gemerkt, wenn der Laufordner längst aufgeräumt ist.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Gespielt {
    lauf: String,
    ordner: PathBuf,
    /// Unix-Millisekunden
    von: i64,
    bis: i64,
    spieler: Uuid,
}

const GESPIELT: &str = "gespielt.json";
const GESPIELT_HOECHSTENS: usize = 5000;

/// `None`: nicht lesbar
fn gespielte(meta: &Path) -> Option<Vec<Gespielt>> {
    match fs::read(meta.join(GESPIELT)) {
        Ok(b) => serde_json::from_slice(&b).ok(),
        Err(e) => (e.kind() == ErrorKind::NotFound).then(Vec::new),
    }
}

impl Nahes {
    /// Beendete und laufende Spiele. `None`: nicht zu ermitteln
    fn alle_gespielten(&self) -> Option<Vec<Gespielt>> {
        let mut l = gespielte(&self.kern.ordner.meta)?;
        for lauf in self.kern.laufende() {
            let ordner = self.kern.ordner.laeufe().join(&lauf.id);
            l.extend(spieler(&ordner).map(|spieler| Gespielt {
                spieler,
                von: lauf.begonnen,
                bis: i64::MAX,
                ordner: lauf.spielordner,
                lauf: lauf.id,
            }));
        }
        Some(l)
    }

    /// Der Spieler, wenn es auf diesem Rechner nur ihn gibt, auch keinen früheren
    fn einziger(&self, gespielt: &[Gespielt]) -> Option<Uuid> {
        let konten = self.konten.konten().ok()?;
        let [k] = &konten[..] else { return None };
        gespielt.iter().all(|g| g.spieler == k.id).then_some(k.id)
    }
}

/// Wer in den Läufen steht, zu denen das Bild nach Ordner und Zeit passt. Passt keiner, ist es `sonst`.
fn wer_war_es(
    laeufe: &[(PathBuf, Gespielt)],
    bild: &Path,
    zeit: i64,
    sonst: Option<Uuid>,
) -> Option<Uuid> {
    let mut passend = laeufe.iter().filter(|(o, g)| {
        // FAT rundet auf zwei Sekunden, und das letzte Bild kann nach dem Spielende fertig werden.
        let da = g.von - 2_000..=g.bis.saturating_add(10_000);
        bild.parent() == Some(o) && da.contains(&zeit)
    });
    match passend.next() {
        Some((_, g)) => passend
            .all(|(_, h)| h.spieler == g.spieler)
            .then_some(g.spieler),
        None => sonst,
    }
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
        let Some(gespielt) = self.alle_gespielten() else {
            return vec![];
        };
        let einziger = self.einziger(&gespielt);
        // Gruppen teilen sich den Ordner über Verknüpfungen.
        let laeufe: Vec<_> = gespielt
            .into_iter()
            .filter_map(|g| Some((g.ordner.join("screenshots").canonicalize().ok()?, g)))
            .collect();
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
                let spieler = wer_war_es(&laeufe, &echt, s.geaendert, einziger);
                schon.insert(echt).then(|| Screenshot {
                    spieler,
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
        let gespielt = self.alle_gespielten();
        let einziger = gespielt.and_then(|g| self.einziger(&g));
        crate::clips::zur_app(&e, &self.daten.ordner.wurzel, einziger)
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

fn spielerdatei(ordner: &Path) -> Option<Spielerdatei> {
    serde_json::from_slice(&fs::read(ordner.join(SPIELER)).ok()?).ok()
}

pub(crate) fn spieler(ordner: &Path) -> Option<Uuid> {
    Some(spielerdatei(ordner)?.spieler)
}

/// Name des Spielers, wenn der Lauf ihn kennt
pub(crate) fn spielername(ordner: &Path) -> Option<String> {
    Some(spielerdatei(ordner)?.name).filter(|n| !n.is_empty())
}

fn sitzung(l: &Lauf, ordner: &Path, ende: i64) -> Option<Sitzung> {
    let s = spielerdatei(ordner)?;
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
        self.gespielt_merken();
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

    /// Schreibt beendete Spiele auf, bevor ihre Laufordner verschwinden.
    fn gespielt_merken(&self) {
        let meta = &self.kern.ordner.meta;
        let Some(mut l) = gespielte(meta) else {
            return log::warn!("{GESPIELT} ist nicht lesbar");
        };
        let vorher = l.len();
        for lauf in self.kern.laeufe().iter().rev().filter(|l| !l.laeuft()) {
            let ordner = self.kern.ordner.laeufe().join(&lauf.id);
            let Some(spieler) = spieler(&ordner) else {
                continue;
            };
            if !l.iter().any(|g| g.lauf == lauf.id) {
                l.push(Gespielt {
                    lauf: lauf.id.clone(),
                    ordner: lauf.spielordner.clone(),
                    von: lauf.begonnen,
                    bis: lauf.begonnen + dauer(lauf, &ordner) as i64 * 1000,
                    spieler,
                });
            }
        }
        if l.len() == vorher {
            return;
        }
        l.drain(..l.len().saturating_sub(GESPIELT_HOECHSTENS));
        let r = serde_json::to_vec(&l).map_err(|e| e.to_string());
        let r = r.and_then(|b| {
            salami_core::datei::schreiben(&meta.join(GESPIELT), &b).map_err(|f| f.code().into())
        });
        if let Err(f) = r {
            log::warn!("Gespieltes nicht gemerkt: {f}");
        }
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
    async fn screenshots_gehoeren_dem_der_gespielt_hat() {
        let f = Feld::neu().await;
        let (id, ordner) = f.profil("Meins");
        let (anna, ben) = (Uuid::from_u128(7), Uuid::from_u128(8));
        for (lauf, von, wer) in [("a", 1_000_000, anna), ("b", 2_000_000, ben)] {
            let o = f.lauf(lauf, id, von, "");
            let mut l = f.app.kern.lauf(lauf).unwrap();
            l.spielordner = ordner.clone();
            l.ende.as_mut().unwrap().dauer_sekunden = 100;
            fs::write(o.join("lauf.json"), serde_json::to_vec(&l).unwrap()).unwrap();
            spieler_merken(&o, wer, "", "Meins");
        }
        let bilder = ordner.join("screenshots");
        fs::create_dir_all(&bilder).unwrap();
        for (name, s) in [("a", 1_050), ("b", 2_050), ("davor", 500)] {
            let d = File::create(bilder.join(format!("{name}.png"))).unwrap();
            let zeit = std::time::UNIX_EPOCH + std::time::Duration::from_secs(s);
            d.set_modified(zeit).unwrap();
        }
        f.app.spielzeit_melden();
        // Auch wenn die Läufe schon aufgeräumt sind
        f.app.kern.laeufe_aufraeumen(0);
        assert!(f.app.laeufe().is_empty());
        let nahes = Nahes {
            kern: f.app.kern.clone(),
            daten: f.app.daten.clone(),
            einstellungen: f.app.einstellungen.clone(),
            startet: Default::default(),
            konten: f.app.konten.clone(),
        };
        let l = nahes.screenshots();
        let wer = |n: &str| {
            let mut l = l.iter();
            l.find(|s| s.pfad.file_stem().unwrap() == n)
                .unwrap()
                .spieler
        };
        assert_eq!((wer("a"), wer("b")), (Some(anna), Some(ben)));
        assert_eq!(wer("davor"), None, "niemand weiß es");
    }

    #[test]
    fn unklare_bilder() {
        let (anna, ben) = (Uuid::from_u128(7), Uuid::from_u128(8));
        let g = |von, bis, spieler| {
            let g = Gespielt {
                lauf: String::new(),
                ordner: "/s".into(),
                von,
                bis,
                spieler,
            };
            (PathBuf::from("/s/screenshots"), g)
        };
        let l = [g(100_000, 200_000, anna), g(150_000, i64::MAX, ben)];
        let bild = Path::new("/s/screenshots/x.png");
        let w = |p: &Path, z| wer_war_es(&l, p, z, Some(ben));
        assert_eq!(w(bild, 120_000), Some(anna));
        assert_eq!(w(bild, 180_000), None, "beide");
        assert_eq!(w(bild, 1), Some(ben));
        assert_eq!(w(Path::new("/t/screenshots/x.png"), 120_000), Some(ben));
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
