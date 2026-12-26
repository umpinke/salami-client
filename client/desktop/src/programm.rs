//! Zustand des laufenden Programms: der geöffnete Kern, laufende Vorgänge, was sich die Brücke merkt.

use crate::ablage::Ablage;
use crate::aussen::{self, Aufruf, Startangaben};
use crate::clips::Clips;
use crate::fehler::{t, Fehler, R};
use crate::fenster::HAUPT;
use crate::klopfen::{self, Klopfen};
use crate::mikrofon::Mikrofon;
use crate::update::Neues;
use crate::vomstick::Vomstick;
use crate::vorgang::{Drossel, Kopierstand, Meldung, Vorgaenge, ABSTAND};
use salami_app_kern::{logbuch, App, Aufbau, Modpackdatei, Oeffnung, Vorgang, Wechsel, Weggelegt};
use salami_core::argumente::Direktstart;
use salami_core::Abbruch;
use salami_daten::modell::{Lader, Profil};
use salami_daten::sicherung::Wiederhergestellt;
use salami_inhalte::plattform::Plattform;
use salami_inhalte::Plan;
use salami_umzug::Instanz;
use salami_welten::abfrage::Abfrage;
use salami_welten::Skins;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::ops::Deref;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;
use tauri::{AppHandle, Emitter, EventTarget, Manager, WebviewWindow};
use uuid::Uuid;

const KONTEN_ERNEUERN: Duration = Duration::from_secs(3600);

#[derive(Clone)]
pub struct Offen {
    pub app: App,
    pub oeffnung: Arc<Oeffnung>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Aussen {
    Start {
        profil: Uuid,
        direkt: Option<Direkt>,
    },
    Paket {
        datei: Uuid,
        name: String,
    },
    /// Nur zeigen
    Profil {
        profil: Uuid,
    },
    /// Projektseite zeigen
    Projekt {
        plattform: Plattform,
        projekt: String,
    },
    Fehler {
        fehler: Fehler,
    },
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Direkt {
    Welt { ordner: String },
    Server { adresse: String },
}

impl Direkt {
    pub fn pruefen(&self) -> R<Direktstart> {
        match self {
            Self::Welt { ordner } => {
                aussen::welt(ordner).ok_or_else(|| Fehler::eingabe(ordner.as_str()))
            }
            Self::Server { adresse } => Ok(Direktstart::server(adresse)?),
        }
    }
}

impl From<Direktstart> for Direkt {
    fn from(d: Direktstart) -> Self {
        match d {
            Direktstart::Welt(ordner) => Self::Welt { ordner },
            Direktstart::Server { rechner, port } => {
                let rechner = match rechner.contains(':') {
                    true => format!("[{rechner}]"),
                    false => rechner,
                };
                Self::Server {
                    adresse: port.map_or(rechner.clone(), |p| format!("{rechner}:{p}")),
                }
            }
        }
    }
}

type Stand = Option<Result<Offen, salami_app_kern::Fehler>>;
/// Solange dieser Wert lebt, öffnet niemand den Launcher.
pub type Zu<'a> = tokio::sync::MutexGuard<'a, Stand>;

/// Befehlszeilen mit dem Ordner, aus dem sie kamen
type Aufrufe = Vec<(Vec<String>, PathBuf)>;

pub struct Programm {
    pub griff: AppHandle,
    pub wurzel: PathBuf,
    pub(crate) beilagen: PathBuf,
    /// Der Launcher läuft von einem Stick.
    pub stick: Option<Vomstick>,
    offen: tokio::sync::Mutex<Stand>,
    /// Zählt, wie oft geöffnet wurde. Hintergrundarbeit eines früheren Öffnens hört auf.
    fassung: AtomicU64,
    pub vorgaenge: Vorgaenge,
    pub(crate) frage: tokio::sync::Mutex<()>,
    /// Nativ gewählte oder abgelegte Dateien
    pub dateien: Ablage<PathBuf>,
    pub java_funde: Ablage<PathBuf>,
    pub plaene: Ablage<(Uuid, Plan)>,
    pub wechsel: Ablage<(Uuid, Wechsel)>,
    /// Gelöschte Mods und Pakete, für „Rückgängig“
    pub weggelegt: Ablage<(Uuid, Weggelegt)>,
    /// Gelöschte Clips, für „Rückgängig“
    pub geloeschte_clips: Ablage<salami_clips::bibliothek::Geloescht>,
    /// Wiederhergestellte Sicherungen, für „Rückgängig“
    pub vor_sicherung: Ablage<Wiederhergestellt>,
    pub pakete: Ablage<Arc<Modpackdatei>>,
    pub instanzen: Ablage<Instanz>,
    pub skins: Skins,
    pub abfrage: Abfrage,
    pub clips: Clips,
    pub mikrofon: Mikrofon,
    pub klopfen: Klopfen,
    /// Wem es gehört, wenn es erlaubt ist
    zuletzt_aktiv: Mutex<Option<Uuid>>,
    von_aussen: Mutex<Vec<Aussen>>,
    /// Gerade steht eine Rückfrage zu einem Start von außen offen.
    aussen_fragt: AtomicBool,
    beobachtet: Mutex<HashSet<String>>,
    java: Mutex<Abbruch>,
    versteckt: AtomicBool,
    /// Der verlegte Spieldaten-Ordner war beim letzten Zugriff weg.
    ordner_weg: AtomicBool,
    /// Updates, nachgeladene Mod, Discord
    pub neues: Arc<Neues>,
    /// Aufrufe, solange nur das Update-Fenster da ist; `None`: das Hauptfenster gibt es schon.
    wartend: Mutex<Option<Aufrufe>>,
}

pub(crate) fn offen<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl Programm {
    pub fn neu(
        griff: AppHandle,
        wurzel: PathBuf,
        beilagen: PathBuf,
        stick: Option<Vomstick>,
    ) -> R<Self> {
        Ok(Self {
            skins: Skins::neu(&wurzel, mojang())?,
            neues: Arc::new(Neues::neu(&griff, &wurzel, &beilagen)),
            wartend: Mutex::new(Some(vec![])),
            clips: Clips::neu(&griff),
            griff,
            wurzel,
            beilagen,
            stick,
            offen: Default::default(),
            fassung: Default::default(),
            ordner_weg: Default::default(),
            vorgaenge: Default::default(),
            frage: Default::default(),
            dateien: Ablage::neu(256),
            geloeschte_clips: Ablage::neu(32),
            java_funde: Ablage::neu(256),
            plaene: Ablage::neu(16),
            wechsel: Ablage::neu(8),
            weggelegt: Ablage::neu(16),
            vor_sicherung: Ablage::neu(4),
            pakete: Ablage::neu(4),
            instanzen: Ablage::neu(2000),
            abfrage: Default::default(),
            mikrofon: Default::default(),
            klopfen: Default::default(),
            zuletzt_aktiv: Default::default(),
            von_aussen: Default::default(),
            aussen_fragt: Default::default(),
            beobachtet: Default::default(),
            java: Default::default(),
            versteckt: Default::default(),
        })
    }

    pub fn fenster(&self) -> Option<WebviewWindow> {
        self.griff.get_webview_window(HAUPT)
    }

    /// Geht nur an das Hauptfenster, nie an die Anmeldeseite.
    pub fn senden(&self, ereignis: &str, daten: impl Serialize + Clone) {
        self.neues.mithoeren(ereignis);
        let _ = self
            .griff
            .emit_to(EventTarget::webview_window(HAUPT), ereignis, daten);
    }

    // ---- Öffnen

    pub async fn app(self: &Arc<Self>) -> R<App> {
        if let Some(Err(weg)) = self.stick.as_ref().map(Vomstick::da) {
            // Kommt er wieder, muss alles neu geöffnet werden.
            if !self.ordner_weg.swap(true, Ordering::SeqCst) {
                self.offen.lock().await.take();
                self.senden("profile_geaendert", ());
            }
            return Err(weg);
        }
        let app = self.geoeffnet().await?.app;
        let da = app.daten.ordner.da();
        // Einmal melden, damit die Oberfläche statt der Profile den fehlenden Ordner zeigt und danach wieder sie.
        if self.ordner_weg.swap(da.is_err(), Ordering::SeqCst) != da.is_err() {
            self.senden("profile_geaendert", ());
        }
        da?;
        Ok(app)
    }

    /// Der erste Aufruf öffnet, alle anderen warten darauf.
    pub async fn geoeffnet(self: &Arc<Self>) -> R<Offen> {
        let mut o = self.offen.lock().await;
        if o.is_none() {
            // Nichts davon merken: Der Spieler kann es beheben.
            if let Some(s) = &self.stick {
                s.bereit()?;
                s.entsperrt()?;
            }
            let ergebnis = App::oeffnen(self.aufbau()).await;
            let ergebnis = ergebnis.map(|(app, oeffnung)| Offen {
                app,
                oeffnung: Arc::new(oeffnung),
            });
            if let Ok(offen) = &ergebnis {
                if let Ok(e) = offen.app.einstellungen.laden() {
                    logbuch::stufe_setzen(&e.werte.log_level);
                }
                offen.app.salami.starten();
                self.im_hintergrund(&offen.app);
            }
            *o = Some(ergebnis);
        }
        Ok(o.clone().expect("gerade gesetzt")?)
    }

    /// Was schon offen ist, ohne selbst zu öffnen. Nur in einem Hintergrundfaden: Wartet, während geöffnet wird.
    pub fn jetzt_offen(&self) -> Option<Offen> {
        self.offen.blocking_lock().as_ref()?.as_ref().ok().cloned()
    }

    pub async fn neu_oeffnen(self: &Arc<Self>) -> R<Offen> {
        self.schliessen().await;
        self.geoeffnet().await
    }

    pub async fn schliessen(&self) {
        Self::schliessen_in(&mut *self.offen.lock().await, self.stick.is_some()).await;
    }

    pub(crate) async fn schliessen_in(stand: &mut Stand, stick: bool) {
        if let Some(Ok(alt)) = stand.take() {
            alt.app.salami.beenden().await;
            if stick {
                let _ = alt.app.lesen(|d| d.abschliessen()).await;
            }
        }
    }

    /// Für Eingriffe, bei denen niemand mit den Daten arbeiten darf.
    pub async fn ruhe(&self) -> R<()> {
        self.ruhig().await.map(drop)
    }

    pub(crate) async fn ruhig(&self) -> R<Zu<'_>> {
        let stand = self.offen.lock().await;
        let laeuft = match &*stand {
            Some(Ok(o)) => !o.app.laufende().is_empty(),
            _ => false,
        };
        if laeuft || self.vorgaenge.laeuft_etwas() {
            return Err(salami_app_kern::Fehler::SpielLaeuft.into());
        }
        Ok(stand)
    }

    fn aufbau(&self) -> Aufbau {
        let mut a = Aufbau::neu(&self.wurzel, &self.beilagen);
        a.nachladen = Some(self.neues.nachladen.clone());
        a.dpapi_zusatz = option_env!("SALAMI_DPAPI_ZUSATZ").map(|z| z.as_bytes().to_vec());
        let griff = self.griff.clone();
        a.ereignisse = Arc::new(move |e| {
            if let Some(p) = griff.try_state::<Arc<Programm>>() {
                p.senden(e.name(), e.daten());
                if let salami_dienste::Ereignis::Anruf(a) = &e {
                    klopfen::anruf(p.inner(), a);
                }
            }
        });
        if cfg!(debug_assertions) {
            // Beim Entwickeln nie an den echten Schlüsselbund.
            a.schutz = Box::new(salami_auth::Systemschutz::mit_speicher(&self.wurzel, None));
        }
        if let Some(s) = &self.stick {
            s.einrichten(&mut a);
        }
        a
    }

    /// Nach jeder Änderung an den Konten: erst die Dienste, dann die Oberfläche.
    pub async fn konten_geaendert(&self, app: &App) {
        app.salami.konto_geaendert().await;
        let aktiv = |k: &salami_auth::Kontenverwaltung, _: &salami_auth::Abbruch| {
            Ok(k.konten()?.into_iter().find(|k| k.aktiv).map(|k| k.id))
        };
        let aktiv = app.konto(&Abbruch::new(), aktiv).await.ok().flatten();
        // Das stündliche Erneuern soll keinen Anruf stören.
        if std::mem::replace(&mut *offen(&self.zuletzt_aktiv), aktiv) != aktiv {
            self.mikrofon.sperren();
        }
        self.senden("konten_geaendert", ());
    }

    /// Meldet den Launcher bei den Diensten ab, ganz am Ende.
    pub async fn abmelden(&self) {
        let app = match &*self.offen.lock().await {
            Some(Ok(o)) => o.app.clone(),
            _ => return,
        };
        app.salami.beenden().await;
        if self.stick.is_some() {
            let _ = app.lesen(|d| d.abschliessen()).await;
        }
    }

    fn im_hintergrund(self: &Arc<Self>, app: &App) {
        let fassung = self.fassung.fetch_add(1, Ordering::SeqCst) + 1;
        for l in app.laufende() {
            self.beobachten(app, l.id);
        }
        let (p, app) = (self.clone(), app.clone());
        tauri::async_runtime::spawn(async move {
            // Scheitert davon etwas, merkt es der Spieler dort, wo es darauf ankommt.
            let _ = app.lesen(|d| d.aufraeumen()).await;
            let v = still();
            *offen(&p.java) = v.abbruch.clone();
            let _ = app.java_aktualisieren(&v).await;
            while p.fassung.load(Ordering::SeqCst) == fassung {
                let ohne = Abbruch::new();
                let erneuert = app.konto(&ohne, |k, a| k.vorsorglich_erneuern(a)).await;
                if erneuert.is_ok() {
                    p.konten_geaendert(&app).await;
                }
                tokio::time::sleep(KONTEN_ERNEUERN).await;
            }
        });
    }

    /// Ein Start soll nie auf die Java-Aktualisierung warten; beim nächsten Öffnen geht sie weiter.
    pub fn java_anhalten(&self) {
        offen(&self.java).cancel();
    }

    // ---- Vorgänge

    pub fn vorgang(self: &Arc<Self>, id: Uuid) -> R<Laufender> {
        let abbruch = self.vorgaenge.beginnen(id)?;
        let p = self.clone();
        let drossel = Arc::new(Drossel::neu(move |ereignis| {
            #[derive(Clone, Serialize)]
            struct Nachricht {
                vorgang: Uuid,
                ereignis: Meldung,
            }
            p.senden(
                "vorgang",
                Nachricht {
                    vorgang: id,
                    ereignis,
                },
            );
        }));
        let schwach = Arc::downgrade(&drossel);
        tauri::async_runtime::spawn(async move {
            loop {
                tokio::time::sleep(ABSTAND).await;
                match schwach.upgrade() {
                    Some(d) => d.nachholen(),
                    None => break,
                }
            }
        });
        let ziel = drossel.clone();
        Ok(Laufender {
            vorgang: Vorgang {
                melder: Arc::new(move |e| ziel.melden(Meldung::Kern(e))),
                abbruch,
            },
            drossel,
            id,
            programm: self.clone(),
        })
    }

    // ---- Läufe

    /// Wartet auf das Ende eines Spiels und sagt es der Oberfläche, je Lauf einmal.
    pub fn beobachten(self: &Arc<Self>, app: &App, lauf: String) {
        if !offen(&self.beobachtet).insert(lauf.clone()) {
            return;
        }
        crate::clips::verfolgen(self, app, lauf.clone());
        let (p, app) = (self.clone(), app.clone());
        tauri::async_runtime::spawn(async move {
            let ende = app.spielende(&lauf).await;
            offen(&p.beobachtet).remove(&lauf);
            if let Ok(e) = ende {
                log::info!("Spiel {lauf} beendet: {:?}", e.lauf.ende);
                p.senden(
                    "spielende",
                    serde_json::json!({
                        "profil": e.lauf.profil,
                        "lauf": e.lauf,
                        "hinweise": e.hinweise,
                    }),
                );
            }
            p.senden("laeufe_geaendert", ());
            p.senden("profile_geaendert", ());
            p.clips.abgleichen(&app, false).await;
            if app.laufende().is_empty() && p.versteckt.swap(false, Ordering::SeqCst) {
                p.nach_vorn();
            }
        });
    }

    pub fn verstecken(&self) {
        if let Some(f) = self.fenster() {
            self.versteckt.store(true, Ordering::SeqCst);
            let _ = f.hide();
        }
    }

    pub fn nach_vorn(&self) {
        self.versteckt.store(false, Ordering::SeqCst);
        if let Some(f) = self.fenster() {
            let _ = f.show();
            let _ = f.unminimize();
            let _ = f.set_focus();
        }
    }

    // ---- Von außen

    pub fn aussen_abholen(&self) -> Vec<Aussen> {
        std::mem::take(&mut offen(&self.von_aussen))
    }

    /// Fehlt das Hauptfenster noch? Dann darf sich das Programm nicht von selbst beenden.
    pub fn ohne_hauptfenster(&self) -> bool {
        offen(&self.wartend).is_some()
    }

    /// Das Hauptfenster steht; jetzt kommt dran, was so lange liegen blieb.
    pub fn hauptfenster_da(self: &Arc<Self>) {
        let liegen = offen(&self.wartend).take();
        for (args, ordner) in liegen.unwrap_or_default() {
            self.aufgerufen(&args, &ordner);
        }
    }

    /// `args` ohne den Programmnamen
    pub fn aufgerufen(self: &Arc<Self>, args: &[String], ordner: &Path) {
        // Rückfragen brauchen das Hauptfenster.
        if let Some(l) = &mut *offen(&self.wartend) {
            const HOECHSTENS: usize = 20;
            if l.len() < HOECHSTENS {
                l.push((args.to_vec(), ordner.to_owned()));
            }
            return;
        }
        match aussen::lesen(args, ordner) {
            Ok(Aufruf::Fenster | Aufruf::Version | Aufruf::Hilfe) => {}
            Ok(Aufruf::Paket(pfad)) => self.paket_melden(pfad),
            Ok(Aufruf::Projekt { plattform, projekt }) => {
                self.aussen_melden(Aussen::Projekt { plattform, projekt });
            }
            Ok(Aufruf::Profil(profil)) => {
                let p = self.clone();
                tauri::async_runtime::spawn(async move {
                    let da = match p.app().await {
                        Ok(app) => app.lesen(move |d| d.profil(profil)).await,
                        Err(fehler) => return p.aussen_melden(Aussen::Fehler { fehler }),
                    };
                    p.aussen_melden(match da {
                        Ok(_) => Aussen::Profil { profil },
                        Err(f) => Aussen::Fehler { fehler: f.into() },
                    });
                });
            }
            Ok(Aufruf::Start(s)) => {
                // Eine Webseite soll den Spieler nicht mit Fragen überschütten können.
                if self.aussen_fragt.swap(true, Ordering::SeqCst) {
                    return;
                }
                let p = self.clone();
                tauri::async_runtime::spawn(async move {
                    let antwort = p.start_erfragen(s).await;
                    p.aussen_fragt.store(false, Ordering::SeqCst);
                    match antwort {
                        Ok(Some(a)) => p.aussen_melden(a),
                        Ok(None) => {}
                        Err(fehler) => p.aussen_melden(Aussen::Fehler { fehler }),
                    }
                });
            }
            Err(grund) => self.aussen_melden(Aussen::Fehler {
                fehler: Fehler::neu("aufruf", grund, String::new()),
            }),
        }
    }

    pub fn paket_melden(&self, pfad: PathBuf) {
        let name = dateiname(&pfad);
        let datei = self.dateien.merken(pfad);
        self.aussen_melden(Aussen::Paket { datei, name });
    }

    fn aussen_melden(&self, a: Aussen) {
        const HOECHSTENS: usize = 20;
        let mut l = offen(&self.von_aussen);
        if l.len() < HOECHSTENS {
            l.push(a);
        }
        drop(l);
        self.senden("aussen", ());
    }

    /// Fragt immer nach, bevor etwas von außen startet oder ein Profil anlegt.
    async fn start_erfragen(self: &Arc<Self>, s: Startangaben) -> R<Option<Aussen>> {
        let app = self.app().await?;
        let profile = app.lesen(|d| d.profile()).await?.profile;
        let gefunden = profil_waehlen(&profile, &s)?.cloned();
        let was = match &gefunden {
            Some(p) => p.name.clone(),
            None => neues_profil(&s).name,
        };
        let was = crate::rueckfrage::zeigbar(&was);
        let mut text = match gefunden {
            Some(_) => t(
                format!("Ein Link, eine Verknüpfung oder ein anderes Programm möchte „{was}“ starten."),
                format!("A link, a shortcut or another program wants to start “{was}”."),
            ),
            None => t(
                format!("Eine Verknüpfung oder ein anderes Programm möchte das neue Profil „{was}“ anlegen und starten."),
                format!("A shortcut or another program wants to create and start the new profile “{was}”."),
            ),
        };
        let direkt = s.direkt.clone().map(Direkt::from);
        text += &match &direkt {
            Some(Direkt::Welt { ordner }) => {
                let o = crate::rueckfrage::zeigbar(ordner);
                t(format!("\n\nWelt: {o}"), format!("\n\nWorld: {o}"))
            }
            Some(Direkt::Server { adresse }) => {
                format!("\n\nServer: {}", crate::rueckfrage::zeigbar(adresse))
            }
            None => String::new(),
        };
        let titel = t("Spiel starten?", "Start the game?");
        if !self.fragen(titel, text, t("Starten", "Start")).await? {
            return Ok(None);
        }
        let profil = match gefunden {
            Some(p) => p.id,
            None => {
                let neu = neues_profil(&s);
                let p = app.lesen(move |d| d.anlegen(neu, &[], None)).await?;
                self.senden("profile_geaendert", ());
                p.id
            }
        };
        Ok(Some(Aussen::Start { profil, direkt }))
    }
}

fn neues_profil(s: &Startangaben) -> Profil {
    let mc = s.minecraft.as_deref().unwrap_or_default();
    let lader = s.lader.unwrap_or_default();
    let name = match lader {
        Lader::Vanilla => format!("Minecraft {mc}"),
        l => format!("Minecraft {mc} {l}"),
    };
    let mut p = Profil::neu(&name, mc, lader);
    p.loader_version = s.lader_version.clone();
    p
}

/// Das genannte Profil oder, nur mit Version, das zuletzt gespielte passende. `None`: neu anlegen.
fn profil_waehlen<'a>(profile: &'a [Profil], s: &Startangaben) -> R<Option<&'a Profil>> {
    let passt = |p: &&Profil| {
        s.minecraft.as_ref().is_none_or(|v| *v == p.game_version)
            && s.lader.is_none_or(|l| l == p.loader)
            && (s.lader_version.is_none() || s.lader_version == p.loader_version)
    };
    let Some(wer) = &s.profil else {
        return Ok(profile.iter().filter(passt).max_by_key(|p| p.last_played));
    };
    let kennung = wer.parse::<Uuid>().ok();
    let mut l: Vec<&Profil> = profile.iter().filter(|p| Some(p.id) == kennung).collect();
    if l.is_empty() {
        let klein = wer.to_lowercase();
        l = profile
            .iter()
            .filter(|p| p.name.to_lowercase() == klein)
            .collect();
    }
    l.retain(passt);
    match l[..] {
        [p] => Ok(Some(p)),
        [] => Err(salami_daten::Fehler::ProfilFehlt.into()),
        _ => Err(Fehler::neu(
            "profil_mehrdeutig",
            t(
                "Mehrere Profile heißen so.",
                "Several profiles have this name.",
            ),
            t(
                "Gib statt des Namens die ID an.",
                "Use the ID instead of the name.",
            ),
        )),
    }
}

/// Mit einem Prüfstand fragt auch die Skin-Seite nicht das echte Mojang nach erfundenen Spielern.
fn mojang() -> salami_welten::Adressen {
    salami_welten::Adressen {
        sitzung: salami_dienste::Adressen::default().mojang,
        ..Default::default()
    }
}

pub fn dateiname(pfad: &Path) -> String {
    pfad.file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into()
}

/// Für kurze Schritte ohne Anzeige
pub fn still() -> Vorgang {
    Vorgang::neu(Arc::new(|_| {}))
}

/// Ein Vorgang, solange sein Befehl läuft. Am Ende geht der letzte Stand hinaus, vor der Antwort.
pub struct Laufender {
    vorgang: Vorgang,
    drossel: Arc<Drossel>,
    id: Uuid,
    programm: Arc<Programm>,
}

impl Laufender {
    /// Für Kopien, die nur Bytes melden
    pub fn bytes(&self) -> impl Fn(u64, u64) + Send + 'static {
        let d = self.drossel.clone();
        move |bytes, bytes_gesamt| {
            d.melden(Meldung::Kopie(Kopierstand {
                art: "fortschritt",
                schritt: "kopieren",
                dateien: 0,
                dateien_gesamt: 0,
                bytes,
                bytes_gesamt,
            }))
        }
    }

    /// Für Kopien, die auch Dateien zählen
    pub fn kopie(&self) -> impl Fn(salami_daten::Kopierstand) + Send + Sync + 'static {
        let d = self.drossel.clone();
        move |s| {
            d.melden(Meldung::Kopie(Kopierstand {
                art: "fortschritt",
                schritt: "kopieren",
                dateien: s.dateien,
                dateien_gesamt: s.dateien_gesamt,
                bytes: s.bytes,
                bytes_gesamt: s.bytes_gesamt,
            }))
        }
    }

    pub fn stick(&self) -> impl Fn(salami_stick::Stand) + Send + Sync + 'static {
        let d = self.drossel.clone();
        move |s| {
            d.melden(Meldung::Kopie(Kopierstand {
                art: "fortschritt",
                schritt: if s.pruefen { "pruefen" } else { "kopieren" },
                dateien: s.dateien,
                dateien_gesamt: s.dateien_gesamt,
                bytes: s.bytes,
                bytes_gesamt: s.bytes_gesamt,
            }))
        }
    }

    pub fn umzug(&self) -> salami_umzug::Melder {
        let d = self.drossel.clone();
        Arc::new(move |f| {
            d.melden(Meldung::Kopie(Kopierstand {
                art: "fortschritt",
                schritt: match f.schritt {
                    salami_umzug::Schritt::Kopieren => "kopieren",
                    salami_umzug::Schritt::Zuordnen => "zuordnen",
                },
                dateien: f.dateien,
                dateien_gesamt: f.dateien_gesamt,
                bytes: f.bytes,
                bytes_gesamt: f.bytes_gesamt,
            }))
        })
    }
}

impl Deref for Laufender {
    type Target = Vorgang;
    fn deref(&self) -> &Vorgang {
        &self.vorgang
    }
}

impl Drop for Laufender {
    fn drop(&mut self) {
        self.drossel.schliessen();
        self.programm.vorgaenge.beenden(self.id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profil_von_aussen() {
        let mut a = Profil::neu("PvP", "1.21.11", Lader::Fabric);
        let mut b = Profil::neu("Bau", "1.21.11", Lader::Fabric);
        a.last_played = Some(5);
        b.last_played = Some(9);
        let c = Profil::neu("bau", "1.8.9", Lader::Vanilla);
        let l = [a, b, c];
        let s = |profil: Option<&str>, mc: Option<&str>, lader| Startangaben {
            profil: profil.map(Into::into),
            minecraft: mc.map(Into::into),
            lader,
            ..Default::default()
        };
        let name = |s: &Startangaben| {
            profil_waehlen(&l, s)
                .map(|p| p.map(|p| p.id))
                .map_err(|f| f.code)
        };
        assert_eq!(name(&s(Some("pvp"), None, None)), Ok(Some(l[0].id)));
        let id = l[1].id.to_string();
        assert_eq!(name(&s(Some(&id), None, None)), Ok(Some(l[1].id)));
        assert_eq!(name(&s(Some("Bau"), None, None)), Err("profil_mehrdeutig"));
        assert_eq!(
            name(&s(Some("Bau"), Some("1.8.9"), None)),
            Ok(Some(l[2].id))
        );
        assert_eq!(
            name(&s(Some("PvP"), Some("1.8.9"), None)),
            Err("profil_fehlt")
        );
        assert_eq!(
            name(&s(None, Some("1.21.11"), None)),
            Ok(Some(l[1].id)),
            "zuletzt gespielt"
        );
        let neu = s(None, Some("1.21.11"), Some(Lader::Quilt));
        assert_eq!(name(&neu), Ok(None));
        assert_eq!(neues_profil(&neu).name, "Minecraft 1.21.11 quilt");
    }

    #[test]
    fn direktstart_hin_und_zurueck() {
        for a in ["mc.example.de", "mc.example.de:25566"] {
            let d = Direkt::Server { adresse: a.into() };
            assert_eq!(Direkt::from(d.pruefen().unwrap()), d);
        }
        for boese in ["../x", "a/b", ""] {
            let d = Direkt::Welt {
                ordner: boese.into(),
            };
            assert!(d.pruefen().is_err(), "{boese}");
        }
    }
}
