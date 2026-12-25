import { clipsHolen } from "../seiten/clips/speicher";
import { freundeHolen } from "../seiten/freunde/speicher";
import { questsHolen } from "../seiten/quests/speicher";
import { setzen, useAnsicht } from "../speicher/ansicht";
import { useDaten } from "../speicher/daten";
import { neuesHolen } from "../speicher/neues";
import { aussenAbholen } from "../speicher/start";

/** Was `main.tsx` sonst gleich nach dem Öffnen holt; am gesperrten Stick ging davon noch nichts. */
export function nachholen() {
  if (!useDaten.getState().programm) return;
  void freundeHolen();
  void questsHolen();
  void clipsHolen();
  void neuesHolen(!useAnsicht.getState().umgezogen);
  setzen({ umgezogen: true });
  void aussenAbholen();
}
