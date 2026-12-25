use crate::argumente::{bauen, welt_direkt_moeglich, Direktstart, Spieloptionen};
use crate::begleiter::{self, Begleitauftrag};
use crate::datei::{self, im_hintergrund, sha1_hex};
use crate::installieren::{Installation, Installationswunsch};
use crate::lauf::Lauf;
use crate::{mods, Ereignis, Ergebnis, Fehler, Hinweis, Kern, Konto, Schritt};
use std::fs::{self, File};
use std::path::{Path, PathBuf};

const LAEUFE_BEHALTEN: usize = 20;

#[derive(Clone, Debug)]
pub struct Startauftrag {
    /// Kennung des Profils; je Profil läuft höchstens ein Spiel.
    pub profil: String,
    pub spielordner: PathBuf,
    pub optionen: Spieloptionen,
    pub konto: Konto,
    /// Mods, die zusätzlich zum Ordner `mods` geladen werden (nur mit Modlader).
    pub mods: Vec<PathBuf>,
    /// Hierher kommen Mods, die der Launcher früher selbst nach `mods` gelegt hat und nicht mehr braucht.
    pub papierkorb: PathBuf,
    pub umgebung: Vec<(String, String)>,
    /// Ordner auf dem Rechner für alles, worin kurz das Token steht. Nur vom Stick aus: Dort soll es nie landen.
    pub geheimordner: Option<PathBuf>,
    /// Programm, das den Begleiter enthält; normalerweise das laufende selbst.
    pub begleiter: Option<PathBuf>,
}

/// Hält das Profil während Installation und Start besetzt, auch gegen ein zweites Programm.
pub struct Startsperre(#[allow(dead_code)] File);

impl Kern {
    /// Vor dem Installieren holen, damit ein zweiter Klick sofort eine klare Antwort bekommt.
    pub fn sperren(&self, profil: &str) -> Ergebnis<Startsperre> {
        let ordner = self.ordner.laeufe();
        fs::create_dir_all(&ordner).map_err(|e| Fehler::datei(&ordner, e))?;
        let pfad = ordner.join(format!(".start-{}", &sha1_hex(profil.as_bytes())[..16]));
        let datei = File::create(&pfad).map_err(|e| Fehler::datei(&pfad, e))?;
        let besetzt =
            datei.try_lock().is_err() || self.laufende().iter().any(|l| l.profil == profil);
        if besetzt {
            return Err(Fehler::LaeuftSchon {
                profil: profil.into(),
            });
        }
        Ok(Startsperre(datei))
    }

    /// Installiert, was fehlt, und startet.
    pub async fn installieren_und_starten(
        &self,
        wunsch: &Installationswunsch,
        auftrag: Startauftrag,
    ) -> Ergebnis<Lauf> {
        auftrag.konto.pruefen()?;
        let sperre = self.sperren(&auftrag.profil)?;
        let installation = self.installieren(wunsch).await?;
        self.starten(&installation, auftrag, sperre).await
    }

    /// Startet eine fertige Installation. Das Spiel läuft ohne den Launcher weiter.
    pub async fn starten(
        &self,
        i: &Installation,
        a: Startauftrag,
        sperre: Startsperre,
    ) -> Ergebnis<Lauf> {
        self.melden(Ereignis::Schritt {
            schritt: Schritt::Start,
        });
        a.konto.pruefen()?;
        if a.konto.abgelaufen() {
            self.melden(Ereignis::Hinweis {
                hinweis: Hinweis::KontoOffline,
            });
        }
        if !a.spielordner.is_absolute() {
            return Err(Fehler::Eingabe {
                grund: a.spielordner.display().to_string().into(),
            });
        }
        if matches!(a.optionen.direkt, Some(Direktstart::Welt(_))) && !welt_direkt_moeglich(i) {
            self.melden(Ereignis::Hinweis {
                hinweis: Hinweis::WeltstartNichtMoeglich,
            });
        }
        let jetzt = chrono::Local::now();
        let begonnen = jetzt.timestamp_millis();
        let kurz = &sha1_hex(format!("{}{begonnen}", a.profil).as_bytes())[..6];
        let id = format!("{}-{kurz}", jetzt.format("%Y%m%d-%H%M%S"));
        let laufordner = self.ordner.laeufe().join(&id);
        for o in [&laufordner, &a.spielordner] {
            fs::create_dir_all(o).map_err(|e| Fehler::datei(o, e))?;
        }

        let assets = self.ordner.assets();
        if let Some(alt) = i.assets.clone() {
            let (wurzel, spiel) = (assets.clone(), a.spielordner.clone());
            im_hintergrund(move || alt.alt_bereitstellen(&wurzel, &spiel)).await?;
        }
        if let Some(m) = a.mods.iter().find(|m| !m.is_file()) {
            return Err(Fehler::datei(m, "fehlt"));
        }
        let ueber_liste = i.lader.as_ref().is_none_or(|l| l.art.mit_modliste());
        let (spiel, korb) = (a.spielordner.clone(), a.papierkorb.clone());
        // Auch ohne Forge aufrufen: nach einem Wechsel des Laders liegen dort noch alte Mods.
        let ablegen = if ueber_liste { vec![] } else { a.mods.clone() };
        for hinweis in im_hintergrund(move || mods::ablegen(&spiel, &ablegen, &korb)).await? {
            self.melden(Ereignis::Hinweis { hinweis });
        }
        let mut modliste = None;
        if i.lader.is_some() && ueber_liste && !a.mods.is_empty() {
            let mut text = String::new();
            for m in &a.mods {
                text += &format!("{}\n", m.display());
            }
            let pfad = laufordner.join("mods.txt");
            datei::schreiben(&pfad, text.as_bytes())?;
            modliste = Some(pfad);
        }

        // Alte Fassungen schreiben das Token selbst ins Protokoll. Der Begleiter schwärzt es erst nach dem Spiel.
        let ohne_token = match &i.protokoll {
            Some(p) if a.geheimordner.is_some() => Some(Installation {
                protokoll: Some(protokoll_ohne_token(p, &laufordner)?),
                ..i.clone()
            }),
            _ => None,
        };
        let i = ohne_token.as_ref().unwrap_or(i);
        let mut befehl = bauen(
            i,
            &a.optionen,
            &a.konto,
            &a.spielordner,
            &assets,
            modliste.as_deref(),
        )?;
        // Absturzberichte von Java enthalten den Befehl samt Token; hier kann der Begleiter sie schwärzen.
        let geheimordner = a.geheimordner.map(|o| o.join(format!("salami-{id}")));
        let absturz = geheimordner.as_ref().unwrap_or(&laufordner);
        let absturz = absturz.join("hs_err_%p.log");
        befehl
            .jvm
            .push(format!("-XX:ErrorFile={}", absturz.display()));
        let argumente = befehl.alle();
        // Java liest die Datei in der Kodierung des Systems. Unter Windows deshalb nur mit reinem ASCII.
        let ueber_datei =
            i.java.haupt >= 9 && (cfg!(not(windows)) || argumente.iter().all(|a| a.is_ascii()));
        let auftrag = Begleitauftrag {
            programm: i.java.programm.clone(),
            huelle: a.optionen.huelle,
            danach: a.optionen.danach,
            argumente,
            ueber_datei,
            umgebung: a.umgebung,
            geheim: vec![a.konto.token().zeigen().to_owned()],
            lauf: Lauf {
                id,
                profil: a.profil,
                minecraft: i.minecraft.clone(),
                lader: i.lader.clone(),
                spielordner: a.spielordner,
                begonnen,
                spiel: None,
                begleiter: None,
                ende: None,
            },
            laufordner: laufordner.clone(),
            geheimordner,
        };
        if self.lader.abbruch.is_cancelled() {
            let _ = fs::remove_dir_all(&laufordner);
            return Err(Fehler::Abgebrochen);
        }
        let programm = a.begleiter;
        let r = im_hintergrund(move || begleiter::starten(programm.as_deref(), &auftrag)).await;
        if r.is_err() {
            let _ = fs::remove_dir_all(&laufordner);
        }
        drop(sperre);
        self.laeufe_aufraeumen(LAEUFE_BEHALTEN);
        r
    }
}

/// Kopie der Protokoll-Einstellungen mit einem Filter gegen „Session ID is …“; liefert das neue Argument.
fn protokoll_ohne_token(argument: &str, laufordner: &Path) -> Ergebnis<String> {
    const FILTER: &str =
        r#"<RegexFilter regex="(?s).*Session ID is.*" onMatch="DENY" onMismatch="NEUTRAL"/>"#;
    let Some((name, pfad)) = argument.split_once('=') else {
        return Ok(argument.into());
    };
    let xml = fs::read_to_string(pfad).map_err(|e| Fehler::datei(Path::new(pfad), e))?;
    let kopf = xml
        .find("<Configuration")
        .and_then(|a| Some(a + xml[a..].find('>')? + 1));
    let Some(kopf) = kopf else {
        return Ok(argument.into());
    };
    let ziel = laufordner.join("protokoll.xml");
    let neu = format!("{}{FILTER}{}", &xml[..kopf], &xml[kopf..]);
    datei::schreiben(&ziel, neu.as_bytes())?;
    Ok(format!("{name}={}", ziel.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn protokoll_filtert_das_token() {
        let o = tempfile::tempdir().unwrap();
        let xml = o.path().join("c.xml");
        fs::write(&xml, "<?xml version=\"1.0\"?>\n<Configuration status=\"WARN\">\n<Appenders/></Configuration>").unwrap();
        let a = format!("-Dlog4j.configurationFile={}", xml.display());
        let neu = protokoll_ohne_token(&a, o.path()).unwrap();
        let ziel = neu.strip_prefix("-Dlog4j.configurationFile=").unwrap();
        let text = fs::read_to_string(ziel).unwrap();
        assert!(text.contains("\"WARN\"><RegexFilter ") && text.ends_with("</Configuration>"));
        assert_eq!(protokoll_ohne_token("-Dx", o.path()).unwrap(), "-Dx");
    }
}
