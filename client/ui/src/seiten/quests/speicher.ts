/** Quests, Stand der Handy-App und Online-Zahl; die Leiste und die Startseite brauchen sie auch ohne die Questseite. */
import { create } from "zustand";
import { befehle } from "../../bruecke/befehle";
import type { Appstand, Quest, Queststand } from "../../bruecke/dienste";
import { hoere } from "../../bruecke/ereignisse";
import type { Fehler } from "../../bruecke/typen";
import { alsFehler, fehlerMelden } from "../../speicher/daten";
import { beiKontowechsel } from "../../speicher/konto";
import { melden } from "../../speicher/meldungen";
import { texte } from "../../sprache";
import { useAnsicht } from "../../speicher/ansicht";
import { aufQuestseite, bereit, questname } from "./gemeinsam";

interface Quests {
  stand: Queststand | null;
  /** Nur, wenn es noch gar keinen Stand gibt */
  fehler: Fehler | null;
  /** Quests, die gerade abgeholt werden */
  holt: string[];
  app: Appstand | null;
  online: number | null;
}

export const useQuests = create<Quests>(() => ({ stand: null, fehler: null, holt: [], app: null, online: null }));

let lauf = 0;
export async function questsLaden(neu = false) {
  const meiner = ++lauf;
  try {
    const stand = await befehle.quests_lesen({ neu });
    if (meiner === lauf) useQuests.setState({ stand, fehler: null });
  } catch (f) {
    const fehler = alsFehler(f);
    if (meiner === lauf && !fehler.abbruch) useQuests.setState({ fehler });
  }
}

let applauf = 0;
export async function appLaden() {
  const meiner = ++applauf;
  const app = await befehle.app_stand().catch(() => null);
  if (meiner === applauf) useQuests.setState({ app });
}

export async function schalten(an: boolean): Promise<Fehler | null> {
  try {
    await befehle.quests_schalten({ an });
    await questsLaden();
    return null;
  } catch (f) {
    return alsFehler(f);
  }
}

export async function abholen(quest: string) {
  if (useQuests.getState().holt.includes(quest)) return;
  useQuests.setState((s) => ({ holt: [...s.holt, quest] }));
  const vorher = useQuests.getState().stand;
  try {
    const stand = await befehle.quest_abholen({ quest });
    lauf++;
    useQuests.setState({ stand, fehler: null });
    const t = texte().gemein.quests;
    const q = vorher?.lage === "an" ? vorher.quests.liste.find((x) => x.id === quest) : undefined;
    const teil = q?.belohnung.teile[0];
    if (q && teil) {
      const { bundles: b } = texte().shopSeite;
      const { sprache } = useAnsicht.getState();
      const name = texte().gemein.quests.teilnamen[teil.id] ?? questname(q, texte(), sprache);
      const { type } = teil;
      const tragbar = type !== "emote" && type !== "cape";
      melden(
        "gut",
        b.abgeholt(name),
        b.abgeholtMehr,
        // Erst beim Klick geladen: Der Shop ist groß.
        tragbar ? { text: b.anziehen, tun: () => void import("../shop/Anprobe").then((m) => m.ausruesten(type, teil.id, name)) } : undefined,
      );
    }
    const stufen = [vorher, stand].map((s) => (s?.lage === "an" ? s.quests.stufe : 0));
    if (stand.lage === "an" && stufen[0] && (stufen[1] ?? 0) > stufen[0]) melden("gut", t.neueStufe(stand.quests.stufe), t.raenge[stand.quests.titel as keyof typeof t.raenge]);
  } catch (f) {
    fehlerMelden(f);
    // Woanders schon abgeholt oder vorbei: Der Stand hier ist alt.
    if (["schon_erledigt", "gibt_es_nicht", "nicht_erlaubt"].includes(alsFehler(f).code)) void questsLaden(true);
  } finally {
    useQuests.setState((s) => ({ holt: s.holt.filter((q) => q !== quest) }));
  }
}

const zaehlen = (stand: Queststand | null, welche: (q: Quest) => boolean): number => (stand?.lage === "an" ? stand.quests.liste.filter((q) => bereit(q) && welche(q)).length : 0);
/** Nur, was die Seite auch zeigt: Unbekannte Quests lassen sich hier nicht abholen. */
export const abholbar = (stand: Queststand | null): number => zaehlen(stand, aufQuestseite);
/** Etappen der Bundles holt man im Shop ab. */
export const imShopAbholbar = (stand: Queststand | null): number => zaehlen(stand, (q) => q.art === "bundle");

export function questsVerbinden() {
  void hoere("quests_geaendert", () => void questsLaden());
  void hoere("app_geaendert", () => void appLaden());
  void hoere("online_zahl", (online) => useQuests.setState({ online }));
  beiKontowechsel(() => {
    useQuests.setState({ stand: null, fehler: null, app: null });
    void questsLaden();
    void appLaden();
  });
}

export async function questsHolen() {
  const online = befehle.online_zahl().catch(() => null);
  await Promise.all([questsLaden(), appLaden()]);
  useQuests.setState({ online: await online });
}
