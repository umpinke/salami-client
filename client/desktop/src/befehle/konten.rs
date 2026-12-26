use super::P;
use crate::fehler::{sprache, R};
use crate::fenster;
use crate::programm::Programm;
use salami_auth::{Anmeldeauftrag, KontoAnsicht, Schritt};
use salami_core::{Abbruch, Sprache};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use uuid::Uuid;

#[derive(Serialize)]
pub struct Konto {
    #[serde(flatten)]
    ansicht: KontoAnsicht,
    neuanmeldung_noetig: bool,
}

#[tauri::command]
pub async fn konten_liste(p: P<'_>) -> R<Vec<Konto>> {
    let lesen = |k: &salami_auth::Kontenverwaltung, _: &salami_auth::Abbruch| {
        k.konten()?
            .into_iter()
            .map(|ansicht| {
                Ok(Konto {
                    neuanmeldung_noetig: k.neuanmeldung_noetig(ansicht.id)?,
                    ansicht,
                })
            })
            .collect()
    };
    Ok(p.app().await?.konto(&Abbruch::new(), lesen).await?)
}

#[derive(Clone, Serialize)]
#[serde(tag = "art", rename_all = "snake_case")]
enum Anmeldeschritt {
    BrowserGeoeffnet { adresse: String },
    BrowserFehlgeschlagen { adresse: String },
    FensterGeoeffnet,
    AntwortErhalten,
}

#[derive(Clone, Serialize)]
struct Anmeldung {
    vorgang: Uuid,
    schritt: Anmeldeschritt,
}

/// Aus Flatpak heraus läuft die Anmeldung immer im Browser.
fn im_browser(app: &salami_app_kern::App) -> R<bool> {
    let gewuenscht = app.einstellungen.laden()?.werte.use_browser_based_login;
    Ok(gewuenscht || std::env::var_os("FLATPAK_ID").is_some())
}

#[tauri::command]
pub async fn konto_anmelden(p: P<'_>, vorgang: Uuid) -> R<Konto> {
    p.stick_fuer_konten()?;
    let v = p.vorgang(vorgang)?;
    let app = p.app().await?;
    let browser = im_browser(&app)?;
    let programm: Arc<Programm> = p.inner().clone();
    let abbruch = v.abbruch.clone();
    // Ab hier heißt ein geschlossenes Fenster nicht mehr „abgebrochen“.
    let beantwortet = Arc::new(AtomicBool::new(false));
    let fertig = beantwortet.clone();
    let ergebnis = app
        .konto(&v.abbruch, move |k, a| {
            let oeffnen = |adresse: &str| {
                if browser {
                    return crate::vomstick::browser(adresse);
                }
                let (abbruch, beantwortet) = (abbruch.clone(), beantwortet.clone());
                fenster::anmeldung_oeffnen(&programm, adresse, move || {
                    if !beantwortet.load(Ordering::SeqCst) {
                        abbruch.cancel();
                    }
                })
            };
            let melden = |s: Schritt| {
                let schritt = match s {
                    Schritt::BrowserGeoeffnet { .. } if !browser => {
                        Anmeldeschritt::FensterGeoeffnet
                    }
                    Schritt::BrowserGeoeffnet { adresse } => {
                        Anmeldeschritt::BrowserGeoeffnet { adresse }
                    }
                    Schritt::BrowserFehlgeschlagen { adresse } => {
                        Anmeldeschritt::BrowserFehlgeschlagen { adresse }
                    }
                    Schritt::AntwortErhalten => {
                        beantwortet.store(true, Ordering::SeqCst);
                        Anmeldeschritt::AntwortErhalten
                    }
                };
                let antwort = matches!(schritt, Anmeldeschritt::AntwortErhalten);
                programm.senden("anmeldung", Anmeldung { vorgang, schritt });
                if antwort {
                    programm.nach_vorn();
                }
            };
            k.anmelden(&Anmeldeauftrag {
                sprache: match sprache() {
                    Sprache::Deutsch => salami_auth::Sprache::Deutsch,
                    Sprache::Englisch => salami_auth::Sprache::Englisch,
                },
                browser: &oeffnen,
                abbruch: a.clone(),
                fortschritt: &melden,
            })
        })
        .await;
    fertig.store(true, Ordering::SeqCst);
    fenster::anmeldung_schliessen(&p.griff);
    let ansicht = ergebnis?;
    p.konten_geaendert(&app).await;
    Ok(Konto {
        ansicht,
        neuanmeldung_noetig: false,
    })
}

#[tauri::command]
pub async fn konto_aktiv_setzen(p: P<'_>, konto: Uuid) -> R<()> {
    let app = p.app().await?;
    app.konto(&Abbruch::new(), move |k, _| k.aktiv_setzen(konto))
        .await?;
    p.konten_geaendert(&app).await;
    Ok(())
}

#[tauri::command]
pub async fn konto_entfernen(p: P<'_>, konto: Uuid) -> R<()> {
    let app = p.app().await?;
    app.konto(&Abbruch::new(), move |k, _| k.entfernen(konto))
        .await?;
    app.salami.konto_entfernt(konto).await;
    p.konten_geaendert(&app).await;
    Ok(())
}
