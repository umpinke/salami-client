//! Was der Spieler eingeschaltet hat, und die Anmeldetoken.
//!
//! `stand.json` ist lesbar und enthält nur Schalter. Die Token liegen getrennt und verschlüsselt in
//! `sitzungen.json`: Gehen sie verloren, meldet sich der Launcher von selbst neu an, und niemand muss
//! neu koppeln.

use crate::datei;
use crate::fehler::Ergebnis;
use salami_auth::{alte_datei_lesen, AlteQuelle, Geheim, Huelle, Schutz};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use uuid::Uuid;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Schalter {
    pub install_id: Uuid,
    #[serde(default)]
    pub freunde_an: bool,
    #[serde(default)]
    pub anrufe_aus: bool,
    #[serde(default)]
    pub spieler: BTreeMap<Uuid, Spielerschalter>,
    /// Wessen Daten der App-Server noch löschen soll
    #[serde(default, skip_serializing_if = "BTreeSet::is_empty")]
    pub loeschen: BTreeSet<Uuid>,
    /// Alte Dateien, die schon übernommen sind
    #[serde(default)]
    pub uebernommen: BTreeSet<String>,
    #[serde(flatten)]
    pub weiteres: Map<String, Value>,
}

/// Zeiten in Unix-Millisekunden: Frühere Spielzeit geht nie zum Server.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub(crate) struct Spielerschalter {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quests_seit: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gekoppelt_seit: Option<i64>,
}

impl Spielerschalter {
    /// Ab wann Spielzeit gemeldet wird; `None`: gar nicht
    pub fn spielzeit_seit(&self, app_an: bool) -> Option<i64> {
        let app = self.gekoppelt_seit.filter(|_| app_an);
        match (self.quests_seit, app) {
            (Some(a), Some(b)) => Some(a.min(b)),
            (a, b) => a.or(b),
        }
    }
}

impl Default for Schalter {
    fn default() -> Self {
        Self {
            install_id: Uuid::new_v4(),
            freunde_an: false,
            anrufe_aus: false,
            spieler: Default::default(),
            loeschen: Default::default(),
            uebernommen: Default::default(),
            weiteres: Default::default(),
        }
    }
}

#[derive(Clone, Debug, Default)]
pub(crate) struct Token {
    pub capes: Option<Geheim>,
    pub app: Option<Geheim>,
}

pub(crate) type Alletoken = BTreeMap<Uuid, Token>;

#[derive(Default, Serialize, Deserialize)]
struct Tokendatei {
    #[serde(default)]
    spieler: BTreeMap<Uuid, BTreeMap<String, String>>,
}

pub(crate) struct Ablage {
    pub ordner: PathBuf,
    schutz: Arc<dyn Schutz>,
}

impl Ablage {
    pub fn neu(ordner: PathBuf, schutz: Arc<dyn Schutz>) -> Self {
        Self { ordner, schutz }
    }

    fn schalterdatei(&self) -> PathBuf {
        self.ordner.join("stand.json")
    }

    fn tokendatei(&self) -> PathBuf {
        self.ordner.join("sitzungen.json")
    }

    /// Eine fehlende Datei gibt es nur beim ersten Mal; dann ist noch nichts eingeschaltet.
    pub fn schalter(&self) -> Ergebnis<Schalter> {
        Ok(datei::json_lesen(&self.schalterdatei())?.unwrap_or_default())
    }

    pub fn schalter_schreiben(&self, s: &Schalter) -> Ergebnis<()> {
        datei::json_schreiben(&self.schalterdatei(), s)
    }

    /// Endgültig unlesbare Token zählen als keine. Ist nur der Schlüsselbund gesperrt, bleibt es ein Fehler.
    pub fn token(&self) -> Ergebnis<Alletoken> {
        let Some(h) = datei::json_lesen::<Huelle>(&self.tokendatei())? else {
            return Ok(Default::default());
        };
        let klar = match self.schutz.oeffnen(&h) {
            Ok(k) => k,
            Err(salami_auth::Fehler::KontodateiKaputt) => {
                datei::beiseite(&self.tokendatei())?;
                return Ok(Default::default());
            }
            Err(f) => return Err(f.into()),
        };
        let d: Tokendatei = serde_json::from_slice(&klar).unwrap_or_default();
        Ok(d.spieler
            .into_iter()
            .map(|(id, mut t)| {
                let mut nehmen = |n| t.remove(n).map(Geheim::neu);
                (
                    id,
                    Token {
                        capes: nehmen("capes"),
                        app: nehmen("app"),
                    },
                )
            })
            .collect())
    }

    pub fn token_schreiben(&self, alle: &Alletoken) -> Ergebnis<()> {
        // Der Klartext wird beim Freigeben überschrieben; die Zeichenketten darin gehören dem Aufrufer.
        let klar = Geheim::neu(
            serde_json::json!({
                "spieler": alle.iter().map(|(id, t)| {
                    let paare = [("capes", &t.capes), ("app", &t.app)];
                    let paare = paare.into_iter().filter_map(|(n, t)| Some((n, t.as_ref()?.offenlegen())));
                    (id.to_string(), paare.collect::<BTreeMap<_, _>>())
                }).collect::<BTreeMap<_, _>>()
            })
            .to_string(),
        );
        let h = self.schutz.verschliessen(klar.offenlegen().as_bytes())?;
        datei::json_schreiben(&self.tokendatei(), &h)
    }
}

/// Zusatzwerte der alten Hüllen, siehe [`AlteQuelle`]
#[derive(Clone, Default)]
pub struct AlteHuellen {
    pub dpapi_zusatz: Option<Vec<u8>>,
    pub stick_passwort: Option<Geheim>,
}

/// Bestand des alten Launchers
#[derive(Default)]
pub(crate) struct Altbestand {
    pub token: Alletoken,
    pub sitzungen: Vec<crate::spielzeit::Sitzung>,
}

const ALTE_APP: &str = "salami_app.json";
/// JSON in derselben Hülle wie die alten Konten, trotz der Endung
const ALTE_FREUNDE: &str = "salami_friends/friends_session.key";

/// Übernimmt Kopplung, Quests, Freunde-Schalter und Token des alten Launchers, je Datei einmal. Die alten
/// Dateien bleiben, wie sie sind. Lässt sich eine nicht öffnen, wird sie beim nächsten Start wieder versucht.
pub(crate) fn uebernehmen(wurzel: &Path, alt: &AlteHuellen, s: &mut Schalter) -> Altbestand {
    let mut raus = Altbestand::default();
    let lesen = |pfad: PathBuf| {
        let quelle = AlteQuelle {
            pfad,
            dpapi_zusatz: alt.dpapi_zusatz.clone(),
            stick_passwort: alt.stick_passwort.clone(),
        };
        alte_datei_lesen(&quelle).map(|b| b.and_then(|b| serde_json::from_slice::<Value>(&b).ok()))
    };
    if !s.uebernommen.contains(ALTE_APP) {
        match lesen(wurzel.join(ALTE_APP)) {
            Ok(Some(v)) => {
                app_uebernehmen(&v, s, &mut raus);
                s.uebernommen.insert(ALTE_APP.into());
            }
            Ok(None) => {}
            Err(f) => log::warn!("Alte App-Kopplung noch nicht übernommen: {}", f.code()),
        }
    }
    if !s.uebernommen.contains(ALTE_FREUNDE) {
        match lesen(wurzel.join(ALTE_FREUNDE)) {
            Ok(Some(v)) => {
                freunde_uebernehmen(&v, s, &mut raus);
                s.uebernommen.insert(ALTE_FREUNDE.into());
            }
            Ok(None) => {}
            Err(f) => log::warn!("Alte Freunde-Sitzung noch nicht übernommen: {}", f.code()),
        }
    }
    raus
}

fn uuid(v: &Value) -> Option<Uuid> {
    match v {
        Value::String(t) => t.parse().ok(),
        Value::Object(o) => ["uuid", "id", "account", "player"]
            .iter()
            .find_map(|n| uuid(o.get(*n)?)),
        _ => None,
    }
}

fn text(v: &Value) -> Option<Geheim> {
    let t = match v {
        Value::String(t) => t,
        Value::Object(o) => o.get("token")?.as_str()?,
        _ => return None,
    };
    let brauchbar = !t.is_empty() && t.len() < 500 && t.bytes().all(|b| b.is_ascii_graphic());
    brauchbar.then(|| Geheim::neu(t))
}

fn app_uebernehmen(v: &Value, s: &mut Schalter, raus: &mut Altbestand) {
    if let Some(id) = v.get("install_id").and_then(uuid) {
        s.install_id = id;
    }
    // Je Spieler: als Objekt nach UUID oder als Liste mit einem Feld dafür
    let paare = |n: &str| -> Vec<(Option<Uuid>, Value)> {
        match v.get(n) {
            Some(Value::Object(o)) => o.iter().map(|(k, w)| (k.parse().ok(), w.clone())).collect(),
            Some(Value::Array(l)) => l.iter().map(|w| (uuid(w), w.clone())).collect(),
            _ => vec![],
        }
    };
    let leer = |w: &Value| match w {
        Value::Null | Value::Bool(false) => true,
        Value::Array(l) => l.is_empty(),
        Value::Object(o) => o.is_empty(),
        Value::Number(n) => n.as_u64() == Some(0),
        _ => false,
    };
    for (id, w) in paare("tokens") {
        if let (Some(id), Some(t)) = (id, text(&w)) {
            raus.token.entry(id).or_default().app = Some(t);
        }
    }
    let bekannte: Vec<Uuid> = raus.token.keys().copied().collect();
    for (id, w) in paare("paired_devices") {
        if leer(&w) {
            continue;
        }
        // Eine Geräteliste ohne Spieler gilt für alle, die angemeldet waren. Ob es stimmt, sagt gleich der Server.
        let fuer = id.map_or_else(|| bekannte.clone(), |id| vec![id]);
        for id in fuer {
            s.spieler.entry(id).or_default().gekoppelt_seit = Some(0);
        }
    }
    for (id, w) in paare("quest_accounts") {
        if let Some(id) = id.filter(|_| !leer(&w)) {
            s.spieler.entry(id).or_default().quests_seit = Some(0);
        }
    }
    for (_, w) in paare("sessions") {
        let einziger = (bekannte.len() == 1).then(|| bekannte[0]);
        if let Some(sitzung) =
            crate::spielzeit::alte_sitzung(&w, uuid_des_spielers(&w).or(einziger))
        {
            raus.sitzungen.push(sitzung);
        }
    }
}

/// Hier ist `id` die der Sitzung, nicht die des Spielers.
fn uuid_des_spielers(w: &Value) -> Option<Uuid> {
    [
        "uuid",
        "account",
        "player",
        "player_uuid",
        "account_uuid",
        "account_id",
    ]
    .iter()
    .find_map(|n| uuid(w.get(*n)?))
}

fn freunde_uebernehmen(v: &Value, s: &mut Schalter, raus: &mut Altbestand) {
    s.freunde_an = v.get("enabled").and_then(Value::as_bool).unwrap_or(false);
    s.anrufe_aus = v.get("calls_off").and_then(Value::as_bool).unwrap_or(false);
    if let (Some(id), Some(t)) = (
        v.get("account").and_then(uuid),
        v.get("token").and_then(text),
    ) {
        raus.token.entry(id).or_default().capes = Some(t);
    }
}
