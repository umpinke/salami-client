/**
 * Nachgebautes Selbst-Update, Kanäle, Mod-Stand und Discord. Schalter in der Adresse:
 * `update` = bereit | geladen | spiel | vorgang | laedt | unbekannt | installiert | fehler | pruffehler | ungeprueft | nicht,
 * `neuigkeiten=1` für „Das ist neu“, `beta` = 1 | wartet | unbekannt, `mod` = alt | fehler, `discord` = aus | verbunden.
 */
import type { Kanalstand, Modstand, Neuesbefehle, Updatestand } from "../neues";
import { fehler, wahl, warten, type Nachbau, type Umfeld } from "./umfeld";

const NEUIGKEITEN = "## Neu\n\n- Quests zeigen jetzt die Restzeit\n- Capes lassen sich im Launcher malen\n\n## Behoben\n\n- Der Start wartet nicht mehr auf langsame Server";

export function neues(u: Umfeld): Nachbau<keyof Neuesbefehle> {
  const bereit = (rest: Partial<Extract<Updatestand, { art: "bereit" }>> = {}): Updatestand => ({
    art: "bereit",
    version: "3.0.1",
    kanal: "normal",
    neuigkeiten: NEUIGKEITEN,
    geladen: false,
    haelt_auf: u.laeufe().some((l) => l.laeuft) ? "spiel" : null,
    ...rest,
  });
  const NETZ = fehler("dienst_weg", "Der Update-Server antwortet nicht.", "Prüfe dein Internet und versuch es noch einmal.");
  const ANFANG: Record<string, () => Updatestand> = {
    bereit,
    geladen: () => bereit({ geladen: true }),
    spiel: () => bereit({ geladen: true, haelt_auf: "spiel" }),
    vorgang: () => bereit({ haelt_auf: "vorgang" }),
    laedt: () => ({ art: "laedt", version: "3.0.1", bytes: 34_000_000, bytes_gesamt: 80_000_000 }),
    unbekannt: () => ({ art: "laedt", version: "3.0.1", bytes: 34_000_000, bytes_gesamt: null }),
    installiert: () => ({ art: "installiert", version: "3.0.1" }),
    fehler: () => ({ art: "fehler", version: "3.0.1", fehler: fehler("passt_nicht", "Das Update ist beschädigt angekommen.", "Lade es noch einmal.") }),
    pruffehler: () => ({ art: "fehler", version: null, fehler: NETZ }),
    ungeprueft: () => ({ art: "ungeprueft" }),
    nicht: () => ({ art: "nicht_moeglich", grund: "flatpak" }),
  };
  let stand: Updatestand = ANFANG[wahl("update")]?.() ?? { art: "aktuell", geprueft: Date.now() - 600_000 };
  const beta = wahl("beta");
  const setzen = (neu: Updatestand) => {
    stand = neu;
    u.sende("update", neu);
    return neu;
  };
  const mod: Modstand = { quelle: "nachgeladen", version: "2.1.7", kanal: "normal", geprueft: Date.now() - 600_000, braucht_launcher: wahl("mod") === "alt" ? "3.1.0" : null, fehler: wahl("mod") === "fehler" ? NETZ : null };

  return {
    update_stand: () => stand,
    async update_suchen() {
      setzen({ art: "prueft" });
      await warten(600);
      return setzen(bereit());
    },
    async update_installieren() {
      if (stand.art === "fehler" && stand.version) stand = bereit();
      if (stand.art !== "bereit") throw fehler("verfallen", "Dieses Update gibt es nicht mehr.");
      if (stand.haelt_auf) throw fehler("spiel_laeuft", "Es läuft noch ein Spiel.", "Beende es, dann geht das Update.");
      const { version } = stand;
      for (let i = 0; i <= 20; i++) {
        setzen({ art: "laedt", version, bytes: i * 4_000_000, bytes_gesamt: 80_000_000 });
        await warten(100);
      }
      setzen({ art: "installiert", version });
      return null;
    },
    beschaeftigt_melden({ grund }) {
      ((window as { gemeldet?: (string | null)[] }).gemeldet ??= []).push(grund);
      if (stand.art === "bereit" && stand.haelt_auf !== "spiel" && stand.haelt_auf !== "vorgang" && stand.haelt_auf !== grund) setzen({ ...stand, haelt_auf: grund });
      return null;
    },
    update_neuigkeiten: () => (wahl("neuigkeiten") ? { version: "3.0.0", text: NEUIGKEITEN } : null),
    kanal_stand: (): Kanalstand => ({ kanal: beta ? "beta" : "normal", beta_erlaubt: u.konto() && beta !== "unbekannt" ? beta !== "" : null, owner_erlaubt: u.konto() ? false : null, wartet: beta === "wartet" }),
    modstand_lesen: () => mod,
    modstand_suchen: () => ({ ...mod, geprueft: Date.now() }),
    discord_stand: () => (wahl("discord") === "verbunden" ? "verbunden" : wahl("discord") === "aus" ? "aus" : "nicht_gefunden"),
  };
}
