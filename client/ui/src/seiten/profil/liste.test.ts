import { expect, test } from "vitest";
import type { Inhalt } from "../../bruecke/typen";
import { auswaehlen, bereich, eintraege, ohneFarbcodes, pingstufe, salamiAktiv } from "./liste";

const inhalt = (id: string, name: string | null, rest: Partial<Inhalt> = {}): Inhalt => ({
  id,
  kind: "mod",
  source: { type: "modrinth", project_id: `p${id}`, version_id: "v", file_name: `datei-${id}.jar`, download_url: null, file_hash_sha1: null },
  file_name_override: null,
  display_name: name,
  version: "1",
  game_versions: [],
  associated_loader: null,
  enabled: true,
  updates_enabled: true,
  modpack_origin: null,
  force_include_versions: [],
  ...rest,
});
const eigene = { kennung: "e", pfad: "mods/x.jar", name: "x-1.jar.disabled", art: "mod" as const, an: false, groesse: 1, angaben: [] };
const liste = eintraege({ inhalte: [inhalt("1", "Zoom"), inhalt("2", null, { enabled: false }), inhalt("3", "Älteste")], eigene: [eigene], kaputt: [] }, {});
const wahl = { suche: "", filter: "alle", reihe: "name" } as const;
const namen = (w: Partial<Parameters<typeof auswaehlen>[1]>, neu = {}) => auswaehlen(liste, { ...wahl, ...w }, neu, "de").map((e) => e.name);

test("Name aus Anzeige, sonst aus der Datei", () => expect(namen({})).toEqual(["Älteste", "datei-2", "x-1", "Zoom"]));
test("Filter, Suche und Reihenfolge", () => {
  expect(namen({ filter: "aus" })).toEqual(["datei-2", "x-1"]);
  expect(namen({ filter: "eigene" })).toEqual(["x-1"]);
  expect(namen({ suche: "DATEI-1" })).toEqual(["Zoom"]);
  expect(namen({ reihe: "neu" }, { "1": {} })[0]).toBe("Zoom");
});
test("Bereich in beide Richtungen, ohne Anfang nur der eine", () => {
  expect(bereich(["a", "b", "c", "d"], "c", "a")).toEqual(["a", "b", "c"]);
  expect(bereich(["a", "b"], null, "b")).toEqual(["b"]);
});
test("Salami-Mods fallen mit dem weg, was sie brauchen", () => {
  const m = (id: string, ...braucht: string[]) => ({ id, braucht, verfuegbar: id !== "neu" });
  const mods = [m("api"), m("menue", "api"), m("zoom", "menue"), m("neu"), m("karte", "neu"), m("allein")];
  expect([...salamiAktiv(mods, new Set(["api"]))]).toEqual(["allein"]);
  expect(salamiAktiv(mods, new Set()).size).toBe(4);
});
test("Farbcodes und Ping", () => {
  expect(ohneFarbcodes("§aMeine §lWelt")).toBe("Meine Welt");
  expect([20, 100, 200, 900].map(pingstufe)).toEqual([4, 3, 2, 1]);
});
