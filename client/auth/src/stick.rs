//! Das Passwort eines Sticks: prüfen, ändern, zurücksetzen. Betrifft alle Dateien, die damit verschlossen sind,
//! auch die des alten Launchers.

use crate::ablage;
use crate::fehler::{Ergebnis, Fehler};
use crate::geheim::{zufall, Geheim};
use crate::schutz::{ableiten, Huelle, Passwortschutz, Schutz, RUNDEN};
use crate::uebernahme::{stick_oeffnen, AlteHuelle, STICK};
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use zeroize::Zeroizing;

/// So lang muss ein neues Passwort sein. Beim Öffnen gilt jedes.
pub const PASSWORT_MIN: usize = 8;
/// Die ersten beiden enthalten Konten; an ihnen wird das Passwort zuerst geprüft.
const DATEIEN: [&str; 5] = [
    "konten.json",
    "accounts.json",
    "salami_dienste/sitzungen.json",
    "salami_app.json",
    "salami_friends/friends_session.key",
];
const WECHSEL: &str = "passwort-wechsel.json";
const NEU: &str = "passwort-neu";

/// Für einen Stick, der noch kein Passwort hat: Es lässt sich nichts speichern, also auch nichts unverschlüsselt.
pub struct OhnePasswort;

impl Schutz for OhnePasswort {
    fn verschliessen(&self, _: &[u8]) -> Ergebnis<Huelle> {
        Err(Fehler::PasswortNoetig)
    }
    fn oeffnen(&self, _: &Huelle) -> Ergebnis<Zeroizing<Vec<u8>>> {
        Err(Fehler::PasswortNoetig)
    }
}

/// Gilt nur, bis der Launcher sich schließt. Was von vorher noch läuft, schriebe sonst nach einem Wechsel mit dem
/// alten Passwort weiter.
pub struct Befristet {
    pub innen: Box<dyn Schutz>,
    pub gilt: Arc<AtomicBool>,
}

impl Befristet {
    fn innen(&self) -> Ergebnis<&dyn Schutz> {
        match self.gilt.load(Ordering::SeqCst) {
            true => Ok(&*self.innen),
            false => Err(Fehler::PasswortNoetig),
        }
    }
}

impl Schutz for Befristet {
    fn verschliessen(&self, klartext: &[u8]) -> Ergebnis<Huelle> {
        self.innen()?.verschliessen(klartext)
    }
    fn oeffnen(&self, huelle: &Huelle) -> Ergebnis<Zeroizing<Vec<u8>>> {
        self.innen()?.oeffnen(huelle)
    }
}

enum Verschlossen {
    /// `true`: die Kontodatei mit ihrem Rahmen
    Neu(Huelle, bool),
    Alt(AlteHuelle),
}

/// `None`: gibt es nicht oder ist nicht mit einem Passwort verschlossen.
fn verschlossen(pfad: &Path) -> Ergebnis<Option<Verschlossen>> {
    let Some(bytes) = ablage::lesen(pfad)? else {
        return Ok(None);
    };
    let Ok(v) = serde_json::from_slice::<Value>(&bytes) else {
        return Ok(None);
    };
    if v["format"] == STICK {
        return Ok(serde_json::from_value(v).ok().map(Verschlossen::Alt));
    }
    let rahmen = v.get("huelle").is_some();
    let huelle = if rahmen { v["huelle"].clone() } else { v };
    let huelle = serde_json::from_value::<Huelle>(huelle).ok();
    Ok(huelle
        .filter(|h| h.art == crate::schutz::PASSWORT)
        .map(|h| Verschlossen::Neu(h, rahmen)))
}

fn alle(wurzel: &Path) -> Ergebnis<Vec<(&'static str, Verschlossen)>> {
    let mut raus = vec![];
    for d in DATEIEN {
        if let Some(v) = verschlossen(&wurzel.join(d))? {
            raus.push((d, v));
        }
    }
    Ok(raus)
}

fn neben(pfad: &Path) -> PathBuf {
    let mut name = pfad.file_name().unwrap_or_default().to_owned();
    name.push(format!(".{NEU}"));
    pfad.with_file_name(name)
}

/// Braucht dieser Stick ein Passwort? Führt vorher einen unterbrochenen Wechsel zu Ende. Läuft gerade einer, wartet
/// der Aufruf auf dessen Ende.
pub fn gesperrt(wurzel: &Path) -> Ergebnis<bool> {
    let angefangen = |d: &&str| neben(&wurzel.join(d)).exists();
    if wurzel.join(WECHSEL).exists() || DATEIEN.iter().any(angefangen) {
        // Ohne Sperre, etwa bei Schreibschutz, bleibt es beim Lesen.
        if let Ok(_sperre) = sperren(wurzel) {
            abschliessen(wurzel)?;
        }
    }
    Ok(!alle(wurzel)?.is_empty())
}

/// Dieselbe Sperre wie bei der Kontenverwaltung
fn sperren(wurzel: &Path) -> Ergebnis<fs::File> {
    ablage::dateisperre(&wurzel.join("konten.sperre"))
}

/// Wie [`gesperrt`], liest aber nur: Beim bloßen Ansehen könnte gerade jemand das Passwort wechseln.
pub fn hat_passwort(wurzel: &Path) -> Ergebnis<bool> {
    Ok(!alle(wurzel)?.is_empty())
}

/// [`Fehler::PasswortFalsch`] ändert nie etwas.
pub fn pruefen(wurzel: &Path, passwort: &Geheim) -> Ergebnis<()> {
    match alle(wurzel)?.into_iter().next() {
        Some((_, v)) => oeffnen(&v, passwort, &Passwortschutz::neu(passwort.clone())?).map(|_| ()),
        None => Ok(()),
    }
}

fn oeffnen(
    v: &Verschlossen,
    passwort: &Geheim,
    schutz: &Passwortschutz,
) -> Ergebnis<Zeroizing<Vec<u8>>> {
    match v {
        Verschlossen::Neu(h, _) => schutz.oeffnen(h),
        Verschlossen::Alt(h) => stick_oeffnen(h, passwort),
    }
}

pub fn laenge_pruefen(passwort: &Geheim) -> Ergebnis<()> {
    match passwort.offenlegen().chars().count() {
        n if n < PASSWORT_MIN => Err(Fehler::PasswortKurz),
        _ => Ok(()),
    }
}

/// Verschlüsselt alles neu. Bricht der Strom weg, gilt danach ganz das alte oder ganz das neue Passwort.
/// Nur aufrufen, wenn niemand sonst die Konten benutzt.
pub fn wechseln(wurzel: &Path, alt: &Geheim, neu: &Geheim) -> Ergebnis<()> {
    laenge_pruefen(neu)?;
    let _sperre = sperren(wurzel)?;
    abschliessen(wurzel)?;
    let (schutz_alt, schutz_neu) = (
        Passwortschutz::neu(alt.clone())?,
        Passwortschutz::neu(neu.clone())?,
    );
    let dateien = alle(wurzel)?;
    let mut fertig = vec![];
    let mut schreiben = || -> Ergebnis<()> {
        for (i, (name, v)) in dateien.iter().enumerate() {
            let klar = match oeffnen(v, alt, &schutz_alt) {
                Ok(k) => k,
                // An der ersten Datei zeigt sich ein falsches Passwort. Eine spätere, die sich als einzige nicht
                // öffnen lässt, ist beschädigt oder hat ein älteres; sie bleibt, wie sie ist.
                Err(Fehler::PasswortFalsch | Fehler::KontodateiKaputt) if i > 0 => continue,
                Err(f) => return Err(f),
            };
            let inhalt = match v {
                Verschlossen::Neu(_, rahmen) => {
                    let h = schutz_neu.verschliessen(&klar)?;
                    match rahmen {
                        true => json!({"format": crate::konten::FORMAT, "huelle": h}),
                        false => json!(h),
                    }
                }
                Verschlossen::Alt(_) => alt_verschliessen(neu, &klar),
            };
            let bytes = serde_json::to_vec_pretty(&inhalt).expect("feste Felder");
            let pfad = neben(&wurzel.join(name));
            fertig.push(*name);
            ablage::schreiben(&pfad, &bytes)?;
        }
        let liste = serde_json::to_vec(&fertig).expect("nur Texte");
        ablage::schreiben(&wurzel.join(WECHSEL), &liste)
    };
    let geschrieben = schreiben();
    // Räumt nach einem Fehler auch die halbfertigen weg.
    abschliessen(wurzel)?;
    geschrieben
}

/// Erst wenn der Merkzettel steht, gilt das neue Passwort. Ohne ihn sind die neuen Dateien nur Reste.
/// Nur unter der Sperre aufrufen: Die Dateien eines laufenden Wechsels sehen genauso aus.
fn abschliessen(wurzel: &Path) -> Ergebnis<()> {
    let zettel = wurzel.join(WECHSEL);
    let fertig: Option<Vec<String>> =
        ablage::lesen(&zettel)?.and_then(|b| serde_json::from_slice(&b).ok());
    for d in DATEIEN {
        let (pfad, neu) = (wurzel.join(d), neben(&wurzel.join(d)));
        if !neu.exists() {
            continue;
        }
        let ergebnis = match &fertig {
            Some(l) if l.iter().any(|n| n == d) => fs::rename(&neu, &pfad),
            _ => fs::remove_file(&neu),
        };
        ergebnis.map_err(|e| Fehler::Datei {
            pfad,
            art: e.kind(),
        })?;
    }
    if fertig.is_some() {
        // Der Zettel darf erst weg, wenn das Umbenennen wirklich auf dem Datenträger steht.
        #[cfg(unix)]
        for o in ["", "salami_dienste", "salami_friends"].map(|o| wurzel.join(o)) {
            let _ = fs::File::open(o).and_then(|o| o.sync_all());
        }
        fs::remove_file(&zettel).map_err(|e| Fehler::Datei {
            pfad: zettel,
            art: e.kind(),
        })?;
    }
    Ok(())
}

/// Das Passwort ist vergessen: legt alles beiseite, was damit verschlossen ist. Gelöscht wird nichts.
pub fn zuruecksetzen(wurzel: &Path) -> Ergebnis<usize> {
    let _sperre = sperren(wurzel)?;
    abschliessen(wurzel)?;
    let dateien = alle(wurzel)?;
    for (name, _) in &dateien {
        ablage::beiseitelegen(&wurzel.join(name))?;
    }
    Ok(dateien.len())
}

/// Dieselbe Form wie beim alten Launcher, damit auch er den Stick mit dem neuen Passwort öffnet.
fn alt_verschliessen(passwort: &Geheim, klar: &[u8]) -> Value {
    let salz = zufall::<16>();
    let schluessel = ableiten(passwort, &salz, RUNDEN);
    let h = crate::schutz::ohne_art_verschliessen(&schluessel, klar);
    json!({
        "format": STICK, "rounds": RUNDEN, "salt": STANDARD.encode(salz),
        "nonce": h.nonce, "data": h.daten,
    })
}
