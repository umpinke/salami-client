//! Tasten im Spiel. Gefragt wird nur nach den beiden eingestellten Tasten, und nur gezählt, wenn das Spiel vorne ist.

use super::Gemeinsam;
use crate::quelle::Zugang;
use crate::tasten::{Kuerzel, Taste};
use objc2_core_foundation::{CFDictionary, CFNumber, CFRetained, CFString, CFType};
use objc2_core_graphics::{
    kCGWindowLayer, kCGWindowOwnerPID, CGEventFlags, CGEventSource, CGEventSourceStateID,
    CGWindowListCopyWindowInfo, CGWindowListOption,
};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

/// Nummern der Tasten nach ihrer Lage auf einer amerikanischen Tastatur (HIToolbox, `kVK_…`)
fn code(t: Taste) -> Option<u16> {
    const F: [u16; 20] = [
        0x7a, 0x78, 0x63, 0x76, 0x60, 0x61, 0x62, 0x64, 0x65, 0x6d, 0x67, 0x6f, 0x69, 0x6b, 0x71,
        0x6a, 0x40, 0x4f, 0x50, 0x5a,
    ];
    const BUCHSTABEN: [u16; 26] = [
        0x00, 0x0b, 0x08, 0x02, 0x0e, 0x03, 0x05, 0x04, 0x22, 0x26, 0x28, 0x25, 0x2e, 0x2d, 0x1f,
        0x23, 0x0c, 0x0f, 0x01, 0x11, 0x20, 0x09, 0x0d, 0x07, 0x10, 0x06,
    ];
    const ZIFFERN: [u16; 10] = [0x1d, 0x12, 0x13, 0x14, 0x15, 0x17, 0x16, 0x1a, 0x1c, 0x19];
    match t {
        Taste::F(n) => F.get(usize::from(n) - 1).copied(),
        Taste::Zeichen(c @ 'A'..='Z') => Some(BUCHSTABEN[c as usize - 'A' as usize]),
        Taste::Zeichen(c) => ZIFFERN
            .get((c as usize).checked_sub('0' as usize)?)
            .copied(),
        Taste::Einfg => Some(0x72),
        Taste::Entf => Some(0x75),
        Taste::Pos1 => Some(0x73),
        Taste::Ende => Some(0x77),
        Taste::BildAuf => Some(0x74),
        Taste::BildAb => Some(0x79),
        // Gibt es auf dem Mac nicht.
        Taste::Pause | Taste::Rollen => None,
    }
}

const ZUSTAND: CGEventSourceStateID = CGEventSourceStateID::CombinedSessionState;

fn gedrueckt(k: Kuerzel) -> bool {
    let Some(c) = code(k.taste) else { return false };
    if !CGEventSource::key_state(ZUSTAND, c) {
        return false;
    }
    let jetzt = CGEventSource::flags_state(ZUSTAND);
    [
        (k.strg, CGEventFlags::MaskControl),
        (k.alt, CGEventFlags::MaskAlternate),
        (k.umschalt, CGEventFlags::MaskShift),
        (k.meta, CGEventFlags::MaskCommand),
    ]
    .iter()
    .all(|(soll, m)| jetzt.contains(*m) == *soll)
}

/// Prozess des vordersten gewöhnlichen Fensters
fn vorne() -> Option<i32> {
    let schalter =
        CGWindowListOption::OptionOnScreenOnly | CGWindowListOption::ExcludeDesktopElements;
    let liste = CGWindowListCopyWindowInfo(schalter, 0)?;
    let zahl = |d: &CFDictionary<CFString, CFType>, was: &CFString| {
        d.get(was)?.downcast_ref::<CFNumber>()?.as_i32()
    };
    (0..liste.count()).find_map(|i| {
        let d = unsafe { liste.value_at_index(i) }.cast::<CFDictionary<CFString, CFType>>();
        let d = unsafe { CFRetained::retain(std::ptr::NonNull::new(d.cast_mut())?) };
        let (ebene, wem) = unsafe { (zahl(&d, kCGWindowLayer)?, zahl(&d, kCGWindowOwnerPID)?) };
        (ebene == 0).then_some(wem)
    })
}

pub fn arbeiten(g: &Arc<Gemeinsam>) {
    let a = &g.auftrag;
    let lesen = |t: &Option<String>| t.as_deref().and_then(Kuerzel::lesen);
    let tasten = [lesen(&a.taste_speichern), lesen(&a.taste_umschalten)];
    let mut vorher = [false; 2];
    while !g.halt() {
        for (i, k) in tasten.iter().enumerate() {
            let unten = k.is_some_and(gedrueckt);
            if unten && !vorher[i] && vorne() == Some(a.pid as i32) {
                g.melden(match i {
                    0 => Zugang::Speichern,
                    _ => Zugang::Umschalten,
                });
            }
            vorher[i] = unten;
        }
        thread::sleep(Duration::from_millis(15));
    }
}
