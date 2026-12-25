import { expect, test } from "vitest";
import { flaecheAn } from "./flaechen";
import { alsHex, ausHex, Blatt, LEER, neuesBild, skalieren } from "./malen";

const ROT = ausHex("#ff0000");
const BLAU = ausHex("#0000ff");
const farbe = (b: Blatt, x: number, y: number) => {
  const f = b.farbeAn(x, y);
  return f[3] ? alsHex(f) : null;
};

test("Flächen: außen, innen, Kanten und die Form der Elytra; der Rest zählt nicht", () => {
  const namen = ([[1, 1], [10, 16], [12, 5], [0, 5], [11, 5], [3, 0], [40, 10], [34, 5], [0, 0], [50, 10], [36, 21], [22, 5]] as [number, number][]).map(([x, y]) => flaecheAn(x, y)?.name ?? null);
  expect(namen).toEqual(["aussen", "aussen", "innen", "kante", "kante", "kante", "fluegel", null, null, null, null, null]);
});

test("Stift malt nur auf dem Cape, Spiegeln bleibt auf derselben Fläche", () => {
  const b = new Blatt(neuesBild(64));
  b.beginnen();
  b.tupfen(1, 1, ROT, 1, true);
  b.tupfen(50, 20, ROT);
  b.tupfen(40, 10, ROT, 1, true);
  b.beenden();
  expect([farbe(b, 1, 1), farbe(b, 10, 1), farbe(b, 12, 1), farbe(b, 50, 20), farbe(b, 40, 10)]).toEqual(["#ff0000", "#ff0000", null, null, "#ff0000"]);
});

test("Dicker Stift und schnelle Linie haben keine Lücken", () => {
  const b = new Blatt(neuesBild(128));
  b.linie(4, 4, 14, 24, ROT, 2);
  for (let y = 5; y <= 24; y++) expect([...Array(20).keys()].some((x) => farbe(b, x, y))).toBe(true);
});

test("Füllen hört am Rand der Fläche und an anderen Farben auf", () => {
  const b = new Blatt(neuesBild(64));
  b.linie(1, 8, 10, 8, BLAU);
  b.tupfen(1, 8, BLAU);
  b.fuellen(5, 3, ROT);
  expect([farbe(b, 1, 1), farbe(b, 10, 7), farbe(b, 5, 8), farbe(b, 5, 9), farbe(b, 12, 3), farbe(b, 0, 3)]).toEqual(["#ff0000", "#ff0000", "#0000ff", null, null, null]);
});

test("Zurück und vor, auch über Leeren und Feinheit; „geändert“ stimmt danach wieder", () => {
  const b = new Blatt(neuesBild(64));
  expect([b.geaendert, b.leer, b.kannZurueck]).toEqual([false, true, false]);
  b.beginnen();
  b.tupfen(2, 2, ROT);
  b.beenden();
  b.feinheit(128);
  expect([b.bild.breite, farbe(b, 4, 4), farbe(b, 5, 5), farbe(b, 6, 6)]).toEqual([128, "#ff0000", "#ff0000", null]);
  b.leeren();
  expect(b.leer).toBe(true);
  b.zurueck();
  expect(farbe(b, 5, 5)).toBe("#ff0000");
  b.zurueck();
  expect([b.bild.breite, farbe(b, 2, 2)]).toEqual([64, "#ff0000"]);
  b.zurueck();
  expect([b.geaendert, b.leer, b.kannVor]).toEqual([false, true, true]);
  b.vor();
  expect(farbe(b, 2, 2)).toBe("#ff0000");
  b.beginnen();
  b.tupfen(3, 3, LEER);
  b.beenden();
  expect(b.kannVor).toBe(true);
  b.beginnen();
  b.tupfen(3, 3, BLAU);
  b.beenden();
  expect(b.kannVor).toBe(false);
});

test("Ein leerer Strich ist kein Schritt; feiner und zurück ändert kein Bild", () => {
  const b = new Blatt(neuesBild(64));
  b.beginnen();
  b.tupfen(60, 30, ROT);
  b.beenden();
  expect(b.kannZurueck).toBe(false);
  b.tupfen(5, 5, ROT);
  expect(skalieren(skalieren(b.bild, 256), 64).punkte).toEqual(b.bild.punkte);
});
