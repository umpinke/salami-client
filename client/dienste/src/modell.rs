//! Einträge der Kataloge prüfen, mit denselben Grenzen wie der Server (`server/capes/{catalog,hats,belts,emotes}.mjs`)
//! und das Spiel. Was nicht passt, fehlt im Katalog; Unbekanntes fällt weg.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Grund fürs Protokoll
pub(crate) type Pruefung<T = ()> = Result<T, &'static str>;
pub type Namen = BTreeMap<String, String>;
type Vektor = [f64; 3];

const TEILE: usize = 32;
const WUERFEL: usize = 64;
const EBENEN: usize = 3;
const PIXEL: f64 = 32.0;
const BILDPUNKTE: usize = 6000;
const SEKUNDEN: f64 = 15.0;
const FLAECHEN: [&str; 6] = ["front", "back", "left", "right", "top", "bottom"];
const GLIEDER: [&str; 5] = ["head", "right_arm", "left_arm", "right_leg", "left_leg"];
const KURVEN: [&str; 7] = ["sine", "linear", "in", "out", "back", "bounce", "hold"];
/// So weit beugt sich ein Ellbogen oder Knie, in Grad.
const BEUGUNG: f64 = 130.0;
/// So weit dreht sich die Taille: vor und zurück, um die Hochachse, zur Seite.
const TAILLE: Vektor = [100.0, 45.0, 60.0];
const PARTIKEL: [&str; 9] = [
    "portal", "soul", "enchant", "flame", "smoke", "heart", "note", "snow", "spark",
];

pub(crate) fn kennung(id: &str) -> bool {
    (1..=24).contains(&id.len())
        && id
            .bytes()
            .all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'_'))
}

pub(crate) fn farbe(f: &str) -> bool {
    f.len() == 7 && f.starts_with('#') && f[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

pub(crate) fn namen(n: &Namen, laenge: usize) -> Pruefung {
    let sprache = |s: &str| {
        let teil =
            |t: &str| (2..=3).contains(&t.len()) && t.bytes().all(|b| b.is_ascii_lowercase());
        s.split_once('_').is_some_and(|(a, b)| teil(a) && teil(b))
    };
    let text = |t: &str| {
        !t.trim().is_empty()
            && t.encode_utf16().count() <= laenge
            && !t.chars().any(|c| c.is_control() || c == '§')
    };
    let gut =
        n.contains_key("en_us") && n.len() <= 12 && n.iter().all(|(s, t)| sprache(s) && text(t));
    gut.then_some(()).ok_or("Namen")
}

fn zahl(z: f64, von: f64, bis: f64) -> Pruefung {
    (von..=bis).contains(&z).then_some(()).ok_or("Zahl")
}

fn wahlweise(z: Option<f64>, von: f64, bis: f64) -> Pruefung {
    z.map_or(Ok(()), |z| zahl(z, von, bis))
}

fn vektor(v: &Option<Vektor>, von: f64, bis: f64) -> Pruefung {
    v.iter().flatten().try_for_each(|z| zahl(*z, von, bis))
}

fn eins_von(wert: &Option<String>, erlaubt: &[&str]) -> Pruefung {
    let gut = wert.as_ref().is_none_or(|w| erlaubt.contains(&w.as_str()));
    gut.then_some(()).ok_or("unbekannter Wert")
}

fn hoechstens(n: usize, grenze: usize) -> Pruefung {
    (n <= grenze).then_some(()).ok_or("zu viele Teile")
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Textur {
    pub palette: BTreeMap<char, String>,
    pub rows: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub texel: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fit: Option<bool>,
}
type Texturen = BTreeMap<String, Textur>;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Bezug {
    Alle(String),
    JeFlaeche(BTreeMap<String, String>),
}

/// Ein Teil ohne Würfel hat beim Server keine Farbe; hier steht dann Schwarz.
fn schwarz() -> String {
    "#000000".into()
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Teil {
    #[serde(default = "schwarz")]
    pub color: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at: Option<Vektor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rot: Option<Vektor>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub boxes: Vec<[f64; 6]>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub texture: Option<Bezug>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub parts: Vec<Teil>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub swing: Option<Vektor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub follow: Option<String>,
}

struct Zaehler<'a> {
    texturen: &'a Texturen,
    /// Kleinster Winkel beim Schwingen; `None`: hier schwingt nichts
    schwung: Option<f64>,
    folgen: bool,
    teile: usize,
    wuerfel: usize,
    schwuenge: usize,
    punkte: usize,
}

fn texturen(t: &Texturen) -> Pruefung {
    hoechstens(t.len(), 16)?;
    for (name, t) in t {
        let zeichen = |c: &char| c.is_ascii_graphic() && *c != '.';
        let gut = kennung(name)
            && (1..=24).contains(&t.palette.len())
            && t.palette.iter().all(|(c, f)| zeichen(c) && farbe(f))
            && (1..=32).contains(&t.rows.len())
            && (1..=32).contains(&t.rows[0].len())
            && t.rows.iter().all(|r| {
                r.len() == t.rows[0].len()
                    && r.chars().all(|c| c == '.' || t.palette.contains_key(&c))
            });
        if !gut {
            return Err("Textur");
        }
        wahlweise(t.texel, 0.25, 8.0)?;
    }
    Ok(())
}

fn modell(teile: &mut [Teil], t: &Texturen, schwung: Option<f64>, folgen: bool) -> Pruefung {
    let mut z = Zaehler {
        texturen: t,
        schwung,
        folgen,
        teile: 0,
        wuerfel: 0,
        schwuenge: 0,
        punkte: 0,
    };
    for teil in teile {
        teil.pruefen(1, &mut z)?;
    }
    (z.wuerfel > 0).then_some(()).ok_or("kein Würfel")
}

impl Teil {
    fn pruefen(&mut self, ebene: usize, z: &mut Zaehler) -> Pruefung {
        z.teile += 1;
        z.wuerfel += self.boxes.len();
        hoechstens(ebene, EBENEN)?;
        hoechstens(z.teile, TEILE)?;
        hoechstens(z.wuerfel, WUERFEL)?;
        if self.boxes.is_empty() && self.parts.is_empty() || !farbe(&self.color) {
            return Err("Teil");
        }
        vektor(&self.at, -PIXEL, PIXEL)?;
        vektor(&self.rot, -360.0, 360.0)?;
        for b in &self.boxes {
            b[..3].iter().try_for_each(|w| zahl(*w, -PIXEL, PIXEL))?;
            b[3..].iter().try_for_each(|w| zahl(*w, 0.05, PIXEL))?;
        }
        // Ohne Texturen kennt der Eintrag weder „texture“ noch „swing“.
        if z.texturen.is_empty() || self.boxes.is_empty() {
            self.texture = None;
        }
        self.swing = self.swing.filter(|_| !z.texturen.is_empty());
        match (self.swing, z.schwung) {
            (Some(_), None) => self.swing = None,
            (Some(_), Some(ab)) => {
                z.schwuenge += 1;
                hoechstens(z.schwuenge, 4)?;
                vektor(&self.swing, ab, 45.0)?;
                hoechstens(ebene, 1)?;
            }
            _ => {}
        }
        if ebene > 1 || !z.folgen {
            self.follow = None;
        }
        eins_von(&self.follow, &GLIEDER)?;
        if let Some(b) = &self.texture {
            for w in &self.boxes {
                z.punkte += punkte(w, b, z.texturen)?;
            }
            hoechstens(z.punkte, BILDPUNKTE)?;
        }
        self.parts
            .iter_mut()
            .try_for_each(|t| t.pruefen(ebene + 1, z))
    }
}

/// Bildpunkte aller texturierten Flächen eines Würfels; Namen müssen in `texturen` stehen.
fn punkte(w: &[f64; 6], b: &Bezug, texturen: &Texturen) -> Pruefung<usize> {
    let je = match b {
        Bezug::Alle(n) => BTreeMap::from([("all".to_owned(), n.clone())]),
        Bezug::JeFlaeche(m) => m.clone(),
    };
    let gut = je
        .iter()
        .all(|(f, n)| (f == "all" || FLAECHEN.contains(&f.as_str())) && texturen.contains_key(n));
    if !gut {
        return Err("Textur fehlt");
    }
    let [_, _, _, breite, hoehe, tiefe] = *w;
    let schritte = |laenge: f64, texel: f64| (laenge / texel - 0.001).ceil().max(1.0) as usize;
    let mut n = 0;
    for f in FLAECHEN {
        let Some(t) = je.get(f).or_else(|| je.get("all")).map(|n| &texturen[n]) else {
            continue;
        };
        let quer = if matches!(f, "left" | "right") {
            tiefe
        } else {
            breite
        };
        let hoch = if matches!(f, "top" | "bottom") {
            tiefe
        } else {
            hoehe
        };
        let texel = t.texel.unwrap_or(1.0);
        n += match t.fit {
            Some(true) => t.rows[0].len() * t.rows.len(),
            _ => schritte(quer, texel) * schritte(hoch, texel),
        };
    }
    Ok(n)
}

/// Hut, Buddy, Gürtel oder Flügel. Welche Felder gelten, entscheidet die Art.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Teilmodell {
    pub id: String,
    pub names: Namen,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reward: Option<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub textures: Texturen,
    pub parts: Vec<Teil>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub anchor: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub slot: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub covers: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scale: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub glow: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bob: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sway: Option<f64>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Modellart {
    Hut,
    Buddy,
    Guertel,
    Fluegel,
}

pub(crate) const HUTPLAETZE: [&str; 3] = ["head", "face", "top"];
const GUERTELPLAETZE: [&str; 4] = ["neck", "back", "hip", "tail"];

impl Teilmodell {
    pub(crate) fn pruefen(&mut self, art: Modellart) -> Pruefung {
        if !kennung(&self.id)
            || self.id == "none"
            || self.reward.as_ref().is_some_and(|r| !kennung(r))
        {
            return Err("Kennung");
        }
        namen(&self.names, 24)?;
        texturen(&self.textures)?;
        let schwung = match art {
            Modellart::Guertel => Some(0.0),
            Modellart::Fluegel => Some(-45.0),
            _ => None,
        };
        modell(&mut self.parts, &self.textures, schwung, false)?;
        wahlweise(self.scale, 0.1, 3.0)?;
        wahlweise(self.bob, 0.0, 4.0)?;
        wahlweise(self.sway, 0.0, 45.0)?;
        if art != Modellart::Hut {
            self.anchor = None;
            self.covers.clear();
        }
        if matches!(art, Modellart::Guertel | Modellart::Fluegel) {
            (self.bob, self.sway) = (None, None);
        }
        eins_von(&self.anchor, &["head", "shoulder"])?;
        match art {
            Modellart::Hut => eins_von(&self.slot, &HUTPLAETZE)?,
            Modellart::Guertel => eins_von(&self.slot, &GUERTELPLAETZE)?,
            _ => self.slot = None,
        }
        hoechstens(self.covers.len(), 3)?;
        self.covers
            .iter()
            .all(|c| HUTPLAETZE.contains(&c.as_str()))
            .then_some(())
            .ok_or("Platz")
    }
}

/// Ellbogen oder Knie: Grad, wahlweise mit Richtung (0: wie der Körper es kann, 90: zur Körpermitte)
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Beugung {
    Grad(f64),
    Gerichtet([f64; 2]),
}

impl Beugung {
    /// Kürzeste Schreibweise wie beim Server; `None`: gestreckt
    fn pruefen(self) -> Pruefung<Option<Self>> {
        let [grad, richtung] = match self {
            Self::Grad(g) => [g, 0.0],
            Self::Gerichtet(b) => b,
        };
        zahl(grad, 0.0, BEUGUNG)?;
        zahl(richtung, -180.0, 180.0)?;
        Ok(match (grad, richtung) {
            (0.0, _) => None,
            (_, 0.0) => Some(Self::Grad(grad)),
            _ => Some(Self::Gerichtet([grad, richtung])),
        })
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Schluesselbild {
    pub t: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pos: Option<Vektor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rot: Option<Vektor>,
    /// Nur Arme und Beine
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bend: Option<Beugung>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub curve: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Spur {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cycle: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ease: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pivot: Option<f64>,
    pub keys: Vec<Schluesselbild>,
}
type Spuren = BTreeMap<String, Spur>;

#[derive(Clone, Copy, PartialEq)]
enum Spurart {
    Kopf,
    Glied,
    Taille,
    GanzeFigur,
}

impl Spur {
    fn pruefen(&mut self, art: Spurart) -> Pruefung {
        wahlweise(self.cycle, 0.1, SEKUNDEN)?;
        eins_von(&self.base, &["none", "current", "head"])?;
        eins_von(&self.ease, &["sine", "linear"])?;
        wahlweise(self.pivot, -8.0, 24.0)?;
        if !(1..=32).contains(&self.keys.len()) {
            return Err("Schlüsselbilder");
        }
        let mut davor = -1.0;
        for k in &mut self.keys {
            zahl(k.t, 0.0, SEKUNDEN)?;
            if k.t <= davor || self.cycle.is_some_and(|c| k.t >= c) {
                return Err("Zeiten");
            }
            davor = k.t;
            eins_von(&k.curve, &KURVEN)?;
            if art == Spurart::GanzeFigur {
                vektor(&k.pos, -64.0, 64.0)?;
                vektor(&k.rot, -1080.0, 1080.0)?;
            } else {
                k.pos = None;
                let rot = k.rot.ok_or("Winkel fehlt")?;
                let grenzen = match art {
                    Spurart::Taille => TAILLE,
                    _ => [720.0; 3],
                };
                rot.iter()
                    .zip(grenzen)
                    .try_for_each(|(w, g)| zahl(*w, -g, g))?;
            }
            k.bend = match (k.bend, art) {
                (Some(_), Spurart::Kopf) => return Err("Kopf ohne Gelenk"),
                (Some(b), Spurart::Glied) => b.pruefen()?,
                _ => None,
            };
        }
        if matches!(art, Spurart::GanzeFigur | Spurart::Taille) {
            (self.base, self.ease) = (None, None);
        }
        if art != Spurart::GanzeFigur {
            self.pivot = None;
        }
        Ok(())
    }
}

fn spuren(s: &mut Spuren) -> Pruefung {
    s.iter_mut().try_for_each(|(glied, s)| {
        if !GLIEDER.contains(&glied.as_str()) {
            return Err("Körperteil");
        }
        s.pruefen(match glied.as_str() {
            "head" => Spurart::Kopf,
            _ => Spurart::Glied,
        })
    })
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Partikel {
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub on: Option<String>,
    /// Hälfte am Gelenk: `upper` oder `lower`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub half: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at: Option<Vektor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rate: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spread: Option<f64>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Requisite {
    pub on: String,
    /// Hälfte am Gelenk: `upper` oder `lower`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub half: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at: Option<Vektor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rot: Option<Vektor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scale: Option<f64>,
    pub parts: Vec<Teil>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Wurf {
    pub t: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speed: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub up: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gravity: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scale: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spin: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub impact: Option<String>,
    pub parts: Vec<Teil>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Verwandlung {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scale: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hop: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hop_cycle: Option<f64>,
    pub parts: Vec<Teil>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub tracks: Spuren,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Emote {
    pub id: String,
    pub names: Namen,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reward: Option<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub textures: Texturen,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration: Option<f64>,
    #[serde(default, rename = "loop", skip_serializing_if = "Option::is_none")]
    pub endlos: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<f64>,
    pub tracks: Spuren,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub body: Option<Spur>,
    /// Dreht Brust, Kopf und Arme gegen die Hüfte.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub waist: Option<Spur>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub particles: Vec<Partikel>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub props: Vec<Requisite>,
    #[serde(default, rename = "throw", skip_serializing_if = "Option::is_none")]
    pub wurf: Option<Wurf>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub costume: Option<Verwandlung>,
}

fn spanne(von: Option<f64>, bis: Option<f64>) -> Pruefung {
    wahlweise(von, 0.0, SEKUNDEN)?;
    wahlweise(bis, 0.0, SEKUNDEN)?;
    let gut = bis.is_none_or(|b| b > von.unwrap_or(0.0));
    gut.then_some(()).ok_or("Zeitspanne")
}

fn koerperteil(on: &str, haelfte: &Option<String>) -> Pruefung {
    let gut = on == "body" || GLIEDER.contains(&on);
    if !gut || on == "head" && haelfte.is_some() {
        return Err("Körperteil");
    }
    eins_von(haelfte, &["upper", "lower"])
}

impl Emote {
    pub(crate) fn pruefen(&mut self) -> Pruefung {
        if !kennung(&self.id) || self.reward.as_ref().is_some_and(|r| !kennung(r)) {
            return Err("Kennung");
        }
        namen(&self.names, 24)?;
        texturen(&self.textures)?;
        if self.endlos == Some(true) {
            self.duration = None;
        } else {
            self.endlos = None;
            zahl(self.duration.ok_or("Dauer fehlt")?, 0.2, SEKUNDEN)?;
        }
        wahlweise(self.icon, 0.0, SEKUNDEN)?;
        if self.tracks.is_empty() {
            return Err("Bewegung fehlt");
        }
        spuren(&mut self.tracks)?;
        if let Some(b) = &mut self.body {
            b.pruefen(Spurart::GanzeFigur)?;
        }
        if let Some(t) = &mut self.waist {
            t.pruefen(Spurart::Taille)?;
        }
        hoechstens(self.particles.len(), 6)?;
        for p in &self.particles {
            if !PARTIKEL.contains(&p.kind.as_str()) {
                return Err("Partikel");
            }
            spanne(p.from, p.to)?;
            koerperteil(p.on.as_deref().unwrap_or("body"), &p.half)?;
            vektor(&p.at, -PIXEL, PIXEL)?;
            wahlweise(p.rate, 1.0, 40.0)?;
            wahlweise(p.spread, 0.0, PIXEL)?;
        }
        hoechstens(self.props.len(), 8)?;
        let t = &self.textures;
        for p in &mut self.props {
            koerperteil(&p.on, &p.half)?;
            spanne(p.from, p.to)?;
            vektor(&p.at, -PIXEL, PIXEL)?;
            vektor(&p.rot, -360.0, 360.0)?;
            wahlweise(p.scale, 0.1, 3.0)?;
            modell(&mut p.parts, t, None, false)?;
        }
        if let Some(w) = &mut self.wurf {
            zahl(w.t, 0.0, SEKUNDEN)?;
            wahlweise(w.speed, 0.1, 3.0)?;
            wahlweise(w.up, 0.0, 1.0)?;
            wahlweise(w.gravity, 0.0, 0.2)?;
            wahlweise(w.scale, 0.1, 3.0)?;
            wahlweise(w.spin, 0.0, 90.0)?;
            eins_von(&w.impact, &["none", "snow", "poof"])?;
            modell(&mut w.parts, t, None, false)?;
        }
        if let Some(c) = &mut self.costume {
            wahlweise(c.scale, 0.1, 3.0)?;
            wahlweise(c.hop, 0.0, 8.0)?;
            wahlweise(c.hop_cycle, 0.1, SEKUNDEN)?;
            modell(&mut c.parts, t, None, true)?;
            spuren(&mut c.tracks)?;
        }
        Ok(())
    }
}
