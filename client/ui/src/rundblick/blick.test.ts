import { expect, test } from "vitest";
import { achsen, ausrollen, begrenzen, BILDAUSSCHNITT, daempfen, FOLGEN, folgeziel, HOCH_GRENZE, steht, ziehen } from "./blick";

test("waagerecht geht es im Kreis, senkrecht nur bis zur Grenze", () => {
  expect(begrenzen({ quer: 190, hoch: 80 })).toEqual({ quer: -170, hoch: HOCH_GRENZE });
  expect(begrenzen({ quer: -550, hoch: -80 })).toEqual({ quer: 170, hoch: -HOCH_GRENZE });
  expect(begrenzen({ quer: 12, hoch: -3 })).toEqual({ quer: 12, hoch: -3 });
});

test("Dämpfung hängt nicht an der Bildrate und kommt genau an", () => {
  const ziel = { quer: 10, hoch: -4 };
  let fein = { quer: 0, hoch: 0 };
  for (let i = 0; i < 10; i++) fein = daempfen(fein, ziel, 0.01, 0.3);
  const grob = daempfen({ quer: 0, hoch: 0 }, ziel, 0.1, 0.3);
  expect(fein.quer).toBeCloseTo(grob.quer, 8);
  expect(grob.quer).toBeGreaterThan(0);
  expect(grob.quer).toBeLessThan(10);
  for (let i = 0; i < 300; i++) fein = daempfen(fein, ziel, 0.016, 0.3);
  expect(fein).toEqual(ziel);
});

test("Ziehen nach rechts zeigt, was links liegt, nach unten, was oben liegt", () => {
  const d = ziehen(100, 50, 800, 0);
  expect(d.quer).toBeLessThan(0);
  expect(d.hoch).toBeGreaterThan(0);
  expect(ziehen(100, 0, 800, 60).quer).toBeCloseTo(d.quer * 2, 6);
  expect(Number.isFinite(ziehen(1, 1, 0, 0).quer)).toBe(true);
});

test("Ausrollen ist gedeckelt, ohne Tempo steht das Bild", () => {
  expect(ausrollen({ quer: 1e6, hoch: 0 })).toEqual(ausrollen({ quer: 1e5, hoch: 0 }));
  expect(steht(ausrollen({ quer: 0, hoch: 0 }))).toBe(true);
});

test("Folgen: Mitte ist ruhig, außerhalb bleibt der größte Ausschlag", () => {
  expect(steht(folgeziel(400, 300, 800, 600))).toBe(true);
  expect(folgeziel(5000, -50, 800, 600)).toEqual(FOLGEN);
});

test("Blickachsen: rechts ist +x, oben +y, der Rand liegt beim halben Ausschnitt", () => {
  const rechts = achsen({ quer: 90, hoch: 0 }, 100, 100);
  expect(rechts.vorn[0]).toBeCloseTo(1);
  expect(rechts.rechts[2]).toBeLessThan(0);
  expect(achsen({ quer: 0, hoch: 60 }, 100, 100).vorn[1]).toBeCloseTo(Math.sin(Math.PI / 3));
  const { vorn, rechts: r } = achsen({ quer: 0, hoch: 0 }, 160, 90);
  expect((Math.atan2(r[0], vorn[2]) * 180) / Math.PI).toBeCloseTo(BILDAUSSCHNITT / 2);
});
