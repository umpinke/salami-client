//! Handy-App: koppeln, Geräte, Spielzeit melden und Screenshots hochladen. Ohne Kopplung und ohne Quests geht
//! nichts zum App-Server; nur mit Quests nur die Spielzeit.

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
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::future::Future;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::sync::Notify;
use uuid::Uuid;

/// So oft wird ein laufendes Spiel gemeldet und nach neuen Bildern gesehen.
const TAKT: Duration = Duration::from_secs(300);
const NACHFRAGEN: Duration = Duration::from_secs(3);
const BILD: u64 = 25 << 20;
const JE_ANFRAGE: usize = 1000;
/// Hochladen soll weder das Spiel noch die Leitung ausbremsen.
const TEMPO: u64 = 750_000;

/// Ein Screenshot in einem Profil. `zeit`: Unix-Millisekunden
#[derive(Clone, Debug)]
pub struct Screenshot {
    pub pfad: PathBuf,
    pub profil: String,
    pub zeit: i64,
    /// Wer gespielt hat. Zur Handy-App geht nur Eigenes, nichts ohne Spieler.
    pub spieler: Option<Uuid>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Geraet {
    pub id: String,
    pub name: String,
    pub gekoppelt: i64,
    pub zuletzt: i64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Kopplung {
    pub code: String,
    pub adresse: String,
    pub ablauf: i64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Lage {
    Abgemeldet,
    Abgelaufen,
    Aus,
    NurQuests,
    Gekoppelt,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Halt {
    Voll,
    DienstWeg,
    ZuVieleAnfragen,
    SpielStartet,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Abgleich {
    pub laeuft: bool,
    pub sitzungen_offen: usize,
    pub dateien: usize,
    pub dateien_gesamt: usize,
    pub zuletzt: Option<i64>,
    pub halt: Option<Halt>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Appstand {
    pub lage: Lage,
    pub abgleich: Abgleich,
    /// „Alles löschen“ ist beim Server noch nicht bestätigt; der Launcher versucht es weiter.
    pub loeschen_offen: bool,
}

/// Was von einer Bilddatei bekannt ist, damit sie nicht bei jedem Durchgang neu gelesen wird
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Bekannt {
    zeit: u64,
    bytes: u64,
    hash: String,
    /// Bei wem es liegt. Ein Bild gehört dem, der es zuerst hochgeladen hat, nicht jedem Konto dieses Rechners.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    spieler: Option<Uuid>,
}

/// So oft wird dieselbe Datei versucht, bis zum nächsten Start.
const VERSUCHE: u32 = 3;

/// Fehlgeschlagene Versuche je Prüfsumme
#[derive(Default)]
pub(crate) struct Versuche(Mutex<HashMap<String, u32>>);

impl Versuche {
    pub fn genug(&self, hash: &str) -> bool {
        sperren(&self.0).get(hash).is_some_and(|n| *n >= VERSUCHE)
    }

    pub fn gescheitert(&self, hash: &str) {
        *sperren(&self.0).entry(hash.into()).or_default() += 1;
    }

    pub fn nie_wieder(&self, hash: &str) {
        sperren(&self.0).insert(hash.into(), VERSUCHE);
    }
}

type Verzeichnis = BTreeMap<PathBuf, Bekannt>;

pub(crate) struct Lager {
    datei: PathBuf,
    verzeichnis: Mutex<Verzeichnis>,
    abgleich: Mutex<Abgleich>,
    wecken: Notify,
    /// Bricht den laufenden Durchgang ab.
    durchgang: Mutex<Abbruch>,
    koppeln: Mutex<Abbruch>,
    /// Löschen des Kontos und alles andere schließen sich aus: Eine späte Anfrage legte es sonst wieder an.
    konto: tokio::sync::RwLock<()>,
    voll: Mutex<HashSet<Uuid>>,
    versuche: Versuche,
    bremse: Bremse,
    gemeldet: Arc<AtomicBool>,
    pub clips: crate::clips::Lager,
}

impl Lager {
    pub fn oeffnen(ordner: &Path) -> Self {
        let datei = ordner.join("hochgeladen.json");
        Self {
            // Geht das Verzeichnis verloren, fragt der Launcher den Server neu; doppelt geladen wird nichts.
            verzeichnis: Mutex::new(datei::json_lesen(&datei).ok().flatten().unwrap_or_default()),
            datei,
            abgleich: Default::default(),
            wecken: Default::default(),
            durchgang: Default::default(),
            koppeln: Default::default(),
            konto: Default::default(),
            voll: Default::default(),
            versuche: Default::default(),
            // Der Server erlaubt 120 Bilder je Minute und Spieler.
            bremse: Bremse::neu(60),
            gemeldet: Default::default(),
            clips: crate::clips::Lager::oeffnen(ordner),
        }
    }

    pub fn anstossen(&self) {
        self.wecken.notify_one();
        self.clips.anstossen();
    }

    pub fn konto_gewechselt(&self) {
        sperren(&self.koppeln).cancel();
        *sperren(&self.abgleich) = Default::default();
    }

    fn speichern(&self) {
        let v = sperren(&self.verzeichnis).clone();
        if let Err(f) = datei::json_schreiben(&self.datei, &v) {
            log::warn!(
                "Verzeichnis der Screenshots nicht gespeichert: {}",
                f.code()
            );
        }
    }
}

/// Meldet laufende Spiele und lädt hoch, solange etwas davon eingeschaltet ist.
pub(crate) async fn dauernd(i: Arc<Innen>) {
    let mut versuch = 0;
    loop {
        let Some(wer) = i.app_wunsch() else {
            versuch = 0;
            i.app.wecken.notified().await;
            continue;
        };
        let abbruch = Abbruch::new();
        *sperren(&i.app.durchgang) = abbruch.clone();
        i.abgleich_aendern(|a| a.laeuft = true);
        let r = tokio::select! {
            biased;
            _ = abbruch.cancelled() => Err(Code::Abgebrochen.into()),
            r = i.app_tun(&wer, i.abgleichen(&wer)) => r,
        };
        let halt = match &r {
            Ok(()) => sperren(&i.app.voll)
                .contains(&wer.uuid)
                .then_some(Halt::Voll),
            Err(f) => match f.dienstcode() {
                Some(Code::Abgebrochen) => None,
                Some(Code::ZuVieleAnfragen) => Some(Halt::ZuVieleAnfragen),
                Some(Code::Voll) => Some(Halt::Voll),
                _ => Some(Halt::DienstWeg),
            },
        };
        if let Err(f) = &r {
            if !f.ist_abbruch() {
                log::info!("Abgleich mit der App unterbrochen: {}", f.code());
            }
        }
        i.abgleich_aendern(|a| {
            a.laeuft = false;
            a.halt = halt;
            if r.is_ok() {
                a.zuletzt = Some(crate::jetzt());
            }
        });
        versuch = match &r {
            Err(f) if !f.ist_abbruch() => versuch + 1,
            _ => 0,
        };
        let pause = match versuch {
            0 => TAKT,
            n => crate::pause(n + 3, TAKT * 6),
        };
        tokio::select! {
            _ = tokio::time::sleep(pause) => {}
            _ = i.app.wecken.notified() => {}
        }
    }
}

impl Innen {
    fn app_wunsch(&self) -> Option<Wer> {
        let wer = self.wer().ok()?;
        let gilt = self.aktiv().is_some_and(|a| !a.abgelaufen);
        let s = self.spielerschalter(wer.uuid);
        let an =
            s.quests_seit.is_some() || s.gekoppelt_seit.is_some() || self.loeschen_offen(wer.uuid);
        (gilt && an).then_some(wer)
    }

    /// Alles, was mit der App-Sitzung geschieht, läuft hierdurch.
    pub(crate) async fn app_tun<T>(
        self: &Arc<Self>,
        wer: &Wer,
        arbeit: impl Future<Output = Ergebnis<T>>,
    ) -> Ergebnis<T> {
        let _konto = loop {
            let konto = self.app.konto.read().await;
            if !self.loeschen_offen(wer.uuid) {
                break konto;
            }
            drop(konto);
            // Erst muss alles Frühere weg sein; sonst träfe das Löschen später Neues.
            self.fuer(wer, async {
                let _allein = self.app.konto.write().await;
                self.konto_loeschen(wer).await
            })
            .await?;
        };
        self.fuer(wer, arbeit).await
    }

    fn loeschen_offen(&self, spieler: Uuid) -> bool {
        sperren(&self.schalter).loeschen.contains(&spieler)
    }

    /// Löscht beim Server, was der Spieler dort löschen wollte. Nur mit `konto` für sich allein aufrufen.
    async fn konto_loeschen(self: &Arc<Self>, wer: &Wer) -> Ergebnis<()> {
        if !self.loeschen_offen(wer.uuid) {
            return Ok(());
        }
        self.mit_sitzung(wer, Dienst::App, JSON_HOECHSTENS, None, |_| {
            self.netz.an(Method::DELETE, Dienst::App, "/v1/account")
        })
        .await?;
        let id = wer.uuid;
        self.schalter_aendern(move |s| {
            s.loeschen.remove(&id);
        })
        .await?;
        self.token_merken(id, Dienst::App, None).await;
        self.senden(Ereignis::AppGeaendert);
        Ok(())
    }

    /// Sagt der Oberfläche Bescheid, höchstens einmal je Sekunde.
    fn abgleich_aendern(&self, aenderung: impl FnOnce(&mut Abgleich)) {
        let anders = {
            let mut a = sperren(&self.app.abgleich);
            let vorher = a.clone();
            aenderung(&mut a);
            *a != vorher
        };
        if !anders || self.app.gemeldet.swap(true, Ordering::SeqCst) {
            return;
        }
        let (gemeldet, sender, ende) = (
            self.app.gemeldet.clone(),
            self.sender.clone(),
            self.ende.clone(),
        );
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_secs(1)).await;
            gemeldet.store(false, Ordering::SeqCst);
            if !ende.is_cancelled() {
                sender(Ereignis::AppGeaendert);
            }
        });
    }

    async fn abgleichen(self: &Arc<Self>, wer: &Wer) -> Ergebnis<()> {
        self.spielzeit_melden(wer).await?;
        let gekoppelt = self.spielerschalter(wer.uuid).gekoppelt_seit.is_some();
        if !gekoppelt || sperren(&self.app.voll).contains(&wer.uuid) {
            return Ok(());
        }
        let umfeld = self.umfeld.clone();
        let mut bilder = crate::blockierend(move || {
            Ok(match umfeld.abgleich_an() {
                true => umfeld.screenshots(),
                false => vec![],
            })
        })
        .await?;
        bilder.retain(|b| b.spieler == Some(wer.uuid));
        if bilder.is_empty() {
            return Ok(());
        }
        // Das Handy kann sich selbst getrennt haben; dann geht nichts mehr hinaus.
        if self.geraete(wer).await?.is_empty() {
            return Ok(());
        }
        match self.bilder_abgleichen(wer, bilder).await {
            Err(f) if f.ist(Code::Voll) => {
                sperren(&self.app.voll).insert(wer.uuid);
                Err(f)
            }
            r => r,
        }
    }

    async fn startet(&self) -> Ergebnis<bool> {
        let umfeld = self.umfeld.clone();
        crate::blockierend(move || Ok(umfeld.startet())).await
    }

    /// Wartet, solange ein Spiel startet.
    async fn freie_bahn(&self) -> Ergebnis<()> {
        while self.startet().await? {
            self.abgleich_aendern(|a| a.halt = Some(Halt::SpielStartet));
            tokio::time::sleep(Duration::from_secs(2)).await;
        }
        self.abgleich_aendern(|a| a.halt = None);
        Ok(())
    }

    async fn bilder_abgleichen(&self, wer: &Wer, bilder: Vec<Screenshot>) -> Ergebnis<()> {
        #[derive(Deserialize)]
        struct Fehlende {
            missing: Vec<String>,
        }
        self.app_verzeichnis(&bilder).await?;
        let mut meine: Vec<(Screenshot, String)> = {
            let v = sperren(&self.app.verzeichnis);
            // Dasselbe Bild in zwei Profilen zählt einmal, und das eines anderen Spielers gar nicht.
            let fremd: HashSet<&str> = v
                .values()
                .filter(|b| b.spieler.is_some_and(|s| s != wer.uuid))
                .map(|b| b.hash.as_str())
                .collect();
            let mut da = HashSet::new();
            bilder
                .into_iter()
                .filter_map(|b| {
                    let k = v.get(&b.pfad)?;
                    let offen = k.spieler.is_none()
                        && !fremd.contains(k.hash.as_str())
                        && !self.app.versuche.genug(&k.hash);
                    (offen && da.insert(k.hash.clone())).then(|| (b, k.hash.clone()))
                })
                .collect()
        };
        // Das Neueste zuerst; darauf wartet der Spieler am ehesten.
        meine.sort_by_key(|(b, _)| std::cmp::Reverse(b.zeit));
        let mut fehlen = HashSet::new();
        for teil in meine.chunks(JE_ANFRAGE) {
            let hashes: Vec<&str> = teil.iter().map(|(_, h)| h.as_str()).collect();
            let inhalt = json!({ "hashes": hashes });
            let a = self
                .mit_sitzung(wer, Dienst::App, JSON_HOECHSTENS, None, |_| {
                    self.netz
                        .an(Method::POST, Dienst::App, "/v1/sync/screenshots/check")
                        .inhalt(&inhalt)
                })
                .await?;
            fehlen.extend(netz::auslesen::<Fehlende>(&a)?.missing);
        }
        let (laden, da): (Vec<_>, Vec<_>) =
            meine.into_iter().partition(|(_, h)| fehlen.contains(h));
        self.liegt_bei(wer.uuid, da.iter().map(|(_, h)| h.as_str()));
        self.abgleich_aendern(|a| (a.dateien, a.dateien_gesamt) = (0, laden.len()));
        if laden.is_empty() {
            return Ok(());
        }
        let r = self.bilder_hochladen(wer, laden).await;
        // Auch Screenshots zählen für Quests.
        self.quests.anstossen();
        r
    }

    async fn bilder_hochladen(&self, wer: &Wer, laden: Vec<(Screenshot, String)>) -> Ergebnis<()> {
        for (n, (b, hash)) in laden.iter().enumerate() {
            self.freie_bahn().await?;
            // Schalter und Kopplung können sich seit dem Beginn geändert haben.
            let umfeld = self.umfeld.clone();
            let an = crate::blockierend(move || Ok(umfeld.abgleich_an())).await?;
            if !an || self.spielerschalter(wer.uuid).gekoppelt_seit.is_none() {
                return Ok(());
            }
            self.app.bremse.warten().await;
            match self.bild_hochladen(wer, b, hash).await {
                Ok(()) => self.liegt_bei(wer.uuid, [hash.as_str()]),
                // Dieses eine Bild geht nicht, z. B. gerade gelöscht oder kein PNG.
                Err(f)
                    if [Code::PasstNicht, Code::ZuGross].iter().any(|c| f.ist(*c))
                        || matches!(f, Fehler::Kern(_)) =>
                {
                    log::info!("Screenshot übersprungen: {}", f.code());
                    if !matches!(f, Fehler::Kern(_)) {
                        self.app.versuche.nie_wieder(hash);
                    }
                }
                Err(f) => {
                    if ![Code::Voll, Code::ZuVieleAnfragen]
                        .iter()
                        .any(|c| f.ist(*c))
                        && !f.ist_abbruch()
                    {
                        self.app.versuche.gescheitert(hash);
                    }
                    return Err(f);
                }
            }
            self.abgleich_aendern(|a| a.dateien = n + 1);
        }
        Ok(())
    }

    fn liegt_bei<'a>(&self, spieler: Uuid, hashes: impl IntoIterator<Item = &'a str>) {
        let hashes: HashSet<&str> = hashes.into_iter().collect();
        if hashes.is_empty() {
            return;
        }
        for b in sperren(&self.app.verzeichnis).values_mut() {
            if hashes.contains(b.hash.as_str()) {
                b.spieler = Some(spieler);
            }
        }
        self.app.speichern();
    }

    /// Bringt die Prüfsummen auf den neuesten Stand. Liest nur Neues und Geändertes.
    async fn app_verzeichnis(&self, bilder: &[Screenshot]) -> Ergebnis<()> {
        let mut geaendert = false;
        for b in bilder {
            let pfad = b.pfad.clone();
            let marke = move || {
                let m = fs::metadata(&pfad).ok()?;
                let t = m.modified().ok()?;
                // Vielleicht schreibt das Spiel noch daran.
                let fertig = SystemTime::now()
                    .duration_since(t)
                    .is_ok_and(|d| d > Duration::from_secs(5));
                let zeit = t.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64;
                (fertig && m.len() <= BILD).then_some((zeit, m.len(), pfad))
            };
            let Some((zeit, bytes, pfad)) = crate::blockierend(move || Ok(marke())).await? else {
                continue;
            };
            let bekannt = sperren(&self.app.verzeichnis)
                .get(&pfad)
                .is_some_and(|k| (k.zeit, k.bytes) == (zeit, bytes));
            if bekannt {
                continue;
            }
            self.freie_bahn().await?;
            let p = pfad.clone();
            let Some(hash) = crate::blockierend(move || Ok(pruefsumme(&p))).await? else {
                continue;
            };
            let neu = Bekannt {
                zeit,
                bytes,
                hash,
                spieler: None,
            };
            sperren(&self.app.verzeichnis).insert(pfad, neu);
            geaendert = true;
        }
        if geaendert {
            self.app.speichern();
        }
        Ok(())
    }

    async fn bild_hochladen(&self, wer: &Wer, b: &Screenshot, hash: &str) -> Ergebnis<()> {
        let laenge = tokio::fs::metadata(&b.pfad)
            .await
            .map_err(|e| salami_core::Fehler::datei(&b.pfad, e))?
            .len();
        let name = b.pfad.file_name().unwrap_or_default().to_string_lossy();
        let mut verbraucht = None;
        loop {
            let token = self.sitzung(wer, Dienst::App, verbraucht.as_ref()).await?;
            let koerper = koerper(&b.pfad, laenge, None, Some(TEMPO)).await?;
            let r = self
                .netz
                .an(
                    Method::PUT,
                    Dienst::App,
                    &format!("/v1/sync/screenshots/{hash}"),
                )
                .timeout(frist(laenge))
                .header(CONTENT_TYPE, "image/png")
                .header(CONTENT_LENGTH, laenge)
                .header("X-Taken-At", als_zeit(b.zeit))
                .header("X-Profile", prozent(&sauber(&b.profil, 80)))
                .header("X-File-Name", prozent(&sauber(&name, 120)))
                .token(&token)
                .body(koerper);
            let a = netz::schicken(r, 64 << 10).await?;
            if netz::abgemeldet(&a) && verbraucht.is_none() {
                verbraucht = Some(token);
                continue;
            }
            return netz::pruefen(a, None).map(drop);
        }
    }

    /// Fragt die gekoppelten Geräte ab und merkt sich, ob es welche gibt.
    pub(crate) async fn geraete(self: &Arc<Self>, wer: &Wer) -> Ergebnis<Vec<Geraet>> {
        #[derive(Deserialize)]
        struct Antwort {
            devices: Vec<Value>,
        }
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Roh {
            id: String,
            #[serde(default)]
            name: String,
            paired_at: String,
            last_seen: String,
        }
        let a = self
            .mit_sitzung(wer, Dienst::App, JSON_HOECHSTENS, None, |_| {
                self.netz.an(Method::GET, Dienst::App, "/v1/devices")
            })
            .await?;
        let a: Antwort = netz::auslesen(&a)?;
        let l: Vec<Geraet> = a
            .devices
            .iter()
            .take(50)
            .filter_map(|d| {
                let r = Roh::deserialize(d).ok()?;
                geraet_erlaubt(&r.id).then_some(())?;
                Some(Geraet {
                    id: r.id,
                    name: sauber(&r.name, 60),
                    gekoppelt: crate::zeit(&r.paired_at)?,
                    zuletzt: crate::zeit(&r.last_seen)?,
                })
            })
            .collect();
        self.gekoppelt_merken(wer.uuid, !l.is_empty()).await?;
        Ok(l)
    }

    async fn gekoppelt_merken(self: &Arc<Self>, spieler: Uuid, gekoppelt: bool) -> Ergebnis<()> {
        if self.spielerschalter(spieler).gekoppelt_seit.is_some() == gekoppelt {
            return Ok(());
        }
        self.schalter_aendern(move |s| {
            let s = s.spieler.entry(spieler).or_default();
            s.gekoppelt_seit = gekoppelt.then(crate::jetzt);
        })
        .await?;
        self.senden(Ereignis::AppGeaendert);
        self.app.anstossen();
        Ok(())
    }

    /// Wartet bis zum Ablauf des Codes auf ein neues Gerät.
    async fn auf_geraet_warten(self: &Arc<Self>, wer: &Wer, vorher: HashSet<String>, ablauf: i64) {
        while crate::jetzt() < ablauf {
            tokio::time::sleep(NACHFRAGEN).await;
            let Ok(l) = self.app_tun(wer, self.geraete(wer)).await else {
                continue;
            };
            if let Some(g) = l.into_iter().find(|g| !vorher.contains(&g.id)) {
                self.senden(Ereignis::AppGekoppelt(g));
                self.app.anstossen();
                return;
            }
        }
    }
}

fn geraet_erlaubt(id: &str) -> bool {
    (1..=40).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}

/// `None`, wenn die Datei fehlt oder kein PNG ist
fn pruefsumme(pfad: &Path) -> Option<String> {
    let mut d = fs::File::open(pfad).ok()?;
    let mut h = Sha256::new();
    let mut stueck = vec![0; 256 << 10];
    let mut anfang = true;
    loop {
        let n = d.read(&mut stueck).ok()?;
        if anfang && !stueck[..n].starts_with(b"\x89PNG\r\n\x1a\n") {
            return None;
        }
        anfang = false;
        if n == 0 {
            return Some(crate::capebild::hex(&h.finalize()));
        }
        h.update(&stueck[..n]);
    }
}

/// Kopfzeilen vertragen nur ASCII; der Server erwartet Prozentzeichen.
pub(crate) fn prozent(t: &str) -> String {
    t.bytes()
        .map(|b| match b {
            b if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) => char::from(b).to_string(),
            b => format!("%{b:02X}"),
        })
        .collect()
}

impl Salami {
    pub fn app_stand(&self) -> Appstand {
        let i = &self.0;
        let lage = match i.aktiv() {
            None => Lage::Abgemeldet,
            Some(a) if a.abgelaufen => Lage::Abgelaufen,
            Some(a) => {
                let s = i.spielerschalter(a.uuid);
                match (s.gekoppelt_seit, s.quests_seit) {
                    (Some(_), _) => Lage::Gekoppelt,
                    (None, Some(_)) => Lage::NurQuests,
                    _ => Lage::Aus,
                }
            }
        };
        let mut abgleich = sperren(&i.app.abgleich).clone();
        abgleich.sitzungen_offen = i.aktiv().map_or(0, |a| i.spielzeit.zu_melden(a.uuid).len());
        if !matches!(lage, Lage::Gekoppelt | Lage::NurQuests) {
            (abgleich.laeuft, abgleich.halt) = (false, None);
        }
        let loeschen_offen = i.aktiv().is_some_and(|a| i.loeschen_offen(a.uuid));
        Appstand {
            lage,
            abgleich,
            loeschen_offen,
        }
    }

    pub async fn app_koppeln(&self) -> Ergebnis<Kopplung> {
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Antwort {
            code: String,
            expires_at: String,
            url: String,
        }
        let i = &self.0;
        let wer = i.wer()?;
        self.app_koppeln_beenden();
        let (vorher, a) = i
            .app_tun(&wer, async {
                let vorher = i.geraete(&wer).await?;
                let a = i
                    .mit_sitzung(&wer, Dienst::App, JSON_HOECHSTENS, None, |_| {
                        i.netz
                            .an(Method::POST, Dienst::App, "/v1/pair/code")
                            .inhalt(&json!({}))
                    })
                    .await?;
                Ok((vorher, netz::auslesen::<Antwort>(&a)?))
            })
            .await?;
        let unklar = || Fehler::from(Code::DienstWeg).technisch("Code zum Koppeln unverständlich");
        let ablauf = crate::zeit(&a.expires_at).ok_or_else(unklar)?;
        let gut = a.code.len() == 6
            && a.code.bytes().all(|b| b.is_ascii_digit())
            && a.url == format!("salami://pair?code={}", a.code);
        if !gut {
            return Err(unklar());
        }
        let abbruch = wer.abbruch.child_token();
        *sperren(&i.app.koppeln) = abbruch.clone();
        let (i, vorher) = (i.clone(), vorher.into_iter().map(|g| g.id).collect());
        // Eine falsch gehende Uhr soll das Warten weder verkürzen noch endlos machen.
        let bis = crate::jetzt() + (ablauf - crate::jetzt()).clamp(60_000, 900_000);
        tokio::spawn(async move {
            tokio::select! {
                _ = abbruch.cancelled() => {}
                _ = i.ende.cancelled() => {}
                _ = i.auf_geraet_warten(&wer, vorher, bis) => {}
            }
        });
        // Die Oberfläche zählt mit der Uhr dieses Rechners herunter.
        Ok(Kopplung {
            code: a.code,
            adresse: a.url,
            ablauf: bis,
        })
    }

    pub fn app_koppeln_beenden(&self) {
        sperren(&self.0.app.koppeln).cancel();
    }

    pub async fn app_geraete(&self) -> Ergebnis<Vec<Geraet>> {
        let i = &self.0;
        let wer = i.wer()?;
        i.app_tun(&wer, i.geraete(&wer)).await
    }

    pub async fn app_geraet_trennen(&self, geraet: String) -> Ergebnis<()> {
        let i = &self.0;
        let wer = i.wer()?;
        if !geraet_erlaubt(&geraet) {
            return Err(Code::GibtEsNicht.into());
        }
        i.app_tun(&wer, async {
            let weg = format!("/v1/devices/{geraet}");
            let r = i
                .mit_sitzung(&wer, Dienst::App, JSON_HOECHSTENS, None, |_| {
                    i.netz.an(Method::DELETE, Dienst::App, &weg)
                })
                .await;
            // Schon getrennt ist auch getrennt.
            if let Err(f) = r {
                if !f.ist(Code::GibtEsNicht) {
                    return Err(f);
                }
            }
            i.geraete(&wer).await.map(drop)
        })
        .await
    }

    pub async fn app_alles_loeschen(&self) -> Ergebnis<()> {
        let i = &self.0;
        let wer = i.wer()?;
        self.app_koppeln_beenden();
        sperren(&i.app.durchgang).cancel();
        i.app.clips.abbrechen();
        let _allein = i.app.konto.write().await;
        // Zuerst hier alles aus: Bliebe es nach dem Löschen an, legte die nächste Anfrage das Konto wieder an.
        // Kommt keine Antwort, weiß niemand, ob es geklappt hat. Also bleibt es aus und wird später wiederholt.
        let id = wer.uuid;
        i.schalter_aendern(move |s| {
            s.spieler.remove(&id);
            s.loeschen.insert(id);
        })
        .await?;
        i.spielzeit.vergessen(id)?;
        for b in sperren(&i.app.verzeichnis).values_mut() {
            if b.spieler == Some(id) {
                b.spieler = None;
            }
        }
        i.app.speichern();
        sperren(&i.app.voll).remove(&id);
        i.app.clips.vergessen(id);
        i.quests.vergessen();
        i.senden(Ereignis::AppGeaendert);
        i.senden(Ereignis::QuestsGeaendert);
        let r = i.konto_loeschen(&wer).await;
        i.app.wecken.notify_one();
        r.map_err(|f| match f {
            Fehler::Dienst(mut d) if d.code != Code::NeuanmeldungNoetig => {
                d.text = [
                    "Das Löschen ist noch nicht bestätigt.",
                    "Handy-App und Quests sind hier schon aus. Der Launcher versucht es von selbst weiter; du kannst es auch noch einmal versuchen.",
                    "The deletion is not confirmed yet.",
                    "Phone app and quests are already off here. The launcher keeps trying; you can also try again yourself.",
                ]
                .map(Into::into);
                Fehler::Dienst(d)
            }
            f => f,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kopfzeilen_bleiben_ascii() {
        assert_eq!(prozent("Größe 1%\r\n"), "Gr%C3%B6%C3%9Fe%201%25%0D%0A");
    }

    #[test]
    fn nur_png_bekommt_eine_summe() {
        let o = tempfile::tempdir().unwrap();
        let p = o.path().join("a.png");
        fs::write(&p, "kein png").unwrap();
        assert_eq!(pruefsumme(&p), None);
        fs::write(&p, "").unwrap();
        assert_eq!(pruefsumme(&p), None);
        fs::write(&p, b"\x89PNG\r\n\x1a\nx").unwrap();
        assert_eq!(pruefsumme(&p).unwrap().len(), 64);
    }
}
