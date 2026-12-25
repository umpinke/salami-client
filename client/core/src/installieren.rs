use crate::assets::Assets;
use crate::datei::{im_hintergrund, sha1_hex, Pruefsumme};
use crate::java::Java;
use crate::laden::Auftrag;
use crate::lader::{Laderart, Laderwunsch, Modlader};
use crate::manifest::{vergleichen, Manifest, Paketdatei, Verweis};
use crate::pfade::name_pruefen;
use crate::system::Plattform;
use crate::{natives, Ereignis, Ergebnis, Fehler, Hinweis, Kern, Schritt};
use std::path::{Path, PathBuf};

/// Alles für einen Start einer Version ist da und geprüft.
#[derive(Clone, Debug)]
pub struct Installation {
    pub minecraft: String,
    pub lader: Option<Modlader>,
    pub manifest: Manifest,
    pub plattform: Plattform,
    pub java: Java,
    pub klassenpfad: Vec<PathBuf>,
    /// Wurzel aller Bibliotheken
    pub bibliotheken: PathBuf,
    pub natives: PathBuf,
    pub assets: Option<Assets>,
    /// Fertiges Argument für die Protokoll-Konfiguration
    pub protokoll: Option<String>,
}

#[derive(Clone, Debug, Default)]
pub struct Installationswunsch {
    pub minecraft: String,
    pub lader: Option<Laderwunsch>,
    pub java: Option<PathBuf>,
    /// Auch Assets mit Prüfsumme statt nur nach Größe prüfen („Reparieren“).
    pub gruendlich: bool,
}

impl Kern {
    pub async fn installieren(&self, w: &Installationswunsch) -> Ergebnis<Installation> {
        let schritt = |schritt| self.melden(Ereignis::Schritt { schritt });
        schritt(Schritt::Version);
        let mut manifest = self.version(&w.minecraft).await?;
        let client = manifest.downloads.get("client").cloned();
        let client = client.ok_or_else(|| Fehler::Manifest {
            grund: ("keine Spieldatei", "no game file").into(),
        })?;

        let mut lader = None;
        if let Some(l) = &w.lader {
            schritt(match l.art {
                Laderart::Fabric => Schritt::Fabric,
                _ => Schritt::Modlader,
            });
            let l = self.lader_aufloesen(&w.minecraft, l).await?;
            if l.art.mit_modliste() {
                let profil = self.meta_profil(&w.minecraft, &l).await?;
                manifest = profil.ueber(manifest)?;
            }
            lader = Some(l);
        }

        schritt(Schritt::Java);
        let mut java = self
            .java(manifest.java_version.as_ref(), w.java.as_deref())
            .await?;
        let spiel = self
            .ordner
            .version(&w.minecraft)
            .join(format!("{}.jar", w.minecraft));
        let spiel_auftrag = verweis_auftrag(&client, spiel.clone());
        if let Some(l) = lader.as_ref().filter(|l| !l.art.mit_modliste()) {
            // Forge vor 1.13 läuft nur mit Java 8, ein neueres eigenes hilft da nicht.
            if java.haupt > 8 && vergleichen(&w.minecraft, "1.13").is_lt() {
                self.melden(Ereignis::Hinweis {
                    hinweis: Hinweis::JavaErsetzt {
                        grund: format!("Es ist Java {}, {l} braucht genau 8.", java.haupt),
                    },
                });
                java = self.java(manifest.java_version.as_ref(), None).await?;
            }
            schritt(Schritt::Modlader);
            let profil = self
                .forge_profil(l, &manifest, &java, spiel_auftrag.clone())
                .await?;
            manifest = profil.ueber(manifest)?;
        }
        let plattform = Plattform {
            bauart: java.bauart,
            ..Plattform::dieser_rechner()
        };

        schritt(Schritt::Bibliotheken);
        let wurzel = self.ordner.bibliotheken();
        let bibliotheken = manifest.bibliotheken(&plattform, &self.adressen.bibliotheken)?;
        let ort = |d: &Paketdatei| wurzel.join(&d.pfad);
        let mut klassenpfad: Vec<_> = bibliotheken.klassenpfad.iter().map(ort).collect();
        let mut auftraege: Vec<_> = bibliotheken
            .klassenpfad
            .iter()
            .chain(bibliotheken.natives.iter().map(|n| &n.0))
            .map(|d| Auftrag {
                url: d.url.clone(),
                ziel: ort(d),
                summe: d.summe.clone(),
                groesse: d.groesse,
                gruendlich: true,
            })
            .collect();
        auftraege.push(spiel_auftrag);
        klassenpfad.push(spiel);

        let mut protokoll = None;
        if let Some(p) = manifest.logging.get("client") {
            let name = name_pruefen(p.file.id.as_deref().unwrap_or_default())?;
            let ziel = self.ordner.assets().join("log_configs").join(name);
            protokoll = Some(p.argument.replace("${path}", &ziel.to_string_lossy()));
            auftraege.push(verweis_auftrag(&p.file, ziel));
        }
        self.lader.alle(Schritt::Bibliotheken, auftraege).await?;

        let natives = self
            .natives_bereitstellen(w, &bibliotheken.natives, &wurzel)
            .await?;

        schritt(Schritt::Assets);
        let assets = match &manifest.asset_index {
            Some(index) => Some(self.assets_laden(index, w.gruendlich).await?),
            None => None,
        };
        Ok(Installation {
            minecraft: w.minecraft.clone(),
            lader,
            manifest,
            plattform,
            java,
            klassenpfad,
            bibliotheken: wurzel,
            natives,
            assets,
            protokoll,
        })
    }

    /// Ein Ordner je Version und Inhalt, damit laufende Spiele nie gestört werden.
    async fn natives_bereitstellen(
        &self,
        w: &Installationswunsch,
        natives: &[(Paketdatei, Vec<String>)],
        wurzel: &Path,
    ) -> Ergebnis<PathBuf> {
        let inhalt: String = natives
            .iter()
            .map(|(d, _)| {
                format!(
                    "{} {}\n",
                    d.pfad.display(),
                    d.summe.as_ref().map_or("", Pruefsumme::wert)
                )
            })
            .collect();
        let name = format!("{}-{}", w.minecraft, &sha1_hex(inhalt.as_bytes())[..10]);
        let ziel = self.ordner.natives().join(name);
        let jars: Vec<_> = natives
            .iter()
            .map(|(d, ohne)| (wurzel.join(&d.pfad), ohne.clone()))
            .collect();
        let raus = ziel.clone();
        im_hintergrund(move || natives::auspacken(&jars, &ziel)).await?;
        Ok(raus)
    }
}

fn verweis_auftrag(v: &Verweis, ziel: PathBuf) -> Auftrag {
    Auftrag {
        url: v.url.clone(),
        ziel,
        summe: v.sha1.clone().map(Pruefsumme::Sha1),
        groesse: v.size,
        gruendlich: true,
    }
}
