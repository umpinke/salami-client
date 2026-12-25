import { expect, test } from "vitest";
import type { Datei, Dateiart, Ordnereintrag } from "../../bruecke/typen";
import { gewaehlte, kopierauswahl, passtHier, privates, stand, umstellen, verteilen, type Wahl } from "./auswahl";

const da = ["saves", "mods", "config", "options.txt", "resourcepacks"].map((pfad) => ({ pfad }));
const alles = { welten: true, mods: true, pakete: true, einstellungen: true, screenshots: true };

test("Kopie lässt nur weg, was abgewählt ist", () => {
  expect(kopierauswahl(da, alles)).toBeNull();
  const ohneWelten = kopierauswahl(da, { ...alles, welten: false });
  expect(ohneWelten).not.toContain("saves");
  expect(ohneWelten).toEqual(expect.arrayContaining(["mods", "config", "options.txt", "resourcepacks"]));
});

const ordner = (pfad: string): Ordnereintrag => ({ pfad, ordner: true, bytes: 0 });
const kinder = { saves: [ordner("saves/Insel"), ordner("saves/Burg")], config: [ordner("config/a"), ordner("config/b")] };
const oben = ["config", "saves"];

test("Export: Welten bleiben hier, bis eine gewählt ist", () => {
  expect(gewaehlte({}, kinder, oben)).toEqual(["config"]);
  const eine = umstellen({}, kinder, "saves/Insel");
  expect(stand(eine, kinder, "saves")).toBe("teils");
  expect(gewaehlte(eine, kinder, oben)).toEqual(["config", "saves/Insel"]);
  expect(privates(gewaehlte(eine, kinder, oben))).toEqual(["saves"]);
});

test("Export: ein Ordner gilt für alles darunter und nimmt Einzelnes zurück", () => {
  let w: Wahl = umstellen({}, kinder, "config/a");
  expect(gewaehlte(w, kinder, oben)).toEqual(["config/b"]);
  w = umstellen(w, kinder, "config");
  expect(gewaehlte(w, kinder, oben)).toEqual(["config"]);
  w = umstellen(umstellen(w, kinder, "saves/Insel"), kinder, "saves/Burg");
  expect(stand(w, kinder, "saves")).toBe(true);
});

const datei = (art: Dateiart | null): Datei => ({ datei: "x", name: "x", ordner: false, art });
test("Ablegen: jede Datei landet an genau einer Stelle", () => {
  const v = verteilen(["modpack", "mod", "welt", "skin", "bild", "clip", "unbekannt", null].map((a) => datei(a as Dateiart)));
  expect([v.packs, v.inhalte, v.skins, v.bilder, v.fremd].map((l) => l.length)).toEqual([1, 2, 1, 1, 3]);
});

test("Ablegen: Packs gehen überall, anderes nur auf seiner Seite", () => {
  expect(passtHier([datei("modpack")], "sonst", true)).toBe(true);
  expect(passtHier([datei("mod")], "sonst", false)).toBe(false);
  expect(passtHier([datei("mod")], "profil", false)).toBe(true);
  expect(passtHier([datei("mod")], "profil", true)).toBe(false);
  expect(passtHier([datei("skin")], "skins", false)).toBe(true);
  expect(passtHier([datei("skin")], "profil", false)).toBe(false);
  // Alte Skins und Capes sind gleich groß.
  expect(["bild", "skin", "mod", "clip"].map((a) => passtHier([datei(a as Dateiart)], "shop", false))).toEqual([true, true, false, false]);
  expect(passtHier([datei("bild")], "shop", true)).toBe(false);
});
