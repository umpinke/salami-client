//! Spielausgabe lesbar machen, schwärzen und schreiben.

use regex_lite::Regex;
use std::borrow::Cow;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

const HOECHSTENS: u64 = 100 << 20;
const EREIGNIS_HOECHSTENS: usize = 1 << 20;

/// Entfernt Geheimnisse und den Benutzernamen in Pfaden.
pub struct Schwaerzer {
    geheim: Vec<String>,
    jwt: Regex,
    zugang: Vec<Regex>,
    heim: Option<String>,
}

impl Schwaerzer {
    pub fn neu(geheim: Vec<String>) -> Self {
        let heim = std::env::var(if cfg!(windows) { "USERPROFILE" } else { "HOME" });
        Self {
            geheim: geheim.into_iter().filter(|g| g.len() >= 8).collect(),
            jwt: Regex::new(r"eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*").unwrap(),
            // Nur lange Werte: „token: ungültig“ soll lesbar bleiben.
            zugang: [
                r#"(?i)(token["']?(?:\s+is\s+|\s*[:=]\s*|\s+)["']?)[A-Za-z0-9._~+/=!*$-]{16,}"#,
                r"(?i)(\bbearer\s+)[A-Za-z0-9._~+/=-]{8,}",
                r#"(?i)([?&](?:code|state)=)[^&\s"']+"#,
            ]
            .map(|m| Regex::new(m).unwrap())
            .into(),
            heim: heim.ok().filter(|h| h.len() > 3),
        }
    }

    pub fn text(&self, text: &str) -> String {
        let mut t = text.to_owned();
        for g in &self.geheim {
            t = t.replace(g, "<geheim>");
        }
        // Nur verdächtige Zeilen genauer ansehen, sonst dauert es bei großen Protokollen zu lange.
        let verdaechtig = |z: &str| {
            ["eyJ", "oken", "OKEN", "earer", "EARER", "code=", "state="]
                .iter()
                .any(|w| z.contains(w))
        };
        if verdaechtig(&t) {
            t = t
                .split_inclusive('\n')
                .map(|z| match verdaechtig(z) {
                    true => Cow::Owned(self.zugangsdaten(z)),
                    false => Cow::Borrowed(z),
                })
                .collect();
        }
        if let Some(h) = &self.heim {
            t = t.replace(h, "~");
        }
        t
    }

    fn zugangsdaten(&self, zeile: &str) -> String {
        let mut z = self.jwt.replace_all(zeile, "<geheim>").into_owned();
        for m in &self.zugang {
            z = m.replace_all(&z, "$1<geheim>").into_owned();
        }
        z
    }

    /// Schwärzt eine fertige Datei des Spiels, falls ein Geheimnis darin steht.
    /// Alte Versionen schreiben den Token selbst in ihr Protokoll.
    pub fn datei(&self, pfad: &Path) {
        let Ok(daten) = fs::read(pfad) else { return };
        let text = String::from_utf8_lossy(&daten);
        if self.geheim.iter().any(|g| text.contains(g)) {
            let _ = crate::datei::schreiben(pfad, self.text(&text).as_bytes());
        }
    }
}

/// Zusätzlich zum Schreiben: vor dem Hochladen auch Kontoname und E-Mail-Adressen entfernen.
pub fn fuer_hochladen(text: &str, kontonamen: &[impl AsRef<str>]) -> String {
    let mut t = Schwaerzer::neu(vec![]).text(text);
    for n in kontonamen
        .iter()
        .map(AsRef::as_ref)
        .filter(|n: &&str| !n.is_empty())
    {
        t = t.replace(n, "<Spieler>");
    }
    let mail = Regex::new(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+").unwrap();
    mail.replace_all(&t, "<E-Mail>").into_owned()
}

/// Übersetzt die XML-Ereignisse der Mojang-Protokollkonfiguration in Textzeilen.
#[derive(Default)]
pub struct Zeilenleser {
    offen: Option<String>,
}

impl Zeilenleser {
    /// Nimmt eine Zeile ohne Zeilenende und liefert fertigen Text.
    pub fn zeile(&mut self, zeile: &str) -> Option<String> {
        let mut puffer = match self.offen.take() {
            Some(mut p) => {
                p.push('\n');
                p.push_str(zeile);
                p
            }
            None if zeile.trim_start().starts_with("<log4j:Event ") => zeile.to_owned(),
            None => return Some(zeile.to_owned()),
        };
        if puffer.trim_end().ends_with("</log4j:Event>") {
            return Some(ereignis(&puffer).unwrap_or(puffer));
        }
        if puffer.len() > EREIGNIS_HOECHSTENS {
            return Some(std::mem::take(&mut puffer));
        }
        self.offen = Some(puffer);
        None
    }

    /// Rest eines Ereignisses, das beim Ende des Spiels nicht fertig war.
    pub fn rest(&mut self) -> Option<String> {
        self.offen.take()
    }
}

fn ereignis(xml: &str) -> Option<String> {
    let kopf = &xml[..xml.find('>')?];
    let attribut = |name: &str| {
        let ab = &kopf[kopf.find(&format!(" {name}=\""))? + name.len() + 3..];
        Some(entschaerfen(&ab[..ab.find('"')?]))
    };
    let inhalt = |name: &str| {
        let ab = xml.find(&format!("<log4j:{name}>"))? + name.len() + 8;
        let bis = xml.rfind(&format!("</log4j:{name}>"))?;
        let roh = xml.get(ab..bis)?.trim();
        let ohne = roh
            .strip_prefix("<![CDATA[")
            .and_then(|r| r.strip_suffix("]]>"));
        Some(match ohne {
            Some(r) => r.replace("]]>]]&gt;<![CDATA[", "]]>"),
            None => entschaerfen(roh),
        })
    };
    let zeit = chrono::DateTime::from_timestamp_millis(attribut("timestamp")?.parse().ok()?)?;
    let mut raus = format!(
        "[{}] [{}/{}] [{}]: {}",
        zeit.with_timezone(&chrono::Local).format("%H:%M:%S"),
        attribut("thread")?,
        attribut("level")?,
        attribut("logger")?,
        inhalt("Message")?
    );
    if let Some(t) = inhalt("Throwable") {
        raus.push('\n');
        raus.push_str(t.trim_end());
    }
    Some(raus)
}

fn entschaerfen(text: &str) -> String {
    text.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

/// Schreibt das Protokoll eines Laufs. Wird es riesig, bleiben nur die letzten zwei Teile.
pub struct Schreiber {
    pfad: PathBuf,
    datei: File,
    laenge: u64,
}

impl Schreiber {
    pub fn neu(pfad: PathBuf) -> io::Result<Self> {
        Ok(Self {
            datei: File::create(&pfad)?,
            pfad,
            laenge: 0,
        })
    }

    pub fn zeile(&mut self, text: &str) -> io::Result<()> {
        if self.laenge > HOECHSTENS {
            fs::rename(&self.pfad, self.pfad.with_extension("vorher.log"))?;
            *self = Self::neu(self.pfad.clone())?;
        }
        self.laenge += text.len() as u64 + 1;
        self.datei.write_all(format!("{text}\n").as_bytes())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn schwaerzen() {
        let s = Schwaerzer::neu(vec!["geheimer-token-123".into(), "kurz".into()]);
        assert_eq!(
            s.text("Session ID is token:geheimer-token-123:ab kurz"),
            "Session ID is token:<geheim>:ab kurz"
        );
        assert_eq!(
            s.text("x eyJhbGciOiJI.eyJ4dWlkIjoi.c2ln_-x y"),
            "x <geheim> y"
        );
        assert_eq!(
            s.text("--accessToken 0123456789abcdef0123 --version 1"),
            "--accessToken <geheim> --version 1"
        );
        assert_eq!(
            s.text(r#"{"refresh_token":"M.C5_BAY.0.U.-abcdefgh","x":1} Authorization: Bearer abcdefghij"#),
            r#"{"refresh_token":"<geheim>","x":1} Authorization: Bearer <geheim>"#
        );
        assert_eq!(
            s.text("http://localhost:1/?code=M.C1_x&state=abc fertig"),
            "http://localhost:1/?code=<geheim>&state=<geheim> fertig"
        );
        for harmlos in ["Unexpected token: }", "a=1 b=2", "Tokenizer started"] {
            assert_eq!(s.text(harmlos), harmlos);
        }
        assert_eq!(
            s.text(&format!("{}/x", std::env::var("HOME").unwrap())),
            "~/x"
        );
        assert_eq!(
            fuer_hochladen("Alex a.b@c.de", &["Alex"]),
            "<Spieler> <E-Mail>"
        );
    }

    #[test]
    fn xml_wird_text() {
        let mut l = Zeilenleser::default();
        assert_eq!(
            l.zeile("[main/INFO]: Fabric").unwrap(),
            "[main/INFO]: Fabric"
        );
        assert!(l.zeile(r#"<log4j:Event logger="a.B" timestamp="1766570000000" level="ERROR" thread="Render &lt;1&gt;">"#).is_none());
        assert!(l.zeile("  <log4j:Message><![CDATA[Zeile 1").is_none());
        assert!(l.zeile("Zeile <2>]]></log4j:Message>").is_none());
        assert!(l
            .zeile("  <log4j:Throwable><![CDATA[java.lang.X\n\tat y]]></log4j:Throwable>")
            .is_none());
        let t = l.zeile("</log4j:Event>").unwrap();
        assert!(
            t.ends_with("[Render <1>/ERROR] [a.B]: Zeile 1\nZeile <2>\njava.lang.X\n\tat y"),
            "{t}"
        );
        assert!(l.zeile("<log4j:Event halb").is_none());
        assert_eq!(l.rest().unwrap(), "<log4j:Event halb");
    }

    #[test]
    fn spieldatei_mit_token() {
        let o = tempfile::tempdir().unwrap();
        let p = o.path().join("latest.log");
        fs::write(&p, "a geheimer-token-123 b").unwrap();
        Schwaerzer::neu(vec!["geheimer-token-123".into()]).datei(&p);
        assert_eq!(fs::read_to_string(&p).unwrap(), "a <geheim> b");
    }
}
