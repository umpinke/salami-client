import { expect, it } from "vitest";
import { STUFEN, stufeSuchen } from "./einpassen";

it("gibt nur so weit nach, wie es sein muss", () => {
  const lauf = (abStufe: number) => {
    let jetzt = -1;
    const stufe = stufeSuchen((s) => (jetzt = s), () => jetzt >= abStufe);
    expect(jetzt).toBe(stufe);
    return stufe;
  };
  expect(lauf(0)).toBe(0);
  expect(lauf(3)).toBe(3);
  // Passt gar nichts, bleibt die engste Fassung stehen.
  expect(lauf(99)).toBe(STUFEN);
});
