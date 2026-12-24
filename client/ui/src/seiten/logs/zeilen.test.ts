import { expect, test } from "vitest";
import { alsText, GRENZE, Protokoll, suchmuster } from "./zeilen";

const lesen = (text: string) => {
  const p = new Protokoll();
  p.anhaengen(text);
  return p;
};

test("Köpfe von Vanilla, Forge und alten Versionen", () => {
  const p = lesen(
    "[21:27:05] [Render thread/WARN]: Achtung\r\n[24Dez.2026 21:27:06.123] [main/ERROR] [net.minecraftforge/]: Oje\n2013-08-01 12:00:00 [INFO] Hallo\n[21:27:07] [Worker-Main-1/DEBUG] (Sodium) Fein\n",
  );
  expect(p.zeilen.map((z) => [z.stufe, z.zeit, z.thread, z.text])).toEqual([
    ["warnung", "21:27:05", "Render thread", "Achtung"],
    ["fehler", "21:27:06", "main", "Oje"],
    ["info", "12:00:00", "", "Hallo"],
    ["debug", "21:27:07", "Worker-Main-1", "(Sodium) Fein"],
  ]);
  expect(alsText(p.zeilen[0]!)).toBe("[21:27:05] [Render thread/WARN]: Achtung");
});

test("Folgezeilen gehören zur Stufe davor, lose Ausnahmen sind Fehler", () => {
  const p = lesen("[21:27:05] [main/ERROR]: Oje\n\tat a.b(C.java:1)\n[21:27:06] [main/INFO]: gut\nweiter\njava.lang.IllegalStateException: x\n\tat a.b\n");
  expect(p.zeilen.map((z) => z.stufe)).toEqual(["fehler", "fehler", "info", "info", "fehler", "fehler"]);
  expect(p.zeilen[1]!.text).toBe("    at a.b(C.java:1)");
  expect(p.anzahl).toMatchObject({ fehler: 4, info: 2 });
});

test("Stufe bleibt über Lesestücke hinweg, Farbbefehle fallen weg", () => {
  const p = lesen("[21:27:05] [main/WARN]: \u001b[31mrot\u001b[0m\n");
  p.anhaengen("Folge\n\nEnde\n");
  expect(p.zeilen.map((z) => z.text)).toEqual(["rot", "Folge", "", "Ende"]);
  expect(p.anzahl.warnung).toBe(4);
});

test("sehr lange Protokolle verlieren die ältesten Zeilen", () => {
  const p = lesen("x\n".repeat(GRENZE + 5));
  expect(p.zeilen.length).toBe(GRENZE * 0.9);
  expect(p.zeilen.at(-1)?.nr).toBe(GRENZE + 5);
  expect(p.anzahl.info).toBe(p.zeilen.length);
});

test("Suche nimmt Sonderzeichen wörtlich", () => {
  expect(suchmuster("a.b(")?.test("xA.B(1)")).toBe(true);
  expect(suchmuster("a.b")?.test("axb")).toBe(false);
  expect(suchmuster("")).toBeNull();
});
