import { expect, test } from "vitest";
import { lesen, SALAMI_ROT } from "./ansicht";

test("Kaputtes kostet nur sich selbst", () => {
  const a = lesen(JSON.stringify({ sprache: "xx", farbe: "url(x)", zoom: 9, darstellung: "kompakt", versionen: [1], gewaehlt: "p", fremd: 1 }));
  expect(a).toMatchObject({ sprache: "en", farbe: SALAMI_ROT, zoom: 1, darstellung: "kompakt", versionen: [], gewaehlt: "p" });
  expect(a).not.toHaveProperty("fremd");
});

test("unlesbar heißt Vorgabe", () => {
  for (const roh of [null, "", "{", "null"]) expect(lesen(roh).umgezogen).toBe(false);
});
