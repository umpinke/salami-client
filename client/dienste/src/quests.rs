//! Quests des App-Servers. Nur solange der Spieler sie eingeschaltet hat.

use crate::fehler::{Code, Ergebnis, Fehler};
use crate::modell::{farbe, kennung, namen, Namen};
use crate::netz::{self, Anfrage, Dienst, JSON_HOECHSTENS};
use crate::{sperren, Ereignis, Innen, Salami, Wer};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::Notify;
use tokio::time::Instant;
use uuid::Uuid;

const HALTBAR: Duration = Duration::from_secs(600);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Questart {
    Taeglich,
    Woechentlich,
    Erfolg,
    Sonder,
    Bundle,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Belohnungsteil {
    #[serde(rename = "type")]
    pub art: String,
    pub id: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Questbelohnung {
    pub punkte: u32,
    pub sticker: Option<String>,
    pub titel: Option<String>,
    pub teile: Vec<Belohnungsteil>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Questbundle {
    pub id: String,
    pub names: Namen,
    pub colors: [String; 2],
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Quest {
    pub id: String,
    pub art: Questart,
    pub ziel: u32,
    pub fortschritt: u32,
    pub geschafft: bool,
    pub abgeholt: bool,
    pub belohnung: Questbelohnung,
    pub wechsel: Option<i64>,
    pub beginn: Option<i64>,
    pub ende: Option<i64>,
    pub abholbar_bis: Option<i64>,
    pub bundle: Option<Questbundle>,
    pub names: Option<Namen>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Quests {
    pub punkte: u32,
    /// Was davon noch nicht im Punkte-Shop ausgegeben ist
    pub guthaben: u32,
    /// Belohnungen aus dem Punkte-Shop
    pub gekauft: Vec<String>,
    pub stufe: u32,
    pub stufe_ab: u32,
    pub naechste_ab: u32,
    pub titel: String,
    pub abholbar: u32,
    pub liste: Vec<Quest>,
}

/// `F`: Fehler in der Form, die der Aufrufer braucht
#[derive(Clone, Debug, Serialize)]
#[serde(tag = "lage", rename_all = "snake_case")]
pub enum Queststand<F = Fehler> {
    Abgemeldet,
    Abgelaufen,
    Aus,
    An {
        geholt: i64,
        fehler: Option<F>,
        quests: Quests,
    },
}

impl Queststand {
    pub fn mit_fehler<G>(self, f: impl FnOnce(Fehler) -> G) -> Queststand<G> {
        match self {
            Self::Abgemeldet => Queststand::Abgemeldet,
            Self::Abgelaufen => Queststand::Abgelaufen,
            Self::Aus => Queststand::Aus,
            Self::An {
                geholt,
                fehler,
                quests,
            } => Queststand::An {
                geholt,
                fehler: fehler.map(f),
                quests,
            },
        }
    }
}

struct Bekannt {
    spieler: Uuid,
    geholt: i64,
    haltbar_bis: Instant,
    fehler: Option<Fehler>,
    quests: Quests,
}

#[derive(Default)]
pub(crate) struct Lager {
    bekannt: Mutex<Option<Bekannt>>,
    wecken: Notify,
    laeuft: tokio::sync::Mutex<()>,
}

impl Lager {
    pub fn anstossen(&self) {
        self.wecken.notify_one();
    }

    pub fn vergessen(&self) {
        *sperren(&self.bekannt) = None;
    }
}

/// Kennungen hier dürfen auch Bindestriche haben: `d-play30`, `b-winter-muetze`
fn questkennung(id: &str) -> bool {
    (1..=40).contains(&id.len())
        && id
            .bytes()
            .all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_'))
}

fn lesen(v: &Value) -> Option<Quests> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Roh {
        points: u32,
        #[serde(default)]
        balance: Option<u32>,
        #[serde(default)]
        bought: Vec<String>,
        level: u32,
        level_points: u32,
        next_level_points: u32,
        #[serde(default)]
        title: Option<String>,
        quests: Vec<Value>,
        #[serde(default)]
        ready: u32,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Rohquest {
        id: String,
        kind: String,
        goal: f64,
        progress: f64,
        done: bool,
        claimed: bool,
        reward: Rohbelohnung,
        #[serde(default)]
        bundle: Option<Value>,
        #[serde(default)]
        names: Option<Namen>,
        #[serde(default)]
        resets_at: Option<String>,
        #[serde(default)]
        starts_at: Option<String>,
        #[serde(default)]
        ends_at: Option<String>,
        #[serde(default)]
        claim_until: Option<String>,
    }
    #[derive(Deserialize)]
    struct Rohbelohnung {
        #[serde(default)]
        points: u32,
        #[serde(default)]
        sticker: Option<String>,
        #[serde(default)]
        title: Option<String>,
        #[serde(default)]
        cosmetics: Vec<Value>,
    }
    let quest = |v: &Value| {
        let q = Rohquest::deserialize(v).ok()?;
        let art = match q.kind.as_str() {
            "daily" => Questart::Taeglich,
            "weekly" => Questart::Woechentlich,
            "achievement" => Questart::Erfolg,
            "event" => Questart::Sonder,
            "bundle" => Questart::Bundle,
            _ => return None,
        };
        let zahl = |z: f64| (0.0..=1e9).contains(&z).then_some(z as u32);
        let immer = q.bundle.as_ref().is_some_and(|b| b["always"] == true);
        let bundle = q
            .bundle
            .and_then(|b| Questbundle::deserialize(&b).ok())
            .filter(|b| kennung(&b.id) && namen(&b.names, 24).is_ok())
            .filter(|b| b.colors.iter().all(|f| farbe(f)));
        let names = q.names.filter(|n| namen(n, 24).is_ok());
        // Ohne Namen wüsste niemand, worum es geht.
        if !questkennung(&q.id) || art == Questart::Bundle && (bundle.is_none() || names.is_none())
        {
            return None;
        }
        let zeit = |t: Option<String>| crate::zeit(&t?);
        let teile = q.reward.cosmetics.iter().take(20);
        Some(Quest {
            art,
            ziel: zahl(q.goal)?.max(1),
            fortschritt: zahl(q.progress)?,
            geschafft: q.done,
            abgeholt: q.claimed,
            belohnung: Questbelohnung {
                punkte: q.reward.points,
                sticker: q.reward.sticker.filter(|s| questkennung(s)),
                titel: q.reward.title.filter(|s| questkennung(s)),
                teile: teile
                    .filter_map(|t| Belohnungsteil::deserialize(t).ok())
                    .filter(|t| {
                        let art = ["hat", "belt", "wings", "buddy", "emote", "cape"];
                        art.contains(&t.art.as_str()) && kennung(&t.id)
                    })
                    .collect(),
            },
            wechsel: zeit(q.resets_at),
            beginn: zeit(q.starts_at),
            ende: zeit(q.ends_at).filter(|_| !immer),
            abholbar_bis: zeit(q.claim_until).filter(|_| !immer),
            bundle,
            names,
            id: q.id,
        })
    };
    let r = Roh::deserialize(v).ok()?;
    Some(Quests {
        punkte: r.points,
        guthaben: r.balance.unwrap_or(r.points),
        gekauft: r.bought.into_iter().filter(|r| kennung(r)).collect(),
        stufe: r.level,
        stufe_ab: r.level_points,
        naechste_ab: r.next_level_points.max(r.level_points + 1),
        titel: r.title.filter(|t| questkennung(t)).unwrap_or_default(),
        abholbar: r.ready,
        liste: r.quests.iter().take(300).filter_map(quest).collect(),
    })
}

/// Fragt alle zehn Minuten nach und nach jedem Spiel, nur solange Quests an sind.
pub(crate) async fn dauernd(i: Arc<Innen>) {
    let mut versuch = 0;
    loop {
        let Some(wer) = i.quests_an() else {
            versuch = 0;
            i.quests.wecken.notified().await;
            continue;
        };
        let r = i.quests_holen(&wer).await;
        versuch = if r.is_ok() { 0 } else { versuch + 1 };
        let pause = match versuch {
            0 => HALTBAR,
            n => crate::pause(n + 3, HALTBAR),
        };
        tokio::select! {
            _ = tokio::time::sleep(pause) => {}
            _ = i.quests.wecken.notified() => {}
        }
    }
}

impl Innen {
    /// Spieler, dessen Quests eingeschaltet sind und dessen Anmeldung gilt
    fn quests_an(&self) -> Option<Wer> {
        let wer = self.wer().ok()?;
        let gilt = self.aktiv().is_some_and(|a| !a.abgelaufen);
        let an = self.spielerschalter(wer.uuid).quests_seit.is_some();
        (gilt && an).then_some(wer)
    }

    fn quests_noetig(&self) -> Ergebnis<Wer> {
        self.wer()?;
        self.quests_an().ok_or_else(|| {
            let abgelaufen = self.aktiv().is_some_and(|a| a.abgelaufen);
            match abgelaufen {
                true => Code::NeuanmeldungNoetig,
                false => Code::DienstAus,
            }
            .into()
        })
    }

    async fn quests_holen(self: &Arc<Self>, wer: &Wer) -> Ergebnis<()> {
        let _eine = self.quests.laeuft.lock().await;
        let r = self.app_tun(wer, async {
            // Der Fortschritt stimmt erst, wenn der Server die Spielzeit kennt. Fehlt sie, zeigt er eben weniger.
            let _ = self.spielzeit_melden(wer).await;
            let a = self
                .mit_sitzung(wer, Dienst::App, JSON_HOECHSTENS, None, |_| {
                    self.netz.an(Method::GET, Dienst::App, "/v1/quests")
                })
                .await?;
            netz::auslesen::<Value>(&a)
        });
        match r.await {
            Ok(v) => self.quests_merken(wer, &v),
            Err(f) => {
                if let Some(b) = &mut *sperren(&self.quests.bekannt) {
                    if b.spieler == wer.uuid && !f.ist_abbruch() {
                        b.fehler = Some(f.clone());
                        // Erst in einer Minute von selbst wieder, nicht bei jedem Öffnen der Seite
                        b.haltbar_bis = Instant::now() + Duration::from_secs(60);
                    }
                }
                Err(f)
            }
        }
    }

    fn quests_merken(&self, wer: &Wer, v: &Value) -> Ergebnis<()> {
        let quests = lesen(v)
            .ok_or_else(|| Fehler::from(Code::DienstWeg).technisch("Quests unverständlich"))?;
        // Zwischen Antwort und hier kann ausgeschaltet worden sein.
        if self.quests_an().is_none_or(|w| w.uuid != wer.uuid) {
            return Err(Code::Abgebrochen.into());
        }
        let anders = {
            let mut b = sperren(&self.quests.bekannt);
            let vorher = b.as_ref().filter(|b| b.spieler == wer.uuid);
            let anders = vorher.is_none_or(|b| b.quests != quests || b.fehler.is_some());
            *b = Some(Bekannt {
                spieler: wer.uuid,
                geholt: crate::jetzt(),
                haltbar_bis: Instant::now() + HALTBAR,
                fehler: None,
                quests,
            });
            anders
        };
        if anders {
            self.senden(Ereignis::QuestsGeaendert);
        }
        Ok(())
    }

    fn quests_stand(&self, wer: &Wer) -> Option<Queststand> {
        let b = sperren(&self.quests.bekannt);
        let b = b.as_ref().filter(|b| b.spieler == wer.uuid)?;
        Some(Queststand::An {
            geholt: b.geholt,
            fehler: b.fehler.clone(),
            quests: b.quests.clone(),
        })
    }

    /// Der Cape-Server schaltet die Belohnung erst frei, wenn der App-Server sie ihm gemeldet hat.
    fn belohnungen_bald(self: &Arc<Self>, wer: &Wer) {
        let (i, wer) = (self.clone(), wer.clone());
        tokio::spawn(async move {
            for warten in [0, 3, 12] {
                tokio::time::sleep(Duration::from_secs(warten)).await;
                if i.ende.is_cancelled() || i.belohnungen_holen(&wer, Duration::ZERO).await.is_err()
                {
                    return;
                }
            }
        });
    }
}

impl Salami {
    pub async fn quests_lesen(&self, neu: bool) -> Ergebnis<Queststand> {
        let i = &self.0;
        let Some(a) = i.aktiv() else {
            return Ok(Queststand::Abgemeldet);
        };
        if a.abgelaufen {
            return Ok(Queststand::Abgelaufen);
        }
        let Some(wer) = i.quests_an() else {
            return Ok(Queststand::Aus);
        };
        let frisch = sperren(&i.quests.bekannt)
            .as_ref()
            .is_some_and(|b| b.spieler == wer.uuid && Instant::now() < b.haltbar_bis);
        if !frisch || neu {
            let r = i.quests_holen(&wer).await;
            if let Err(f) = r {
                if wer.abbruch.is_cancelled() {
                    return Err(f);
                }
                return i.quests_stand(&wer).ok_or(f);
            }
        }
        i.quests_stand(&wer).ok_or_else(|| Code::Abgebrochen.into())
    }

    pub async fn quests_schalten(&self, an: bool) -> Ergebnis<()> {
        let i = &self.0;
        let wer = i.wer()?;
        i.schalter_aendern(move |s| {
            let s = s.spieler.entry(wer.uuid).or_default();
            match an {
                true => {
                    s.quests_seit.get_or_insert_with(crate::jetzt);
                }
                false => s.quests_seit = None,
            }
        })
        .await?;
        if !an {
            i.quests.vergessen();
        }
        i.quests.anstossen();
        i.app.anstossen();
        i.senden(Ereignis::QuestsGeaendert);
        i.senden(Ereignis::AppGeaendert);
        Ok(())
    }

    /// `preis`: was auf dem Knopf stand. Ist es inzwischen ein anderer, wird nichts gekauft.
    pub async fn shopteil_kaufen(
        &self,
        teil: String,
        id: String,
        preis: u32,
    ) -> Ergebnis<Queststand> {
        let i = &self.0;
        let wer = i.quests_noetig()?;
        let vorbei = || {
            Fehler::mit(
                Code::GibtEsNicht,
                [
                    "Das gibt es im Punkte-Shop nicht mehr.",
                    "",
                    "The points shop doesn't have this anymore.",
                    "",
                ],
            )
        };
        let katalog = || {
            let k = i.katalog.katalog();
            k.shop.iter().find(|t| t.art == teil && t.id == id).cloned()
        };
        // Nur Bekanntes kommt in die Adresse.
        let Some(bekannt) = katalog() else {
            return Err(vorbei());
        };
        let r = i.app_tun(&wer, async {
            let weg = format!("/v1/shop/{}/{}/buy", bekannt.art, bekannt.id);
            let a = i
                .mit_sitzung(&wer, Dienst::App, JSON_HOECHSTENS, None, |_| {
                    i.netz
                        .an(Method::POST, Dienst::App, &weg)
                        .inhalt(&json!({ "price": preis }))
                })
                .await?;
            netz::auslesen::<Value>(&a)
        });
        match r.await {
            Ok(v) => {
                i.quests_merken(&wer, &v)?;
                i.belohnungen_bald(&wer);
            }
            Err(f) if f.ist(Code::GibtEsNicht) => {
                i.katalog_auffrischen().await;
                return Err(vorbei());
            }
            // Auch hier heißt 409 dreierlei.
            Err(f) if f.ist(Code::SchonErledigt) => {
                i.quests_holen(&wer).await?;
                i.katalog_auffrischen().await;
                let (guthaben, da) = {
                    let b = sperren(&i.quests.bekannt);
                    let q = b.as_ref().map(|b| &b.quests);
                    let da = q.is_some_and(|q| q.gekauft.contains(&bekannt.reward));
                    (q.map_or(0, |q| q.guthaben), da)
                };
                return Err(if da {
                    Fehler::mit(
                        Code::SchonErledigt,
                        ["Das gehört dir schon.", "", "You already own this.", ""],
                    )
                } else if guthaben < preis {
                    Fehler::mit(
                        Code::NichtErlaubt,
                        [
                            "Dafür reichen deine Salami-Punkte noch nicht.",
                            "",
                            "You don't have enough Salami points for this yet.",
                            "",
                        ],
                    )
                } else {
                    Fehler::mit(
                        Code::NichtErlaubt,
                        [
                            "Der Preis hat sich gerade geändert.",
                            "Es wurde nichts gekauft. Schau dir den neuen Preis an.",
                            "The price has just changed.",
                            "Nothing was bought. Have a look at the new price.",
                        ],
                    )
                });
            }
            Err(f) => return Err(f),
        }
        i.quests_stand(&wer).ok_or_else(|| Code::Abgebrochen.into())
    }

    pub async fn quest_abholen(&self, quest: String) -> Ergebnis<Queststand> {
        let i = &self.0;
        let wer = i.quests_noetig()?;
        let vorbei = || {
            Fehler::mit(
                Code::GibtEsNicht,
                [
                    "Diese Quest gibt es nicht mehr.",
                    "",
                    "This quest is no longer available.",
                    "",
                ],
            )
        };
        if !questkennung(&quest) {
            return Err(vorbei());
        }
        let r = i.app_tun(&wer, async {
            i.spielzeit_melden(&wer).await?;
            let weg = format!("/v1/quests/{quest}/claim");
            let a = i
                .mit_sitzung(&wer, Dienst::App, JSON_HOECHSTENS, None, |_| {
                    i.netz
                        .an(Method::POST, Dienst::App, &weg)
                        .inhalt(&json!({}))
                })
                .await?;
            netz::auslesen::<Value>(&a)
        });
        match r.await {
            Ok(v) => {
                i.quests_merken(&wer, &v)?;
                i.belohnungen_bald(&wer);
            }
            Err(f) if f.ist(Code::GibtEsNicht) => return Err(vorbei()),
            // 409 heißt hier dreierlei; der frische Stand sagt, was davon.
            Err(f) if f.ist(Code::SchonErledigt) => {
                i.quests_holen(&wer).await?;
                let b = sperren(&i.quests.bekannt);
                let q = b
                    .as_ref()
                    .and_then(|b| b.quests.liste.iter().find(|q| q.id == quest));
                return Err(match q {
                    None => vorbei(),
                    Some(q) if !q.abgeholt && !q.geschafft => Fehler::mit(
                        Code::NichtErlaubt,
                        [
                            "Diese Quest hast du noch nicht geschafft.",
                            "",
                            "You have not finished this quest yet.",
                            "",
                        ],
                    ),
                    Some(_) => Fehler::mit(
                        Code::SchonErledigt,
                        [
                            "Diese Belohnung hast du schon abgeholt.",
                            "",
                            "You have already claimed this reward.",
                            "",
                        ],
                    ),
                });
            }
            Err(f) => return Err(f),
        }
        i.quests_stand(&wer).ok_or_else(|| Code::Abgebrochen.into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unbekannte_quests_fallen_weg() {
        let v = json!({
            "points": 40, "level": 1, "levelPoints": 0, "nextLevelPoints": 100, "title": "neuling", "ready": 1,
            "quests": [
                { "id": "d-play5", "kind": "daily", "goal": 5, "progress": 2.5, "done": false, "claimed": false,
                  "reward": { "points": 10 }, "resetsAt": "2026-12-26T23:00:00.000Z" },
                { "id": "neu", "kind": "monthly", "goal": 1, "progress": 0, "done": false, "claimed": false, "reward": {} },
                { "id": "b-x-y", "kind": "bundle", "goal": 1, "progress": 0, "done": false, "claimed": false, "reward": {} },
                { "id": "b-w-m", "kind": "bundle", "goal": 60, "progress": 60, "done": true, "claimed": false,
                  "reward": { "points": 5, "cosmetics": [{ "type": "hat", "id": "m" }, { "type": "auto", "id": "m" }] },
                  "names": { "en_us": "M" }, "startsAt": "2026-12-01T00:00:00Z", "endsAt": "2099-12-31T00:00:00Z",
                  "bundle": { "id": "w", "names": { "en_us": "W" }, "colors": ["#112233", "#445566"], "always": true } },
            ],
        });
        let q = lesen(&v).unwrap();
        assert_eq!(q.liste.len(), 2);
        assert_eq!(q.liste[0].fortschritt, 2);
        assert_eq!(q.liste[1].ende, None);
        assert!(q.liste[1].beginn.is_some());
        assert_eq!(q.liste[1].belohnung.teile.len(), 1);
    }
}
