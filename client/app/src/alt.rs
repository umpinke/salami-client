//! Spiele, die der alte Launcher vor dem Update gestartet hat (`processes.json`). Nur lesen.

use serde_json::Value;
use std::path::Path;
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
use uuid::Uuid;

/// Der alte Launcher notiert den Beginn vor dem Einrichten, das kann dauern.
const EINRICHTEN: i64 = 3600;
/// Rundung und Uhr
const SPIEL: i64 = 10;

#[derive(Debug, PartialEq)]
pub struct AltesSpiel {
    /// Fehlt, wenn die Angabe unlesbar ist; dann kann es jedes Profil sein.
    pub profil: Option<Uuid>,
}

pub fn laufende(wurzel: &Path) -> Vec<AltesSpiel> {
    let Ok(roh) = std::fs::read(wurzel.join("processes.json")) else {
        return vec![];
    };
    let Ok(j) = serde_json::from_slice::<Value>(&roh) else {
        return vec![];
    };
    let mut l = vec![];
    sammeln(&j, &mut l);
    l
}

/// Liste, Objekt nach Kennung oder beides eine Ebene tiefer: Die Einträge erkennt man an `pid`.
fn sammeln(j: &Value, raus: &mut Vec<AltesSpiel>) {
    match j {
        Value::Array(l) => l.iter().for_each(|j| sammeln(j, raus)),
        Value::Object(o) => match o.get("pid").and_then(Value::as_u64) {
            Some(pid) => {
                let zu_ende = match &o.get("state") {
                    Some(Value::String(s)) => matches!(s.as_str(), "Stopped" | "Crashed"),
                    Some(Value::Object(z)) => z.contains_key("Crashed"),
                    _ => false,
                };
                let beginn = o.get("start_time").and_then(sekunden);
                if !zu_ende && u32::try_from(pid).is_ok_and(|p| lebt(p, beginn)) {
                    let profil = o.get("profile_id").and_then(Value::as_str);
                    raus.push(AltesSpiel {
                        profil: profil.and_then(|p| p.parse().ok()),
                    });
                }
            }
            None => o.values().for_each(|j| sammeln(j, raus)),
        },
        _ => {}
    }
}

/// Unix-Sekunden aus RFC-3339-Text oder einer Zahl in Sekunden bis Nanosekunden.
fn sekunden(j: &Value) -> Option<i64> {
    if let Some(t) = j.as_str() {
        return Some(chrono::DateTime::parse_from_rfc3339(t).ok()?.timestamp());
    }
    let mut n = j.as_i64()?;
    while n > 100_000_000_000 {
        n /= 1000;
    }
    Some(n)
}

/// Nummer und Startzeit müssen passen. Ohne Zeit zählt nur ein Java-Programm.
fn lebt(pid: u32, beginn: Option<i64>) -> bool {
    let mut s = System::new();
    let pid = Pid::from_u32(pid);
    s.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[pid]),
        true,
        ProcessRefreshKind::nothing(),
    );
    let Some(p) = s.process(pid) else {
        return false;
    };
    if p.status() == sysinfo::ProcessStatus::Zombie {
        return false;
    }
    match beginn {
        Some(b) => (b - SPIEL..b + EINRICHTEN).contains(&(p.start_time() as i64)),
        None => p
            .name()
            .to_string_lossy()
            .to_lowercase()
            .starts_with("java"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn erkennt_nur_das_echte_spiel() {
        let mut kind = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "alt::tests::schlaeft", "--ignored"])
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        let o = tempfile::tempdir().unwrap();
        let id = Uuid::from_u128(7);
        let jetzt = chrono::Utc::now();
        let finden = |j: Value| {
            std::fs::write(o.path().join("processes.json"), j.to_string()).unwrap();
            laufende(o.path())
        };
        let eintrag = |zeit: Value, state: Value| json!({"id": "x", "profile_id": id, "pid": kind.id(), "start_time": zeit, "state": state});
        let da = [AltesSpiel { profil: Some(id) }];
        let text = json!(jetzt.to_rfc3339());
        assert_eq!(finden(json!([eintrag(text.clone(), json!("Running"))])), da);
        assert_eq!(
            finden(json!({"a": eintrag(json!(jetzt.timestamp_millis()), json!("Running"))})),
            da
        );
        assert_eq!(
            finden(json!([eintrag(text.clone(), json!({"Crashed": "x"}))])),
            []
        );
        assert_eq!(finden(json!([eintrag(text, json!("Stopped"))])), []);
        // Die Nummer gehört inzwischen einem anderen Programm.
        assert_eq!(
            finden(json!([eintrag(
                json!("2020-01-01T00:00:00Z"),
                json!("Running")
            )])),
            []
        );
        assert_eq!(finden(json!("kaputt")), []);
        kind.kill().unwrap();
        kind.wait().unwrap();
    }

    #[test]
    #[ignore = "Hilfsprozess des Tests oben"]
    fn schlaeft() {
        std::thread::sleep(std::time::Duration::from_secs(20));
    }
}
