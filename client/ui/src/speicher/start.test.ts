import { beforeEach, expect, test, vi } from "vitest";
import { verbindungSetzen } from "../bruecke/befehle";
import { konten, lauf, profil } from "../bruecke/vorschau/daten";
import { useDaten } from "./daten";
import { useMeldungen } from "./meldungen";
import { abbrechen, ablaufVerbinden, aussenAbholen, starten, stoppen, useAblauf, wirklichStoppen } from "./start";

const p = profil(1, "PVP", "1.21.11", "fabric");
const lauscher: Record<string, (d: unknown) => void> = {};
const rufe = vi.fn<(befehl: string, argumente: unknown) => Promise<unknown>>();
const fehler = (code: string, mehr = {}) => ({ code, titel: code, text: "", abbruch: false, ...mehr });

beforeEach(() => {
  rufe.mockReset().mockResolvedValue([]);
  verbindungSetzen({
    rufe,
    hoere: async (name, f) => {
      lauscher[name] = f;
      return () => {};
    },
    bild: () => "",
  });
  useDaten.setState({ profile: [p], konten: konten(), laeufe: [] });
  useAblauf.setState({ vorgaenge: {}, fragen: [], schliessen: [] });
  useMeldungen.setState(useMeldungen.getInitialState());
  ablaufVerbinden();
});

test("ohne Konto kommt zuerst die Anmeldung", async () => {
  useDaten.setState({ konten: [] });
  await starten({ profil: p.id });
  expect(rufe).not.toHaveBeenCalled();
  expect(useAblauf.getState().fragen).toEqual([{ art: "anmelden", grund: "noetig", danach: { profil: p.id } }]);
});

test("ein laufendes Profil startet nicht doppelt", async () => {
  useDaten.setState({ laeufe: [lauf(p)] });
  await starten({ profil: p.id });
  expect(rufe).not.toHaveBeenCalled();
});

test.each([
  ["kinderkonto", {}, "kinderkonto"],
  ["neuanmeldung_noetig", {}, "anmelden"],
  ["ordner_fehlt", { pfad: "/weg" }, "ordner"],
  ["handladung", { hand: { hand: "h", dateien: [] } }, "handladung"],
  ["netz", {}, "fehler"],
])("Fehler %s führt zur passenden Frage", async (code, mehr, art) => {
  rufe.mockRejectedValueOnce(fehler(code, mehr));
  await starten({ profil: p.id });
  expect(useAblauf.getState().fragen.map((f) => f.art)).toEqual([art]);
  expect(useAblauf.getState().vorgaenge).toEqual({});
});

test("Fortschritt landet beim Profil, Abbrechen fragt nicht nach", async () => {
  let platzt: (f: unknown) => void = () => {};
  rufe.mockImplementation((befehl) => (befehl === "spiel_starten" ? new Promise((_, nein) => (platzt = nein)) : Promise.resolve(null)));
  const start = starten({ profil: p.id });
  const { vorgang } = useAblauf.getState().vorgaenge[p.id] ?? {};
  const ereignis = { art: "fortschritt", schritt: "assets", dateien: 1, dateien_gesamt: 4, bytes: 0, bytes_gesamt: 0 };
  lauscher.vorgang?.({ vorgang: "fremd", ereignis });
  expect(useAblauf.getState().vorgaenge[p.id]?.stand).toBeNull();
  lauscher.vorgang?.({ vorgang, ereignis });
  expect(useAblauf.getState().vorgaenge[p.id]?.stand).toEqual({ schritt: "assets", anteil: 0.25 });

  await abbrechen(p.id);
  await abbrechen(p.id);
  expect(rufe.mock.calls.filter(([b]) => b === "vorgang_abbrechen")).toHaveLength(1);
  platzt(fehler("abgebrochen", { abbruch: true }));
  await start;
  expect(useAblauf.getState()).toMatchObject({ vorgaenge: {}, fragen: [], schliessen: [] });
});

test("nur ein Absturz öffnet den Absturzdialog", () => {
  const ende = (art: string) => ({ lauf: { ...lauf(p), ende: { dauer_sekunden: 1, code: 0, signal: null, grund: { art } } }, profil: p.id, hinweise: [] });
  lauscher.spielende?.(ende("beendet"));
  expect(useAblauf.getState().fragen).toHaveLength(0);
  lauscher.spielende?.(ende("absturz"));
  expect(useAblauf.getState().fragen).toHaveLength(1);
});

test("ein Start von außen ist schon nativ bestätigt und fragt nicht noch einmal", async () => {
  const direkt = { art: "server", adresse: "spielen.beispiel.de" };
  rufe.mockImplementation((befehl) => (befehl === "aussen_abholen" ? Promise.resolve([{ art: "start", profil: p.id, direkt }]) : new Promise(() => {})));
  await aussenAbholen();
  expect(useAblauf.getState().fragen).toEqual([]);
  expect(rufe).toHaveBeenCalledWith("spiel_starten", expect.objectContaining({ profil: p.id, direkt }));
});

test("Stoppen fragt zuerst und zeigt dann, dass sich das Spiel schließt", async () => {
  stoppen(["l1"]);
  expect(rufe).not.toHaveBeenCalled();
  expect(useAblauf.getState().fragen).toEqual([{ art: "stoppen", laeufe: ["l1"] }]);
  const fertig = wirklichStoppen(["l1"]);
  expect(useAblauf.getState().schliessen).toEqual(["l1"]);
  expect(rufe).toHaveBeenCalledWith("lauf_beenden", { lauf: "l1" });
  await fertig;
  expect(useAblauf.getState().schliessen).toEqual([]);
});
