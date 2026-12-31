import { expect, test } from "vitest";
import type { Angelegtes, Belohnungen, Bundle, Guertel, Hut, Katalog, Quest, Queststand } from "../../bruecke/dienste";
import { anprobieren, bundlelage, bundlesSortiert, etappe, etappenSortiert, frei, gehoert, gehtAb, herkunft, outfit, preisstufen, setAnprobe, streiten, tageBis, traegt } from "./modell";

const TAG = 86_400_000;
const hut = (id: string, rest: Partial<Hut> = {}): Hut => ({ id, names: { en_us: id }, parts: [], ...rest });
const gurt = (id: string, slot?: Guertel["slot"]): Guertel => ({ id, names: { en_us: id }, parts: [], slot });
const bundle = (id: string, beginn: number, ende: number | null, items: Bundle["items"] = []): Bundle => ({
  id,
  names: { en_us: id },
  texts: { en_us: "" },
  colors: ["#000000", "#ffffff"],
  beginn,
  ende,
  abholbar_bis: ende === null ? null : ende + 7 * TAG,
  items,
});
const item = (type: Bundle["items"][number]["type"], id: string, minutes = 30): Bundle["items"][number] => ({ type, id, minutes, points: 1, quest: `b-${id}`, reward: `r-${id}`, names: { en_us: id } });
const quest = (id: string, rest: Partial<Quest> = {}): Quest => ({
  id,
  art: "bundle",
  ziel: 30,
  fortschritt: 10,
  geschafft: false,
  abgeholt: false,
  belohnung: { punkte: 0, sticker: null, titel: null, teile: [] },
  wechsel: null,
  beginn: null,
  ende: null,
  abholbar_bis: null,
  bundle: null,
  names: null,
  ...rest,
});
const an = (...liste: Quest[]): Queststand => ({ lage: "an", geholt: 0, fehler: null, quests: { punkte: 0, guthaben: 0, gekauft: [], stufe: 1, stufe_ab: 0, naechste_ab: 1, titel: "", abholbar: 0, liste } });
const katalog = (rest: Partial<Katalog> = {}): Katalog => ({ stand: "frisch", hats: [], buddies: [], belts: [], wings: [], emotes: [], bundles: [], shop: [], ...rest });
const nichts: Belohnungen = { stand: "frisch", rewards: [], capes: {} };

test("Bundles: läuft, nur noch abholen, vorbei, bald; was zuerst endet, steht vorn", () => {
  const jetzt = 100 * TAG;
  const [bald, vorbei, dauer, spaet, frueh, holen] = [
    bundle("bald", 101 * TAG, 110 * TAG),
    bundle("vorbei", 0, 90 * TAG),
    bundle("dauer", 0, null),
    bundle("spaet", 0, 130 * TAG),
    bundle("frueh", 0, 103 * TAG),
    bundle("holen", 0, 98 * TAG),
  ] as const;
  expect([bald, vorbei, dauer, holen].map((b) => bundlelage(b, jetzt))).toEqual(["bald", "vorbei", "laeuft", "abholen"]);
  expect(bundlesSortiert([bald, vorbei, dauer, spaet, frueh, holen], jetzt).map((b) => b.id)).toEqual(["frueh", "spaet", "dauer", "holen", "bald", "vorbei"]);
  expect([tageBis(jetzt + 1, jetzt), tageBis(jetzt + TAG, jetzt), tageBis(jetzt + TAG + 1, jetzt)]).toEqual([1, 1, 2]);
});

test("Etappen: ohne Queststand bleibt der Fortschritt offen statt null Minuten", () => {
  const i = item("hat", "a");
  expect(etappe(i, null, null)).toEqual({ art: "zu", ziel: 30 });
  expect(etappe(i, nichts, { lage: "aus" })).toEqual({ art: "zu", ziel: 30 });
  expect(etappe(i, nichts, an(quest("b-a")))).toEqual({ art: "laeuft", minuten: 10, ziel: 30 });
  expect(etappe(i, nichts, an(quest("b-a", { geschafft: true })))).toEqual({ art: "abholbar" });
  expect(etappe(i, nichts, an(quest("b-a", { geschafft: true, abgeholt: true })))).toEqual({ art: "meins" });
  expect(etappe(i, { ...nichts, rewards: ["r-a"] }, null)).toEqual({ art: "meins" });
});

test("Etappen: Abholbares vorn, dann das Nächste, Eigenes am Ende", () => {
  const e = (name: string, etappe: ReturnType<typeof import("./modell").etappe>) => ({ name, e: etappe });
  const liste = [e("alt", { art: "meins" }), e("fern", { art: "zu", ziel: 900 }), e("bald", { art: "laeuft", minuten: 10, ziel: 30 }), e("fertig", { art: "abholbar" }), e("später", { art: "laeuft", minuten: 10, ziel: 60 }), e("neu", { art: "meins" })];
  expect(etappenSortiert(liste).map((x) => x.name)).toEqual(["fertig", "bald", "später", "fern", "alt", "neu"]);
});

test("Herkunft: erst das laufende Bundle, dann eine Sonder-Quest, sonst nichts", () => {
  const jetzt = 100 * TAG;
  const k = katalog({ bundles: [bundle("alt", 0, 50 * TAG, [item("hat", "a")]), bundle("neu", 0, null, [item("hat", "a", 60)])] });
  expect(herkunft(k, "hat", "a", null, jetzt)).toMatchObject({ art: "bundle", minuten: 60, lage: "laeuft", bundle: { id: "neu" } });
  const sonder = quest("x", { art: "sonder", belohnung: { punkte: 0, sticker: null, titel: null, teile: [{ type: "emote", id: "e" }] } });
  expect(herkunft(k, "emote", "e", an(sonder), jetzt)).toMatchObject({ art: "quest" });
  expect(herkunft(k, "emote", "e", null, jetzt)).toBeNull();
  expect([frei(undefined, null), frei("r", null), frei("r", nichts)]).toEqual([true, false, false]);
});

test("Punkte-Shop: Herkunft nennt den Preis; Gekauftes gehört einem sofort, nicht erst mit den Belohnungen", () => {
  const k = katalog({ shop: [{ type: "hat", id: "a", price: 800, reward: "shop_a", names: { en_us: "a" } }] });
  expect(herkunft(k, "hat", "a", null, 0)).toMatchObject({ art: "punkte", teil: { price: 800 } });
  expect(herkunft(k, "belt", "a", null, 0)).toBeNull();
  const q = an();
  expect(gehoert("shop_a", nichts, q)).toBe(false);
  if (q.lage === "an") q.quests.gekauft = ["shop_a"];
  expect([gehoert("shop_a", nichts, q), gehoert("shop_b", nichts, q), gehoert(undefined, null, null)]).toEqual([true, false, true]);
});

test("Hüte streiten um denselben Platz und um mit ausgefüllte Plätze", () => {
  const [muetze, brille, kapuze] = [hut("muetze"), hut("brille", { slot: "face" }), hut("kapuze", { covers: ["face"] })];
  expect([streiten(muetze, brille), streiten(brille, kapuze), streiten(kapuze, muetze)]).toEqual([false, true, true]);
  const davor = [{ art: "hat", teil: muetze } as const, { art: "hat", teil: brille } as const, { art: "belt", teil: gurt("g") } as const];
  expect(anprobieren(davor, { art: "hat", teil: kapuze }).map((s) => s.teil.id)).toEqual(["g", "kapuze"]);
  expect(gehtAb(davor, { art: "hat", teil: kapuze }).map((s) => s.teil.id)).toEqual(["muetze", "brille"]);
  expect(gehtAb(davor, { art: "belt", teil: gurt("h", "neck") })).toEqual([]);
});

test("Das ganze Set: Bei Streit bleibt das spätere Teil", () => {
  const k = katalog({ hats: [hut("a"), hut("b")], belts: [gurt("g")], bundles: [] });
  expect(setAnprobe(k, bundle("x", 0, null, [item("hat", "a"), item("belt", "g"), item("emote", "fehlt"), item("hat", "b")])).map((s) => s.teil.id)).toEqual(["g", "b"]);
});

test("Großes Set: von jeder Art nur das wertvollste Teil, kein Rucksack unter den Flügeln", () => {
  const k = katalog({ hats: [hut("a"), { ...hut("b"), slot: "face" }], belts: [gurt("hals", "neck"), gurt("ruecken", "back")], wings: [hut("f")], buddies: [hut("d"), hut("e")] });
  const teile = [item("hat", "a"), item("hat", "b"), item("belt", "hals"), item("belt", "ruecken"), item("wings", "f"), item("buddy", "d"), item("buddy", "e")];
  const voll = [...teile, ...Array.from({ length: 6 }, (_, i) => item("emote", `x${i}`))];
  expect(setAnprobe(k, bundle("x", 0, null, voll)).map((s) => s.teil.id)).toEqual(["b", "hals", "f", "e"]);
  expect(setAnprobe(k, bundle("x", 0, null, teile)).map((s) => s.teil.id)).toEqual(["a", "b", "hals", "ruecken", "f", "e"]);
});

test("Unbekanntes Angelegtes ist nicht dasselbe wie nichts", () => {
  const a: Angelegtes = { hats: null, belts: [], wings: "", buddies: [{ id: "d", place: "hand" }], place: "shoulder" };
  expect([traegt(a, "hat", "x"), traegt(a, "belt", "x"), traegt(a, "wings", "x"), traegt(a, "buddy", "d"), traegt(null, "belt", "x")]).toEqual([null, false, false, true, null]);
  expect(outfit(katalog({ buddies: [hut("d")] }), a)).toMatchObject([{ art: "buddy", platz: "hand" }]);
});

test("Punkte-Shop: nach Preis in Stufen, Eigenes zuletzt, leere Stufen fehlen", () => {
  const teil = (id: string, price: number) => ({ type: "hat" as const, id, price, reward: `shop_${id}`, names: { en_us: id } });
  const stufen = preisstufen([teil("d", 12000), teil("b", 900), teil("a", 300), teil("e", 1000), teil("c", 3500)], (i) => i.id === "a");
  expect(stufen.map(([s, teile]) => [s, teile.map((x) => x.id)])).toEqual([["klein", ["b", "e"]], ["gross", ["c"]], ["legendaer", ["d"]], ["meins", ["a"]]]);
});
