import { expect, test, vi } from "vitest";
import { Leser, type Zeilenquelle } from "./leser";

const quelle = (text: () => string, rest: Partial<Zeilenquelle> = {}): Zeilenquelle => ({
  schluessel: "a",
  laeuft: false,
  lesen: async (marke, menge) => {
    const t = text();
    const beginn = marke < 0 || marke > t.length ? 0 : marke;
    const ende = Math.min(t.length, beginn + menge);
    return { text: t.slice(beginn, ende), marke: ende, beginn, fertig: ende === t.length, abgeschnitten: false };
  },
  ...rest,
});
const texte = (l: Leser) => l.lesen().zeilen.map((z) => z.text);

test("läuft mit, beginnt nach einer neuen Datei von vorn, leert und zeigt wieder", async () => {
  vi.useFakeTimers();
  let text = "eins\nzwei\n";
  const l = new Leser();
  l.setzen(quelle(() => text, { laeuft: true }));
  await vi.advanceTimersByTimeAsync(10);
  expect(texte(l)).toEqual(["eins", "zwei"]);
  text += "drei\n";
  await vi.advanceTimersByTimeAsync(800);
  expect(texte(l)).toEqual(["eins", "zwei", "drei"]);
  l.leeren();
  expect(l.lesen()).toMatchObject({ geleert: true, zeilen: [] });
  text += "vier\n";
  await vi.advanceTimersByTimeAsync(800);
  expect(texte(l)).toEqual(["vier"]);
  l.vonVorn();
  await vi.advanceTimersByTimeAsync(10);
  expect(texte(l).length).toBe(4);
  text = "neu\n";
  await vi.advanceTimersByTimeAsync(800);
  expect(texte(l)).toEqual(["neu"]);
  l.halt();
  vi.useRealTimers();
});

test("Fehler beim Lesen steht im Stand, erneut lesen hilft", async () => {
  let kaputt = true;
  const gut = quelle(() => "da\n");
  const l = new Leser();
  l.setzen({ ...gut, lesen: (m, n) => (kaputt ? Promise.reject({ code: "x", titel: "Weg", text: "", abbruch: false }) : gut.lesen(m, n)) });
  await vi.waitFor(() => expect(l.lesen().fehler?.titel).toBe("Weg"));
  kaputt = false;
  l.vonVorn();
  await vi.waitFor(() => expect(texte(l)).toEqual(["da"]));
});
