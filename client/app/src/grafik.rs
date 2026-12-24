//! Windows: das Java des Spiels auf die schnelle Grafikkarte legen.

#[cfg(windows)]
pub fn einstellen(java: &std::path::Path, schnell: bool, meta: &std::path::Path) {
    use std::collections::BTreeSet;
    const SCHNELL: &str = "GpuPreference=2;";
    let Ok(schluessel) =
        windows_registry::CURRENT_USER.create(r"Software\Microsoft\DirectX\UserGpuPreferences")
    else {
        return;
    };
    // Merken, was vom Launcher kam: Nur das darf er beim Ausschalten wieder entfernen.
    let datei = meta.join("grafik.json");
    let gelesen = std::fs::read(&datei).ok();
    let mut unsere: BTreeSet<String> = gelesen
        .and_then(|d| serde_json::from_slice(&d).ok())
        .unwrap_or_default();
    let name = java.to_string_lossy().into_owned();
    let jetzt = schluessel.get_string(&name).ok();
    match (schnell, jetzt) {
        // Hat der Spieler in Windows selbst gewählt, gilt das.
        (true, None) if schluessel.set_string(&name, SCHNELL).is_ok() => {
            unsere.insert(name);
        }
        (false, Some(w)) if w == SCHNELL && unsere.remove(&name) => {
            let _ = schluessel.remove_value(&name);
        }
        _ => return,
    }
    let json = serde_json::to_vec(&unsere).expect("nur Texte");
    let _ = salami_core::datei::schreiben(&datei, &json);
}

#[cfg(not(windows))]
pub fn einstellen(_: &std::path::Path, _: bool, _: &std::path::Path) {}
