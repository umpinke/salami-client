import { expect, test } from "vitest";
import { namensstufe } from "./gemeinsam";
import { kopierauswahl } from "./Profildialoge";

const da = ["saves", "mods", "config", "options.txt", "resourcepacks"].map((pfad) => ({ pfad }));
const alles = { welten: true, mods: true, pakete: true, einstellungen: true };

test("Kopie lässt nur weg, was abgewählt ist", () => {
  expect(kopierauswahl(da, alles)).toBeNull();
  const ohneWelten = kopierauswahl(da, { ...alles, welten: false });
  expect(ohneWelten).not.toContain("saves");
  expect(ohneWelten).toEqual(expect.arrayContaining(["mods", "config", "options.txt", "resourcepacks"]));
});

test("lange Namen und lange Wörter stehen kleiner", () => {
  expect(["PVP", "Survival", "Cozy Modpack", "Survival mit Freunden und Papa", "Donaudampfschifffahrt"].map(namensstufe)).toEqual(["xl", "l", "l", "s", "s"]);
});
