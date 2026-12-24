//! Text des Spiels (Text-Komponenten und §-Codes) als einfache Stücke, unabhängig von der Oberfläche.
//! Die Texte stammen von fremden Servern: Länge, Tiefe und Zeichen sind begrenzt, Klick-Aktionen fallen weg.

use serde::Serialize;
use serde_json::Value;

const ZEICHEN: usize = 4000;
const STUECKE: usize = 500;
const TIEFE: usize = 16;

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Stil {
    /// `#rrggbb`; ohne Angabe nimmt die Oberfläche ihre eigene Farbe.
    pub farbe: Option<String>,
    pub fett: bool,
    pub kursiv: bool,
    pub unterstrichen: bool,
    pub durchgestrichen: bool,
    /// Im Spiel flackernde Zufallszeichen
    pub verschleiert: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Stueck {
    pub text: String,
    #[serde(flatten)]
    pub stil: Stil,
}

const FARBEN: [(&str, &str); 16] = [
    ("black", "#000000"),
    ("dark_blue", "#0000aa"),
    ("dark_green", "#00aa00"),
    ("dark_aqua", "#00aaaa"),
    ("dark_red", "#aa0000"),
    ("dark_purple", "#aa00aa"),
    ("gold", "#ffaa00"),
    ("gray", "#aaaaaa"),
    ("dark_gray", "#555555"),
    ("blue", "#5555ff"),
    ("green", "#55ff55"),
    ("aqua", "#55ffff"),
    ("red", "#ff5555"),
    ("light_purple", "#ff55ff"),
    ("yellow", "#ffff55"),
    ("white", "#ffffff"),
];

/// Text mit §-Codes, etwa der Name in der Serverliste oder einer Welt.
pub fn aus_codes(text: &str) -> Vec<Stueck> {
    let mut s = Sammler::default();
    s.codes(text, &Stil::default());
    s.stuecke
}

/// Text-Komponente als JSON.
pub fn aus_json(wert: &Value) -> Vec<Stueck> {
    let mut s = Sammler::default();
    s.komponente(wert, &Stil::default(), 0);
    s.stuecke
}

/// Einzeiler ohne Codes und Steuerzeichen.
pub(crate) fn schlicht(text: &str, hoechstens: usize) -> String {
    let ganz: String = aus_codes(text).into_iter().map(|s| s.text).collect();
    let ganz = ganz.replace('\n', " ");
    ganz.trim().chars().take(hoechstens).collect()
}

#[derive(Default)]
struct Sammler {
    stuecke: Vec<Stueck>,
    zeichen: usize,
}

impl Sammler {
    fn dazu(&mut self, text: &mut String, stil: &Stil) {
        let text = std::mem::take(text);
        if text.is_empty() || self.stuecke.len() >= STUECKE {
            return;
        }
        match self.stuecke.last_mut() {
            Some(l) if l.stil == *stil => l.text.push_str(&text),
            _ => self.stuecke.push(Stueck {
                text,
                stil: stil.clone(),
            }),
        }
    }

    fn codes(&mut self, text: &str, grund: &Stil) {
        let mut stil = grund.clone();
        let mut lauf = String::new();
        let mut zeichen = text.chars();
        while let Some(c) = zeichen.next() {
            if self.zeichen >= ZEICHEN {
                break;
            }
            if c != '§' {
                // Umkehrzeichen könnten den Rest der Anzeige verdrehen.
                let verboten = c.is_control() && c != '\n'
                    || matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}');
                if !verboten {
                    lauf.push(c);
                    self.zeichen += 1;
                }
                continue;
            }
            let Some(code) = zeichen.next().map(|c| c.to_ascii_lowercase()) else {
                break;
            };
            self.dazu(&mut lauf, &stil);
            match code {
                'k' => stil.verschleiert = true,
                'l' => stil.fett = true,
                'm' => stil.durchgestrichen = true,
                'n' => stil.unterstrichen = true,
                'o' => stil.kursiv = true,
                'r' => stil = grund.clone(),
                _ => {
                    // Eine Farbe schaltet alle Auszeichnungen ab.
                    if let Some(n) = code.to_digit(16) {
                        stil = Stil {
                            farbe: Some(FARBEN[n as usize].1.into()),
                            ..Stil::default()
                        };
                    }
                }
            }
        }
        self.dazu(&mut lauf, &stil);
    }

    fn komponente(&mut self, wert: &Value, geerbt: &Stil, tiefe: usize) {
        if tiefe > TIEFE || self.zeichen >= ZEICHEN || self.stuecke.len() >= STUECKE {
            return;
        }
        match wert {
            Value::String(t) => self.codes(t, geerbt),
            Value::Number(_) | Value::Bool(_) => self.codes(&wert.to_string(), geerbt),
            // Das erste Element gibt seinen Stil an die übrigen weiter.
            Value::Array(teile) => {
                let Some((erstes, rest)) = teile.split_first() else {
                    return;
                };
                self.komponente(erstes, geerbt, tiefe + 1);
                let stil = stil(erstes, geerbt);
                for t in rest {
                    self.komponente(t, &stil, tiefe + 1);
                }
            }
            Value::Object(o) => {
                let stil = stil(wert, geerbt);
                let text = ["text", "fallback", "translate", "keybind"]
                    .iter()
                    .find_map(|n| o.get(*n));
                if let Some(t @ (Value::String(_) | Value::Number(_) | Value::Bool(_))) = text {
                    self.komponente(t, &stil, tiefe + 1);
                }
                for t in o
                    .get("extra")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                {
                    self.komponente(t, &stil, tiefe + 1);
                }
            }
            Value::Null => {}
        }
    }
}

fn stil(wert: &Value, geerbt: &Stil) -> Stil {
    let an = |name: &str, bisher: bool| match wert.get(name) {
        Some(Value::Bool(b)) => *b,
        // Ältere Server schicken Text statt Wahrheitswert.
        Some(Value::String(t)) => t == "true",
        _ => bisher,
    };
    let farbe = wert.get("color").and_then(Value::as_str).and_then(|f| {
        let hex = f
            .strip_prefix('#')
            .filter(|h| h.len() == 6 && h.bytes().all(|b| b.is_ascii_hexdigit()));
        match hex {
            Some(h) => Some(format!("#{}", h.to_ascii_lowercase())),
            None => FARBEN.iter().find(|(n, _)| *n == f).map(|f| f.1.into()),
        }
    });
    Stil {
        farbe: farbe.or_else(|| geerbt.farbe.clone()),
        fett: an("bold", geerbt.fett),
        kursiv: an("italic", geerbt.kursiv),
        unterstrichen: an("underlined", geerbt.unterstrichen),
        durchgestrichen: an("strikethrough", geerbt.durchgestrichen),
        verschleiert: an("obfuscated", geerbt.verschleiert),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// Kurzform: Text, Farbe, Buchstaben der Auszeichnungen
    fn kurz(s: Vec<Stueck>) -> Vec<(String, String, String)> {
        s.into_iter()
            .map(|s| {
                let a = [
                    (s.stil.fett, 'l'),
                    (s.stil.kursiv, 'o'),
                    (s.stil.unterstrichen, 'n'),
                    (s.stil.durchgestrichen, 'm'),
                    (s.stil.verschleiert, 'k'),
                ];
                let a = a.iter().filter(|a| a.0).map(|a| a.1).collect();
                (s.text, s.stil.farbe.unwrap_or_default(), a)
            })
            .collect()
    }

    fn soll(s: &[(&str, &str, &str)]) -> Vec<(String, String, String)> {
        s.iter()
            .map(|(a, b, c)| (a.to_string(), b.to_string(), c.to_string()))
            .collect()
    }

    #[test]
    fn codes() {
        assert_eq!(
            kurz(aus_codes("a§l§nb§Cc§rd§zd§")),
            soll(&[
                ("a", "", ""),
                ("b", "", "ln"),
                ("c", "#ff5555", ""),
                ("dd", "", "")
            ])
        );
        assert_eq!(schlicht(" §aHi\n\u{202e}du\u{7} ", 100), "Hi du");
    }

    #[test]
    fn komponenten() {
        let k = json!({"text": "A", "color": "gold", "bold": true, "clickEvent": {"value": "rm"}, "extra": [
            "B", {"text": "§cC", "bold": false}, {"text": "D", "color": "#ABCDEF", "italic": "true"},
            {"translate": "x.y", "fallback": "E"}, 5
        ]});
        assert_eq!(
            kurz(aus_json(&k)),
            soll(&[
                ("AB", "#ffaa00", "l"),
                ("C", "#ff5555", ""),
                ("D", "#abcdef", "lo"),
                ("E5", "#ffaa00", "l")
            ])
        );
        let liste = json!([{"text": "a", "color": "red"}, "b", {"text": "c", "color": "url(x)"}]);
        assert_eq!(kurz(aus_json(&liste)), soll(&[("abc", "#ff5555", "")]));
        for leer in [json!(null), json!([]), json!({}), json!({"text": {"a": 1}})] {
            assert_eq!(aus_json(&leer), []);
        }
    }

    #[test]
    fn grenzen() {
        assert_eq!(aus_codes(&"x".repeat(100_000))[0].text.len(), ZEICHEN);
        assert!(aus_codes(&"§ax§bx".repeat(50_000)).len() <= STUECKE);
        let mut tief = json!("x");
        for _ in 0..100 {
            tief = json!({"text": "a", "extra": [tief, "b"]});
        }
        assert!(aus_json(&tief).len() == 1);
        let breit = json!({"extra": vec![json!({"text": ""}); 100_000]});
        assert_eq!(aus_json(&breit), []);
    }
}
