//! Alle Befehle der Brücke, einmal. Dieselben stehen in `permissions/befehle.toml` und in
//! `ui/src/bruecke/befehle.ts`; `tests/bruecke.rs` vergleicht die drei Listen.

macro_rules! alle_befehle {
    ($mit:ident) => {
        $mit![
            programm::programm_start,
            programm::programm_erneut_oeffnen,
            programm::datenbank_zuruecksetzen,
            programm::spieldaten_verlegen,
            programm::sprache_setzen,
            programm::vorgang_abbrechen,
            programm::link_oeffnen,
            programm::text_kopieren,
            programm::datei_waehlen,
            programm::aussen_abholen,
            programm::fenster_zustand,
            programm::fenster_minimieren,
            programm::fenster_maximieren,
            programm::fenster_schliessen,
            programm::fenster_zoom,
            profile::profile_liste,
            profile::profile_modzahlen,
            profile::profil_lesen,
            profile::profil_anlegen,
            profile::profil_aendern,
            profile::profil_bild_setzen,
            profile::profil_loeschen,
            profile::profil_kopieren,
            profile::profil_reparieren,
            profile::profil_dateien,
            profile::profil_groesse,
            profile::profil_ordner_oeffnen,
            profile::profil_wechsel_pruefen,
            profile::profil_wechseln,
            profile::profil_exportieren,
            profile::java_waehlen,
            profile::java_testen,
            profile::salami_pack,
            sicherung::papierkorb_liste,
            sicherung::papierkorb_wiederherstellen,
            sicherung::papierkorb_loeschen,
            sicherung::sicherungen_liste,
            sicherung::sicherung_erstellen,
            sicherung::sicherung_wiederherstellen,
            sicherung::gemeinsame_liste,
            sicherung::gemeinsame_speichern,
            sicherung::gemeinsame_entfernen,
            sicherung::gemeinsame_zuordnungen,
            sicherung::gemeinsame_zuordnen,
            sicherung::gemeinsame_loesen,
            konten::konten_liste,
            konten::konto_anmelden,
            konten::konto_aktiv_setzen,
            konten::konto_entfernen,
            spiel::spiel_starten,
            spiel::laeufe_liste,
            spiel::lauf_beenden,
            spiel::laeufe_beenden,
            spiel::lauf_protokoll,
            spiel::lauf_absturzbericht,
            spiel::lauf_protokoll_hochladen,
            einstellungen::einstellungen_lesen,
            einstellungen::einstellungen_aendern,
            einstellungen::minecraft_versionen,
            einstellungen::lader_versionen,
            inhalte::inhalte_liste,
            inhalte::inhalte_schalten,
            inhalte::inhalte_loeschen,
            inhalte::inhalte_aktualisieren_erlauben,
            inhalte::inhalte_aktualisierungen,
            inhalte::inhalte_aktualisieren,
            inhalte::inhalte_planen,
            inhalte::inhalte_installieren,
            inhalte::eigene_hinzufuegen,
            inhalte::eigene_schalten,
            inhalte::eigene_loeschen,
            inhalte::handladung_pruefen,
            inhalte::handladung_ordner_waehlen,
            inhalte::plattform_suche,
            inhalte::plattform_projekt,
            inhalte::plattform_projekte,
            inhalte::plattform_versionen,
            inhalte::plattform_aenderungen,
            inhalte::plattform_kategorien,
            modpacks::modpack_oeffnen,
            modpacks::modpack_laden,
            modpacks::modpack_anlegen,
            modpacks::modpack_umstellen,
            modpacks::modpack_verwerfen,
            modpacks::umzug_suchen,
            modpacks::umzug_vorschau,
            modpacks::umzug_importieren,
            welten::welten_liste,
            welten::welt_kopieren,
            welten::welt_importieren,
            welten::welt_loeschen,
            welten::welt_ordner_oeffnen,
            welten::server_liste,
            welten::server_speichern,
            welten::server_loeschen,
            welten::server_sortieren,
            welten::server_status,
            welten::screenshots_liste,
            welten::screenshots_loeschen,
            welten::screenshot_kopieren,
            skins::skins_liste,
            skins::skin_hinzufuegen,
            skins::skin_aendern,
            skins::skin_loeschen,
            skins::skin_tragen,
            skins::cape_waehlen,
            skins::aussehen
        ]
    };
}

macro_rules! als_namen {
    ($($bereich:ident::$name:ident),*) => { &[$(stringify!($name)),*] };
}

macro_rules! als_empfaenger {
    ($($bereich:ident::$name:ident),*) => {
        tauri::generate_handler![$(crate::befehle::$bereich::$name),*]
    };
}

pub const NAMEN: &[&str] = alle_befehle!(als_namen);

pub fn empfaenger() -> impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static {
    alle_befehle!(als_empfaenger)
}
