/** Stand des Shops. Liegt außerhalb der Seite: Beim Wiederkommen ist alles gleich da und wird im Hintergrund geprüft. */
import { useEffect, useState } from "react";
import { create } from "zustand";
import { befehle } from "../../bruecke/befehle";
import type { Angelegtes, Belohnungen, Buddyplatz, Capesammlung, Galerie, Katalog, Queststand, Wartend } from "../../bruecke/dienste";
import { hoere, type Ereignisse } from "../../bruecke/ereignisse";
import type { Aussehen, Fehler, Konto } from "../../bruecke/typen";
import { alsFehler, useDaten } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { gehen, ortErgaenzen, useSeiten, type Ort } from "../../speicher/seiten";
import { fragen } from "../../speicher/start";
import { texte } from "../../sprache";
import type { Rueckenart } from "./drei/puppe";
import type { Bereich } from "./modell";

interface Stand {
  katalog: Katalog;
  belohnungen: Belohnungen;
  angelegtes: Angelegtes;
  sammlung: Capesammlung;
  galerie: Galerie;
  quests: Queststand;
  aussehen: Aussehen;
  mini: Buddyplatz | null;
  /** `null`: Dieses Konto prüft keine Capes. */
  pruefliste: Wartend[] | null;
}
type Was = keyof Stand;

export type Capereiter = "salami" | "eigene" | "galerie" | "pruefen";

interface Shopspeicher {
  werte: Partial<Stand>;
  fehler: Partial<Record<Was, Fehler>>;
  /** Für wen die Werte gelten */
  konto: string | null;
  bereich: Bereich;
  bundle: string | null;
  /** gewähltes Teil, Emote, Cape oder Platz des Mini Me im gezeigten Bereich */
  wahl: string | null;
  nurMeine: boolean;
  capes: Capereiter;
  ruecken: Rueckenart;
  /** gewählter Platz des nächsten Buddys; `null`: der übliche */
  platz: Buddyplatz | null;
  /** Woran gerade gearbeitet wird; so lange sind die Knöpfe gesperrt. */
  arbeitet: string | null;
}

const adresse = new URLSearchParams(import.meta.env.DEV ? location.search : "");
const ANFANG: Omit<Shopspeicher, "werte" | "fehler"> = {
  konto: null,
  bereich: (adresse.get("bereich") as Bereich | null) ?? "bundles",
  bundle: adresse.get("bundle"),
  wahl: adresse.get("teil"),
  nurMeine: false,
  capes: (adresse.get("capes") as Capereiter | null) ?? "salami",
  ruecken: "umhang",
  platz: null,
  arbeitet: null,
};
export const useShop = create<Shopspeicher>(() => ({ ...ANFANG, werte: {}, fehler: {} }));

/** Nur die letzte Antwort zählt, und nur für das Konto, für das gefragt wurde. */
const laeufe: Partial<Record<Was, number>> = {};
async function laden<W extends Was>(was: W, holen: () => Promise<Stand[W]>) {
  const meiner = (laeufe[was] = (laeufe[was] ?? 0) + 1);
  const { konto } = useShop.getState();
  const gilt = () => laeufe[was] === meiner && useShop.getState().konto === konto;
  try {
    const wert = await holen();
    if (gilt()) useShop.setState((s) => ({ werte: { ...s.werte, [was]: wert }, fehler: { ...s.fehler, [was]: undefined } }));
  } catch (e) {
    const f = alsFehler(e);
    if (gilt() && !f.abbruch) useShop.setState((s) => ({ fehler: { ...s.fehler, [was]: f } }));
  }
}

const LADEN = {
  katalog: (neu: boolean) => laden("katalog", () => befehle.katalog_lesen({ neu })),
  belohnungen: (neu: boolean) => laden("belohnungen", () => befehle.belohnungen_lesen({ neu })),
  angelegtes: () => laden("angelegtes", () => befehle.angelegtes_lesen()),
  sammlung: () => laden("sammlung", () => befehle.salamicapes_liste()),
  galerie: (neu: boolean) => laden("galerie", () => befehle.galerie_lesen({ neu })),
  mini: () => laden("mini", () => befehle.mini_me_lesen()),
  quests: (neu: boolean) => laden("quests", () => befehle.quests_lesen({ neu })),
  pruefliste: () => laden("pruefliste", () => befehle.pruefliste_lesen()),
};
export const neuLaden = (was: keyof typeof LADEN) => LADEN[was](true);

export function setzen<W extends Was>(was: W, wert: Stand[W]) {
  // Eine Antwort von davor soll das nicht wieder überschreiben.
  laeufe[was] = (laeufe[was] ?? 0) + 1;
  useShop.setState((s) => ({ werte: { ...s.werte, [was]: wert } }));
}

const HOERT: Partial<Record<keyof Ereignisse, () => Promise<void>>> = {
  katalog_geaendert: () => LADEN.katalog(false),
  belohnungen_geaendert: () => LADEN.belohnungen(false),
  angelegtes_geaendert: () => LADEN.angelegtes(),
  // `eigenes` in der Galerie hängt an den eigenen Capes.
  salamicapes_geaendert: async () => {
    await Promise.all([LADEN.sammlung(), useShop.getState().werte.galerie && LADEN.galerie(false)]);
  },
  spielende: () => LADEN.mini(),
  quests_geaendert: () => LADEN.quests(false),
};

export const aktivesKonto = (): Konto | null => useDaten.getState().konten?.find((k) => k.aktiv) ?? null;

/** Lädt alles und hält es frisch, solange die Seite offen ist. */
export function useShopladen() {
  const konto = useDaten((s) => s.konten?.find((k) => k.aktiv)?.id ?? "");
  const gilt = useDaten((s) => s.konten?.find((k) => k.aktiv)?.neuanmeldung_noetig === false);
  const galerie = useShop((s) => s.bereich === "capes");

  useEffect(() => {
    // Was am Konto hängt, darf nach einem Wechsel nicht stehen bleiben.
    if (useShop.getState().konto !== konto) {
      useShop.setState((s) => ({ konto, fehler: {}, werte: { katalog: s.werte.katalog, galerie: s.werte.galerie } }));
    }
    void LADEN.katalog(false);
    void LADEN.belohnungen(false);
    void LADEN.angelegtes();
    void LADEN.sammlung();
    void LADEN.mini();
    void LADEN.quests(false);
    if (gilt) void laden("aussehen", () => befehle.aussehen({ konto }));
    const ab = Object.entries(HOERT).map(([name, tun]) => hoere(name as keyof Ereignisse, () => void tun()));
    return () => ab.forEach((a) => void a.then((abmelden) => abmelden()));
  }, [konto, gilt]);

  useEffect(() => {
    if (galerie) void LADEN.galerie(false);
  }, [galerie, konto]);

  // Neue Einreichungen sollen Prüfern auffallen, solange der Shop offen ist.
  const prueft = useShop((s) => !!s.werte.pruefliste);
  useEffect(() => {
    if (gilt) void LADEN.pruefliste();
  }, [konto, gilt]);
  useEffect(() => {
    if (!prueft) return;
    const uhr = setInterval(() => document.visibilityState === "visible" && void LADEN.pruefliste(), 60_000);
    return () => clearInterval(uhr);
  }, [prueft]);

  // Den Prüfstand fragt das Programm nur nach, wenn jemand die Liste liest.
  const wartet = useShop((s) => s.bereich === "capes" && (s.werte.sammlung?.capes.some((c) => c.pruefung.stand === "wird_geprueft") ?? false));
  useEffect(() => {
    if (!wartet) return;
    const uhr = setInterval(() => document.visibilityState === "visible" && void LADEN.sammlung(), 65_000);
    return () => clearInterval(uhr);
  }, [wartet]);
}

export function anmelden() {
  const k = aktivesKonto();
  fragen(k ? { art: "anmelden", grund: "abgelaufen", name: k.name } : { art: "anmelden", grund: "wunsch" });
}

/** Eine Handlung zur Zeit; Fehler werden gemeldet, bei fehlender Anmeldung öffnet sich die. */
export async function tun<T>(name: string, auftrag: () => Promise<T>): Promise<T | undefined> {
  if (useShop.getState().arbeitet) return undefined;
  useShop.setState({ arbeitet: name });
  try {
    return await auftrag();
  } catch (e) {
    const f = alsFehler(e);
    if (f.code === "kein_konto" || f.code === "neuanmeldung_noetig") anmelden();
    else if (!f.abbruch) melden("fehler", f.titel, f.text);
    if (f.code === "schon_erledigt" || f.code === "gibt_es_nicht" || f.code === "nicht_erlaubt") {
      void LADEN.quests(true);
      void LADEN.belohnungen(true);
    }
    return undefined;
  } finally {
    useShop.setState({ arbeitet: null });
  }
}

/** Steht der Shop vorn, wird ein anderer Bereich oder ein anderes Bundle ein Schritt im Verlauf. */
export function hin(ziel: Partial<Pick<Shopspeicher, "bereich" | "bundle" | "wahl" | "capes">>) {
  useShop.setState({ wahl: null, platz: null, ...ziel });
  const { liste, stelle } = useSeiten.getState();
  if (liste[stelle]?.seite === "shop") gehen(shoport());
}

export function shoport(): Ort {
  const { bereich, bundle } = useShop.getState();
  return { seite: "shop", bereich, ...(bereich === "bundles" && bundle ? { bundle } : {}) };
}

/** Der Shop zeigt, was im Verlauf steht. Ohne Angabe bleibt er, wie man ihn verließ, und der Verlauf merkt es sich. */
export function ortZeigen(ort: Ort) {
  if (ort.seite !== "shop") return;
  if (!ort.bereich && !ort.bundle) return ortErgaenzen(shoport());
  const [bereich, bundle] = [ort.bereich ?? "bundles", ort.bundle ?? null];
  const jetzt = useShop.getState();
  if (jetzt.bereich !== bereich || jetzt.bundle !== bundle) useShop.setState({ wahl: null, platz: null, bereich, bundle });
}

/** Legt ein Bild als eigenes Cape an und zeigt es; ob es eines ist, prüft das Programm. */
export async function capeAusDatei(datei: string) {
  const c = await befehle.salamicape_hinzufuegen({ quelle: { art: "datei", datei }, name: null, ersetzt: null });
  await neuLaden("sammlung");
  hin({ bereich: "capes", capes: "eigene", wahl: `eigen:${c.id}` });
  melden("gut", texte().shopSeite.capes.hinzu(c.name));
}

/** Angemeldet und Anmeldung gültig? */
export function useAngemeldet(): boolean {
  return useDaten((s) => s.konten?.find((k) => k.aktiv)?.neuanmeldung_noetig === false);
}

/** `true`, wenn `wahr` schon eine Weile gilt: Ein Hinweis, der gleich wieder verschwindet, stört nur. */
export function useLange(wahr: boolean, ms: number): boolean {
  const [lange, setLange] = useState(false);
  useEffect(() => {
    if (!wahr) return;
    const uhr = setTimeout(() => setLange(true), ms);
    return () => {
      clearTimeout(uhr);
      setLange(false);
    };
  }, [wahr, ms]);
  return wahr && lange;
}
