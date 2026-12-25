#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Muss vor allem anderen stehen, sonst startet kein Spiel.
    salami_core::begleiter::aufruf();
    salami_clips::prozess::aufruf();
    salami_desktop::starten();
}
