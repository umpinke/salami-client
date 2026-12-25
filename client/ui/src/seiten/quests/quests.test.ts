import { describe, expect, it } from "vitest";
import type { Quest } from "../../bruecke/dienste";
import { de } from "../../sprache/de";
import { en } from "../../sprache/en";
import { anteil, bekannt, belohnungen, fortschritt, frist, sonderquest, sortiert } from "./gemeinsam";
import { tageBis } from "../shop/modell";

const q = (rest: Partial<Quest>): Quest => ({
  id: "d-play30",
  art: "taeglich",
  ziel: 30,
  fortschritt: 0,
  geschafft: false,
  abgeholt: false,
  belohnung: { punkte: 5, sticker: null, titel: null, teile: [] },
  wechsel: null,
  beginn: null,
  ende: null,
  abholbar_bis: null,
  bundle: null,
  names: null,
  ...rest,
});
const TAG = 86_400_000;

describe("Quests", () => {
  it("Fortschritt in der Einheit der Quest", () => {
    expect(fortschritt(q({ fortschritt: 12 }), de, "de")).toBe("12 Min. von 30 Min.");
    expect(fortschritt(q({ id: "a-hours10", ziel: 10, fortschritt: 2.5 }), de, "de")).toBe("2 Std. 30 Min. von 10 Std.");
    expect(fortschritt(q({ id: "a-shot25", ziel: 25, fortschritt: 11 }), de, "de")).toBe("11 von 25 Bildern");
    expect(fortschritt(q({}), en, "en")).toBe("0 min of 30 min");
  });
  it("Unbekannte fehlen, ein Bundle bringt seinen Namen mit", () => {
    expect(bekannt(q({ id: "neu-2030" }))).toBe(false);
    expect(bekannt(q({ id: "b-1", art: "bundle", names: { en_us: "Hat" } }))).toBe(true);
  });
  it("Abholbares zuerst, Abgeholtes zuletzt", () => {
    const liste = [q({ id: "1", abgeholt: true, geschafft: true }), q({ id: "2", fortschritt: 3 }), q({ id: "3", fortschritt: 20 }), q({ id: "4", geschafft: true })];
    expect(sortiert(liste).map((x) => x.id)).toEqual(["4", "3", "2", "1"]);
  });
  it("Anteil bleibt zwischen 0 und 1", () => {
    expect([anteil(q({ fortschritt: 99 })), anteil(q({ fortschritt: -1 })), anteil(q({ ziel: 0 }))]).toEqual([1, 0, 0]);
  });
  it("Fristen: läuft noch, nur noch abholen, vorbei", () => {
    const x = q({ ende: 3 * TAG, abholbar_bis: 5 * TAG });
    expect(frist(x, de, "de", 0)).toContain("3 Tage");
    expect(frist(x, de, "de", 4 * TAG)).toContain("24 Stunden");
    expect(frist(x, de, "de", 6 * TAG)).toBeNull();
    // Dieselbe Zahl wie im Shop
    expect(frist(q({ ende: 12.2 * TAG }), de, "de", 0)).toContain(`${tageBis(12.2 * TAG, 0)} Tage`);
  });
  it("Startseite zeigt nur, was läuft oder abzuholen ist", () => {
    const x = q({ id: "x-xmas2026", art: "sonder", beginn: 0, ende: 2 * TAG, abholbar_bis: 3 * TAG });
    expect(sonderquest([x], TAG)).toBe(x);
    expect(sonderquest([x], 2.5 * TAG)).toBeNull();
    const fertig = { ...x, geschafft: true };
    expect(sonderquest([fertig], 2.5 * TAG)).toBe(fertig);
    expect(sonderquest([{ ...fertig, abgeholt: true }], TAG)).toBeNull();
  });
  it("Unbekannte Belohnungen bleiben allgemein oder fehlen", () => {
    expect(belohnungen(q({ belohnung: { punkte: 1, sticker: "gibtsnicht", titel: "gibtsnicht", teile: [{ type: "hat", id: "gibtsnicht" }] } }), de)).toEqual(["Hut"]);
  });
});
