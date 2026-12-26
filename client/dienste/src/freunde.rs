//! Freunde, Chat und das Klingeln von Anrufen. Alles hier geschieht nur, solange der Spieler Freunde
//! eingeschaltet hat. Server: `server/capes/friends.mjs`.

use crate::ereignis::{Anruf, Klingelende};
use crate::fehler::{Code, Ergebnis, Fehler};
use crate::medien::{self, abbrechbar, Melder};
use crate::netz::{self, Anfrage as _, Dienst, JSON_HOECHSTENS};
use crate::{name_erlaubt, sauber, sperren, Ereignis, Innen, Salami, Spieler, Wer};
use futures_util::StreamExt;
use reqwest::Method;
use salami_core::Abbruch;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::Notify;
use tokio::time::Instant;
use uuid::Uuid;

/// Der Server meldet sich alle 20 Sekunden.
const STILLE: Duration = Duration::from_secs(50);
const HOECHSTENS_WARTEN: Duration = Duration::from_secs(60);
/// Erst nach so langer Verbindung gilt die Störung als vorbei.
const STABIL: Duration = Duration::from_secs(60);
const EREIGNIS: usize = 64 << 10;
const NACHRICHTEN: usize = 100;
/// So lange nach dem Ziehen eines Tickets darf ein Anruf das Mikrofon verlangen.
const TICKET_BIS_ANRUF: Duration = Duration::from_secs(300);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Verbindung {
    Abgemeldet,
    Abgelaufen,
    Aus,
    Verbindet,
    Verbunden,
    Getrennt,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Game,
    Launcher,
    App,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Freund {
    pub uuid: Uuid,
    pub name: String,
    pub status: Option<Status>,
    pub anrufbar: bool,
    pub seit: i64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Anfrage {
    pub uuid: Uuid,
    pub name: String,
    pub zeit: i64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Liste {
    pub ich: Spieler,
    pub freunde: Vec<Freund>,
    pub eingehend: Vec<Anfrage>,
    pub ausgehend: Vec<Anfrage>,
    pub ungelesen: BTreeMap<Uuid, u32>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Klingelt {
    pub anruf: String,
    pub von: Spieler,
}

/// `F`: Fehler in der Form, die der Aufrufer braucht
#[derive(Clone, Debug, Serialize)]
pub struct Freundestand<F = Fehler> {
    pub verbindung: Verbindung,
    pub fehler: Option<F>,
    pub naechster_versuch: Option<i64>,
    pub anrufe: bool,
    pub liste: Option<Liste>,
    pub klingelt: Option<Klingelt>,
}

impl Freundestand {
    pub fn mit_fehler<G>(self, f: impl FnOnce(Fehler) -> G) -> Freundestand<G> {
        Freundestand {
            verbindung: self.verbindung,
            fehler: self.fehler.map(f),
            naechster_versuch: self.naechster_versuch,
            anrufe: self.anrufe,
            liste: self.liste,
            klingelt: self.klingelt,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Anhangart {
    Bild,
    Clip,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Anhang {
    pub id: String,
    pub art: Anhangart,
    pub mime: &'static str,
    pub bytes: u64,
    pub name: String,
    pub abgelaufen: bool,
    pub da: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Nachricht {
    pub id: String,
    pub von: Uuid,
    pub an: Uuid,
    pub text: String,
    pub zeit: i64,
    pub anhang: Option<Anhang>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Angefragt {
    Angefragt,
    Befreundet,
}

#[derive(Clone, Serialize)]
pub struct Ticket {
    pub adresse: String,
    pub ticket: String,
}

#[derive(Default)]
struct Zustand {
    /// Für wen der Rest gilt
    spieler: Option<Uuid>,
    verbunden: bool,
    fehler: Option<Fehler>,
    naechster: Option<i64>,
    liste: Option<Liste>,
    geladen: Option<Instant>,
    klingelt: Option<Klingelt>,
}

#[derive(Default)]
pub(crate) struct Lager {
    zustand: Mutex<Zustand>,
    /// Konto oder Schalter geändert: Verbindung neu aufbauen oder schließen
    neu: Notify,
    /// Nicht länger auf den nächsten Versuch warten
    sofort: Notify,
    /// Löst beim Ausschalten aus, was gerade läuft.
    aus: Mutex<Abbruch>,
    laden: tokio::sync::Mutex<()>,
    /// Namen der Anhänge fürs Speichern
    anhaenge: Mutex<HashMap<String, String>>,
    ticket: Mutex<Option<(Uuid, Instant)>>,
}

impl Lager {
    pub fn konto_geaendert(&self, wechsel: bool) {
        if wechsel {
            *sperren(&self.zustand) = Default::default();
            sperren(&self.anhaenge).clear();
            *sperren(&self.ticket) = None;
        }
        self.neu.notify_one();
    }
}

fn sortieren(l: &mut [Freund]) {
    l.sort_by_cached_key(|f| (f.status.is_none(), f.name.to_lowercase(), f.uuid));
}

/// Fremder Chat-Text: Emojis bleiben ganz, Steuerzeichen und Umkehrungen der Schreibrichtung fallen weg.
fn chat_text(t: &str) -> String {
    t.chars()
        .filter(|c| {
            !c.is_control() && !matches!(c, '§' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        })
        .take(400)
        .collect()
}

#[derive(Deserialize)]
struct Rohnachricht {
    id: String,
    from: Uuid,
    to: Uuid,
    #[serde(default)]
    text: String,
    at: String,
    #[serde(default)]
    media: Option<Rohanhang>,
}

#[derive(Deserialize)]
struct Rohanhang {
    id: String,
    mime: String,
    size: u64,
    #[serde(default)]
    name: String,
    #[serde(default)]
    expired: bool,
}

#[derive(Deserialize)]
struct Nachrichtantwort {
    message: Value,
}

impl Innen {
    fn nachricht(&self, v: &Value) -> Option<Nachricht> {
        let r = Rohnachricht::deserialize(v).ok()?;
        let id_gut = (1..=32).contains(&r.id.len()) && r.id.bytes().all(|b| b.is_ascii_hexdigit());
        let anhang = r.media.and_then(|m| {
            let art = medien::ARTEN.iter().find(|a| a.mime == m.mime)?;
            medien::id_erlaubt(&m.id).then_some(())?;
            let name = sauber(&m.name, 120);
            let mut namen = sperren(&self.freunde.anhaenge);
            if namen.len() > 5000 {
                namen.clear();
            }
            namen.insert(m.id.clone(), name.clone());
            Some(Anhang {
                art: match art.clip {
                    true => Anhangart::Clip,
                    false => Anhangart::Bild,
                },
                mime: art.mime,
                bytes: m.size,
                name,
                abgelaufen: m.expired,
                da: self.medien.finden(&m.id).is_some(),
                id: m.id,
            })
        });
        id_gut.then_some(Nachricht {
            id: r.id,
            von: r.from,
            an: r.to,
            text: chat_text(&r.text),
            zeit: crate::zeit(&r.at).unwrap_or(0),
            anhang,
        })
    }

    fn freunde_an(&self) -> bool {
        sperren(&self.schalter).freunde_an
    }

    /// Spieler, für den jetzt eine Verbindung bestehen soll
    fn freunde_wunsch(&self) -> Option<Wer> {
        let bereit = self.freunde_an() && self.aktiv().is_some_and(|a| !a.abgelaufen);
        self.wer().ok().filter(|_| bereit)
    }

    /// Führt `arbeit` nur aus, wenn Freunde an sind, und bricht beim Ausschalten oder Kontowechsel ab.
    async fn freunde_tun<T, F: std::future::Future<Output = Ergebnis<T>>>(
        &self,
        arbeit: impl FnOnce(Wer) -> F,
    ) -> Ergebnis<T> {
        let wer = self.wer()?;
        // Erst das Zeichen holen, dann den Schalter lesen: So geht beim Ausschalten nichts dazwischen durch.
        let aus = sperren(&self.freunde.aus).clone();
        if !self.freunde_an() {
            return Err(Code::DienstAus.into());
        }
        tokio::select! {
            biased;
            _ = aus.cancelled() => Err(Code::DienstAus.into()),
            r = self.fuer(&wer, arbeit(wer.clone())) => r,
        }
    }

    async fn freunde_post(&self, wer: &Wer, weg: &str, inhalt: Value) -> Ergebnis<Value> {
        let a = self
            .mit_sitzung(wer, Dienst::Capes, JSON_HOECHSTENS, None, |_| {
                let weg = format!("/v1/friends{weg}");
                self.netz
                    .an(Method::POST, Dienst::Capes, &weg)
                    .inhalt(&inhalt)
            })
            .await?;
        netz::auslesen(&a)
    }

    /// Lädt die Liste neu. Zwei gleichzeitig dürfen sich nicht mit dem älteren Stand überholen.
    async fn liste_laden(&self, wer: &Wer) -> Ergebnis<()> {
        #[derive(Deserialize)]
        struct Roh {
            me: RohSpieler,
            #[serde(default)]
            friends: Vec<Value>,
            #[serde(default)]
            incoming: Vec<Value>,
            #[serde(default)]
            outgoing: Vec<Value>,
            #[serde(default)]
            unread: BTreeMap<String, u32>,
        }
        #[derive(Deserialize)]
        struct RohSpieler {
            uuid: Uuid,
            name: String,
        }
        #[derive(Deserialize)]
        struct RohFreund {
            uuid: Uuid,
            name: String,
            #[serde(default)]
            status: Value,
            #[serde(default)]
            callable: bool,
            #[serde(default)]
            since: String,
        }
        #[derive(Deserialize)]
        struct RohAnfrage {
            uuid: Uuid,
            name: String,
            #[serde(default)]
            at: String,
        }
        let _eine = self.freunde.laden.lock().await;
        let a = self
            .mit_sitzung(wer, Dienst::Capes, JSON_HOECHSTENS, None, |_| {
                self.netz
                    .an(Method::GET, Dienst::Capes, "/v1/friends?app=1")
            })
            .await?;
        let r: Roh = netz::auslesen(&a)?;
        if r.me.uuid != wer.uuid {
            return Err(Fehler::from(Code::DienstWeg).technisch("Liste eines anderen Spielers"));
        }
        let mut freunde: Vec<Freund> = r
            .friends
            .iter()
            .take(1000)
            .filter_map(|f| RohFreund::deserialize(f).ok())
            .filter(|f| name_erlaubt(&f.name))
            .map(|f| Freund {
                uuid: f.uuid,
                status: Status::deserialize(&f.status).ok(),
                anrufbar: f.callable,
                seit: crate::zeit(&f.since).unwrap_or(0),
                name: f.name,
            })
            .collect();
        sortieren(&mut freunde);
        let anfragen = |l: &[Value]| {
            let mut l: Vec<_> = l
                .iter()
                .take(1000)
                .filter_map(|a| RohAnfrage::deserialize(a).ok())
                .filter(|a| name_erlaubt(&a.name))
                .map(|a| Anfrage {
                    uuid: a.uuid,
                    name: a.name,
                    zeit: crate::zeit(&a.at).unwrap_or(0),
                })
                .collect();
            l.sort_by_key(|a| std::cmp::Reverse(a.zeit));
            l
        };
        let liste = Liste {
            ich: Spieler {
                uuid: r.me.uuid,
                name: sauber(&r.me.name, 16),
            },
            eingehend: anfragen(&r.incoming),
            ausgehend: anfragen(&r.outgoing),
            ungelesen: r
                .unread
                .into_iter()
                .filter_map(|(id, n)| Some((id.parse().ok()?, n)))
                .filter(|(_, n)| *n > 0)
                .collect(),
            freunde,
        };
        let anders = {
            let mut z = sperren(&self.freunde.zustand);
            if wer.abbruch.is_cancelled() || !self.freunde_an() {
                return Err(Code::Abgebrochen.into());
            }
            z.geladen = Some(Instant::now());
            z.spieler = Some(wer.uuid);
            let anders = z.liste.as_ref() != Some(&liste);
            z.liste = Some(liste);
            anders
        };
        if anders {
            self.senden(Ereignis::FreundeGeaendert);
        }
        Ok(())
    }

    fn liste_aendern(&self, aenderung: impl FnOnce(&mut Liste) -> bool) {
        let anders = {
            let mut z = sperren(&self.freunde.zustand);
            z.liste.as_mut().is_some_and(aenderung)
        };
        if anders {
            self.senden(Ereignis::FreundeGeaendert);
        }
    }

    /// Hält die Live-Verbindung, bis sie endet. `verbunden` wird wahr, sobald alles geladen ist.
    async fn verbinden(&self, wer: &Wer, verbunden: &mut Option<Instant>) -> Fehler {
        match self.lauschen(wer, verbunden).await {
            Ok(()) => Fehler::from(Code::DienstWeg).technisch("Verbindung beendet"),
            Err(f) => f,
        }
    }

    async fn lauschen(&self, wer: &Wer, verbunden: &mut Option<Instant>) -> Ergebnis<()> {
        let anrufe = !sperren(&self.schalter).anrufe_aus;
        let weg = match anrufe {
            true => "/v1/friends/events?client=launcher&app=1&calls=1",
            false => "/v1/friends/events?client=launcher&app=1",
        };
        let a = self
            .strom(wer, Dienst::Capes, || {
                self.netz
                    .an(Method::GET, Dienst::Capes, weg)
                    .timeout(Duration::from_secs(86_400))
            })
            .await?;
        let mut strom = a.bytes_stream();
        let mut rest: Vec<u8> = vec![];
        loop {
            let stueck = tokio::time::timeout(STILLE, strom.next())
                .await
                .map_err(|_| Fehler::from(Code::DienstWeg).technisch("Server schweigt"))?;
            let Some(stueck) = stueck else {
                return Ok(());
            };
            rest.extend_from_slice(&stueck.map_err(netz::netzfehler)?);
            while let Some(ende) = rest.iter().position(|b| *b == b'\n') {
                let zeile: Vec<u8> = rest.drain(..=ende).collect();
                // Der Server schreibt jedes Ereignis in eine Zeile.
                let Some(daten) = zeile.strip_prefix(b"data:") else {
                    continue;
                };
                let Ok(v) = serde_json::from_slice::<Value>(daten) else {
                    continue;
                };
                if v["type"] == "ready" {
                    // Erst jetzt laden: Was danach passiert, steht schon in der Leitung.
                    self.liste_laden(wer).await?;
                    let wieder = {
                        let mut z = sperren(&self.freunde.zustand);
                        z.verbunden = true;
                        z.naechster = None;
                        z.fehler.take().is_some()
                    };
                    *verbunden = Some(Instant::now());
                    self.senden(Ereignis::FreundeGeaendert);
                    if wieder {
                        self.senden(Ereignis::ChatVeraltet);
                    }
                    continue;
                }
                self.ereignis(wer, &v, anrufe).await?;
            }
            if rest.len() > EREIGNIS {
                return Err(Fehler::from(Code::DienstWeg).technisch("Ereignis zu groß"));
            }
        }
    }

    async fn ereignis(&self, wer: &Wer, v: &Value, anrufe: bool) -> Ergebnis<()> {
        let id = |n: &str| v[n].as_str().and_then(|t| t.parse::<Uuid>().ok());
        let name = || v["name"].as_str().filter(|n| name_erlaubt(n));
        match v["type"].as_str().unwrap_or("") {
            "presence" => {
                let Some(wen) = id("uuid") else {
                    return Ok(());
                };
                self.liste_aendern(|l| {
                    let Some(f) = l.freunde.iter_mut().find(|f| f.uuid == wen) else {
                        return false;
                    };
                    let vorher = f.clone();
                    f.status = Status::deserialize(&v["status"])
                        .ok()
                        .filter(|_| v["online"] == true);
                    f.anrufbar = v["callable"] == true;
                    if let Some(n) = name() {
                        f.name = n.into();
                    }
                    let anders = *f != vorher;
                    sortieren(&mut l.freunde);
                    anders
                });
            }
            // Dazu fehlen Zeiten; die ganze Liste ist klein.
            "friends" | "request" => self.liste_laden(wer).await?,
            "removed" => {
                if let Some(wen) = id("uuid") {
                    self.liste_aendern(|l| entfernen(l, wen));
                }
            }
            "message" => {
                let Some(n) = self.nachricht(&v["message"]) else {
                    return Ok(());
                };
                let anderer = match (n.von == wer.uuid, n.an == wer.uuid) {
                    (true, false) => n.an,
                    (false, true) => n.von,
                    _ => return Ok(()),
                };
                let mut gerade_geladen = false;
                let mut bekannt = None;
                self.liste_aendern(|l| {
                    let f = l.freunde.iter().find(|f| f.uuid == anderer);
                    bekannt = f.map(|f| f.name.clone());
                    if n.von == wer.uuid || bekannt.is_none() {
                        return false;
                    }
                    gerade_geladen = true;
                    let z = l.ungelesen.entry(anderer).or_default();
                    *z = (*z + 1).min(NACHRICHTEN as u32);
                    true
                });
                let von = name().filter(|_| n.von == anderer).map(Into::into);
                let name = bekannt.or(von).unwrap_or_default();
                self.senden(Ereignis::ChatNachricht {
                    spieler: anderer,
                    name,
                    nachricht: Box::new(n),
                });
                // Kam sie beim Laden der Liste an, zählt der Server sie dort schon mit.
                let eben = sperren(&self.freunde.zustand)
                    .geladen
                    .is_some_and(|t| t.elapsed() < Duration::from_secs(3));
                if gerade_geladen && eben {
                    self.liste_laden(wer).await?;
                }
            }
            "call" if anrufe => {
                let Some(anruf) = v["callId"].as_str().filter(|i| anruf_id_erlaubt(i)) else {
                    return Ok(());
                };
                match v["state"].as_str() {
                    Some("ringing") => {
                        let (Some(uuid), Some(name)) = (id("from"), name()) else {
                            return Ok(());
                        };
                        let k = Klingelt {
                            anruf: anruf.into(),
                            von: Spieler {
                                uuid,
                                name: name.into(),
                            },
                        };
                        sperren(&self.freunde.zustand).klingelt = Some(k.clone());
                        self.senden(Ereignis::Anruf(Anruf::Klingelt {
                            anruf: k.anruf,
                            von: k.von,
                        }));
                        self.senden(Ereignis::FreundeGeaendert);
                    }
                    Some("ended") => {
                        let grund = match v["reason"].as_str() {
                            Some("answered") => Klingelende::Answered,
                            Some("declined") => Klingelende::Declined,
                            Some("timeout") => Klingelende::Timeout,
                            Some("removed") => Klingelende::Removed,
                            _ => Klingelende::Canceled,
                        };
                        self.klingeln_vorbei(Some(anruf), grund);
                    }
                    _ => {}
                }
            }
            _ => {}
        }
        Ok(())
    }

    /// `anruf`: nur, wenn gerade dieser klingelt
    fn klingeln_vorbei(&self, anruf: Option<&str>, grund: Klingelende) {
        let k = {
            let mut z = sperren(&self.freunde.zustand);
            z.klingelt.take_if(|k| anruf.is_none_or(|a| a == k.anruf))
        };
        if let Some(k) = k {
            self.senden(Ereignis::Anruf(Anruf::Vorbei {
                anruf: k.anruf,
                grund,
            }));
            self.senden(Ereignis::FreundeGeaendert);
        }
    }

    fn getrennt(&self, wer: &Wer, f: Fehler, pause: Duration) {
        {
            let mut z = sperren(&self.freunde.zustand);
            z.spieler = Some(wer.uuid);
            z.verbunden = false;
            z.naechster = Some(crate::jetzt() + pause.as_millis() as i64);
            z.fehler = Some(f);
            for f in z.liste.iter_mut().flat_map(|l| &mut l.freunde) {
                f.status = None;
                f.anrufbar = false;
            }
            if let Some(l) = &mut z.liste {
                sortieren(&mut l.freunde);
            }
        }
        // Kommt die Verbindung wieder und es klingelt noch, meldet der Server es neu.
        self.klingeln_vorbei(None, Klingelende::Timeout);
        self.senden(Ereignis::FreundeGeaendert);
    }
}

fn entfernen(l: &mut Liste, wen: Uuid) -> bool {
    let vorher = (l.freunde.len(), l.eingehend.len(), l.ausgehend.len());
    l.freunde.retain(|f| f.uuid != wen);
    l.eingehend.retain(|f| f.uuid != wen);
    l.ausgehend.retain(|f| f.uuid != wen);
    let ungelesen = l.ungelesen.remove(&wen).is_some();
    ungelesen || vorher != (l.freunde.len(), l.eingehend.len(), l.ausgehend.len())
}

fn anruf_id_erlaubt(id: &str) -> bool {
    id.len() == 16 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// Hält die Verbindung, solange Freunde an sind, und versucht es nach Störungen immer seltener.
pub(crate) async fn dauernd(i: Arc<Innen>) {
    let mut versuch = 0;
    loop {
        let Some(wer) = i.freunde_wunsch() else {
            versuch = 0;
            i.freunde.neu.notified().await;
            continue;
        };
        let mut verbunden = None;
        let f = tokio::select! {
            biased;
            _ = i.freunde.neu.notified() => None,
            _ = wer.abbruch.cancelled() => None,
            f = i.verbinden(&wer, &mut verbunden) => Some(f),
        };
        let Some(f) = f else {
            versuch = 0;
            continue;
        };
        // Reißt sie immer gleich wieder ab, zählt das wie ein Fehlschlag.
        versuch = match verbunden {
            Some(seit) if seit.elapsed() >= STABIL => 0,
            _ => versuch + 1,
        };
        if f.ist(Code::NeuanmeldungNoetig) && i.freunde_wunsch().is_none() {
            // Erst nach einer neuen Anmeldung geht es weiter.
            continue;
        }
        // Startet der Server neu, verlieren alle im selben Augenblick die Verbindung.
        let streuung = Duration::from_millis(u64::from(crate::zufall() % 3000));
        let pause = crate::pause(versuch, HOECHSTENS_WARTEN) + streuung;
        i.getrennt(&wer, f, pause);
        tokio::select! {
            _ = tokio::time::sleep(pause) => {}
            _ = i.freunde.sofort.notified() => {}
            _ = i.freunde.neu.notified() => versuch = 0,
        }
    }
}

impl Salami {
    pub fn freunde_stand(&self) -> Freundestand {
        let i = &self.0;
        let (an, anrufe) = {
            let s = sperren(&i.schalter);
            (s.freunde_an, !s.anrufe_aus)
        };
        let aktiv = i.aktiv();
        let z = sperren(&i.freunde.zustand);
        let verbindung = match &aktiv {
            None => Verbindung::Abgemeldet,
            Some(a) if a.abgelaufen => Verbindung::Abgelaufen,
            _ if !an => Verbindung::Aus,
            _ if z.verbunden => Verbindung::Verbunden,
            _ if z.fehler.is_some() => Verbindung::Getrennt,
            _ => Verbindung::Verbindet,
        };
        let getrennt = verbindung == Verbindung::Getrennt;
        // Nur der Stand des aktiven Spielers, und nichts, solange es aus ist
        let gilt = an && aktiv.is_some_and(|a| Some(a.uuid) == z.spieler);
        Freundestand {
            verbindung,
            fehler: z.fehler.clone().filter(|_| getrennt),
            naechster_versuch: z.naechster.filter(|_| getrennt),
            anrufe,
            liste: z.liste.clone().filter(|_| gilt),
            klingelt: z.klingelt.clone().filter(|_| gilt),
        }
    }

    pub async fn freunde_schalten(&self, an: bool) -> Ergebnis<Freundestand> {
        let i = &self.0;
        if an {
            i.wer()?;
        }
        i.schalter_aendern(move |s| s.freunde_an = an).await?;
        if !an {
            let alt = std::mem::take(&mut *sperren(&i.freunde.aus));
            alt.cancel();
            i.klingeln_vorbei(None, Klingelende::Timeout);
            *sperren(&i.freunde.zustand) = Default::default();
            *sperren(&i.freunde.ticket) = None;
        }
        i.freunde.neu.notify_one();
        i.senden(Ereignis::FreundeGeaendert);
        Ok(self.freunde_stand())
    }

    pub async fn freunde_anrufe_schalten(&self, an: bool) -> Ergebnis<Freundestand> {
        let i = &self.0;
        i.schalter_aendern(move |s| s.anrufe_aus = !an).await?;
        if !an {
            i.klingeln_vorbei(None, Klingelende::Timeout);
        }
        // Ob dieses Gerät Anrufe annimmt, steht in der Adresse der Verbindung.
        i.freunde.neu.notify_one();
        i.senden(Ereignis::FreundeGeaendert);
        Ok(self.freunde_stand())
    }

    pub fn freunde_verbinden(&self) -> Ergebnis<()> {
        self.0.wer()?;
        if !self.0.freunde_an() {
            return Err(Code::DienstAus.into());
        }
        self.0.freunde.sofort.notify_waiters();
        Ok(())
    }

    pub async fn freund_anfragen(&self, name: String) -> Ergebnis<Angefragt> {
        let name = name.trim().to_owned();
        if !name_erlaubt(&name) {
            return Err(Fehler::mit(
                Code::PasstNicht,
                [
                    "Das ist kein Minecraft-Name.",
                    "Er hat höchstens 16 Zeichen: Buchstaben, Ziffern und Unterstriche.",
                    "This is not a Minecraft name.",
                    "It has up to 16 characters: letters, digits and underscores.",
                ],
            ));
        }
        let i = &self.0;
        i.freunde_tun(|wer| async move {
            let r = i
                .freunde_post(&wer, "/request", json!({ "name": name }))
                .await;
            // Bei 409 sagt erst die Liste, ob ihr schon Freunde seid oder kein Platz mehr ist.
            let neu = i.liste_laden(&wer).await;
            let v = match r {
                Err(f) if f.ist(Code::SchonErledigt) => {
                    neu?;
                    let schon = {
                        let z = sperren(&i.freunde.zustand);
                        let l = z.liste.iter().flat_map(|l| &l.freunde);
                        l.into_iter().any(|f| f.name.eq_ignore_ascii_case(&name))
                    };
                    return Err(match schon {
                        true => Fehler::mit(
                            Code::SchonErledigt,
                            [
                                "Ihr seid schon Freunde.",
                                "",
                                "You are already friends.",
                                "",
                            ],
                        ),
                        false => liste_voll(),
                    });
                }
                r => r.map_err(|f| {
                    f.genauer(
                        Code::GibtEsNicht,
                        [
                            "Dieser Spieler nutzt den Salami Client nicht.",
                            "Prüfe den Namen. Er muss Freunde einmal eingeschaltet haben.",
                            "This player does not use the Salami Client.",
                            "Check the name. They need to have turned on friends once.",
                        ],
                    )
                    .genauer(
                        Code::PasstNicht,
                        [
                            "Das geht nicht mit diesem Namen.",
                            "Dich selbst kannst du nicht hinzufügen.",
                            "This name does not work.",
                            "You cannot add yourself.",
                        ],
                    )
                    .genauer(
                        Code::ZuVieleAnfragen,
                        [
                            "Das waren zu viele Anfragen.",
                            "Warte etwas, bevor du wieder jemanden anfragst.",
                            "Those were too many requests.",
                            "Wait a while before you ask someone again.",
                        ],
                    )
                })?,
            };
            Ok(match v["status"].as_str() {
                Some("friends") => Angefragt::Befreundet,
                _ => Angefragt::Angefragt,
            })
        })
        .await
    }

    pub async fn freund_annehmen(&self, spieler: Uuid) -> Ergebnis<()> {
        let r = self.freund_tun(spieler, "/accept").await;
        r.map_err(|f| match f.ist(Code::SchonErledigt) {
            // 409 heißt hier immer: kein Platz.
            true => liste_voll(),
            false => f.genauer(
                Code::GibtEsNicht,
                [
                    "Diese Anfrage gibt es nicht mehr.",
                    "",
                    "This request no longer exists.",
                    "",
                ],
            ),
        })
    }

    pub async fn freund_ablehnen(&self, spieler: Uuid) -> Ergebnis<()> {
        self.freund_tun(spieler, "/deny").await
    }

    pub async fn freund_entfernen(&self, spieler: Uuid) -> Ergebnis<()> {
        self.freund_tun(spieler, "/remove").await
    }

    async fn freund_tun(&self, spieler: Uuid, weg: &str) -> Ergebnis<()> {
        let i = &self.0;
        i.freunde_tun(|wer| async move {
            let r = i.freunde_post(&wer, weg, json!({ "uuid": spieler })).await;
            // Auch nach einem Fehler: Dann war der Stand hier veraltet.
            let _ = i.liste_laden(&wer).await;
            r.map(drop)
        })
        .await
    }

    pub async fn chat_lesen(&self, spieler: Uuid) -> Ergebnis<Vec<Nachricht>> {
        #[derive(Deserialize)]
        struct Verlauf {
            messages: Vec<Value>,
        }
        let i = &self.0;
        i.freunde_tun(|wer| async move {
            let weg = format!("/v1/friends/messages?with={spieler}");
            let a = i
                .mit_sitzung(&wer, Dienst::Capes, JSON_HOECHSTENS, None, |_| {
                    i.netz.an(Method::GET, Dienst::Capes, &weg)
                })
                .await
                .map_err(keine_freunde)?;
            let v: Verlauf = netz::auslesen(&a)?;
            let ab = v.messages.len().saturating_sub(NACHRICHTEN);
            let beteiligt = [wer.uuid, spieler];
            let mut l: Vec<_> = v.messages[ab..]
                .iter()
                .filter_map(|n| i.nachricht(n))
                .filter(|n| beteiligt.contains(&n.von) && beteiligt.contains(&n.an))
                .collect();
            l.sort_by(|a, b| (a.zeit, &a.id).cmp(&(b.zeit, &b.id)));
            i.liste_aendern(|l| l.ungelesen.remove(&spieler).is_some());
            Ok(l)
        })
        .await
    }

    pub async fn chat_gelesen(&self, spieler: Uuid) -> Ergebnis<()> {
        let i = &self.0;
        i.freunde_tun(|wer| async move {
            i.liste_aendern(|l| l.ungelesen.remove(&spieler).is_some());
            i.freunde_post(&wer, "/read", json!({ "with": spieler }))
                .await
                .map(drop)
        })
        .await
    }

    pub async fn chat_senden(&self, spieler: Uuid, text: String) -> Ergebnis<Nachricht> {
        let text = text.trim().to_owned();
        if text.is_empty() || text.encode_utf16().count() > 256 {
            return Err(Fehler::mit(
                Code::PasstNicht,
                [
                    "Eine Nachricht hat 1 bis 256 Zeichen.",
                    "Kürze sie oder schicke zwei.",
                    "A message has 1 to 256 characters.",
                    "Shorten it or send two.",
                ],
            ));
        }
        let i = &self.0;
        i.freunde_tun(|wer| async move {
            let inhalt = json!({ "to": spieler, "text": text });
            let v = i.freunde_post(&wer, "/messages", inhalt).await;
            i.gesendet(v.map_err(keine_freunde)?)
        })
        .await
    }

    /// `name`: Dateiname für den Empfänger
    pub async fn chat_anhang_senden(
        &self,
        spieler: Uuid,
        pfad: PathBuf,
        name: String,
        abbruch: Abbruch,
        melder: Melder,
    ) -> Ergebnis<Nachricht> {
        let i = &self.0;
        i.freunde_tun(|wer| async move {
            let name = sauber(&name, 100);
            abbrechbar(&abbruch, async {
                let a = i.medium_senden(&wer, spieler, &pfad, &name, melder).await;
                let a = a.map_err(|f| {
                    keine_freunde(f).genauer(
                        Code::Voll,
                        [
                            "Beim Salami-Server ist kein Platz mehr für Bilder und Clips.",
                            "Versuche es später noch einmal.",
                            "The Salami server has no more room for images and clips.",
                            "Try again later.",
                        ],
                    )
                })?;
                let mut n = i.gesendet(netz::auslesen(&a)?)?;
                if let Some(a) = &mut n.anhang {
                    i.medium_merken(&a.id, a.mime, &pfad).await;
                    a.da = i.medien.finden(&a.id).is_some();
                }
                Ok(n)
            })
            .await
        })
        .await
    }

    pub async fn chat_anhang_laden(
        &self,
        anhang: String,
        abbruch: Abbruch,
        melder: Melder,
    ) -> Ergebnis<PathBuf> {
        let i = &self.0;
        i.freunde_tun(|wer| async move {
            let r = abbrechbar(&abbruch, i.medium_laden(&wer, &anhang, melder)).await;
            r.map_err(|f| {
                f.genauer(
                    Code::GibtEsNicht,
                    [
                        "Diese Datei liegt nicht mehr beim Salami-Server.",
                        "Bitte deinen Freund, sie noch einmal zu schicken.",
                        "This file is no longer on the Salami server.",
                        "Ask your friend to send it again.",
                    ],
                )
            })
        })
        .await
    }

    /// Datei im Zwischenspeicher und ihr Inhaltstyp
    pub fn anhang(&self, id: &str) -> Option<(PathBuf, &'static str)> {
        self.0.medien.finden(id).map(|(p, a)| (p, a.mime))
    }

    /// Vorschlag für den Speicherdialog
    pub fn anhang_name(&self, id: &str, pfad: &Path) -> String {
        let name = sperren(&self.0.freunde.anhaenge).get(id).cloned();
        name.filter(|n| !n.trim().is_empty()).unwrap_or_else(|| {
            let endung = pfad.extension().unwrap_or_default().to_string_lossy();
            format!("salami.{endung}")
        })
    }

    pub async fn anruf_ticket(&self) -> Ergebnis<Ticket> {
        let i = &self.0;
        i.freunde_tun(|wer| async move {
            let v = i.freunde_post(&wer, "/call/ticket", json!({})).await?;
            let ticket = v["ticket"].as_str().unwrap_or("");
            let gut = (1..=200).contains(&ticket.len())
                && ticket
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b));
            if !gut {
                return Err(Fehler::from(Code::DienstWeg).technisch("Ticket unverständlich"));
            }
            *sperren(&i.freunde.ticket) = Some((wer.uuid, Instant::now()));
            Ok(Ticket {
                adresse: i.netz.adressen.anrufe(),
                ticket: ticket.into(),
            })
        })
        .await
    }

    pub async fn anruf_ablehnen(&self, anruf: String) -> Ergebnis<()> {
        if !anruf_id_erlaubt(&anruf) {
            return Err(Code::PasstNicht.into());
        }
        let i = &self.0;
        i.freunde_tun(|wer| async move {
            i.klingeln_vorbei(Some(&anruf), Klingelende::Declined);
            i.freunde_post(&wer, "/call/decline", json!({ "callId": anruf }))
                .await
                .map(drop)
        })
        .await
    }

    /// Ob ein Anruf jetzt das Mikrofon bekommen darf: nur mit eingeschalteten Freunden und kurz nach einem Ticket.
    pub fn mikrofon_erlaubt(&self, anruf: &str) -> Ergebnis<()> {
        let i = &self.0;
        let wer = i.wer()?;
        if !i.freunde_an() {
            return Err(Code::DienstAus.into());
        }
        let frisch = sperren(&i.freunde.ticket)
            .is_some_and(|(id, t)| id == wer.uuid && t.elapsed() < TICKET_BIS_ANRUF);
        match frisch && anruf_id_erlaubt(anruf) {
            true => Ok(()),
            false => Err(Code::NichtErlaubt.into()),
        }
    }
}

impl Innen {
    fn gesendet(&self, v: Value) -> Ergebnis<Nachricht> {
        let a: Option<Nachrichtantwort> = serde_json::from_value(v).ok();
        a.and_then(|a| self.nachricht(&a.message))
            .ok_or_else(|| Fehler::from(Code::DienstWeg).technisch("Nachricht unverständlich"))
    }
}

fn liste_voll() -> Fehler {
    Fehler::mit(
        Code::Voll,
        [
            "Eine der beiden Freundeslisten ist voll.",
            "Mehr als 100 Freunde gehen nicht.",
            "One of the two friend lists is full.",
            "You can have up to 100 friends.",
        ],
    )
}

fn keine_freunde(f: Fehler) -> Fehler {
    f.genauer(
        Code::NichtErlaubt,
        [
            "Ihr seid keine Freunde mehr.",
            "",
            "You are no longer friends.",
            "",
        ],
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn text_behaelt_emojis() {
        let familie = "\u{1f468}\u{200d}\u{1f469}\u{200d}\u{1f467}";
        assert_eq!(chat_text(familie), familie);
        assert_eq!(chat_text("a\u{202e}b\u{7}§c"), "abc");
    }
}
