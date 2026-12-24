use std::fmt;
use zeroize::Zeroizing;

/// Ein Token oder Schlüsselwort. Erscheint nie in Debug-Ausgaben, hat bewusst weder `Display` noch
/// `Serialize`, und der Speicher wird beim Freigeben überschrieben.
#[derive(Clone, PartialEq, Eq)]
pub struct Geheim(Zeroizing<String>);

impl Geheim {
    pub fn neu(wert: impl Into<String>) -> Self {
        Self(Zeroizing::new(wert.into()))
    }

    /// Nur dort aufrufen, wo der Wert wirklich gebraucht wird (Anfrage, Spielstart).
    pub fn offenlegen(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for Geheim {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Geheim(***)")
    }
}

/// Nur für den Inhalt der verschlüsselten Kontodatei.
pub(crate) mod in_datei {
    use super::Geheim;
    use serde::{Deserialize, Deserializer, Serialize, Serializer};

    pub fn serialize<S: Serializer>(wert: &Option<Geheim>, s: S) -> Result<S::Ok, S::Error> {
        wert.as_ref().map(Geheim::offenlegen).serialize(s)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Option<Geheim>, D::Error> {
        Ok(Option::<String>::deserialize(d)?.map(Geheim::neu))
    }
}

pub(crate) fn zufall<const N: usize>() -> [u8; N] {
    let mut bytes = [0u8; N];
    getrandom::fill(&mut bytes).expect("das Betriebssystem liefert keinen Zufall");
    bytes
}
