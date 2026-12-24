import { expect, test } from "vitest";
import { dauer, systemsprache, wann } from ".";

const jetzt = new Date(2026, 11, 24, 18).getTime();
const vor = (stunden: number) => wann(jetzt - stunden * 3_600_000, "de", jetzt);

test("wann", () => {
  expect(wann(null, "de", jetzt)).toBe("noch nie");
  expect([0, 0.5, 3, 20, 24 * 3, 24 * 15, 24 * 70].map(vor)).toEqual(["gerade eben", "vor 30 Minuten", "vor 3 Stunden", "gestern", "vor 3 Tagen", "vor 2 Wochen", "vor 2 Monaten"]);
  expect(wann(jetzt + 5000, "en", jetzt)).toBe("just now");
});

test("dauer", () => {
  expect([42, 754, 7200, 12_300].map((s) => dauer(s, "de").replaceAll("\u00a0", " "))).toEqual(["42 Sek.", "12 Min.", "2 Std.", "3 Std. 25 Min."]);
});

test("Systemsprache", () => {
  expect(systemsprache(["fr-FR", "de-CH"])).toBe("de");
  expect(systemsprache([])).toBe("en");
});
