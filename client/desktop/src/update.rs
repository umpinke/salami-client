//! Klebt das Paket `neues` ans Programm: Einbau je System, Prüfen beim Start und alle vier Stunden, Discord.
//!
//! Der Entwicklungsbau fragt nichts und baut nichts ein. Zum Ausprobieren braucht er `SALAMI_NEUES` (siehe
//! [`Adressen::vom_bau`]) und `SALAMI_UPDATE_ZIEL`: die Datei, die er statt seiner selbst ersetzt.

use crate::fehler::{t, Fehler};
use crate::programm::{offen, Programm};
use crate::update_fenster;
use salami_neues::discord::{self, Anzeige, Zustand};
use salami_neues::update::{Abgelehnt, Ende, Fund, Hindernis};
use salami_neues::{
    freigabe, jetzt, Adressen, Freigaben, Haelt, Kanal, Nachladen, Netz, Selbstupdate, Stand,
    Umgebung, ABSTAND,
};
use semver::Version;
use serde::{Deserialize, Serialize};
use std::fs::File;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::utils::config::BundleType;
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_updater::{Update, UpdaterExt};
use tokio::sync::Notify;
use uuid::Uuid;

/// So lange darf eine Verbindung beim Laden schweigen.
const STILLE: Duration = Duration::from_secs(15);
const TAKT: Duration = Duration::from_secs(2);
const NACH_FEHLER: Duration = Duration::from_secs(600);
/// Deutlich mehr als zwei ausgebliebene Meldungen eines Fensters im Hintergrund
const MELDUNG_GILT: Duration = Duration::from_secs(150);
const TAKT_DISCORD: Duration = Duration::from_secs(10);

/// Wie der Launcher installiert ist und was dafür ersetzt wird
#[derive(Clone, Debug, PartialEq)]
enum Einbau {
    /// Eine einzelne Datei: AppImage
    Datei(PathBuf),
    /// Tauri weiß, wie: Installer unter Windows, `.app`, `.deb`. `fragt`: Es kommt eine Passwortfrage.
    Tauri { fragt: bool },
}

/// Was über die Installation bekannt ist, getrennt vom System zum Prüfen
#[derive(Clone, Debug, Default)]
struct Lage {
    exe: PathBuf,
    appimage: Option<PathBuf>,
    art: Option<BundleType>,
    flatpak: bool,
}

impl Lage {
    fn hier(griff: &AppHandle) -> Self {
        #[cfg(target_os = "linux")]
        let appimage = griff.env().appimage.map(PathBuf::from);
        #[cfg(not(target_os = "linux"))]
        let appimage = {
            let _ = griff;
            None
        };
        Self {
            exe: tauri::utils::platform::current_exe().unwrap_or_default(),
            appimage,
            art: tauri::utils::platform::bundle_type(),
            flatpak: std::env::var_os("FLATPAK_ID").is_some()
                || Path::new("/.flatpak-info").exists(),
        }
    }

    fn einbau(&self) -> Result<Einbau, Hindernis> {
        // `x.app/Contents/MacOS/x`: Daneben heißt neben `x.app`.
        let app = self
            .exe
            .ancestors()
            .find(|a| a.extension().is_some_and(|e| e == "app"));
        if salami_stick::Stick::neben(&self.exe, self.appimage.as_deref()).is_some() {
            return Err(Hindernis::Stick);
        }
        if self.flatpak {
            return Err(Hindernis::Flatpak);
        }
        if let Some(a) = &self.appimage {
            // Über einen Verweis gestartet: Ersetzt wird, was dahinter liegt.
            let a = a.canonicalize().map_err(|_| Hindernis::Paket)?;
            return match beschreibbar(&a) {
                true => Ok(Einbau::Datei(a)),
                false => Err(Hindernis::Paket),
            };
        }
        match self.art {
            Some(BundleType::Deb) => Ok(Einbau::Tauri { fragt: true }),
            Some(BundleType::Nsis) => Ok(Einbau::Tauri { fragt: false }),
            Some(BundleType::App) => {
                let app = app.ok_or(Hindernis::Paket)?;
                // Aus dem Abbild oder aus der Quarantäne gestartet, dort lässt sich nichts ersetzen.
                let fest = app.starts_with("/Volumes")
                    || app
                        .components()
                        .any(|c| c.as_os_str() == "AppTranslocation");
                match fest {
                    true => Err(Hindernis::Paket),
                    false => Ok(Einbau::Tauri {
                        fragt: !beschreibbar(app),
                    }),
                }
            }
            // Der Installer legt sein Gegenstück daneben.
            None if cfg!(windows) && self.exe.with_file_name("uninstall.exe").exists() => {
                Ok(Einbau::Tauri { fragt: false })
            }
            _ => Err(Hindernis::Paket),
        }
    }
}

/// Lässt sich neben der Datei schreiben? Nur dann geht das Ersetzen.
fn beschreibbar(p: &Path) -> bool {
    let probe = p.with_file_name(format!(".salami-probe-{}", std::process::id()));
    let geht = File::create(&probe).is_ok();
    let _ = std::fs::remove_file(&probe);
    geht
}

/// Unter diesen Namen steht das Paket in `latest.json`, der beste zuerst.
fn ziele(e: &Einbau, art: Option<BundleType>) -> Vec<String> {
    let system = match std::env::consts::OS {
        "macos" => "darwin",
        s => s,
    };
    let grund = format!("{system}-{}", std::env::consts::ARCH);
    let mit = |a: &str| format!("{grund}-{a}");
    match (e, art) {
        // Ein AppImage über ein `.deb` zu legen ginge schief, deshalb hier nie das allgemeine Ziel.
        (Einbau::Tauri { .. }, Some(BundleType::Deb)) => vec![mit("deb")],
        (Einbau::Tauri { .. }, Some(BundleType::App)) => vec![mit("app"), grund],
        (Einbau::Tauri { .. }, _) => vec![mit("nsis"), grund],
        (Einbau::Datei(_), _) => vec![mit("appimage"), grund],
    }
}

/// Ersetzt ein AppImage in einem Schritt. Stürzt etwas ab, ist die alte Datei noch ganz da.
fn datei_ersetzen(ziel: &Path, daten: &[u8]) -> Result<(), String> {
    if !daten.starts_with(b"\x7fELF") {
        return Err("kein AppImage".into());
    }
    let neben = ziel.with_file_name(format!(".salami-update-{}", std::process::id()));
    let schreiben = || -> std::io::Result<()> {
        let mut f = File::create(&neben)?;
        f.write_all(daten)?;
        f.set_permissions(std::fs::metadata(ziel)?.permissions())?;
        f.sync_all()?;
        std::fs::rename(&neben, ziel)
    };
    schreiben().map_err(|e| {
        let _ = std::fs::remove_file(&neben);
        e.to_string()
    })
}

/// Übergibt den Fund an das Update-Plugin, ohne dass es noch einmal ins Netz geht. Es prüft Unterschrift und Version
/// selbst noch einmal; unter Windows endet mit dem Einbau das Programm.
fn tauri_update<R: Runtime>(
    griff: &AppHandle<R>,
    schluessel: &str,
    f: &Fund,
) -> Result<Update, String> {
    // Nur das eigene Ziel weitergeben; was sonst in der Antwort stand, ist hier egal.
    let angaben = serde_json::json!({
        "version": f.version.to_string(),
        "platforms": {&f.ziel: {"url": f.url, "signature": f.signatur}},
    });
    let tauri = griff
        .updater_builder()
        .pubkey(schluessel)
        .target(&f.ziel)
        .build();
    tauri
        .and_then(|u| u.restore_update(angaben))
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "keine neuere Version".into())
}

struct Anschluss {
    griff: AppHandle,
    einbau: Einbau,
    schluessel: String,
}

impl Anschluss {
    fn programm(&self) -> Option<Arc<Programm>> {
        Some(self.griff.try_state::<Arc<Programm>>()?.inner().clone())
    }
}

impl Umgebung for Anschluss {
    fn melden(&self, stand: Stand) {
        if let Some(p) = self.programm() {
            let stand = stand.mit(Fehler::from);
            update_fenster::zeigen(&p.griff, &stand);
            p.senden("update", stand);
        }
    }

    fn haelt_auf(&self) -> Option<Haelt> {
        haelt_auf(&*self.programm()?)
    }

    fn einbauen(&self, f: &Fund, paket: &[u8]) -> Result<(), String> {
        if let Einbau::Datei(ziel) = &self.einbau {
            return datei_ersetzen(ziel, paket);
        }
        tauri_update(&self.griff, &self.schluessel, f)?
            .install(paket)
            .map_err(|e| e.to_string())
    }
}

/// Was das Konto und die Schalter gerade erlauben
#[derive(Clone, Debug, Default, PartialEq)]
struct Lagebild {
    konto: Option<Uuid>,
    kanaele: Vec<Kanal>,
    beta: bool,
    von_selbst: bool,
}

/// Womit der Spieler gerade beschäftigt ist, wie es nur die Oberfläche weiß
#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Beschaeftigt {
    Anruf,
    Cape,
    Schnitt,
    Stick,
}

impl From<Beschaeftigt> for Haelt {
    fn from(b: Beschaeftigt) -> Self {
        match b {
            Beschaeftigt::Anruf => Haelt::Anruf,
            Beschaeftigt::Cape => Haelt::Cape,
            Beschaeftigt::Schnitt => Haelt::Schnitt,
            Beschaeftigt::Stick => Haelt::Stick,
        }
    }
}

/// Die letzte Meldung der Oberfläche. Sie wiederholt sich alle 20 Sekunden (im Hintergrund seltener, dann drosselt
/// das System die Uhren auf einmal je Minute). Hängt die Oberfläche, verfällt die Meldung und sperrt nicht ewig.
#[derive(Default)]
pub struct Meldung(Mutex<Option<(Beschaeftigt, Instant)>>);

impl Meldung {
    pub fn setzen(&self, was: Option<Beschaeftigt>) {
        *offen(&self.0) = was.map(|b| (b, Instant::now()));
    }

    pub fn gilt(&self) -> Option<Beschaeftigt> {
        self.gilt_um(Instant::now())
    }

    fn gilt_um(&self, jetzt: Instant) -> Option<Beschaeftigt> {
        let (b, seit) = (*offen(&self.0))?;
        (jetzt.saturating_duration_since(seit) < MELDUNG_GILT).then_some(b)
    }
}

/// Einzige Stelle, die über den Neustart entscheidet: beim Einbau, bei „Jetzt aktualisieren“ und kurz davor.
fn aufhalten(spielt: bool, vorgang: bool, meldung: &Meldung) -> Option<Haelt> {
    if spielt {
        return Some(Haelt::Spiel);
    }
    // Vor dem Vorgang: „Stick wird erstellt“ sagt mehr als „es läuft noch etwas“.
    let gemeldet = meldung.gilt().map(Haelt::from);
    gemeldet.or(vorgang.then_some(Haelt::Vorgang))
}

fn haelt_auf(p: &Programm) -> Option<Haelt> {
    let spielt = p
        .jetzt_offen()
        .is_some_and(|o| !o.app.laufende().is_empty());
    aufhalten(spielt, p.vorgaenge.laeuft_etwas(), &p.neues.beschaeftigt)
}

pub struct Neues {
    pub beschaeftigt: Meldung,
    pub update: Result<Arc<Selbstupdate>, Hindernis>,
    fragt: bool,
    ordner: PathBuf,
    freigaben: Freigaben,
    pub nachladen: Arc<Nachladen>,
    /// Es gibt einen Server zum Fragen.
    erreichbar: bool,
    lagebild: Mutex<Lagebild>,
    wecker: Notify,
    discord: Mutex<Zustand>,
    discord_wecker: Arc<Notify>,
    /// Die beiden Dauerläufer, je Programm einmal
    laeuft: AtomicBool,
}

#[derive(Clone, Debug, Serialize)]
pub struct Kanalstand {
    kanal: Kanal,
    beta_erlaubt: Option<bool>,
    owner_erlaubt: Option<bool>,
    wartet: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct Modstand {
    quelle: &'static str,
    version: String,
    kanal: Kanal,
    geprueft: Option<i64>,
    braucht_launcher: Option<String>,
    fehler: Option<Fehler>,
}

pub fn laufend() -> Version {
    Version::parse(env!("CARGO_PKG_VERSION")).expect("Cargo prüft die Form")
}

impl Neues {
    pub fn neu(griff: &AppHandle, wurzel: &Path, beilagen: &Path) -> Self {
        let netz = Netz::neu(STILLE);
        let adressen = Adressen::vom_bau();
        let meta = wurzel.join("meta");
        let ordner = meta.join("update");
        let lage = Lage::hier(griff);
        let (einbau, art) = match cfg!(debug_assertions) {
            true if lage.einbau() == Err(Hindernis::Stick) => (Err(Hindernis::Stick), None),
            true => {
                let ziel = std::env::var_os("SALAMI_UPDATE_ZIEL").map(PathBuf::from);
                let ziel = ziel.filter(|z| adressen.is_some() && z.is_absolute());
                (ziel.map(Einbau::Datei).ok_or(Hindernis::Entwicklung), None)
            }
            false => (lage.einbau(), lage.art),
        };
        if let Err(h) = &einbau {
            log::info!("Kein Selbst-Update: {h:?}");
        }
        let fragt = einbau == Ok(Einbau::Tauri { fragt: true });
        let update = einbau.and_then(|einbau| {
            let adressen = adressen.clone().ok_or(Hindernis::Entwicklung)?;
            let anschluss = Anschluss {
                griff: griff.clone(),
                schluessel: adressen.update_schluessel.clone(),
                einbau: einbau.clone(),
            };
            Ok(Arc::new(Selbstupdate::neu(
                netz.clone(),
                adressen,
                laufend(),
                ziele(&einbau, art),
                ordner.clone(),
                Arc::new(anschluss),
            )))
        });
        let pack = salami_core::pack::Pack::eingebaut();
        let eigene = pack.mods.into_iter().filter(|m| m.id == "salami-core");
        let namen = eigene.flat_map(|m| m.dateien).map(|d| d.datei).collect();
        let nachladen = Arc::new(Nachladen::neu(
            netz.clone(),
            adressen.clone(),
            laufend(),
            meta.join("mod_hotupdate"),
            beilagen.to_owned(),
            namen,
        ));
        let g = griff.clone();
        nachladen.bei_aenderung(move || {
            if let Some(p) = g.try_state::<Arc<Programm>>() {
                p.senden("modstand_geaendert", ());
            }
        });
        Self {
            update,
            fragt,
            ordner,
            erreichbar: adressen.is_some(),
            freigaben: Freigaben::neu(
                netz,
                adressen.map(|a| a.capes),
                meta.join("kanal-freigabe.json"),
            ),
            nachladen,
            lagebild: Mutex::new(Lagebild {
                kanaele: vec![Kanal::Normal],
                von_selbst: true,
                ..Default::default()
            }),
            wecker: Default::default(),
            discord: Mutex::new(Zustand::Aus),
            discord_wecker: Default::default(),
            laeuft: Default::default(),
            beschaeftigt: Default::default(),
        }
    }

    /// Hört bei allem mit, was an die Oberfläche geht.
    pub fn mithoeren(&self, ereignis: &str) {
        match ereignis {
            "einstellungen_geaendert" | "konten_geaendert" => self.wecker.notify_one(),
            "laeufe_geaendert" => {}
            _ => return,
        }
        self.discord_wecker.notify_one();
    }

    pub fn stand(&self) -> Stand<Fehler> {
        match &self.update {
            Ok(u) => u.stand().mit(Fehler::from),
            Err(grund) => Stand::NichtMoeglich { grund: *grund },
        }
    }

    pub fn neuigkeiten(&self) -> Option<salami_neues::update::Neuigkeiten> {
        salami_neues::update::neuigkeiten(&self.ordner, &laufend())
    }

    pub fn kanalstand(&self) -> Kanalstand {
        let l = offen(&self.lagebild).clone();
        let f = self.freigaben.stand(l.konto);
        Kanalstand {
            kanal: l.kanaele.first().copied().unwrap_or(Kanal::Normal),
            beta_erlaubt: f.map(|f| f.beta || f.owner),
            owner_erlaubt: f.map(|f| f.owner),
            wartet: self.update.as_ref().is_ok_and(|u| u.wartet()),
        }
    }

    pub fn modstand(&self) -> Modstand {
        let s = self.nachladen.stand();
        Modstand {
            quelle: match s.nachgeladen {
                true => "nachgeladen",
                false => "mitgeliefert",
            },
            version: s.version,
            kanal: s.kanal,
            geprueft: s.geprueft,
            braucht_launcher: s.braucht_launcher,
            fehler: s.fehler.map(Fehler::from),
        }
    }

    pub fn discord(&self) -> Zustand {
        *offen(&self.discord)
    }

    /// Liest Konto, Schalter und Freigabe neu. `fragen`: die Freigabe frisch holen.
    async fn erfassen(&self, p: &Arc<Programm>, fragen: bool) -> Lagebild {
        let app = p.geoeffnet().await.ok().map(|o| o.app);
        let mut konto = None;
        let (mut von_selbst, mut beta_an) = (true, false);
        if let Some(app) = app {
            let konten = app
                .konto(&salami_core::Abbruch::new(), |k, _| k.konten())
                .await;
            let aktiv = konten.ok().and_then(|l| l.into_iter().find(|k| k.aktiv));
            konto = aktiv.map(|k| k.id);
            let e = app.einstellungen;
            let e = tauri::async_runtime::spawn_blocking(move || e.laden()).await;
            if let Ok(Ok(e)) = e {
                von_selbst = e.werte.auto_check_updates;
                beta_an = e.werte.check_beta_channel;
            }
        }
        let freigabe = match fragen || self.freigaben.stand(konto).is_none() && von_selbst {
            true => self.freigaben.holen(konto).await,
            false => self.freigaben.stand(konto),
        };
        let kanaele = freigabe::kanaele(freigabe, beta_an);
        let neu = Lagebild {
            konto,
            beta: kanaele.contains(&Kanal::Beta),
            kanaele,
            von_selbst,
        };
        let alt = std::mem::replace(&mut *offen(&self.lagebild), neu.clone());
        self.nachladen.einstellen(neu.beta, neu.von_selbst);
        if let Ok(u) = &self.update {
            u.erlauben(&neu.kanaele);
        }
        if alt != neu {
            p.senden("kanal_geaendert", ());
        }
        neu
    }

    pub async fn suchen(&self, p: &Arc<Programm>) {
        let l = self.erfassen(p, true).await;
        if let Ok(u) = &self.update {
            u.suchen(&l.kanaele, false).await;
        }
        p.senden("kanal_geaendert", ());
    }

    pub async fn mod_suchen(&self, p: &Arc<Programm>) {
        self.erfassen(p, true).await;
        if self.erreichbar {
            // Ein Fehler steht im Stand.
            let _ = self.nachladen.pruefen().await;
        }
    }

    pub async fn installieren(&self, p: &Arc<Programm>) -> Result<(), Fehler> {
        let u = self.update.as_ref().map_err(|_| Fehler::verfallen())?;
        // Eigene Aufgabe: Schließt die Oberfläche mittendrin, bleibt nichts Halbes.
        let lauf = u.clone();
        let ende = tauri::async_runtime::spawn(async move { lauf.installieren().await });
        match ende.await.map_err(Fehler::system)? {
            Ok(Ende::Neustart) => {
                neustarten(p).await;
                Ok(())
            }
            Ok(Ende::Bleibt) => Ok(()),
            Err(Abgelehnt::Haelt(Haelt::Spiel)) => Err(salami_app_kern::Fehler::SpielLaeuft.into()),
            Err(Abgelehnt::Haelt(_) | Abgelehnt::LaeuftSchon) => Err(Fehler::neu(
                "laeuft_schon",
                t("Es läuft noch etwas.", "Something is still running."),
                t(
                    "Warte, bis es fertig ist, und versuche es dann noch einmal.",
                    "Wait until it is finished, then try again.",
                ),
            )),
            Err(Abgelehnt::Verfallen) => Err(Fehler::verfallen()),
        }
    }

    // ---- Dauerläufer

    /// Von wann an die vier Stunden zählen. War der Server nicht da, geht es nach zehn Minuten weiter; direkt nach
    /// dem Einschalten des Rechners fehlt oft nur noch das WLAN.
    fn naechste(&self) -> i64 {
        let geklappt = self.update.as_ref().map_or(Some(jetzt()), |u| u.geprueft());
        match geklappt {
            Some(g) if (0..60_000).contains(&(jetzt() - g)) => jetzt(),
            _ => jetzt() - ABSTAND.as_millis() as i64 + NACH_FEHLER.as_millis() as i64,
        }
    }

    /// Prüft alle vier Stunden und sieht nach, ob noch ein Spiel aufhält.
    async fn pruefen_lassen(self: &Arc<Self>, p: Arc<Programm>, mut zuletzt: i64) {
        let abstand = ABSTAND.as_millis() as i64;
        let mut alt = offen(&self.lagebild).clone();
        loop {
            let geweckt = tokio::select! {
                _ = self.wecker.notified() => true,
                _ = tokio::time::sleep(TAKT) => false,
            };
            if geweckt {
                let neu = self.erfassen(&p, false).await;
                if neu.von_selbst && (neu.kanaele != alt.kanaele || !alt.von_selbst) {
                    zuletzt = 0;
                }
                alt = neu;
            }
            if let Ok(u) = &self.update {
                u.nachsehen().await;
            }
            // Mit der Uhr statt mit einer Pause: Nach dem Ruhezustand zählt die ganze Zeit.
            let faellig = !(0..abstand).contains(&(jetzt() - zuletzt));
            if !faellig || !alt.von_selbst {
                continue;
            }
            alt = self.erfassen(&p, true).await;
            if let Ok(u) = &self.update {
                u.suchen(&alt.kanaele, true).await;
            }
            zuletzt = self.naechste();
            if self.erreichbar {
                let _ = self.nachladen.pruefen().await;
            }
            p.senden("kanal_geaendert", ());
        }
    }

    /// `geprueft`: Das Update-Fenster hat gerade schon gefragt; dann fehlt nur noch die Mod.
    pub fn betreiben(self: &Arc<Self>, p: &Arc<Programm>, geprueft: bool) {
        if self.laeuft.swap(true, SeqCst) {
            return;
        }
        let (s, q) = (self.clone(), p.clone());
        tauri::async_runtime::spawn(async move {
            let l = s.erfassen(&q, false).await;
            if geprueft && l.von_selbst && s.erreichbar {
                let _ = s.nachladen.pruefen().await;
            }
            let zuletzt = if geprueft { s.naechste() } else { 0 };
            s.pruefen_lassen(q, zuletzt).await;
        });

        let (s, q) = (self.clone(), p.clone());
        let zuletzt = Mutex::new(None);
        let was = move || anzeige(&q, &zuletzt);
        let q = p.clone();
        let melden = move |z| {
            if std::mem::replace(&mut *offen(&q.neues.discord), z) != z {
                q.senden("discord_geaendert", ());
            }
        };
        tauri::async_runtime::spawn(discord::betreiben(
            Arc::new(was),
            Arc::new(melden),
            s.discord_wecker.clone(),
            TAKT_DISCORD,
        ));
    }

    /// Fragt vor dem Hauptfenster nach Updates und baut Neues gleich ein.
    pub async fn vor_dem_start(
        self: &Arc<Self>,
        p: &Arc<Programm>,
        u: &Arc<Selbstupdate>,
    ) -> salami_neues::Vorstart {
        let kanaele = async { self.erfassen(p, true).await.kanaele };
        let oeffnen = async {
            let _ = p.geoeffnet().await;
        };
        u.vor_dem_start(kanaele, oeffnen, !self.fragt, Default::default())
            .await
    }
}

/// Startet neu, sobald nichts mehr läuft.
pub async fn neustarten(p: &Arc<Programm>) {
    loop {
        let q = p.clone();
        let frei = tauri::async_runtime::spawn_blocking(move || haelt_auf(&q).is_none());
        if frei.await.unwrap_or(true) {
            break;
        }
        tokio::time::sleep(TAKT).await;
    }
    log::info!("Neustart nach dem Update");
    p.griff.request_restart();
}

/// Was Discord zeigt; `None`: ausgeschaltet. Profilnamen bleiben privat.
fn anzeige(p: &Programm, zuletzt: &Mutex<Option<Anzeige>>) -> Option<Anzeige> {
    let ordner = p.wurzel.join("meta").join("discord");
    let app = p.jetzt_offen()?.app;
    if !app
        .einstellungen
        .laden()
        .ok()?
        .werte
        .enable_discord_presence
    {
        *offen(zuletzt) = None;
        return None;
    }
    let lauf = app.laufende().into_iter().max_by_key(|l| l.begonnen);
    let mut a = Anzeige {
        zeile: t("Im Launcher", "In the launcher"),
        knopf: t("Salami Client laden", "Get Salami Client"),
        ..Default::default()
    };
    if let Some(l) = &lauf {
        a.zeile = format!("Minecraft {}", l.minecraft);
        a.seit = Some(l.begonnen / 1000);
    }
    // Für die Mod: Sie sieht daran, dass der Launcher die Anzeige führt.
    if offen(zuletzt).replace(a.clone()) != Some(a.clone()) || lauf.is_some() {
        discord::launcher_schreiben(&ordner, &a);
    }
    if lauf.is_some() {
        if let Some((oben, unten)) = discord::von_der_mod(&ordner) {
            (a.zeile, a.darunter) = (oben, unten);
        }
    }
    Some(a)
}

/// Liest nur den einen Schalter, ohne eine kaputte Datei beiseitezulegen: Das meldet erst das Öffnen.
pub fn von_selbst(wurzel: &Path) -> bool {
    let text = std::fs::read(wurzel.join("launcher_config.json"));
    let j = text.ok().and_then(|t| serde_json::from_slice(&t).ok());
    j.is_none_or(|j: serde_json::Value| j["auto_check_updates"] != false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wie_installiert() {
        let o = tempfile::tempdir().unwrap();
        let da = |n: &str| {
            let p = o.path().join(n);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(&p, b"alt").unwrap();
            p.canonicalize().unwrap()
        };
        let exe = da("programm/salami-client");
        let bild = da("bild/Salami.AppImage");
        let lage = |art| Lage {
            exe: exe.clone(),
            art,
            ..Default::default()
        };
        let deb = lage(Some(BundleType::Deb)).einbau();
        assert_eq!(deb, Ok(Einbau::Tauri { fragt: true }));
        let nsis = lage(Some(BundleType::Nsis)).einbau();
        assert_eq!(nsis, Ok(Einbau::Tauri { fragt: false }));
        // Selbst gebaut oder von einer Paketverwaltung
        for art in [None, Some(BundleType::Rpm), Some(BundleType::Pacman)] {
            assert_eq!(lage(art).einbau(), Err(Hindernis::Paket));
        }
        let mit_bild = Lage {
            appimage: Some(bild.clone()),
            ..lage(Some(BundleType::AppImage))
        };
        assert_eq!(mit_bild.einbau(), Ok(Einbau::Datei(bild.clone())));
        let weg = Lage {
            appimage: Some(o.path().join("weg.AppImage")),
            ..lage(None)
        };
        assert_eq!(weg.einbau(), Err(Hindernis::Paket));
        let flatpak = Lage {
            flatpak: true,
            ..lage(Some(BundleType::Deb))
        };
        assert_eq!(flatpak.einbau(), Err(Hindernis::Flatpak));

        let mac = |p: &str| Lage {
            exe: p.into(),
            art: Some(BundleType::App),
            ..Default::default()
        };
        for fest in [
            "/Volumes/Salami/Salami.app/Contents/MacOS/salami",
            "/private/var/folders/x/AppTranslocation/1/d/Salami.app/Contents/MacOS/salami",
            "/usr/bin/salami",
        ] {
            assert_eq!(mac(fest).einbau(), Err(Hindernis::Paket), "{fest}");
        }
        let app = da("Programme/Salami.app/Contents/MacOS/salami");
        let app = mac(app.to_str().unwrap());
        assert_eq!(app.einbau(), Ok(Einbau::Tauri { fragt: false }));

        // Auf dem Stick zählt nur die Datei daneben, egal welche Art.
        da("Programme/salami-portable.txt");
        assert_eq!(app.einbau(), Err(Hindernis::Stick));
        da("bild/salami-portable.txt");
        assert_eq!(mit_bild.einbau(), Err(Hindernis::Stick));
        da("programm/salami-portable.txt");
        assert_eq!(lage(Some(BundleType::Nsis)).einbau(), Err(Hindernis::Stick));
        // Unter Linux liegt es eine Ebene höher.
        let linux = da("stick/Linux/salami-client-x86_64.exe");
        da("stick/salami-portable.txt");
        let auf_stick = Lage {
            appimage: Some(linux),
            ..lage(Some(BundleType::AppImage))
        };
        assert_eq!(auf_stick.einbau(), Err(Hindernis::Stick));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn deb_nimmt_nie_ein_appimage() {
        let a = std::env::consts::ARCH;
        let deb = ziele(&Einbau::Tauri { fragt: true }, Some(BundleType::Deb));
        assert_eq!(deb, [format!("linux-{a}-deb")]);
        let bild = ziele(&Einbau::Datei("x".into()), Some(BundleType::AppImage));
        assert_eq!(bild, [format!("linux-{a}-appimage"), format!("linux-{a}")]);
    }

    #[cfg(unix)]
    #[test]
    fn ersetzen_ganz_oder_gar_nicht() {
        use std::os::unix::fs::PermissionsExt;
        let o = tempfile::tempdir().unwrap();
        let ziel = o.path().join("Salami.AppImage");
        std::fs::write(&ziel, b"alt").unwrap();
        std::fs::set_permissions(&ziel, PermissionsExt::from_mode(0o755)).unwrap();
        // Ein noch laufendes Programm behält seine alte Datei.
        let mut laufend = File::open(&ziel).unwrap();
        assert!(datei_ersetzen(&ziel, b"<html>").is_err());
        assert_eq!(std::fs::read(&ziel).unwrap(), b"alt");
        datei_ersetzen(&ziel, b"\x7fELFneu").unwrap();
        assert_eq!(std::fs::read(&ziel).unwrap(), b"\x7fELFneu");
        let rechte = std::fs::metadata(&ziel).unwrap().permissions();
        assert_eq!(rechte.mode() & 0o777, 0o755);
        let mut alt = String::new();
        std::io::Read::read_to_string(&mut laufend, &mut alt).unwrap();
        assert_eq!(alt, "alt");
        assert!(datei_ersetzen(&o.path().join("weg/x"), b"\x7fELF").is_err());
        assert_eq!(std::fs::read_dir(o.path()).unwrap().count(), 1);
    }

    #[test]
    fn beschaeftigt_haelt_auf_aber_nie_ewig() {
        let m = Meldung::default();
        assert_eq!(aufhalten(false, false, &m), None);
        for (was, haelt) in [
            (Beschaeftigt::Anruf, Haelt::Anruf),
            (Beschaeftigt::Cape, Haelt::Cape),
            (Beschaeftigt::Schnitt, Haelt::Schnitt),
            (Beschaeftigt::Stick, Haelt::Stick),
        ] {
            m.setzen(Some(was));
            assert_eq!(aufhalten(false, false, &m), Some(haelt));
            assert_eq!(aufhalten(false, true, &m), Some(haelt));
            assert_eq!(aufhalten(true, true, &m), Some(Haelt::Spiel));
        }
        // Ein Fenster im Hintergrund meldet sich nur einmal je Minute; hängt es, ist nach 150 Sekunden Schluss.
        let jetzt = Instant::now();
        assert!(m.gilt_um(jetzt + Duration::from_secs(125)).is_some());
        assert!(m.gilt_um(jetzt + Duration::from_secs(151)).is_none());
        // Fertig oder neu geladen
        m.setzen(None);
        assert_eq!(aufhalten(false, false, &m), None);
        assert_eq!(aufhalten(false, true, &m), Some(Haelt::Vorgang));
    }

    #[test]
    fn schalter_ohne_nebenwirkung() {
        let o = tempfile::tempdir().unwrap();
        assert!(von_selbst(o.path()));
        let datei = o.path().join("launcher_config.json");
        for (text, soll) in [
            (r#"{"auto_check_updates":false}"#, false),
            (r#"{"auto_check_updates":true}"#, true),
            ("{kaputt", true),
        ] {
            std::fs::write(&datei, text).unwrap();
            assert_eq!(von_selbst(o.path()), soll);
            assert!(datei.exists());
        }
    }

    /// Der Weg für Windows, macOS und `.deb` bis kurz vor den Einbau, mit dem echten Plugin
    #[test]
    fn plugin_nimmt_nur_unterschriebenes() {
        use base64::{engine::general_purpose::STANDARD, Engine};
        let paar = minisign::KeyPair::generate_unencrypted_keypair(minisign::KeyAlgorithm::Ed25519);
        let paar = paar.unwrap();
        let schluessel = STANDARD.encode(paar.pk.to_box().unwrap().to_string());
        let fund = |version: &str, kommentar: &str| {
            let s = minisign::sign(Some(&paar.pk), &paar.sk, &b"neu"[..], Some(kommentar), None);
            Fund {
                version: version.parse().unwrap(),
                kanal: Kanal::Normal,
                ziel: "windows-x86_64".into(),
                neuigkeiten: String::new(),
                url: "https://example.com/x.exe".into(),
                signatur: STANDARD.encode(s.unwrap().to_string()),
            }
        };
        let mut kontext = tauri::test::mock_context(tauri::test::noop_assets());
        let echt: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let updater = echt["plugins"]["updater"].clone();
        assert_eq!(updater["pubkey"], salami_neues::UPDATE_SCHLUESSEL);
        assert_eq!(
            updater["endpoints"],
            serde_json::json!([Adressen::echt().launcher(Kanal::Normal)])
        );
        kontext
            .config_mut()
            .plugins
            .0
            .insert("updater".into(), updater);
        let app = tauri::test::mock_builder()
            .plugin(tauri_plugin_updater::Builder::new().build())
            .build(kontext)
            .unwrap();
        let pruefen = |f: &Fund, daten: &[u8]| {
            let u = tauri_update(app.handle(), &schluessel, f)?;
            u.verify(daten).map_err(|e| e.to_string())
        };
        let gut = fund("99.0.0", "timestamp:1\tversion:99.0.0");
        assert_eq!(pruefen(&gut, b"neu"), Ok(()));
        assert!(pruefen(&gut, b"alt").is_err());
        assert!(pruefen(&fund("99.0.0", "timestamp:1\tversion:2.0.0"), b"neu").is_err());
        assert!(pruefen(&fund("99.0.0", "timestamp:1"), b"neu").is_err());
        assert!(pruefen(&fund("0.0.1", "version:0.0.1"), b"neu").is_err());
        // Der eingebaute Schlüssel nimmt nichts von uns.
        let u = tauri_update(app.handle(), salami_neues::UPDATE_SCHLUESSEL, &gut).unwrap();
        assert!(u.verify(b"neu").is_err());
    }
}
