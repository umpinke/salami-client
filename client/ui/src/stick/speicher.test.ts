import { describe, expect, it } from "vitest";
import type { Laufwerk, Stickumfang } from "../bruecke/stick";
import { passwortPruefen, rechnen } from "./speicher";

const umfang: Stickumfang = {
  programm: 100,
  spieldateien: 1000,
  profile: [
    { id: "a", bytes: 10, zu_gross: ["clip.mp4"], ausgelassen: [] },
    { id: "b", bytes: 20, zu_gross: [], ausgelassen: [] },
  ],
};
const stick: Laufwerk = { pfad: "/s", name: "S", dateisystem: "FAT32", gesamt: 500, frei: 115, schreibgeschuetzt: false, bis_4_gb: true, vorhanden: null };

describe("Stick", () => {
  it("rechnet nur das Gewählte", () => {
    expect(rechnen(umfang, stick, ["a"], false)).toEqual({ noetig: 110, passt: true, zuGross: ["clip.mp4"] });
    expect(rechnen(umfang, stick, ["b"], false)).toEqual({ noetig: 120, passt: false, zuGross: [] });
    expect(rechnen(umfang, stick, [], true).passt).toBe(false);
    expect(rechnen(undefined, undefined, ["a"], true)).toEqual({ noetig: 0, passt: true, zuGross: [] });
  });
  it("überlässt einen vorhandenen Stick dem Programm und warnt nur bei FAT32", () => {
    const da = { ordner: "/s/x", version: null, passwort: true, profile: [] };
    expect(rechnen(umfang, { ...stick, vorhanden: da }, ["a", "b"], true).passt).toBe(true);
    expect(rechnen(umfang, { ...stick, bis_4_gb: false }, ["a"], false).zuGross).toEqual([]);
  });
  it("zählt Zeichen, nicht Bytes", () => {
    expect(passwortPruefen("1234567", "1234567")).toBe("kurz");
    expect(passwortPruefen("😀😀😀😀", "😀😀😀😀")).toBe("kurz");
    expect(passwortPruefen("12345678", "12345679")).toBe("ungleich");
    expect(passwortPruefen("12345678", "12345678")).toBeNull();
  });
});
