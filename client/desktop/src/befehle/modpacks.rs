use super::programm::datei;
use super::{blockierend, inhalte, P};
use crate::fehler::{sprache, t, Fehler, Handladungen, R};
use crate::programm::{Laufender, Programm};
use crate::rueckfrage::zeigbar;
use salami_app_kern::{Modpackdatei, Packwahl};
use salami_daten::modell::{Herkunft, Profil};
use salami_inhalte::modpack::{Vorschau, Zustimmung};
use salami_inhalte::plattform::Plattform;
use salami_umzug::{Ausgelassen, Auswahl, Groesse, Import, Instanz};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Arc;
use uuid::Uuid;

#[derive(Serialize)]
pub struct Paket {
    paket: Uuid,
    vorschau: Vorschau,
    braucht_zustimmung: bool,
    herkunft: Option<Herkunft>,
}

pub fn ansicht(p: &Programm, m: Modpackdatei) -> Paket {
    let vorschau = m.paket.vorschau().clone();
    Paket {
        braucht_zustimmung: vorschau.braucht_zustimmung(),
        vorschau,
        herkunft: m.herkunft.clone(),
        paket: p.pakete.merken(Arc::new(m)),
    }
}

#[tauri::command]
pub async fn modpack_oeffnen(p: P<'_>, datei: Uuid, vorgang: Uuid) -> R<Paket> {
    let pfad = self::datei(&p, datei)?;
    let v = p.vorgang(vorgang)?;
    let m = p.app().await?.modpack_oeffnen(&pfad, &v).await?;
    Ok(ansicht(&p, m))
}

#[tauri::command]
pub async fn modpack_laden(
    p: P<'_>,
    plattform: Plattform,
    version: String,
    vorgang: Uuid,
) -> R<Paket> {
    let v = p.vorgang(vorgang)?;
    let app = p.app().await?;
    let version = inhalte::version(&app.dienste(&v)?, plattform, version).await?;
    let m = app.modpack_laden(&version, &v).await?;
    Ok(ansicht(&p, m))
}

fn aufzaehlen(titel: String, namen: &[String]) -> Option<String> {
    const ZEILEN: usize = 12;
    let kurz = |n: &String| zeigbar(n).chars().take(90).collect::<String>();
    let mut zeilen: Vec<String> = namen.iter().take(ZEILEN).map(kurz).collect();
    if namen.len() > ZEILEN {
        let mehr = namen.len() - ZEILEN;
        zeilen.push(t(
            format!("… und {mehr} weitere (in der Vorschau)"),
            format!("… and {mehr} more (see the preview)"),
        ));
    }
    (!namen.is_empty()).then(|| format!("{titel} ({}):\n{}", namen.len(), zeilen.join("\n")))
}

fn packtext(v: &Vorschau) -> String {
    let name = zeigbar(&v.name).chars().take(90).collect::<String>();
    let teile = [
        Some(t(
            format!("„{name}“ enthält Programme, Skripte oder Mods, die niemand für dich geprüft hat. Sie können alles auf deinem Rechner tun. Mach nur weiter, wenn du der Quelle vertraust."),
            format!("“{name}” contains programs, scripts or mods that nobody has checked for you. They can do anything on your computer. Only continue if you trust the source."),
        )),
        aufzaehlen(t("Programme und Skripte", "Programs and scripts"), &v.programme),
        aufzaehlen(t("Mods, die Skripte oder Befehle ausführen", "Mods that run scripts or commands"), &v.skript_mods),
        aufzaehlen(t("Unbekannte Mods", "Unknown mods"), &v.unbekannte_mods),
        aufzaehlen(t("Fremde Quellen", "Other sources"), &v.fremde_quellen),
    ];
    teile.into_iter().flatten().collect::<Vec<_>>().join("\n\n")
}

async fn zustimmung(p: &Programm, m: &Modpackdatei) -> R<Option<Zustimmung>> {
    let v = m.paket.vorschau();
    if !v.braucht_zustimmung() {
        return Ok(None);
    }
    let titel = t("Modpack vertrauen?", "Trust this modpack?");
    let ja = p
        .fragen(titel, packtext(v), t("Vertrauen", "Trust"))
        .await?;
    match m.paket.zustimmen(|_| ja) {
        Some(z) => Ok(Some(z)),
        None => Err(Fehler::abgelehnt(vec![])),
    }
}

#[derive(Serialize)]
pub struct Angelegt {
    profil: Profil,
    hand: Option<Handladungen>,
}

#[tauri::command]
pub async fn modpack_anlegen(
    p: P<'_>,
    paket: Uuid,
    name: Option<String>,
    ohne: Vec<Uuid>,
    vorgang: Uuid,
) -> R<Angelegt> {
    let m = p.pakete.holen(paket)?;
    let app = p.app().await?;
    let wahl = Packwahl {
        name,
        ohne,
        zustimmung: zustimmung(&p, &m).await?,
    };
    let v = p.vorgang(vorgang)?;
    let a = app.modpack_anlegen(&m, &wahl, &v).await?;
    let _ = p.pakete.nehmen(paket);
    p.senden("profile_geaendert", ());
    Ok(Angelegt {
        profil: a.profil,
        hand: Handladungen::neu(a.hand),
    })
}

#[derive(Serialize)]
pub struct Umgestellt {
    hand: Option<Handladungen>,
    sicherung: Option<PathBuf>,
}

#[tauri::command]
pub async fn modpack_umstellen(
    p: P<'_>,
    profil: Uuid,
    paket: Uuid,
    ohne: Vec<Uuid>,
    vorgang: Uuid,
) -> R<Umgestellt> {
    let m = p.pakete.holen(paket)?;
    let app = p.app().await?;
    let wahl = Packwahl {
        name: None,
        ohne,
        zustimmung: zustimmung(&p, &m).await?,
    };
    let v = p.vorgang(vorgang)?;
    let (hand, sicherung) = app.modpack_umstellen(profil, &m, &wahl, &v).await?;
    let _ = p.pakete.nehmen(paket);
    p.senden("profile_geaendert", ());
    p.senden("inhalte_geaendert", serde_json::json!({ "profil": profil }));
    Ok(Umgestellt {
        hand: Handladungen::neu(hand),
        sicherung,
    })
}

#[tauri::command]
pub async fn modpack_verwerfen(p: P<'_>, paket: Uuid) -> R<()> {
    let _ = p.pakete.nehmen(paket);
    Ok(())
}

#[derive(Serialize)]
pub struct Instanzansicht {
    instanz: Uuid,
    #[serde(flatten)]
    angaben: Instanz,
}

#[tauri::command]
pub async fn umzug_suchen(p: P<'_>, ordner: Option<Uuid>, vorgang: Uuid) -> R<Vec<Instanzansicht>> {
    let ordner = ordner.map(|o| datei(&p, o)).transpose()?;
    let v: Laufender = p.vorgang(vorgang)?;
    let abbruch = v.abbruch.clone();
    let gefunden = blockierend(move || {
        Ok(match ordner {
            Some(o) => salami_umzug::suchen_in(&o, &abbruch)?,
            None => salami_umzug::suchen(&abbruch)?,
        })
    })
    .await?;
    let ansicht = |angaben: Instanz| Instanzansicht {
        instanz: p.instanzen.merken(angaben.clone()),
        angaben,
    };
    Ok(gefunden.into_iter().map(ansicht).collect())
}

#[derive(Serialize)]
pub struct Warnung {
    art: serde_json::Value,
    text: String,
}

#[derive(Serialize)]
pub struct Umzugsvorschau {
    bereiche: Vec<Groesse>,
    warnungen: Vec<Warnung>,
    ausgelassen: Vec<Ausgelassen>,
}

#[tauri::command]
pub async fn umzug_vorschau(p: P<'_>, instanz: Uuid, vorgang: Uuid) -> R<Umzugsvorschau> {
    let i = p.instanzen.holen(instanz)?;
    let v = p.vorgang(vorgang)?;
    let (daten, abbruch) = (p.app().await?.daten, v.abbruch.clone());
    let fertig = move || Ok(salami_umzug::vorschau(&daten, &i, &abbruch)?);
    let v = blockierend(fertig).await?;
    let warnung = |w: salami_umzug::Warnung| Warnung {
        art: serde_json::json!(w)["art"].take(),
        text: w.text(sprache()),
    };
    Ok(Umzugsvorschau {
        bereiche: v.bereiche,
        warnungen: v.warnungen.into_iter().map(warnung).collect(),
        ausgelassen: v.ausgelassen,
    })
}

#[tauri::command]
pub async fn umzug_importieren(
    p: P<'_>,
    instanz: Uuid,
    auswahl: Auswahl,
    vorgang: Uuid,
) -> R<Import> {
    let i = p.instanzen.holen(instanz)?;
    let v = p.vorgang(vorgang)?;
    let app = p.app().await?;
    let import = app.umziehen(&i, &auswahl, v.umzug(), &v).await?;
    p.senden("profile_geaendert", ());
    Ok(import)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lange_listen_bleiben_lesbar() {
        let viele: Vec<String> = (0..500).map(|i| format!("mod{i}\n.jar")).collect();
        let text = aufzaehlen("Mods".into(), &viele).unwrap();
        assert!(text.starts_with("Mods (500):\nmod0\\u{a}.jar\n"));
        assert!(text.contains("488") && text.chars().count() < 1200);
        assert_eq!(aufzaehlen("Mods".into(), &[]), None);
    }
}
