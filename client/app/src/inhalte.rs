//! Mods und Pakete eines Profils ändern und gleich speichern.

use crate::eigene::{Verschoben, Weggelegt};
use crate::start::{passt, titel};
use crate::{App, Ergebnis, Vorgang};
use salami_daten::modell::{Inhalt, InhaltArt, Lader, Profil, Quelle};
use salami_inhalte::plan::Aktualisierung;
use salami_inhalte::plattform::Plattform;
use salami_inhalte::{Dienste, Handladung, Plan, Umgebung, Wunsch};
use std::path::PathBuf;
use uuid::Uuid;

#[derive(Debug)]
pub struct Aktualisiert {
    /// Titel der erneuerten Einträge
    pub neu: Vec<String>,
    /// Muss der Spieler selbst laden.
    pub hand: Vec<Handladung>,
    /// Diese Plattformen antworteten nicht.
    pub fehler: Vec<(Plattform, salami_inhalte::Fehler)>,
}

/// Was ein Wechsel von Minecraft-Version oder Modlader für die Mods heißt.
#[derive(Debug)]
pub struct Wechsel {
    pub minecraft: String,
    pub lader: Lader,
    /// `None`: automatisch
    pub lader_version: Option<String>,
    pub bleibt: Vec<String>,
    /// Für diese gibt es eine passende Fassung.
    pub neu: Vec<Aktualisierung>,
    /// Hierfür nicht. Sie bleiben im Profil, werden aber nicht geladen (die eines Modpacks ausgeschaltet).
    pub fehlt: Vec<String>,
    pub fehler: Vec<(Plattform, salami_inhalte::Fehler)>,
}

/// Ein Profil mit allem, was die Dienste brauchen.
pub(crate) struct Offen {
    pub profil: Profil,
    pub spielordner: PathBuf,
    pub inhalte: Vec<Inhalt>,
    pub dienste: Dienste,
}

impl Offen {
    fn umgebung(&self) -> Umgebung<'_> {
        Umgebung {
            minecraft: &self.profil.game_version,
            lader: self.profil.loader,
            inhalte: &self.inhalte,
        }
    }
}

impl App {
    pub(crate) async fn profil_oeffnen(&self, id: Uuid, v: &Vorgang) -> Ergebnis<Offen> {
        let dienste = self.dienste(v)?;
        let (profil, inhalte) = self
            .lesen(move |d| Ok((d.profil(id)?, d.inhalte(id)?.inhalte)))
            .await?;
        Ok(Offen {
            spielordner: self.daten.ordner.spielordner(&profil)?,
            profil,
            inhalte,
            dienste,
        })
    }

    /// Schreibt geänderte und neue Einträge zurück. Was inzwischen woanders geändert wurde, bleibt.
    async fn eintragen(&self, id: Uuid, vorher: Vec<Inhalt>, nachher: Vec<Inhalt>) -> Ergebnis<()> {
        self.lesen(move |d| {
            d.inhalte_aendern(id, |l| {
                for n in nachher {
                    if vorher.contains(&n) {
                        continue;
                    }
                    match l.iter_mut().find(|i| i.id == n.id) {
                        Some(i) => *i = n,
                        // Während des Ladens gelöscht: nicht wiederbeleben.
                        None if vorher.iter().any(|i| i.id == n.id) => {}
                        None => l.push(n),
                    }
                }
            })
        })
        .await?;
        Ok(())
    }

    pub async fn planen(&self, id: Uuid, wuensche: &[Wunsch], v: &Vorgang) -> Ergebnis<Plan> {
        let o = self.profil_oeffnen(id, v).await?;
        Ok(o.dienste.planen(wuensche, o.umgebung()).await?)
    }

    /// Lädt alles aus dem Plan und speichert erst danach. Liefert, was der Spieler selbst laden muss.
    pub async fn installieren(
        &self,
        id: Uuid,
        plan: &Plan,
        v: &Vorgang,
    ) -> Ergebnis<Vec<Handladung>> {
        let mut o = self.profil_oeffnen(id, v).await?;
        let vorher = o.inhalte.clone();
        let mc = &o.profil.game_version;
        let hand = o
            .dienste
            .ausfuehren(plan, &o.spielordner, &mut o.inhalte)
            .await?;
        // Ausdrücklich eine unpassende Version gewählt: Dann soll sie auch geladen werden.
        for x in plan.posten.iter().filter(|x| x.unpassend) {
            let version = x.version.inhalt(x.art, &x.titel)?.source;
            for i in o
                .inhalte
                .iter_mut()
                .filter(|i| gleiche_version(&i.source, &version))
            {
                if !i.force_include_versions.contains(mc) {
                    i.force_include_versions.push(mc.clone());
                }
            }
        }
        self.eintragen(id, vorher, o.inhalte).await?;
        Ok(hand)
    }

    /// Neuere Fassungen für alles, was nicht gesperrt ist.
    pub async fn aktualisierungen(
        &self,
        id: Uuid,
        v: &Vorgang,
    ) -> Ergebnis<salami_inhalte::plan::Aktualisierungen> {
        let o = self.profil_oeffnen(id, v).await?;
        Ok(o.dienste.aktualisierungen(o.umgebung()).await)
    }

    /// Bringt die genannten Einträge (oder alle) samt neuer Abhängigkeiten auf den neuesten Stand.
    pub async fn aktualisieren(
        &self,
        id: Uuid,
        nur: Option<&[Uuid]>,
        v: &Vorgang,
    ) -> Ergebnis<Aktualisiert> {
        let mut a = self.aktualisierungen(id, v).await?;
        v.weiter()?;
        a.neu.retain(|x| nur.is_none_or(|n| n.contains(&x.inhalt)));
        let wuensche: Vec<Wunsch> = a.neu.iter().map(Aktualisierung::wunsch).collect();
        let mut plan = self.planen(id, &wuensche, v).await?;
        // Hier fragt niemand nach: Was der Spieler ausgeschaltet hat, bleibt aus.
        plan.einschalten.clear();
        let hand = self.installieren(id, &plan, v).await?;
        Ok(Aktualisiert {
            neu: plan.posten.iter().map(|x| x.titel.clone()).collect(),
            hand,
            fehler: a.fehler,
        })
    }

    pub async fn schalten(&self, id: Uuid, inhalt: Uuid, an: bool) -> Ergebnis<()> {
        let mut o = self.profil_oeffnen(id, &still()).await?;
        let vorher = o.inhalte.clone();
        if let Some(i) = o.inhalte.iter_mut().find(|i| i.id == inhalt) {
            o.dienste.schalten(i, &o.spielordner, an)?;
        }
        self.eintragen(id, vorher, o.inhalte).await
    }

    /// Entfernt einen Eintrag; Pakete kommen in den Papierkorb. Was weg ist, steht danach in `weg`.
    pub async fn inhalt_loeschen(
        &self,
        id: Uuid,
        inhalt: Uuid,
        weg: &mut Weggelegt,
    ) -> Ergebnis<()> {
        let o = self.profil_oeffnen(id, &still()).await?;
        if let Some(i) = o.inhalte.iter().find(|i| i.id == inhalt) {
            let korb = self.papierkorb();
            let war = o.dienste.pfad(i, &o.spielordner)?;
            let liegt = o.dienste.datei_loeschen(i, &o.spielordner, &korb)?;
            weg.dateien
                .extend(liegt.zip(war).map(|(liegt, war)| Verschoben { liegt, war }));
            weg.inhalte.push(i.clone());
        }
        self.lesen(move |d| d.inhalte_aendern(id, |l| l.retain(|i| i.id != inhalt)))
            .await?;
        Ok(())
    }

    /// Zeigt vor dem Wechsel, was aus den Mods wird. Ändert nichts.
    pub async fn wechsel_pruefen(
        &self,
        id: Uuid,
        minecraft: &str,
        lader: Lader,
        lader_version: Option<String>,
        v: &Vorgang,
    ) -> Ergebnis<Wechsel> {
        // Früh merken, wenn es die Zusammenstellung gar nicht gibt.
        if let Some(art) = crate::start::laderart(lader) {
            self.kern(v).lader_versionen(art, minecraft).await?;
        }
        let mut o = self.profil_oeffnen(id, v).await?;
        o.profil.game_version = minecraft.into();
        o.profil.loader = lader;
        let gilt = |i: &Inhalt| match i.kind {
            InhaltArt::Mod => {
                passt(i, &o.profil) && !(i.modpack_origin.is_some() && fremd(i, minecraft))
            }
            _ => true,
        };
        let mut w = Wechsel {
            minecraft: minecraft.into(),
            lader,
            lader_version,
            bleibt: vec![],
            neu: vec![],
            fehlt: vec![],
            fehler: vec![],
        };
        // Auch gesperrte und ausgeschaltete: Beim Wechsel geht es ums Laufen, nicht ums Neueste.
        let mut offen: Vec<Inhalt> = o.inhalte.iter().filter(|i| !gilt(i)).cloned().collect();
        w.bleibt = o.inhalte.iter().filter(|i| gilt(i)).map(titel).collect();
        if lader != Lader::Vanilla {
            offen.iter_mut().for_each(|i| i.updates_enabled = true);
            let u = Umgebung {
                minecraft,
                lader,
                inhalte: &offen,
            };
            let a = o.dienste.aktualisierungen(u).await;
            v.weiter()?;
            (w.neu, w.fehler) = (a.neu, a.fehler);
        }
        let neu: Vec<Uuid> = w.neu.iter().map(|a| a.inhalt).collect();
        let ohne = offen.iter().filter(|i| !neu.contains(&i.id));
        w.fehlt = ohne.map(titel).collect();
        Ok(w)
    }

    /// Führt einen geprüften Wechsel aus. Mods ohne passende Fassung bleiben für einen Rückweg im Profil.
    pub async fn wechseln(&self, id: Uuid, w: Wechsel, v: &Vorgang) -> Ergebnis<Vec<Handladung>> {
        let o = self.profil_oeffnen(id, v).await?;
        let _sperre = self.besetzen(&o.profil)?;
        let wuensche: Vec<Wunsch> = w.neu.iter().map(Aktualisierung::wunsch).collect();
        let u = Umgebung {
            minecraft: &w.minecraft,
            lader: w.lader,
            inhalte: &o.inhalte,
        };
        let plan = o.dienste.planen(&wuensche, u).await?;
        let hand = self.installieren(id, &plan, v).await?;
        self.lesen(move |d| {
            // Modpack-Mods laufen sonst auch ohne passende Angabe.
            d.inhalte_aendern(id, |l| {
                for i in l.iter_mut().filter(|i| i.kind == InhaltArt::Mod) {
                    i.enabled &= i.modpack_origin.is_none() || !fremd(i, &w.minecraft);
                }
            })?;
            d.aendern(id, None, |p| {
                p.game_version = w.minecraft;
                p.loader = w.lader;
                p.loader_version = w.lader_version;
            })
        })
        .await?;
        Ok(hand)
    }
}

/// Bei Modpack-Mods gilt beim Wechsel wieder, was die Plattform sagt.
fn fremd(i: &Inhalt, minecraft: &str) -> bool {
    !i.game_versions.is_empty() && !i.game_versions.iter().any(|v| v == minecraft)
}

fn gleiche_version(a: &Quelle, b: &Quelle) -> bool {
    match (a, b) {
        (Quelle::Modrinth { version_id: a, .. }, Quelle::Modrinth { version_id: b, .. }) => a == b,
        (Quelle::CurseForge { file_id: a, .. }, Quelle::CurseForge { file_id: b, .. }) => a == b,
        _ => false,
    }
}

/// Für kurze Schritte ohne Anzeige
pub(crate) fn still() -> Vorgang {
    Vorgang::neu(std::sync::Arc::new(|_| {}))
}
