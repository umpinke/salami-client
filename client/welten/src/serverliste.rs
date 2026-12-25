//! Die Serverliste des Spiels, `servers.dat`. Fremde Felder und Einträge bleiben erhalten.

use crate::abfrage::Adresse;
use crate::nbt::{self, Nbt};
use crate::{bild, datei, Ergebnis, Fehler};
use serde::Serialize;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const HOECHSTENS: usize = 32 << 20;
static SCHREIBEN: Mutex<()> = Mutex::new(());

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Server {
    /// Kann §-Codes enthalten
    pub name: String,
    pub adresse: String,
    /// Servereigene Ressourcenpakete: `None` heißt nachfragen.
    pub pakete: Option<bool>,
    /// `data:`-Adresse; der letzte Stand aus dem Spiel
    pub bild: Option<String>,
    /// Nur direkt verbunden, im Spiel nicht in der Liste zu sehen
    pub versteckt: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Serverliste {
    /// Kennung dieser Fassung. Änderungen gelten nur, wenn die Datei noch dieselbe ist.
    pub stand: String,
    /// Die Stelle hier ist die Stelle in den anderen Aufrufen.
    pub server: Vec<Server>,
}

#[derive(Clone, Debug)]
pub struct Angaben<'a> {
    pub name: &'a str,
    pub adresse: &'a str,
    pub pakete: Option<bool>,
}

impl Angaben<'_> {
    fn eintragen(&self, eintrag: &mut Nbt) -> Ergebnis<()> {
        let (name, adresse) = (self.name.trim(), self.adresse.trim());
        if name.chars().count() > 200 {
            return Err(Fehler::eingabe((
                "Der Name ist zu lang.",
                "The name is too long.",
            )));
        }
        Adresse::lesen(adresse)?;
        if text(eintrag, "ip") != adresse {
            // Bild und zugestimmte Regeln gehören zum bisherigen Server.
            eintrag.setzen("icon", None);
            eintrag.setzen("acceptedCodeOfConduct", None);
        }
        let name = if name.is_empty() { adresse } else { name };
        eintrag.setzen("name", Some(Nbt::text(name)));
        eintrag.setzen("ip", Some(Nbt::text(adresse)));
        let pakete = self.pakete.map(|p| Nbt::Byte(p.into()));
        eintrag.setzen("acceptTextures", pakete);
        Ok(())
    }
}

fn text(eintrag: &Nbt, feld: &str) -> String {
    eintrag
        .feld(feld)
        .and_then(Nbt::als_text)
        .unwrap_or_default()
}

struct Datei {
    pfad: PathBuf,
    stand: String,
    name: Vec<u8>,
    wurzel: Nbt,
}

impl Datei {
    fn neu(pfad: PathBuf) -> Self {
        let liste = Nbt::Liste(10, vec![]);
        Self {
            pfad,
            stand: String::new(),
            name: vec![],
            wurzel: Nbt::Verbund(vec![("servers".into(), liste)]),
        }
    }

    fn lesen(spielordner: &Path) -> Ergebnis<Self> {
        let pfad = spielordner.join("servers.dat");
        let daten = match datei::lesen(&pfad, HOECHSTENS as u64) {
            Ok(d) => d.ok_or(Fehler::ListeKaputt)?,
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(Self::neu(pfad)),
            Err(e) => return Err(Fehler::datei(&pfad, e)),
        };
        let (name, mut wurzel) = nbt::lesen(&daten, HOECHSTENS).map_err(|_| Fehler::ListeKaputt)?;
        match wurzel.feld_mut("servers") {
            None => wurzel.setzen("servers", Some(Nbt::Liste(10, vec![]))),
            Some(Nbt::Liste(10, _)) => {}
            // Leere Listen speichert das Spiel auch mit anderer Art.
            Some(Nbt::Liste(art, w)) if w.is_empty() => *art = 10,
            Some(_) => return Err(Fehler::ListeKaputt),
        }
        Ok(Self {
            pfad,
            stand: salami_core::datei::sha1_hex(&daten),
            name,
            wurzel,
        })
    }

    fn eintraege(&mut self) -> &mut Vec<Nbt> {
        match self.wurzel.feld_mut("servers") {
            Some(Nbt::Liste(_, e)) => e,
            _ => unreachable!("beim Lesen sichergestellt"),
        }
    }

    fn eintrag(&mut self, stelle: usize) -> Ergebnis<&mut Nbt> {
        self.eintraege()
            .get_mut(stelle)
            .ok_or(Fehler::ListeVeraendert)
    }

    fn liste(mut self) -> Serverliste {
        let server = self.eintraege().iter().map(|e| {
            let schalter = |n| e.feld(n).and_then(Nbt::ganz).map(|z| z != 0);
            Server {
                name: text(e, "name"),
                adresse: text(e, "ip"),
                pakete: schalter("acceptTextures"),
                bild: bild::serverbild(&text(e, "icon")),
                versteckt: schalter("hidden").unwrap_or(false),
            }
        });
        Serverliste {
            server: server.collect(),
            stand: self.stand,
        }
    }

    fn speichern(mut self) -> Ergebnis<Serverliste> {
        let daten = nbt::schreiben(&self.name, &self.wurzel);
        // Eine geteilte Datei an ihrem echten Ort ersetzen, nicht die Verknüpfung.
        let ziel = std::fs::canonicalize(&self.pfad).unwrap_or_else(|_| self.pfad.clone());
        salami_core::datei::schreiben(&ziel, &daten)?;
        self.stand = salami_core::datei::sha1_hex(&daten);
        Ok(self.liste())
    }
}

/// Fehlt die Datei, ist die Liste leer.
pub fn lesen(spielordner: &Path) -> Ergebnis<Serverliste> {
    Ok(Datei::lesen(spielordner)?.liste())
}

/// Das Spiel überschreibt die Datei mit seinem eigenen Stand; solange es läuft, wäre jede Änderung verloren.
fn aendern_mit(
    spielordner: &Path,
    spiel_laeuft: bool,
    stand: &str,
    tun: impl FnOnce(&mut Datei) -> Ergebnis<()>,
) -> Ergebnis<Serverliste> {
    if spiel_laeuft {
        return Err(Fehler::SpielLaeuft);
    }
    let _eins = SCHREIBEN.lock().unwrap_or_else(|e| e.into_inner());
    let mut d = Datei::lesen(spielordner)?;
    if d.stand != stand {
        return Err(Fehler::ListeVeraendert);
    }
    tun(&mut d)?;
    d.speichern()
}

/// Hängt einen Server an. Eine kaputte Liste wird dabei beiseitegelegt und neu begonnen.
pub fn hinzufuegen(
    spielordner: &Path,
    spiel_laeuft: bool,
    angaben: &Angaben,
) -> Ergebnis<Serverliste> {
    if spiel_laeuft {
        return Err(Fehler::SpielLaeuft);
    }
    let mut neu = Nbt::Verbund(vec![]);
    angaben.eintragen(&mut neu)?;
    let _eins = SCHREIBEN.lock().unwrap_or_else(|e| e.into_inner());
    let mut d = match Datei::lesen(spielordner) {
        Err(Fehler::ListeKaputt) => {
            let pfad = spielordner.join("servers.dat");
            datei::sichern(&pfad)?;
            Datei::neu(pfad)
        }
        d => d?,
    };
    d.eintraege().push(neu);
    d.speichern()
}

pub fn aendern(
    spielordner: &Path,
    spiel_laeuft: bool,
    stand: &str,
    stelle: usize,
    angaben: &Angaben,
) -> Ergebnis<Serverliste> {
    aendern_mit(spielordner, spiel_laeuft, stand, |d| {
        angaben.eintragen(d.eintrag(stelle)?)
    })
}

pub fn loeschen(
    spielordner: &Path,
    spiel_laeuft: bool,
    stand: &str,
    stelle: usize,
) -> Ergebnis<Serverliste> {
    aendern_mit(spielordner, spiel_laeuft, stand, |d| {
        d.eintrag(stelle)?;
        d.eintraege().remove(stelle);
        Ok(())
    })
}

/// `reihenfolge` nennt jede bisherige Stelle genau einmal.
pub fn sortieren(
    spielordner: &Path,
    spiel_laeuft: bool,
    stand: &str,
    reihenfolge: &[usize],
) -> Ergebnis<Serverliste> {
    aendern_mit(spielordner, spiel_laeuft, stand, |d| {
        let alt = d.eintraege();
        let mut sortiert = reihenfolge.to_vec();
        sortiert.sort_unstable();
        if !sortiert.into_iter().eq(0..alt.len()) {
            return Err(Fehler::eingabe((
                "Die Reihenfolge ist unvollständig.",
                "The order is incomplete.",
            )));
        }
        *alt = reihenfolge.iter().map(|i| alt[*i].clone()).collect();
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn angaben<'a>(name: &'a str, adresse: &'a str) -> Angaben<'a> {
        Angaben {
            name,
            adresse,
            pakete: None,
        }
    }

    fn namen(l: &Serverliste) -> Vec<&str> {
        l.server.iter().map(|s| &s.name[..]).collect()
    }

    #[test]
    fn hinzufuegen_aendern_sortieren_loeschen() {
        let t = tempfile::tempdir().unwrap();
        let o = t.path();
        assert_eq!(lesen(o).unwrap().server, []);
        hinzufuegen(o, false, &angaben("A", "a.de")).unwrap();
        hinzufuegen(o, false, &angaben("", " [::1]:25566 ")).unwrap();
        let l = hinzufuegen(o, false, &angaben("§aC", "c.de:1")).unwrap();
        assert_eq!(l, lesen(o).unwrap());
        assert_eq!(namen(&l), ["A", "[::1]:25566", "§aC"]);
        let l = sortieren(o, false, &l.stand, &[2, 0, 1]).unwrap();
        for falsch in [&[0, 1][..], &[0, 0, 1], &[0, 1, 3], &[]] {
            assert!(sortieren(o, false, &l.stand, falsch).is_err());
        }
        let mut a = angaben("B", "b.de");
        a.pakete = Some(false);
        let l = aendern(o, false, &l.stand, 2, &a).unwrap();
        let l2 = loeschen(o, false, &l.stand, 0).unwrap();
        assert_eq!(namen(&l2), ["A", "B"]);
        assert_eq!(l2.server[1].pakete, Some(false));
        // Veraltete Anzeige, laufendes Spiel, falsche Stelle, unbrauchbare Adresse
        assert!(matches!(
            loeschen(o, false, &l.stand, 0),
            Err(Fehler::ListeVeraendert)
        ));
        assert!(matches!(
            loeschen(o, true, &l2.stand, 0),
            Err(Fehler::SpielLaeuft)
        ));
        assert!(hinzufuegen(o, true, &a).is_err());
        assert!(loeschen(o, false, &l2.stand, 2).is_err());
        assert!(hinzufuegen(o, false, &angaben("x", "a b")).is_err());
        assert_eq!(lesen(o).unwrap(), l2);
    }

    #[test]
    fn fremde_felder_bleiben() {
        let t = tempfile::tempdir().unwrap();
        let eintrag = |ip: &str| {
            Nbt::Verbund(vec![
                ("neu_in_27".into(), Nbt::Feld(11, vec![1; 8])),
                ("ip".into(), Nbt::text(ip)),
                ("name".into(), Nbt::Text(b"\xff kaputt".into())),
                (
                    "icon".into(),
                    Nbt::text(&bild::als_adresse(&bild::png(64, 64))),
                ),
                ("hidden".into(), Nbt::Byte(1)),
                ("acceptedCodeOfConduct".into(), Nbt::Int(5)),
            ])
        };
        let wurzel = |e| {
            Nbt::Verbund(vec![
                ("mehr".into(), Nbt::Long(1)),
                ("servers".into(), Nbt::Liste(10, e)),
            ])
        };
        let roh = nbt::schreiben(b"w", &wurzel(vec![eintrag("a"), eintrag("b")]));
        fs::write(t.path().join("servers.dat"), &roh).unwrap();
        let l = lesen(t.path()).unwrap();
        assert!(l.server[0].versteckt && l.server[0].bild.is_some());
        let l = sortieren(t.path(), false, &l.stand, &[1, 0]).unwrap();
        sortieren(t.path(), false, &l.stand, &[1, 0]).unwrap();
        assert_eq!(fs::read(t.path().join("servers.dat")).unwrap(), roh);
        let l = lesen(t.path()).unwrap();
        // Gleiche Adresse behält das Bild, eine neue nicht.
        let l = aendern(t.path(), false, &l.stand, 0, &angaben("n", "a")).unwrap();
        let l = aendern(t.path(), false, &l.stand, 1, &angaben("n", "c")).unwrap();
        assert!(l.server[0].bild.is_some() && l.server[1].bild.is_none());
        let mut d = Datei::lesen(t.path()).unwrap();
        assert!(d.wurzel.feld("mehr").is_some());
        for e in d.eintraege() {
            assert_eq!(e.feld("neu_in_27"), Some(&Nbt::Feld(11, vec![1; 8])));
        }
    }

    #[test]
    fn kaputte_liste_wird_gesichert() {
        let t = tempfile::tempdir().unwrap();
        let pfad = t.path().join("servers.dat");
        let falsch = Nbt::Verbund(vec![(
            "servers".into(),
            Nbt::Liste(8, vec![Nbt::text("x")]),
        )]);
        for kaputt in [
            &b""[..],
            b"\x0a\0\0\x09",
            b"<html>",
            &nbt::schreiben(b"", &falsch),
        ] {
            fs::write(&pfad, kaputt).unwrap();
            assert!(matches!(lesen(t.path()), Err(Fehler::ListeKaputt)));
            assert!(loeschen(t.path(), false, "", 0).is_err());
            assert_eq!(fs::read(&pfad).unwrap(), kaputt, "nur Lesen ändert nichts");
        }
        let l = hinzufuegen(t.path(), false, &angaben("A", "a.de")).unwrap();
        assert_eq!(namen(&l), ["A"]);
        assert_eq!(fs::read_dir(t.path()).unwrap().count(), 2);
    }

    #[test]
    fn leere_liste_anderer_art() {
        let t = tempfile::tempdir().unwrap();
        let leer = Nbt::Verbund(vec![("servers".into(), Nbt::Liste(0, vec![]))]);
        fs::write(t.path().join("servers.dat"), nbt::schreiben(b"", &leer)).unwrap();
        hinzufuegen(t.path(), false, &angaben("A", "a.de")).unwrap();
        assert_eq!(lesen(t.path()).unwrap().server.len(), 1);
    }

    #[cfg(unix)]
    #[test]
    fn geteilte_datei_bleibt_geteilt() {
        let t = tempfile::tempdir().unwrap();
        let (echt, spiel) = (t.path().join("echt.dat"), t.path().join("s"));
        fs::create_dir(&spiel).unwrap();
        fs::write(&echt, nbt::schreiben(b"", &Nbt::Verbund(vec![]))).unwrap();
        std::os::unix::fs::symlink(&echt, spiel.join("servers.dat")).unwrap();
        hinzufuegen(&spiel, false, &angaben("A", "a.de")).unwrap();
        assert!(spiel.join("servers.dat").is_symlink());
        assert!(fs::read(&echt).unwrap().len() > 20);
    }
}
