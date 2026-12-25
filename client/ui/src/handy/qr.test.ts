import { describe, expect, it } from "vitest";
import { qrcode, qrpfad } from "./qr";

const summe = (c: boolean[][]) => c.flat().reduce((h, d) => Math.imul(h ^ (d ? 1 : 2), 16777619) >>> 0, 2166136261);

describe("QR-Code", () => {
  // Alle Längen von 1 bis 213 las zbarimg richtig; diese Summen halten den Stand von damals fest.
  it("bleibt, wie er gelesen wurde", () => {
    expect([10, 60, 130, 213].map((l) => [qrcode("a".repeat(l))?.length, summe(qrcode("a".repeat(l)) ?? [])])).toMatchSnapshot();
  });
  it("zu lang geht nicht", () => expect(qrcode("a".repeat(214))).toBeNull());
  it("hat ringsum vier Felder Rand", () => {
    const { pfad, breite } = qrpfad(qrcode("hallo") ?? []);
    expect(breite).toBe(29);
    expect(pfad.startsWith("M4 4h1v1h-1z")).toBe(true);
  });
});
