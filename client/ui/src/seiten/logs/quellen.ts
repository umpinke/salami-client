import { befehle } from "../../bruecke/befehle";
import type { Id, Laufansicht, Protokolldatei } from "../../bruecke/typen";
import { fehlerMelden } from "../../speicher/daten";
import type { Zeilenquelle } from "./leser";

export const quelleVomLauf = (lauf: Pick<Laufansicht, "id" | "laeuft">): Zeilenquelle => ({
  schluessel: lauf.id,
  laeuft: lauf.laeuft,
  lesen: (marke, menge) => befehle.lauf_protokoll({ lauf: lauf.id, marke, menge }),
  ordner: () => void befehle.lauf_ordner_oeffnen({ lauf: lauf.id }).catch(fehlerMelden),
  hochladen: () => befehle.lauf_protokoll_hochladen({ lauf: lauf.id }),
});

/** Datei aus `protokolle_liste`; `laeuft`, wenn das Spiel gerade hineinschreibt. */
export const quelleVonDatei = (profil: Id, { datei }: Pick<Protokolldatei, "datei">, laeuft = false): Zeilenquelle => ({
  schluessel: `${profil}/${datei}`,
  laeuft,
  lesen: (marke, menge) => befehle.protokoll_lesen({ profil, datei, marke, menge }),
  ordner: () => void befehle.protokoll_ordner_oeffnen({ profil, datei }).catch(fehlerMelden),
  hochladen: () => befehle.protokoll_hochladen({ profil, datei }),
});
