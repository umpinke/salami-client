//! Kern des Salami-Launchers: Versionen, Downloads, Java, Modlader, Spielstart, Protokoll.
//!
//! Einstieg ist [`Kern`]. Der Datenordner kommt immer von außen. Wer [`Kern::starten`] benutzt,
//! muss ganz am Anfang von `main` [`begleiter::aufruf`] aufrufen.

#[cfg(all(feature = "testkonto", not(debug_assertions)))]
compile_error!("testkonto darf nicht in ein Release");

pub mod abschnitt;
pub mod argumente;
pub mod assets;
pub mod begleiter;
pub mod datei;
pub mod ereignis;
pub mod fabric;
pub mod fehler;
pub mod forge;
pub mod installieren;
pub mod java;
pub mod konto;
pub mod laden;
pub mod lader;
pub mod lauf;
pub mod manifest;
pub mod mods;
pub mod natives;
pub mod pack;
pub mod pfade;
pub mod protokoll;
pub mod start;
pub mod system;
pub mod versionen;

pub use ereignis::{Ereignis, Hinweis, Melder, Schritt};
pub use fehler::{Fehler, Grund, Meldung, Sprache};
pub use konto::Konto;
pub use pfade::Ordner;
pub use tokio_util::sync::CancellationToken as Abbruch;

pub type Ergebnis<T> = Result<T, Fehler>;

/// Adressen der Dienste; in Tests zeigen sie auf einen lokalen Server.
#[derive(Clone, Debug)]
pub struct Adressen {
    pub versionsliste: String,
    pub assets: String,
    pub bibliotheken: String,
    pub fabric: String,
    pub quilt: String,
    pub neoforge: String,
    pub forge: String,
    /// Versionen und Empfehlungen von Forge als JSON
    pub forge_liste: String,
    pub java: String,
    pub adoptium: String,
}

impl Default for Adressen {
    fn default() -> Self {
        Self {
            versionsliste: "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json".into(),
            assets: "https://resources.download.minecraft.net".into(),
            bibliotheken: "https://libraries.minecraft.net/".into(),
            fabric: "https://meta.fabricmc.net/v2".into(),
            quilt: "https://meta.quiltmc.org/v3".into(),
            neoforge: "https://maven.neoforged.net".into(),
            forge: "https://maven.minecraftforge.net".into(),
            forge_liste: "https://files.minecraftforge.net/net/minecraftforge/forge".into(),
            java: "https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json".into(),
            adoptium: "https://api.adoptium.net/v3".into(),
        }
    }
}

/// Alles, was ein Vorgang braucht. Billig zu klonen; je Vorgang ein eigener Abbruch.
#[derive(Clone)]
pub struct Kern {
    pub ordner: Ordner,
    pub adressen: Adressen,
    pub lader: laden::Lader,
}

impl Kern {
    pub fn neu(ordner: Ordner, melder: Melder, abbruch: Abbruch) -> Ergebnis<Self> {
        let lader = laden::Lader::neu(&ordner, melder, abbruch)?;
        Ok(Self {
            ordner,
            adressen: Adressen::default(),
            lader,
        })
    }

    pub(crate) fn melden(&self, ereignis: Ereignis) {
        (self.lader.melder)(ereignis);
    }
}
