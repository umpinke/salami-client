import { expect, test } from "vitest";

// Windows und macOS halten `Liste.tsx` und `liste.ts` beim Laden für dieselbe Datei.
test("Dateinamen unterscheiden sich nicht nur in der Schreibung", () => {
  const namen = Object.keys(import.meta.glob("./**/*.{ts,tsx,js}")).map((p) => p.replace(/\.[^./]+$/, "").toLowerCase());
  expect(namen.length).toBeGreaterThan(100);
  expect(namen.filter((n, i) => namen.indexOf(n) !== i)).toEqual([]);
});
