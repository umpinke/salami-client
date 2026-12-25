//! Welche Bilder kodiert werden: Ein Bildschirm mit 144 Hz liefert mehr, als der Clip haben soll.

use crate::strom::{Zeit, SEKUNDE};

/// Spätestens so oft ein Schlüsselbild. Nur dort lässt sich ein Clip ohne neues Kodieren anschneiden.
const GRUPPE: Zeit = SEKUNDE;
/// Nach so langer Pause (Fenster minimiert) beginnt eine neue Gruppe.
const PAUSE: Zeit = SEKUNDE / 2;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wahl {
    Auslassen,
    Nehmen,
    AlsSchluessel,
}

pub struct Bildtakt {
    abstand: Zeit,
    naechstes: Option<Zeit>,
    letztes: Zeit,
    schluessel: Zeit,
}

impl Bildtakt {
    pub fn neu(je_sekunde: u32) -> Self {
        Self {
            abstand: SEKUNDE / i64::from(je_sekunde.max(1)),
            naechstes: None,
            letztes: 0,
            schluessel: 0,
        }
    }

    pub fn waehlen(&mut self, zeit: Zeit) -> Wahl {
        let Some(soll) = self.naechstes else {
            return self.nehmen(zeit, zeit, true);
        };
        // Etwas zu früh zählt auch, sonst fällt bei gleichem Takt jedes zweite Bild weg.
        if zeit <= self.letztes || zeit < soll - self.abstand / 4 {
            return Wahl::Auslassen;
        }
        let schluessel = zeit - self.letztes > PAUSE || zeit - self.schluessel >= GRUPPE;
        // Nach einem Aussetzer nicht mit Bildern aufholen.
        let soll = match zeit - soll > self.abstand {
            true => zeit,
            false => soll,
        };
        self.nehmen(zeit, soll, schluessel)
    }

    fn nehmen(&mut self, zeit: Zeit, soll: Zeit, schluessel: bool) -> Wahl {
        self.naechstes = Some(soll + self.abstand);
        self.letztes = zeit;
        if schluessel {
            self.schluessel = zeit;
            return Wahl::AlsSchluessel;
        }
        Wahl::Nehmen
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn zaehlen(hertz: i64, je_sekunde: u32) -> (usize, usize) {
        let mut t = Bildtakt::neu(je_sekunde);
        let w: Vec<_> = (0..hertz * 10)
            .map(|i| t.waehlen(7 + i * SEKUNDE / hertz))
            .collect();
        let n = |x| w.iter().filter(|w| **w == x).count();
        (
            n(Wahl::Nehmen) + n(Wahl::AlsSchluessel),
            n(Wahl::AlsSchluessel),
        )
    }

    #[test]
    fn trifft_die_bildrate() {
        for (hertz, soll) in [
            (60, 60),
            (144, 60),
            (240, 60),
            (165, 30),
            (75, 60),
            (59, 59),
        ] {
            let (alle, schluessel) = zaehlen(hertz, soll);
            let fehler = (alle as i64 - i64::from(soll) * 10).abs();
            assert!(fehler <= 6, "{hertz} Hz: {alle}");
            assert_eq!(schluessel, 10, "{hertz} Hz");
        }
    }

    #[test]
    fn nach_pause_ein_schluesselbild() {
        let mut t = Bildtakt::neu(60);
        assert_eq!(t.waehlen(0), Wahl::AlsSchluessel);
        assert_eq!(t.waehlen(0), Wahl::Auslassen);
        assert_eq!(t.waehlen(SEKUNDE / 60), Wahl::Nehmen);
        assert_eq!(t.waehlen(3 * SEKUNDE), Wahl::AlsSchluessel);
        assert_eq!(t.waehlen(3 * SEKUNDE + 100), Wahl::Auslassen);
        assert_eq!(
            t.waehlen(2 * SEKUNDE),
            Wahl::Auslassen,
            "zurück geht es nie"
        );
    }
}
