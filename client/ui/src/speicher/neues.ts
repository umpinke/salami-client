/** Selbst-Update, Kanäle und der Stand der Salami-Mod */
import { create } from "zustand";
import { befehle } from "../bruecke/befehle";
import { hoere } from "../bruecke/ereignisse";
import type { Kanalstand, Neuigkeiten, Updatestand } from "../bruecke/neues";
import { setzen, useAnsicht } from "./ansicht";
import { alsFehler, fehlerMelden } from "./daten";
import { beiKontowechsel } from "./konto";

interface Neues {
  update: Updatestand | null;
  kanal: Kanalstand | null;
  /** Was die laufende Version Neues bringt, wenn es noch niemand gesehen hat */
  neuigkeiten: Neuigkeiten | null;
}

export const useNeues = create<Neues>(() => ({ update: null, kanal: null, neuigkeiten: null }));

/** Der Knopf in der Leiste steht nur da, wenn es wirklich etwas zu tun gibt. */
export const gibtEtwas = (u: Updatestand | null): u is Extract<Updatestand, { art: "bereit" | "laedt" | "installiert" | "fehler" }> =>
  !!u && (u.art === "bereit" || u.art === "laedt" || u.art === "installiert" || (u.art === "fehler" && u.version !== null));

const kanalLaden = async () => useNeues.setState({ kanal: await befehle.kanal_stand().catch(() => null) });

export async function updateSuchen() {
  try {
    useNeues.setState({ update: await befehle.update_suchen() });
  } catch (f) {
    fehlerMelden(f);
  }
}

export async function updateInstallieren() {
  try {
    await befehle.update_installieren();
  } catch (f) {
    // Kam ein Spiel dazwischen, sagt der neue Stand schon warum.
    const { code, abbruch } = alsFehler(f);
    if (!abbruch && !["spiel_laeuft", "laeuft_schon"].includes(code)) fehlerMelden(f);
    const update = await befehle.update_stand().catch(() => null);
    if (update) useNeues.setState({ update });
  }
}

export function neuigkeitenGesehen() {
  const n = useNeues.getState().neuigkeiten;
  if (n) setzen({ neuigkeitenGesehen: n.version });
  useNeues.setState({ neuigkeiten: null });
}

export function neuesVerbinden() {
  void hoere("update", (update) => useNeues.setState({ update }));
  void hoere("kanal_geaendert", () => void kanalLaden());
  // Ob ein Spiel oder Vorgang das Update aufhält, ändert sich mit den Läufen.
  void hoere("laeufe_geaendert", () => void befehle.update_stand().then((update) => useNeues.setState({ update }), () => {}));
  beiKontowechsel(() => void kanalLaden());
}

export async function neuesHolen(ersterStart: boolean) {
  const [update, neu] = await Promise.all([befehle.update_stand().catch(() => null), befehle.update_neuigkeiten().catch(() => null), kanalLaden()]);
  const gesehen = useAnsicht.getState().neuigkeitenGesehen;
  // Beim allerersten Start ist alles neu; dann nur merken.
  if (neu && gesehen === null && ersterStart) setzen({ neuigkeitenGesehen: neu.version });
  useNeues.setState({ update, neuigkeiten: neu && useAnsicht.getState().neuigkeitenGesehen !== neu.version ? neu : null });
}
