import { useAblauf } from "../speicher/start";
import { Absturz } from "./Absturz";
import { Anmelden } from "./Anmelden";
import { Handladen } from "./Handladen";
import { Stoppen } from "./Stoppen";
import { OrdnerFehlt, Startfehler } from "./Startfragen";

/** Zeigt die vorderste offene Frage zum Spielstart. */
export function Fragen() {
  const f = useAblauf((s) => s.fragen[0]);
  // Ein neuer Schlüssel je Frage, damit kein Zustand der vorigen hängen bleibt.
  const nr = useAblauf((s) => s.fragen.length);
  if (!f) return null;
  switch (f.art) {
    case "anmelden":
    case "kinderkonto":
      return <Anmelden key={nr} frage={f} />;
    case "ordner":
      return <OrdnerFehlt key={nr} frage={f} />;
    case "handladung":
      return <Handladen key={nr} frage={f} />;
    case "fehler":
      return <Startfehler key={nr} frage={f} />;
    case "absturz":
      return <Absturz key={f.lauf.id} lauf={f.lauf} />;
    case "stoppen":
      return <Stoppen key={nr} laeufe={f.laeufe} />;
  }
}
