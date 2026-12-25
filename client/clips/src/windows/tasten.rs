//! Tasten im Spiel. Angemeldet sind sie nur, solange das Spiel vorne ist; in jedem anderen Programm tun sie, was sie
//! immer tun.

use super::Gemeinsam;
use crate::fehler::Hinweis;
use crate::quelle::Zugang;
use crate::tasten::{Kuerzel, Taste};
use std::sync::mpsc::Sender;
use std::thread;
use std::time::Duration;
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetWindowThreadProcessId, PeekMessageW, MSG, PM_REMOVE, WM_HOTKEY,
};

const SPEICHERN: i32 = 1;
const UMSCHALTEN: i32 = 2;

fn code(t: Taste) -> u32 {
    let k = match t {
        Taste::F(n) => return u32::from(VK_F1.0) + u32::from(n) - 1,
        // Buchstaben und Ziffern haben ihren ASCII-Wert.
        Taste::Zeichen(c) => return c as u32,
        Taste::Einfg => VK_INSERT,
        Taste::Entf => VK_DELETE,
        Taste::Pos1 => VK_HOME,
        Taste::Ende => VK_END,
        Taste::BildAuf => VK_PRIOR,
        Taste::BildAb => VK_NEXT,
        Taste::Pause => VK_PAUSE,
        Taste::Rollen => VK_SCROLL,
    };
    k.0.into()
}

fn dazu(k: Kuerzel) -> HOT_KEY_MODIFIERS {
    let alle = [
        (k.strg, MOD_CONTROL),
        (k.alt, MOD_ALT),
        (k.umschalt, MOD_SHIFT),
        (k.meta, MOD_WIN),
    ];
    let an = alle.into_iter().filter(|(an, _)| *an);
    an.fold(MOD_NOREPEAT, |summe, (_, m)| summe | m)
}

pub fn arbeiten(g: &Gemeinsam, an: &Sender<Zugang>) {
    let a = &g.auftrag;
    let lesen = |t: &Option<String>| t.as_deref().and_then(Kuerzel::lesen);
    let tasten = [
        (SPEICHERN, lesen(&a.taste_speichern)),
        (UMSCHALTEN, lesen(&a.taste_umschalten)),
    ];
    let mut angemeldet = false;
    let mut gewarnt = false;
    while !g.halt() {
        let mut vorne = 0;
        unsafe { GetWindowThreadProcessId(GetForegroundWindow(), Some(&mut vorne)) };
        let soll = vorne == a.pid;
        if soll != angemeldet {
            for (nummer, k) in tasten {
                let Some(k) = k else { continue };
                if !soll {
                    let _ = unsafe { UnregisterHotKey(None, nummer) };
                } else if unsafe { RegisterHotKey(None, nummer, dazu(k), code(k.taste)) }.is_err()
                    && !gewarnt
                {
                    gewarnt = true;
                    let _ = an.send(Zugang::Hinweis(Hinweis::TasteBelegt));
                }
            }
            angemeldet = soll;
        }
        let mut m = MSG::default();
        while unsafe { PeekMessageW(&mut m, None, 0, 0, PM_REMOVE) }.as_bool() {
            if m.message == WM_HOTKEY {
                let _ = an.send(match m.wParam.0 as i32 {
                    SPEICHERN => Zugang::Speichern,
                    _ => Zugang::Umschalten,
                });
            }
        }
        thread::sleep(Duration::from_millis(30));
    }
}
