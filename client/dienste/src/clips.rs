//! Lädt Clips für die Handy-App hoch: einer nach dem anderen, das Neueste zuerst. Eigener Durchgang neben
//! [`crate::app`], denn ein großer Clip soll weder Spielzeit noch Screenshots aufhalten.

use crate::app::{prozent, Halt};
use crate::bremse::Bremse;
use crate::datei;
use crate::fehler::{Code, Ergebnis, Fehler};
use crate::medien::{frist, koerper};
use crate::netz::{self, Anfrage, Dienst, JSON_HOECHSTENS};
use crate::{als_zeit, sauber, sperren, Ereignis, Innen, Salami, Wer};
use reqwest::header::{CONTENT_LENGTH, CONTENT_TYPE};
use reqwest::Method;
use salami_core::Abbruch;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::sync::Notify;
use uuid::Uuid;

const TAKT: Duration = Duration::from_secs(300);
/// Jünger geänderte Dateien sind vielleicht noch nicht fertig.
const RUHE: Duration = Duration::from_secs(30);
/// Mehr nimmt der Server nie; die genaue Grenze nennt er selbst.
const HOECHSTENS: u64 = 600 << 20;
const JE_ANFRAGE: usize = 1000;
const TEMPO: u64 = 750_000;
/// Der Server wartet 15 Minuten auf einen Clip.
const HOECHSTDAUER: u64 = 600;
/// So oft wird derselbe Clip versucht, bis zum nächsten Start.
const VERSUCHE: u32 = 3;

/// `zeit`: Unix-Millisekunden
#[derive(Clone, Debug, PartialEq)]
pub struct Clip {
    pub pfad: PathBuf,
    pub spiel: Option<String>,
    pub zeit: i64,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Clipabgleich {
    pub laeuft: bool,
    pub dateien: usize,
    pub dateien_gesamt: usize,
    pub halt: Option<Halt>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Bekannt {
    zeit: u64,
    bytes: u64,
    hash: String,
    /// Bei wem er liegt. Ein Clip gehört dem, der ihn zuerst hochgeladen hat.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    spieler: Option<Uuid>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Auskunft {
    missing: Vec<String>,
    #[serde(default)]
    used_bytes: u64,
    #[serde(default = "unbegrenzt")]
    quota_bytes: u64,
    #[serde(default = "unbegrenzt")]
    max_bytes: u64,
}

fn unbegrenzt() -> u64 {
    u64::MAX
}

pub(crate) struct Lager {
    datei: PathBuf,
    verzeichnis: Mutex<BTreeMap<PathBuf, Bekannt>>,
    stand: Mutex<Clipabgleich>,
    wecken: Notify,
    durchgang: Mutex<Abbruch>,
    voll: Mutex<HashSet<Uuid>>,
    /// Fehlgeschlagene Versuche je Clip
    versuche: Mutex<HashMap<String, u32>>,
    bremse: Bremse,
}

impl Lager {
    pub fn oeffnen(ordner: &Path) -> Self {
        let datei = ordner.join("clips_hochgeladen.json");
        Self {
            // Fehlt das Verzeichnis, weiß der Server, was er schon hat.
            verzeichnis: Mutex::new(datei::json_lesen(&datei).ok().flatten().unwrap_or_default()),
            datei,
            stand: Default::default(),
            wecken: Default::default(),
            durchgang: Default::default(),
            voll: Default::default(),
            versuche: Default::default(),
            // Der Server erlaubt 30 Clips je Minute.
            bremse: Bremse::neu(20),
        }
    }

    pub fn anstossen(&self) {
        self.wecken.notify_one();
    }

    pub fn abbrechen(&self) {
        sperren(&self.durchgang).cancel();
    }

    /// Beim Server ist von diesem Spieler nichts mehr da.
    pub fn vergessen(&self, spieler: Uuid) {
        for b in sperren(&self.verzeichnis).values_mut() {
            if b.spieler == Some(spieler) {
                b.spieler = None;
            }
        }
        self.speichern();
        sperren(&self.voll).remove(&spieler);
    }

    fn speichern(&self) {
        let v = sperren(&self.verzeichnis).clone();
        if let Err(f) = datei::json_schreiben(&self.datei, &v) {
            log::warn!("Verzeichnis der Clips nicht gespeichert: {}", f.code());
        }
    }

    fn liegt_bei(&self, spieler: Uuid, hashes: &HashSet<&str>) {
        if hashes.is_empty() {
            return;
        }
        for b in sperren(&self.verzeichnis).values_mut() {
            if hashes.contains(b.hash.as_str()) {
                b.spieler = Some(spieler);
            }
        }
        self.speichern();
    }

    /// Einmal zählen; `true`, wenn es damit genug ist.
    fn gescheitert(&self, hash: &str, wie_oft: u32) -> bool {
        let mut v = sperren(&self.versuche);
        let n = v.entry(hash.into()).or_default();
        *n += wie_oft;
        *n >= VERSUCHE
    }
}

pub(crate) async fn dauernd(i: Arc<Innen>) {
    let mut fehler = 0;
    loop {
        let r = match i.clips_wunsch() {
            None => Ok(false),
            Some(wer) => {
                let abbruch = Abbruch::new();
                *sperren(&i.app.clips.durchgang) = abbruch.clone();
                let r = tokio::select! {
                    biased;
                    _ = abbruch.cancelled() => Err(Code::Abgebrochen.into()),
                    r = i.app_tun(&wer, i.clips_abgleichen(&wer)) => r,
                };
                let voll = sperren(&i.app.clips.voll).contains(&wer.uuid);
                i.clipstand(|s| {
                    s.laeuft = false;
                    s.halt = match &r {
                        _ if voll => Some(Halt::Voll),
                        Err(f) if f.ist(Code::ZuVieleAnfragen) => Some(Halt::ZuVieleAnfragen),
                        Err(f) if !f.ist_abbruch() => Some(Halt::DienstWeg),
                        _ => None,
                    };
                });
                r
            }
        };
        let pause = match &r {
            Err(f) if !f.ist_abbruch() => {
                log::info!("Abgleich der Clips unterbrochen: {}", f.code());
                fehler += 1;
                crate::pause(fehler + 3, TAKT * 6)
            }
            r => {
                fehler = 0;
                match r {
                    // Einer war noch zu frisch.
                    Ok(true) => RUHE + Duration::from_secs(1),
                    _ => TAKT,
                }
            }
        };
        tokio::select! {
            _ = tokio::time::sleep(pause) => {}
            _ = i.app.clips.wecken.notified() => {}
        }
    }
}

impl Innen {
    /// Nur mit gekoppeltem Handy und gültiger Anmeldung
    fn clips_wunsch(&self) -> Option<Wer> {
        let wer = self.wer().ok()?;
        let gilt = self.aktiv().is_some_and(|a| !a.abgelaufen);
        let gekoppelt = self.spielerschalter(wer.uuid).gekoppelt_seit.is_some();
        let voll = sperren(&self.app.clips.voll).contains(&wer.uuid);
        (gilt && gekoppelt && !voll).then_some(wer)
    }

    fn clipstand(&self, aenderung: impl FnOnce(&mut Clipabgleich)) {
        let anders = {
            let mut s = sperren(&self.app.clips.stand);
            let vorher = s.clone();
            aenderung(&mut s);
            *s != vorher
        };
        if anders {
            self.senden(Ereignis::AppGeaendert);
        }
    }

    async fn clips_jetzt(&self) -> Ergebnis<Option<Vec<Clip>>> {
        let umfeld = self.umfeld.clone();
        crate::blockierend(move || Ok(umfeld.clips())).await
    }

    /// Wartet, solange ein Spiel startet. `false`: Inzwischen ausgeschaltet oder getrennt.
    async fn clips_weiter(&self, wer: &Wer) -> Ergebnis<bool> {
        loop {
            let umfeld = self.umfeld.clone();
            if !crate::blockierend(move || Ok(umfeld.startet())).await? {
                break;
            }
            self.clipstand(|s| s.halt = Some(Halt::SpielStartet));
            tokio::time::sleep(Duration::from_secs(2)).await;
        }
        self.clipstand(|s| s.halt = None);
        let gekoppelt = self.spielerschalter(wer.uuid).gekoppelt_seit.is_some();
        Ok(gekoppelt && self.clips_jetzt().await?.is_some())
    }

    /// `true`: Es gibt noch einen, der erst liegen bleiben muss.
    async fn clips_abgleichen(self: &Arc<Self>, wer: &Wer) -> Ergebnis<bool> {
        let lager = &self.app.clips;
        let Some(mut clips) = self.clips_jetzt().await?.filter(|c| !c.is_empty()) else {
            self.clipstand(|s| *s = Default::default());
            return Ok(false);
        };
        clips.sort_by_key(|c| std::cmp::Reverse(c.zeit));
        let mut zu_frisch = false;
        let mut summen = vec![];
        for c in clips {
            let pfad = c.pfad.clone();
            let marke = crate::blockierend(move || Ok(marke(&pfad))).await?;
            match marke {
                Some((_, _, false)) => zu_frisch = true,
                Some((zeit, bytes, true)) if bytes <= HOECHSTENS => {
                    let bekannt = sperren(&lager.verzeichnis).get(&c.pfad).cloned();
                    let bekannt = bekannt.filter(|b| (b.zeit, b.bytes) == (zeit, bytes));
                    match bekannt {
                        Some(b) => summen.push((c, bytes, b.hash)),
                        None => {
                            if !self.clips_weiter(wer).await? {
                                return Ok(false);
                            }
                            let pfad = c.pfad.clone();
                            let hash = crate::blockierend(move || Ok(pruefsumme(&pfad))).await?;
                            let Some(hash) = hash else { continue };
                            let neu = Bekannt {
                                zeit,
                                bytes,
                                hash: hash.clone(),
                                spieler: None,
                            };
                            sperren(&lager.verzeichnis).insert(c.pfad.clone(), neu);
                            lager.speichern();
                            summen.push((c, bytes, hash));
                        }
                    }
                }
                _ => {}
            }
        }
        let vergeben: HashSet<String> = {
            let v = sperren(&lager.verzeichnis);
            let weg = v.values().filter(|b| b.spieler.is_some());
            weg.map(|b| b.hash.clone()).collect()
        };
        let mut da = HashSet::new();
        summen.retain(|(_, _, h)| {
            !vergeben.contains(h) && !lager.gescheitert(h, 0) && da.insert(h.clone())
        });
        if summen.is_empty() {
            return Ok(zu_frisch);
        }
        // Das Handy kann sich selbst getrennt haben; dann geht nichts mehr hinaus.
        if self.geraete(wer).await?.is_empty() {
            return Ok(false);
        }
        let mut fehlen = HashSet::new();
        for teil in summen.chunks(JE_ANFRAGE) {
            let teil: Vec<&str> = teil.iter().map(|(_, _, h)| h.as_str()).collect();
            fehlen.extend(self.clips_fragen(wer, &teil).await?.missing);
        }
        let beim_server = summen.iter().map(|(_, _, h)| h.as_str());
        let beim_server = beim_server.filter(|h| !fehlen.contains(*h)).collect();
        lager.liegt_bei(wer.uuid, &beim_server);
        summen.retain(|(_, _, h)| fehlen.contains(h));
        self.clipstand(|s| {
            (s.laeuft, s.dateien, s.dateien_gesamt) = (!summen.is_empty(), 0, summen.len());
        });
        for (n, (c, bytes, hash)) in summen.iter().enumerate() {
            if !self.clips_weiter(wer).await? {
                return Ok(false);
            }
            // Der freie Platz ändert sich mit jedem Clip.
            let a = self.clips_fragen(wer, &[hash]).await?;
            if a.used_bytes >= a.quota_bytes {
                sperren(&lager.voll).insert(wer.uuid);
                return Ok(false);
            }
            if !a.missing.is_empty() && *bytes <= a.max_bytes {
                lager.bremse.warten().await;
                match self.clip_hochladen(wer, c, *bytes, hash).await {
                    Ok(()) => {
                        lager.liegt_bei(wer.uuid, &HashSet::from([hash.as_str()]));
                        // Auch Clips zählen für Quests.
                        self.quests.anstossen();
                    }
                    Err(f) if f.ist(Code::Voll) => {
                        sperren(&lager.voll).insert(wer.uuid);
                        return Ok(false);
                    }
                    // Dieser eine geht nicht; noch einmal hundert Megabyte zu schicken hilft nicht.
                    Err(f)
                        if [Code::PasstNicht, Code::ZuGross].iter().any(|c| f.ist(*c))
                            || matches!(f, Fehler::Kern(_)) && !f.ist_abbruch() =>
                    {
                        log::info!("Clip übersprungen: {}", f.code());
                        lager.gescheitert(hash, VERSUCHE);
                    }
                    Err(f) => {
                        if !f.ist_abbruch() && !f.ist(Code::ZuVieleAnfragen) {
                            lager.gescheitert(hash, 1);
                        }
                        return Err(f);
                    }
                }
            }
            self.clipstand(|s| s.dateien = n + 1);
        }
        Ok(zu_frisch)
    }

    async fn clips_fragen(&self, wer: &Wer, hashes: &[&str]) -> Ergebnis<Auskunft> {
        let inhalt = json!({ "hashes": hashes });
        let a = self
            .mit_sitzung(wer, Dienst::App, JSON_HOECHSTENS, None, |_| {
                self.netz
                    .an(Method::POST, Dienst::App, "/v1/sync/clips/check")
                    .inhalt(&inhalt)
            })
            .await?;
        netz::auslesen(&a)
    }

    async fn clip_hochladen(&self, wer: &Wer, c: &Clip, bytes: u64, hash: &str) -> Ergebnis<()> {
        let name = c.pfad.file_stem().unwrap_or_default().to_string_lossy();
        let mut verbraucht = None;
        loop {
            let token = self.sitzung(wer, Dienst::App, verbraucht.as_ref()).await?;
            let tempo = TEMPO.max(bytes / HOECHSTDAUER);
            let koerper = koerper(&c.pfad, bytes, None, Some(tempo)).await?;
            let weg = format!("/v1/sync/clips/{hash}");
            let mut r = self
                .netz
                .an(Method::PUT, Dienst::App, &weg)
                .timeout(frist(bytes))
                .header(CONTENT_TYPE, "video/mp4")
                .header(CONTENT_LENGTH, bytes)
                .header("X-Recorded-At", als_zeit(c.zeit))
                .header("X-Clip-Name", prozent(&sauber(&name, 120)));
            if let Some(s) = &c.spiel {
                r = r.header("X-Game", prozent(&sauber(s, 60)));
            }
            let a = netz::schicken(r.token(&token).body(koerper), 64 << 10).await?;
            if netz::abgemeldet(&a) && verbraucht.is_none() {
                verbraucht = Some(token);
                continue;
            }
            return netz::pruefen(a, None).map(drop);
        }
    }
}

/// Änderungszeit, Größe und ob die Datei lange genug ruht
fn marke(pfad: &Path) -> Option<(u64, u64, bool)> {
    let m = fs::metadata(pfad).ok()?;
    let t = m.modified().ok()?;
    let ruht = SystemTime::now().duration_since(t).is_ok_and(|d| d >= RUHE);
    let zeit = t.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64;
    Some((zeit, m.len(), ruht))
}

/// `None`, wenn die Datei fehlt oder kein MP4 ist
fn pruefsumme(pfad: &Path) -> Option<String> {
    let mut d = fs::File::open(pfad).ok()?;
    let mut kopf = [0; 12];
    d.read_exact(&mut kopf).ok()?;
    if &kopf[4..8] != b"ftyp" {
        return None;
    }
    let mut h = Sha256::new();
    h.update(kopf);
    let mut stueck = vec![0; 256 << 10];
    loop {
        match d.read(&mut stueck).ok()? {
            0 => return Some(crate::capebild::hex(&h.finalize())),
            n => h.update(&stueck[..n]),
        }
    }
}

impl Salami {
    pub fn clips_abgleich(&self) -> Clipabgleich {
        sperren(&self.0.app.clips.stand).clone()
    }

    /// Ein Clip ist dazugekommen, oder `salami_app_clips` hat sich geändert.
    pub fn clips_anstossen(&self) {
        self.0.app.clips.anstossen();
    }

    /// Ausgeschaltet: Auch der Clip, der gerade hochgeht, soll nicht mehr ankommen.
    pub fn clips_abbrechen(&self) {
        self.0.app.clips.abbrechen();
    }
}
