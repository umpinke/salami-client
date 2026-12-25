//! Geöffneter Launcher in einem Wegwerfordner, für Tests ohne Netz und Spiel.

use crate::{App, Aufbau};
use salami_auth::Systemschutz;
use salami_core::lauf::{Ende, Endegrund, Lauf};
use salami_daten::modell::{Lader, Profil};
use std::fs;
use std::path::PathBuf;
use tempfile::TempDir;
use uuid::Uuid;

pub struct Feld {
    pub o: TempDir,
    pub app: App,
}

impl Feld {
    pub async fn neu() -> Self {
        let o = tempfile::tempdir().unwrap();
        let wurzel = o.path().join("Jörgs Daten");
        fs::create_dir_all(&wurzel).unwrap();
        let mut a = Aufbau::neu(&wurzel, o.path());
        a.schutz = Box::new(Systemschutz::mit_speicher(&wurzel, None));
        a.anmeldung = salami_auth::Einstellungen::neu(None);
        // Kein Test darf je etwas ins Netz schicken.
        a.mclogs = "http://127.0.0.1:9".into();
        a.salami = salami_dienste::Adressen {
            dienste: "http://127.0.0.1:9".into(),
            mojang: "http://127.0.0.1:9".into(),
        };
        let app = App::oeffnen(a).await.unwrap().0;
        Self { o, app }
    }

    /// Neues Profil und sein Spielordner
    pub fn profil(&self, name: &str) -> (Uuid, PathBuf) {
        let p = Profil::neu(name, "1.21", Lader::Fabric);
        let p = self.app.daten.anlegen(p, &[], None).unwrap();
        let ordner = self.app.daten.ordner.spielordner(&p).unwrap();
        fs::create_dir_all(&ordner).unwrap();
        (p.id, ordner)
    }

    /// Beendeter Lauf mit Protokoll
    pub fn lauf(&self, id: &str, profil: Uuid, begonnen: i64, text: &str) -> PathBuf {
        let l = Lauf {
            id: id.into(),
            profil: profil.to_string(),
            minecraft: "1.21".into(),
            lader: None,
            spielordner: "/s".into(),
            begonnen,
            spiel: None,
            begleiter: None,
            ende: Some(Ende {
                dauer_sekunden: 1,
                code: Some(0),
                signal: None,
                grund: Endegrund::Normal,
            }),
        };
        let o = self.app.kern.ordner.laeufe().join(id);
        fs::create_dir_all(&o).unwrap();
        fs::write(o.join("lauf.json"), serde_json::to_vec(&l).unwrap()).unwrap();
        fs::write(o.join("spiel.log"), text).unwrap();
        fs::write(o.join(crate::laeufe::VERBUCHT), "").unwrap();
        o
    }
}
