import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Verbindung } from "../bruecke/befehle";

// Ton und Mikrofon sind hier nachgebaut: Geprüft wird, wann beides auf- und wieder zugeht.
const ton = vi.hoisted(() => ({ protokoll: [] as string[], mikrofon: (): Promise<void> => Promise.resolve(), start: (): Promise<void> => Promise.resolve() }));
vi.mock("./ton", () => ({
  tonMoeglich: () => true,
  endton: () => {},
  Klingel: class {
    start() {}
    stop() {}
  },
  Anrufton: {
    start: async () => {
      await ton.start();
      return {
        setMuted() {},
        setVolume() {},
        receive() {},
        devices: async () => null,
        openMic: async () => {
          ton.protokoll.push("mikrofon auf");
          await ton.mikrofon();
        },
        stop: () => ton.protokoll.push("ton zu"),
      };
    },
  },
}));

class Buchse {
  static OPEN = 1;
  static alle: Buchse[] = [];
  readyState = 1;
  gesendet: { type: string }[] = [];
  zu = false;
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (e: { data: string }) => void;
  constructor(public adresse: string) {
    Buchse.alle.push(this);
  }
  send(d: string) {
    if (typeof d === "string") this.gesendet.push(JSON.parse(d));
  }
  close() {
    this.zu = true;
    this.readyState = 3;
  }
  kommt(o: unknown) {
    this.onmessage?.({ data: JSON.stringify(o) });
  }
}

const CALL = "00112233445566aa";
const peer = { uuid: "00000000-0000-4000-9000-000000000001", name: "Wurstwasser" };
const ruhe = () => new Promise((r) => setTimeout(r, 5));
let s: typeof import("./speicher");
let antwort: (befehl: string) => unknown;

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal("WebSocket", Buchse);
  Buchse.alle = [];
  ton.protokoll = [];
  ton.mikrofon = ton.start = () => Promise.resolve();
  antwort = () => null;
  const bruecke = await import("../bruecke/befehle");
  bruecke.verbindungSetzen({
    rufe: async (befehl: string, a: { anruf?: string | null } = {}) => {
      if (befehl === "anruf_mikrofon") ton.protokoll.push(a.anruf ? "recht auf" : "recht zu");
      const da = antwort(befehl);
      if (da) throw da;
      return befehl === "anruf_ticket" ? { adresse: "wss://x", ticket: "t" } : null;
    },
    hoere: async () => () => {},
    bild: () => "",
  } satisfies Verbindung);
  s = await import("./speicher");
});
afterEach(() => vi.unstubAllGlobals());

async function verbunden() {
  s.anrufen(peer);
  await ruhe();
  const b = Buchse.alle[0]!;
  b.onopen?.();
  b.kommt({ type: "ready" });
  b.kommt({ type: "state", state: "ringing", callId: CALL, peer });
  b.kommt({ type: "state", state: "connected", callId: CALL, peer });
  await ruhe();
  return b;
}

describe("Anruf", () => {
  it("fragt das Mikrofon erst nach dem Verbinden an und gibt es nach dem Ende zurück", async () => {
    s.anrufen(peer);
    await ruhe();
    const b = Buchse.alle[0]!;
    b.onopen?.();
    b.kommt({ type: "ready" });
    b.kommt({ type: "state", state: "ringing", callId: CALL, peer });
    await ruhe();
    expect(ton.protokoll).toEqual([]);
    expect(b.gesendet.map((m) => m.type)).toEqual(["auth", "call"]);
    b.kommt({ type: "state", state: "connected", callId: CALL, peer });
    await ruhe();
    expect(ton.protokoll).toEqual(["recht auf", "mikrofon auf"]);
    expect(s.useAnruf.getState().mikrofon).toBe("offen");
    s.ereignis({ type: "hangup" });
    await ruhe();
    expect(ton.protokoll).toEqual(["recht auf", "mikrofon auf", "ton zu", "recht zu"]);
    expect(b.gesendet.at(-1)?.type).toBe("hangup");
    expect(b.zu).toBe(true);
    expect(s.useAnruf.getState()).toMatchObject({ mikrofon: "aus", anruf: { phase: "ended", reason: "hung_up" } });
  });

  it("endet der Anruf, während das Mikrofon noch aufgeht, bleibt nichts offen", async () => {
    let weiter = () => {};
    ton.mikrofon = () => new Promise<void>((r) => (weiter = r));
    const b = await verbunden();
    b.kommt({ type: "state", state: "ended", reason: "hangup" });
    weiter();
    await ruhe();
    expect(ton.protokoll.slice(-2)).toEqual(["ton zu", "recht zu"]);
    expect(s.useAnruf.getState().mikrofon).toBe("aus");
  });

  it("endet er, während der Ton startet, wird der Ton gleich wieder geschlossen", async () => {
    let weiter = () => {};
    ton.start = () => new Promise<void>((r) => (weiter = r));
    const b = await verbunden();
    b.onclose?.();
    weiter();
    await ruhe();
    expect(ton.protokoll).toContain("ton zu");
    expect(ton.protokoll).not.toContain("mikrofon auf");
    expect(s.useAnruf.getState().anruf.phase).toBe("ended");
  });

  it("beendet die Aufnahme bei Kontowechsel", async () => {
    const { useDaten } = await import("../speicher/daten");
    const konten = (aktiv: string) => ["a", "b"].map((id) => ({ id, name: id, aktiv: id === aktiv })) as unknown as ReturnType<typeof useDaten.getState>["konten"];
    useDaten.setState({ konten: konten("a") });
    s.anrufVerbinden();
    useDaten.setState({ konten: konten("a") });
    const b = await verbunden();
    expect(s.useAnruf.getState().mikrofon).toBe("offen");
    useDaten.setState({ konten: konten("b") });
    await ruhe();
    expect(ton.protokoll.slice(-2)).toEqual(["ton zu", "recht zu"]);
    expect(b.zu).toBe(true);
    expect(s.useAnruf.getState().mikrofon).toBe("aus");
  });

  it("beendet die Aufnahme, wenn Freunde ausgeschaltet werden", async () => {
    const freunde = await import("../seiten/freunde/speicher");
    const b = await verbunden();
    const { verbindungLesen, verbindungSetzen } = await import("../bruecke/befehle");
    const alt = verbindungLesen();
    verbindungSetzen({ ...alt, rufe: async (befehl, a) => (befehl === "freunde_schalten" ? { verbindung: "aus", liste: null, klingelt: null } : alt.rufe(befehl, a)) });
    expect(await freunde.schalten(false)).toBeNull();
    await ruhe();
    expect(ton.protokoll.slice(-2)).toEqual(["ton zu", "recht zu"]);
    expect(b.zu).toBe(true);
    expect(s.useAnruf.getState().anruf.phase).not.toBe("active");
  });

  it("ohne Mikrofon geht der Anruf als Zuhörer weiter", async () => {
    ton.mikrofon = () => Promise.reject(new DOMException("nein", "NotAllowedError"));
    await verbunden();
    expect(s.useAnruf.getState()).toMatchObject({ mikrofon: "verboten", anruf: { phase: "active" } });
  });

  it("lässt sich der Ton nicht starten, ist das Recht danach zurück", async () => {
    ton.start = () => Promise.reject(new Error("kein Ton"));
    await verbunden();
    expect(ton.protokoll).toEqual(["recht auf", "recht zu"]);
    expect(s.useAnruf.getState().anruf).toMatchObject({ phase: "ended", reason: "audio" });
  });

  it("nennt den genauen Grund, wenn schon das Ticket scheitert", async () => {
    antwort = (b) => (b === "anruf_ticket" ? { code: "dienst_weg", titel: "Weg", text: "", abbruch: false } : null);
    s.anrufen(peer);
    await ruhe();
    expect(Buchse.alle).toHaveLength(0);
    expect(s.useAnruf.getState().fehler?.titel).toBe("Weg");
    expect(s.useAnruf.getState().anruf.phase).toBe("ended");
  });
});
