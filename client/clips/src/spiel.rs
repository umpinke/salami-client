//! Läuft das Spiel noch, das der Launcher gestartet hat?

use crate::protokoll::Auftrag;
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};

/// Prozessnummern werden wiederverwendet: Nur mit passender Startzeit ist es dasselbe Programm. `0`: nicht prüfen.
pub fn laeuft(a: &Auftrag) -> bool {
    let mut s = System::new();
    let p = Pid::from_u32(a.pid);
    let nur = ProcessesToUpdate::Some(&[p]);
    s.refresh_processes_specifics(nur, true, ProcessRefreshKind::nothing());
    s.process(p)
        .is_some_and(|p| a.gestartet == 0 || p.start_time().abs_diff(a.gestartet) <= 2)
}
