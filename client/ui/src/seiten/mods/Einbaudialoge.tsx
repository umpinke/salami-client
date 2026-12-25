import { useEinbau, frageSchliessen } from "./einbau";
import { Packvorschau } from "./Packvorschau";
import { Plan } from "./Plan";
import { Zielwahl } from "./Zielwahl";

/** Der eine offene Schritt beim Installieren */
export function Einbaudialoge() {
  const frage = useEinbau((s) => s.frage);
  if (frage?.art === "ziel") return <Zielwahl auftrag={frage.auftrag} />;
  if (frage?.art === "plan") return <Plan frage={frage.plan} />;
  if (frage?.art === "paket") {
    return <Packvorschau key={frage.paket.paket} paket={frage.paket} titel={frage.titel} bild={frage.bild} zu={(angelegt) => (angelegt ? useEinbau.setState({ frage: null }) : frageSchliessen())} />;
  }
  return null;
}
