/**
 * Anrufe unter Freunden – wird von friends.mjs eingebunden (createCalls). Vertrag: docs/CALLS.md.
 *
 * Der Server vermittelt nur: Wer ruft wen an, klingeln, annehmen, auflegen – und reicht dann Ton
 * (Binär-Frames) und Haltung der Figur (Text-Frames cam/pose/mute) unverändert an den anderen weiter.
 * Nichts davon wird gespeichert oder protokolliert; alles hier lebt nur im Speicher.
 *
 * WebSocket nach RFC 6455 von Hand (der Server hat bewusst keine npm-Abhängigkeiten):
 *   - Frames vom Client müssen maskiert sein, RSV-Bits 0, keine Erweiterungen (kein permessage-deflate)
 *   - zerteilte Nachrichten (FIN = 0, Fortsetzungs-Frames) werden abgelehnt: Schluss mit Code 1003.
 *     Alle Nachrichten hier sind klein, kein Client muss sie zerteilen.
 *   - Text höchstens 512 Byte, Binär höchstens 1500 Byte, sonst Schluss mit Code 1009
 *
 * Schluss-Codes des Servers:
 *   1000 normal (nach „ended“ oder Auflegen)      1001 Server fährt herunter
 *   1002 Protokollfehler (unmaskiert, RSV, …)     1003 zerteilte Nachricht
 *   1007 Text ist kein UTF-8                      1008 viel zu viele Frames
 *   1009 Frame zu groß                            4401 nicht (rechtzeitig) angemeldet
 *   4408 angemeldet, aber kein Anruf begonnen     4429 zu viele Anruf-Verbindungen dieses Spielers
 */
import { createHash, randomBytes } from "node:crypto";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_TEXT_BYTES = 512;
const MAX_BINARY_BYTES = 1500;
/** Binär-Frames (Ton) und Text-Frames pro Sekunde und Verbindung; was darüber liegt, wird verworfen. */
const BINARY_PER_SECOND = 70;
const TEXT_PER_SECOND = 30;
/** Pings vom Client pro Sekunde und Verbindung; mehr werden nicht beantwortet (zählen aber für FLOOD). */
const PING_PER_SECOND = 5;
/** So viele verworfene Frames in einer Sekunde sind kein Versehen mehr: Verbindung zu. */
const FLOOD_PER_SECOND = 2_000;
/** Nur diese Nachrichten gehen im Anruf an den anderen weiter. */
const RELAYED = new Set(["cam", "pose", "mute"]);
/** Anruf-Verbindungen pro Spieler (eine telefoniert, der Rest sind Versuche von anderen Geräten). */
const MAX_USER_SOCKETS = 3;
/** Offene Tickets pro Spieler; beim nächsten fällt das älteste weg. */
const MAX_USER_TICKETS = 5;
const TICKET_TTL_MS = 30_000;
/** Kommt der andere nicht hinterher, fallen Ton und Haltung weg, statt sich im Speicher zu stauen. */
const SLOW_BYTES = 64 * 1024;
const STUCK_BYTES = 1024 * 1024;
const CALL_ID = /^[0-9a-f]{16}$/;

const OP_TEXT = 1;
const OP_BINARY = 2;
const OP_CLOSE = 8;
const OP_PING = 9;
const OP_PONG = 10;

const STATUS_TEXT = { 400: "Bad Request", 404: "Not Found", 426: "Upgrade Required", 429: "Too Many Requests", 503: "Service Unavailable" };

/** Lehnt eine Upgrade-Anfrage mit einer normalen HTTP-Antwort ab und schließt die Verbindung. */
export function refuseUpgrade(socket, status, message, extraHeaders = "") {
  const body = JSON.stringify({ error: message });
  socket.on("error", () => {});
  socket.end(
    `HTTP/1.1 ${status} ${STATUS_TEXT[status] ?? "Error"}\r\nConnection: close\r\nContent-Type: application/json; charset=utf-8\r\n` +
      `Content-Length: ${Buffer.byteLength(body)}\r\n${extraHeaders}\r\n${body}`,
  );
  setTimeout(() => socket.destroy(), 2_000).unref();
}

/** Ein Frame vom Server (nie maskiert). Nutzlast höchstens 65535 Byte – mehr schickt der Server nie. */
function frame(opcode, payload) {
  const length = payload.length;
  const head = length < 126 ? Buffer.from([0x80 | opcode, length]) : Buffer.from([0x80 | opcode, 126, length >> 8, length & 0xff]);
  return Buffer.concat([head, payload]);
}

const utf8 = new TextDecoder("utf-8", { fatal: true });

/**
 * @param {object} deps
 * @param {(name: string, fallback: number) => number} deps.env
 * @param {(token: string) => ({uuid: string, name: string} | null)} deps.authToken  Freunde-Token prüfen
 * @param {(a: string, b: string) => boolean} deps.areFriends
 * @param {(uuid: string) => string} deps.nameOf
 * @param {(uuid: string) => boolean} deps.isOnline
 * @param {(uuid: string) => boolean} deps.isCallable   online und mindestens eine Live-Verbindung mit calls=1
 * @param {(uuid: string, event: object) => void} deps.emitCall  SSE-Ereignis nur an Verbindungen mit calls=1
 * @param {(raw: unknown) => (string | null)} deps.parseUuid
 * @param {(ip: string) => ((() => void) | null)} deps.reserveSocket  Platz in MAX_STREAMS/MAX_STREAMS_PER_IP
 */
export function createCalls({ env, authToken, areFriends, nameOf, isOnline, isCallable, emitCall, parseUuid, reserveSocket }) {
  /** Ohne gültige Anmeldung nach dieser Zeit: Schluss (4401). */
  const AUTH_MS = env("FRIENDS_CALL_AUTH_MS", 5_000);
  /** Angemeldet, aber weder „call“ noch „answer“: Schluss (4408). */
  const IDLE_MS = env("FRIENDS_CALL_IDLE_MS", 60_000);
  /** So lange klingelt es. */
  const RING_MS = env("FRIENDS_CALL_RING_MS", 30_000);
  /** Längster Anruf. */
  const MAX_CALL_MS = env("FRIENDS_CALL_MAX_MS", 2 * 3_600_000);
  const PING_MS = env("FRIENDS_CALL_PING_MS", 20_000);
  /** Kommt so lange nichts vom Client (auch kein Pong), gilt er als weg. */
  const PONG_MS = env("FRIENDS_CALL_PONG_MS", 45_000);
  /** Anrufe pro Spieler und Minute (gezählt wird, was wirklich klingelt). */
  const CALLS_PER_MINUTE = env("FRIENDS_CALLS_PER_MINUTE", 6);

  /** Alle offenen Anruf-Verbindungen */
  const conns = new Set();
  /** uuid → Set seiner angemeldeten Anruf-Verbindungen */
  const byUser = new Map();
  /** callId → { id, state: "ringing"|"connected", callerUuid, calleeUuid, caller, callee, timer } */
  const calls = new Map();
  /** uuid → sein Anruf (als Anrufer oder Angerufener) – höchstens einer */
  const callOf = new Map();
  /** sha256(ticket) → { uuid, session, expires } */
  const tickets = new Map();
  /** uuid → Zeitpunkte seiner Anrufe in der letzten Minute */
  const dialed = new Map();

  const peerInfo = (uuid) => ({ uuid, name: nameOf(uuid) });
  const hashOf = (text) => createHash("sha256").update(text).digest("hex");

  // ---------------------------------------------------------------- Tickets

  /** Ticket für die Anmeldung am WebSocket, wenn das Token nicht ins Webview soll: 30 s, einmal benutzbar. */
  function createTicket(me) {
    const now = Date.now();
    const mine = [];
    for (const [hash, entry] of tickets) {
      if (entry.expires <= now) tickets.delete(hash);
      else if (entry.uuid === me.uuid) mine.push(hash);
    }
    // Map behält die Reihenfolge des Einfügens: die ältesten zuerst
    for (const hash of mine.slice(0, Math.max(0, mine.length - MAX_USER_TICKETS + 1))) tickets.delete(hash);
    const ticket = randomBytes(24).toString("base64url");
    tickets.set(hashOf(ticket), { uuid: me.uuid, session: me.session, expires: now + TICKET_TTL_MS });
    return ticket;
  }

  function redeemTicket(ticket) {
    const hash = hashOf(ticket);
    const entry = tickets.get(hash);
    if (!entry) return null;
    tickets.delete(hash);
    if (entry.expires <= Date.now()) return null;
    return { uuid: entry.uuid, name: nameOf(entry.uuid), session: entry.session };
  }

  /** Anmeldung widerrufen (Handy entfernt): ihre Tickets verfallen, ihre Anruf-Verbindungen gehen zu. */
  function endSession(session) {
    for (const [hash, entry] of tickets) if (entry.session === session) tickets.delete(hash);
    for (const conn of [...conns]) if (conn.me?.session === session) close(conn, 1008, "abgemeldet");
  }

  // ---------------------------------------------------------------- Verbindung

  function sendRaw(conn, buffer) {
    if (conn.closed || conn.socket.destroyed) return;
    // Holt der Client nichts ab, wächst sonst der Sendepuffer im Prozess ohne Grenze.
    if (conn.socket.writableLength > STUCK_BYTES) return conn.socket.destroy(); // → gone()
    conn.socket.write(buffer);
  }
  const sendJson = (conn, message) => sendRaw(conn, frame(OP_TEXT, Buffer.from(JSON.stringify(message))));

  /** Schließt sauber (Close-Frame), räumt aber noch nichts auf – das macht gone(), wenn der Socket zu ist. */
  function close(conn, code, reason = "") {
    if (conn.closed) return;
    const payload = Buffer.alloc(2 + Buffer.byteLength(reason));
    payload.writeUInt16BE(code, 0);
    payload.write(reason, 2);
    sendRaw(conn, frame(OP_CLOSE, payload));
    conn.closed = true;
    clearTimeout(conn.timer);
    conn.socket.end();
    // Antwortet der Client nicht mit FIN, bleibt der Socket sonst halb offen
    setTimeout(() => conn.socket.destroy(), 2_000).unref();
  }

  /** Die Verbindung ist weg oder legt auf: aus allen Listen nehmen und einen laufenden Anruf beenden. */
  function leave(conn, clean) {
    if (conn.left) return;
    conn.left = true;
    clearTimeout(conn.timer);
    if (conn.me) {
      const set = byUser.get(conn.me.uuid);
      set?.delete(conn);
      if (set?.size === 0) byUser.delete(conn.me.uuid);
    }
    const call = conn.call;
    if (call) {
      // Beim Klingeln hängt nur der Anrufer am Anruf: er hat aufgegeben.
      const reason = call.state === "ringing" ? "canceled" : clean ? "hangup" : "peer_lost";
      endCall(call, reason, conn);
    }
  }

  /** Socket ist zu (oder kaputt): alles freigeben. */
  function gone(conn) {
    if (!conns.delete(conn)) return;
    leave(conn, false);
    conn.closed = true;
    conn.release();
    conn.socket.destroy();
  }

  // ---------------------------------------------------------------- Anrufe

  /**
   * Beendet einen Anruf. Alle beteiligten Verbindungen außer `leaver` (der selbst aufgelegt hat oder weg ist)
   * bekommen „ended“ mit dem Grund, dann werden alle geschlossen. Hat es noch geklingelt, erfahren es die
   * Geräte des Angerufenen per SSE.
   */
  function endCall(call, reason, leaver = null) {
    if (!calls.delete(call.id)) return;
    clearTimeout(call.timer);
    if (callOf.get(call.callerUuid) === call) callOf.delete(call.callerUuid);
    if (callOf.get(call.calleeUuid) === call) callOf.delete(call.calleeUuid);
    if (call.state === "ringing") emitCall(call.calleeUuid, { type: "call", state: "ended", callId: call.id, reason });
    for (const conn of [call.caller, call.callee]) {
      if (!conn) continue;
      conn.call = null;
      if (conn !== leaver) sendJson(conn, { type: "state", state: "ended", callId: call.id, reason });
      close(conn, 1000);
    }
  }

  /** Antwort auf einen Anruf, der gar nicht erst zustande kommt. */
  function refuse(conn, reason) {
    sendJson(conn, { type: "state", state: "ended", reason });
    close(conn, 1000);
  }

  function dial(conn, message) {
    if (conn.call) return; // schon im Anruf: ignorieren
    const me = conn.me.uuid;
    const to = parseUuid(message.to);
    if (to === me) return refuse(conn, "self");
    if (!to || !areFriends(me, to)) return refuse(conn, "not_friends");
    if (!isOnline(to)) return refuse(conn, "offline");
    if (!isCallable(to)) return refuse(conn, "unavailable");
    if (callOf.has(me) || callOf.has(to)) return refuse(conn, "busy");
    const now = Date.now();
    const recent = (dialed.get(me) ?? []).filter((t) => now - t < 60_000);
    dialed.set(me, recent);
    if (recent.length >= CALLS_PER_MINUTE) return refuse(conn, "rate");
    recent.push(now);

    const call = { id: randomBytes(8).toString("hex"), state: "ringing", callerUuid: me, calleeUuid: to, caller: conn, callee: null, timer: null };
    calls.set(call.id, call);
    callOf.set(me, call);
    callOf.set(to, call);
    conn.call = call;
    clearTimeout(conn.timer);
    call.timer = setTimeout(() => endCall(call, "timeout"), RING_MS);
    call.timer.unref();
    sendJson(conn, { type: "state", state: "ringing", callId: call.id, peer: peerInfo(to) });
    emitCall(to, { type: "call", state: "ringing", callId: call.id, from: me, name: conn.me.name });
  }

  function answer(conn, message) {
    if (conn.call) return;
    const call = typeof message.callId === "string" ? calls.get(message.callId) : null;
    // Unbekannt, schon vorbei oder nicht für mich: der Anruf ist für diesen Client einfach weg.
    if (!call || call.calleeUuid !== conn.me.uuid || call.state !== "ringing") return refuse(conn, "canceled");
    clearTimeout(call.timer);
    clearTimeout(conn.timer);
    call.state = "connected";
    call.callee = conn;
    conn.call = call;
    call.timer = setTimeout(() => endCall(call, "limit"), MAX_CALL_MS);
    call.timer.unref();
    sendJson(call.caller, { type: "state", state: "connected", callId: call.id, peer: peerInfo(call.calleeUuid) });
    sendJson(conn, { type: "state", state: "connected", callId: call.id, peer: peerInfo(call.callerUuid) });
    // Die anderen Geräte hören auf zu klingeln (das annehmende bekommt es auch und ignoriert es).
    emitCall(call.calleeUuid, { type: "call", state: "ended", callId: call.id, reason: "answered" });
  }

  /** POST /v1/friends/call/decline: true, wenn es diesen klingelnden Anruf an mich gab. */
  function decline(me, callId) {
    const call = calls.get(callId);
    if (!call || call.calleeUuid !== me.uuid || call.state !== "ringing") return false;
    endCall(call, "declined");
    return true;
  }

  /** Zwei sind keine Freunde mehr: ein Anruf zwischen ihnen endet sofort. */
  function friendshipEnded(a, b) {
    const call = callOf.get(a);
    if (call && (call.callerUuid === b || call.calleeUuid === b)) endCall(call, "removed");
  }

  /** Klingelnde Anrufe an diesen Spieler – für ein Gerät, das sich gerade erst (wieder) verbunden hat. */
  function ringingFor(uuid) {
    const call = callOf.get(uuid);
    if (!call || call.state !== "ringing" || call.calleeUuid !== uuid) return null;
    return { type: "call", state: "ringing", callId: call.id, from: call.callerUuid, name: nameOf(call.callerUuid) };
  }

  /** Der andere im verbundenen Anruf, sonst null. */
  function peerOf(conn) {
    const call = conn.call;
    if (!call || call.state !== "connected") return null;
    return call.caller === conn ? call.callee : call.caller;
  }

  /** Reicht einen Frame an den anderen weiter; staut es sich dort, fällt er weg. */
  function relay(conn, opcode, payload) {
    const peer = peerOf(conn);
    if (!peer || peer.closed) return;
    const waiting = peer.socket.writableLength;
    if (waiting > STUCK_BYTES) return peer.socket.destroy(); // → gone() → peer_lost
    if (waiting > SLOW_BYTES) return;
    sendRaw(peer, frame(opcode, payload));
  }

  // ---------------------------------------------------------------- Nachrichten vom Client

  /** Zählt Frames pro Sekunde; false = dieser Frame ist zu viel. */
  function allowed(conn, kind, limit) {
    const now = Date.now();
    if (now - conn.windowStart >= 1_000) {
      conn.windowStart = now;
      conn.counts = { text: 0, binary: 0, ping: 0, dropped: 0 };
    }
    if (conn.counts[kind] < limit) {
      conn.counts[kind] += 1;
      return true;
    }
    conn.counts.dropped += 1;
    if (conn.counts.dropped > FLOOD_PER_SECOND) close(conn, 1008, "zu viele Frames");
    return false;
  }

  function authenticate(conn, message) {
    let me = null;
    if (typeof message.token === "string" && message.token.length <= 200) me = authToken(message.token);
    else if (typeof message.ticket === "string" && message.ticket.length <= 200) me = redeemTicket(message.ticket);
    if (!me) return close(conn, 4401, "nicht angemeldet");
    const set = byUser.get(me.uuid) ?? new Set();
    if (set.size >= MAX_USER_SOCKETS) return close(conn, 4429, "zu viele Verbindungen");
    set.add(conn);
    byUser.set(me.uuid, set);
    conn.me = me;
    conn.release.authenticated?.();
    clearTimeout(conn.timer);
    conn.timer = setTimeout(() => close(conn, 4408, "kein Anruf"), IDLE_MS);
    conn.timer.unref();
    sendJson(conn, { type: "ready", uuid: me.uuid, name: me.name });
  }

  function onText(conn, payload) {
    if (!allowed(conn, "text", TEXT_PER_SECOND)) return;
    let message;
    try {
      message = JSON.parse(utf8.decode(payload));
    } catch (e) {
      if (e instanceof TypeError) close(conn, 1007, "kein UTF-8");
      return; // kaputtes JSON: ignorieren
    }
    if (message === null || typeof message !== "object" || typeof message.type !== "string") return;
    if (!conn.me) {
      if (message.type === "auth") authenticate(conn, message);
      return;
    }
    if (RELAYED.has(message.type)) return relay(conn, OP_TEXT, payload);
    if (message.type === "call") return dial(conn, message);
    if (message.type === "answer") return answer(conn, message);
    if (message.type === "hangup") {
      leave(conn, true);
      return close(conn, 1000);
    }
    // alles andere: ignorieren (Erweiterbarkeit)
  }

  function onBinary(conn, payload) {
    if (!allowed(conn, "binary", BINARY_PER_SECOND)) return;
    relay(conn, OP_BINARY, payload);
  }

  /** Zerlegt, was vom Socket kommt, in Frames. Bei einem Protokollfehler ist die Verbindung danach zu. */
  function onData(conn, chunk) {
    if (conn.closed) return;
    conn.lastHeard = Date.now();
    let buffer = conn.buffer.length > 0 ? Buffer.concat([conn.buffer, chunk]) : chunk;
    conn.buffer = Buffer.alloc(0);
    for (;;) {
      if (conn.closed || conn.socket.destroyed) return;
      if (buffer.length < 2) break;
      const first = buffer[0];
      const second = buffer[1];
      const opcode = first & 0x0f;
      const fin = (first & 0x80) !== 0;
      if (first & 0x70) return close(conn, 1002, "RSV-Bits gesetzt");
      if (!(second & 0x80)) return close(conn, 1002, "Frames müssen maskiert sein");
      let length = second & 0x7f;
      let offset = 2;
      const control = opcode >= 8;
      if (control) {
        if (!fin || length > 125) return close(conn, 1002, "kaputter Steuer-Frame");
        if (opcode !== OP_CLOSE && opcode !== OP_PING && opcode !== OP_PONG) return close(conn, 1002, "unbekannter Frame");
      } else {
        if (opcode === 0 || !fin) return close(conn, 1003, "zerteilte Nachrichten werden nicht unterstützt");
        if (opcode !== OP_TEXT && opcode !== OP_BINARY) return close(conn, 1002, "unbekannter Frame");
        if (length === 127) return close(conn, 1009, "Frame zu groß");
        if (length === 126) {
          if (buffer.length < 4) break;
          length = buffer.readUInt16BE(2);
          offset = 4;
        }
        if (length > (opcode === OP_TEXT ? MAX_TEXT_BYTES : MAX_BINARY_BYTES)) return close(conn, 1009, "Frame zu groß");
      }
      if (buffer.length < offset + 4 + length) break;
      const mask = buffer.subarray(offset, offset + 4);
      const payload = Buffer.from(buffer.subarray(offset + 4, offset + 4 + length)); // Kopie: wird entmaskiert
      for (let i = 0; i < length; i++) payload[i] ^= mask[i & 3];
      buffer = buffer.subarray(offset + 4 + length);

      if (opcode === OP_TEXT) onText(conn, payload);
      else if (opcode === OP_BINARY) onBinary(conn, payload);
      else if (opcode === OP_PING) {
        if (allowed(conn, "ping", PING_PER_SECOND)) sendRaw(conn, frame(OP_PONG, payload));
      }
      else if (opcode === OP_CLOSE) {
        // Sauber aufgelegt. Den Close-Frame beantworten, dann ist Schluss.
        leave(conn, true);
        return close(conn, 1000);
      }
      // OP_PONG: nur lastHeard, oben schon gesetzt
    }
    // Höchstens ein unvollständiger Frame bleibt liegen (≤ 8 + 1500 Byte)
    conn.buffer = buffer.length > 0 ? Buffer.from(buffer) : buffer;
  }

  // ---------------------------------------------------------------- Upgrade

  /** GET /v1/friends/call mit „Upgrade: websocket“. `socket` gehört ab hier diesem Modul. */
  function upgrade(req, socket, head, ip) {
    const key = req.headers["sec-websocket-key"];
    if (
      req.method !== "GET" ||
      String(req.headers.upgrade ?? "").toLowerCase() !== "websocket" ||
      typeof key !== "string" ||
      !/^[A-Za-z0-9+/]{22}==$/.test(key)
    ) {
      return refuseUpgrade(socket, 400, "kein WebSocket-Handshake");
    }
    if (req.headers["sec-websocket-version"] !== "13") {
      return refuseUpgrade(socket, 426, "nur WebSocket-Version 13", "Sec-WebSocket-Version: 13\r\n");
    }
    const release = reserveSocket(ip);
    if (!release) return refuseUpgrade(socket, 503, "zu viele Verbindungen");

    const conn = {
      socket,
      release,
      me: null,
      call: null,
      closed: false,
      left: false,
      buffer: Buffer.alloc(0),
      lastHeard: Date.now(),
      windowStart: 0,
      counts: { text: 0, binary: 0, ping: 0, dropped: 0 },
      timer: null,
    };
    conns.add(conn);
    socket.setTimeout(0);
    socket.setNoDelay(true);
    socket.on("data", (chunk) => {
      try {
        onData(conn, chunk);
      } catch (e) {
        console.error("[salami-capes] Fehler im Anruf:", e?.message ?? e);
        socket.destroy();
      }
    });
    socket.on("error", () => gone(conn));
    socket.on("end", () => gone(conn));
    socket.on("close", () => gone(conn));
    const accept = createHash("sha1").update(key + WS_GUID).digest("base64");
    // Keine Erweiterungen und kein Unterprotokoll bestätigen, auch wenn der Client welche anbietet.
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    conn.timer = setTimeout(() => close(conn, 4401, "nicht angemeldet"), AUTH_MS);
    conn.timer.unref();
    if (head && head.length > 0) onData(conn, head);
  }

  // ---------------------------------------------------------------- Ping und Aufräumen

  const PING = frame(OP_PING, Buffer.alloc(0));
  setInterval(() => {
    const now = Date.now();
    for (const conn of conns) {
      if (now - conn.lastHeard > PONG_MS) conn.socket.destroy(); // → gone() → peer_lost / canceled
      else sendRaw(conn, PING);
    }
  }, PING_MS).unref();

  function sweep(now = Date.now()) {
    for (const [hash, entry] of tickets) if (entry.expires <= now) tickets.delete(hash);
    for (const [uuid, times] of dialed) if (!times.some((t) => now - t < 60_000)) dialed.delete(uuid);
  }

  /** Beim Beenden des Servers: alle Verbindungen schließen. */
  function closeAll() {
    for (const conn of conns) close(conn, 1001, "Server startet neu");
  }

  return { upgrade, createTicket, decline, friendshipEnded, ringingFor, endSession, sweep, closeAll, CALL_ID };
}
