import { expect, test } from "vitest";
import { profil, viele } from "../bruecke/vorschau/daten";
import { hauptversion, ordnen, versionVergleichen, type Listenwunsch } from "./liste";

const alles: Listenwunsch = { suche: "", sortierung: "name", versionen: [], gruppe: null };
const liste = [
  profil(1, "Welt 10", "1.21.11", "fabric", { group: "Schule", last_played: 10 }),
  profil(2, "Welt 9", "26.3", "vanilla", { last_played: 30 }),
  profil(3, "Äpfel", "1.8.9", "forge", { pinned: true }),
];
const namen = (w: Partial<Listenwunsch>) =>
  ordnen(liste, { ...alles, ...w }, "de").zeilen.map((z) => (z.art === "profil" ? z.profil.name : `# ${z.name}`));

test("Hauptversionen", () => {
  expect(["1.21.11", "26.3-snapshot-2", "25w14a", "b1.7.3", "seltsam"].map(hauptversion)).toEqual(["1.21", "26.3", "25w", "b1.7", "seltsam"]);
});

test("Versionen vergleichen sich als Zahlen", () => {
  const richtig = ["b1.7.3", "1.8.9", "1.21.8", "1.21.11", "26.3-snapshot-2", "26.3", "26.3.1"];
  expect([...richtig].reverse().sort(versionVergleichen)).toEqual(richtig);
});

test("Angeheftete stehen immer oben, Zahlen in Namen zählen als Zahlen", () => {
  expect(namen({})).toEqual(["Äpfel", "Welt 9", "Welt 10"]);
  expect(namen({ sortierung: "zuletzt" })).toEqual(["Äpfel", "Welt 9", "Welt 10"]);
  expect(namen({ sortierung: "aelteste" })).toEqual(["Äpfel", "Welt 10", "Welt 9"]);
});

test("Suche findet Name und Gruppe, alle Wörter müssen passen", () => {
  expect(namen({ suche: "WELT schule" })).toEqual(["Welt 10"]);
  expect(namen({ suche: "fehlt" })).toEqual([]);
});

test("gefilterte Versionen bekommen Überschriften", () => {
  expect(namen({ versionen: ["1.21", "26.3"] })).toEqual(["# 26.3", "Welt 9", "# 1.21", "Welt 10"]);
});

test("Filter auf Verschwundenes zählen nicht", () => {
  const a = ordnen(liste, { ...alles, versionen: ["1.2"], gruppe: "weg" }, "de");
  expect(a).toMatchObject({ treffer: 3, aktiveVersionen: [], aktiveGruppe: null });
});

test("1.200 Profile bleiben vollständig", () => {
  const a = ordnen(viele(), alles, "de");
  expect(a.treffer).toBe(1200);
  expect(new Set(a.zeilen.map((z) => (z.art === "profil" ? z.profil.id : z.name))).size).toBe(1200);
});
