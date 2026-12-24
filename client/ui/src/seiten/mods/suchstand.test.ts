import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { verbindungSetzen } from "../../bruecke/befehle";
import type { Kurzinfo, Suche } from "../../bruecke/typen";
import { anfrage, sucherAnlegen } from "./suchstand";

const info = (projekt: string): Kurzinfo => ({
  plattform: "modrinth",
  projekt,
  titel: projekt,
  beschreibung: "",
  autor: null,
  bild: null,
  downloads: 0,
  geaendert: null,
  minecraft: [],
  lader: [],
  kategorien: [],
  bereich: "mod",
  webseite: null,
});
type Antwort = { treffer: Kurzinfo[]; gesamt: number };
let fragen: { suche: Suche; gut: (a: Antwort) => void; schlecht: (f: unknown) => void }[] = [];
const ruhe = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  fragen = [];
  vi.useFakeTimers();
  verbindungSetzen({
    rufe: (_, a) => new Promise((gut, schlecht) => fragen.push({ suche: (a as { suche: Suche }).suche, gut, schlecht })),
    hoere: () => Promise.resolve(() => {}),
    bild: () => "",
  });
});
afterEach(() => {
  vi.useRealTimers();
});

it("fragt beim Tippen erst nach einer Pause, beim Filtern sofort", async () => {
  const s = sucherAnlegen();
  s.aendern({ text: "s" });
  s.aendern({ text: "so" });
  s.aendern({ text: "sod" });
  expect(fragen).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(400);
  expect(fragen.map((f) => f.suche.text)).toEqual(["sod"]);
  s.aendern({ lader: ["fabric"] });
  expect(fragen).toHaveLength(2);
});

it("verwirft Antworten, die eine neuere Suche überholt hat", async () => {
  const s = sucherAnlegen();
  s.suchen();
  s.aendern({ sortierung: "neu" });
  fragen[1]?.gut({ treffer: [info("neu")], gesamt: 1 });
  await ruhe();
  fragen[0]?.gut({ treffer: [info("alt")], gesamt: 1 });
  await ruhe();
  expect(s.stand.getState().treffer?.map((t) => t.projekt)).toEqual(["neu"]);
});

it("verwirft auch, was während des Tippens noch ankommt, und alte Fehler", async () => {
  const s = sucherAnlegen();
  s.suchen();
  s.aendern({ text: "x" });
  fragen[0]?.schlecht({ code: "netz", titel: "", text: "", abbruch: false });
  await ruhe();
  expect(s.stand.getState().fehler).toBeNull();
});

it("lädt nach, ohne doppelte Einträge und ohne doppelt zu fragen", async () => {
  const s = sucherAnlegen();
  s.suchen();
  fragen[0]?.gut({ treffer: Array.from({ length: 40 }, (_, i) => info(`m${i}`)), gesamt: 42 });
  await ruhe();
  s.mehr();
  s.mehr();
  expect(fragen).toHaveLength(2);
  expect(fragen[1]?.suche.ab).toBe(40);
  fragen[1]?.gut({ treffer: [info("m39"), info("m40")], gesamt: 42 });
  await ruhe();
  const stand = s.stand.getState();
  expect(stand.treffer).toHaveLength(41);
  expect(stand.ende).toBe(true);
  s.mehr();
  expect(fragen).toHaveLength(2);
});

it("behält die Liste, wenn das Nachladen scheitert", async () => {
  const s = sucherAnlegen();
  s.suchen();
  fragen[0]?.gut({ treffer: Array.from({ length: 40 }, (_, i) => info(`m${i}`)), gesamt: 90 });
  await ruhe();
  s.mehr();
  fragen[1]?.schlecht({ code: "netz", titel: "weg", text: "", abbruch: false });
  await ruhe();
  expect(s.stand.getState()).toMatchObject({ fehler: null, laedtMehr: false, mehrFehler: { code: "netz" } });
  expect(s.stand.getState().treffer).toHaveLength(40);
});

it("nimmt im Profil dessen Version und Loader statt der Filter", () => {
  const wahl = { ...sucherAnlegen().stand.getState(), minecraft: ["1.8"], lader: ["forge" as const] };
  expect(anfrage(wahl, { game_version: "26.3", loader: "quilt" })).toMatchObject({ minecraft: ["26.3"], lader: ["quilt", "fabric"] });
  expect(anfrage({ ...wahl, art: "shader" }, undefined)).toMatchObject({ minecraft: ["1.8"], lader: [] });
  expect(anfrage({ ...wahl, quelle: "curse_forge", seite: "client" }, undefined).seite).toBeNull();
});

it("vergisst Kategorien beim Wechsel von Art oder Quelle", () => {
  const s = sucherAnlegen();
  s.aendern({ kategorien: ["magic"], minecraft: ["26.3"] });
  s.aendern({ art: "shader" });
  expect(s.stand.getState()).toMatchObject({ kategorien: [], minecraft: ["26.3"] });
});
