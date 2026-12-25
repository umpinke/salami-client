import { describe, expect, it } from "vitest";
import type { Nachricht } from "../../bruecke/dienste";
import { de } from "../../sprache/de";
import { zusammen } from "./speicher";
import { stuecke, tagesname, zeilen } from "./verlauf";

const n = (id: string, von = "a", zeit = 0, anhang: Nachricht["anhang"] = null): Nachricht => ({ id, von, an: "b", text: id, zeit, anhang });
const bild = (da: boolean): Nachricht["anhang"] => ({ id: "x", art: "bild", mime: "image/png", bytes: 1, name: "x.png", abgelaufen: false, da });

describe("Nachrichten zusammenführen", () => {
  it("sortiert nach ID und zeigt jede einmal", () => {
    expect(zusammen([n("1"), n("3")], [n("2"), n("3")]).map((x) => x.id)).toEqual(["1", "2", "3"]);
  });
  it("vergisst nicht, dass ein Anhang schon geladen ist", () => {
    expect(zusammen([n("1", "a", 0, bild(true))], [n("1", "a", 0, bild(false))])[0]?.anhang?.da).toBe(true);
  });
});

describe("Links in fremdem Text", () => {
  const links = (t: string) => stuecke(t).flatMap((s) => (s.link ? [s.link] : []));
  it("nur ganze https-Adressen", () => {
    expect(links("http://a.de javascript:alert(1) file:///etc a.de")).toEqual([]);
    expect(links("schau: https://a.de/x?y=1.")).toEqual(["https://a.de/x?y=1"]);
    expect(links("(siehe https://a.de/x)")).toEqual(["https://a.de/x"]);
  });
  it("keine Adressen, die mit einem Namen davor täuschen", () => {
    expect(links("https://minecraft.net@boese.example/")).toEqual([]);
  });
  it("lässt kein Zeichen weg", () => {
    const text = "a https://a.de, b https://b.de/ü! <script>";
    expect(stuecke(text).map((s) => s.text).join("")).toBe(text);
  });
});

describe("Tage und Blöcke", () => {
  const jetzt = new Date(2026, 0, 2, 0, 5).getTime();
  it("zählt Kalendertage, nicht 24 Stunden", () => {
    expect(tagesname(jetzt - 60_000, de, "de", jetzt)).toBe("Heute");
    expect(tagesname(jetzt - 10 * 60_000, de, "de", jetzt)).toBe("Gestern");
  });
  it("neuer Tag, neue Zeile; Abstand nur beim Wechsel des Schreibers", () => {
    const tag = 86_400_000;
    const z = zeilen([n("1", "a", jetzt), n("2", "b", jetzt), n("3", "b", jetzt), n("4", "b", jetzt + tag)], "a", de, "de");
    expect(z.map((x) => (x.art === "tag" ? "tag" : `${x.eigene ? "ich" : "du"}${x.neuerBlock ? "+" : ""}`))).toEqual(["tag", "ich", "du+", "du", "tag", "du"]);
  });
});
