/** Freunde und Gespräche. Liegt außerhalb der Seite: Entwürfe, Angefangenes und Zahlen in der Leiste überleben jeden Wechsel. */
import { create } from "zustand";
import { befehle, neuerVorgang } from "../../bruecke/befehle";
import type { Anhangquelle, Freund, Freundestand, Nachricht } from "../../bruecke/dienste";
import { hoere } from "../../bruecke/ereignisse";
import type { Fehler, Id } from "../../bruecke/typen";
import { ereignis, useAnruf } from "../../anruf/speicher";
import { alsFehler, fehlerMelden } from "../../speicher/daten";
import { beiKontowechsel } from "../../speicher/konto";
import { useSeiten } from "../../speicher/seiten";

/** Eigene Nachricht, die der Server noch nicht bestätigt hat */
export interface Unterwegs {
  nr: number;
  text: string;
  zeit: number;
  fehler?: Fehler;
  /** Nur bei Anhängen */
  datei?: { quelle: Anhangquelle; name: string; vorgang: Id; anteil: number };
}

export interface Gespraech {
  /** `null`: noch nicht geladen */
  liste: Nachricht[] | null;
  fehler?: Fehler;
  unterwegs: Unterwegs[];
  /** Kam an, während das Gespräch noch lud */
  vorab: Nachricht[];
}

interface Freunde {
  stand: Freundestand | null;
  offen: Id | null;
  gespraeche: Record<Id, Gespraech>;
  entwuerfe: Record<Id, string>;
  /** Anhänge, die gerade geladen werden: 0 bis 1; ein Fehler bleibt stehen, bis man es noch einmal versucht. */
  laedt: Record<string, number | Fehler>;
}

const LEER: Omit<Freunde, "stand"> = { offen: null, gespraeche: {}, entwuerfe: {}, laedt: {} };
export const useFreunde = create<Freunde>(() => ({ stand: null, ...LEER }));

/** So viele Nachrichten je Gespräch bleiben im Speicher. */
const HOECHSTENS = 400;

/** Nach ID zusammengeführt und sortiert; die neuere Fassung gewinnt, aber einmal Geladenes bleibt `da`. */
export function zusammen(alt: Nachricht[], neu: Nachricht[]): Nachricht[] {
  const alle = new Map(alt.map((n) => [n.id, n]));
  for (const n of neu) {
    const da = alle.get(n.id)?.anhang?.da;
    alle.set(n.id, da && n.anhang && !n.anhang.da ? { ...n, anhang: { ...n.anhang, da } } : n);
  }
  return [...alle.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(-HOECHSTENS);
}

const OHNE: Gespraech = { liste: null, unterwegs: [], vorab: [] };
function gespraechAendern(spieler: Id, tun: (g: Gespraech) => Partial<Gespraech>) {
  useFreunde.setState((s) => {
    const g = s.gespraeche[spieler] ?? OHNE;
    return { gespraeche: { ...s.gespraeche, [spieler]: { ...g, ...tun(g) } } };
  });
}

/** Zählt nur, wenn der Spieler wirklich hinschaut. */
export const sichtbar = () => {
  const { liste, stelle } = useSeiten.getState();
  return liste[stelle]?.seite === "freunde" && document.visibilityState === "visible" && document.hasFocus();
};

let standlauf = 0;
export async function standLaden() {
  const meiner = ++standlauf;
  try {
    const stand = await befehle.freunde_stand();
    if (meiner === standlauf) standSetzen(stand);
  } catch (f) {
    if (meiner === standlauf) fehlerMelden(f);
  }
}

function standSetzen(stand: Freundestand) {
  const vorher = useFreunde.getState().stand;
  const anderer = stand.liste && vorher?.liste && stand.liste.ich.uuid !== vorher.liste.ich.uuid;
  const { offen } = useFreunde.getState();
  const nochda = !stand.liste || stand.liste.freunde.some((f) => f.uuid === offen);
  const wieder = offen && vorher && vorher.verbindung !== "verbunden" && stand.verbindung === "verbunden";
  if (wieder) gespraechAendern(offen, () => ({ fehler: undefined }));
  useFreunde.setState({ stand, ...(anderer ? LEER : nochda ? {} : { offen: null }) });
  if (["aus", "abgemeldet", "abgelaufen"].includes(stand.verbindung)) {
    useFreunde.setState(LEER);
    ereignis({ type: "abort", reason: "switched_off" });
  }
  hinschauen();
}

let leselauf = 0;
/** Gilt beim Server als gelesen, darum nur für das offene, sichtbare Gespräch. */
export async function lesen(spieler: Id) {
  const meiner = ++leselauf;
  gespraechAendern(spieler, () => ({ fehler: undefined }));
  try {
    const liste = await befehle.chat_lesen({ spieler });
    gespraechAendern(spieler, (g) => ({ liste: zusammen([...(g.liste ?? []), ...g.vorab], liste), vorab: [] }));
  } catch (f) {
    const fehler = alsFehler(f);
    if (meiner === leselauf && !fehler.abbruch) gespraechAendern(spieler, () => ({ fehler }));
  }
}

/** Lädt das offene Gespräch oder meldet Neues als gelesen, sobald es wirklich zu sehen ist. */
export function hinschauen() {
  const { offen, stand, gespraeche } = useFreunde.getState();
  if (!offen || !stand?.liste || !sichtbar()) return;
  const g = gespraeche[offen];
  if (!g?.liste) {
    if (!g?.fehler && stand.verbindung === "verbunden" && laedtGerade !== offen) {
      laedtGerade = offen;
      void lesen(offen).finally(() => (laedtGerade = null));
    }
  } else if (stand.liste.ungelesen[offen] && meldetGerade !== offen) {
    meldetGerade = offen;
    void befehle
      .chat_gelesen({ spieler: offen })
      .catch(() => {})
      .finally(() => (meldetGerade = null));
  }
}
let laedtGerade: Id | null = null;
let meldetGerade: Id | null = null;

export function oeffnen(spieler: Id | null) {
  useFreunde.setState({ offen: spieler });
  if (spieler) gespraechAendern(spieler, () => ({ fehler: undefined }));
  hinschauen();
}

export const entwurfSetzen = (spieler: Id, text: string) => useFreunde.setState((s) => ({ entwuerfe: { ...s.entwuerfe, [spieler]: text } }));

function angekommen(spieler: Id, n: Nachricht, nr?: number) {
  gespraechAendern(spieler, (g) => {
    // Die Nachricht kommt auch als Ereignis, oft vor der Antwort: dann verschwindet die erste mit demselben Text.
    const eigene = nr !== undefined ? g.unterwegs.findIndex((u) => u.nr === nr) : g.unterwegs.findIndex((u) => !u.fehler && !u.datei && n.von !== spieler && u.text === n.text);
    const neu = g.liste ? { liste: zusammen(g.liste, [n]) } : { vorab: [...g.vorab, n] };
    return { ...neu, unterwegs: g.unterwegs.filter((_, i) => i !== eigene) };
  });
}

let nummer = 0;
const unterwegsAendern = (spieler: Id, nr: number, teil: Partial<Unterwegs>) =>
  gespraechAendern(spieler, (g) => ({ unterwegs: g.unterwegs.map((u) => (u.nr === nr ? { ...u, ...teil } : u)) }));
export const verwerfen = (spieler: Id, nr: number) => gespraechAendern(spieler, (g) => ({ unterwegs: g.unterwegs.filter((u) => u.nr !== nr) }));

/** Nacheinander, damit die Reihenfolge stimmt */
let reihe: Promise<unknown> = Promise.resolve();

export function senden(spieler: Id, text: string) {
  const sauber = text.trim();
  if (!sauber) return;
  const u: Unterwegs = { nr: ++nummer, text: sauber, zeit: Date.now() };
  gespraechAendern(spieler, (g) => ({ unterwegs: [...g.unterwegs, u] }));
  entwurfSetzen(spieler, "");
  reihe = reihe.then(() => abschicken(spieler, u));
}

export function anhaengen(spieler: Id, quelle: Anhangquelle, name: string) {
  const u: Unterwegs = { nr: ++nummer, text: "", zeit: Date.now(), datei: { quelle, name, vorgang: neuerVorgang(), anteil: 0 } };
  gespraechAendern(spieler, (g) => ({ unterwegs: [...g.unterwegs, u] }));
  // Große Dateien halten Text nicht auf.
  void abschicken(spieler, u);
}

async function abschicken(spieler: Id, u: Unterwegs) {
  try {
    const n = u.datei
      ? await befehle.chat_anhang_senden({ spieler, anhang: u.datei.quelle, vorgang: u.datei.vorgang })
      : await befehle.chat_senden({ spieler, text: u.text });
    angekommen(spieler, n, u.nr);
  } catch (f) {
    const fehler = alsFehler(f);
    if (fehler.abbruch) verwerfen(spieler, u.nr);
    else unterwegsAendern(spieler, u.nr, { fehler });
  }
}

export function nochmalSenden(spieler: Id, u: Unterwegs) {
  const neu: Unterwegs = { ...u, fehler: undefined, datei: u.datei && { ...u.datei, vorgang: neuerVorgang(), anteil: 0 } };
  unterwegsAendern(spieler, u.nr, neu);
  if (neu.datei) void abschicken(spieler, neu);
  else reihe = reihe.then(() => abschicken(spieler, neu));
}

const vorgaenge = new Map<Id, string>();
const laedtSetzen = (anhang: string, wert: number | Fehler | null) =>
  useFreunde.setState((s) => {
    const laedt = { ...s.laedt };
    if (wert === null) delete laedt[anhang];
    else laedt[anhang] = wert;
    return { laedt };
  });

export async function anhangLaden(spieler: Id, anhang: string) {
  if (typeof useFreunde.getState().laedt[anhang] === "number") return;
  const vorgang = neuerVorgang();
  vorgaenge.set(vorgang, anhang);
  laedtSetzen(anhang, 0);
  try {
    await befehle.chat_anhang_laden({ anhang, vorgang });
    anhangAendern(spieler, anhang, { da: true });
    laedtSetzen(anhang, null);
  } catch (f) {
    const fehler = alsFehler(f);
    if (fehler.code === "gibt_es_nicht") anhangAendern(spieler, anhang, { abgelaufen: true });
    laedtSetzen(anhang, fehler.abbruch || fehler.code === "gibt_es_nicht" ? null : fehler);
  } finally {
    vorgaenge.delete(vorgang);
  }
}

const anhangAendern = (spieler: Id, id: string, teil: { da?: boolean; abgelaufen?: boolean }) =>
  gespraechAendern(spieler, (g) => ({ liste: g.liste?.map((n) => (n.anhang?.id === id ? { ...n, anhang: { ...n.anhang, ...teil } } : n)) ?? null }));

export async function schalten(an: boolean): Promise<Fehler | null> {
  try {
    const stand = await befehle.freunde_schalten({ an });
    standlauf++;
    standSetzen(stand);
    return null;
  } catch (f) {
    return alsFehler(f);
  }
}

export async function anrufeSchalten(an: boolean) {
  try {
    const stand = await befehle.freunde_anrufe_schalten({ an });
    standlauf++;
    standSetzen(stand);
  } catch (f) {
    fehlerMelden(f);
  }
}

/** Zahl in der Leiste: ungelesene Nachrichten und offene Anfragen */
export function neues(stand: Freundestand | null): number {
  if (!stand?.liste) return 0;
  return stand.liste.eingehend.length + Object.values(stand.liste.ungelesen).reduce((a, b) => a + b, 0);
}
export const freundVon = (stand: Freundestand | null, id: Id | null): Freund | undefined => stand?.liste?.freunde.find((f) => f.uuid === id);

export function freundeVerbinden() {
  void hoere("freunde_geaendert", () => void standLaden());
  void hoere("chat_nachricht", ({ spieler, nachricht }) => {
    angekommen(spieler, nachricht);
    hinschauen();
  });
  void hoere("chat_veraltet", () => {
    const { offen, gespraeche } = useFreunde.getState();
    // Andere Gespräche liest die Seite beim nächsten Öffnen neu; das Angefangene bleibt.
    useFreunde.setState({ gespraeche: Object.fromEntries(Object.entries(gespraeche).map(([id, g]) => [id, id === offen ? g : { ...g, liste: null, vorab: [] }])) });
    if (offen && sichtbar()) void lesen(offen);
    else if (offen) gespraechAendern(offen, () => ({ liste: null, vorab: [] }));
  });
  void hoere("uebertragung", ({ vorgang, bytes, bytes_gesamt }) => {
    const anteil = bytes_gesamt > 0 ? Math.min(1, bytes / bytes_gesamt) : 0;
    const anhang = vorgaenge.get(vorgang);
    if (anhang) return laedtSetzen(anhang, anteil);
    for (const [spieler, g] of Object.entries(useFreunde.getState().gespraeche)) {
      const u = g.unterwegs.find((x) => x.datei?.vorgang === vorgang);
      if (u?.datei) unterwegsAendern(spieler, u.nr, { datei: { ...u.datei, anteil } });
    }
  });
  beiKontowechsel(() => {
    useFreunde.setState(LEER);
    void standLaden();
  });
  useSeiten.subscribe(hinschauen);
  window.addEventListener("focus", hinschauen);
  document.addEventListener("visibilitychange", hinschauen);
}

/** Beim Öffnen des Programms: Klingelte es schon vor dem Neuladen, klingelt es weiter. */
export async function freundeHolen() {
  await standLaden();
  const k = useFreunde.getState().stand?.klingelt;
  if (k && useAnruf.getState().anruf.phase === "idle") ereignis({ type: "incoming", callId: k.anruf, peer: k.von });
}
