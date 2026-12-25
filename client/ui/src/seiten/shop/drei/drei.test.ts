import { expect, test } from "vitest";
import type { Emote } from "../../../bruecke/dienste";
import { koerperwert, spurwert, uhr, weg } from "./bewegung";
import { netz, raster } from "./wuerfel";

test("Kurven beginnen bei 0 und enden bei 1; „hold“ springt erst am Ende", () => {
  for (const k of ["sine", "linear", "in", "out", "back", "bounce", "hold"] as const) {
    expect(weg(k, 0)).toBeCloseTo(0);
    expect(weg(k, 1)).toBeCloseTo(1);
  }
  expect(weg("hold", 0.99)).toBe(0);
});

test("Schlüsselbilder: ohne Takt hält das letzte, mit Takt geht es zum ersten zurück", () => {
  const keys = [
    { t: 0, rot: [0, 0, 0] as [number, number, number] },
    { t: 1, rot: [90, 0, 0] as [number, number, number] },
  ];
  expect(spurwert({ keys, ease: "linear" }, 0.5)[0]).toBeCloseTo(45);
  expect(spurwert({ keys, ease: "linear" }, 9)[0]).toBe(90);
  expect(spurwert({ keys, ease: "linear", cycle: 2 }, 1.5)[0]).toBeCloseTo(45);
  expect(spurwert({ keys, ease: "linear", cycle: 2 }, 2.5)[0]).toBeCloseTo(45);
  expect(koerperwert({ keys: [{ t: 0, pos: [0, 0, 0] }, { t: 1, pos: [0, -4, 0], curve: "linear" }] }, 1)).toEqual({ pos: [0, -4, 0], rot: [0, 0, 0] });
});

test("Ein Emote blendet ein und aus und macht dann eine Pause", () => {
  const e: Emote = { id: "e", names: { en_us: "e" }, duration: 2, tracks: {} };
  expect(uhr(e, 0).kraft).toBe(0);
  expect(uhr(e, 1)).toEqual({ t: 1, kraft: 1 });
  expect(uhr(e, 2.1).kraft).toBeCloseTo(0.5);
  expect(uhr(e, 2.5).kraft).toBe(0);
  expect(uhr({ ...e, duration: undefined, loop: true }, 99)).toEqual({ t: 99, kraft: 1 });
});

test("Gleiche Nachbarn werden zu einer Fläche, der letzte Bildpunkt endet am Rand", () => {
  const t = { palette: {}, rows: ["aab", "aab", "ccc"] };
  expect(raster(t, 2.5, 3)).toEqual({ us: [0, 2, 2.5], vs: [0, 2, 3], zeichen: [["a", "b"], ["c", "c"]] });
  expect(raster({ ...t, fit: true }, 6, 6)).toMatchObject({ us: [0, 4, 6], vs: [0, 4, 6] });
});

test("Würfel stehen in der Lage der Figur: y nach oben, Gesicht nach vorn; Löcher fallen weg", () => {
  const n = netz([{ color: "#ffffff", at: [0, -8, 0], boxes: [[-1, -2, -4, 2, 2, 1]] }], undefined);
  expect(n.stellen.length).toBe(6 * 4 * 3);
  const achse = (i: number) => n.stellen.filter((_, k) => k % 3 === i);
  expect([Math.min(...achse(1)), Math.max(...achse(1))].map((x) => Math.round(x))).toEqual([8, 10]);
  expect([Math.min(...achse(2)), Math.max(...achse(2))].map((x) => Math.round(x))).toEqual([3, 4]);
  const l = netz([{ color: "#ffffff", texture: { front: "t" }, boxes: [[0, 0, 0, 2, 1, 1]] }], { t: { palette: { a: "#ff0000" }, rows: ["a."] } });
  expect([l.loecher, l.stellen.length]).toEqual([true, 6 * 4 * 3]);
});
