// Tests für Anrufe unter Freunden (calls.mjs, Vertrag: docs/CALLS.md): `node --test server/capes/*test.mjs`
// Startet server.mjs wie friends.test.mjs mit einem Schein-Mojang und leeren Datenordnern. Der WebSocket-
// Client unten ist von Hand gebaut (RFC 6455), damit er auch kaputte Frames schicken kann.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";

const GRACE_MS = 400;
const PLAYERS = {
  Salamander: "0f1e2d3c4b5a69788796a5b4c3d2e1f0",
  Pepper_99: "11111111222233334444555555555555",
  Brotzeit: "22222222333344445555666666666666",
  Kaese: "33333333444455556666777777777777",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ Schein-Mojang

const joined = new Set();
const mojang = createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const name = url.searchParams.get("username");
  const serverId = url.searchParams.get("serverId");
  if (url.pathname === "/session/minecraft/hasJoined" && joined.has(`${name}|${serverId}`)) {
    joined.delete(`${name}|${serverId}`);
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ id: PLAYERS[name], name, properties: [] }));
  }
  res.writeHead(204);
  res.end();
});

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

async function freePort() {
  const probe = createServer();
  const port = await listen(probe);
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

let mojangPort;
const running = [];

/** Startet einen eigenen Server (eigener Datenordner) mit zusätzlichen Einstellungen. */
async function startServer(extraEnv = {}) {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const dataDir = mkdtempSync(join(tmpdir(), "salami-calls-test-"));
  const child = spawn(process.execPath, [fileURLToPath(new URL("./server.mjs", import.meta.url))], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      DATA_DIR: dataDir,
      ADMIN_TOKENS: "leo:test-admin-token-1234567890",
      MOJANG_SESSION_URL: `http://127.0.0.1:${mojangPort}`,
      RATE_PER_MINUTE: "1000",
      FRIENDS_RATE_PER_MINUTE: "10000",
      FRIENDS_OFFLINE_GRACE_MS: String(GRACE_MS),
      MAX_STREAMS_PER_IP: "200",
      FRIENDS_REQUEST_COOLDOWN_MS: "0",
      FRIENDS_CALLS_PER_MINUTE: "1000",
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  child.stdout.resume();
  const s = {
    base,
    port,
    async stop() {
      if (child.exitCode !== null) return;
      const exited = new Promise((resolve) => child.once("exit", resolve));
      child.kill("SIGTERM");
      await exited;
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
  running.push(s);
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${base}/health`)).ok) return s;
    } catch {}
    await sleep(50);
  }
  throw new Error("server did not start");
}

// ------------------------------------------------------------------ HTTP-Hilfen

async function call(s, method, path, body, token) {
  const response = await fetch(`${s.base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json() };
}

/** Angemeldeter Spieler mit Abkürzungen für die API. */
async function player(s, name) {
  const { body } = await call(s, "POST", "/v1/auth/challenge");
  joined.add(`${name}|${body.serverId}`);
  const res = await call(s, "POST", "/v1/friends/session", { name, serverId: body.serverId });
  assert.equal(res.status, 200);
  const p = {
    ...res.body,
    get: (path) => call(s, "GET", path, undefined, p.token),
    post: (path, body) => call(s, "POST", path, body, p.token),
    /** Live-Verbindung; query z. B. "?calls=1" */
    events: (query = "") => openEvents(s, p.token, query),
    /** Anruf-Verbindung, schon angemeldet */
    async ws(options) {
      const ws = await openWs(s, options);
      ws.send({ type: "auth", token: p.token });
      assert.deepEqual(await ws.next(ofType("ready")), { type: "ready", uuid: p.uuid, name: p.name });
      return ws;
    },
  };
  return p;
}

async function befriend(a, b) {
  assert.equal((await a.post("/v1/friends/request", { name: b.name })).status, 200);
  assert.equal((await b.post("/v1/friends/accept", { uuid: a.uuid })).status, 200);
}

/** Live-Verbindung: sammelt die Ereignisse, `next` wartet auf ein passendes. */
async function openEvents(s, token, query = "") {
  const controller = new AbortController();
  const response = await fetch(`${s.base}/v1/friends/events${query}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: controller.signal,
  });
  assert.equal(response.status, 200);
  const events = [];
  /** alles, was je ankam (next nimmt aus events heraus) */
  const all = [];
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        buffer += decoder.decode(value, { stream: true });
        let end;
        while ((end = buffer.indexOf("\n\n")) >= 0) {
          for (const line of buffer.slice(0, end).split("\n")) {
            if (line.startsWith("data: ")) {
              events.push(JSON.parse(line.slice(6)));
              all.push(events.at(-1));
            }
          }
          buffer = buffer.slice(end + 2);
        }
      }
    } catch {}
  })();
  const stream = {
    events,
    all,
    close: () => controller.abort(),
    async next(match, ms = 2_000) {
      for (const deadline = Date.now() + ms; Date.now() < deadline; ) {
        const index = events.findIndex(match);
        if (index >= 0) return events.splice(index, 1)[0];
        await sleep(10);
      }
      throw new Error(`kein passendes Live-Ereignis, da: ${JSON.stringify(events)}`);
    },
  };
  await stream.next(ofType("ready"));
  return stream;
}

const ofType = (type) => (e) => e.type === type;
const callEvent = (state) => (e) => e.type === "call" && e.state === state;
const state = (name) => (m) => m.type === "state" && m.state === name;

// ------------------------------------------------------------------ WebSocket-Testclient

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

/** Nur der Handshake: → { status, headers, body } bei Ablehnung oder { socket, head, headers } nach 101. */
function handshake(s, { path = "/v1/friends/call", headers = {}, key = randomBytes(16).toString("base64") } = {}) {
  return new Promise((resolve, reject) => {
    const req = request(`${s.base}${path}`, {
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Version": "13",
        ...(key === null ? {} : { "Sec-WebSocket-Key": key }),
        ...headers,
      },
    });
    req.on("upgrade", (res, socket, head) => resolve({ status: 101, headers: res.headers, socket, head, key }));
    req.on("response", (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

/**
 * Anruf-Verbindung. pong: false = antwortet nicht auf Pings (hängender Client).
 * messages: Text-Frames als JSON, texts: dieselben roh, binaries: Binär-Frames, closed: Promise → { code }.
 */
async function openWs(s, { pong = true, ...options } = {}) {
  const shake = await handshake(s, options);
  assert.equal(shake.status, 101, `Handshake abgelehnt: ${shake.status} ${shake.body}`);
  const { socket } = shake;
  const ws = { socket, messages: [], texts: [], binaries: [], pings: 0, pongs: [], closeCode: undefined };
  let done;
  ws.closed = new Promise((resolve) => (done = resolve));
  let buffer = shake.head ?? Buffer.alloc(0);
  const parse = () => {
    for (;;) {
      if (buffer.length < 2) return;
      const opcode = buffer[0] & 0x0f;
      assert.equal(buffer[1] & 0x80, 0, "der Server maskiert nie");
      let length = buffer[1] & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2);
        offset = 4;
      }
      assert.notEqual(length, 127);
      if (buffer.length < offset + length) return;
      const payload = Buffer.from(buffer.subarray(offset, offset + length));
      buffer = buffer.subarray(offset + length);
      if (opcode === 1) {
        ws.texts.push(payload.toString());
        ws.messages.push(JSON.parse(payload.toString()));
      } else if (opcode === 2) ws.binaries.push(payload);
      else if (opcode === 9) {
        ws.pings += 1;
        if (pong && !socket.destroyed) ws.frame(10, payload);
      } else if (opcode === 10) ws.pongs.push(payload);
      else if (opcode === 8) {
        ws.closeCode = payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
        ws.closeReason = payload.subarray(2).toString();
      }
    }
  };
  socket.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    parse();
  });
  socket.on("error", () => {});
  socket.on("end", () => socket.end());
  socket.on("close", () => done({ code: ws.closeCode ?? null, reason: ws.closeReason }));

  /** Ein Frame mit allen Freiheiten, auch den verbotenen. */
  ws.frame = (opcode, payload = Buffer.alloc(0), { fin = true, mask = true, rsv = 0, bigLength = false } = {}) => {
    const length = payload.length;
    const head = [(fin ? 0x80 : 0) | rsv | opcode];
    const maskBit = mask ? 0x80 : 0;
    if (bigLength) head.push(maskBit | 127, 0, 0, 0, 0, (length >>> 24) & 0xff, (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff);
    else if (length < 126) head.push(maskBit | length);
    else head.push(maskBit | 126, length >> 8, length & 0xff);
    let body = payload;
    let key = Buffer.alloc(0);
    if (mask) {
      key = randomBytes(4);
      body = Buffer.from(payload);
      for (let i = 0; i < body.length; i++) body[i] ^= key[i & 3];
    }
    socket.write(Buffer.concat([Buffer.from(head), key, body]));
  };
  ws.send = (message) => ws.frame(1, Buffer.from(typeof message === "string" ? message : JSON.stringify(message)));
  ws.sendBinary = (payload) => ws.frame(2, payload);
  ws.next = async (match, ms = 2_000) => {
    for (const deadline = Date.now() + ms; Date.now() < deadline; ) {
      const index = ws.messages.findIndex(match);
      if (index >= 0) {
        ws.texts.splice(index, 1);
        return ws.messages.splice(index, 1)[0];
      }
      await sleep(10);
    }
    throw new Error(`keine passende Nachricht, da: ${JSON.stringify(ws.messages)} (Schluss-Code ${ws.closeCode})`);
  };
  /** Wartet auf das Ende der Verbindung und gibt den Schluss-Code zurück. */
  ws.code = async (ms = 3_000) => {
    const result = await Promise.race([ws.closed, sleep(ms).then(() => "offen")]);
    assert.notEqual(result, "offen", "Verbindung ist noch offen");
    return result.code;
  };
  ws.destroy = () => socket.destroy();
  parse();
  return ws;
}

/** Baut einen verbundenen Anruf a → b. b braucht dafür eine Live-Verbindung mit calls=1 (bEvents). */
async function connect(a, b, bEvents, wsOptions = {}) {
  const caller = await a.ws(wsOptions.caller);
  caller.send({ type: "call", to: b.uuid });
  const ringing = await caller.next(state("ringing"));
  await bEvents.next((e) => callEvent("ringing")(e) && e.callId === ringing.callId);
  const callee = await b.ws(wsOptions.callee);
  callee.send({ type: "answer", callId: ringing.callId });
  await callee.next(state("connected"));
  await caller.next(state("connected"));
  await bEvents.next((e) => callEvent("ended")(e) && e.callId === ringing.callId);
  return { caller, callee, callId: ringing.callId };
}

// ------------------------------------------------------------------ Aufbau

/** Hauptserver mit den echten Zeiten (30 s klingeln, 2 h); kurze Zeiten bekommen eigene Server. */
let main;
let sal;
let pep;
let brot;
let kaese;
/** Peppers Live-Verbindung mit calls=1 (bleibt für alle Tests offen) */
let pepLive;
/** Peppers zweite Live-Verbindung OHNE calls=1 – ein alter Client */
let pepOld;
/** Salamanders alte Live-Verbindung ohne calls=1 */
let salOld;

before(async () => {
  mojangPort = await listen(mojang);
  main = await startServer();
  sal = await player(main, "Salamander");
  pep = await player(main, "Pepper_99");
  brot = await player(main, "Brotzeit");
  kaese = await player(main, "Kaese");
  await befriend(sal, pep);
  await befriend(sal, brot);
  await befriend(pep, brot);
});

after(async () => {
  for (const s of running) await s.stop();
  mojang.close();
});

// ------------------------------------------------------------------ Tests

test("callable: nur mit calls=1 anrufbar, presence trägt es an alle Live-Verbindungen", async () => {
  salOld = await sal.events();
  const salNew = await sal.events("?client=launcher&calls=1");
  pepOld = await pep.events();
  assert.equal((await salOld.next((e) => e.type === "presence" && e.uuid === pep.uuid)).callable, false);
  const first = await salNew.next((e) => e.type === "presence" && e.uuid === pep.uuid);
  assert.equal(first.callable, false, "online, aber ohne calls=1 nicht anrufbar");
  let friend = (await sal.get("/v1/friends")).body.friends.find((f) => f.uuid === pep.uuid);
  assert.equal(friend.online, true);
  assert.equal(friend.callable, false);

  pepLive = await pep.events("?calls=1");
  const expected = { type: "presence", uuid: pep.uuid, name: "Pepper_99", online: true, status: "game", callable: true };
  assert.deepEqual(await salNew.next((e) => e.type === "presence" && e.uuid === pep.uuid), expected);
  // auch die Verbindung ohne calls=1 erfährt es: wer selbst keine Anrufe annimmt, darf trotzdem anrufen
  assert.deepEqual(await salOld.next((e) => e.type === "presence" && e.uuid === pep.uuid), expected);
  friend = (await sal.get("/v1/friends")).body.friends.find((f) => f.uuid === pep.uuid);
  assert.equal(friend.callable, true);
  assert.equal((await sal.get("/v1/friends")).body.friends.find((f) => f.uuid === brot.uuid).callable, false, "offline");

  // Geht die calls=1-Verbindung zu, ist er wieder nicht anrufbar (online bleibt er über die alte).
  pepLive.close();
  assert.equal((await salNew.next((e) => e.type === "presence" && e.uuid === pep.uuid)).callable, false);
  assert.equal((await salOld.next((e) => e.type === "presence" && e.uuid === pep.uuid)).callable, false);
  pepLive = await pep.events("?calls=1");
  assert.equal((await salNew.next((e) => e.type === "presence" && e.uuid === pep.uuid)).callable, true);
  assert.equal((await salOld.next((e) => e.type === "presence" && e.uuid === pep.uuid)).callable, true);

  await sleep(100);
  // „call“-Ereignisse gibt es dagegen nur für calls=1
  for (const e of salOld.all) assert.notEqual(e.type, "call");
  salNew.close();
});

test("Handshake: nur /v1/friends/call, Schlüssel und Version 13 nötig", async () => {
  const good = await handshake(main);
  assert.equal(good.status, 101);
  assert.equal(good.headers["sec-websocket-accept"], createHash("sha1").update(good.key + WS_GUID).digest("base64"));
  assert.equal(good.headers["sec-websocket-extensions"], undefined);
  good.socket.destroy();

  const offered = await handshake(main, { headers: { "Sec-WebSocket-Extensions": "permessage-deflate" } });
  assert.equal(offered.headers["sec-websocket-extensions"], undefined, "Erweiterungen werden nie bestätigt");
  offered.socket.destroy();

  assert.equal((await handshake(main, { path: "/v1/friends/events" })).status, 404);
  assert.equal((await handshake(main, { path: "/v1/capes/events" })).status, 404);
  assert.equal((await handshake(main, { key: null })).status, 400);
  assert.equal((await handshake(main, { key: "zu-kurz" })).status, 400);
  const old = await handshake(main, { headers: { "Sec-WebSocket-Version": "8" } });
  assert.equal(old.status, 426);
  assert.equal(old.headers["sec-websocket-version"], "13");
  // Ohne Upgrade ist es eine normale Anfrage: den Pfad gibt es dann nicht
  assert.equal((await call(main, "GET", "/v1/friends/call")).status, 404);
  assert.equal((await sal.get("/v1/friends/call")).status, 404);
});

test("Anmeldung: falsches Token oder Ticket → 4401, Ticket gilt genau einmal", async () => {
  const wrong = await openWs(main);
  wrong.send({ type: "auth", token: "falsch" });
  assert.equal(await wrong.code(), 4401);

  assert.equal((await call(main, "POST", "/v1/friends/call/ticket")).status, 401);
  const { status, body } = await sal.post("/v1/friends/call/ticket");
  assert.equal(status, 200);
  assert.match(body.ticket, /^[A-Za-z0-9_-]{20,}$/);
  const first = await openWs(main);
  first.send({ type: "auth", ticket: body.ticket });
  assert.deepEqual(await first.next(ofType("ready")), { type: "ready", uuid: sal.uuid, name: "Salamander" });
  const second = await openWs(main);
  second.send({ type: "auth", ticket: body.ticket });
  assert.equal(await second.code(), 4401, "zweites Mal: ungültig");
  first.send({ type: "hangup" });
  assert.equal(await first.code(), 1000);

  // Vor der Anmeldung zählt nichts außer auth
  const early = await openWs(main);
  early.send({ type: "call", to: pep.uuid });
  early.sendBinary(Buffer.from([1, 0, 0, 9]));
  early.send("kein json");
  await sleep(150);
  assert.deepEqual(early.messages, []);
  assert.equal(pepLive.events.filter(ofType("call")).length, 0);
  early.destroy();
});

test("ganzer Ablauf: klingeln, annehmen, Ton und Haltung, auflegen", async () => {
  const pepSecond = await pep.events("?client=launcher&calls=1");
  const caller = await openWs(main);
  caller.send({ type: "auth", ticket: (await sal.post("/v1/friends/call/ticket")).body.ticket });
  await caller.next(ofType("ready"));
  caller.send({ type: "call", to: pep.uuid.toUpperCase() });
  const ringing = await caller.next(ofType("state"));
  assert.match(ringing.callId, /^[0-9a-f]{16}$/);
  assert.deepEqual(ringing, { type: "state", state: "ringing", callId: ringing.callId, peer: { uuid: pep.uuid, name: "Pepper_99" } });
  const callId = ringing.callId;

  const expected = { type: "call", state: "ringing", callId, from: sal.uuid, name: "Salamander" };
  assert.deepEqual(await pepLive.next(ofType("call")), expected);
  assert.deepEqual(await pepSecond.next(ofType("call")), expected);

  // Ton vor dem Annehmen geht nirgends hin
  caller.sendBinary(Buffer.from([1, 0, 0, 1, 2, 3]));

  const callee = await pep.ws();
  callee.send({ type: "answer", callId });
  assert.deepEqual(await callee.next(ofType("state")), {
    type: "state",
    state: "connected",
    callId,
    peer: { uuid: sal.uuid, name: "Salamander" },
  });
  assert.deepEqual(await caller.next(ofType("state")), {
    type: "state",
    state: "connected",
    callId,
    peer: { uuid: pep.uuid, name: "Pepper_99" },
  });
  const answered = { type: "call", state: "ended", callId, reason: "answered" };
  assert.deepEqual(await pepLive.next(ofType("call")), answered);
  assert.deepEqual(await pepSecond.next(ofType("call")), answered);
  assert.deepEqual(callee.binaries, [], "nichts von vor dem Annehmen");

  // Ton: Byte für Byte unverändert, in beide Richtungen, auch die größten Frames
  const frames = [
    Buffer.from([1]),
    Buffer.from([1, 0xff, 0xff]),
    Buffer.concat([Buffer.from([1, 0, 7]), randomBytes(122)]),
    Buffer.concat([Buffer.from([1, 0, 8]), randomBytes(123)]),
    Buffer.concat([Buffer.from([1, 0, 9]), randomBytes(300)]),
    randomBytes(1500),
    Buffer.alloc(0),
  ];
  for (const f of frames) caller.sendBinary(f);
  for (const f of [...frames].reverse()) callee.sendBinary(f);
  await sleep(200);
  assert.equal(callee.binaries.length, frames.length);
  frames.forEach((f, i) => assert.ok(f.equals(callee.binaries[i]), `Frame ${i} unverändert`));
  [...frames].reverse().forEach((f, i) => assert.ok(f.equals(caller.binaries[i]), `Rückweg ${i} unverändert`));

  // Kamera, Haltung, Stumm: wörtlich weitergereicht, ohne inhaltliche Prüfung
  const texts = [
    '{"type":"cam","on":true}',
    '{"type":"pose","yaw":12.5,"pitch":-3,"body":270,"swing":0.5,"sneak":true,"walk":1,"level":0.25,"emote":"wave"}',
    '{"type":"pose","yaw":99999,"extra":"ä€"}',
    '{ "type" : "mute" , "on" : true }',
  ];
  for (const t of texts) caller.send(t);
  // Das alles geht nicht weiter: unbekannt, Steuernachrichten, kaputt
  caller.send({ type: "tanz", wild: true });
  caller.send({ type: "auth", token: sal.token });
  caller.send({ type: "state", state: "ended", reason: "hangup" });
  caller.send({ type: "call", to: brot.uuid });
  caller.send("{kaputt");
  caller.send("[1,2]");
  caller.send("null");
  caller.send({ type: "cam", on: false });
  await callee.next((m) => m.type === "cam" && m.on === false);
  assert.deepEqual(callee.texts, texts.slice(0, 4));
  assert.deepEqual(caller.messages, [], "der Absender bekommt nichts zurück");

  // Ping vom Client → Pong mit derselben Nutzlast
  caller.frame(9, Buffer.from("hallo"));
  await sleep(100);
  assert.deepEqual(caller.pongs.map(String), ["hallo"]);

  // Im Anruf sind beide besetzt
  const third = await brot.ws();
  third.send({ type: "call", to: pep.uuid });
  assert.deepEqual(await third.next(ofType("state")), { type: "state", state: "ended", reason: "busy" });
  assert.equal(await third.code(), 1000);

  callee.send({ type: "hangup" });
  assert.deepEqual(await caller.next(ofType("state")), { type: "state", state: "ended", callId, reason: "hangup" });
  assert.equal(await caller.code(), 1000);
  assert.equal(await callee.code(), 1000);
  assert.deepEqual(callee.messages.filter(ofType("state")), [], "wer auflegt, bekommt kein ended");
  await sleep(100);
  assert.deepEqual(pepLive.events.filter(ofType("call")), [], "nach dem Annehmen kein weiteres SSE-Ereignis");
  pepSecond.close();

  // Alte Clients (ohne calls=1) haben von alledem nichts gesehen
  for (const old of [pepOld, salOld]) assert.deepEqual(old.all.filter(ofType("call")), []);
});

test("Gründe ohne Klingeln: self, not_friends, offline, unavailable, busy", async () => {
  const ended = async (from, to) => {
    const ws = await from.ws();
    ws.send({ type: "call", to });
    const message = await ws.next(ofType("state"));
    assert.equal(await ws.code(), 1000);
    return message;
  };
  const reason = (r) => ({ type: "state", state: "ended", reason: r });
  assert.deepEqual(await ended(sal, sal.uuid), reason("self"));
  assert.deepEqual(await ended(sal, kaese.uuid), reason("not_friends"));
  assert.deepEqual(await ended(kaese, pep.uuid), reason("not_friends"));
  assert.deepEqual(await ended(sal, "quatsch"), reason("not_friends"));
  assert.deepEqual(await ended(sal, undefined), reason("not_friends"));
  assert.deepEqual(await ended(sal, brot.uuid), reason("offline"));

  const brotOld = await brot.events("?client=launcher");
  assert.deepEqual(await ended(sal, brot.uuid), reason("unavailable"));
  assert.deepEqual(await ended(pep, sal.uuid), reason("unavailable"), "Salamander hat nur die alte Verbindung");
  assert.deepEqual(brotOld.all.filter(ofType("call")), []);
  brotOld.close();

  // besetzt: es klingelt schon bei Pepper
  const first = await sal.ws();
  first.send({ type: "call", to: pep.uuid });
  const { callId } = await first.next(state("ringing"));
  await pepLive.next(callEvent("ringing"));
  const brotLive = await brot.events("?calls=1");
  assert.deepEqual(await ended(brot, pep.uuid), reason("busy"), "Angerufener klingelt schon");
  assert.deepEqual(await ended(brot, sal.uuid), reason("unavailable"));
  assert.deepEqual(await ended(sal, brot.uuid), reason("busy"), "der Anrufer ruft selbst schon an");
  assert.deepEqual(await ended(pep, brot.uuid), reason("busy"), "bei wem es klingelt, der ruft nicht an");
  // ein zweites „call“ auf derselben Verbindung ändert nichts
  first.send({ type: "call", to: brot.uuid });
  await sleep(100);
  assert.deepEqual(first.messages, []);
  assert.deepEqual(brotLive.all.filter(ofType("call")), []);
  brotLive.close();

  // auflegen beim Klingeln: canceled
  first.send({ type: "hangup" });
  assert.deepEqual(await pepLive.next(ofType("call")), { type: "call", state: "ended", callId, reason: "canceled" });
  assert.equal(await first.code(), 1000);
  assert.deepEqual(first.messages, []);
});

test("ablehnen: declined an den Anrufer und an alle Geräte des Angerufenen", async () => {
  const caller = await sal.ws();
  caller.send({ type: "call", to: pep.uuid });
  const { callId } = await caller.next(state("ringing"));
  await pepLive.next(callEvent("ringing"));

  assert.equal((await call(main, "POST", "/v1/friends/call/decline", { callId })).status, 401);
  assert.equal((await pep.post("/v1/friends/call/decline", {})).status, 400);
  assert.equal((await pep.post("/v1/friends/call/decline", { callId: "xyz" })).status, 400);
  // Fremde und der Anrufer selbst können nicht ablehnen (die Antwort verrät nichts)
  assert.deepEqual(await brot.post("/v1/friends/call/decline", { callId }), { status: 200, body: { ok: true } });
  assert.deepEqual(await sal.post("/v1/friends/call/decline", { callId }), { status: 200, body: { ok: true } });
  await sleep(100);
  assert.deepEqual(caller.messages, []);

  assert.deepEqual(await pep.post("/v1/friends/call/decline", { callId }), { status: 200, body: { ok: true } });
  assert.deepEqual(await caller.next(ofType("state")), { type: "state", state: "ended", callId, reason: "declined" });
  assert.equal(await caller.code(), 1000);
  assert.deepEqual(await pepLive.next(ofType("call")), { type: "call", state: "ended", callId, reason: "declined" });
  // nochmal ablehnen (zweites Gerät): einfach ok
  assert.deepEqual(await pep.post("/v1/friends/call/decline", { callId }), { status: 200, body: { ok: true } });

  // Annehmen geht jetzt nicht mehr, auch nicht mit erfundener oder fremder callId
  for (const id of [callId, "0123456789abcdef", 42]) {
    const late = await pep.ws();
    late.send({ type: "answer", callId: id });
    assert.deepEqual(await late.next(ofType("state")), { type: "state", state: "ended", reason: "canceled" });
    assert.equal(await late.code(), 1000);
  }
});

test("annehmen darf nur der Angerufene; neu verbundenes Gerät erfährt vom Klingeln", async () => {
  const caller = await sal.ws();
  caller.send({ type: "call", to: pep.uuid });
  const { callId } = await caller.next(state("ringing"));
  await pepLive.next(callEvent("ringing"));
  for (const other of [brot, sal]) {
    const ws = await other.ws();
    ws.send({ type: "answer", callId });
    assert.equal((await ws.next(ofType("state"))).reason, "canceled");
  }
  const late = await pep.events("?calls=1");
  assert.deepEqual(await late.next(ofType("call")), { type: "call", state: "ringing", callId, from: sal.uuid, name: "Salamander" });
  const lateOld = await pep.events();
  await sleep(100);
  assert.deepEqual(lateOld.all.filter(ofType("call")), []);
  late.close();
  lateOld.close();

  // Anrufer verschwindet ohne Abschied: auch das ist „canceled“
  caller.destroy();
  assert.deepEqual(await pepLive.next(ofType("call")), { type: "call", state: "ended", callId, reason: "canceled" });
});

test("Ende: Close-Frame = hangup, abgerissene Verbindung = peer_lost", async () => {
  let pair = await connect(sal, pep, pepLive);
  pair.caller.frame(8, Buffer.from([0x03, 0xe8]));
  assert.deepEqual(await pair.callee.next(ofType("state")), { type: "state", state: "ended", callId: pair.callId, reason: "hangup" });
  assert.equal(await pair.callee.code(), 1000);
  assert.equal(await pair.caller.code(), 1000, "Close-Frame wird beantwortet");

  pair = await connect(sal, pep, pepLive);
  pair.callee.destroy();
  assert.deepEqual(await pair.caller.next(ofType("state")), { type: "state", state: "ended", callId: pair.callId, reason: "peer_lost" });
  assert.equal(await pair.caller.code(), 1000);

  // danach sind beide wieder frei
  pair = await connect(pep, sal, await sal.events("?calls=1"));
  pair.caller.send({ type: "hangup" });
  assert.equal((await pair.callee.next(ofType("state"))).reason, "hangup");
});

test("Freundschaft beendet: der Anruf endet mit removed (verbunden und beim Klingeln)", async () => {
  const pair = await connect(sal, pep, pepLive);
  assert.equal((await pep.post("/v1/friends/remove", { uuid: sal.uuid })).status, 200);
  for (const ws of [pair.caller, pair.callee]) {
    assert.deepEqual(await ws.next(ofType("state")), { type: "state", state: "ended", callId: pair.callId, reason: "removed" });
    assert.equal(await ws.code(), 1000);
  }
  // Ton von einem der beiden kommt nirgends mehr an (Verbindungen sind zu); neu anrufen geht nicht
  const again = await sal.ws();
  again.send({ type: "call", to: pep.uuid });
  assert.equal((await again.next(ofType("state"))).reason, "not_friends");

  await befriend(sal, pep);
  const caller = await sal.ws();
  caller.send({ type: "call", to: pep.uuid });
  const { callId } = await caller.next(state("ringing"));
  await pepLive.next(callEvent("ringing"));
  // eine andere Freundschaft zu beenden stört den Anruf nicht
  assert.equal((await sal.post("/v1/friends/remove", { uuid: brot.uuid })).status, 200);
  await sleep(100);
  assert.deepEqual(caller.messages, []);
  assert.equal((await sal.post("/v1/friends/remove", { uuid: pep.uuid })).status, 200);
  assert.deepEqual(await caller.next(ofType("state")), { type: "state", state: "ended", callId, reason: "removed" });
  assert.deepEqual(await pepLive.next(ofType("call")), { type: "call", state: "ended", callId, reason: "removed" });
  await befriend(sal, pep);
  await befriend(sal, brot);
});

test("Frames: unmaskiert, zerteilt, RSV und zu groß werden abgelehnt", async () => {
  const broken = async (send, wsOptions) => {
    const ws = await sal.ws(wsOptions);
    send(ws);
    return ws.code();
  };
  assert.equal(await broken((ws) => ws.frame(1, Buffer.from('{"type":"hangup"}'), { mask: false })), 1002, "unmaskiert");
  assert.equal(await broken((ws) => ws.frame(2, Buffer.from([1, 0, 0]), { mask: false })), 1002, "unmaskiert binär");
  assert.equal(await broken((ws) => ws.frame(1, Buffer.from('{"type":'), { fin: false })), 1003, "zerteilt");
  assert.equal(await broken((ws) => ws.frame(0, Buffer.from('"hangup"}'))), 1003, "Fortsetzung");
  assert.equal(await broken((ws) => ws.frame(1, Buffer.from("{}"), { rsv: 0x40 })), 1002, "RSV1 (Kompression)");
  assert.equal(await broken((ws) => ws.frame(3, Buffer.from("x"))), 1002, "unbekannter Opcode");
  assert.equal(await broken((ws) => ws.frame(9, Buffer.alloc(126))), 1002, "Ping zu groß");
  assert.equal(await broken((ws) => ws.frame(9, Buffer.alloc(2), { fin: false })), 1002, "zerteilter Ping");
  assert.equal(await broken((ws) => ws.frame(1, Buffer.from(JSON.stringify({ type: "x", pad: "a".repeat(513) })))), 1009, "Text > 512");
  assert.equal(await broken((ws) => ws.frame(2, Buffer.alloc(1501))), 1009, "Binär > 1500");
  assert.equal(await broken((ws) => ws.frame(2, Buffer.alloc(10), { bigLength: true })), 1009, "64-Bit-Länge");
  assert.equal(await broken((ws) => ws.frame(1, Buffer.from([0xff, 0xfe, 0xfd]))), 1007, "kein UTF-8");

  // genau an der Grenze ist erlaubt
  const ws = await sal.ws();
  ws.frame(1, Buffer.from(JSON.stringify({ type: "x", pad: "a".repeat(512 - 21) })));
  ws.frame(2, Buffer.alloc(1500));
  // ein Frame darf auch Byte für Byte ankommen
  const raw = Buffer.from('{"type":"call","to":"quatsch"}');
  const key = Buffer.from([1, 2, 3, 4]);
  const bytes = Buffer.concat([Buffer.from([0x81, 0x80 | raw.length]), key, raw.map((b, i) => b ^ key[i & 3])]);
  for (const byte of bytes) {
    ws.socket.write(Buffer.from([byte]));
    await sleep(1);
  }
  assert.deepEqual(await ws.next(ofType("state")), { type: "state", state: "ended", reason: "not_friends" });
  assert.equal(await ws.code(), 1000);

  // Ein kaputter Frame mitten im Anruf: der andere erfährt es als peer_lost bzw. hangup-loses Ende
  const pair = await connect(sal, pep, pepLive);
  pair.caller.frame(2, Buffer.from([1, 0, 0]), { mask: false });
  assert.equal(await pair.caller.code(), 1002);
  assert.equal((await pair.callee.next(ofType("state"))).reason, "peer_lost");
});

test("Raten: höchstens 70 Binär- und 30 Text-Frames pro Sekunde, der Rest fällt weg", async () => {
  const pair = await connect(sal, pep, pepLive);
  await sleep(1_050); // neues Sekundenfenster, damit auth/call nicht mitzählen
  for (let i = 0; i < 400; i++) pair.caller.sendBinary(Buffer.from([1, i >> 8, i & 0xff, 7]));
  for (let i = 0; i < 200; i++) pair.caller.send({ type: "pose", yaw: i });
  await sleep(300);
  // Der Schwall kann über eine Fenstergrenze laufen: dann höchstens zwei Fenster voll
  const binaries = pair.callee.binaries.length;
  const poses = pair.callee.messages.filter(ofType("pose")).length;
  assert.ok(binaries >= 70 && binaries <= 140, `${binaries} Binär-Frames`);
  assert.ok(poses >= 30 && poses <= 60, `${poses} Text-Frames`);
  // die ersten kommen in der Reihenfolge an
  assert.deepEqual([...pair.callee.binaries[0]], [1, 0, 0, 7]);
  assert.deepEqual([...pair.callee.binaries[69]], [1, 0, 69, 7]);
  // nach einer Sekunde geht es weiter, die Verbindung ist nicht zu
  await sleep(1_050);
  pair.callee.binaries.length = 0;
  pair.caller.sendBinary(Buffer.from([1, 9, 9]));
  await sleep(100);
  assert.equal(pair.callee.binaries.length, 1);
  // die Gegenrichtung hat ihr eigenes Kontingent
  pair.callee.sendBinary(Buffer.from([1, 0, 1]));
  await sleep(100);
  assert.equal(pair.caller.binaries.length, 1);
  pair.caller.send({ type: "hangup" });
  await pair.callee.code();
});

test("Pings vom Client: höchstens 5 Pongs pro Sekunde, ein Ping-Schwall schließt mit 1008", async () => {
  const ws = await sal.ws();
  await sleep(1_050); // neues Sekundenfenster
  for (let i = 0; i < 50; i++) ws.frame(9, Buffer.from([i]));
  await sleep(300);
  assert.ok(ws.pongs.length >= 5 && ws.pongs.length <= 10, `${ws.pongs.length} Pongs`);
  assert.deepEqual([...ws.pongs[0]], [0]);
  // nach einer Sekunde wird wieder geantwortet
  await sleep(1_050);
  ws.pongs.length = 0;
  ws.frame(9, Buffer.from([7]));
  await sleep(100);
  assert.equal(ws.pongs.length, 1);
  // ein Schwall weit über der Grenze ist kein Versehen mehr
  for (let i = 0; i < 2_100; i++) ws.frame(9, Buffer.alloc(125));
  assert.equal(await ws.code(), 1008);
});

test("Verbindungen pro Spieler: die vierte Anruf-Verbindung wird geschlossen (4429)", async () => {
  const open = [await kaese.ws(), await kaese.ws(), await kaese.ws()];
  const fourth = await openWs(main);
  fourth.send({ type: "auth", token: kaese.token });
  assert.equal(await fourth.code(), 4429);
  open[0].send({ type: "hangup" });
  await open[0].code();
  const again = await kaese.ws();
  for (const ws of [...open, again]) ws.destroy();
});

test("Zeiten: Anmeldung 4401, Klingeln timeout, 6 Anrufe pro Minute (rate)", async () => {
  const s = await startServer({ FRIENDS_CALL_AUTH_MS: "300", FRIENDS_CALL_RING_MS: "400", FRIENDS_CALL_IDLE_MS: "600", FRIENDS_CALLS_PER_MINUTE: "" });
  const a = await player(s, "Salamander");
  const b = await player(s, "Pepper_99");
  await befriend(a, b);
  const live = await b.events("?calls=1");

  // keine Anmeldung: nach AUTH_MS ist Schluss – auch wenn anderes geschickt wird
  const silent = await openWs(s);
  const chatty = await openWs(s);
  chatty.send({ type: "call", to: b.uuid });
  const started = Date.now();
  assert.equal(await silent.code(), 4401);
  assert.equal(await chatty.code(), 4401);
  assert.ok(Date.now() - started >= 250, "nicht sofort");

  // angemeldet, aber kein Anruf: 4408
  const idle = await a.ws();
  assert.equal(await idle.code(), 4408);

  // 1. Anruf: niemand nimmt ab
  const caller = await a.ws();
  caller.send({ type: "call", to: b.uuid });
  const { callId } = await caller.next(state("ringing"));
  await live.next(callEvent("ringing"));
  const rang = Date.now();
  assert.deepEqual(await caller.next(ofType("state")), { type: "state", state: "ended", callId, reason: "timeout" });
  assert.ok(Date.now() - rang >= 300);
  assert.equal(await caller.code(), 1000);
  assert.deepEqual(await live.next(ofType("call")), { type: "call", state: "ended", callId, reason: "timeout" });
  // danach annehmen: zu spät
  const late = await b.ws();
  late.send({ type: "answer", callId });
  assert.equal((await late.next(ofType("state"))).reason, "canceled");

  // Anrufe 2 bis 6 klingeln, der 7. nicht mehr
  for (let i = 2; i <= 6; i++) {
    const ws = await a.ws();
    ws.send({ type: "call", to: b.uuid });
    await ws.next(state("ringing"));
    ws.send({ type: "hangup" });
    await ws.code();
    await live.next(callEvent("ended"));
  }
  live.events.length = 0;
  const seventh = await a.ws();
  seventh.send({ type: "call", to: b.uuid });
  assert.deepEqual(await seventh.next(ofType("state")), { type: "state", state: "ended", reason: "rate" });
  assert.equal(await seventh.code(), 1000);
  await sleep(100);
  assert.deepEqual(live.events.filter(ofType("call")), [], "es klingelt nicht");
  // der andere hat sein eigenes Kontingent – dafür braucht a eine calls=1-Verbindung
  const aLive = await a.events("?calls=1");
  const back = await b.ws();
  back.send({ type: "call", to: a.uuid });
  await back.next(state("ringing"));
  back.destroy();
  aLive.close();
  live.close();
  await s.stop();
});

test("Zeiten: 2-h-Limit (limit), Ping alle 20 s, stummer Client gilt als weg (peer_lost)", async () => {
  const s = await startServer({ FRIENDS_CALL_MAX_MS: "1200", FRIENDS_CALL_PING_MS: "100", FRIENDS_CALL_PONG_MS: "350" });
  const a = await player(s, "Salamander");
  const b = await player(s, "Pepper_99");
  await befriend(a, b);
  const live = await b.events("?calls=1");

  // beide antworten auf Pings: der Anruf hält, bis das Limit kommt
  let pair = await connect(a, b, live);
  const started = Date.now();
  for (const ws of [pair.caller, pair.callee]) {
    assert.deepEqual(await ws.next(ofType("state"), 3_000), { type: "state", state: "ended", callId: pair.callId, reason: "limit" });
    assert.equal(await ws.code(), 1000);
  }
  assert.ok(Date.now() - started >= 1_000, "nicht vor dem Limit");
  assert.ok(pair.caller.pings >= 5, `${pair.caller.pings} Pings bekommen`);

  // der Angerufene antwortet nicht mehr auf Pings und schickt nichts
  pair = await connect(a, b, live, { callee: { pong: false } });
  const since = Date.now();
  assert.deepEqual(await pair.caller.next(ofType("state")), { type: "state", state: "ended", callId: pair.callId, reason: "peer_lost" });
  const took = Date.now() - since;
  assert.ok(took >= 200 && took < 1_000, `nach ${took} ms`);
  await pair.callee.code();

  // dasselbe beim Klingeln: stummer Anrufer → canceled
  const caller = await a.ws({ pong: false });
  caller.send({ type: "call", to: b.uuid });
  const { callId } = await caller.next(state("ringing"));
  await live.next(callEvent("ringing"));
  assert.deepEqual(await live.next(ofType("call")), { type: "call", state: "ended", callId, reason: "canceled" });
  live.close();
  await s.stop();
});

test("Verbindungen pro IP: Anrufe und Live-Verbindungen zählen zusammen", async () => {
  const s = await startServer({ MAX_STREAMS_PER_IP: "3" });
  const a = await player(s, "Salamander");
  const live = await a.events("?calls=1");
  const one = await openWs(s);
  const two = await openWs(s);
  const refused = await handshake(s);
  assert.equal(refused.status, 503);
  assert.deepEqual(JSON.parse(refused.body), { error: "zu viele Verbindungen" });
  const sse = await fetch(`${s.base}/v1/friends/events`, { headers: { Authorization: `Bearer ${a.token}` } });
  assert.equal(sse.status, 503);
  await sse.body.cancel();
  // ein Platz wird frei, sobald eine Verbindung zu ist
  one.destroy();
  await sleep(100);
  const three = await openWs(s);
  assert.equal((await handshake(s)).status, 503);
  two.destroy();
  three.destroy();
  live.close();
  await s.stop();
});

test("Verbindungen insgesamt und Anfragen pro Minute gelten auch für den WebSocket", async () => {
  const s = await startServer({ MAX_STREAMS: "2", FRIENDS_RATE_PER_MINUTE: "6" });
  const one = await openWs(s);
  const two = await openWs(s);
  assert.equal((await handshake(s)).status, 503);
  one.destroy();
  two.destroy();
  await sleep(100);
  for (let i = 0; i < 3; i++) (await openWs(s)).destroy();
  assert.equal((await handshake(s)).status, 429);
  await s.stop();
});

test("Server-Ende: offene Anrufe werden mit 1001 geschlossen", async () => {
  const s = await startServer();
  const a = await player(s, "Salamander");
  const ws = await a.ws();
  const stopping = s.stop();
  assert.equal(await ws.code(), 1001);
  await stopping;
});
