import { create } from "zustand";
import { befehle, neuerVorgang } from "../../bruecke/befehle";
import type { Fehler, Id, Marke, Paket } from "../../bruecke/typen";
import { alsFehler, fehlerMelden } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { texte } from "../../sprache";
import type { useEinbau } from "../mods/einbau";

export type Weg = "wege" | "eigen" | "launcher" | "code";

export type Packstand =
  | { art: "liest"; vorgang: Id; name: string }
  /** `von`: Spieler, der es per Code teilt */
  | { art: "vorschau"; paket: Paket; von?: string }
  | { art: "fehler"; fehler: Fehler; datei: Marke; name: string };

/** Liegt außerhalb der Seiten: Ein Link von außen oder ein Seitenwechsel bricht keinen Import ab. */
export const useEinfuhr = create<{ weg: Weg | null; pack: Packstand | null; umzug: boolean }>(() => ({ weg: null, pack: null, umzug: false }));

export const erstellen = (weg: Weg | null = "wege") => useEinfuhr.setState({ weg });
export const umzugLaeuft = (umzug: boolean) => useEinfuhr.setState({ umzug });

/** Es geht immer nur ein Import: aus einer Datei, von „Mods“ oder aus einem anderen Launcher. */
export function besetzt(einbau: typeof useEinbau): boolean {
  const { pack, umzug } = useEinfuhr.getState();
  const { frage, laeufe } = einbau.getState();
  // Ohne Profil laufen dort nur Modpacks.
  return umzug || (pack !== null && pack.art !== "fehler") || frage?.art === "paket" || laeufe.some((l) => l.profil === null);
}

/** `weitere`: so viele Packs lagen noch daneben; sie kommen nicht von allein dran. */
export async function packOeffnen(datei: Marke, name: string, weitere = 0) {
  // Erst hier geladen: Beim Start braucht das niemand.
  const { useEinbau } = await import("../mods/einbau");
  const t = texte().erstellenSeite.packung;
  if (besetzt(useEinbau)) return melden("hinweis", t.belegt, t.belegtText(name));
  if (weitere) melden("hinweis", t.nurEins(name, weitere), t.nurEinsText);
  const vorgang = neuerVorgang();
  const gilt = () => {
    const p = useEinfuhr.getState().pack;
    return p?.art === "liest" && p.vorgang === vorgang;
  };
  useEinfuhr.setState({ pack: { art: "liest", vorgang, name } });
  try {
    const paket = await befehle.modpack_oeffnen({ datei, vorgang });
    if (gilt()) useEinfuhr.setState({ pack: { art: "vorschau", paket } });
    else void befehle.modpack_verwerfen({ paket: paket.paket }).catch(() => {});
  } catch (f) {
    const fehler = alsFehler(f);
    if (gilt()) useEinfuhr.setState({ pack: fehler.abbruch ? null : { art: "fehler", fehler, datei, name } });
  }
}

export async function packWaehlen() {
  try {
    const [d] = await befehle.datei_waehlen({ zweck: "modpack" });
    if (d) await packOeffnen(d.datei, d.name);
  } catch (f) {
    fehlerMelden(f);
  }
}

export function packSchliessen(angelegt = false) {
  const { pack, weg } = useEinfuhr.getState();
  if (pack?.art === "liest") void befehle.vorgang_abbrechen({ vorgang: pack.vorgang }).catch(() => {});
  if (pack?.art === "vorschau" && !angelegt) void befehle.modpack_verwerfen({ paket: pack.paket.paket }).catch(() => {});
  // Nach dem Anlegen ist auch „Neues Profil“ dahinter erledigt; Angefangenes bleibt offen.
  useEinfuhr.setState({ pack: null, weg: angelegt && (weg === "wege" || weg === "code") ? null : weg });
}
