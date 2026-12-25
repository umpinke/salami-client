//! Modpacks als neues Profil, auf andere Version umstellen, Profile weitergeben.

use crate::start::laderwunsch;
use crate::{im_hintergrund, App, Ergebnis, Vorgang};
use salami_core::datei::Pruefsumme;
use salami_core::laden::Auftrag;
use salami_core::{Fehler as Kernfehler, Schritt};
use salami_daten::modell::{Herkunft, Modpack, Profil};
use salami_daten::Daten;
use salami_inhalte::einbau::Wahl;
use salami_inhalte::modpack::{Format, Paket, Zustimmung};
use salami_inhalte::plattform::{Plattform, Version};
use salami_inhalte::schreiben::{Export, Packmelder};
use salami_inhalte::Handladung;
use salami_umzug::{Auswahl, Import, Instanz};
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::time::Duration;
use uuid::Uuid;

/// Merkmal der Einträge, die aus dem Modpack stammen
const KENNUNG: &str = "modpack";

/// Geöffnetes Pack samt Herkunft; `paket.vorschau()` vor dem Anlegen zeigen.
pub struct Modpackdatei {
    pub paket: Paket,
    /// Fehlt bei Dateien vom Rechner.
    pub herkunft: Option<Herkunft>,
}

#[derive(Default)]
pub struct Packwahl {
    /// Sonst der Name aus dem Pack
    pub name: Option<String>,
    /// Abgewählte Einträge aus `vorschau().optional`
    pub ohne: Vec<Uuid>,
    /// Nötig, wenn `vorschau().braucht_zustimmung()`
    pub zustimmung: Option<Zustimmung>,
}

#[derive(Debug)]
pub struct Angelegt {
    pub profil: Profil,
    /// Muss der Spieler selbst laden.
    pub hand: Vec<Handladung>,
}

impl App {
    pub async fn modpack_oeffnen(&self, datei: &Path, v: &Vorgang) -> Ergebnis<Modpackdatei> {
        Ok(Modpackdatei {
            paket: self.dienste(v)?.paket_oeffnen(datei).await?,
            herkunft: None,
        })
    }

    /// Lädt ein Pack aus der Suche und öffnet es.
    pub async fn modpack_laden(&self, version: &Version, v: &Vorgang) -> Ergebnis<Modpackdatei> {
        let d = &version.datei;
        let nicht_da = |adresse: &str| Kernfehler::NichtGefunden {
            adresse: adresse.into(),
        };
        let nummer = |t: &str| t.parse::<u64>().map_err(|_| nicht_da("curseforge.com"));
        let herkunft = match version.plattform {
            Plattform::Modrinth => Herkunft::Modrinth {
                project_id: version.projekt.clone(),
                version_id: version.id.clone(),
            },
            Plattform::CurseForge => Herkunft::CurseForge {
                project_id: nummer(&version.projekt)?,
                file_id: nummer(&version.id)?,
            },
        };
        let url = d.url.clone().ok_or_else(|| nicht_da("curseforge.com"))?;
        let meta = &self.kern.ordner.meta;
        fs::create_dir_all(meta).map_err(|e| Kernfehler::datei(meta, e))?;
        let ordner = tempfile::Builder::new()
            .prefix(".modpack-")
            .tempdir_in(meta)
            .map_err(|e| Kernfehler::datei(meta, e))?;
        let ziel = ordner.path().join("pack");
        let summe = d.sha512.clone().map(Pruefsumme::Sha512);
        let schluessel = self.plattformen.curseforge_schluessel.as_deref();
        let lader = self.kern(v).lader.curseforge_schluessel(schluessel);
        let auftrag = Auftrag {
            url,
            ziel: ziel.clone(),
            summe: summe.or_else(|| d.sha1.clone().map(Pruefsumme::Sha1)),
            groesse: d.groesse,
            gruendlich: true,
        };
        lader.alle(Schritt::Mods, vec![auftrag]).await?;
        Ok(Modpackdatei {
            herkunft: Some(herkunft),
            ..self.modpack_oeffnen(&ziel, v).await?
        })
    }

    /// Legt ein neues Profil an. Bis zum letzten Schritt liegt alles in einem Zwischenordner, deshalb
    /// hinterlassen Abbruch und Fehler nichts.
    pub async fn modpack_anlegen(
        &self,
        m: &Modpackdatei,
        w: &Packwahl,
        v: &Vorgang,
    ) -> Ergebnis<Angelegt> {
        let profile = &self.daten.ordner.profile;
        fs::create_dir_all(profile).map_err(|e| Kernfehler::datei(profile, e))?;
        // Reste mit diesem Anfang räumt `Daten::aufraeumen` weg.
        let bau = tempfile::Builder::new()
            .prefix(".neu-")
            .tempdir_in(profile)
            .map_err(|e| Kernfehler::datei(profile, e))?;
        let vorlaeufig = bau.path().join("profil");
        let wahl = Wahl {
            ohne: &w.ohne,
            zustimmung: w.zustimmung.as_ref(),
            kennung: Some(KENNUNG),
        };
        let eingebaut = self
            .dienste(v)?
            .importieren(&m.paket, &vorlaeufig, wahl)
            .await?;
        v.weiter()?;
        let vorschau = m.paket.vorschau();
        let name = w.name.as_ref().unwrap_or(&vorschau.name);
        let mut p = Profil::neu(name, &vorschau.minecraft, vorschau.lader);
        p.loader_version = vorschau.lader_version.clone();
        p.description = Some(vorschau.beschreibung.clone()).filter(|b| !b.trim().is_empty());
        p.modpack_info = m.herkunft.clone().map(herkunft);
        let daten = self.daten.clone();
        im_hintergrund(move || {
            let p = daten.anlegen(p, &eingebaut.inhalte, None)?;
            let ziel = daten.ordner.eigener(&p)?;
            if let Err(f) = einsetzen(&vorlaeufig, &ziel) {
                verwerfen(&daten, p.id);
                return Err(f.into());
            }
            let mut hand = eingebaut.hand;
            for h in &mut hand {
                if let Ok(rest) = h.ziel.strip_prefix(&vorlaeufig) {
                    h.ziel = ziel.join(rest);
                }
            }
            drop(bau);
            Ok(Angelegt { profil: p, hand })
        })
        .await
    }

    /// Stellt ein Modpack-Profil auf eine andere Version um. Eigene Mods, Welten und Einstellungen
    /// bleiben; ersetzte geänderte Dateien liegen danach in der gemeldeten Sicherung.
    pub async fn modpack_umstellen(
        &self,
        id: Uuid,
        m: &Modpackdatei,
        w: &Packwahl,
        v: &Vorgang,
    ) -> Ergebnis<(Vec<Handladung>, Option<PathBuf>)> {
        let mut o = self.profil_oeffnen(id, v).await?;
        let _sperre = self.besetzen(&o.profil)?;
        self.lesen(|d| d.sichern()).await?;
        let alt = o.inhalte.iter().find_map(|i| i.modpack_origin.clone());
        let wahl = Wahl {
            ohne: &w.ohne,
            zustimmung: w.zustimmung.as_ref(),
            kennung: Some(KENNUNG),
        };
        let eingebaut = o
            .dienste
            .umstellen(
                &m.paket,
                &o.spielordner,
                &mut o.inhalte,
                alt.as_deref().unwrap_or(KENNUNG),
                wahl,
            )
            .await?;
        let vorschau = m.paket.vorschau();
        let (minecraft, lader) = (vorschau.minecraft.clone(), vorschau.lader);
        let (version, info) = (
            vorschau.lader_version.clone(),
            m.herkunft.clone().map(herkunft),
        );
        self.lesen(move |d| {
            d.inhalte_aendern(id, |l| *l = eingebaut.inhalte)?;
            d.aendern(id, None, |p| {
                p.game_version = minecraft;
                p.loader = lader;
                p.loader_version = version;
                p.modpack_info = info;
            })
        })
        .await?;
        Ok((eingebaut.hand, eingebaut.sicherung))
    }

    /// Schreibt das Profil als `.salamipack` oder `.mrpack`. `auswahl` nennt Dateien und Ordner relativ
    /// zum Spielordner. `name` steht im Pack; leer heißt es wie das Profil. Liefert, was nicht hineinkonnte.
    #[allow(clippy::too_many_arguments)]
    pub async fn exportieren(
        &self,
        id: Uuid,
        format: Format,
        name: &str,
        version: &str,
        auswahl: &[String],
        ziel: &Path,
        melden: Packmelder,
        v: &Vorgang,
    ) -> Ergebnis<Vec<String>> {
        let o = self.profil_oeffnen(id, v).await?;
        let p = &o.profil;
        let mut lader_version = p.loader_version.clone();
        if let (Format::Mrpack, None, Some(w)) = (format, &lader_version, laderwunsch(p)) {
            let l = self.kern(v).lader_aufloesen(&p.game_version, &w).await?;
            lader_version = Some(l.version);
        }
        let e = Export {
            format,
            name: Some(name.trim())
                .filter(|n| !n.is_empty())
                .unwrap_or(&p.name),
            version,
            beschreibung: p.description.as_deref(),
            minecraft: &p.game_version,
            lader: p.loader,
            lader_version: lader_version.as_deref(),
            inhalte: &o.inhalte,
            spielordner: &o.spielordner,
            auswahl,
        };
        Ok(o.dienste.exportieren(&e, ziel, melden).await?)
    }

    /// Übernimmt eine Instanz aus einem anderen Launcher, gefunden mit [`salami_umzug::suchen`].
    pub async fn umziehen(
        &self,
        i: &Instanz,
        auswahl: &Auswahl,
        melder: salami_umzug::Melder,
        v: &Vorgang,
    ) -> Ergebnis<Import> {
        let dienste = self.dienste(v)?;
        Ok(
            salami_umzug::importieren(&self.daten, &dienste, i, auswahl, melder, &v.abbruch)
                .await?,
        )
    }
}

fn herkunft(source: Herkunft) -> Modpack {
    Modpack {
        source,
        file_hash: None,
        weitere: Default::default(),
    }
}

/// Virenscanner halten frische Dateien unter Windows kurz fest.
fn einsetzen(von: &Path, nach: &Path) -> salami_core::Ergebnis<()> {
    let fehler = |e| Kernfehler::datei(nach, e);
    fs::remove_dir(nach).map_err(fehler)?;
    for versuch in 1..7 {
        match fs::rename(von, nach) {
            Err(e) if e.kind() == ErrorKind::PermissionDenied => {
                std::thread::sleep(Duration::from_millis(100 << versuch));
            }
            r => return r.map_err(fehler),
        }
    }
    fs::rename(von, nach).map_err(fehler)
}

fn verwerfen(daten: &Daten, id: Uuid) {
    if let Ok(weg) = daten.loeschen(id) {
        let _ = daten.endgueltig_loeschen(&weg.name);
    }
}
