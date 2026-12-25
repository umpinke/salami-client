use super::programm::datei;
use super::{blockierend, mischen, spielordner, P};
use crate::bild::{self, ordner_oeffnen, Stelle};
use crate::fehler::{plattformfehler, t, Fehler, Handladungen, Plattformfehler, R};
use crate::programm::{dateiname, Programm};
use crate::rueckfrage::{als_pfad, ergebnis};
use salami_core::java::suche::Fund;
use salami_core::java::{pruefen, Java};
use salami_core::pfade::relativ;
use salami_daten::modell::{InhaltArt, Lader, Profil, Speicher, Spielordner};
use salami_daten::ordner::ordnername;
use salami_daten::papierkorb::Geloeschtes;
use salami_daten::profile::{Auswahl, Kopie, Profilliste};
use salami_inhalte::bestand::eigene_modzahl;
use salami_inhalte::modpack::Format;
use salami_inhalte::plan::Aktualisierung;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use uuid::Uuid;

pub const FELDER: &[&str] = &[
    "name",
    "group",
    "pinned",
    "description",
    "preferred_account_id",
    "client_pack",
    "disabled_pack_mods",
    "loader_version",
];
/// Soviel erlaubt auch ein Profilname.
const NAME_HOECHSTENS: usize = 100;
/// Ohne `java_path`: Den Pfad wählt der Spieler nur nativ.
pub const UNTERFELDER: &[&str] = &[
    "memory",
    "use_custom_java_path",
    "resolution",
    "fullscreen",
    "extra_game_args",
    "custom_jvm_args",
    "quick_play_path",
];

#[tauri::command]
pub async fn profile_liste(p: P<'_>) -> R<Profilliste> {
    Ok(p.app().await?.lesen(|d| d.profile()).await?)
}

#[tauri::command]
/// So viele Mods, wie der Reiter „Mods“ zeigt; das Salami-Paket zählt nicht mit.
pub async fn profile_modzahlen(p: P<'_>) -> R<HashMap<Uuid, usize>> {
    let zaehlen = |d: &salami_daten::Daten| {
        let mut raus = HashMap::new();
        for p in d.profile()?.profile {
            let inhalte = d.inhalte(p.id)?.inhalte;
            let gewaehlt = inhalte.iter().filter(|i| i.kind == InhaltArt::Mod).count();
            // Fehlt der Ordner, zählt nur die Liste.
            let eigene = d.ordner.spielordner(&p).map_or(0, |o| eigene_modzahl(&o));
            raus.insert(p.id, gewaehlt + eigene);
        }
        Ok(raus)
    };
    Ok(p.app().await?.lesen(zaehlen).await?)
}

#[tauri::command]
pub async fn profil_lesen(p: P<'_>, profil: Uuid) -> R<Profil> {
    super::profil(&p.app().await?, profil).await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NeuesProfil {
    name: String,
    minecraft: String,
    lader: Lader,
    #[serde(default)]
    lader_version: Option<String>,
    #[serde(default)]
    gruppe: Option<String>,
    #[serde(default)]
    speicher: Option<Speicher>,
    #[serde(default)]
    gemeinsam: bool,
    salami_pack: bool,
}

/// Wer in der Gruppe schon einen Ordner teilt, gibt ihn vor.
fn gruppenordner(profile: &[Profil], gruppe: &str) -> Spielordner {
    let vorhanden = profile
        .iter()
        .filter(|p| p.group.as_deref() == Some(gruppe))
        .find(|p| matches!(p.game_folder, Spielordner::Gemeinsamer { .. }));
    match vorhanden {
        Some(p) => p.game_folder.clone(),
        None => Spielordner::Gemeinsamer {
            path: format!("groups/{}", ordnername(&gruppe.to_lowercase())),
        },
    }
}

#[tauri::command]
pub async fn profil_anlegen(p: P<'_>, angaben: NeuesProfil) -> R<Profil> {
    let a = angaben;
    let gruppe = a.gruppe.map(|g| g.trim().to_owned());
    let gruppe = gruppe.filter(|g| !g.is_empty());
    if a.gemeinsam && gruppe.is_none() {
        return Err(Fehler::eingabe(t("Gruppe fehlt", "Group missing")));
    }
    let mut neu = Profil::neu(&a.name, &a.minecraft, a.lader);
    neu.loader_version = a.lader_version;
    neu.client_pack = a.salami_pack;
    neu.settings.memory = a.speicher;
    neu.group = gruppe;
    let teilen = a.gemeinsam;
    let app = p.app().await?;
    let neu = app
        .lesen(move |d| {
            if let Some(g) = neu.group.as_deref().filter(|_| teilen) {
                neu.game_folder = gruppenordner(&d.profile()?.profile, g);
            }
            d.anlegen(neu, &[], None)
        })
        .await?;
    p.senden("profile_geaendert", ());
    Ok(neu)
}

#[tauri::command]
pub async fn profil_aendern(p: P<'_>, profil: Uuid, aenderung: Map<String, Value>) -> R<Profil> {
    let app = p.app().await?;
    let neu = move |p: &Profil| mischen(p, &aenderung, FELDER, ("settings", UNTERFELDER));
    // Hier fallen falsche Angaben auf; im Schritt selbst kann danach nichts mehr schiefgehen.
    neu(&super::profil(&app, profil).await?)?;
    let geaendert = p
        .bestaetigt(|b| {
            let (app, neu) = (app.clone(), neu.clone());
            async move {
                let setzen = move |p: &mut Profil| {
                    if let Ok(n) = neu(p) {
                        *p = n;
                    }
                };
                app.profil_aendern(profil, b, setzen).await
            }
        })
        .await?;
    p.senden("profile_geaendert", ());
    Ok(geaendert)
}

#[tauri::command]
pub async fn profil_bild_setzen(
    p: P<'_>,
    profil: Uuid,
    stelle: Stelle,
    datei: Option<Uuid>,
) -> R<Profil> {
    let quelle = datei.map(|d| self::datei(&p, d)).transpose()?;
    let app = p.app().await?;
    let mut alt = super::profil(&app, profil).await?;
    let eigener = app.daten.ordner.eigener(&alt)?;
    let ort = eigener.clone();
    let neu = blockierend(move || {
        quelle
            .map(|q| bild::uebernehmen(&ort, stelle, &q))
            .transpose()
    })
    .await?;
    let setzen = neu.clone();
    let geaendert = app
        .profil_aendern(profil, None, move |p| *stelle.von(p) = setzen.clone())
        .await?;
    if let Some(alt) = stelle
        .von(&mut alt)
        .take()
        .filter(|a| Some(a) != neu.as_ref())
    {
        bild::wegraeumen(&eigener, &alt);
    }
    p.senden("profile_geaendert", ());
    Ok(geaendert)
}

#[tauri::command]
pub async fn profil_loeschen(p: P<'_>, profil: Uuid) -> R<Geloeschtes> {
    let weg = p.app().await?.loeschen(profil).await?;
    p.senden("profile_geaendert", ());
    Ok(weg)
}

#[tauri::command]
pub async fn profil_kopieren(
    p: P<'_>,
    profil: Uuid,
    name: String,
    teile: Option<Vec<String>>,
    vorgang: Uuid,
) -> R<Kopie> {
    let v = p.vorgang(vorgang)?;
    let abbruch = v.abbruch.clone();
    let auswahl = teile.map_or(Auswahl::Alles, Auswahl::Teile);
    let melden = v.kopie();
    let kopieren =
        move |d: &salami_daten::Daten| d.kopieren(profil, &name, &auswahl, &abbruch, &melden);
    let kopie = p.app().await?.lesen(kopieren).await?;
    p.senden("profile_geaendert", ());
    Ok(kopie)
}

#[tauri::command]
pub async fn profil_reparieren(p: P<'_>, profil: Uuid, vorgang: Uuid) -> R<()> {
    let v = p.vorgang(vorgang)?;
    let ergebnis = p.app().await?.reparieren(profil, &v).await;
    p.senden("inhalte_geaendert", serde_json::json!({ "profil": profil }));
    Ok(ergebnis?)
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Ordnereintrag {
    pfad: String,
    ordner: bool,
    bytes: u64,
}

/// Unterordner des Spielordners, ohne über Verknüpfungen hinauszugehen
fn unterordner(wurzel: &Path, rel: &str) -> R<PathBuf> {
    let mut pfad = wurzel.to_owned();
    for teil in relativ(rel).map_err(|_| Fehler::eingabe(rel))?.components() {
        pfad.push(teil);
        let echt = fs::symlink_metadata(&pfad).is_ok_and(|m| m.is_dir());
        if !echt {
            return Err(salami_welten::Fehler::Verschwunden { name: rel.into() }.into());
        }
    }
    Ok(pfad)
}

fn auflisten(wurzel: &Path, rel: Option<&str>) -> R<Vec<Ordnereintrag>> {
    let ordner = match rel {
        Some(r) => unterordner(wurzel, r)?,
        None => wurzel.to_owned(),
    };
    let Ok(eintraege) = fs::read_dir(&ordner) else {
        return Ok(vec![]);
    };
    let vorne = rel.map(|r| format!("{r}/")).unwrap_or_default();
    let mut raus: Vec<_> = eintraege
        .flatten()
        .filter_map(|e| {
            let m = e.metadata().ok()?;
            // Verknüpfungen und Namen, die JSON nicht genau trägt, ließen sich ohnehin nicht auswählen.
            (m.is_dir() || m.is_file()).then_some(())?;
            Some(Ordnereintrag {
                pfad: format!("{vorne}{}", e.file_name().to_str()?),
                ordner: m.is_dir(),
                bytes: if m.is_dir() { 0 } else { m.len() },
            })
        })
        .collect();
    raus.sort_by_cached_key(|e| (!e.ordner, e.pfad.to_lowercase()));
    Ok(raus)
}

fn groesse(ordner: &Path) -> u64 {
    let Ok(eintraege) = fs::read_dir(ordner) else {
        return 0;
    };
    let eine = |e: fs::DirEntry| match e.metadata() {
        Ok(m) if m.is_dir() => groesse(&e.path()),
        Ok(m) if m.is_file() => m.len(),
        _ => 0,
    };
    eintraege.flatten().map(eine).sum()
}

#[tauri::command]
pub async fn profil_dateien(
    p: P<'_>,
    profil: Uuid,
    ordner: Option<String>,
) -> R<Vec<Ordnereintrag>> {
    let wurzel = spielordner(&p.app().await?, profil).await?;
    blockierend(move || auflisten(&wurzel, ordner.as_deref())).await
}

#[tauri::command]
pub async fn profil_groesse(p: P<'_>, profil: Uuid) -> R<u64> {
    let wurzel = spielordner(&p.app().await?, profil).await?;
    blockierend(move || Ok(groesse(&wurzel))).await
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Profilordner {
    Spiel,
    Mods,
    Resourcepacks,
    Shaderpacks,
    Saves,
    Screenshots,
    Logs,
    Absturzberichte,
}

#[tauri::command]
pub async fn profil_ordner_oeffnen(p: P<'_>, profil: Uuid, ordner: Profilordner) -> R<()> {
    let app = p.app().await?;
    let profil = super::profil(&app, profil).await?;
    if let Some(pfad) = app.daten.ordner.vermisst(&profil) {
        return Err(salami_daten::Fehler::OrdnerFehlt { pfad }.into());
    }
    let wurzel = app.daten.ordner.spielordner(&profil)?;
    let ziel = match ordner {
        Profilordner::Spiel => wurzel,
        Profilordner::Mods => wurzel.join("mods"),
        Profilordner::Resourcepacks => wurzel.join("resourcepacks"),
        Profilordner::Shaderpacks => wurzel.join("shaderpacks"),
        Profilordner::Saves => wurzel.join("saves"),
        Profilordner::Screenshots => wurzel.join("screenshots"),
        Profilordner::Logs => wurzel.join("logs"),
        Profilordner::Absturzberichte => wurzel.join("crash-reports"),
    };
    blockierend(move || {
        // Vor dem ersten Spielstart fehlen sie noch.
        let _ = fs::create_dir_all(&ziel);
        ordner_oeffnen(ziel)
    })
    .await
}

#[derive(Serialize)]
pub struct Wechselansicht {
    wechsel: Uuid,
    minecraft: String,
    lader: Lader,
    lader_version: Option<String>,
    bleibt: Vec<String>,
    neu: Vec<Aktualisierung>,
    fehlt: Vec<String>,
    fehler: Vec<Plattformfehler>,
}

#[tauri::command]
pub async fn profil_wechsel_pruefen(
    p: P<'_>,
    profil: Uuid,
    minecraft: String,
    lader: Lader,
    lader_version: Option<String>,
    vorgang: Uuid,
) -> R<Wechselansicht> {
    let v = p.vorgang(vorgang)?;
    let app = p.app().await?;
    let mut w = app
        .wechsel_pruefen(profil, &minecraft, lader, lader_version, &v)
        .await?;
    let fehler = plattformfehler(std::mem::take(&mut w.fehler));
    Ok(Wechselansicht {
        minecraft: w.minecraft.clone(),
        lader: w.lader,
        lader_version: w.lader_version.clone(),
        bleibt: w.bleibt.clone(),
        neu: w.neu.clone(),
        fehlt: w.fehlt.clone(),
        fehler,
        wechsel: p.wechsel.merken((profil, w)),
    })
}

#[tauri::command]
pub async fn profil_wechseln(p: P<'_>, wechsel: Uuid, vorgang: Uuid) -> R<Option<Handladungen>> {
    let v = p.vorgang(vorgang)?;
    let app = p.app().await?;
    let (profil, w) = p.wechsel.nehmen(wechsel)?;
    let hand = app.wechseln(profil, w, &v).await?;
    p.senden("profile_geaendert", ());
    p.senden("inhalte_geaendert", serde_json::json!({ "profil": profil }));
    Ok(Handladungen::neu(hand))
}

#[derive(Serialize)]
pub struct Exportiert {
    name: String,
    ausgelassen: Vec<String>,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Exportformat {
    Salamipack,
    Mrpack,
}

#[tauri::command]
pub async fn profil_exportieren(
    p: P<'_>,
    profil: Uuid,
    format: Exportformat,
    name: String,
    version: String,
    auswahl: Vec<String>,
    vorgang: Uuid,
) -> R<Option<Exportiert>> {
    let app = p.app().await?;
    let name = match name.trim() {
        "" => super::profil(&app, profil).await?.name,
        n if n.chars().count() > NAME_HOECHSTENS || n.contains(char::is_control) => {
            return Err(Fehler::eingabe(t("Name des Packs", "Name of the pack")))
        }
        n => n.to_owned(),
    };
    let (format, endung) = match format {
        Exportformat::Salamipack => (Format::Salamipack, "salamipack"),
        Exportformat::Mrpack => (Format::Mrpack, "mrpack"),
    };
    let vorschlag = format!("{}.{endung}", ordnername(&format!("{name} {version}")));
    let d = p
        .dateidialog(t("Profil exportieren", "Export profile"))
        .set_file_name(vorschlag)
        .add_filter("Modpack", &[endung]);
    let Some(ziel) = ergebnis(|s| d.save_file(s)).await.and_then(als_pfad) else {
        return Ok(None);
    };
    // Nicht jeder Dialog hängt die Endung selbst an.
    let ziel = match ziel.extension() {
        Some(e) if e.eq_ignore_ascii_case(endung) => ziel,
        _ => PathBuf::from(format!("{}.{endung}", ziel.display())),
    };
    let v = p.vorgang(vorgang)?;
    let ausgelassen = app
        .exportieren(
            profil,
            format,
            &name,
            &version,
            &auswahl,
            &ziel,
            Arc::new(v.kopie()),
            &v,
        )
        .await?;
    Ok(Some(Exportiert {
        name: dateiname(&ziel),
        ausgelassen,
    }))
}

#[tauri::command]
pub async fn java_waehlen(p: P<'_>, profil: Uuid) -> R<Option<Java>> {
    let mut d = p.dateidialog(t("Java auswählen", "Choose Java"));
    if cfg!(windows) {
        d = d.add_filter("Java", &["exe"]);
    }
    let Some(pfad) = ergebnis(|s| d.pick_file(s)).await.and_then(als_pfad) else {
        return Ok(None);
    };
    java_eintragen(&p, profil, &pfad).await.map(Some)
}

async fn java_eintragen(p: &Arc<Programm>, profil: Uuid, pfad: &Path) -> R<Java> {
    let app = p.app().await?;
    let java = pruefen(pfad).await?;
    let programm = java.programm.to_string_lossy().into_owned();
    p.bestaetigt(|b| {
        let (app, programm) = (app.clone(), programm.clone());
        async move {
            let setzen = move |p: &mut Profil| {
                p.settings.java_path = Some(programm.clone());
                p.settings.use_custom_java_path = true;
            };
            app.profil_aendern(profil, b, setzen).await
        }
    })
    .await?;
    p.senden("profile_geaendert", ());
    Ok(java)
}

#[derive(Serialize)]
pub struct Javafund {
    /// Für [`java_uebernehmen`]
    java: Uuid,
    #[serde(flatten)]
    fund: Fund,
}

#[tauri::command]
pub async fn java_liste(p: P<'_>) -> R<Vec<Javafund>> {
    let funde = p.app().await?.java_suchen().await;
    let merken = |fund: Fund| Javafund {
        java: p.java_funde.merken(fund.programm.clone()),
        fund,
    };
    Ok(funde.into_iter().map(merken).collect())
}

#[tauri::command]
pub async fn java_uebernehmen(p: P<'_>, profil: Uuid, java: Uuid) -> R<Java> {
    let pfad = p.java_funde.holen(java)?;
    java_eintragen(&p, profil, &pfad).await
}

#[tauri::command]
pub async fn java_testen(p: P<'_>, profil: Uuid) -> R<Java> {
    let e = super::profil(&p.app().await?, profil).await?.settings;
    // Eingeschaltet hat es der Spieler bestätigt; alles andere führen wir nicht aus.
    let java = e.java_path.filter(|_| e.use_custom_java_path);
    let java = java.ok_or_else(|| {
        Fehler::eingabe(t(
            "Es ist kein eigenes Java eingestellt.",
            "No custom Java is set.",
        ))
    })?;
    Ok(pruefen(Path::new(&java)).await?)
}

#[derive(Serialize)]
pub struct Packmod {
    id: String,
    name: String,
    braucht: Vec<String>,
    verfuegbar: bool,
}

#[tauri::command]
pub async fn salami_pack(p: P<'_>, minecraft: String) -> R<Vec<Packmod>> {
    let app = p.app().await?;
    let mods = app.pack().mods.iter().map(|m| Packmod {
        id: m.id.clone(),
        name: m.name.clone(),
        braucht: m.braucht.clone(),
        verfuegbar: m.dateien.iter().any(|d| d.passt(&minecraft)),
    });
    Ok(mods.collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dateien_nur_im_spielordner() {
        let t = tempfile::tempdir().unwrap();
        let w = t.path().join("spiel");
        fs::create_dir_all(w.join("config/a")).unwrap();
        fs::write(w.join("options.txt"), "abc").unwrap();
        fs::write(w.join("config/a/b.toml"), "12345").unwrap();
        let pfade = |r: Option<&str>| -> R<Vec<String>> {
            Ok(auflisten(&w, r)?.into_iter().map(|e| e.pfad).collect())
        };
        assert_eq!(pfade(None).unwrap(), ["config", "options.txt"]);
        assert_eq!(pfade(Some("config/a")).unwrap(), ["config/a/b.toml"]);
        assert_eq!(groesse(&w), 8);
        for boese in ["..", "config/../..", "/etc", "options.txt", "fehlt"] {
            assert!(pfade(Some(boese)).is_err(), "{boese}");
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink("/etc", w.join("raus")).unwrap();
            assert!(pfade(Some("raus")).is_err());
            assert_eq!(pfade(None).unwrap().len(), 2, "Verknüpfungen fehlen");
            assert_eq!(groesse(&w), 8);
        }
    }

    #[test]
    fn gruppe_teilt_den_vorhandenen_ordner() {
        let mut a = Profil::neu("a", "1.21", Lader::Vanilla);
        a.group = Some("Freunde".into());
        let neu = gruppenordner(&[a.clone()], "Freunde");
        let pfad = |p: &str| Spielordner::Gemeinsamer { path: p.into() };
        assert_eq!(neu, pfad("groups/freunde"));
        a.game_folder = pfad("groups/alt");
        assert_eq!(gruppenordner(&[a.clone()], "Freunde"), pfad("groups/alt"));
        assert_eq!(gruppenordner(&[a], "../x"), pfad("groups/_x"));
    }
}
