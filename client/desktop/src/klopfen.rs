//! Macht auf einen Anruf aufmerksam, wenn der Launcher nicht vorne ist: Taskleiste und Systemmeldung.
//! Der Fokus bleibt, wo er ist; ein laufendes Spiel merkt nichts davon.

use crate::fehler::t;
use crate::programm::{offen, Programm};
use salami_dienste::{Anruf, Klingelende};
use std::sync::{Arc, Mutex};
use tauri::UserAttentionType;

/// So lange klingelt es beim Server.
const KLINGELT: i32 = 30_000;
const VERPASST: i32 = 10_000;

#[derive(Default)]
pub struct Klopfen(Mutex<Option<Meldung>>);

struct Meldung {
    anruf: String,
    name: String,
    /// Nummer beim System, sobald sie zu sehen ist; damit lässt sie sich ersetzen und schließen.
    nummer: Option<u32>,
}

#[derive(Debug, PartialEq)]
enum Danach {
    /// Nichts zu tun: ein anderer Anruf oder gar keine Meldung
    Nichts,
    Schliessen(Option<u32>),
    Verpasst(Option<u32>, String),
}

impl Klopfen {
    fn beginnt(&self, anruf: &str, name: &str) {
        *offen(&self.0) = Some(Meldung {
            anruf: anruf.into(),
            name: name.into(),
            nummer: None,
        });
    }

    /// `false`: Der Anruf war schon vorbei, als die Meldung erschien.
    fn zu_sehen(&self, anruf: &str, nummer: u32) -> bool {
        match &mut *offen(&self.0) {
            Some(m) if m.anruf == anruf => {
                m.nummer = Some(nummer);
                true
            }
            _ => false,
        }
    }

    fn vorbei(&self, anruf: &str, grund: Klingelende) -> Danach {
        let mut da = offen(&self.0);
        if da.as_ref().is_none_or(|m| m.anruf != anruf) {
            return Danach::Nichts;
        }
        let m = da.take().expect("gerade geprüft");
        match grund {
            Klingelende::Timeout | Klingelende::Canceled => Danach::Verpasst(m.nummer, m.name),
            _ => Danach::Schliessen(m.nummer),
        }
    }
}

pub fn anruf(p: &Arc<Programm>, a: &Anruf) {
    match a {
        Anruf::Klingelt { anruf, von } => {
            let Some(f) = p.fenster() else { return };
            let vorne = f.is_focused().unwrap_or(false) && f.is_visible().unwrap_or(true);
            if vorne {
                return;
            }
            let _ = f.request_user_attention(Some(UserAttentionType::Critical));
            p.klopfen.beginnt(anruf, &von.name);
            let (p, anruf, name) = (p.clone(), anruf.clone(), von.name.clone());
            nebenher(move || {
                let text = t("ruft dich an", "is calling you");
                let gilt = |nummer| p.klopfen.zu_sehen(&anruf, nummer);
                system::zeigen(&name, &text, None, KLINGELT, gilt, || p.nach_vorn())
            });
        }
        Anruf::Vorbei { anruf, grund } => {
            let danach = p.klopfen.vorbei(anruf, *grund);
            if danach == Danach::Nichts {
                return;
            }
            if let Some(f) = p.fenster() {
                let _ = f.request_user_attention(None);
            }
            let p = p.clone();
            nebenher(move || match danach {
                Danach::Verpasst(nummer, name) => {
                    let text = t("hat dich angerufen", "called you");
                    system::zeigen(&name, &text, nummer, VERPASST, |_| true, || p.nach_vorn())
                }
                Danach::Schliessen(Some(nummer)) => system::schliessen(nummer),
                _ => Ok(()),
            });
        }
    }
}

/// Das System kann beim Zeigen trödeln, und auf einen Klick wird gewartet.
fn nebenher<F: std::fmt::Display>(arbeit: impl FnOnce() -> Result<(), F> + Send + 'static) {
    let faden = std::thread::Builder::new().name("systemmeldung".into());
    let gestartet = faden.spawn(|| {
        if let Err(f) = arbeit() {
            log::debug!("Systemmeldung: {f}");
        }
    });
    if let Err(e) = gestartet {
        log::debug!("Systemmeldung: {e}");
    }
}

#[cfg(target_os = "linux")]
mod system {
    use crate::fehler::t;
    use std::collections::HashMap;
    use zbus::blocking::{Connection, Proxy};
    use zbus::zvariant::Value;

    const ORT: &str = "/org/freedesktop/Notifications";
    const DIENST: &str = "org.freedesktop.Notifications";

    /// Kehrt erst zurück, wenn die Meldung weg ist.
    pub fn zeigen(
        titel: &str,
        text: &str,
        ersetzt: Option<u32>,
        ms: i32,
        gilt: impl FnOnce(u32) -> bool,
        geklickt: impl Fn(),
    ) -> zbus::Result<()> {
        let c = Connection::session()?;
        let p = Proxy::new(&c, DIENST, ORT, DIENST)?;
        // Vor dem Zeigen, damit kein Klick verloren geht.
        let signale = p.receive_all_signals()?;
        let aktionen = ["default", &t("Zeigen", "Show")];
        let extra = HashMap::<&str, Value>::new();
        let ersetzt = ersetzt.unwrap_or(0);
        let (app, bild) = ("Salami Client", "salami-client");
        let alles = (app, ersetzt, bild, titel, text, &aktionen[..], extra, ms);
        let nummer: u32 = p.call("Notify", &alles)?;
        if !gilt(nummer) {
            return p.call("CloseNotification", &nummer);
        }
        for s in signale {
            let kopf = s.header();
            let inhalt = s.body();
            match kopf.member().map(|m| m.as_str()) {
                Some("ActionInvoked") => {
                    let (n, was): (u32, String) = inhalt.deserialize()?;
                    if n == nummer && was == "default" {
                        geklickt();
                    }
                }
                Some("NotificationClosed") => {
                    let (n, _): (u32, u32) = inhalt.deserialize()?;
                    if n == nummer {
                        break;
                    }
                }
                _ => {}
            }
        }
        Ok(())
    }

    pub fn schliessen(nummer: u32) -> zbus::Result<()> {
        let c = Connection::session()?;
        Proxy::new(&c, DIENST, ORT, DIENST)?.call("CloseNotification", &nummer)
    }
}

/// Hier gibt es keine Nummern: Eine Meldung geht von selbst weg, und ein Klick darauf tut nichts.
#[cfg(not(target_os = "linux"))]
mod system {
    use notify_rust::{error::Result, Notification};

    pub fn zeigen(
        titel: &str,
        text: &str,
        _: Option<u32>,
        ms: i32,
        _: impl FnOnce(u32) -> bool,
        _: impl Fn(),
    ) -> Result<()> {
        let mut n = Notification::new();
        n.summary(titel).body(text).appname("Salami Client");
        n.timeout(ms);
        // Unter dieser Kennung legt der Installer den Eintrag im Startmenü an; sonst zeigt Windows nichts.
        #[cfg(windows)]
        n.app_id(KENNUNG);
        #[cfg(target_os = "macos")]
        let _ = notify_rust::set_application(KENNUNG);
        n.show().map(drop)
    }

    const KENNUNG: &str = "dev.salamiclient.launcher";

    pub fn schliessen(_: u32) -> Result<()> {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nur_der_klingelnde_anruf_zaehlt() {
        let k = Klopfen::default();
        assert_eq!(k.vorbei("a", Klingelende::Timeout), Danach::Nichts);
        k.beginnt("a", "Anna");
        assert!(k.zu_sehen("a", 7));
        assert_eq!(k.vorbei("b", Klingelende::Timeout), Danach::Nichts);
        let verpasst = Danach::Verpasst(Some(7), "Anna".into());
        assert_eq!(k.vorbei("a", Klingelende::Canceled), verpasst);
        assert!(!k.zu_sehen("a", 8), "schon vorbei");
        k.beginnt("c", "Ben");
        assert_eq!(
            k.vorbei("c", Klingelende::Answered),
            Danach::Schliessen(None)
        );
    }
}
