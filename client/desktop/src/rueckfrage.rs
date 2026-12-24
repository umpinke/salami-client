//! Native Rückfragen und Dateidialoge. Die Oberfläche kann sie auslösen, aber nicht beantworten.

use crate::fehler::{t, Fehler, R};
use crate::programm::Programm;
use salami_daten::{Bestaetigung, Risiko, RisikoArt};
use std::future::Future;
use std::path::PathBuf;
use tauri_plugin_dialog::{
    DialogExt, FileDialogBuilder, FilePath, MessageDialogButtons, MessageDialogKind,
};
use tokio::sync::oneshot;

/// Mehr passt nicht lesbar in ein Fenster. Lieber ablehnen, als etwas ungezeigt zu bestätigen.
const HOECHSTENS: usize = 3000;

/// Macht unsichtbare und umlenkende Zeichen sichtbar, damit der Text genau das zeigt, was gilt.
pub fn zeigbar(text: &str) -> String {
    let mut raus = String::new();
    for c in text.chars() {
        let versteckt = c.is_control()
            || matches!(c, '\u{ad}' | '\u{61c}' | '\u{115f}' | '\u{1160}' | '\u{180e}' | '\u{200b}'..='\u{200f}'
                | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{3164}' | '\u{feff}' | '\u{ffa0}' | '\u{e0000}'..='\u{e0fff}');
        if versteckt {
            raus.extend(c.escape_unicode());
        } else {
            raus.push(c);
        }
    }
    raus
}

fn risikotext(risiken: &[Risiko]) -> String {
    let zeile = |r: &Risiko| {
        let art = match r.art {
            RisikoArt::Befehl => t("Befehl ausführen", "Run command"),
            RisikoArt::Java => t("Dieses Java benutzen", "Use this Java"),
            RisikoArt::Javaargument => t("Java-Argument", "Java argument"),
            RisikoArt::Spielargument => t("Spiel-Argument", "Game argument"),
            RisikoArt::Ordner => t("Diesen Ordner benutzen", "Use this folder"),
        };
        format!("{art}:\n{}", zeigbar(&r.wert))
    };
    let zeilen: Vec<_> = risiken.iter().map(zeile).collect();
    let kopf = t(
        "Das kann Programme auf deinem Rechner starten oder fremde Ordner benutzen. \
         Bestätige es nur, wenn du es selbst so eingestellt hast.",
        "This can start programs on your computer or use other folders. \
         Only confirm it if you set it up yourself.",
    );
    format!("{kopf}\n\n{}", zeilen.join("\n\n"))
}

impl Programm {
    /// `false` auch dann, wenn der Spieler das Fenster nur schließt. Immer nur eine Frage auf einmal.
    pub async fn fragen(&self, titel: String, text: String, ja: String) -> R<bool> {
        if text.chars().count() > HOECHSTENS {
            return Err(Fehler::eingabe(t(
                "Der Wert ist zu lang für die Rückfrage.",
                "The value is too long to confirm.",
            )));
        }
        let _eine = self.frage.lock().await;
        let (senden, antwort) = oneshot::channel();
        let nein = t("Abbrechen", "Cancel");
        let mut d = self
            .griff
            .dialog()
            .message(text)
            .title(titel)
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancelCustom(ja, nein));
        if let Some(f) = self.fenster() {
            d = d.parent(&f);
        }
        d.show(move |ja| {
            let _ = senden.send(ja);
        });
        Ok(antwort.await.unwrap_or(false))
    }

    /// Versucht `tun` und wiederholt es nach nativer Rückfrage, falls der Kern eine Bestätigung verlangt.
    pub async fn bestaetigt<T, Z>(&self, mut tun: impl FnMut(Option<Bestaetigung>) -> Z) -> R<T>
    where
        Z: Future<Output = salami_app_kern::Ergebnis<T>>,
    {
        use salami_app_kern::Fehler::Daten;
        let risiken = match tun(None).await {
            Err(Daten(salami_daten::Fehler::BestaetigungNoetig { risiken })) => risiken,
            r => return Ok(r?),
        };
        let titel = t("Änderung bestätigen?", "Confirm change?");
        let ja = t("Bestätigen", "Confirm");
        let antwort = self.fragen(titel, risikotext(&risiken), ja).await?;
        let Some(b) = Bestaetigung::erfragen(risiken.clone(), |_| antwort) else {
            return Err(Fehler::abgelehnt(risiken));
        };
        Ok(tun(Some(b)).await?)
    }

    /// Baut einen Dateidialog über dem Hauptfenster.
    pub fn dateidialog(&self, titel: String) -> FileDialogBuilder<tauri::Wry> {
        let d = self.griff.dialog().file().set_title(titel);
        match self.fenster() {
            Some(f) => d.set_parent(&f),
            None => d,
        }
    }

    pub async fn ordner_waehlen(&self, titel: String) -> Option<PathBuf> {
        let d = self.dateidialog(titel);
        ergebnis(|s| d.pick_folder(s)).await.and_then(als_pfad)
    }
}

pub async fn ergebnis<T: Send + 'static>(
    oeffnen: impl FnOnce(Box<dyn FnOnce(Option<T>) + Send>),
) -> Option<T> {
    let (senden, antwort) = oneshot::channel();
    oeffnen(Box::new(move |w| {
        let _ = senden.send(w);
    }));
    antwort.await.ok().flatten()
}

pub fn als_pfad(p: FilePath) -> Option<PathBuf> {
    p.into_path().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rueckfrage_zeigt_alles() {
        assert_eq!(zeigbar("a\nb\0"), "a\\u{a}b\\u{0}");
        assert_eq!(zeigbar("x\u{202e}exe.txt"), "x\\u{202e}exe.txt");
        assert_eq!(zeigbar("C:\\Jörg\\日本"), "C:\\Jörg\\日本");
        let r = Risiko {
            art: RisikoArt::Befehl,
            wert: "rm %s\u{200b}x".into(),
        };
        assert!(risikotext(&[r]).contains("rm %s\\u{200b}x"));
    }
}
