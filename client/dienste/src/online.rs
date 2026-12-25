//! Wie viele Launcher gerade offen sind. Die Kennung ist zufällig, gilt nur für diesen Start und sagt nichts
//! über den Spieler.

use crate::netz::{self, Anfrage, Dienst};
use crate::{sperren, Ereignis, Innen};
use reqwest::Method;
use serde::Deserialize;
use serde_json::json;
use std::sync::{Arc, OnceLock};
use std::time::Duration;
use uuid::Uuid;

const TAKT: Duration = Duration::from_secs(30);

fn kennung() -> Uuid {
    static KENNUNG: OnceLock<Uuid> = OnceLock::new();
    *KENNUNG.get_or_init(Uuid::new_v4)
}

pub(crate) async fn dauernd(i: Arc<Innen>) {
    #[derive(Deserialize)]
    struct Antwort {
        online: u32,
    }
    let mut fehlschlaege = 0;
    loop {
        let r = i.netz.an(Method::POST, Dienst::Online, "/v1/heartbeat");
        let neu = match netz::holen::<Antwort>(r.inhalt(&json!({ "id": kennung() }))).await {
            Ok(a) => {
                fehlschlaege = 0;
                Some(a.online)
            }
            Err(_) => {
                fehlschlaege += 1;
                // Ein einzelner Aussetzer lässt die Zahl nicht flackern.
                sperren(&i.online).filter(|_| fehlschlaege < 2)
            }
        };
        if std::mem::replace(&mut *sperren(&i.online), neu) != neu {
            i.senden(Ereignis::OnlineZahl(neu));
        }
        let mehr = crate::pause(fehlschlaege, TAKT * 9).max(TAKT);
        tokio::time::sleep(if fehlschlaege > 0 { mehr } else { TAKT }).await;
    }
}

pub(crate) async fn abmelden(i: &Innen) {
    if sperren(&i.online).is_none() {
        return;
    }
    let r = i.netz.an(Method::POST, Dienst::Online, "/v1/leave");
    let r = r.inhalt(&json!({ "id": kennung() }));
    let _ = r.timeout(Duration::from_secs(2)).send().await;
}
