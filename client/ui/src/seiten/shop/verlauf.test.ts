import { beforeEach, expect, test } from "vitest";
import { blaettern, gehen, useSeiten } from "../../speicher/seiten";
import { hin, ortZeigen, useShop } from "./useShop";

const ort = () => useSeiten.getState().liste[useSeiten.getState().stelle]!;
/** Wie in der App: Nach jedem Schritt zeigt der Shop, was im Verlauf steht. */
const zurueck = (schritt: 1 | -1) => {
  blaettern(schritt);
  ortZeigen(ort());
  return useShop.getState().bereich;
};
beforeEach(() => {
  useSeiten.setState({ liste: [{ seite: "spielen" }], stelle: 0 });
  useShop.setState({ bereich: "bundles", bundle: null, wahl: null });
});

test("Zurück und Vor gehen durch die Bereiche", () => {
  gehen("shop");
  ortZeigen(ort());
  hin({ bereich: "hat" });
  hin({ bereich: "capes" });
  hin({ bereich: "capes", wahl: "neon" });
  expect(useSeiten.getState().liste).toHaveLength(4);
  expect([zurueck(-1), zurueck(-1), zurueck(1)]).toEqual(["hat", "bundles", "hat"]);
  zurueck(-1);
  zurueck(-1);
  expect(ort().seite).toBe("spielen");
});

test("Von einer anderen Seite aus entsteht kein Schritt, und der Shop bleibt, wie er war", () => {
  hin({ bereich: "wings" });
  expect(useSeiten.getState().liste).toHaveLength(1);
  gehen("shop");
  ortZeigen(ort());
  expect(useShop.getState().bereich).toBe("wings");
  expect(ort()).toEqual({ seite: "shop", bereich: "wings" });
});
