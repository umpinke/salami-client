//! Das Hauptfenster darf nur während eines Anrufs ans Mikrofon, an die Kamera und den Bildschirm nie.

use crate::programm::{offen, Programm};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{Manager, Webview, WebviewWindow};

/// Etwas mehr, als der Server einen Anruf dauern lässt
const HOECHSTENS: Duration = Duration::from_secs(130 * 60);

#[derive(Default)]
pub struct Mikrofon(Mutex<Option<Instant>>);

impl Mikrofon {
    pub fn erlauben(&self) {
        *offen(&self.0) = Some(Instant::now());
    }

    pub fn sperren(&self) {
        *offen(&self.0) = None;
    }

    fn erlaubt(&self) -> bool {
        offen(&self.0).is_some_and(|ab| ab.elapsed() < HOECHSTENS)
    }
}

pub fn antwort(fenster: Webview, was: PermissionKind) -> PermissionResponse {
    use PermissionKind::*;
    match was {
        Microphone => {
            let p = fenster.try_state::<Arc<Programm>>();
            match p.is_some_and(|p| p.mikrofon.erlaubt()) {
                true => PermissionResponse::Allow,
                false => PermissionResponse::Deny,
            }
        }
        Camera | DisplayCapture | Geolocation | Notifications | Midi | Sensors
        | FileSystemAccess => PermissionResponse::Deny,
        _ => PermissionResponse::Default,
    }
}

/// Was die Bibliothek nicht selbst einstellt
pub fn einrichten(f: &WebviewWindow) -> tauri::Result<()> {
    #[cfg(target_os = "linux")]
    f.with_webview(|w| {
        use webkit2gtk::{SettingsExt, WebViewExt};
        if let Some(s) = WebViewExt::settings(&w.inner()) {
            s.set_enable_media_stream(true);
        }
    })?;
    // Windows merkt sich Antworten sonst im Profil: Dann gälte ein „ja“ für immer und ein „nein“ auch.
    #[cfg(windows)]
    f.with_webview(|w| {
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2PermissionRequestedEventArgs3;
        use webview2_com::PermissionRequestedEventHandler;
        use windows::core::Interface;
        let vergessen = PermissionRequestedEventHandler::create(Box::new(|_, args| {
            if let Some(a) = args {
                let a: ICoreWebView2PermissionRequestedEventArgs3 = a.cast()?;
                unsafe { a.SetSavesInProfile(false)? };
            }
            Ok(())
        }));
        let mut marke = 0;
        let r = unsafe {
            w.controller()
                .CoreWebView2()
                .and_then(|v| v.add_PermissionRequested(&vergessen, &mut marke))
        };
        if let Err(e) = r {
            log::warn!("Mikrofonrecht wird gemerkt: {}", e.code());
        }
    })?;
    let _ = f;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nur_solange_erlaubt() {
        let m = Mikrofon::default();
        assert!(!m.erlaubt());
        m.erlauben();
        assert!(m.erlaubt());
        *offen(&m.0) = Instant::now().checked_sub(HOECHSTENS);
        assert!(!m.erlaubt());
        m.erlauben();
        m.sperren();
        assert!(!m.erlaubt());
    }
}
