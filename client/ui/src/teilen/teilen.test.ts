import { expect, it } from "vitest";
import { alsFreigabe, vollstaendig } from "./Freigabe";
import { codeform } from "./Einloesen";

it("ordnet jede Schreibweise zum Code", () => {
  expect(["abcdefgh", " ab-cd ef-gh!", "abcd", "abcde", "ABCD-EFGHIJ"].map(codeform)).toEqual(["ABCD-EFGH", "ABCD-EFGH", "ABCD", "ABCD-E", "ABCD-EFGH"]);
});
it("Namen gehen nur bei „bestimmte Spieler“ mit", () => {
  expect(alsFreigabe({ art: "alle", namen: ["A"] })).toEqual({ art: "alle" });
  expect(vollstaendig({ art: "leute", namen: [] })).toBe(false);
});
