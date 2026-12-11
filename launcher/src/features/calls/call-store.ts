/**
 * Anrufe unter Freunden im Launcher (`docs/CALLS.md`): verbindet den Zustandsautomaten
 * (`call-machine.ts`) mit WebSocket, Ton und Klingeln. Der Speicher lebt app-weit, damit ein Anruf
 * beim Wechsel der Seite weiterläuft.
 *
 * Das Freunde-Token kommt nie hierher: die Anmeldung am WebSocket läuft über ein Einmal-Ticket aus dem
 * Backend. Das Mikrofon geht erst auf, wenn der Anruf angenommen ist, und mit dem Ende wieder zu.
 */
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { FRIENDS_EVENT, FriendsService, errorText } from "../friends/friends-service";
import { useFriendsStore } from "../friends/friends-store";
import { CallAudio, Ringer, callAudioSupported, playEndTone, type AudioDevices } from "./call-audio";
import { IDLE, reduce, type CallEffect, type CallEvent, type CallState } from "./call-machine";
import {
  POSE_PER_SECOND,
  REST_POSE,
  decodeAudioFrame,
  encodeAudioFrame,
  parseCallSignal,
  parseServerMessage,
  poseFromPointer,
  poseMessage,
  type CallPeer,
  type Pose,
} from "./call-protocol";

const SETTINGS_KEY = "salami-calls";
/** So lange bleibt „Anruf beendet“ stehen. */
const ENDED_MS = 4_000;
/** Bleibt der Server nach dem Verbinden stumm, gilt der Versuch als gescheitert. */
const CONNECT_TIMEOUT_MS = 12_000;
/** Der Server verwirft Ton-Frames über 70/s; 50/s sind der Normalfall. */
const MAX_BUFFERED_BYTES = 64 * 1024;

interface CallSettings {
  ringtone: boolean;
  micId: string | null;
  speakerId: string | null;
  volume: number;
}

function loadSettings(): CallSettings {
  const fallback: CallSettings = { ringtone: true, micId: null, speakerId: null, volume: 1 };
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") as Partial<CallSettings>;
    return {
      ringtone: raw.ringtone !== false,
      micId: typeof raw.micId === "string" ? raw.micId : null,
      speakerId: typeof raw.speakerId === "string" ? raw.speakerId : null,
      volume: typeof raw.volume === "number" && raw.volume >= 0 && raw.volume <= 1.5 ? raw.volume : 1,
    };
  } catch {
    return fallback;
  }
}

function saveSettings(settings: CallSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* ohne Speicher gelten die Einstellungen bis zum Schließen */
  }
}

/**
 * Schnell wechselnde Werte (Haltung, Pegel) – bewusst außerhalb von React: die Figur und die
 * Pegelanzeige lesen sie in ihrer eigenen Bildschleife, ohne dass die Seite neu zeichnet.
 */
export const callLive = {
  peerPose: { ...REST_POSE } as Pose,
  /** Zeitpunkt (performance.now) der letzten Haltung vom anderen */
  peerPoseAt: 0,
  /** Sprechlautstärke des anderen, aus dem Ton */
  peerLevel: 0,
  /** eigene Sprechlautstärke */
  micLevel: 0,
  /** eigene Haltung, wie sie gesendet wird */
  ownPose: { ...REST_POSE } as Pose,
};

interface CallStore extends CallSettings {
  call: CallState;
  /** Dieses Fenster kann telefonieren (Ton und WebSocket vorhanden). */
  supported: boolean;
  /** Mikrofon nicht verfügbar oder verweigert – man hört nur zu. */
  micError: string | null;
  devices: AudioDevices;

  init: () => void;
  dial: (peer: CallPeer) => void;
  accept: () => void;
  decline: () => void;
  hangup: () => void;
  dismiss: () => void;
  toggleMute: () => void;
  toggleCam: () => void;
  setRingtone: (on: boolean) => void;
  setVolume: (volume: number) => void;
  setMic: (id: string | null) => void;
  setSpeaker: (id: string | null) => void;
  refreshDevices: () => Promise<void>;
}

let initialized = false;

export const useCallStore = create<CallStore>((set, get) => {
  let socket: WebSocket | null = null;
  /** Zählt mit jedem Verbindungsversuch hoch; Antworten älterer Versuche werden verworfen. */
  let attempt = 0;
  let audio: CallAudio | null = null;
  let mediaRun = 0;
  let sendSeq = 0;
  const ringer = new Ringer();
  let endedTimer: number | null = null;
  let connectTimer: number | null = null;
  let poseTimer: number | null = null;
  let pointer = { x: 0, y: 0 };

  const settings = (): CallSettings => {
    const { ringtone, micId, speakerId, volume } = get();
    return { ringtone, micId, speakerId, volume };
  };

  function dispatch(event: CallEvent) {
    const step = reduce(get().call, event);
    if (step.state !== get().call) set({ call: step.state });
    for (const effect of step.effects) run(effect);
    if (endedTimer !== null) window.clearTimeout(endedTimer);
    endedTimer = step.state.phase === "ended" ? window.setTimeout(() => dispatch({ type: "dismiss" }), ENDED_MS) : null;
    if (step.state.phase !== "connecting" && step.state.phase !== "outgoing") clearConnectTimer();
    syncPoseLoop();
  }

  function clearConnectTimer() {
    if (connectTimer !== null) window.clearTimeout(connectTimer);
    connectTimer = null;
  }

  function run(effect: CallEffect) {
    switch (effect.type) {
      case "open_socket":
        void openSocket();
        break;
      case "close_socket":
        closeSocket();
        break;
      case "send":
        sendJson(effect.message);
        break;
      case "decline":
        void FriendsService.callDecline(effect.callId).catch((error) => console.warn("[Calls] Ablehnen:", errorText(error)));
        break;
      case "start_media":
        void startMedia();
        break;
      case "stop_media":
        stopMedia();
        break;
      case "ring":
        if (get().ringtone) ringer.start(effect.kind);
        break;
      case "stop_ring":
        ringer.stop();
        break;
      case "end_tone":
        if (get().ringtone) playEndTone();
        break;
    }
  }

  function sendJson(message: Record<string, unknown>) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  async function openSocket() {
    closeSocket();
    const mine = ++attempt;
    clearConnectTimer();
    connectTimer = window.setTimeout(() => {
      if (mine === attempt && get().call.phase === "connecting") dispatch({ type: "failed" });
    }, CONNECT_TIMEOUT_MS);
    try {
      const { ticket, url } = await FriendsService.callTicket();
      if (mine !== attempt) return;
      if (!/^wss?:\/\//.test(url)) throw new Error("Adresse des Anruf-Servers unbrauchbar");
      const ws = new WebSocket(url);
      ws.binaryType = "arraybuffer";
      socket = ws;
      ws.onopen = () => {
        if (socket === ws) ws.send(JSON.stringify({ type: "auth", ticket }));
      };
      ws.onmessage = (event) => {
        if (socket !== ws) return;
        if (typeof event.data === "string") onText(event.data);
        else if (event.data instanceof ArrayBuffer) onBinary(event.data);
      };
      ws.onclose = () => {
        if (socket !== ws) return;
        socket = null;
        dispatch({ type: "socket_closed" });
      };
      // onclose folgt immer; hier ist nichts weiter zu tun
      ws.onerror = () => undefined;
    } catch (error) {
      if (mine !== attempt) return;
      console.warn("[Calls] Verbindung:", errorText(error));
      dispatch({ type: "failed" });
    }
  }

  function closeSocket() {
    attempt++;
    const ws = socket;
    socket = null;
    if (!ws) return;
    ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
    try {
      ws.close(1000);
    } catch {
      /* schon zu */
    }
  }

  function onText(text: string) {
    const message = parseServerMessage(text);
    if (!message) return;
    switch (message.type) {
      case "ready":
        dispatch({ type: "socket_ready" });
        break;
      case "state":
        if (message.state === "ended") dispatch({ type: "server_ended", reason: message.reason });
        else if (message.state === "ringing") dispatch({ type: "server_ringing", callId: message.callId, peer: message.peer });
        else dispatch({ type: "server_connected", callId: message.callId, peer: message.peer, now: Date.now() });
        break;
      case "cam":
        if (!message.on) callLive.peerPose = { ...REST_POSE };
        dispatch({ type: "peer_cam", on: message.on });
        break;
      case "mute":
        dispatch({ type: "peer_mute", on: message.on });
        break;
      case "pose":
        if (get().call.phase === "active") {
          callLive.peerPose = message.pose;
          callLive.peerPoseAt = performance.now();
        }
        break;
    }
  }

  function onBinary(data: ArrayBuffer) {
    if (get().call.phase !== "active" || !audio) return;
    const frame = decodeAudioFrame(data);
    if (frame) audio.receive(frame.seq, frame.packet);
  }

  async function startMedia() {
    stopMedia();
    const run = ++mediaRun;
    sendSeq = 0;
    set({ micError: null });
    let started: CallAudio;
    try {
      started = await CallAudio.start({
        ...settings(),
        onPacket(packet) {
          const ws = socket;
          if (!ws || ws.readyState !== WebSocket.OPEN) return;
          // Hängt die Leitung, lieber Pakete auslassen als sie stauen (Ton wäre sonst verzögert).
          if (ws.bufferedAmount > MAX_BUFFERED_BYTES) return;
          const frame = encodeAudioFrame(sendSeq, packet);
          sendSeq = (sendSeq + 1) & 0xffff;
          if (frame) ws.send(frame);
        },
        onLevel(level) {
          callLive.micLevel = level;
        },
        onPeerLevel(level) {
          callLive.peerLevel = level;
        },
      });
    } catch (error) {
      if (run !== mediaRun) return;
      // Ohne Ton wäre es eine stumme Leitung: auflegen wie der Mod, damit der andere nicht wartet.
      console.error("[Calls] Ton:", error);
      dispatch({ type: "media_failed" });
      return;
    }
    if (run !== mediaRun || get().call.phase !== "active") {
      started.stop();
      return;
    }
    audio = started;
    try {
      // Erst jetzt darf das Fenster das Mikrofon bekommen (Linux) – mit dem Ende geht die Freigabe zu.
      await FriendsService.callMic(true).catch((error) => console.warn("[Calls] Mikrofon-Freigabe:", errorText(error)));
      if (run !== mediaRun) return;
      await started.openMic(get().micId);
      started.setMuted(get().call.muted);
    } catch (error) {
      if (run !== mediaRun) return;
      console.warn("[Calls] Mikrofon:", error);
      set({ micError: errorText(error) });
      dispatch({ type: "set_muted", on: true });
    }
    if (run === mediaRun) void get().refreshDevices();
  }

  function stopMedia() {
    mediaRun++;
    void FriendsService.callMic(false).catch(() => undefined);
    audio?.stop();
    audio = null;
    callLive.micLevel = 0;
    callLive.peerLevel = 0;
    callLive.peerPose = { ...REST_POSE };
    callLive.ownPose = { ...REST_POSE };
  }

  /** Solange die eigene Kamera an ist: Haltung der Figur schicken (Kopf folgt der Maus, Pegel vom Mikrofon). */
  function syncPoseLoop() {
    const { call } = get();
    const wanted = call.phase === "active" && call.camOn;
    if (wanted && poseTimer === null) {
      poseTimer = window.setInterval(() => {
        const pose = poseFromPointer(pointer.x, pointer.y, get().call.muted ? 0 : callLive.micLevel);
        callLive.ownPose = pose;
        if (socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < MAX_BUFFERED_BYTES) socket.send(poseMessage(pose));
      }, Math.ceil(1000 / POSE_PER_SECOND));
    } else if (!wanted && poseTimer !== null) {
      window.clearInterval(poseTimer);
      poseTimer = null;
    }
  }

  const initial = loadSettings();

  return {
    ...initial,
    call: IDLE,
    // Website-Demo (`dev/website-demo.ts`): keine echten Anrufe
    supported:
      typeof window !== "undefined" &&
      !(window as unknown as { __SALAMI_WEBSITE_DEMO__?: boolean }).__SALAMI_WEBSITE_DEMO__ &&
      callAudioSupported(),
    micError: null,
    devices: { mics: [], speakers: [], canPickSpeaker: false },

    init() {
      if (initialized) return;
      initialized = true;
      // Nur wer hier telefonieren kann, meldet sich beim Server als anrufbar an (`calls=1`).
      void FriendsService.callsCapable(get().supported).catch(() => undefined);
      void listen<unknown>(FRIENDS_EVENT, (event) => {
        const signal = parseCallSignal(event.payload);
        if (!signal) return;
        if (signal.state === "ended") {
          dispatch({ type: "signal_ended", callId: signal.callId, reason: signal.reason });
          return;
        }
        // Hier keine Anrufe gewünscht oder möglich: still lassen, nicht ablehnen – ein Ablehnen beendete das
        // Klingeln auch im Spiel. (Ohne `supported` meldet sich der Launcher gar nicht erst mit `calls=1` an.)
        const friends = useFriendsStore.getState();
        if (!get().supported || !friends.enabled || !friends.acceptCalls) return;
        // Die Freundschaft prüft der Server vor dem Klingeln. Fehlt der Anrufer hier, ist nur die Liste
        // veraltet (frisch angenommene Anfrage): trotzdem klingeln und die Liste nachladen.
        const friend = friends.friends.find((f) => f.uuid === signal.peer.uuid);
        if (!friend) void friends.refresh();
        dispatch({ type: "incoming", callId: signal.callId, peer: friend ? { uuid: friend.uuid, name: friend.name } : signal.peer });
      }).catch(() => undefined);
      window.addEventListener(
        "pointermove",
        (event) => {
          const w = window.innerWidth || 1;
          const h = window.innerHeight || 1;
          pointer = { x: (event.clientX / w) * 2 - 1, y: (event.clientY / h) * 2 - 1 };
        },
        { passive: true },
      );
      // Fenster zu oder neu geladen: sauber auflegen, damit der andere nicht bis zum Zeitlimit wartet.
      window.addEventListener("pagehide", () => get().hangup());
      // Freunde ausgeschaltet oder abgemeldet: kein Anruf mehr.
      useFriendsStore.subscribe((friends, before) => {
        if (before.enabled && !friends.enabled) get().hangup();
      });
    },

    dial(peer) {
      if (!get().supported) return;
      dispatch({ type: "dial", peer });
    },
    accept: () => dispatch({ type: "accept" }),
    decline: () => dispatch({ type: "decline" }),
    hangup: () => dispatch({ type: "hangup" }),
    dismiss: () => dispatch({ type: "dismiss" }),

    toggleMute() {
      const { call, micError } = get();
      if (call.phase !== "active") return;
      const muted = !call.muted;
      if (!muted && (micError || !audio?.micOpen)) {
        // Mikrofon fehlte bisher: noch einmal versuchen (z. B. nach dem Erlauben im System).
        const current = audio;
        if (!current) return;
        void current
          .openMic(get().micId)
          .then(() => {
            if (audio !== current) return;
            set({ micError: null });
            current.setMuted(false);
            dispatch({ type: "set_muted", on: false });
            void get().refreshDevices();
          })
          .catch((error) => set({ micError: errorText(error) }));
        return;
      }
      audio?.setMuted(muted);
      dispatch({ type: "set_muted", on: muted });
    },

    toggleCam() {
      const { call } = get();
      if (call.phase !== "active") return;
      dispatch({ type: "set_cam", on: !call.camOn });
    },

    setRingtone(on) {
      set({ ringtone: on });
      saveSettings(settings());
      if (!on) ringer.stop();
    },

    setVolume(volume) {
      const value = Math.min(1.5, Math.max(0, volume));
      set({ volume: value });
      saveSettings(settings());
      audio?.setVolume(value);
    },

    setMic(id) {
      set({ micId: id });
      saveSettings(settings());
      const current = audio;
      if (!current || get().call.phase !== "active") return;
      void current
        .openMic(id)
        .then(() => {
          if (audio !== current) return;
          set({ micError: null });
          current.setMuted(get().call.muted);
        })
        .catch((error) => set({ micError: errorText(error) }));
    },

    setSpeaker(id) {
      set({ speakerId: id });
      saveSettings(settings());
      void audio?.setSpeaker(id).catch((error) => console.warn("[Calls] Lautsprecher:", error));
    },

    async refreshDevices() {
      if (!audio) return;
      try {
        set({ devices: await audio.devices() });
      } catch {
        /* Auswahl bleibt leer */
      }
    },
  };
});
