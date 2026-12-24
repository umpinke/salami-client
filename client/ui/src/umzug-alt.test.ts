import { expect, test } from "vitest";
import { altesLesen } from "./umzug-alt";

const lager = (werte: Record<string, unknown>) => ({
  getItem: (n: string) => (n in werte ? (typeof werte[n] === "string" ? werte[n] : JSON.stringify({ state: werte[n] })) : null),
});

test("übernimmt Sprache, Farbe, Zoom, Auswahl und Angeheftetes", () => {
  const { ansicht, angeheftet } = altesLesen(
    lager({
      "norisk-theme-storage": { language: "de", accentColor: { value: "#2F6FD0" }, profilesTabLayoutMode: "list", profilesTabVersionFilters: ["1.21"] },
      "launcher-theme-storage": { selectedThemeId: null },
      "salami-ui-scale": { scale: 1.2 },
      "version-selection-storage": { selectedVersion: "abc" },
      "norisk-pinned-profiles": { pinnedProfileIds: ["a", 3, "b"] },
      "salami-downloader-dont-ask": "1",
    }),
  );
  expect(ansicht).toEqual({ sprache: "de", farbe: "#2f6fd0", darstellung: "kompakt", versionen: ["1.21"], zoom: 1.2, gewaehlt: "abc", ohneNachfrage: true });
  expect(angeheftet).toEqual(["a", "b"]);
});

test("mit gewähltem Thema zählt die alte Farbe nicht", () => {
  const { ansicht } = altesLesen(lager({ "norisk-theme-storage": { accentColor: { value: "#2f6fd0" } }, "launcher-theme-storage": { selectedThemeId: "x" } }), ["de-DE"]);
  expect(ansicht).toEqual({ sprache: "de" });
});

test("leer oder kaputt schadet nicht", () => {
  expect(altesLesen(lager({}), ["fr", "de-AT"])).toEqual({ ansicht: { sprache: "de" }, angeheftet: [] });
  expect(altesLesen(lager({ "norisk-theme-storage": "{kaputt", "salami-ui-scale": { scale: 40 } }), ["fr"]).ansicht).toEqual({ sprache: "en" });
});
