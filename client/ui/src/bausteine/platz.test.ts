import { describe, expect, it } from "vitest";
import { anEcke, bedienbares, ECKEN, platzWaehlen, type Rechteck } from "./platz";

const flaeche: Rechteck = { links: 0, oben: 52, rechts: 1000, unten: 700 };
const in_ = (ecke: (typeof ECKEN)[number]) => anEcke(ecke, 300, 60, flaeche);

describe("Platz der Meldungen", () => {
  it("nimmt die erste Ecke ohne Bedienbares", () => {
    expect(platzWaehlen(300, 60, flaeche, [], null)).toBe("unten-rechts");
    expect(platzWaehlen(300, 60, flaeche, [in_("unten-rechts")], null)).toBe("unten-links");
    expect(platzWaehlen(300, 60, flaeche, [in_("unten-rechts"), in_("unten-links")], null)).toBe("unten-mitte");
  });
  it("macht einen Streifen frei, wenn überall etwas liegt, und bleibt dann dabei", () => {
    const voll = ECKEN.map(in_);
    expect(platzWaehlen(300, 60, flaeche, voll, null)).toBe("streifen");
    expect(platzWaehlen(300, 60, flaeche, [], "streifen")).toBe("streifen");
  });
  it("springt nicht, solange der Platz frei bleibt, und weicht sonst aus", () => {
    expect(platzWaehlen(300, 60, flaeche, [], "unten-links")).toBe("unten-links");
    expect(platzWaehlen(300, 60, flaeche, [in_("unten-links")], "unten-links")).toBe("unten-rechts");
  });
  it("lässt auch zum Rand eines Knopfs Luft", () => {
    const r = in_("unten-rechts");
    expect(platzWaehlen(300, 60, flaeche, [{ ...r, links: r.links - 50, rechts: r.links - 3 }], null)).toBe("unten-links");
  });
  it("zählt Weggerolltes nicht mit", () => {
    document.body.innerHTML = '<div id="liste" style="overflow:auto"><button id="a"></button><button id="b"></button></div>';
    const stelle = (id: string, top: number, height: number) => {
      const e = document.getElementById(id) as HTMLElement;
      e.getBoundingClientRect = () => ({ left: 0, right: 100, width: 100, top, height, bottom: top + height }) as DOMRect;
      Object.defineProperty(e, "offsetParent", { value: document.body });
    };
    stelle("liste", 0, 100);
    stelle("a", 10, 30);
    stelle("b", 140, 30);
    expect(bedienbares(document.body, document.createElement("div"))).toEqual([{ links: 0, oben: 10, rechts: 100, unten: 40 }]);
  });
});
