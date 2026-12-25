//! Tasten, wie sie in den Einstellungen stehen: `Shift+F8`. Gelesen wird großzügig, geschrieben einheitlich.

use std::fmt;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Taste {
    /// 1 bis 24
    F(u8),
    /// A bis Z oder 0 bis 9
    Zeichen(char),
    Einfg,
    Entf,
    Pos1,
    Ende,
    BildAuf,
    BildAb,
    Pause,
    Rollen,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Kuerzel {
    pub strg: bool,
    pub alt: bool,
    pub umschalt: bool,
    /// Windows- oder Befehlstaste
    pub meta: bool,
    pub taste: Taste,
}

const NAMEN: [(&str, Taste); 8] = [
    ("Insert", Taste::Einfg),
    ("Delete", Taste::Entf),
    ("Home", Taste::Pos1),
    ("End", Taste::Ende),
    ("PageUp", Taste::BildAuf),
    ("PageDown", Taste::BildAb),
    ("Pause", Taste::Pause),
    ("ScrollLock", Taste::Rollen),
];

impl Taste {
    fn lesen(s: &str) -> Option<Self> {
        if let Some((_, t)) = NAMEN.iter().find(|(n, _)| n.eq_ignore_ascii_case(s)) {
            return Some(*t);
        }
        let gross = s.to_ascii_uppercase();
        let nummer = gross.strip_prefix('F').and_then(|n| n.parse().ok());
        if let Some(n @ 1..=24) = nummer {
            return Some(Self::F(n));
        }
        let kurz = gross.strip_prefix("KEY").or(gross.strip_prefix("DIGIT"));
        let mut zeichen = kurz.unwrap_or(&gross).chars();
        match (zeichen.next(), zeichen.next()) {
            (Some(c), None) if c.is_ascii_alphanumeric() => Some(Self::Zeichen(c)),
            _ => None,
        }
    }
}

impl Kuerzel {
    /// Ein einzelner Buchstabe ist beim Spielen dauernd in Gebrauch und deshalb keine gültige Belegung.
    pub fn lesen(s: &str) -> Option<Self> {
        let mut teile: Vec<_> = s.split('+').map(str::trim).collect();
        let mut k = Self {
            strg: false,
            alt: false,
            umschalt: false,
            meta: false,
            taste: Taste::lesen(teile.pop()?)?,
        };
        for t in teile {
            match t.to_lowercase().as_str() {
                "ctrl" | "control" | "strg" => k.strg = true,
                "alt" | "option" => k.alt = true,
                "shift" | "umschalt" => k.umschalt = true,
                "meta" | "super" | "win" | "cmd" | "command" => k.meta = true,
                _ => return None,
            }
        }
        let allein = !(k.strg || k.alt || k.meta);
        (!allein || !matches!(k.taste, Taste::Zeichen(_))).then_some(k)
    }
}

impl fmt::Display for Kuerzel {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let vorn = [
            (self.strg, "Ctrl+"),
            (self.alt, "Alt+"),
            (self.umschalt, "Shift+"),
            (self.meta, "Meta+"),
        ];
        for (an, name) in vorn {
            if an {
                f.write_str(name)?;
            }
        }
        match self.taste {
            Taste::F(n) => write!(f, "F{n}"),
            Taste::Zeichen(c) => write!(f, "{c}"),
            t => f.write_str(NAMEN.iter().find(|(_, x)| *x == t).map_or("", |(n, _)| n)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn liest_und_schreibt() {
        for (rein, raus) in [
            ("F8", "F8"),
            ("shift+f8", "Shift+F8"),
            ("Umschalt + F8", "Shift+F8"),
            ("Alt+Strg+KeyK", "Ctrl+Alt+K"),
            ("Ctrl+Digit4", "Ctrl+4"),
            ("cmd+PageDown", "Meta+PageDown"),
            ("ctrl+F", "Ctrl+F"),
        ] {
            let k = Kuerzel::lesen(rein).expect(rein);
            assert_eq!(k.to_string(), raus);
            assert_eq!(Kuerzel::lesen(raus), Some(k));
        }
        for falsch in [
            "",
            "+",
            "F25",
            "F0",
            "A",
            "Shift+W",
            "Hyper+F8",
            "Shift",
            "Ctrl+Enter",
            "ä",
            "Ctrl+ä",
        ] {
            assert_eq!(Kuerzel::lesen(falsch), None, "{falsch}");
        }
    }
}
