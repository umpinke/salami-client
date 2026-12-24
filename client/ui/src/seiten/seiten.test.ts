import { expect, test } from "vitest";
import { namensstufe } from "./gemeinsam";

test("lange Namen und lange Wörter stehen kleiner", () => {
  expect(["PVP", "Survival", "Cozy Modpack", "Survival mit Freunden und Papa", "Donaudampfschifffahrt"].map(namensstufe)).toEqual(["xl", "l", "l", "s", "s"]);
});
