/** Nachgebautes Selbst-Update, Kanäle, Mod-Stand und Discord. */
import type { Kanalstand, Modstand, Neuesbefehle, Updatestand } from "../neues";
import { fehler, warten, type Nachbau, type Umfeld } from "./umfeld";

const NEUIGKEITEN = "## Neu\n\n- Quests zeigen jetzt die Restzeit\n- Capes lassen sich im Launcher malen\n\n## Behoben\n\n- Der Start wartet nicht mehr auf langsame Server";

export function neues(u: Umfeld): Nachbau<keyof Neuesbefehle> {
  let stand: Updatestand = { art: "aktuell", geprueft: Date.now() - 600_000 };
  const setzen = (neu: Updatestand) => {
    stand = neu;
    u.sende("update", neu);
    return neu;
  };
  const mod: Modstand = { quelle: "nachgeladen", version: "2.1.7", kanal: "normal", geprueft: Date.now() - 600_000, braucht_launcher: null, fehler: null };

  return {
    update_stand: () => stand,
    async update_suchen() {
      setzen({ art: "prueft" });
      await warten(600);
      return setzen({ art: "bereit", version: "3.0.1", kanal: "normal", neuigkeiten: NEUIGKEITEN, geladen: false, haelt_auf: u.laeufe().some((l) => l.laeuft) ? "spiel" : null });
    },
    async update_installieren() {
      if (stand.art !== "bereit") throw fehler("verfallen", "Dieses Update gibt es nicht mehr.");
      if (u.laeufe().some((l) => l.laeuft)) throw fehler("spiel_laeuft", "Es läuft noch ein Spiel.", "Beende es, dann geht das Update.");
      const { version } = stand;
      for (let i = 0; i <= 20; i++) {
        setzen({ art: "laedt", version, bytes: i * 4_000_000, bytes_gesamt: 80_000_000 });
        await warten(100);
      }
      setzen({ art: "installiert", version });
      return null;
    },
    update_neuigkeiten: () => ({ version: "3.0.0", text: NEUIGKEITEN }),
    kanal_stand: (): Kanalstand => ({ kanal: "normal", beta_erlaubt: u.konto() ? false : null, owner_erlaubt: u.konto() ? false : null, wartet: false }),
    modstand_lesen: () => mod,
    modstand_suchen: () => ({ ...mod, geprueft: Date.now() }),
    discord_stand: () => "nicht_gefunden",
  };
}
