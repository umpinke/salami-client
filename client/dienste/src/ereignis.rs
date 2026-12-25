use crate::app::Geraet;
use crate::freunde::Nachricht;
use crate::Spieler;
use serde::Serialize;
use serde_json::{json, Value};
use std::sync::Arc;
use uuid::Uuid;

pub type Sender = Arc<dyn Fn(Ereignis) + Send + Sync>;

/// Ereignisse aus `Dienstereignisse` in `dienste.ts`; `uebertragung` meldet der Aufrufer selbst.
#[derive(Clone, Debug)]
pub enum Ereignis {
    KatalogGeaendert,
    BelohnungenGeaendert,
    AngelegtesGeaendert,
    SalamicapesGeaendert,
    FreundeGeaendert,
    ChatNachricht {
        spieler: Uuid,
        name: String,
        nachricht: Box<Nachricht>,
    },
    ChatVeraltet,
    Anruf(Anruf),
    AppGeaendert,
    AppGekoppelt(Geraet),
    QuestsGeaendert,
    OnlineZahl(Option<u32>),
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Anruf {
    Klingelt { anruf: String, von: Spieler },
    Vorbei { anruf: String, grund: Klingelende },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Klingelende {
    Answered,
    Declined,
    Canceled,
    Timeout,
    Removed,
}

impl Ereignis {
    pub fn name(&self) -> &'static str {
        match self {
            Self::KatalogGeaendert => "katalog_geaendert",
            Self::BelohnungenGeaendert => "belohnungen_geaendert",
            Self::AngelegtesGeaendert => "angelegtes_geaendert",
            Self::SalamicapesGeaendert => "salamicapes_geaendert",
            Self::FreundeGeaendert => "freunde_geaendert",
            Self::ChatNachricht { .. } => "chat_nachricht",
            Self::ChatVeraltet => "chat_veraltet",
            Self::Anruf(_) => "anruf",
            Self::AppGeaendert => "app_geaendert",
            Self::AppGekoppelt(_) => "app_gekoppelt",
            Self::QuestsGeaendert => "quests_geaendert",
            Self::OnlineZahl(_) => "online_zahl",
        }
    }

    pub fn daten(&self) -> Value {
        match self {
            Self::ChatNachricht {
                spieler,
                name,
                nachricht,
            } => json!({ "spieler": spieler, "name": name, "nachricht": nachricht }),
            Self::Anruf(a) => json!(a),
            Self::AppGekoppelt(g) => json!(g),
            Self::OnlineZahl(n) => json!(n),
            _ => Value::Null,
        }
    }
}
