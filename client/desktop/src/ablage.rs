//! Merkt sich Dinge, von denen die Oberfläche nur eine Kennung bekommt: gewählte Dateien, Pläne, Pakete.

use crate::fehler::Fehler;
use std::collections::VecDeque;
use std::sync::Mutex;
use uuid::Uuid;

/// Ist sie voll, fällt das Älteste heraus.
pub struct Ablage<T> {
    platz: usize,
    drin: Mutex<VecDeque<(Uuid, T)>>,
}

impl<T> Ablage<T> {
    pub const fn neu(platz: usize) -> Self {
        Self {
            platz,
            drin: Mutex::new(VecDeque::new()),
        }
    }

    fn offen(&self) -> std::sync::MutexGuard<'_, VecDeque<(Uuid, T)>> {
        self.drin.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn merken(&self, wert: T) -> Uuid {
        let marke = Uuid::new_v4();
        let mut l = self.offen();
        if l.len() >= self.platz {
            l.pop_front();
        }
        l.push_back((marke, wert));
        marke
    }

    pub fn nehmen(&self, marke: Uuid) -> Result<T, Fehler> {
        let mut l = self.offen();
        let stelle = l.iter().position(|(m, _)| *m == marke);
        let eintrag = stelle.and_then(|i| l.remove(i));
        eintrag.map(|(_, w)| w).ok_or_else(Fehler::verfallen)
    }

    pub fn ersetzen(&self, marke: Uuid, wert: T) {
        if let Some((_, w)) = self.offen().iter_mut().find(|(m, _)| *m == marke) {
            *w = wert;
        }
    }
}

impl<T: Clone> Ablage<T> {
    pub fn holen(&self, marke: Uuid) -> Result<T, Fehler> {
        let l = self.offen();
        let eintrag = l.iter().find(|(m, _)| *m == marke);
        eintrag
            .map(|(_, w)| w.clone())
            .ok_or_else(Fehler::verfallen)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn voll_und_verfallen() {
        let a = Ablage::neu(2);
        let m: Vec<_> = ["a", "b", "c"].map(|w| a.merken(w)).into();
        assert_eq!(a.holen(m[0]).unwrap_err().code, "verfallen");
        assert_eq!(a.nehmen(m[1]).unwrap(), "b");
        assert!(a.nehmen(m[1]).is_err(), "nur einmal");
        a.ersetzen(m[2], "neu");
        assert_eq!(a.holen(m[2]).unwrap(), "neu");
        assert!(a.holen(Uuid::new_v4()).is_err());
    }
}
