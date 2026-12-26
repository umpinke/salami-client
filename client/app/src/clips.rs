//! Wo die Clips liegen, womit aufgenommen wird und welche davon zur Handy-App dürfen

use crate::{im_hintergrund, App, Ergebnis};
use salami_clips::bibliothek::Bibliothek;
use salami_clips::protokoll::Auftrag;
use salami_clips::Einstellungen as Clipeinstellungen;
use salami_core::lauf::Lauf;
use salami_daten::einstellungen::Einstellungen;
use salami_dienste::clips::Clip;
use serde_json::{Map, Value};
use std::path::{Path, PathBuf};
use uuid::Uuid;

const FELD: &str = "clips";
const SPIEL: &str = "Minecraft";

pub fn einstellungen(e: &Einstellungen) -> Clipeinstellungen {
    Clipeinstellungen::lesen(e.weitere.get(FELD))
}

pub fn bibliothek(e: &Clipeinstellungen, wurzel: &Path) -> Bibliothek {
    let eigener = wurzel.join("clips");
    let gewaehlt = e.output_dir.clone().filter(|o| o.is_absolute());
    Bibliothek {
        weiterer: gewaehlt.is_some().then(|| eigener.clone()),
        ordner: gewaehlt.unwrap_or(eigener),
        angaben: wurzel.join("clip-meta"),
        papierkorb: wurzel.join("meta").join("trash"),
    }
}

/// `None`: ausgeschaltet
/// `einziger`: der Spieler, wenn es auf diesem Rechner nur einen gibt. Ältere Clips nennen keinen.
pub(crate) fn zur_app(
    e: &Einstellungen,
    wurzel: &Path,
    einziger: Option<Uuid>,
) -> Option<Vec<Clip>> {
    // Der Schalter für die Clips steht unter dem für den ganzen Abgleich und ist ohne ihn nicht zu sehen.
    if !e.salami_app_sync || !e.salami_app_clips || !salami_clips::verfuegbar() {
        return None;
    }
    let l = bibliothek(&einstellungen(e), wurzel).eigene();
    let l = l.unwrap_or_default().into_iter();
    Some(
        l.map(|(pfad, c)| Clip {
            pfad,
            spieler: match &c.spieler {
                Some(s) => s.parse().ok(),
                None => einziger,
            },
            spiel: c.spiel,
            zeit: c.zeit as i64,
        })
        .collect(),
    )
}

/// `None`: Clips sind aus, oder das Spiel hat noch keinen Prozess.
fn auftrag(
    e: &Clipeinstellungen,
    wurzel: &Path,
    lauf: &Lauf,
    spieler: Option<Uuid>,
) -> Option<Auftrag> {
    let spiel = lauf.spiel.as_ref().filter(|_| e.enabled && lauf.laeuft())?;
    let b = bibliothek(e, wurzel);
    Some(Auftrag {
        pid: spiel.pid,
        // Unter Linux steht hier etwas anderes; dort wird nur mit der künstlichen Quelle aufgenommen.
        gestartet: spiel.start.parse().unwrap_or(0),
        bild: e.bildwerte(),
        kodierer: e.encoder.clone(),
        spielton: e.capture_audio,
        spiel_laut: e.game_volume,
        mikrofon: e.capture_microphone,
        mikrofon_geraet: e.microphone_device_id.clone(),
        mikrofon_laut: e.microphone_volume,
        vorher: e.pre_roll_seconds,
        nachher: e.post_roll_seconds,
        taste_speichern: e.hotkey_save.map(|t| t.to_string()),
        taste_umschalten: e.hotkey_toggle.map(|t| t.to_string()),
        ordner: b.ordner,
        angaben: b.angaben,
        spiel: SPIEL.into(),
        spieler: spieler.map(|s| s.to_string()),
        pause: false,
    })
}

impl App {
    pub async fn clips(&self) -> Ergebnis<(Bibliothek, Clipeinstellungen)> {
        let (datei, wurzel) = (self.einstellungen.clone(), self.clipwurzel());
        im_hintergrund(move || {
            let e = einstellungen(&datei.laden()?.werte);
            Ok((bibliothek(&e, &wurzel), e))
        })
        .await
    }

    fn clipwurzel(&self) -> PathBuf {
        self.daten.ordner.wurzel.clone()
    }

    pub async fn clip_einstellungen_aendern(
        &self,
        neu: Map<String, Value>,
    ) -> Ergebnis<Clipeinstellungen> {
        self.clipfeld(move |alt| {
            salami_clips::einstellungen::aendern(alt, &neu)
                .map_err(|feld| salami_core::Fehler::Eingabe { grund: feld.into() }.into())
        })
        .await
    }

    /// `ordner` muss aus dem Dialog des Systems kommen. `None`: wieder der eigene des Launchers
    pub async fn clip_ordner_setzen(&self, ordner: Option<PathBuf>) -> Ergebnis<Clipeinstellungen> {
        self.clipfeld(move |alt| {
            let mut m = alt.and_then(Value::as_object).cloned().unwrap_or_default();
            match &ordner {
                Some(o) => m.insert("output_dir".into(), o.to_string_lossy().into()),
                None => m.remove("output_dir"),
            };
            Ok(Value::Object(m))
        })
        .await
    }

    async fn clipfeld(
        &self,
        aendern: impl Fn(Option<&Value>) -> Ergebnis<Value> + Send + 'static,
    ) -> Ergebnis<Clipeinstellungen> {
        let datei = self.einstellungen.clone();
        im_hintergrund(move || {
            aendern(datei.laden()?.werte.weitere.get(FELD))?;
            // Noch einmal auf dem Stand unter der Sperre rechnen; sonst ginge eine gleichzeitige Änderung verloren.
            let werte = datei.aendern(None, |e| {
                if let Ok(v) = aendern(e.weitere.get(FELD)) {
                    e.weitere.insert(FELD.into(), v);
                }
            })?;
            Ok(einstellungen(&werte))
        })
        .await
    }

    /// Was jetzt aufgenommen werden soll: das zuerst gestartete Spiel, wenn Clips an sind
    pub async fn clip_auftrag(&self) -> Ergebnis<Option<Auftrag>> {
        let (datei, wurzel) = (self.einstellungen.clone(), self.clipwurzel());
        let mut laufende = self.laufende();
        laufende.sort_by_key(|l| l.begonnen);
        let laeufe = self.kern.ordner.laeufe();
        im_hintergrund(move || {
            let e = einstellungen(&datei.laden()?.werte);
            Ok(laufende.iter().find_map(|l| {
                let spieler = crate::salami::spieler(&laeufe.join(&l.id));
                auftrag(&e, &wurzel, l, spieler)
            }))
        })
        .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use salami_core::system::Prozessmarke;
    use serde_json::json;

    fn mit(clips: Value) -> Clipeinstellungen {
        let mut e = Einstellungen::default();
        e.weitere.insert(FELD.into(), clips);
        einstellungen(&e)
    }

    fn lauf(spiel: Option<Prozessmarke>) -> Lauf {
        Lauf {
            id: "a".into(),
            profil: "p".into(),
            minecraft: "26.3".into(),
            lader: None,
            spielordner: "/x".into(),
            begonnen: 1,
            spiel,
            begleiter: None,
            ende: None,
        }
    }

    #[test]
    fn nur_eingeschaltet_und_nur_das_spiel() {
        let w = Path::new("/w");
        // Dieser Prozess lebt bestimmt.
        let marke = Prozessmarke::von(std::process::id());
        assert_eq!(
            auftrag(&mit(json!({})), w, &lauf(marke.clone()), None),
            None
        );
        let an = mit(json!({"enabled": true}));
        assert_eq!(auftrag(&an, w, &lauf(None), None), None);
        let a = auftrag(&an, w, &lauf(marke), Some(Uuid::from_u128(7))).unwrap();
        assert_eq!(a.spieler, Some(Uuid::from_u128(7).to_string()));
        assert_eq!(a.pid, std::process::id());
        assert!(a.spielton && !a.mikrofon);
        assert_eq!(a.ordner, w.join("clips"));
        assert_eq!(a.taste_speichern.as_deref(), Some("F8"));
    }

    #[test]
    fn ordner_und_abgleich() {
        let t = tempfile::tempdir().unwrap();
        let w = t.path();
        let gewaehlt = w.join("wo anders");
        let b = bibliothek(&mit(json!({"output_dir": gewaehlt})), w);
        assert_eq!((b.ordner, b.weiterer), (gewaehlt, Some(w.join("clips"))));
        assert_eq!(
            bibliothek(&mit(json!({"output_dir": "x"})), w).ordner,
            w.join("clips")
        );
        // Ohne Angaben daneben ist es ein fremdes Video.
        for (o, n) in [
            ("clips", "a.mp4"),
            ("clips", "fremd.mp4"),
            ("clip-meta", "a.salami.json"),
        ] {
            std::fs::create_dir_all(w.join(o)).unwrap();
            std::fs::write(w.join(o).join(n), "{}").unwrap();
        }
        let l = bibliothek(&mit(json!({})), w).eigene().unwrap();
        assert_eq!(l.len(), 1);
        assert_eq!(l[0].1.name, "a");
        let aus = Einstellungen {
            salami_app_clips: false,
            ..Default::default()
        };
        assert_eq!(zur_app(&aus, w, None), None);
        let ganz_aus = Einstellungen {
            salami_app_sync: false,
            salami_app_clips: true,
            ..Default::default()
        };
        assert_eq!(zur_app(&ganz_aus, w, None), None);
    }
}
