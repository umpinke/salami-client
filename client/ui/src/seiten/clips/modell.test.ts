import { expect, test } from "vitest";
import type { Clip, Clipeinstellungen, Clipstand } from "../../bruecke/clips";
import { anfangAuf, anzeige, endeAuf, gefiltert, griffTaste, kuerzelVon, mikrofonAn, tasteZeigen, uhr } from "./modell";

const clip = (name: string, zeit: number, groesse: number, favorit = false) => ({ id: name, name, zeit, groesse, favorit, spiel: "Minecraft 1.21" }) as Clip;
const druck = (code: string, rest: Partial<KeyboardEvent> = {}) => ({ key: code, code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...rest });

test("suchen und sortieren", () => {
  const alle = [clip("Elytra-Flug", 1, 5), clip("Bett kaputt", 3, 9, true), clip("Bett heil", 2, 1)];
  const namen = (...a: [string, "neu" | "alt" | "gross", boolean]) => gefiltert(alle, ...a).map((c) => c.name);
  expect(namen("", "neu", false)).toEqual(["Bett kaputt", "Bett heil", "Elytra-Flug"]);
  expect(namen("BETT mine", "alt", false)).toEqual(["Bett heil", "Bett kaputt"]);
  expect(namen("", "gross", true)).toEqual(["Bett kaputt"]);
});

test("Anzeige trennt ausgeschaltet von wartend", () => {
  const stand = (art: string) => ({ verfuegbar: true, stand: { art }, speichert: false, hinweise: [] }) as unknown as Clipstand;
  const an = { enabled: true } as Clipeinstellungen;
  expect(anzeige(stand("aus"), an)).toBe("bereit");
  expect(anzeige(stand("wartet"), an)).toBe("sucht");
  expect(anzeige(stand("laeuft"), an)).toBe("laeuft");
  expect(anzeige(stand("laeuft"), { ...an, enabled: false })).toBe("aus");
  expect(anzeige({ ...stand("laeuft"), verfuegbar: false }, an)).toBe("aus");
});

test("Mikrofonzeichen nur, solange das Mikrofon wirklich mitläuft", () => {
  const stand = (art: string, hinweise: string[] = []) => ({ verfuegbar: true, stand: { art }, speichert: false, hinweise }) as unknown as Clipstand;
  const mit = { enabled: true, capture_microphone: true } as Clipeinstellungen;
  expect(["wartet", "laeuft", "pausiert", "fehler", "aus"].map((a) => mikrofonAn(stand(a), mit))).toEqual([true, true, false, false, false]);
  expect(mikrofonAn(stand("laeuft"), { ...mit, capture_microphone: false })).toBe(false);
  expect(mikrofonAn(stand("laeuft", ["kein_mikrofon"]), mit)).toBe(false);
});

test("Uhr", () => {
  expect([uhr(30), uhr(92.4), uhr(59.7), uhr(5.25, ","), uhr(59.96, ".")]).toEqual(["0:30", "1:32", "1:00", "0:05,3", "1:00.0"]);
});

test("der Anfang rückt auf Schnittstellen, das Ende bleibt dahinter", () => {
  const stellen = [0, 1, 2, 3, 4];
  expect(anfangAuf(stellen, 2.4, 5)).toBe(2);
  expect(anfangAuf(stellen, 4.9, 3)).toBe(2);
  expect(anfangAuf(stellen, 3, 0.5)).toBe(0);
  expect(endeAuf(1.2, 2, 5)).toBe(3);
  expect(endeAuf(9, 2, 5)).toBe(5);
  expect(endeAuf(0, 0, 0.6)).toBe(0.6);
});

test("Griffe mit Tasten", () => {
  const stellen = [0, 1, 2, 3, 4];
  const s = { ab: 1, bis: 4 };
  expect(griffTaste("ab", "ArrowRight", false, s, stellen, 5)).toEqual({ ab: 2, bis: 4 });
  expect(griffTaste("ab", "ArrowRight", true, s, stellen, 5)).toEqual({ ab: 3, bis: 4 });
  expect(griffTaste("ab", "Home", false, s, stellen, 5)).toEqual({ ab: 0, bis: 4 });
  expect(griffTaste("ab", "End", false, s, stellen, 5)).toEqual({ ab: 3, bis: 4 });
  expect(griffTaste("bis", "ArrowLeft", false, s, stellen, 5)).toEqual({ ab: 1, bis: 3.9 });
  expect(griffTaste("bis", "Home", false, s, stellen, 5)).toEqual({ ab: 1, bis: 2 });
  expect(griffTaste("bis", "End", false, s, stellen, 5)).toEqual({ ab: 1, bis: 5 });
  expect(griffTaste("bis", "a", false, s, stellen, 5)).toBeNull();
});

test("Tasten aufnehmen", () => {
  expect(kuerzelVon(druck("F8", { shiftKey: true }), false)).toBe("Shift+F8");
  expect(kuerzelVon(druck("ControlLeft", { key: "Control", ctrlKey: true }), false)).toBeNull();
  expect(kuerzelVon(druck("KeyZ", { key: "y" }), false)).toBe("falsch");
  expect(kuerzelVon(druck("KeyZ", { key: "y", ctrlKey: true, altKey: true }), false)).toBe("Ctrl+Alt+Z");
  expect(kuerzelVon(druck("Digit4", { altKey: true }), false)).toBe("Alt+4");
  expect(kuerzelVon(druck("Pause"), false)).toBe("Pause");
  expect(kuerzelVon(druck("Pause"), true)).toBe("falsch");
  expect(kuerzelVon(druck("Space", { ctrlKey: true }), false)).toBe("falsch");
});

test("Tasten zeigen", () => {
  expect(tasteZeigen("Ctrl+Shift+Insert", "de", false)).toBe("Strg+Umschalt+Einfg");
  expect(tasteZeigen("Shift+F8", "en", false)).toBe("Shift+F8");
  expect(tasteZeigen("Meta+F8", "de", true)).toBe("⌘ F8");
});
