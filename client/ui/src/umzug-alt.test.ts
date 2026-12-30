import { describe, expect, test } from "vitest";
import { altesLesen } from "./umzug-alt";

const lager = (werte: Record<string, unknown>) => ({
  getItem: (n: string) => (n in werte ? (typeof werte[n] === "string" ? werte[n] : JSON.stringify({ state: werte[n] })) : null),
});

test("übernimmt Sprache, Farbe, Zoom, Auswahl und Angeheftetes", () => {
  const { ansicht, angeheftet } = altesLesen(
    lager({
      "norisk-theme-storage": { language: "de", accentColor: { value: "#2F6FD0" }, profilesTabLayoutMode: "compact", profilesTabVersionFilters: ["1.21"] },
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
  const { ansicht } = altesLesen(lager({ "norisk-theme-storage": { accentColor: { value: "#2f6fd0" } }, "launcher-theme-storage": { selectedThemeId: "salami_theme" } }), ["de-DE"]);
  expect(ansicht).toEqual({ sprache: "de" });
});

test("leer oder kaputt schadet nicht", () => {
  expect(altesLesen(lager({}), ["fr", "de-AT"])).toEqual({ ansicht: { sprache: "de" }, angeheftet: [] });
  expect(altesLesen(lager({ "norisk-theme-storage": "{kaputt", "salami-ui-scale": { scale: 40 } }), ["fr"]).ansicht).toEqual({ sprache: "en" });
});

const aussehen = (werte: Record<string, unknown>) => altesLesen(lager({ "norisk-theme-storage": { language: "de", ...werte } })).ansicht;

describe("Profilliste", () => {
  test.each([
    ["last_played", "zuletzt"],
    ["name", "name"],
    ["version_newest", "neueste"],
    ["version_oldest", "aelteste"],
    ["gibt_es_nicht", "zuletzt"],
    ["constructor", "zuletzt"],
  ])("Sortierung %s wird %s", (alt, neu) => expect(aussehen({ profilesTabSortBy: alt }).sortierung).toBe(neu));

  test.each([
    ["list", "liste"],
    ["grid", "kacheln"],
    ["compact", "kompakt"],
  ])("Ansicht %s wird %s", (alt, neu) => expect(aussehen({ profilesTabLayoutMode: alt }).darstellung).toBe(neu));

  test("ohne Angabe bleibt die Vorgabe", () => {
    expect(aussehen({ profilesTabSortBy: 3, profilesTabLayoutMode: null })).toEqual({ sprache: "de" });
  });
});

test("Größe nur zwischen 70 und 150 %", () => {
  const zoom = (scale: unknown) => altesLesen(lager({ "salami-ui-scale": { scale } }), ["de"]).ansicht.zoom;
  expect([0.7, 1.5, 0.69, 1.51, "1"].map(zoom)).toEqual([0.7, 1.5, undefined, undefined, undefined]);
});

test("Farbe nur als vollständiger Farbwert, fehlendes Thema heißt normales Rot", () => {
  const farbe = (value: unknown, thema: Record<string, unknown>) => altesLesen(lager({ "norisk-theme-storage": { accentColor: { value } }, "launcher-theme-storage": thema }), ["de"]).ansicht.farbe;
  expect(farbe("#8A4FD0", { selectedThemeId: null })).toBe("#8a4fd0");
  expect(farbe("rot", { selectedThemeId: null })).toBeUndefined();
  expect(farbe("#8a4fd0", {})).toBeUndefined();
});

test("Skin, Erklärungen und unbekannte Sprache", () => {
  const { ansicht } = altesLesen(lager({ "norisk-theme-storage": { language: "fr" }, "skin-store": { selectedSkinId: "s1" }, "salami-settings-show-all-help": "1", "salami-downloader-dont-ask": "0" }));
  expect(ansicht).toEqual({ sprache: "en", skin: "s1", erklaerungenOffen: true });
});
