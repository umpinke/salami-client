import { afterEach, expect, it, vi } from "vitest";
import { schriftzoomAusgleichen } from "./schriftzoom";

afterEach(() => vi.restoreAllMocks());

const faktor = (width: string, fontSize: string) => {
  vi.spyOn(window, "getComputedStyle").mockReturnValue({ width, fontSize } as CSSStyleDeclaration);
  schriftzoomAusgleichen();
  return document.documentElement.style.getPropertyValue("--schrift-vw");
};

it("gleicht doppelt gerechneten Seitenzoom aus", () => {
  const vorher = document.body.childElementCount;
  expect(Number(faktor("426.67px", "640px"))).toBeCloseTo(1 / 1.5, 3);
  expect(Number(faktor("640px", "640px"))).toBe(1);
  expect(faktor("", "")).toBe("1");
  expect(document.body.childElementCount).toBe(vorher);
});
