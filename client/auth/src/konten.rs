//! Kontenverwaltung: mehrere Konten, eins aktiv, stilles Erneuern.

use crate::ablage;
use crate::anmeldung::{anmelden, Angemeldet, Anmeldeauftrag};
use crate::fehler::{Ergebnis, Fehler};
use crate::geheim::{in_datei, Geheim};
use crate::jetzt;
use crate::kette::{Einstellungen, Kette};
use crate::netz::Abbruch;
use crate::schutz::{Huelle, Schutz};
use crate::uebernahme::{self, AlteQuelle};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use uuid::Uuid;
use zeroize::Zeroizing;

pub(crate) const FORMAT: &str = "salami-konten-v2";

/// Was die Oberfläche von einem Konto sieht.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct KontoAnsicht {
    pub id: Uuid,
    pub name: String,
    pub aktiv: bool,
    /// Ablauf des Minecraft-Tokens in Unix-Sekunden, 0 ohne Token.
    pub ablauf: i64,
}

/// Alles für den Spielstart. Bewusst nicht serialisierbar, damit es nicht in der Oberfläche landet.
#[derive(Clone, Debug)]
pub struct Startdaten {
    pub id: Uuid,
    pub name: String,
    pub token: Geheim,
    pub ablauf: i64,
    /// Nicht frisch bestätigt: warum das Erneuern nicht ging. Das Token kann abgelaufen sein, dann
    /// gehen Einzelspieler und Offline-Welten, aber keine Online-Server.
    pub hinweis: Option<Fehler>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct Konto {
    id: Uuid,
    name: String,
    #[serde(default)]
    aktiv: bool,
    #[serde(default, with = "in_datei")]
    minecraft: Option<Geheim>,
    #[serde(default)]
    ablauf: i64,
    #[serde(default, with = "in_datei")]
    erneuerung: Option<Geheim>,
    /// Client-ID, zu der das Erneuerungs-Token gehört.
    #[serde(default)]
    kennung: String,
}

impl Konto {
    fn ansicht(&self) -> KontoAnsicht {
        KontoAnsicht {
            id: self.id,
            name: self.name.clone(),
            aktiv: self.aktiv,
            ablauf: self.ablauf,
        }
    }
    fn restzeit(&self) -> i64 {
        match self.minecraft {
            Some(_) => self.ablauf - jetzt(),
            None => 0,
        }
    }
    fn startdaten(&self, hinweis: Option<Fehler>) -> Ergebnis<Startdaten> {
        Ok(Startdaten {
            id: self.id,
            name: self.name.clone(),
            token: self.minecraft.clone().ok_or(Fehler::NeuanmeldungNoetig)?,
            ablauf: self.ablauf,
            hinweis,
        })
    }
}

#[derive(Default, Serialize, Deserialize)]
struct Bestand {
    konten: Vec<Konto>,
    #[serde(default)]
    uebernahme_erledigt: bool,
}

impl Bestand {
    fn finde(&mut self, id: Uuid) -> Option<&mut Konto> {
        self.konten.iter_mut().find(|k| k.id == id)
    }

    fn aktivieren(&mut self, id: Uuid) {
        for k in &mut self.konten {
            k.aktiv = k.id == id;
        }
    }

    /// Genau ein Konto ist aktiv, solange es eins gibt.
    fn ordnen(&mut self) {
        let aktiv = self
            .konten
            .iter()
            .find(|k| k.aktiv)
            .or(self.konten.first())
            .map(|k| k.id);
        if let Some(id) = aktiv {
            self.aktivieren(id);
        }
    }
}

#[derive(Serialize, Deserialize)]
struct Datei {
    format: String,
    huelle: Huelle,
}

/// Alle Aufrufe blockieren; aus einer Oberfläche heraus in einem eigenen Faden aufrufen.
pub struct Kontenverwaltung {
    pfad: PathBuf,
    schutz: Box<dyn Schutz>,
    kette: Kette,
    datei: Mutex<()>,
    /// Es wird immer nur ein Konto gleichzeitig erneuert, sonst entwerten sich die Token gegenseitig.
    erneuern: Mutex<()>,
    beiseitegelegt: Mutex<Vec<PathBuf>>,
}

impl Kontenverwaltung {
    /// `ordner` ist der Datenordner; dort entsteht `konten.json`.
    pub fn neu(
        ordner: impl Into<PathBuf>,
        schutz: Box<dyn Schutz>,
        einstellungen: Einstellungen,
    ) -> Self {
        Self {
            pfad: ordner.into().join("konten.json"),
            schutz,
            kette: Kette::neu(einstellungen),
            datei: Mutex::new(()),
            erneuern: Mutex::new(()),
            beiseitegelegt: Mutex::new(Vec::new()),
        }
    }

    pub fn konten(&self) -> Ergebnis<Vec<KontoAnsicht>> {
        self.mit_bestand(|b| (b.konten.iter().map(Konto::ansicht).collect(), false))
    }

    /// Unlesbare Kontodateien, die seit dem Start umbenannt wurden (für einen Hinweis an den Spieler).
    pub fn beiseitegelegte_dateien(&self) -> Vec<PathBuf> {
        crate::sperren(&self.beiseitegelegt).clone()
    }

    /// Meldet ein Konto im Browser an, speichert es und macht es aktiv.
    pub fn anmelden(&self, auftrag: &Anmeldeauftrag<'_>) -> Ergebnis<KontoAnsicht> {
        // Vor dem Browser prüfen, ob sich das Ergebnis überhaupt speichern lässt.
        self.konten()?;
        let kennung = self.kette.client_id()?;
        anmelden(&self.kette, auftrag, |a: Angemeldet| {
            let konto = Konto {
                id: a.profil.id,
                name: a.profil.name,
                aktiv: true,
                minecraft: Some(a.minecraft.token),
                ablauf: a.minecraft.ablauf,
                erneuerung: a.erneuerung,
                kennung,
            };
            let ansicht = konto.ansicht();
            self.mit_bestand(|b| {
                let id = konto.id;
                match b.finde(id) {
                    Some(alt) => *alt = konto,
                    None => b.konten.push(konto),
                }
                b.aktivieren(id);
                ((), true)
            })?;
            Ok(ansicht)
        })
    }

    pub fn aktiv_setzen(&self, id: Uuid) -> Ergebnis<()> {
        self.mit_bestand(|b| {
            if b.finde(id).is_none() {
                return (Err(Fehler::KeinKonto), false);
            }
            b.aktivieren(id);
            (Ok(()), true)
        })?
    }

    /// Schreibt die Datei auch ohne Änderung. Auf einem Stick gilt das Passwort damit ab jetzt.
    pub fn festschreiben(&self) -> Ergebnis<()> {
        self.mit_bestand(|_| ((), true))
    }

    /// Gibt Konten samt Token an eine andere Verwaltung weiter, etwa auf einem Stick. Sie gehen nur durch den
    /// Speicher und stehen dort nie unverschlüsselt.
    pub fn mitgeben(&self, ids: &[Uuid], an: &Self) -> Ergebnis<usize> {
        let alle = self.mit_bestand(|b| (b.konten.clone(), false))?;
        let gewaehlt: Vec<Konto> = alle.into_iter().filter(|k| ids.contains(&k.id)).collect();
        let anzahl = gewaehlt.len();
        an.mit_bestand(|b| {
            let leer = b.konten.is_empty();
            for mut k in gewaehlt {
                k.aktiv &= leer;
                match b.finde(k.id) {
                    Some(alt) => {
                        k.aktiv = alt.aktiv;
                        *alt = k;
                    }
                    None => b.konten.push(k),
                }
            }
            (anzahl, true)
        })
    }

    pub fn entfernen(&self, id: Uuid) -> Ergebnis<()> {
        self.mit_bestand(|b| {
            b.konten.retain(|k| k.id != id);
            ((), true)
        })
    }

    /// Muss sich der Spieler mit diesem Konto neu anmelden, sobald das Token abläuft?
    pub fn neuanmeldung_noetig(&self, id: Uuid) -> Ergebnis<bool> {
        let konto = self.konto(Some(id))?;
        Ok(konto.id != id || self.erneuerung(&konto).is_err())
    }

    /// Erneuert still alle Konten, die bald ablaufen. Liefert die Fehler je Konto.
    pub fn vorsorglich_erneuern(&self, abbruch: &Abbruch) -> Ergebnis<Vec<(Uuid, Fehler)>> {
        let mut fehler = Vec::new();
        for k in self.konten()? {
            match self.auffrischen(k.id, abbruch) {
                Err(Fehler::Abgebrochen) => return Err(Fehler::Abgebrochen),
                Err(f) => fehler.push((k.id, f)),
                Ok(_) => {}
            }
        }
        Ok(fehler)
    }

    /// Die einzige Stelle, an der ein Token herausgegeben wird.
    ///
    /// `wunsch` ist das bevorzugte Konto des Profils; gibt es das nicht (mehr), gilt das aktive.
    pub fn spielstart(&self, wunsch: Option<Uuid>, abbruch: &Abbruch) -> Ergebnis<Startdaten> {
        let id = self.konto(wunsch)?.id;
        let fehler = match self.auffrischen(id, abbruch) {
            Ok(konto) => return konto.startdaten(None),
            Err(f) => f,
        };
        // Neu lesen: Das Erneuern kann vor dem Fehler schon ein frisches Token gespeichert haben.
        let konto = self.konto(Some(id))?;
        if konto.id != id {
            return Err(Fehler::KeinKonto);
        }
        let ohne_besitz = matches!(
            fehler,
            Fehler::Abgebrochen
                | Fehler::KeinMinecraft
                | Fehler::NurBedrock
                | Fehler::KeinSpielername
        );
        if !ohne_besitz && (fehler.voruebergehend() || konto.restzeit() > 60) {
            return konto.startdaten(Some(fehler));
        }
        // Übernommenes Konto ohne Erneuerung: anmelden geht nur mit Internet, bis dahin offline spielen.
        if fehler == Fehler::NeuanmeldungNoetig
            && konto.minecraft.is_some()
            && !self.kette.netz.etwas_erreichbar()
        {
            return konto.startdaten(Some(Fehler::Offline));
        }
        Err(fehler)
    }

    /// Übernimmt einmalig die Konten des alten Launchers. Liefert die Zahl der neuen Konten.
    ///
    /// Darf bei jedem Start aufgerufen werden; nach dem ersten Erfolg passiert nichts mehr.
    pub fn alte_uebernehmen(&self, quelle: &AlteQuelle) -> Ergebnis<usize> {
        if self.mit_bestand(|b| (b.uebernahme_erledigt, false))? {
            return Ok(0);
        }
        let alte = match uebernahme::lesen(quelle) {
            Ok(Some(alte)) => alte,
            Ok(None) => return Ok(0),
            // Daran ändert auch der nächste Start nichts. Wer schon angemeldet ist, soll das nicht jedes Mal lesen.
            Err(f @ (Fehler::AlteDateiGeschuetzt | Fehler::KontodateiKaputt)) => {
                return self.mit_bestand(|b| {
                    if b.konten.is_empty() {
                        return (Err(f), false);
                    }
                    b.uebernahme_erledigt = true;
                    (Ok(0), true)
                })?;
            }
            Err(f) => return Err(f),
        };
        self.mit_bestand(|b| {
            let war_leer = b.konten.is_empty();
            let vorher = b.konten.len();
            for a in alte {
                if b.finde(a.id).is_some() {
                    continue;
                }
                let (minecraft, ablauf) = a.token.map_or((None, 0), |(t, z)| (Some(t), z));
                b.konten.push(Konto {
                    id: a.id,
                    name: a.name,
                    aktiv: war_leer && a.aktiv,
                    minecraft,
                    ablauf,
                    erneuerung: None,
                    kennung: String::new(),
                });
            }
            b.uebernahme_erledigt = true;
            (b.konten.len() - vorher, true)
        })
    }

    fn konto(&self, wunsch: Option<Uuid>) -> Ergebnis<Konto> {
        self.mit_bestand(|b| {
            let konto = wunsch
                .and_then(|id| b.konten.iter().find(|k| k.id == id))
                .or_else(|| b.konten.iter().find(|k| k.aktiv))
                .cloned();
            (konto, false)
        })?
        .ok_or(Fehler::KeinKonto)
    }

    fn erneuerung<'k>(&self, konto: &'k Konto) -> Ergebnis<&'k Geheim> {
        let kennung = self.kette.client_id()?;
        konto
            .erneuerung
            .as_ref()
            .filter(|_| konto.kennung == kennung)
            .ok_or(Fehler::NeuanmeldungNoetig)
    }

    /// Liefert das Konto mit einem Token, das noch lange genug gilt, und erneuert es bei Bedarf.
    fn auffrischen(&self, id: Uuid, abbruch: &Abbruch) -> Ergebnis<Konto> {
        let _einzeln = crate::sperren(&self.erneuern);
        let konto = self.konto(Some(id))?;
        if konto.id != id {
            return Err(Fehler::KeinKonto);
        }
        if konto.restzeit() > self.kette.einstellungen.vorsorge.as_secs() as i64 {
            return Ok(konto);
        }
        let erneuerung = self.erneuerung(&konto)?;
        // Eine Frist für alles zusammen, damit der Spielstart nicht hängt.
        let frist = self.kette.netz.frist();
        let ms = match self.kette.erneuern(erneuerung, frist, abbruch) {
            Err(Fehler::NeuanmeldungNoetig) => {
                // Nur das abgelehnte Token verwerfen, nicht eins aus einer neuen Anmeldung.
                self.aendern(id, |k| {
                    if k.erneuerung.as_ref() == Some(erneuerung) {
                        k.erneuerung = None;
                    }
                })?;
                return Err(Fehler::NeuanmeldungNoetig);
            }
            ergebnis => ergebnis?,
        };
        // Sofort speichern: Das alte Erneuerungs-Token kann ab jetzt ungültig sein.
        if let Some(neu) = ms.erneuerung {
            self.aendern(id, |k| k.erneuerung = Some(neu))?;
        }
        let mc = self.kette.bis_minecraft(&ms.zugriff, || frist, abbruch)?;
        let mut konto = self.aendern(id, |k| {
            k.minecraft = Some(mc.token.clone());
            k.ablauf = mc.ablauf;
        })?;
        // Besitz und Name nur nachprüfen; ein Aussetzer hier macht das frische Token nicht schlechter.
        match self.kette.besitz(&mc.token, frist, abbruch) {
            Err(f) if !f.voruebergehend() => return Err(f),
            _ => {}
        }
        match self.kette.profil(&mc.token, frist, abbruch) {
            Ok(p) if p.id == id && p.name != konto.name => {
                konto = self.aendern(id, |k| k.name = p.name)?;
            }
            Err(f) if !f.voruebergehend() => return Err(f),
            _ => {}
        }
        Ok(konto)
    }

    /// Ändert ein Konto; wurde es inzwischen entfernt, taucht es nicht wieder auf.
    fn aendern(&self, id: Uuid, arbeit: impl FnOnce(&mut Konto)) -> Ergebnis<Konto> {
        self.mit_bestand(|b| match b.finde(id) {
            Some(k) => {
                arbeit(k);
                (Ok(k.clone()), true)
            }
            None => (Err(Fehler::KeinKonto), false),
        })?
    }

    /// Liest den Bestand unter Sperre, führt `arbeit` aus und speichert, wenn sie `true` liefert.
    fn mit_bestand<T>(&self, arbeit: impl FnOnce(&mut Bestand) -> (T, bool)) -> Ergebnis<T> {
        let _faden = crate::sperren(&self.datei);
        let _prozess = ablage::dateisperre(&self.pfad.with_extension("sperre"))?;
        let mut bestand = self.lesen()?;
        bestand.ordnen();
        let (ergebnis, speichern) = arbeit(&mut bestand);
        if speichern {
            bestand.ordnen();
            let klartext = Zeroizing::new(serde_json::to_vec(&bestand).expect("feste Felder"));
            let datei = Datei {
                format: FORMAT.into(),
                huelle: self.schutz.verschliessen(&klartext)?,
            };
            let bytes = serde_json::to_vec_pretty(&datei).expect("feste Felder");
            ablage::schreiben(&self.pfad, &bytes)?;
        }
        Ok(ergebnis)
    }

    fn lesen(&self) -> Ergebnis<Bestand> {
        let Some(bytes) = ablage::lesen(&self.pfad)? else {
            return Ok(Bestand::default());
        };
        let ergebnis = serde_json::from_slice::<Datei>(&bytes)
            .map_err(|_| Fehler::KontodateiKaputt)
            .and_then(|d| {
                if d.format == FORMAT {
                    self.schutz.oeffnen(&d.huelle)
                } else if d.format.starts_with("salami-konten-") {
                    Err(Fehler::KontodateiZuNeu)
                } else {
                    Err(Fehler::KontodateiKaputt)
                }
            })
            .and_then(|k| serde_json::from_slice(&k).map_err(|_| Fehler::KontodateiKaputt));
        match ergebnis {
            Err(Fehler::KontodateiKaputt) => {
                let ziel = ablage::beiseitelegen(&self.pfad)?;
                crate::sperren(&self.beiseitegelegt).push(ziel);
                Ok(Bestand::default())
            }
            ergebnis => ergebnis,
        }
    }
}
