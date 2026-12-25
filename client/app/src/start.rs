//! Vom Klick bis zum laufenden Spiel.

use crate::{grafik, im_hintergrund, text, App, Ergebnis, Fehler, VomStick, Vorgang};
use salami_core::argumente::{zerlegen, Direktstart, Fenster, ModEigenschaften, Spieloptionen};
use salami_core::datei::{self, Pruefsumme};
use salami_core::installieren::Installationswunsch;
use salami_core::lader::{Laderart, Laderwahl, Laderwunsch, Modlader};
use salami_core::lauf::Lauf;
use salami_core::pack::{Pack, Packdatei, Quelle as Packquelle};
use salami_core::start::Startauftrag;
use salami_core::{Ereignis, Hinweis, Kern, Konto, Schritt};
use salami_daten::einstellungen::Einstellungen;
use salami_daten::modell::{Inhalt, InhaltArt, Lader, Profil, Quelle};
use salami_daten::Text;
use salami_inhalte::bestand::ladeliste;
use salami_inhalte::plattform::{passende_lader, Plattform};
use salami_inhalte::{Dienste, Umgebung, Wunsch};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use uuid::Uuid;

#[derive(Clone, Debug, Default)]
pub enum Kontowahl {
    /// Bevorzugtes Konto des Profils, sonst das aktive
    #[default]
    Profil,
    Fest(Uuid),
    #[cfg(feature = "testkonto")]
    Test,
}

#[derive(Clone, Debug, Default)]
pub struct Startwunsch {
    pub konto: Kontowahl,
    /// Gilt vor dem Direktstart des Profils.
    pub direkt: Option<Direktstart>,
    /// Der Spieler will nach [`Fehler::OrdnerFehlt`] mit einem leeren Ordner anfangen.
    pub ordner_anlegen: bool,
}

#[derive(Debug)]
pub struct Gestartet {
    /// Danach [`App::spielende`] mit `lauf.id` aufrufen.
    pub lauf: Lauf,
    /// Hindert nicht am Spielen, der Spieler soll es aber wissen.
    pub hinweise: Vec<Text>,
}

/// Bei Forge heißt der Lader in `daten` anders als im Kern.
pub(crate) fn laderart(l: Lader) -> Option<Laderart> {
    match l {
        Lader::Vanilla => None,
        Lader::Fabric => Some(Laderart::Fabric),
        Lader::Quilt => Some(Laderart::Quilt),
        Lader::Forge => Some(Laderart::Forge),
        Lader::NeoForge => Some(Laderart::NeoForge),
    }
}

pub(crate) fn laderwunsch(p: &Profil) -> Option<Laderwunsch> {
    Some(Laderwunsch {
        art: laderart(p.loader)?,
        wahl: match &p.loader_version {
            Some(v) => Laderwahl::Fest(v.clone()),
            None => Laderwahl::Empfohlen,
        },
    })
}

impl App {
    /// Startet ein Profil. Läuft es schon oder startet gerade, kommt `LaeuftSchon`.
    pub async fn starten(&self, id: Uuid, w: Startwunsch, v: &Vorgang) -> Ergebnis<Gestartet> {
        let mut kern = self.kern(v);
        // Der Kern meldet das erst beim Start als Ereignis; hier steht es bei den übrigen Hinweisen.
        let verdraengt = Arc::new(Mutex::new(vec![]));
        let (merken, weiter) = (verdraengt.clone(), v.melder.clone());
        kern.lader.melder = Arc::new(move |e| match e {
            Ereignis::Hinweis {
                hinweis: Hinweis::ModVomSpieler { datei },
            } => merken.lock().unwrap().push(datei),
            e => weiter(e),
        });
        let sperre = kern.sperren(&id.to_string())?;
        let _java = self.java.read().await;
        let _startet = self.startet.beginnt();
        let app = self.clone();
        let anlegen = w.ordner_anlegen;
        let (p, e, mut hinweise) = im_hintergrund(move || {
            if app.altes_spiel(id) {
                return Err(Fehler::AltesSpielLaeuft);
            }
            // Vor `Kern::starten`, denn das räumt alte Läufe weg.
            let mut hinweise = app.abrechnen()?;
            app.spielzeit_melden();
            let p = app.daten.profil(id)?;
            if let Some(pfad) = app.daten.ordner.vermisst(&p) {
                if !anlegen {
                    return Err(Fehler::OrdnerFehlt { pfad });
                }
                std::fs::create_dir_all(&pfad).map_err(|e| salami_core::Fehler::datei(&pfad, e))?;
            }
            // Verknüpft Ordner, deshalb bevor Pakete darin landen.
            hinweise.extend(app.daten.vor_dem_spiel(id)?);
            Ok((p, app.einstellungen()?, hinweise))
        })
        .await?;

        let (konto, spieler) = self.konto_holen(&w.konto, &p, v, &mut hinweise).await?;
        let kern = Kern {
            lader: kern.lader.parallel(e.concurrent_downloads as usize),
            ..kern
        };
        let spielordner = self.daten.ordner.spielordner(&p)?;

        let (lader, packdateien) = lader_waehlen(&kern, &p, &self.pack).await?;
        // Fragt schon während der Installation nach neuen Salami-Mods, damit das Warten kaum auffällt.
        let nachgeladen = self.nachgeladene(&packdateien, &p.game_version);
        let eigenes_java = p.settings.java_path.as_ref();
        let installation = kern
            .installieren(&Installationswunsch {
                minecraft: p.game_version.clone(),
                lader,
                java: eigenes_java
                    .filter(|_| p.settings.use_custom_java_path)
                    .map(Into::into),
                gruendlich: false,
            })
            .await?;

        let mods = if p.loader == Lader::Vanilla {
            // Pakete gibt es auch ohne Modlader.
            self.inhalte_holen(&p, &spielordner, v, &mut hinweise)
                .await?;
            vec![]
        } else {
            let (eigene, profil) = self
                .inhalte_holen(&p, &spielordner, v, &mut hinweise)
                .await?;
            let nachgeladen = tokio::select! {
                n = nachgeladen => n.unwrap_or_default(),
                _ = v.abbruch.cancelled() => return Err(salami_core::Fehler::Abgebrochen.into()),
            };
            let packmods = self.packmods(&kern, &packdateien, nachgeladen).await?;
            let mods_ordner = spielordner.join("mods");
            im_hintergrund(move || {
                let mut l = ladeliste(&eigene, &profil, &packmods);
                // Diesen Ordner liest der Modlader selbst.
                l.retain(|m| m.parent() != Some(&mods_ordner));
                Ok(l)
            })
            .await?
        };

        let mut optionen = self.optionen(&p, &e, w.direkt)?;
        if let Some(s) = &self.stick {
            optionen
                .eigene_jvm
                .splice(0..0, s.java(&installation.java.programm)?);
        }
        if let Some(befehl) = befehl(&e.hooks.pre_launch) {
            (v.melder)(Ereignis::Schritt {
                schritt: Schritt::Befehl,
            });
            std::fs::create_dir_all(&spielordner)
                .map_err(|e| salami_core::Fehler::datei(&spielordner, e))?;
            vorher(befehl, &spielordner, v).await?;
        }
        // Vom Stick aus bleibt die Einstellung des fremden Rechners, wie sie ist.
        if self.stick.is_none() {
            grafik::einstellen(
                &installation.java.programm,
                e.prefer_high_performance_gpu,
                &self.kern.ordner.meta,
            );
        }
        v.weiter()?;
        let spielername = konto.name().to_owned();
        if !packdateien.is_empty() {
            let (app, ordner, name) = (self.clone(), spielordner.clone(), spielername.clone());
            im_hintergrund(move || {
                app.mini_me_eintragen(&ordner, &name);
                Ok(())
            })
            .await?;
        }
        let auftrag = Startauftrag {
            profil: id.to_string(),
            spielordner,
            optionen,
            konto,
            mods,
            papierkorb: self.papierkorb(),
            umgebung: self
                .stick
                .as_ref()
                .map(VomStick::umgebung)
                .unwrap_or_default(),
            geheimordner: self.stick.as_ref().map(|s| s.geheimordner.clone()),
            begleiter: self.begleiter.clone(),
        };
        let lauf = kern.starten(&installation, auftrag, sperre).await?;
        if let Some(s) = spieler {
            let ordner = self.kern.ordner.laeufe().join(&lauf.id);
            crate::salami::spieler_merken(&ordner, s, &spielername, &p.name);
        }
        for d in verdraengt.lock().unwrap().drain(..) {
            hinweise.push(text(
                format!("„{d}“ liegt schon von dir im Mods-Ordner und wurde nicht ersetzt."),
                format!("Your own “{d}” is already in the mods folder and was not replaced."),
            ));
        }
        let merken = self.einstellungen.clone();
        let gemerkt = im_hintergrund(move || {
            merken.aendern(None, |e| e.last_played_profile = Some(id.to_string()))?;
            Ok(())
        });
        // Das Spiel läuft schon; hieran darf nichts mehr scheitern.
        let _ = gemerkt.await;
        Ok(Gestartet { lauf, hinweise })
    }

    async fn konto_holen(
        &self,
        wahl: &Kontowahl,
        p: &Profil,
        v: &Vorgang,
        hinweise: &mut Vec<Text>,
    ) -> Ergebnis<(Konto, Option<Uuid>)> {
        let wunsch = match wahl {
            #[cfg(feature = "testkonto")]
            Kontowahl::Test => {
                let k = Konto::test();
                let id = k.uuid().parse().ok();
                return Ok((k, id));
            }
            Kontowahl::Fest(id) => Some(*id),
            Kontowahl::Profil => p.preferred_account_id.as_ref().and_then(|k| k.parse().ok()),
        };
        let s = self
            .konto(&v.abbruch, move |k, a| k.spielstart(wunsch, a))
            .await?;
        let bauen = match s.hinweis {
            Some(_) => Konto::offline_zuletzt_bestaetigt,
            None => Konto::neu,
        };
        if let Some(f) = &s.hinweis {
            hinweise.push(text(
                f.text(salami_auth::Sprache::Deutsch),
                f.text(salami_auth::Sprache::Englisch),
            ));
        }
        let konto = bauen(&s.name, &s.id.to_string(), s.token.offenlegen(), s.ablauf)?;
        Ok((konto, Some(s.id)))
    }

    fn optionen(
        &self,
        p: &Profil,
        e: &Einstellungen,
        direkt: Option<Direktstart>,
    ) -> Ergebnis<Spieloptionen> {
        let s = &p.settings;
        let global = p.ist_standard();
        let speicher = s
            .memory
            .filter(|_| !global)
            .unwrap_or(e.global_memory_settings)
            .begrenzt(Some(crate::arbeitsspeicher()));
        let zeile = if global {
            &e.global_custom_jvm_args
        } else {
            &s.custom_jvm_args
        };
        let fenster = match &s.resolution {
            _ if s.fullscreen => Fenster::Vollbild,
            Some(a) => Fenster::Groesse {
                breite: a.width,
                hoehe: a.height,
            },
            None => Fenster::Standard,
        };
        let gespeichert = s
            .quick_play_path
            .as_deref()
            .filter(|q| !q.trim().is_empty());
        let direkt = match (direkt, gespeichert) {
            (Some(d), _) => Some(d),
            (None, Some(q)) => Some(Direktstart::lesen(q)?),
            _ => None,
        };
        let wurzel = &self.daten.ordner.wurzel;
        let capes = wurzel.join("salami_capes");
        Ok(Spieloptionen {
            speicher_min: Some(speicher.min),
            speicher_max: speicher.max,
            fenster,
            direkt,
            eigene_jvm: zerlegen(zeile.as_deref().unwrap_or("")),
            eigene_spiel: s.extra_game_args.clone(),
            mod_eigenschaften: ModEigenschaften {
                theme: e
                    .salami_theme
                    .map(|an| if an { "salami" } else { "default" }.into()),
                cape: Some(cape(&capes)),
                capes_ordner: Some(capes),
                capes_adresse: Some(self.dienstadressen().capes()),
                profile_ordner: Some(wurzel.join("salami_profiles")),
            },
            huelle: befehl(&e.hooks.wrapper).unwrap_or_default(),
            danach: befehl(&e.hooks.post_exit).unwrap_or_default(),
        })
    }

    /// Besorgt alles, was das Profil braucht. Liefert eigene Mods sowie die des Profils samt geteilten.
    async fn inhalte_holen(
        &self,
        p: &Profil,
        spielordner: &Path,
        v: &Vorgang,
        hinweise: &mut Vec<Text>,
    ) -> Ergebnis<(Vec<PathBuf>, Vec<PathBuf>)> {
        let id = p.id;
        let (liste, geteilt) = self
            .lesen(move |d| Ok((d.inhalte(id)?, d.geteilte_mods(id)?)))
            .await?;
        for k in &liste.kaputt {
            hinweise.push(text(
                format!(
                    "Ein Eintrag des Profils ist beschädigt und fehlt: {}",
                    k.grund
                ),
                format!(
                    "An entry of this profile is damaged and missing: {}",
                    k.grund
                ),
            ));
        }
        let mut alle = liste.inhalte;
        let dienste = self.dienste(v)?;
        let mut weg: Vec<String> = vec![];
        let mut dazu = vec![];
        let mut profilmods = vec![];
        let mut unpassend = vec![];
        for g in geteilt.into_iter().filter(|_| p.loader != Lader::Vanilla) {
            match &g.inhalt.source {
                Quelle::Local { .. } => match g.inhalt.dateiname() {
                    Some(n) if g.ordner.join(n).is_file() => profilmods.push(g.ordner.join(n)),
                    _ => weg.push(titel(&g.inhalt)),
                },
                _ if g.fest || passt(&g.inhalt, p) => dazu.push(g.inhalt),
                _ => unpassend.push(g.inhalt),
            }
        }
        if !unpassend.is_empty() {
            match geteilte_anpassen(&dienste, &unpassend, p, &alle, spielordner).await {
                Ok(l) => dazu.extend(l),
                Err(f) if f.ist_abbruch() => return Err(f),
                Err(_) => weg.extend(unpassend.iter().map(titel)),
            }
        }

        let (mut laden, bleibt): (Vec<Inhalt>, Vec<Inhalt>) = alle
            .iter()
            .cloned()
            .partition(|i| i.kind != InhaltArt::Mod || passt(i, p));
        if p.loader != Lader::Vanilla {
            weg.extend(bleibt.iter().filter(|i| i.enabled).map(titel));
        }
        let vorher = laden.clone();
        let eigene_ab = laden.len();
        laden.extend(dazu);
        let hand = dienste.besorgen(&mut laden, spielordner).await?;
        if !hand.is_empty() {
            return Err(Fehler::VonHand(hand));
        }
        // Nachgeschlagene Adressen und Prüfsummen behalten, damit es das nächste Mal offline geht.
        let ergaenzt: Vec<Inhalt> = laden[..eigene_ab]
            .iter()
            .zip(&vorher)
            .filter(|(neu, alt)| neu != alt)
            .map(|(neu, _)| neu.clone())
            .collect();
        if !ergaenzt.is_empty() {
            self.lesen(move |d| {
                d.inhalte_aendern(id, |l| {
                    for i in l {
                        if let Some(n) = ergaenzt.iter().find(|n| n.id == i.id) {
                            i.source = n.source.clone();
                        }
                    }
                })
            })
            .await?;
        }
        let mut raus = vec![];
        for i in laden
            .iter()
            .filter(|i| i.kind == InhaltArt::Mod && i.enabled)
        {
            match (dienste.pfad(i, spielordner)?, &i.source) {
                (Some(pfad), _) => raus.push(pfad),
                // Eigene Dateien findet die Suche unten.
                (None, Quelle::Local { .. }) => {}
                _ => weg.push(titel(i)),
            }
        }
        raus.extend(profilmods);

        alle.retain(|i| i.kind == InhaltArt::Mod);
        let (ordner, lader) = (spielordner.to_owned(), p.loader);
        let (eigene, fremde) = im_hintergrund(move || {
            let mut fremde = vec![];
            let mut eigene = vec![];
            for d in dienste.eigene_dateien(&ordner, &alle)? {
                let geht = d.angaben.is_empty()
                    || d.angaben
                        .iter()
                        .any(|a| passende_lader(lader).contains(&a.lader));
                if d.art != InhaltArt::Mod || !d.an {
                    continue;
                }
                if geht {
                    eigene.push(d.pfad);
                } else {
                    fremde.push(d.name);
                }
            }
            Ok((eigene, fremde))
        })
        .await?;
        if p.loader != Lader::Vanilla {
            weg.extend(fremde);
        }
        if !weg.is_empty() {
            let (l, mc) = (weg.join(", "), &p.game_version);
            hinweise.push(text(
                format!(
                    "Diese Mods passen nicht zu Minecraft {mc} mit {} und bleiben aus: {l}",
                    p.loader
                ),
                format!(
                    "These mods do not fit Minecraft {mc} with {} and stay off: {l}",
                    p.loader
                ),
            ));
        }
        Ok((eigene, raus))
    }

    /// Neuere Salami-Mods, je Dateiname die geprüfte Datei. Läuft gleich los und scheitert nie.
    fn nachgeladene(
        &self,
        dateien: &[&Packdatei],
        minecraft: &str,
    ) -> tokio::task::JoinHandle<HashMap<String, PathBuf>> {
        let mitgeliefert = dateien
            .iter()
            .filter(|d| matches!(d.quelle, Packquelle::Mitgeliefert));
        let namen: Vec<String> = mitgeliefert.map(|d| d.datei.clone()).collect();
        let (nachladen, minecraft) = (self.nachladen.clone(), minecraft.to_owned());
        tokio::spawn(async move {
            let mut da = HashMap::new();
            for name in namen {
                let Some(n) = &nachladen else { break };
                if let Some(pfad) = n.fuer_start(&name, &minecraft).await {
                    da.insert(name, pfad);
                }
            }
            da
        })
    }

    async fn packmods(
        &self,
        kern: &Kern,
        dateien: &[&Packdatei],
        nachgeladen: HashMap<String, PathBuf>,
    ) -> Ergebnis<Vec<PathBuf>> {
        let (mut neue, mut kopiert) = (vec![], HashSet::new());
        for (name, quelle) in nachgeladen {
            // Kopieren wie bei den mitgelieferten: Das nächste Nachladen nimmt dem Spiel sonst die Datei weg.
            let summe = quelle.file_stem().unwrap_or_default().to_string_lossy();
            let pruefsumme = Pruefsumme::Sha256(summe.to_string());
            let ziel = self.kern.ordner.mods().join(&*summe).join(&name);
            let nach = ziel.clone();
            let kopie = im_hintergrund(move || {
                // Schon da, vielleicht gerade von einem Spiel geöffnet
                if datei::stimmt(&nach, None, Some(&pruefsumme), true) {
                    return Ok(());
                }
                Ok(datei::kopieren(&quelle, &nach)?)
            })
            .await;
            match kopie {
                Ok(()) => {
                    kopiert.insert(name);
                    neue.push(ziel);
                }
                Err(f) => log::warn!("Nachgeladene Mod {name}: {f:?}"),
            }
        }
        let rest = dateien.iter().copied();
        let rest: Vec<&Packdatei> = rest.filter(|d| !kopiert.contains(&d.datei)).collect();
        neue.extend(kern.pack_mods(&rest, &self.beilagen).await?);
        Ok(neue)
    }
}

pub(crate) fn titel(i: &Inhalt) -> String {
    let t = i.display_name.as_deref().or(i.dateiname());
    t.unwrap_or("?").into()
}

/// Läuft diese Mod im Profil? Was aus einem Modpack kommt oder der Spieler ausdrücklich will, gilt.
pub(crate) fn passt(i: &Inhalt, p: &Profil) -> bool {
    let lader = i
        .loader
        .is_none_or(|l| passende_lader(p.loader).contains(&l));
    let version = i.game_versions.is_empty()
        || i.modpack_origin.is_some()
        || i.game_versions.contains(&p.game_version)
        || i.force_include_versions.contains(&p.game_version);
    lader && version
}

/// Sucht für geteilte Mods die Fassung, die zu diesem Profil passt.
async fn geteilte_anpassen(
    dienste: &Dienste,
    mods: &[Inhalt],
    p: &Profil,
    vorhanden: &[Inhalt],
    spielordner: &Path,
) -> Ergebnis<Vec<Inhalt>> {
    let wuensche: Vec<Wunsch> = mods
        .iter()
        .filter_map(|i| {
            let (plattform, projekt) = match &i.source {
                Quelle::Modrinth { project_id, .. } => (Plattform::Modrinth, project_id.clone()),
                Quelle::CurseForge { project_id, .. } => {
                    (Plattform::CurseForge, project_id.to_string())
                }
                _ => return None,
            };
            Some(Wunsch {
                plattform,
                projekt,
                version: None,
                art: i.kind,
            })
        })
        .collect();
    let u = Umgebung {
        minecraft: &p.game_version,
        lader: p.loader,
        inhalte: vorhanden,
    };
    let mut plan = dienste.planen(&wuensche, u).await?;
    // Hat das Profil die Mod selbst, bleibt seine.
    plan.posten.retain(|x| x.ersetzt.is_none());
    plan.einschalten.clear();
    let mut neu = vec![];
    let hand = dienste.ausfuehren(&plan, spielordner, &mut neu).await?;
    if !hand.is_empty() {
        return Err(Fehler::VonHand(hand));
    }
    Ok(neu)
}

/// Wählt Lader und Pack-Dateien. Eine feste Version gilt; „automatisch“ nimmt eine, die dem Pack reicht.
async fn lader_waehlen<'a>(
    kern: &Kern,
    p: &Profil,
    pack: &'a Pack,
) -> Ergebnis<(Option<Laderwunsch>, Vec<&'a Packdatei>)> {
    let Some(wunsch) = laderwunsch(p) else {
        return Ok((None, vec![]));
    };
    if !p.client_pack || p.loader != Lader::Fabric {
        return Ok((Some(wunsch), vec![]));
    }
    let aus: HashSet<String> = p
        .disabled_pack_mods
        .iter()
        .filter(|m| m.game_version == p.game_version && m.loader == p.loader)
        .map(|m| m.mod_id.clone())
        .collect();
    let dateien = |fabric: &str| pack.auswahl(&p.game_version, fabric, &aus);
    let Modlader { art, version } = kern.lader_aufloesen(&p.game_version, &wunsch).await?;
    let version = match dateien(&version) {
        Ok(_) => version,
        Err(zu_alt) if wunsch.wahl != Laderwahl::Empfohlen => return Err(zu_alt.into()),
        Err(zu_alt) => {
            let mut l = kern.lader_versionen(art, &p.game_version).await?;
            l.retain(|v| dateien(&v.version).is_ok());
            let beste = l.iter().find(|v| v.stabil).or(l.first());
            beste.ok_or(zu_alt)?.version.clone()
        }
    };
    let dateien = dateien(&version)?;
    let wahl = Laderwahl::Fest(version);
    Ok((Some(Laderwunsch { art, wahl }), dateien))
}

fn befehl(zeile: &Option<String>) -> Option<Vec<String>> {
    let teile = zerlegen(zeile.as_deref()?);
    (!teile.is_empty()).then_some(teile)
}

/// Befehl vor dem Start; scheitert er, startet das Spiel nicht.
async fn vorher(teile: Vec<String>, ordner: &Path, v: &Vorgang) -> Ergebnis<()> {
    let fehler = |grund: String| Fehler::Befehl {
        befehl: teile.join(" "),
        grund,
    };
    let mut kind = tokio::process::Command::new(&teile[0])
        .args(&teile[1..])
        .current_dir(ordner)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| fehler(e.to_string()))?;
    tokio::select! {
        _ = v.abbruch.cancelled() => Err(salami_core::Fehler::Abgebrochen.into()),
        r = kind.wait() => match r {
            Ok(s) if s.success() => Ok(()),
            Ok(s) => Err(fehler(s.to_string())),
            Err(e) => Err(fehler(e.to_string())),
        },
    }
}

/// Gewähltes Cape in der Form von `-Dsalami.cape`. Die Mod liest die Datei später selbst weiter.
fn cape(ordner: &Path) -> String {
    const VORGABE: &str = "builtin:neon";
    let Some(j) = std::fs::read(ordner.join("capes.json"))
        .ok()
        .and_then(|d| serde_json::from_slice::<serde_json::Value>(&d).ok())
    else {
        return VORGABE.into();
    };
    let Some(wahl) = j["selected"].as_str().filter(|w| !w.is_empty()) else {
        return "none".into();
    };
    if wahl.starts_with("builtin:") {
        return wahl.into();
    }
    let gueltig = wahl
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b"_-".contains(&b));
    let bild = ordner.join(format!("{wahl}.png"));
    if gueltig && bild.is_file() {
        bild.to_string_lossy().into()
    } else {
        VORGABE.into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cape_wie_in_der_mod() {
        let o = tempfile::tempdir().unwrap();
        let mit = |json: &str| {
            std::fs::write(o.path().join("capes.json"), json).unwrap();
            cape(o.path())
        };
        assert_eq!(cape(o.path()), "builtin:neon");
        assert_eq!(mit(r#"{"selected":null}"#), "none");
        assert_eq!(mit(r#"{"selected":"builtin:prism"}"#), "builtin:prism");
        assert_eq!(mit(r#"{"selected":"../x"}"#), "builtin:neon");
        assert_eq!(mit(r#"{"selected":"ab1"}"#), "builtin:neon", "ohne Bild");
        std::fs::write(o.path().join("ab1.png"), b"x").unwrap();
        assert!(mit(r#"{"selected":"ab1"}"#).ends_with("ab1.png"));
    }

    #[test]
    fn unpassende_mods() {
        let mut p = Profil::neu("x", "1.21.11", Lader::Quilt);
        let mut i: Inhalt = serde_json::from_value(serde_json::json!({
            "id": Uuid::from_u128(1), "source": {"type": "embedded", "name": "x"},
            "game_versions": ["1.21.4"], "associated_loader": "fabric"
        }))
        .unwrap();
        assert!(!passt(&i, &p));
        i.force_include_versions = vec!["1.21.11".into()];
        assert!(passt(&i, &p), "Quilt lädt Fabric-Mods");
        p.loader = Lader::Forge;
        assert!(!passt(&i, &p));
    }
}
