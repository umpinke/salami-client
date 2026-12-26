/**
 * Der laufende Anruf. Liegt außerhalb der Seiten: Seitenwechsel und Dialoge berühren ihn nicht. Was wann passiert,
 * entscheidet `ablauf.ts`; hier werden die Aufträge daraus ausgeführt (Verbindung, Ton, Klingeln).
 */
import { create } from "zustand";
import { befehle } from "../bruecke/befehle";
import { hoere } from "../bruecke/ereignisse";
import type { Fehler } from "../bruecke/typen";
import { setzen, useAnsicht } from "../speicher/ansicht";
import { alsFehler, fehlerMelden, useDaten } from "../speicher/daten";
import { RUHE, weiter, type Anruf, type Auftrag, type Ereignis } from "./ablauf";
import { MAX_TEXT_BYTES, POSE_PER_SECOND, RUHEHALTUNG, haltungZumZeiger, haltungsnachricht, nachrichtLesen, rahmenLesen, rahmenPacken, type Gegenueber, type Haltung } from "./protokoll";
import { Anrufton, Klingel, endton, tonMoeglich, type Geraete } from "./ton";

/** In niedrigen Fenstern beginnt der Anruf ohne Figuren, damit die Seite Platz behält. */
const NIEDRIG = 800;
/** So lange darf das Verbinden dauern, bevor es als gescheitert gilt. */
const FRIST = 15_000;
/** So lange steht ein Ende ohne verpassten Anruf da. */
const ENDE_STEHT = 6000;

interface Stand {
  anruf: Anruf;
  /** Genauerer Grund, wenn schon das Ticket scheiterte */
  fehler: Fehler | null;
  /** `aus`: noch zu oder schon wieder zu; `fehlt` und `verboten`: Man hört nur zu. */
  mikrofon: "aus" | "oeffnet" | "offen" | "fehlt" | "verboten";
  geraete: Geraete | null;
  klein: boolean;
}

export const useAnruf = create<Stand>(() => ({ anruf: RUHE, fehler: null, mikrofon: "aus", geraete: null, klein: false }));

/** Ändert sich viele Male je Sekunde; die Figur liest es beim Zeichnen, React bekommt davon nichts mit. */
export const live = {
  ich: { ...RUHEHALTUNG } as Haltung,
  du: { ...RUHEHALTUNG } as Haltung,
  /** Lautstärke des anderen aus dem Ton und wann zuletzt etwas kam */
  duPegel: 0,
  duZeit: 0,
};
export const pegelDu = () => (performance.now() - live.duZeit < 250 ? live.duPegel : 0);

const klingel = new Klingel();
let buchse: WebSocket | null = null;
let ton: Anrufton | null = null;
/** Zählen hoch, sobald Verbindung oder Ton enden; ältere Anläufe geben dann auf. */
let verbindungslauf = 0;
let tonlauf = 0;
let folge = 0;
let frist = 0;
let endeUhr = 0;
let haltungsuhr = 0;

export function ereignis(e: Ereignis) {
  const { state, effects } = weiter(useAnruf.getState().anruf, e);
  if (state !== useAnruf.getState().anruf) {
    const neu = state.phase === "connecting" && e.type === "dial";
    useAnruf.setState({ anruf: state, ...(neu || e.type === "incoming" ? { fehler: null, klein: window.innerHeight < NIEDRIG } : {}) });
  }
  effects.forEach(ausfuehren);
  haltungSenden(state.phase === "active" && state.camOn);
  clearTimeout(endeUhr);
  if (state.phase === "ended" && !verpasst(state)) endeUhr = window.setTimeout(() => ereignis({ type: "dismiss" }), ENDE_STEHT);
}

/** Bleibt stehen, bis man ihn gesehen hat. */
export const verpasst = (a: Anruf) => a.phase === "ended" && a.direction === "in" && a.connectedAt === null && (a.reason === "timeout" || a.reason === "canceled");

function ausfuehren(a: Auftrag) {
  switch (a.type) {
    case "open_socket":
      return void verbinden();
    case "close_socket":
      return trennen();
    case "send":
      return senden(JSON.stringify(a.message));
    case "decline":
      return void befehle.anruf_ablehnen({ anruf: a.callId }).catch(fehlerMelden);
    case "start_media":
      return void tonAn();
    case "stop_media":
      return tonAus();
    case "ring":
      return klingel.start(a.kind);
    case "stop_ring":
      return klingel.stop();
    case "end_tone":
      return endton();
  }
}

function senden(text: string) {
  if (buchse?.readyState === WebSocket.OPEN && text.length <= MAX_TEXT_BYTES) buchse.send(text);
}

async function verbinden() {
  const meiner = ++verbindungslauf;
  clearTimeout(frist);
  frist = window.setTimeout(() => meiner === verbindungslauf && useAnruf.getState().anruf.phase === "connecting" && ereignis({ type: "failed" }), FRIST);
  let ziel: { adresse: string; ticket: string };
  try {
    ziel = await befehle.anruf_ticket();
  } catch (f) {
    if (meiner !== verbindungslauf) return;
    useAnruf.setState({ fehler: alsFehler(f) });
    ereignis({ type: "failed" });
    return;
  }
  if (meiner !== verbindungslauf) return;
  try {
    buchse = new WebSocket(ziel.adresse);
  } catch {
    ereignis({ type: "failed" });
    return;
  }
  const b = buchse;
  b.binaryType = "arraybuffer";
  b.onopen = () => b.send(JSON.stringify({ type: "auth", ticket: ziel.ticket }));
  b.onclose = () => meiner === verbindungslauf && ereignis({ type: "socket_closed" });
  b.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
    if (meiner !== verbindungslauf) return;
    if (typeof e.data === "string") empfangen(e.data);
    else {
      const r = rahmenLesen(e.data);
      if (r) ton?.receive(r.seq, r.packet);
    }
  };
}

function empfangen(text: string) {
  const n = nachrichtLesen(text);
  if (!n) return;
  if (n.type === "ready") ereignis({ type: "socket_ready" });
  else if (n.type === "cam") {
    if (!n.on) live.du = { ...RUHEHALTUNG };
    ereignis({ type: "peer_cam", on: n.on });
  } else if (n.type === "mute") ereignis({ type: "peer_mute", on: n.on });
  else if (n.type === "pose") live.du = n.pose;
  else if (n.state === "ended") ereignis({ type: "server_ended", reason: n.reason });
  else if (n.state === "ringing") ereignis({ type: "server_ringing", callId: n.callId, peer: n.peer });
  else ereignis({ type: "server_connected", callId: n.callId, peer: n.peer, now: Date.now() });
}

function trennen() {
  verbindungslauf++;
  clearTimeout(frist);
  // Vorher Abgeschicktes (Auflegen) geht beim Schließen noch hinaus.
  buchse?.close();
  buchse = null;
}

// ---------------------------------------------------------------- Ton

/** Erlauben und Zurücknehmen kommen immer in der richtigen Reihenfolge beim Programm an. */
let recht: Promise<unknown> = Promise.resolve();
const mikrofonrecht = (anruf: string | null) => (recht = recht.catch(() => {}).then(() => befehle.anruf_mikrofon({ anruf })));

async function tonAn() {
  const meiner = ++tonlauf;
  const gilt = () => meiner === tonlauf;
  const { mikrofon, lautsprecher, anruflautstaerke } = useAnsicht.getState();
  folge = 0;
  Object.assign(live, { ich: { ...RUHEHALTUNG }, du: { ...RUHEHALTUNG }, duPegel: 0, duZeit: 0 });
  useAnruf.setState({ mikrofon: "oeffnet" });
  let darf = true;
  try {
    await mikrofonrecht(useAnruf.getState().anruf.callId);
  } catch {
    darf = false;
  }
  if (!gilt()) return;
  let neu: Anrufton;
  try {
    neu = await Anrufton.start({
      speakerId: lautsprecher,
      volume: anruflautstaerke,
      onPacket(paket) {
        const r = rahmenPacken(folge++, paket);
        if (r && buchse?.readyState === WebSocket.OPEN) buchse.send(r as Uint8Array<ArrayBuffer>);
      },
      onLevel: (p) => (live.ich.level = p),
      onMicLost: () => gilt() && useAnruf.setState({ mikrofon: "fehlt" }),
      onPeerLevel: (p) => Object.assign(live, { duPegel: p, duZeit: performance.now() }),
    });
  } catch {
    if (gilt()) ereignis({ type: "media_failed" });
    return;
  }
  if (!gilt()) return neu.stop();
  ton = neu;
  neu.setMuted(useAnruf.getState().anruf.muted);
  if (darf) await mikrofonOeffnen(neu, mikrofon);
  else useAnruf.setState({ mikrofon: "verboten" });
  if (gilt()) await geraeteLesen();
}

async function mikrofonOeffnen(t: Anrufton, id: string | null) {
  try {
    await t.openMic(id);
    if (t !== ton) return;
    t.setMuted(useAnruf.getState().anruf.muted);
    useAnruf.setState({ mikrofon: "offen" });
  } catch (f) {
    if (t !== ton) return;
    const name = f instanceof DOMException ? f.name : "";
    useAnruf.setState({ mikrofon: name === "NotAllowedError" || name === "SecurityError" ? "verboten" : "fehlt" });
  }
}

function tonAus() {
  tonlauf++;
  ton?.stop();
  ton = null;
  useAnruf.setState({ mikrofon: "aus", geraete: null });
  void mikrofonrecht(null).catch(() => {});
}

async function geraeteLesen() {
  const t = ton;
  const geraete = await t?.devices().catch(() => null);
  if (t && t === ton) useAnruf.setState({ geraete: geraete ?? null });
}

// ---------------------------------------------------------------- Eigene Figur

function zeiger(e: PointerEvent) {
  const { level } = live.ich;
  live.ich = haltungZumZeiger((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1, level);
}

function haltungSenden(an: boolean) {
  if (an === haltungsuhr > 0) return;
  if (an) {
    window.addEventListener("pointermove", zeiger);
    haltungsuhr = window.setInterval(() => senden(haltungsnachricht(live.ich)), 1000 / POSE_PER_SECOND);
  } else {
    window.removeEventListener("pointermove", zeiger);
    clearInterval(haltungsuhr);
    haltungsuhr = 0;
  }
}

// ---------------------------------------------------------------- Bedienung

export const anrufen = (von: Gegenueber) => ereignis({ type: "dial", peer: { uuid: von.uuid, name: von.name } });
export const imAnruf = (a: Anruf) => a.phase !== "idle" && a.phase !== "ended";
export { tonMoeglich };

export function stumm(an: boolean) {
  ereignis({ type: "set_muted", on: an });
  ton?.setMuted(useAnruf.getState().anruf.muted);
}

export async function mikrofonWaehlen(id: string | null) {
  setzen({ mikrofon: id });
  if (ton) await mikrofonOeffnen(ton, id);
}

/** Noch einmal versuchen, nachdem das Mikrofon verboten war oder fehlte */
export async function mikrofonNochmal() {
  const t = ton;
  if (!t) return;
  useAnruf.setState({ mikrofon: "oeffnet" });
  try {
    await mikrofonrecht(useAnruf.getState().anruf.callId);
  } catch {
    if (t === ton) useAnruf.setState({ mikrofon: "verboten" });
    return;
  }
  if (t !== ton) return;
  await mikrofonOeffnen(t, useAnsicht.getState().mikrofon);
  await geraeteLesen();
}

export async function lautsprecherWaehlen(id: string | null) {
  setzen({ lautsprecher: id });
  await ton?.setSpeaker(id).catch(fehlerMelden);
}

export function lautstaerke(wert: number) {
  setzen({ anruflautstaerke: wert });
  ton?.setVolume(wert);
}

export function anrufVerbinden() {
  void hoere("anruf", (a) => {
    if (a.art === "klingelt") ereignis({ type: "incoming", callId: a.anruf, peer: a.von });
    else ereignis({ type: "signal_ended", callId: a.anruf, reason: a.grund });
  });
  let konto: string | undefined;
  useDaten.subscribe(({ konten }) => {
    if (!konten) return;
    const jetzt = konten.find((k) => k.aktiv)?.id;
    if (konto && konto !== jetzt) ereignis({ type: "abort", reason: "account" });
    konto = jetzt;
  });
  navigator.mediaDevices?.addEventListener?.("devicechange", () => void geraeteLesen());
  window.addEventListener("pagehide", () => ereignis({ type: "abort", reason: "hung_up" }));
}
