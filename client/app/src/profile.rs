//! Profilaktionen, die nur ohne laufendes Spiel gehen. Alles andere läuft über [`App::lesen`].

use crate::start::laderwunsch;
use crate::{im_hintergrund, App, Ergebnis, Vorgang};
use salami_core::installieren::Installationswunsch;
use salami_core::manifest::JavaAngabe;
use salami_core::{Abbruch, Fehler as Kernfehler};
use salami_daten::modell::Profil;
use salami_daten::papierkorb::Geloeschtes;
use salami_daten::sicherung::Wiederhergestellt;
use salami_daten::Bestaetigung;
use std::fs;
use std::path::Path;
use uuid::Uuid;

impl App {
    /// Ändert ein Profil. Ein anderer Spielordner geht nur ohne laufendes Spiel. Für Version und Modlader
    /// gibt es [`App::wechsel_pruefen`].
    pub async fn profil_aendern(
        &self,
        id: Uuid,
        bestaetigung: Option<Bestaetigung>,
        aenderung: impl Fn(&mut Profil) + Send + 'static,
    ) -> Ergebnis<Profil> {
        let app = self.clone();
        im_hintergrund(move || {
            let alt = app.daten.profil(id)?;
            let mut neu = alt.clone();
            aenderung(&mut neu);
            let _sperre = match neu.game_folder != alt.game_folder {
                true => Some(app.besetzen(&alt)?),
                false => None,
            };
            Ok(app.daten.aendern(id, bestaetigung.as_ref(), aenderung)?)
        })
        .await
    }

    /// Legt das Profil in den Papierkorb.
    pub async fn loeschen(&self, id: Uuid) -> Ergebnis<Geloeschtes> {
        let app = self.clone();
        im_hintergrund(move || {
            let _sperre = app.besetzen(&app.daten.profil(id)?)?;
            Ok(app.daten.loeschen(id)?)
        })
        .await
    }

    /// Prüft Spieldateien, Java und Mods gründlich und holt Kaputtes neu. Welten, Einstellungen und
    /// eigene Mods bleiben.
    pub async fn reparieren(&self, id: Uuid, v: &Vorgang) -> Ergebnis<()> {
        let mut o = self.profil_oeffnen(id, v).await?;
        let _sperre = self.besetzen(&o.profil)?;
        self.lesen(move |d| d.reparieren(id)).await?;
        self.kern(v)
            .installieren(&Installationswunsch {
                minecraft: o.profil.game_version.clone(),
                lader: laderwunsch(&o.profil),
                java: None,
                gruendlich: true,
            })
            .await?;
        let hand = o.dienste.besorgen(&mut o.inhalte, &o.spielordner).await?;
        if !hand.is_empty() {
            return Err(crate::Fehler::VonHand(hand));
        }
        Ok(())
    }

    /// Löst einen gemeinsamen Ordner; mit `behalten` bekommt das Profil eine eigene Kopie.
    pub async fn gemeinsam_loesen(
        &self,
        id: Uuid,
        gemeinsam: String,
        behalten: bool,
        abbruch: Abbruch,
    ) -> Ergebnis<()> {
        let app = self.clone();
        im_hintergrund(move || {
            let _sperre = app.besetzen(&app.daten.profil(id)?)?;
            Ok(app.daten.loesen(id, &gemeinsam, behalten, &abbruch)?)
        })
        .await
    }

    /// Setzt alle Profildaten auf den Stand einer Sicherung.
    pub async fn sicherung_wiederherstellen(&self, name: String) -> Ergebnis<Wiederhergestellt> {
        let app = self.clone();
        im_hintergrund(move || {
            app.nichts_laeuft()?;
            Ok(app.daten.sicherung_wiederherstellen(&name)?)
        })
        .await
    }

    /// Bringt die Java-Fassungen von Mojang auf den neuesten Stand. Scheitert eine, bleibt ihre alte.
    pub async fn java_aktualisieren(&self, v: &Vorgang) -> Ergebnis<()> {
        let _allein = self.java.write().await;
        self.nichts_laeuft()?;
        let ort = self.kern.ordner.java();
        let Ok(eintraege) = fs::read_dir(&ort) else {
            return Ok(());
        };
        // Unveränderte Dateien kopiert der Lader aus der alten Fassung statt sie neu zu laden.
        let ablage = self.kern.ordner.meta.join(".java-alt");
        let mut kern = self.kern(v);
        kern.lader.vorlage = Some(ablage.clone());
        for e in eintraege.flatten() {
            let ordner = e.path();
            let name = e.file_name().to_string_lossy().into_owned();
            let Some((angabe, haupt)) = java_angabe(&name, &ordner) else {
                continue;
            };
            let alt = ablage.join("java").join(&name);
            let _ = fs::remove_dir_all(&alt);
            let bewegen = |von: &Path, nach: &Path| {
                let oben = nach.parent().unwrap_or(nach);
                fs::create_dir_all(oben)
                    .and_then(|()| fs::rename(von, nach))
                    .map_err(|e| Kernfehler::datei(von, e))
            };
            bewegen(&ordner, &alt)?;
            let geladen = kern
                .java(
                    Some(&JavaAngabe {
                        component: angabe,
                        major_version: haupt,
                    }),
                    None,
                )
                .await;
            // Ausweichquellen landen woanders; dann bleibt die alte Fassung ebenfalls.
            if geladen.is_err() || !ordner.join(".fertig").exists() {
                let _ = fs::remove_dir_all(&ordner);
                bewegen(&alt, &ordner)?;
            }
            geladen?;
        }
        let _ = fs::remove_dir_all(&ablage);
        Ok(())
    }
}

/// `mojang-java-runtime-delta-linux` → Name bei Mojang und Hauptversion aus `release`.
fn java_angabe(name: &str, ordner: &Path) -> Option<(String, u32)> {
    let rest = name.strip_prefix("mojang-")?;

    let teil = [
        "-linux",
        "-linux-i386",
        "-mac-os",
        "-mac-os-arm64",
        "-windows-arm64",
        "-windows-x64",
        "-windows-x86",
    ]
    .iter()
    .find_map(|p| rest.strip_suffix(p))?;
    ordner.join(".fertig").exists().then_some(())?;
    let mac = ordner.join("jre.bundle/Contents/Home/release");
    let text = fs::read_to_string(ordner.join("release")).or_else(|_| fs::read_to_string(mac));
    let text = text.ok()?;
    let version = text
        .lines()
        .find_map(|z| z.strip_prefix("JAVA_VERSION=\""))?;
    let version = version.strip_prefix("1.").unwrap_or(version);
    let ziffern = version.split(|c: char| !c.is_ascii_digit()).next()?;
    Some((teil.into(), ziffern.parse().ok()?))
}
