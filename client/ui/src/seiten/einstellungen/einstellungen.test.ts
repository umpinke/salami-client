import { expect, test } from "vitest";
import type { Gemeinsam } from "../../bruecke/typen";
import { andere, fest, leer, mitTeilen, teileAus } from "./ordner";
import { passt } from "./suche";

test("Suche: jedes Wort vom Wortanfang an, egal wie groß geschrieben und ohne Umlaute", () => {
  expect(passt("spei", "Arbeitsspeicher")).toBe(false);
  expect(passt("spei", "Arbeitsspeicher", "RAM Speicher")).toBe(true);
  expect(passt("argumente", "Java-Argumente")).toBe(true);
  expect(passt("", "Größe")).toBe(true);
  expect(passt("GROSSE", "Größe")).toBe(true);
  expect(passt("launcher verstecken", "Launcher beim Spielen verstecken")).toBe(true);
  expect(passt("launcher ram", "Launcher beim Spielen verstecken")).toBe(false);
});

const alt: Gemeinsam = {
  ...leer(0),
  id: "a",
  name: "Alt",
  targets: [
    { id: "1", path: "resourcepacks/", enabled: true, kind: { type: "dir_link" }, external_path: "/weit/weg" },
    { id: "2", path: "config/karte", enabled: true, kind: { type: "dir_link" }, external_path: null },
    { id: "3", path: "", enabled: true, kind: { type: "mods" }, external_path: null },
  ],
};

test("Gemeinsame Ordner: Auswahl lässt Unbekanntes stehen", () => {
  expect(teileAus(alt)).toEqual(["pakete"]);
  expect(andere(alt)).toEqual(["config/karte"]);
  const neu = mitTeilen(alt, "Neu", ["optionen"]);
  expect(neu.name).toBe("Neu");
  expect(teileAus(neu)).toEqual(["optionen"]);
  expect(neu.targets.slice(1, 3)).toEqual(alt.targets.slice(1));
  // Der eigene Ort überlebt das Aus- und Einschalten.
  expect(mitTeilen(neu, "Neu", ["pakete"]).targets[0]).toEqual(alt.targets[0]);
});

test("Verknüpfte Ordner bleiben fest, solange Profile dabei sind", () => {
  expect(fest(alt, "pakete", 1)).toBe(true);
  expect(fest(alt, "pakete", 0)).toBe(false);
  expect(fest(alt, "shader", 1)).toBe(false);
  expect(fest(mitTeilen(alt, "x", ["optionen"]), "optionen", 2)).toBe(false);
});
