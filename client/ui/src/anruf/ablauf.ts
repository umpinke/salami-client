/**
 * Zustandsautomat eines Anrufs nach CALLS.md – rein (keine Seiteneffekte): `weiter` liefert den
 * neuen Zustand und eine Liste von Aufträgen (`Auftrag`), die `speicher.ts` ausführt.
 *
 *   idle ──dial──▶ connecting(out) ──ringing──▶ outgoing ──connected──▶ active
 *   idle ──incoming──▶ incoming ──accept──▶ connecting(in) ──connected──▶ active
 *   jede Phase ──ended/Abbruch──▶ ended ──dismiss──▶ idle
 *
 * Das Mikrofon geht nur mit `start_media` auf, und den Auftrag gibt es nur beim Wechsel nach `active`.
 */
import type { Gegenueber, Endgrund } from "./protokoll";

export type Phase = "idle" | "incoming" | "connecting" | "outgoing" | "active" | "ended";

export interface Anruf {
  phase: Phase;
  direction: "in" | "out" | null;
  peer: Gegenueber | null;
  callId: string | null;
  /** Nur in `ended`. */
  reason: Endgrund | null;
  /** Zeitpunkt (ms) des Verbindens – für die Daueranzeige. */
  connectedAt: number | null;
  muted: boolean;
  camOn: boolean;
  peerMuted: boolean;
  peerCam: boolean;
}

export const RUHE: Readonly<Anruf> = Object.freeze({
  phase: "idle",
  direction: null,
  peer: null,
  callId: null,
  reason: null,
  connectedAt: null,
  muted: false,
  camOn: false,
  peerMuted: false,
  peerCam: false,
});

export type Ereignis =
  | { type: "dial"; peer: Gegenueber }
  /** SSE: jemand ruft an */
  | { type: "incoming"; callId: string; peer: Gegenueber }
  /** SSE: der klingelnde Anruf ist vorbei (Zeit um, zurückgezogen, woanders angenommen/abgelehnt) */
  | { type: "signal_ended"; callId: string; reason: Endgrund }
  | { type: "accept" }
  | { type: "decline" }
  | { type: "hangup" }
  /** Das Programm bricht ab: Freunde ausgeschaltet oder Konto gewechselt */
  | { type: "abort"; reason: Endgrund }
  /** WebSocket angemeldet (`ready`) */
  | { type: "socket_ready" }
  | { type: "server_ringing"; callId: string | null; peer: Gegenueber | null }
  | { type: "server_connected"; callId: string | null; peer: Gegenueber | null; now: number }
  | { type: "server_ended"; reason: Endgrund }
  | { type: "socket_closed" }
  | { type: "failed" }
  /** Ton ließ sich im angenommenen Anruf nicht starten: auflegen (wie der Mod), statt stumm zu bleiben */
  | { type: "media_failed" }
  | { type: "set_muted"; on: boolean }
  | { type: "set_cam"; on: boolean }
  | { type: "peer_cam"; on: boolean }
  | { type: "peer_mute"; on: boolean }
  | { type: "dismiss" };

export type Auftrag =
  | { type: "open_socket" }
  | { type: "close_socket" }
  | { type: "send"; message: Record<string, unknown> }
  | { type: "decline"; callId: string }
  | { type: "start_media" }
  | { type: "stop_media" }
  | { type: "ring"; kind: "in" | "out" }
  | { type: "stop_ring" }
  | { type: "end_tone" };

export interface Step {
  state: Anruf;
  effects: Auftrag[];
}

const stay = (state: Anruf): Step => ({ state, effects: [] });

const inCall = (phase: Phase) => phase === "connecting" || phase === "outgoing" || phase === "active";

/** Alles zu: Ton aus, Klingeln aus, Verbindung zu – und den Grund anzeigen. */
function end(state: Anruf, reason: Endgrund, tone = true): Step {
  const effects: Auftrag[] = [{ type: "stop_ring" }, { type: "stop_media" }, { type: "close_socket" }];
  if (tone) effects.push({ type: "end_tone" });
  return {
    state: { ...RUHE, phase: "ended", direction: state.direction, peer: state.peer, callId: state.callId, reason },
    effects,
  };
}

export function weiter(state: Anruf, event: Ereignis): Step {
  switch (event.type) {
    case "dial":
      if (state.phase !== "idle" && state.phase !== "ended") return stay(state);
      return {
        state: { ...RUHE, phase: "connecting", direction: "out", peer: event.peer },
        effects: [{ type: "open_socket" }],
      };

    case "incoming":
      // Der Server lässt nur einen Anruf pro Spieler zu; alles andere hier wäre ein Irrläufer.
      if (state.phase !== "idle" && state.phase !== "ended") return stay(state);
      return {
        state: { ...RUHE, phase: "incoming", direction: "in", peer: event.peer, callId: event.callId },
        effects: [{ type: "ring", kind: "in" }],
      };

    case "signal_ended":
      if (state.callId !== event.callId) return stay(state);
      if (state.phase === "incoming") {
        // woanders angenommen oder abgelehnt: still verschwinden; sonst als verpasst zeigen
        if (event.reason === "answered" || event.reason === "declined") return { state: RUHE, effects: [{ type: "stop_ring" }] };
        return end(state, event.reason, false);
      }
      // Beim Annehmen kam das Ende dazwischen (Anrufer hat aufgelegt, Zeit um).
      if (state.phase === "connecting" && state.direction === "in" && event.reason !== "answered") return end(state, event.reason);
      return stay(state);

    case "accept":
      if (state.phase !== "incoming") return stay(state);
      return {
        state: { ...state, phase: "connecting" },
        effects: [{ type: "stop_ring" }, { type: "open_socket" }],
      };

    case "decline":
      if (state.phase !== "incoming" || !state.callId) return stay(state);
      return { state: RUHE, effects: [{ type: "stop_ring" }, { type: "decline", callId: state.callId }] };

    case "hangup":
      if (state.phase === "incoming") return weiter(state, { type: "decline" });
      if (!inCall(state.phase)) return stay(state);
      return {
        ...end(state, "hung_up"),
        effects: [{ type: "send", message: { type: "hangup" } }, ...end(state, "hung_up").effects],
      };

    case "abort":
      if (state.phase === "incoming") return { state: RUHE, effects: [{ type: "stop_ring" }] };
      if (!inCall(state.phase)) return stay(state);
      return {
        ...end(state, event.reason),
        effects: [{ type: "send", message: { type: "hangup" } }, ...end(state, event.reason).effects],
      };

    case "socket_ready":
      if (state.phase !== "connecting" || !state.peer) return stay(state);
      if (state.direction === "out") return { state, effects: [{ type: "send", message: { type: "call", to: state.peer.uuid } }] };
      if (!state.callId) return end(state, "connection");
      return { state, effects: [{ type: "send", message: { type: "answer", callId: state.callId } }] };

    case "server_ringing":
      if (state.phase !== "connecting" || state.direction !== "out") return stay(state);
      return {
        state: { ...state, phase: "outgoing", callId: event.callId ?? state.callId, peer: event.peer ?? state.peer },
        effects: [{ type: "ring", kind: "out" }],
      };

    case "server_connected":
      if (state.phase !== "connecting" && state.phase !== "outgoing") return stay(state);
      return {
        state: {
          ...state,
          phase: "active",
          callId: event.callId ?? state.callId,
          peer: event.peer ?? state.peer,
          connectedAt: event.now,
          muted: false,
          camOn: false,
          peerMuted: false,
          peerCam: false,
        },
        effects: [{ type: "stop_ring" }, { type: "start_media" }],
      };

    case "server_ended":
      if (!inCall(state.phase)) return stay(state);
      return end(state, event.reason);

    case "socket_closed":
      if (!inCall(state.phase)) return stay(state);
      return end(state, state.phase === "active" ? "peer_lost" : "connection");

    case "failed":
      if (!inCall(state.phase)) return stay(state);
      return end(state, "connection");

    case "media_failed": {
      if (state.phase !== "active") return stay(state);
      const step = end(state, "audio");
      return { ...step, effects: [{ type: "send", message: { type: "hangup" } }, ...step.effects] };
    }

    case "set_muted":
      if (state.phase !== "active" || state.muted === event.on) return stay(state);
      return { state: { ...state, muted: event.on }, effects: [{ type: "send", message: { type: "mute", on: event.on } }] };

    case "set_cam":
      if (state.phase !== "active" || state.camOn === event.on) return stay(state);
      return { state: { ...state, camOn: event.on }, effects: [{ type: "send", message: { type: "cam", on: event.on } }] };

    case "peer_cam":
      return state.phase === "active" ? stay({ ...state, peerCam: event.on }) : stay(state);

    case "peer_mute":
      return state.phase === "active" ? stay({ ...state, peerMuted: event.on }) : stay(state);

    case "dismiss":
      return state.phase === "ended" ? stay(RUHE) : stay(state);
  }
  return stay(state);
}
