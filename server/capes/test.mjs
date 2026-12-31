// Tests für den Cape-Server: `node --test server/capes/test.mjs`
// Startet server.mjs mit einem Schein-Mojang (hasJoined) und einem leeren Datenordner.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import zlib from "node:zlib";
import { parseBelt, parseBeltCatalog } from "./belts.mjs";
import { parseBuddy, parseBuddyCatalog } from "./buddies.mjs";
import { berlinMidnight, bundleSteps, parseBundle, parseBundleCatalog, publishBundles } from "./bundles.mjs";
import { parseShopCatalog, publishShop } from "./shop.mjs";
import { CatalogError } from "./catalog.mjs";
import { parseCatalog as parseEmoteCatalog, parseEmote } from "./emotes.mjs";
import { parseHat, parseHatCatalog } from "./hats.mjs";
import { parseOfficialCatalog } from "./official.mjs";
import { capeId, decodeCape, encodeRgba } from "./png.mjs";
import { parseShield, parseShieldCatalog } from "./shields.mjs";
import { parseWings, parseWingsCatalog } from "./wings.mjs";

const ADMIN = "test-admin-token-1234567890";
const APP_TOKEN = "test-app-token-1234567890";
const PLAYERS = {
  Salamander: "0f1e2d3c4b5a69788796a5b4c3d2e1f0",
  Pepper_99: "11111111222233334444555555555555",
  Brotzeit: "22222222333344445555666666666666",
};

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

let base;
let child;
const dataDir = mkdtempSync(join(tmpdir(), "salami-capes-test-"));
/** Kopie des Emote-Katalogs, damit die Tests ihn ändern können, ohne die echte Datei anzufassen. */
const emotesFile = join(dataDir, "emotes-test.json");
copyFileSync(fileURLToPath(new URL("./emotes.json", import.meta.url)), emotesFile);
/**
 * Hüte und Buddys: was Belohnungen braucht aus dem Repo (für die Bundles), dazu eigene freie Stücke – welche freien
 * es wirklich gibt, ändert sich zu oft, um die Tests daran zu hängen.
 */
const repoCatalog = (name) => JSON.parse(readFileSync(fileURLToPath(new URL(`./${name}.json`, import.meta.url)), "utf8"))[name];
const testParts = [{ color: "#96181e", at: [0, -8, 0], boxes: [[-4.5, -1, -4.5, 9, 2, 9]] }];
const TEST_BUDDY = { id: "test_buddy", names: { en_us: "Test buddy", de_de: "Test-Kumpel" }, bob: 0.5, sway: 10, parts: testParts };
const hatsFile = join(dataDir, "hats-test.json");
writeFileSync(
  hatsFile,
  JSON.stringify({
    hats: [
      { id: "test_cap", names: { en_us: "Test cap", de_de: "Testmütze" }, parts: testParts },
      { id: "test_ring", names: { en_us: "Test ring", de_de: "Testring" }, glow: true, bob: 0.4, parts: testParts },
      { ...TEST_BUDDY, anchor: "shoulder" },
      ...repoCatalog("hats").filter((hat) => hat.reward),
    ],
  }),
);
const buddiesFile = join(dataDir, "buddies-test.json");
writeFileSync(buddiesFile, JSON.stringify({ buddies: [TEST_BUDDY, ...repoCatalog("buddies").filter((buddy) => buddy.reward)] }));
/** Gürtel und Flügel beginnen leer. */
const beltsFile = join(dataDir, "belts-test.json");
writeFileSync(beltsFile, JSON.stringify({ belts: [] }));
const wingsFile = join(dataDir, "wings-test.json");
writeFileSync(wingsFile, JSON.stringify({ wings: [] }));
/** Bundles: die aus dem Repo (Japan mit festen Tagen, die echten verschieben sich), dazu eins ohne Ende. */
const bundlesFile = join(dataDir, "bundles-test.json");
writeFileSync(
  bundlesFile,
  JSON.stringify({
    bundles: [
      ...repoCatalog("bundles").map((b) => (b.id === "japan" ? { ...b, from: "2026-12-25", to: "2027-01-07", claimUntil: "2027-01-14" } : b)),
      {
        id: "immer", names: { en_us: "Always" }, texts: { en_us: "Stays" }, colors: ["#000000", "#ffffff"], from: "2026-12-23", always: true,
        items: [{ type: "wings", id: "papier", minutes: 60 }],
      },
    ],
  }),
);
/** Ebenso die Schilde (Bilder im Ordner shields daneben) und die offiziellen Capes (Ordner official-capes). */
const shieldsFile = join(dataDir, "shields.json");
const shieldsDir = join(dataDir, "shields");
mkdirSync(shieldsDir);
writeFileSync(shieldsFile, JSON.stringify({ shields: [] }));
const officialFile = join(dataDir, "official-capes.json");
const officialDir = join(dataDir, "official-capes");
mkdirSync(officialDir);
writeFileSync(officialFile, JSON.stringify({ capes: [] }));

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

async function freePort() {
  const probe = createServer();
  const port = await listen(probe);
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function startServer(port, mojangPort) {
  child = spawn(process.execPath, [fileURLToPath(new URL("./server.mjs", import.meta.url))], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      DATA_DIR: dataDir,
      ADMIN_TOKENS: `leo:${ADMIN}`,
      APP_SUBMIT_TOKEN: APP_TOKEN,
      ARENA_TOKEN: APP_TOKEN + "-arena",
      DISGUISE_MS: "1500",
      MOJANG_SESSION_URL: `http://127.0.0.1:${mojangPort}`,
      RATE_PER_MINUTE: "1000",
      LOOKUP_RATE_PER_MINUTE: "1000",
      UPLOADS_PER_DAY: "3",
      REPORTS_TO_HIDE: "2",
      EMOTES_FILE: emotesFile,
      HATS_FILE: hatsFile,
      BUDDIES_FILE: buddiesFile,
      BELTS_FILE: beltsFile,
      WINGS_FILE: wingsFile,
      BUNDLES_FILE: bundlesFile,
      SHIELDS_FILE: shieldsFile,
      OFFICIAL_CAPES_FILE: officialFile,
      CATALOG_RELOAD_MS: "100",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  child.stdout.resume();
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${base}/health`)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("server did not start");
}

async function stopServer() {
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.kill("SIGTERM");
  await exited;
}

let serverPort;
let mojangPort;
before(async () => {
  mojangPort = await listen(mojang);
  serverPort = await freePort();
  base = `http://127.0.0.1:${serverPort}`;
  await startServer(serverPort, mojangPort);
});

after(async () => {
  await stopServer();
  mojang.close();
  rmSync(dataDir, { recursive: true, force: true });
});

// ------------------------------------------------------------------ Hilfen

async function call(method, path, body, headers = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const type = response.headers.get("content-type") ?? "";
  return { status: response.status, body: type.includes("json") ? await response.json() : Buffer.from(await response.arrayBuffer()) };
}

const admin = (method, path, body) => call(method, path, body, { Authorization: `Bearer ${ADMIN}` });

/** Wie salami-core: Challenge holen, bei „Mojang“ anmelden, Cape setzen. */
async function setCape(name, cape, { join = true, hat, belt, wings, shield, minime, buddy, hats, belts, buddies } = {}) {
  const { body } = await call("POST", "/v1/auth/challenge");
  if (join) joined.add(`${name}|${body.serverId}`);
  return call("PUT", "/v1/capes/me", {
    name,
    serverId: body.serverId,
    cape,
    ...(hat !== undefined ? { hat } : {}),
    ...(belt !== undefined ? { belt } : {}),
    ...(wings !== undefined ? { wings } : {}),
    ...(shield !== undefined ? { shield } : {}),
    ...(minime !== undefined ? { minime } : {}),
    ...(buddy !== undefined ? { buddy } : {}),
    ...(hats !== undefined ? { hats } : {}),
    ...(belts !== undefined ? { belts } : {}),
    ...(buddies !== undefined ? { buddies } : {}),
  });
}

/** Wie der Launcher: Challenge holen, bei „Mojang“ anmelden, Cape zur Prüfung einreichen. */
async function submitCape(name, png, { join = true } = {}) {
  const { body } = await call("POST", "/v1/auth/challenge");
  if (join) joined.add(`${name}|${body.serverId}`);
  return call("POST", "/v1/capes/submit", { name, serverId: body.serverId, png });
}

const uuidOf = (name) =>
  PLAYERS[name].replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");

/** Live-Verbindung wie salami-core: sammelt die Ereignisse, `next` wartet auf ein passendes. */
async function openEvents() {
  const controller = new AbortController();
  const response = await fetch(`${base}/v1/capes/events`, { signal: controller.signal });
  const events = [];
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
            if (line.startsWith("data: ")) events.push(JSON.parse(line.slice(6)));
          }
          buffer = buffer.slice(end + 2);
        }
      }
    } catch {}
  })();
  return {
    response,
    events,
    close: () => controller.abort(),
    async next(match, ms = 2_000) {
      for (const deadline = Date.now() + ms; Date.now() < deadline; ) {
        const index = events.findIndex(match);
        if (index >= 0) return events.splice(index, 1)[0];
        await new Promise((r) => setTimeout(r, 20));
      }
      throw new Error("kein passendes Live-Ereignis");
    },
  };
}

function capePixels(width, seed) {
  const height = width / 2;
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = (i * 7 + seed) & 0xff;
    rgba[i * 4 + 1] = (i * 13 + seed * 3) & 0xff;
    rgba[i * 4 + 2] = (i * 29) & 0xff;
    rgba[i * 4 + 3] = i % 5 === 0 ? 0 : 255;
  }
  return { width, height, rgba };
}

/** PNG mit beliebigem Filter je Zeile und Farbtyp 2 oder 6 – prüft das Rückgängigmachen der Filter. */
function filteredPng(width, height, pixels, channels) {
  const stride = width * channels;
  const rows = [];
  for (let y = 0; y < height; y++) {
    const filter = y % 5;
    const row = Buffer.alloc(stride + 1);
    row[0] = filter;
    for (let x = 0; x < stride; x++) {
      const cur = pixels[y * stride + x];
      const a = x >= channels ? pixels[y * stride + x - channels] : 0;
      const b = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const c = x >= channels && y > 0 ? pixels[(y - 1) * stride + x - channels] : 0;
      const p = a + b - c;
      const pr = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      const predict = [0, a, b, (a + b) >> 1, pr][filter];
      row[x + 1] = (cur - predict) & 0xff;
    }
    rows.push(row);
  }
  const png = encodeRgba(width, height, Buffer.alloc(width * height * 4));
  // IHDR/IEND aus encodeRgba wiederverwenden, Farbtyp und IDAT ersetzen
  const ihdr = Buffer.from(png.subarray(8, 8 + 25));
  ihdr[8 + 9] = channels === 4 ? 6 : 2;
  const crcData = ihdr.subarray(4, 21);
  ihdr.writeUInt32BE(crc(crcData), 21);
  const data = zlib.deflateSync(Buffer.concat(rows));
  const idat = Buffer.alloc(12 + data.length);
  idat.writeUInt32BE(data.length, 0);
  idat.write("IDAT", 4, "latin1");
  data.copy(idat, 8);
  idat.writeUInt32BE(crc(Buffer.concat([Buffer.from("IDAT"), data])), 8 + data.length);
  return Buffer.concat([png.subarray(0, 8), ihdr, idat, png.subarray(png.length - 12)]);
}

function crc(buf) {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

// ------------------------------------------------------------------ Tests

test("png: dekodiert alle Filter und RGB/RGBA gleich", () => {
  const { width, height, rgba } = capePixels(64, 1);
  const rgb = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) rgba.copy(rgb, i * 3, i * 4, i * 4 + 3);
  const fromRgba = decodeCape(filteredPng(width, height, rgba, 4));
  assert.deepEqual(fromRgba.rgba, rgba);
  const fromRgb = decodeCape(filteredPng(width, height, rgb, 3));
  assert.equal(fromRgb.rgba[3], 255);
  assert.deepEqual(fromRgb.rgba.subarray(4, 7), rgba.subarray(4, 7));
  // Neu kodiert: gleiche Pixel → gleiche ID
  const again = decodeCape(encodeRgba(width, height, rgba));
  assert.equal(capeId(again.width, again.height, again.rgba), capeId(width, height, rgba));
});

test("png: lehnt Nicht-Capes und Müll ab", () => {
  assert.throws(() => decodeCape(Buffer.from("kein bild")), /keine PNG/);
  assert.throws(() => decodeCape(encodeRgba(64, 64, Buffer.alloc(64 * 64 * 4))), /kein Cape-Format/);
  assert.throws(() => decodeCape(encodeRgba(100, 50, Buffer.alloc(100 * 50 * 4))), /kein Cape-Format/);
  const broken = Buffer.from(encodeRgba(64, 32, Buffer.alloc(64 * 32 * 4)));
  broken[40] ^= 0xff;
  assert.throws(() => decodeCape(broken));
});

test("Anmeldung: ohne Mojang-Join und mit verbrauchter serverId abgelehnt", async () => {
  assert.equal((await setCape("Salamander", { builtin: "neon" }, { join: false })).status, 401);
  const { body } = await call("POST", "/v1/auth/challenge");
  // Präfix, das kein echter Minecraft-Server-Hash hat: nur so etwas unterschreiben die Clients bei Mojang
  assert.match(body.serverId, /^salami-[0-9a-f]{32}$/);
  joined.add(`Salamander|${body.serverId}`);
  assert.equal((await call("PUT", "/v1/capes/me", { name: "Salamander", serverId: body.serverId, cape: null })).status, 200);
  joined.add(`Salamander|${body.serverId}`);
  assert.equal((await call("PUT", "/v1/capes/me", { name: "Salamander", serverId: body.serverId, cape: null })).status, 401);
  assert.equal((await call("PUT", "/v1/capes/me", { name: "Salamander", serverId: "frei-erfunden", cape: null })).status, 401);
});

test("mitgelieferte Capes sind sofort für alle sichtbar", async () => {
  const res = await setCape("Salamander", { builtin: "prism" });
  assert.deepEqual(res.body, { status: "approved", builtin: "prism" });
  const lookup = await call("POST", "/v1/capes/lookup", { uuids: [uuidOf("Salamander"), uuidOf("Pepper_99"), "kaputt"] });
  assert.deepEqual(lookup.body.capes, { [uuidOf("Salamander")]: { builtin: "prism" } });
  assert.equal((await setCape("Salamander", { builtin: "gibtsnicht" })).status, 400);
  // die animierten Capes sind genauso mitgeliefert
  for (const builtin of ["neon", "prism"]) {
    assert.deepEqual((await setCape("Salamander", { builtin })).body, { status: "approved", builtin });
  }
  // entfernte Capes: ältere Clients schicken sie noch, getragen wird Neon
  for (const builtin of ["salami", "aurora", "magma", "galaxy", "sakura", "storm", "dragon", "pepperoni", "board", "winter"]) {
    assert.deepEqual((await setCape("Salamander", { builtin })).body, { status: "approved", builtin: "neon" });
  }
  assert.deepEqual((await call("POST", "/v1/capes/lookup", { uuids: [uuidOf("Salamander")] })).body.capes, {
    [uuidOf("Salamander")]: { builtin: "neon" },
  });
  await setCape("Salamander", { builtin: "prism" });
});

test("eigenes Cape: erst nach Freigabe sichtbar", async () => {
  const pixels = capePixels(128, 2);
  const png = encodeRgba(pixels.width, pixels.height, pixels.rgba).toString("base64");
  const id = capeId(pixels.width, pixels.height, pixels.rgba);

  const res = await setCape("Pepper_99", { png });
  assert.deepEqual(res.body, { status: "pending", id });
  assert.deepEqual((await call("POST", "/v1/capes/lookup", { uuids: [uuidOf("Pepper_99")] })).body.capes, {});
  assert.equal((await call("GET", `/v1/capes/img/${id}.png`)).status, 404);
  assert.deepEqual((await call("POST", "/v1/capes/status", { ids: [id] })).body.status, { [id]: { status: "pending" } });

  // Admin-Bereich nur mit Schlüssel
  assert.equal((await call("GET", "/v1/admin/capes")).status, 401);
  assert.equal((await call("GET", "/v1/admin/capes", undefined, { Authorization: "Bearer falsch" })).status, 401);
  assert.equal((await call("GET", `/v1/admin/img/${id}.png`)).status, 401);
  const list = await admin("GET", "/v1/admin/capes?status=pending");
  assert.equal(list.body.counts.pending, 1);
  assert.equal(list.body.capes[0].id, id);
  assert.equal(list.body.capes[0].submittedName, "Pepper_99");
  assert.deepEqual(list.body.capes[0].users, [{ uuid: uuidOf("Pepper_99"), name: "Pepper_99" }]);
  assert.equal((await admin("GET", `/v1/admin/img/${id}.png`)).status, 200);

  // Freigeben
  assert.equal((await admin("POST", `/v1/admin/capes/${id}/approve`)).body.status, "approved");
  assert.deepEqual((await call("POST", "/v1/capes/lookup", { uuids: [uuidOf("Pepper_99")] })).body.capes, {
    [uuidOf("Pepper_99")]: { id },
  });
  const image = await call("GET", `/v1/capes/img/${id}.png`);
  assert.equal(image.status, 200);
  const served = decodeCape(image.body);
  assert.equal(capeId(served.width, served.height, served.rgba), id);

  // Dasselbe Bild von jemand anderem: sofort freigegeben, keine zweite Prüfung
  assert.deepEqual((await setCape("Salamander", { png })).body, { status: "approved", id });

  // Sperren mit Grund
  await admin("POST", `/v1/admin/capes/${id}/reject`, { reason: "Bitte ohne Werbung" });
  assert.deepEqual((await call("POST", "/v1/capes/lookup", { uuids: [uuidOf("Pepper_99")] })).body.capes, {});
  assert.deepEqual((await call("POST", "/v1/capes/status", { ids: [id] })).body.status[id], {
    status: "rejected",
    reason: "Bitte ohne Werbung",
  });
  assert.deepEqual((await setCape("Pepper_99", { png })).body, { status: "rejected", id, reason: "Bitte ohne Werbung" });
});

test("ungeprüfte Capes, die keiner mehr trägt, verschwinden aus der Warteschlange", async () => {
  const pixels = capePixels(64, 9);
  const png = encodeRgba(pixels.width, pixels.height, pixels.rgba).toString("base64");
  const before = (await admin("GET", "/v1/admin/capes?status=pending")).body.counts.pending;
  await setCape("Salamander", { png });
  assert.equal((await admin("GET", "/v1/admin/capes?status=pending")).body.counts.pending, before + 1);
  await setCape("Salamander", { builtin: "prism" });
  assert.equal((await admin("GET", "/v1/admin/capes?status=pending")).body.counts.pending, before);
  await setCape("Salamander", null);
  assert.deepEqual((await call("POST", "/v1/capes/lookup", { uuids: [uuidOf("Salamander")] })).body.capes, {});
});

test("Live: Cape-Wechsel und Freigaben kommen sofort an", async () => {
  const live = await openEvents();
  try {
    assert.equal(live.response.status, 200);
    assert.match(live.response.headers.get("content-type"), /text\/event-stream/);
    assert.equal(live.response.headers.get("x-accel-buffering"), "no");
    const uuid = uuidOf("Pepper_99");
    const mine = (e) => e.uuid === uuid;

    await setCape("Pepper_99", { builtin: "prism" });
    assert.deepEqual(await live.next(mine), { uuid, cape: { builtin: "prism" } });

    // eigenes Bild: bis zur Prüfung sehen andere kein Cape …
    const pixels = capePixels(64, 40);
    const id = capeId(64, 32, pixels.rgba);
    await setCape("Pepper_99", { png: encodeRgba(64, 32, pixels.rgba).toString("base64") });
    assert.deepEqual(await live.next(mine), { uuid, cape: null });
    // … und nach der Freigabe sofort das Bild
    await admin("POST", `/v1/admin/capes/${id}/approve`);
    assert.deepEqual(await live.next(mine), { uuid, cape: { id } });

    await setCape("Pepper_99", null);
    assert.deepEqual(await live.next(mine), { uuid, cape: null });
    // nichts geändert → keine Meldung
    await setCape("Pepper_99", null);
    await assert.rejects(live.next(mine, 300));
  } finally {
    live.close();
  }
});

test("kaputte Bilder und Upload-Limit", async () => {
  assert.equal((await setCape("Salamander", { png: Buffer.from("kein bild").toString("base64") })).status, 422);
  const square = encodeRgba(64, 64, Buffer.alloc(64 * 64 * 4)).toString("base64");
  assert.equal((await setCape("Salamander", { png: square })).status, 422);
  // UPLOADS_PER_DAY=3 im Test; Salamander hat schon eins eingereicht
  for (let seed = 20; seed < 22; seed++) {
    const p = capePixels(64, seed);
    assert.equal((await setCape("Salamander", { png: encodeRgba(64, 32, p.rgba).toString("base64") })).status, 200);
  }
  const p = capePixels(64, 30);
  assert.equal((await setCape("Salamander", { png: encodeRgba(64, 32, p.rgba).toString("base64") })).status, 429);
});

test("Launcher: Einreichen ändert das getragene Cape nicht und bleibt in der Warteschlange", async () => {
  await setCape("Pepper_99", { builtin: "prism" });
  const pixels = capePixels(64, 50);
  const png = encodeRgba(64, 32, pixels.rgba).toString("base64");
  const id = capeId(64, 32, pixels.rgba);

  assert.equal((await submitCape("Pepper_99", png, { join: false })).status, 401);
  assert.equal((await submitCape("Pepper_99", undefined)).status, 400);
  assert.equal((await submitCape("Pepper_99", Buffer.from("kein bild").toString("base64"))).status, 422);

  assert.deepEqual((await submitCape("Pepper_99", png)).body, { status: "pending", id });
  // getragen wird weiter das Brett
  assert.deepEqual((await call("POST", "/v1/capes/lookup", { uuids: [uuidOf("Pepper_99")] })).body.capes, {
    [uuidOf("Pepper_99")]: { builtin: "prism" },
  });
  const listed = (await admin("GET", "/v1/admin/capes?status=pending")).body.capes.find((c) => c.id === id);
  assert.equal(listed.submittedName, "Pepper_99");
  assert.equal(listed.viaLauncher, true);
  assert.deepEqual(listed.users, []);

  // Anziehen und wieder ablegen: eingereichte Capes fliegen nicht aus der Warteschlange
  await setCape("Pepper_99", { png });
  await setCape("Pepper_99", { builtin: "neon" });
  assert.deepEqual((await call("POST", "/v1/capes/status", { ids: [id] })).body.status, { [id]: { status: "pending" } });

  // nochmal einreichen: dasselbe Cape, kein zweiter Eintrag
  const before = (await admin("GET", "/v1/admin/capes?status=pending")).body.counts.pending;
  assert.deepEqual((await submitCape("Pepper_99", png)).body, { status: "pending", id });
  assert.equal((await admin("GET", "/v1/admin/capes?status=pending")).body.counts.pending, before);

  // nach der Prüfung liefert Einreichen den Status samt Grund
  await admin("POST", `/v1/admin/capes/${id}/reject`, { reason: "zu bunt" });
  assert.deepEqual((await submitCape("Pepper_99", png)).body, { status: "rejected", id, reason: "zu bunt" });
});

test("Galerie: nur freigegebene Capes, ohne Namen, jeder kann sie tragen", async () => {
  const pixels = capePixels(64, 60);
  const png = encodeRgba(64, 32, pixels.rgba).toString("base64");
  const id = capeId(64, 32, pixels.rgba);
  const gallery = async () => (await call("GET", "/v1/capes/gallery")).body.capes;
  const listed = async () => (await gallery()).find((c) => c.id === id);

  assert.deepEqual((await submitCape("Brotzeit", png)).body, { status: "pending", id });
  assert.equal(await listed(), undefined);

  await admin("POST", `/v1/admin/capes/${id}/approve`);
  const entry = await listed();
  assert.deepEqual(Object.keys(entry).sort(), ["approvedAt", "id", "wearers"]);
  assert.equal(entry.wearers, 0);
  assert.equal((await gallery())[0].id, id, "neueste Freigabe zuerst");
  assert.ok((await gallery()).every((c) => c.id !== capeId(128, 64, capePixels(128, 2).rgba)), "gesperrte fehlen");

  // Wie der Launcher: Bild aus der Galerie laden und selbst tragen – sofort für alle sichtbar,
  // ohne neue Prüfung und ohne das Tageslimit (Salamander hat es schon ausgeschöpft)
  const image = await call("GET", `/v1/capes/img/${id}.png`);
  assert.equal(image.status, 200);
  assert.deepEqual((await setCape("Salamander", { png: image.body.toString("base64") })).body, { status: "approved", id });
  assert.deepEqual((await call("POST", "/v1/capes/lookup", { uuids: [uuidOf("Salamander")] })).body.capes, {
    [uuidOf("Salamander")]: { id },
  });
  assert.equal((await listed()).wearers, 1);

  // wieder gesperrt → nicht mehr in der Galerie
  await admin("POST", `/v1/admin/capes/${id}/reject`, { reason: "doch nicht" });
  assert.equal(await listed(), undefined);
});

test("Melden: eine Meldung pro Spieler, ab REPORTS_TO_HIDE sofort versteckt, Admin entscheidet", async () => {
  const pixels = capePixels(64, 70);
  const png = encodeRgba(64, 32, pixels.rgba).toString("base64");
  const id = capeId(64, 32, pixels.rgba);
  /** Wie der Launcher: Challenge holen, bei „Mojang“ anmelden, melden. */
  const report = async (name, body, { join = true } = {}) => {
    const { body: challenge } = await call("POST", "/v1/auth/challenge");
    if (join) joined.add(`${name}|${challenge.serverId}`);
    return call("POST", "/v1/capes/report", { name, serverId: challenge.serverId, ...body });
  };
  const inGallery = async () => (await call("GET", "/v1/capes/gallery")).body.capes.find((c) => c.id === id);
  const adminEntry = async (tab) => (await admin("GET", `/v1/admin/capes?status=${tab}`)).body.capes.find((c) => c.id === id);

  // ungeprüft (für andere ohnehin unsichtbar): nicht meldbar
  await submitCape("Brotzeit", png);
  assert.equal((await report("Salamander", { id, reason: "logo" })).status, 404);

  await admin("POST", `/v1/admin/capes/${id}/approve`);
  const approvedAt = (await inGallery()).approvedAt;
  await setCape("Brotzeit", { png });

  // Eingaben und Anmeldung
  assert.equal((await report("Salamander", { id, reason: "weil" })).status, 400);
  assert.equal((await report("Salamander", { id: "kaputt", reason: "logo" })).status, 400);
  assert.equal((await report("Salamander", { id, reason: "logo" }, { join: false })).status, 401);

  // erste Meldung: bleibt sichtbar, steht unter „Gemeldet“; doppelt melden zählt nicht
  assert.deepEqual((await report("Salamander", { id, reason: "logo", note: "  Nike-Logo  " })).body, { status: "reported" });
  assert.deepEqual((await report("Salamander", { id, reason: "hate" })).body, { status: "already_reported" });
  assert.ok(await inGallery());
  const reported = await admin("GET", "/v1/admin/capes?status=reported");
  assert.equal(reported.body.counts.reported, 1);
  const entry = reported.body.capes.find((c) => c.id === id);
  assert.equal(entry.status, "approved");
  assert.deepEqual(
    entry.reports.map((r) => [r.name, r.reason, r.note]),
    [["Salamander", "logo", "Nike-Logo"]],
  );

  // zweite Meldung eines anderen Spielers (REPORTS_TO_HIDE=2 im Test): sofort für alle weg
  const live = await openEvents();
  try {
    assert.deepEqual((await report("Pepper_99", { id, reason: "logo" })).body, { status: "reported" });
    const brotzeit = uuidOf("Brotzeit");
    assert.deepEqual(await live.next((e) => e.uuid === brotzeit), { uuid: brotzeit, cape: null });
  } finally {
    live.close();
  }
  assert.equal(await inGallery(), undefined);
  assert.equal((await call("GET", `/v1/capes/img/${id}.png`)).status, 404);
  assert.deepEqual((await call("POST", "/v1/capes/status", { ids: [id] })).body.status, { [id]: { status: "pending" } });
  // wartet auf einen Admin, auch wenn es keiner mehr trägt
  await setCape("Brotzeit", { builtin: "neon" });
  assert.ok((await adminEntry("pending")).hiddenByReports);

  // Admin behält es: Meldungen erledigt, wieder sichtbar, alter Platz in der Galerie
  await admin("POST", `/v1/admin/capes/${id}/approve`);
  assert.equal((await inGallery()).approvedAt, approvedAt);
  assert.equal((await admin("GET", "/v1/admin/capes?status=reported")).body.counts.reported, 0);

  // wieder meldbar; nach dem Sperren nicht mehr, und die Meldungen sind erledigt
  assert.deepEqual((await report("Salamander", { id, reason: "other" })).body, { status: "reported" });
  await admin("POST", `/v1/admin/capes/${id}/reject`, { reason: "fremdes Logo" });
  assert.equal((await report("Pepper_99", { id, reason: "other" })).status, 404);
  assert.equal((await adminEntry("rejected")).reports, undefined);
  assert.equal((await admin("GET", "/v1/admin/capes?status=bogus")).status, 400);
});

test("Hüte: der Hut wird mit dem Cape geteilt, auch ohne Cape", async () => {
  const live = await openEvents();
  try {
    const uuid = uuidOf("Brotzeit");
    const mine = (e) => e.uuid === uuid;
    const lookup = async () => (await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid];

    // Cape und Mütze zusammen
    assert.equal((await setCape("Brotzeit", { builtin: "prism" }, { hat: "test_cap" })).status, 200);
    assert.deepEqual(await lookup(), { builtin: "prism", hat: "test_cap" });
    assert.deepEqual(await live.next(mine), { uuid, cape: { builtin: "prism", hat: "test_cap" } });

    // nur die Mütze, kein Cape: der Spieler bleibt gespeichert
    await setCape("Brotzeit", null, { hat: "test_cap" });
    assert.deepEqual(await lookup(), { hat: "test_cap" });
    assert.deepEqual(await live.next(mine), { uuid, cape: { hat: "test_cap" } });

    // ein Wechsel auf einen anderen Hut geht genauso
    assert.equal((await setCape("Brotzeit", { builtin: "prism" }, { hat: "test_ring" })).status, 200);
    assert.deepEqual(await lookup(), { builtin: "prism", hat: "test_ring" });
    assert.deepEqual(await live.next(mine), { uuid, cape: { builtin: "prism", hat: "test_ring" } });

    // unbekannter Hut (neuerer Client) wird ignoriert, nicht abgelehnt
    assert.equal((await setCape("Brotzeit", { builtin: "prism" }, { hat: "zylinder" })).status, 200);
    assert.deepEqual(await lookup(), { builtin: "prism" });
    assert.deepEqual(await live.next(mine), { uuid, cape: { builtin: "prism" } });

    // Mütze ab und kein Cape: der Spieler verschwindet wie bisher
    await setCape("Brotzeit", null);
    assert.equal(await lookup(), undefined);
    assert.deepEqual(await live.next(mine), { uuid, cape: null });
  } finally {
    live.close();
  }
});

/** Wie salami-core: Challenge holen, bei „Mojang“ anmelden, Emote-Token abholen. */
async function emoteSession(name, { join = true } = {}) {
  const { body } = await call("POST", "/v1/auth/challenge");
  if (join) joined.add(`${name}|${body.serverId}`);
  return call("POST", "/v1/emotes/session", { name, serverId: body.serverId });
}

test("Emotes: nur angemeldet, nur bekannte, live an alle – ohne uuid oben", async () => {
  const live = await openEvents();
  try {
    const uuid = uuidOf("Pepper_99");

    // ohne Mojang-Anmeldung kein Token, ohne Token kein Emote
    assert.equal((await emoteSession("Pepper_99", { join: false })).status, 401);
    assert.equal((await call("POST", "/v1/emotes", { emote: "wave" })).status, 401);
    assert.equal((await call("POST", "/v1/emotes", { emote: "wave" }, { Authorization: "Bearer falsch" })).status, 401);

    const session = await emoteSession("Pepper_99");
    assert.equal(session.status, 200);
    assert.equal(session.body.uuid, uuid);
    const auth = { Authorization: `Bearer ${session.body.token}` };

    assert.deepEqual((await call("POST", "/v1/emotes", { emote: "wave" }, auth)).body, { ok: true });
    // ältere Spiele lesen {uuid, cape}; das Emote steckt deshalb in einem eigenen Objekt
    assert.deepEqual(await live.next((e) => e.emote), { emote: { uuid, id: "wave" } });

    assert.equal((await call("POST", "/v1/emotes", { emote: "gibt_es_nicht" }, auth)).status, 400);
    assert.equal((await call("POST", "/v1/emotes", {}, auth)).status, 400);

    // nichts davon wird beim Spieler gespeichert
    const stored = (await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid] ?? {};
    assert.equal("emote" in stored, false);
  } finally {
    live.close();
  }
});

test("Belohnungen: Weihnachts-Emote erst nach der Special Quest", async () => {
  const uuid = uuidOf("Brotzeit");
  const session = await emoteSession("Brotzeit");
  const auth = { Authorization: `Bearer ${session.body.token}` };
  assert.deepEqual((await call("GET", `/v1/rewards?uuid=${uuid}`)).body, { rewards: [], capes: {} });
  assert.equal((await call("POST", "/v1/emotes", { emote: "merry_christmas" }, auth)).status, 403);

  // nur der App-Server darf freischalten
  assert.equal((await call("POST", "/v1/app/rewards", { uuid, reward: "xmas2026" })).status, 401);
  const app = { Authorization: `Bearer ${APP_TOKEN}` };
  assert.equal((await call("POST", "/v1/app/rewards", { uuid, reward: "Bad Id!" }, app)).status, 400);
  assert.deepEqual((await call("POST", "/v1/app/rewards", { uuid, reward: "xmas2026" }, app)).body, { rewards: ["xmas2026"] });
  assert.deepEqual((await call("POST", "/v1/app/rewards", { uuid, reward: "xmas2026" }, app)).body, { rewards: ["xmas2026"] });

  assert.deepEqual((await call("POST", "/v1/emotes", { emote: "merry_christmas" }, auth)).body, { ok: true });
  // andere Spieler weiterhin nicht
  const other = await emoteSession("Salamander");
  assert.equal((await call("POST", "/v1/emotes", { emote: "merry_christmas" }, { Authorization: `Bearer ${other.body.token}` })).status, 403);
});

test("Emotes: höchstens 20 pro Minute und Spieler", async () => {
  const session = await emoteSession("Salamander");
  const auth = { Authorization: `Bearer ${session.body.token}` };
  const statuses = [];
  for (let i = 0; i < 22; i++) statuses.push((await call("POST", "/v1/emotes", { emote: "clap" }, auth)).status);
  assert.deepEqual(statuses.slice(0, 20), Array(20).fill(200));
  assert.equal(statuses[21], 429);
});

test("Emote-Katalog: wird ausgeliefert, neue Emotes kommen ohne Neustart und werden live gemeldet", async () => {
  const catalog = async () => (await call("GET", "/v1/emotes/catalog")).body;
  const before = await catalog();
  const ids = before.emotes.map((e) => e.id);
  for (const id of ["wave", "cheer", "clap", "dance", "facepalm", "point", "shrug", "tpose", "salute"]) {
    assert.ok(ids.includes(id), `${id} fehlt im Katalog`);
  }
  assert.match(before.version, /^[0-9a-f]{16}$/);
  const wave = before.emotes.find((e) => e.id === "wave");
  assert.equal(wave.names.de_de, "Winken");
  assert.deepEqual(wave, JSON.parse(readFileSync(emotesFile, "utf8")).emotes.find((e) => e.id === "wave"), "alles kommt so an, wie es in der Datei steht");

  const session = await emoteSession("Brotzeit");
  const auth = { Authorization: `Bearer ${session.body.token}` };
  assert.equal((await call("POST", "/v1/emotes", { emote: "moonwalk" }, auth)).status, 400);

  const live = await openEvents();
  try {
    // neues Emote in die Datei: ein gültiges, ein kaputtes (fällt weg, die anderen bleiben), eine doppelte id
    const file = JSON.parse(readFileSync(emotesFile, "utf8"));
    file.emotes.push(
      {
        id: "moonwalk",
        names: { en_us: "Moonwalk", de_de: "Moonwalk" },
        loop: true,
        hidden_field: "fällt weg",
        tracks: { right_leg: { cycle: 0.8, keys: [{ t: 0, rot: [-20, 0, 0] }, { t: 0.4, rot: [20, 0, 0] }] } },
      },
      { id: "Kaputt!", names: { en_us: "x" }, duration: 1, tracks: { head: { keys: [{ t: 0, rot: [0, 0, 0] }] } } },
      { id: "spin", names: { en_us: "Spin" }, duration: 99, tracks: { head: { keys: [{ t: 0, rot: [0, 0, 0] }] } } },
      { id: "wave", names: { en_us: "Wave again" }, duration: 1, tracks: { head: { keys: [{ t: 0, rot: [0, 0, 0] }] } } },
    );
    writeFileSync(emotesFile, JSON.stringify(file));

    const changed = await live.next((e) => e.kind === "emotes");
    const after = await catalog();
    assert.equal(changed.catalog, after.version);
    assert.notEqual(after.version, before.version);
    assert.equal(after.emotes.length, before.emotes.length + 1);
    const moonwalk = after.emotes.find((e) => e.id === "moonwalk");
    assert.deepEqual(moonwalk, {
      id: "moonwalk",
      names: { en_us: "Moonwalk", de_de: "Moonwalk" },
      loop: true,
      tracks: { right_leg: { cycle: 0.8, keys: [{ t: 0, rot: [-20, 0, 0] }, { t: 0.4, rot: [20, 0, 0] }] } },
    });
    assert.equal(after.emotes.find((e) => e.id === "wave").names.de_de, "Winken");

    // das neue Emote lässt sich sofort abspielen
    assert.equal((await call("POST", "/v1/emotes", { emote: "moonwalk" }, auth)).status, 200);
    assert.deepEqual(await live.next((e) => e.emote), { emote: { uuid: uuidOf("Brotzeit"), id: "moonwalk" } });

    // kaputte Datei: der bisherige Katalog bleibt
    writeFileSync(emotesFile, "{ das ist kein JSON");
    await new Promise((r) => setTimeout(r, 400));
    assert.equal((await catalog()).version, after.version);
  } finally {
    live.close();
  }
});

test("Hut-Katalog: Hüte sind Daten, neue kommen ohne Neustart und lassen sich sofort tragen", async () => {
  const catalog = async () => (await call("GET", "/v1/hats/catalog")).body;
  const before = await catalog();
  assert.match(before.version, /^[0-9a-f]{16}$/);
  // welche Hüte es gibt, steht in der Datei und darf sich jederzeit ändern – hier zählt, dass sie so ankommen
  const inFile = JSON.parse(readFileSync(hatsFile, "utf8")).hats;
  assert.deepEqual(
    before.hats.map((h) => h.id),
    inFile.map((h) => h.id),
  );
  // Optionen wie glow, bob und sway kommen an, wie sie in der Datei stehen
  assert.deepEqual(before.hats.slice(0, 3), inFile.slice(0, 3));
  const [cap, , shoulder] = before.hats;
  assert.equal(shoulder.anchor, "shoulder");
  assert.equal(cap.anchor, undefined, "head ist der Standard und steht nicht drin");
  assert.equal(cap.parts[0].boxes[0].length, 6);

  const uuid = uuidOf("Brotzeit");
  const lookup = async () => (await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid];
  // den Hut gibt es noch nicht: wird ignoriert
  await setCape("Brotzeit", { builtin: "prism" }, { hat: "wizard" });
  assert.deepEqual(await lookup(), { builtin: "prism" });

  const live = await openEvents();
  try {
    const box = [-1, -2, -1, 2, 2, 2];
    const file = JSON.parse(readFileSync(hatsFile, "utf8"));
    file.hats.push(
      {
        id: "wizard",
        names: { en_us: "Wizard hat", de_de: "Zauberhut" },
        anchor: "head",
        scale: 1,
        hidden_field: "fällt weg",
        parts: [
          { color: "#4B2A9E", boxes: [[-5, -9, -5, 10, 1, 10]] },
          { at: [0, -9, 0], rot: [0, 0, 8], parts: [{ color: "#3a1f80", boxes: [[-2.5, -6, -2.5, 5, 6, 5]] }] },
        ],
      },
      { id: "kaputt", names: { en_us: "Broken" }, parts: [{ color: "lila", boxes: [box] }] },
      { id: "leer", names: { en_us: "Empty" }, parts: [{ at: [0, 0, 0] }] },
      { id: "none", names: { en_us: "None" }, parts: [{ color: "#ffffff", boxes: [box] }] },
      { id: "riesig", names: { en_us: "Huge" }, parts: [{ color: "#ffffff", boxes: Array(65).fill(box) }] },
      { id: "test_cap", names: { en_us: "Cap again" }, parts: [{ color: "#ffffff", boxes: [box] }] },
    );
    writeFileSync(hatsFile, JSON.stringify(file));

    const changed = await live.next((e) => e.kind === "hats");
    const after = await catalog();
    assert.equal(changed.catalog, after.version);
    assert.equal(after.hats.length, before.hats.length + 1);
    assert.deepEqual(after.hats.at(-1), {
      id: "wizard",
      names: { en_us: "Wizard hat", de_de: "Zauberhut" },
      parts: [
        { color: "#4b2a9e", boxes: [[-5, -9, -5, 10, 1, 10]] },
        { at: [0, -9, 0], rot: [0, 0, 8], parts: [{ color: "#3a1f80", boxes: [[-2.5, -6, -2.5, 5, 6, 5]] }] },
      ],
    });
    assert.equal(after.hats.find((h) => h.id === "test_cap").names.de_de, "Testmütze");

    // der neue Hut lässt sich sofort tragen und ist für alle sichtbar
    await setCape("Brotzeit", { builtin: "prism" }, { hat: "wizard" });
    assert.deepEqual(await lookup(), { builtin: "prism", hat: "wizard" });
    assert.deepEqual(await live.next((e) => e.uuid === uuid), { uuid, cape: { builtin: "prism", hat: "wizard" } });

    // kaputte Datei: der bisherige Katalog bleibt
    writeFileSync(hatsFile, "[]");
    await new Promise((r) => setTimeout(r, 400));
    assert.equal((await catalog()).version, after.version);
  } finally {
    live.close();
    await setCape("Brotzeit", null);
  }
});

test("Offizielle Capes: Bild und Eintrag auf dem Server genügen, jeder kann sie sofort tragen", async () => {
  const catalog = async () => (await call("GET", "/v1/capes/catalog")).body;
  const gallery = async () => (await call("GET", "/v1/capes/gallery")).body.capes;
  assert.deepEqual((await catalog()).capes, []);

  const pixels = capePixels(64, 90);
  const id = capeId(64, 32, pixels.rgba);
  const png = encodeRgba(64, 32, pixels.rgba);
  // dasselbe Bild war vorher eingereicht und abgelehnt: als offizielles Cape gilt es trotzdem
  assert.equal((await submitCape("Brotzeit", png.toString("base64"))).body.status, "pending");
  await admin("POST", `/v1/admin/capes/${id}/reject`, { reason: "erst mal nicht" });

  const live = await openEvents();
  try {
    writeFileSync(join(officialDir, "frost.png"), png);
    writeFileSync(join(officialDir, "schief.png"), encodeRgba(64, 64, Buffer.alloc(64 * 64 * 4, 255)));
    writeFileSync(
      officialFile,
      JSON.stringify({
        capes: [
          { id: "frost", names: { en_us: "Frost", de_de: "Frost" }, extra: "fällt weg" },
          { id: "ohne_bild", names: { en_us: "No image" } },
          { id: "schief", names: { en_us: "Wrong size" } },
          { id: "Kaputt!", names: { en_us: "Broken" } },
        ],
      }),
    );
    const changed = await live.next((e) => e.kind === "capes");
    const now = await catalog();
    assert.equal(changed.catalog, now.version);
    assert.deepEqual(now.capes, [{ id: "frost", names: { en_us: "Frost", de_de: "Frost" }, cape: id, width: 64, height: 32 }]);

    // Bild ist abrufbar, das Cape steht mit Namen vorn in der Galerie
    const image = await call("GET", `/v1/capes/img/${id}.png`);
    assert.equal(image.status, 200);
    const decoded = decodeCape(image.body);
    assert.equal(capeId(decoded.width, decoded.height, decoded.rgba), id);
    const first = (await gallery())[0];
    assert.deepEqual(
      { id: first.id, official: first.official, names: first.names },
      { id, official: true, names: { en_us: "Frost", de_de: "Frost" } },
    );

    // tragen: sofort freigegeben und für alle sichtbar, ohne Prüfung
    const uuid = uuidOf("Pepper_99");
    assert.deepEqual((await setCape("Pepper_99", { png: image.body.toString("base64") })).body, { status: "approved", id });
    assert.deepEqual((await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid], { id });

    // melden und sperren geht bei offiziellen Capes nicht
    const challenge = await call("POST", "/v1/auth/challenge", {});
    joined.add(`Salamander|${challenge.body.serverId}`);
    const report = { name: "Salamander", serverId: challenge.body.serverId, id, reason: "other" };
    assert.equal((await call("POST", "/v1/capes/report", report)).status, 409);
    assert.equal((await admin("POST", `/v1/admin/capes/${id}/reject`, { reason: "nein" })).status, 409);
    assert.deepEqual((await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid], { id });

    // neues Bild unter demselben Namen: der Katalog zeigt auf das neue
    const other = capePixels(64, 91);
    const otherId = capeId(64, 32, other.rgba);
    writeFileSync(join(officialDir, "frost.png"), encodeRgba(64, 32, other.rgba));
    const replaced = await live.next((e) => e.kind === "capes");
    assert.notEqual(replaced.catalog, now.version);
    assert.equal((await catalog()).capes[0].cape, otherId);

    // aus der Liste genommen: nicht mehr offiziell, aber weiter freigegeben, bis ein Admin sperrt
    writeFileSync(officialFile, JSON.stringify({ capes: [] }));
    await live.next((e) => e.kind === "capes");
    assert.deepEqual((await catalog()).capes, []);
    const listed = (await gallery()).find((c) => c.id === id);
    assert.equal(listed.official, undefined);
    assert.equal(listed.wearers, 1);
    assert.equal((await admin("POST", `/v1/admin/capes/${id}/reject`, { reason: "jetzt doch" })).status, 200);
    assert.equal((await admin("POST", `/v1/admin/capes/${otherId}/reject`, {})).status, 200);
    assert.equal((await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid], undefined);
  } finally {
    live.close();
    await setCape("Pepper_99", null);
  }
});

test("Offizielle Capes: Animation als Streifen neben dem Bild, kaputte Streifen lassen das Cape stehen", async () => {
  const catalog = async () => (await call("GET", "/v1/capes/catalog")).body;
  const pixels = capePixels(64, 120);
  const id = capeId(64, 32, pixels.rgba);
  // Streifen: Cape-Teil (22 × 17 bei einem 64er-Bild) mal Zahl der Bilder
  const strip = (frames, seed) => encodeRgba(22, 17 * frames, Buffer.alloc(22 * 17 * frames * 4, seed));
  const entry = (anim) => JSON.stringify({ capes: [{ id: "glut", names: { en_us: "Glow" }, anim }] });
  const live = await openEvents();
  try {
    writeFileSync(join(officialDir, "glut.png"), encodeRgba(64, 32, pixels.rgba));
    writeFileSync(join(officialDir, "glut.anim.png"), strip(3, 200));
    writeFileSync(officialFile, entry({ frames: 3, ms: 100 }));
    await live.next((e) => e.kind === "capes");
    const first = await catalog();
    assert.match(first.capes[0].anim.v, /^[0-9a-f]{16}$/);
    assert.deepEqual(first.capes, [
      { id: "glut", names: { en_us: "Glow" }, cape: id, width: 64, height: 32, anim: { frames: 3, ms: 100, v: first.capes[0].anim.v } },
    ]);
    assert.deepEqual(first.anims, { [id]: first.capes[0].anim });
    const served = await call("GET", `/v1/capes/anim/${id}.png`);
    assert.equal(served.status, 200);
    assert.ok(served.body.equals(strip(3, 200)));
    // das Cape-Bild bleibt das Standbild
    assert.equal((await call("GET", `/v1/capes/img/${id}.png`)).status, 200);

    // neuer Streifen, gleiche Angaben: neuer Stand, die Spiele laden neu
    writeFileSync(join(officialDir, "glut.anim.png"), strip(3, 90));
    const changed = await live.next((e) => e.kind === "capes");
    assert.notEqual(changed.catalog, first.version);
    assert.notEqual((await catalog()).anims[id].v, first.capes[0].anim.v);

    // Streifen passt nicht zur Zahl der Bilder: Cape bleibt, ohne Animation
    writeFileSync(officialFile, entry({ frames: 4, ms: 100 }));
    await live.next((e) => e.kind === "capes");
    const broken = await catalog();
    assert.deepEqual(broken.capes, [{ id: "glut", names: { en_us: "Glow" }, cape: id, width: 64, height: 32 }]);
    assert.deepEqual(broken.anims, {});
    assert.equal((await call("GET", `/v1/capes/anim/${id}.png`)).status, 404);

    // ungültige Angaben überspringen den Eintrag wie jeder andere Fehler
    writeFileSync(officialFile, entry({ frames: 1, ms: 100 }));
    await live.next((e) => e.kind === "capes");
    assert.deepEqual((await catalog()).capes, []);
  } finally {
    live.close();
    writeFileSync(officialFile, JSON.stringify({ capes: [] }));
    await admin("POST", `/v1/admin/capes/${id}/reject`, {});
  }
});

test("Offizielle Capes mit Belohnung: nur wer sie verdient hat, sieht und trägt sie", async () => {
  const catalog = async (name) => (await call("GET", `/v1/capes/catalog${name ? `?uuid=${uuidOf(name)}` : ""}`)).body.capes;
  const gallery = async (name) => (await call("GET", `/v1/capes/gallery?uuid=${uuidOf(name)}`)).body.capes;
  const pixels = capePixels(64, 120);
  const id = capeId(64, 32, pixels.rgba);
  const png = encodeRgba(64, 32, pixels.rgba);
  const names = { en_us: "Enso" };
  const uuid = uuidOf("Salamander");
  const live = await openEvents();
  try {
    writeFileSync(join(officialDir, "enso.png"), png);
    writeFileSync(officialFile, JSON.stringify({ capes: [{ id: "enso", names, reward: "salami_enso" }] }));
    await live.next((e) => e.kind === "capes");
    // ohne Belohnung: weder im Katalog noch in der Galerie, Anziehen und Hochladen gehen nicht
    assert.deepEqual(await catalog(), []);
    assert.deepEqual(await catalog("Salamander"), []);
    assert.equal((await gallery("Salamander")).some((c) => c.id === id), false);
    const refused = await setCape("Salamander", { png: png.toString("base64") });
    assert.equal(refused.status, 403);
    assert.match(refused.body.error, /Belohnung/);
    // Bundle nennt Belohnung und Bild-ID
    const [item] = publishBundles([{ id: "b", from: "2026-01-01", to: "2026-01-02", claimUntil: "2026-01-03", items: [{ type: "cape", id: "enso", minutes: 60, points: 0, quest: "b-b-enso" }] }],
      (type, cape) => (type === "cape" && cape === "enso" ? { id: "enso", names, reward: "salami_enso", cape: id } : undefined))[0].items;
    assert.deepEqual(item, { type: "cape", id: "enso", minutes: 60, points: 0, quest: "b-b-enso", reward: "salami_enso", names, cape: id });
    // verdient: im Katalog, in der Galerie und tragbar
    const granted = await call("POST", "/v1/app/rewards", { uuid, reward: "salami_enso" }, { Authorization: `Bearer ${APP_TOKEN}` });
    assert.equal(granted.status, 200);
    assert.deepEqual((await catalog("Salamander")).map((c) => c.id), ["enso"]);
    assert.equal((await gallery("Salamander")).some((c) => c.id === id), true);
    assert.deepEqual(await catalog("Pepper_99"), []);
    assert.deepEqual((await setCape("Salamander", { png: png.toString("base64") })).body, { status: "approved", id });
    assert.deepEqual((await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid], { id });
    assert.equal((await setCape("Pepper_99", { png: png.toString("base64") })).status, 403);
  } finally {
    live.close();
    writeFileSync(officialFile, JSON.stringify({ capes: [] }));
    await setCape("Salamander", null);
  }
});

test("Mini Me: Name und Platz werden mit dem Cape geteilt, Ungültiges ignoriert", async () => {
  const live = await openEvents();
  try {
    const uuid = uuidOf("Brotzeit");
    const mine = (e) => e.uuid === uuid;
    const lookup = async () => (await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid];

    // nur ein Mini Me, kein Cape: der Spieler bleibt gespeichert
    await setCape("Brotzeit", null, { minime: { name: "Salamander", place: "follow" } });
    assert.deepEqual(await lookup(), { minime: { name: "Salamander", place: "follow" } });
    assert.deepEqual(await live.next(mine), { uuid, cape: { minime: { name: "Salamander", place: "follow" } } });

    // mit Cape und Mütze zusammen; zusätzliche Felder fallen weg
    assert.equal(
      (await setCape("Brotzeit", { builtin: "prism" }, { hat: "test_cap", minime: { name: "Pepper_99", place: "head", x: 1 } })).status,
      200,
    );
    assert.deepEqual(await lookup(), { builtin: "prism", hat: "test_cap", minime: { name: "Pepper_99", place: "head" } });
    assert.deepEqual(await live.next(mine), {
      uuid,
      cape: { builtin: "prism", hat: "test_cap", minime: { name: "Pepper_99", place: "head" } },
    });

    // ungültiger Name oder Platz wird ignoriert, nicht abgelehnt
    for (const minime of [{ name: "kein name!", place: "hand" }, { name: "Salamander", place: "rucksack" }, "Salamander", [1]]) {
      assert.equal((await setCape("Brotzeit", { builtin: "prism" }, { minime })).status, 200);
      assert.deepEqual(await lookup(), { builtin: "prism" });
    }
    assert.deepEqual(await live.next(mine), { uuid, cape: { builtin: "prism" } });

    // alles ab: der Spieler verschwindet
    await setCape("Brotzeit", null);
    assert.equal(await lookup(), undefined);
    assert.deepEqual(await live.next(mine), { uuid, cape: null });
  } finally {
    live.close();
  }
});

test("Buddys: Katalog wird ausgeliefert, Buddy und Platz werden geteilt, neue kommen ohne Neustart", async () => {
  const catalog = async () => (await call("GET", "/v1/buddies/catalog")).body;
  const before = await catalog();
  assert.match(before.version, /^[0-9a-f]{16}$/);
  // welche Buddys es gibt, steht in der Datei – hier zählt, dass sie so ankommen
  const inFile = JSON.parse(readFileSync(buddiesFile, "utf8")).buddies;
  assert.deepEqual(before.buddies, inFile);
  assert.ok(before.buddies.some((b) => b.id === "test_buddy"));
  for (const buddy of before.buddies) assert.equal(buddy.anchor, undefined, "den Platz wählt der Spieler");

  // jeder Buddy steht für ältere Spiele auch noch als Schulter-Hut in hats.json, mit demselben Modell
  const hats = repoCatalog("hats");
  for (const buddy of repoCatalog("buddies")) {
    const hat = hats.find((h) => h.id === buddy.id);
    assert.ok(hat, `${buddy.id} fehlt in hats.json`);
    assert.deepEqual({ ...buddy, anchor: "shoulder" }, hat);
  }

  const live = await openEvents();
  try {
    const uuid = uuidOf("Brotzeit");
    const mine = (e) => e.uuid === uuid;
    const lookup = async () => (await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid];

    // nur ein Buddy, kein Cape: der Spieler bleibt gespeichert
    await setCape("Brotzeit", null, { buddy: { id: "test_buddy", place: "follow" } });
    assert.deepEqual(await lookup(), { buddy: { id: "test_buddy", place: "follow" } });
    assert.deepEqual(await live.next(mine), { uuid, cape: { buddy: { id: "test_buddy", place: "follow" } } });

    // zusammen mit Cape, Hut und Mini Me; zusätzliche Felder fallen weg
    await setCape("Brotzeit", { builtin: "prism" }, {
      hat: "test_ring",
      minime: { name: "Pepper_99", place: "head" },
      buddy: { id: "test_buddy", place: "hand", x: 1 },
    });
    assert.deepEqual(await lookup(), {
      builtin: "prism",
      hat: "test_ring",
      minime: { name: "Pepper_99", place: "head" },
      buddy: { id: "test_buddy", place: "hand" },
    });
    await live.next(mine);

    // unbekannter Buddy oder Platz wird ignoriert, nicht abgelehnt
    for (const buddy of [{ id: "drache", place: "hand" }, { id: "test_buddy", place: "rucksack" }, "test_buddy", [1]]) {
      assert.equal((await setCape("Brotzeit", { builtin: "prism" }, { buddy })).status, 200);
      assert.deepEqual(await lookup(), { builtin: "prism" });
    }
    assert.deepEqual(await live.next(mine), { uuid, cape: { builtin: "prism" } });

    // neuer Buddy in die Datei: ein gültiger, einer mit Platz (den gibt es bei Buddys nicht mehr, fällt weg)
    const file = JSON.parse(readFileSync(buddiesFile, "utf8"));
    file.buddies.push(
      { id: "drache", names: { en_us: "Dragon buddy" }, anchor: "shoulder", bob: 1, parts: [{ color: "#2A9A4B", boxes: [[-1, -3, -1, 2, 3, 2]] }] },
      { id: "kaputt", names: { en_us: "Broken" }, parts: [{ color: "grün", boxes: [[-1, -3, -1, 2, 3, 2]] }] },
      { id: "none", names: { en_us: "None" }, parts: [{ color: "#ffffff", boxes: [[-1, -3, -1, 2, 3, 2]] }] },
    );
    writeFileSync(buddiesFile, JSON.stringify(file));
    const changed = await live.next((e) => e.kind === "buddies");
    const after = await catalog();
    assert.equal(changed.catalog, after.version);
    assert.equal(after.buddies.length, before.buddies.length + 1);
    assert.deepEqual(after.buddies.at(-1), {
      id: "drache",
      names: { en_us: "Dragon buddy" },
      bob: 1,
      parts: [{ color: "#2a9a4b", boxes: [[-1, -3, -1, 2, 3, 2]] }],
    });

    // der neue Buddy lässt sich sofort mitnehmen
    await setCape("Brotzeit", null, { buddy: { id: "drache", place: "shoulder" } });
    assert.deepEqual(await lookup(), { buddy: { id: "drache", place: "shoulder" } });

    await setCape("Brotzeit", null);
    assert.equal(await lookup(), undefined);
  } finally {
    live.close();
  }
});

test("Gürtel: eigener Platz neben Hut und Buddy, neue kommen ohne Neustart, alte Clients merken nichts", async () => {
  const catalog = async () => (await call("GET", "/v1/belts/catalog")).body;
  const before = await catalog();
  assert.match(before.version, /^[0-9a-f]{16}$/);
  assert.deepEqual(before.belts, []);

  const live = await openEvents();
  try {
    const uuid = uuidOf("Brotzeit");
    const mine = (e) => e.uuid === uuid;
    const lookup = async () => (await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid];

    // den Gürtel gibt es noch nicht: wird ignoriert, nicht abgelehnt
    for (const belt of ["katana", { id: "katana" }, 1, null]) {
      assert.equal((await setCape("Brotzeit", { builtin: "prism" }, { belt })).status, 200);
      assert.deepEqual(await lookup(), { builtin: "prism" });
    }
    assert.deepEqual(await live.next(mine), { uuid, cape: { builtin: "prism" } });

    const lack = { palette: { a: "#7A1420", b: "#96202c" }, rows: ["aab", "aba"], texel: 0.5 };
    const parts = [
      { color: "#7a1420", texture: "lack", boxes: [[-4.3, 9, -2.3, 8.6, 1.6, 4.6]] },
      { color: "#1c1c22", at: [4.6, 10, 0], rot: [35, 0, 0], swing: [10, 0, 3], boxes: [[0, -0.5, -4, 0.8, 1, 14]] },
    ];
    const names = { en_us: "Katana belt", de_de: "Katana-Gürtel" };
    writeFileSync(
      beltsFile,
      JSON.stringify({
        belts: [
          { id: "katana", names, anchor: "shoulder", bob: 1, sway: 5, glow: true, scale: 1.1, textures: { lack }, parts },
          { id: "kaputt", names, parts: [{ ...parts[0], texture: "gibts_nicht" }] },
          { id: "none", names, parts: [parts[1]] },
        ],
      }),
    );
    const changed = await live.next((e) => e.kind === "belts");
    const after = await catalog();
    assert.equal(changed.catalog, after.version);
    // anchor, bob und sway gibt es bei Gürteln nicht und fallen weg
    assert.deepEqual(after.belts, [
      { id: "katana", names, scale: 1.1, glow: true, textures: { lack: { ...lack, palette: { a: "#7a1420", b: "#96202c" } } }, parts },
    ]);

    // nur ein Gürtel, kein Cape: der Spieler bleibt gespeichert
    await setCape("Brotzeit", null, { belt: "katana" });
    assert.deepEqual(await lookup(), { belt: "katana" });
    assert.deepEqual(await live.next(mine), { uuid, cape: { belt: "katana" } });

    // zusammen mit Cape, Hut und Buddy
    const buddy = { id: "test_buddy", place: "hand" };
    await setCape("Brotzeit", { builtin: "prism" }, { hat: "test_ring", belt: "katana", buddy });
    assert.deepEqual(await lookup(), { builtin: "prism", hat: "test_ring", belt: "katana", buddy });
    assert.deepEqual(await live.next(mine), { uuid, cape: { builtin: "prism", hat: "test_ring", belt: "katana", buddy } });

    // älterer Client: schickt kein "belt" und bekommt genau das, was er vor den Gürteln bekam
    assert.equal((await setCape("Brotzeit", { builtin: "prism" }, { hat: "test_ring" })).status, 200);
    assert.deepEqual(await lookup(), { builtin: "prism", hat: "test_ring" });
    assert.deepEqual(await live.next(mine), { uuid, cape: { builtin: "prism", hat: "test_ring" } });
    await setCape("Brotzeit", null);
    assert.equal(await lookup(), undefined);
  } finally {
    live.close();
  }
});

test("Flügel: eigener Platz neben Gürtel und Cape, gesperrte erst nach der Belohnung, alte Clients merken nichts", async () => {
  const catalog = async () => (await call("GET", "/v1/wings/catalog")).body;
  const before = await catalog();
  assert.match(before.version, /^[0-9a-f]{16}$/);
  assert.deepEqual(before.wings, []);

  const live = await openEvents();
  try {
    const uuid = uuidOf("Brotzeit");
    const mine = (e) => e.uuid === uuid;
    const lookup = async () => (await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid];

    // die Flügel gibt es noch nicht: werden ignoriert, nicht abgelehnt
    for (const wings of ["wolke", { id: "wolke" }, 1, null]) {
      assert.equal((await setCape("Brotzeit", { builtin: "prism" }, { wings })).status, 200);
      assert.deepEqual(await lookup(), { builtin: "prism" });
    }
    assert.deepEqual(await live.next(mine), { uuid, cape: { builtin: "prism" } });

    const names = { en_us: "Cloud wings", de_de: "Wolkenflügel" };
    const parts = [
      { at: [1, 3, 2.6], swing: [0, 14, 4], color: "#f4f0e6", boxes: [[0, -3, 0, 11, 9, 0.5]] },
      { at: [-1, 3, 2.6], swing: [0, -14, -4], color: "#f4f0e6", boxes: [[-11, -3, 0, 11, 9, 0.5]] },
    ];
    writeFileSync(
      wingsFile,
      JSON.stringify({
        wings: [
          { id: "wolke", names, anchor: "shoulder", bob: 1, sway: 5, glow: true, parts },
          { id: "papier", names, reward: "immer_papier", parts },
          { id: "kaputt", names, parts: [{ ...parts[0], swing: [0, -46, 0] }] },
          { id: "none", names, parts },
        ],
      }),
    );
    const changed = await live.next((e) => e.kind === "wings");
    const after = await catalog();
    assert.equal(changed.catalog, after.version);
    assert.deepEqual(after.wings, [{ id: "wolke", names, glow: true, parts }, { id: "papier", names, reward: "immer_papier", parts }]);

    // nur Flügel, kein Cape: der Spieler bleibt gespeichert
    await setCape("Brotzeit", null, { wings: "wolke" });
    assert.deepEqual(await lookup(), { wings: "wolke" });
    assert.deepEqual(await live.next(mine), { uuid, cape: { wings: "wolke" } });

    // zusammen mit Cape, Hut und Gürtel
    const all = { hat: "test_ring", belt: "katana", wings: "wolke" };
    await setCape("Brotzeit", { builtin: "prism" }, all);
    assert.deepEqual(await lookup(), { builtin: "prism", ...all });
    assert.deepEqual(await live.next(mine), { uuid, cape: { builtin: "prism", ...all } });

    // nicht verdient: das Cape geht durch, die Flügel fallen still weg
    await setCape("Brotzeit", { builtin: "prism" }, { wings: "papier" });
    assert.deepEqual(await lookup(), { builtin: "prism" });
    const granted = await call("POST", "/v1/app/rewards", { uuid, reward: "immer_papier" }, { Authorization: `Bearer ${APP_TOKEN}` });
    assert.equal(granted.status, 200);
    await setCape("Brotzeit", { builtin: "prism" }, { wings: "papier" });
    assert.deepEqual(await lookup(), { builtin: "prism", wings: "papier" });

    // älterer Client: schickt keine "wings" und bekommt genau das, was er vorher bekam
    await setCape("Brotzeit", { builtin: "prism" }, { hat: "test_ring" });
    assert.deepEqual(await lookup(), { builtin: "prism", hat: "test_ring" });

    // das Bundle ohne Ende: mit Ende in ferner Zukunft für alle, die "always" nicht kennen
    const { bundles } = (await call("GET", "/v1/bundles/catalog")).body;
    const { names: itemNames, ...item } = bundles.find((b) => b.id === "immer").items[0];
    assert.deepEqual(itemNames, names);
    assert.deepEqual(item, { type: "wings", id: "papier", minutes: 60, points: 0, quest: "b-immer-papier", reward: "immer_papier" });
    const { always, to, claimUntil, claimEndsAt } = bundles.find((b) => b.id === "immer");
    assert.deepEqual({ always, to, claimUntil, claimEndsAt }, {
      always: true, to: "2099-12-31", claimUntil: "2099-12-31", claimEndsAt: "2099-12-31T23:00:00.000Z",
    });
    assert.equal("always" in bundles.find((b) => b.id === "japan"), false);

    await setCape("Brotzeit", null);
    assert.equal(await lookup(), undefined);
  } finally {
    live.close();
  }
});

test("Schilde: Bild und Streifen auf dem Server genügen, exklusive trägt nur ihr Besitzer", async () => {
  const catalog = async (name) => (await call("GET", `/v1/shields/catalog${name ? `?uuid=${uuidOf(name)}` : ""}`)).body;
  assert.deepEqual((await catalog()).shields, []);
  const image = (seed) => encodeRgba(64, 64, Buffer.alloc(64 * 64 * 4, seed));
  const strip = (frames, seed) => encodeRgba(26, 23 * frames, Buffer.alloc(26 * 23 * frames * 4, seed));
  const names = { en_us: "Glow" };
  const write = (...shields) => writeFileSync(shieldsFile, JSON.stringify({ shields }));
  const live = await openEvents();
  try {
    const owner = uuidOf("Brotzeit");
    const other = uuidOf("Pepper_99");
    const lookup = async (uuid) => (await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid];
    writeFileSync(join(shieldsDir, "glut.png"), image(9));
    writeFileSync(join(shieldsDir, "glut.anim.png"), strip(3, 200));
    writeFileSync(join(shieldsDir, "frei.png"), image(40));
    write({ id: "glut", names, owners: [owner], glow: true, anim: { frames: 3, ms: 100 } }, { id: "frei", names }, { id: "ohne_bild", names });
    await live.next((e) => e.kind === "shields");

    // jeder sieht die Liste ohne Besitzer, "exclusive" sagt, was man nicht selbst tragen darf
    const [glut, frei, ...rest] = (await catalog("Brotzeit")).shields;
    assert.deepEqual(rest, []);
    assert.match(glut.v, /^[0-9a-f]{16}$/);
    assert.deepEqual(glut, { id: "glut", names, glow: true, v: glut.v, anim: { frames: 3, ms: 100, v: glut.anim.v } });
    assert.deepEqual(frei, { id: "frei", names, v: frei.v });
    for (const viewer of [undefined, "Pepper_99"]) {
      assert.deepEqual((await catalog(viewer)).shields, [{ ...glut, exclusive: true }, frei]);
    }
    assert.ok((await call("GET", "/v1/shields/img/glut.png")).body.equals(image(9)));
    assert.ok((await call("GET", "/v1/shields/anim/glut.png")).body.equals(strip(3, 200)));
    for (const path of ["img/ohne_bild", "anim/frei", "img/..%2Fshields"]) {
      assert.equal((await call("GET", `/v1/shields/${path}.png`)).status, 404);
    }

    // Besitzer trägt es, andere nicht (still weggelassen), freie jeder
    assert.equal((await setCape("Brotzeit", { builtin: "prism" }, { shield: "glut" })).status, 200);
    assert.deepEqual(await lookup(owner), { builtin: "prism", shield: "glut" });
    assert.deepEqual(await live.next((e) => e.uuid === owner), { uuid: owner, cape: { builtin: "prism", shield: "glut" } });
    for (const shield of ["glut", "gibtsnicht", 1, { id: "frei" }]) {
      assert.equal((await setCape("Pepper_99", { builtin: "prism" }, { shield })).status, 200);
      assert.deepEqual(await lookup(other), { builtin: "prism" });
    }
    await setCape("Pepper_99", null, { shield: "frei" });
    assert.deepEqual(await lookup(other), { shield: "frei" });

    // Besitzer wechselt: beim bisherigen Träger verschwindet es sofort
    write({ id: "glut", names, owners: [other] }, { id: "frei", names });
    assert.deepEqual(await live.next((e) => e.uuid === owner), { uuid: owner, cape: { builtin: "prism" } });
    assert.deepEqual(await lookup(owner), { builtin: "prism" });

    // passt der Streifen nicht, bleibt das Schild ohne Animation; ein ungültiger Besitzer macht es nicht frei
    write({ id: "glut", names, anim: { frames: 4, ms: 100 } }, { id: "frei", names, owners: [] });
    await live.next((e) => e.kind === "shields" && e.catalog);
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual((await catalog()).shields, [{ id: "glut", names, v: glut.v }]);
  } finally {
    live.close();
    write();
    await setCape("Brotzeit", null);
    await setCape("Pepper_99", null);
  }
  assert.throws(() => parseShield({ id: "none", names }), CatalogError);
  assert.throws(() => parseShield({ id: "a", names, glow: 1 }), CatalogError);
});

test("Schilde im Repo: gültig, mit Bild und Streifen", () => {
  const dir = fileURLToPath(new URL("./shields/", import.meta.url));
  const root = JSON.parse(readFileSync(new URL("./shields.json", import.meta.url), "utf8"));
  const { shields, skipped } = parseShieldCatalog(root, (id) => join(dir, `${id}.png`), (id) => join(dir, `${id}.anim.png`));
  assert.deepEqual(skipped, []);
  assert.equal(shields.length, root.shields.length);
});

test("Bundles: nur Verdientes lässt sich tragen, der Katalog nennt Zeiten und Belohnungen", async () => {
  const { bundles } = await (await fetch(`${base}/v1/bundles/catalog`)).json();
  const japan = bundles.find((b) => b.id === "japan");
  assert.equal(japan.startsAt, "2026-12-24T23:00:00.000Z");
  assert.equal(japan.endsAt, "2027-01-07T23:00:00.000Z");
  assert.equal(japan.claimEndsAt, "2027-01-14T23:00:00.000Z");
  // die Gürtel sind im Test leer: das Katana fehlt dann, statt ohne Belohnung dazustehen
  assert.deepEqual(japan.items.map((i) => i.id), ["kasa_hat", "kitsune_mask", "kabuto"]);
  assert.deepEqual(
    { ...japan.items[2], names: undefined },
    { type: "hat", id: "kabuto", minutes: 240, points: 75, quest: "b-japan-kabuto", reward: "japan_kabuto", names: undefined },
  );

  const uuid = uuidOf("Pepper_99");
  const wear = async (extra) => {
    assert.equal((await setCape("Pepper_99", { builtin: "neon" }, extra)).status, 200);
    return (await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid];
  };
  const dino = { id: "dino_buddy", place: "shoulder" };
  // nicht verdient: Cape geht durch, Hut und Buddy fallen still weg
  assert.deepEqual(await wear({ hat: "kabuto", buddy: dino }), { builtin: "neon" });
  // auch nicht über den Umweg Schulter-Hut für ältere Spiele
  assert.deepEqual(await wear({ hat: "dino_buddy" }), { builtin: "neon" });
  for (const reward of ["japan_kabuto", "dino_dino_buddy"]) {
    const granted = await fetch(`${base}/v1/app/rewards`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${APP_TOKEN}` },
      body: JSON.stringify({ uuid, reward }),
    });
    assert.equal(granted.status, 200);
  }
  assert.deepEqual(await wear({ hat: "kabuto", buddy: dino }), { builtin: "neon", hat: "kabuto", buddy: dino });
  assert.deepEqual(await wear({ hat: "kitsune_mask" }), { builtin: "neon" });
});

test("Bundles und Punkte-Shop im Repo: gültig, jedes Teil hat genau eine eigene Belohnung", () => {
  const read = (file) => JSON.parse(readFileSync(fileURLToPath(new URL(`./${file}.json`, import.meta.url)), "utf8"));
  const items = {
    hat: parseHatCatalog(read("hats")).hats,
    belt: parseBeltCatalog(read("belts")).belts,
    wings: parseWingsCatalog(read("wings")).wings,
    buddy: parseBuddyCatalog(read("buddies")).buddies,
    emote: parseEmoteCatalog(read("emotes")).emotes,
    cape: parseOfficialCatalog(read("official-capes")).capes,
  };
  assert.equal(items.emote.length, read("emotes").emotes.length, "ein Emote ist ungültig");
  const { bundles, skipped } = parseBundleCatalog(read("bundles"));
  assert.deepEqual(skipped, []);
  const published = publishBundles(bundles, (type, id) => items[type].find((i) => i.id === id));
  const { shop, skipped: shopSkipped } = parseShopCatalog(read("shop"));
  assert.deepEqual(shopSkipped, []);
  const sold = publishShop(shop, (type, id) => items[type].find((i) => i.id === id));
  assert.equal(sold.length, shop.length, "ein Teil im Punkte-Shop fehlt im Katalog oder hat keine Belohnung");
  const rewards = [...published.flatMap(bundleSteps), ...sold].map((i) => i.reward);
  assert.equal(rewards.length, bundles.flatMap(bundleSteps).length + shop.length);
  assert.equal(new Set(rewards).size, rewards.length);
  // was eine Belohnung braucht, muss auch irgendwo zu verdienen sein – Buddys als Schulter-Hut mit derselben
  // einzige Ausnahme: Frohe Weihnachten gibt es für die Special Quest xmas2026 der Salami-App, nicht in einem Bundle
  const fromQuest = (item) => item.id === "merry_christmas" && item.reward === "xmas2026" && items.emote.includes(item);
  for (const item of Object.values(items).flat()) if (item.reward && !fromQuest(item)) assert.ok(rewards.includes(item.reward), item.id);
  for (const buddy of items.buddy) {
    const hat = items.hat.find((h) => h.id === buddy.id);
    if (hat) assert.equal(hat.reward, buddy.reward, buddy.id);
  }
});

test("Punkte-Shop: Katalog mit Preis und Belohnung, tragen erst nach dem Kauf", async () => {
  const { status, body } = await call("GET", "/v1/shop/catalog");
  assert.equal(status, 200);
  assert.match(body.version, /^[0-9a-f]{16}$/);
  // Gürtel, Flügel und offizielle Capes sind im Test leer: Solche Teile fehlen, statt ohne Belohnung dazustehen. Emotes stehen auch hier in der echten Liste.
  assert.deepEqual(body.shop.map((i) => i.type).filter((t) => !["hat", "buddy", "emote"].includes(t)), []);
  const horns = body.shop.find((i) => i.id === "demon_horns");
  assert.deepEqual({ ...horns, names: undefined, price: undefined }, { type: "hat", id: "demon_horns", reward: "shop_demon_horns", names: undefined, price: undefined });
  assert.ok(horns.price > 0 && horns.names.de_de);
  const uuid = uuidOf("Pepper_99");
  const worn = async () => {
    assert.equal((await setCape("Pepper_99", { builtin: "neon" }, { hat: "demon_horns" })).status, 200);
    return (await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid];
  };
  assert.deepEqual(await worn(), { builtin: "neon" });
  assert.equal((await call("POST", "/v1/app/rewards", { uuid, reward: "shop_demon_horns" }, { Authorization: `Bearer ${APP_TOKEN}` })).status, 200);
  assert.deepEqual(await worn(), { builtin: "neon", hat: "demon_horns" });
});

test("Punkte-Shop: Unsinn wird übersprungen, Freies und Exklusives nie verkauft", () => {
  const good = { type: "hat", id: "a", price: 5 };
  const bad = [{ ...good, id: "b", price: 0 }, { ...good, id: "c", price: 1.5 }, { ...good, id: "d", price: "5" }, { ...good, id: "e", type: "shield" }, { ...good, id: "../f" }, good];
  const { shop, skipped } = parseShopCatalog({ shop: [good, ...bad] });
  assert.deepEqual(shop, [good]);
  assert.equal(skipped.length, bad.length);
  const names = { en_us: "A" };
  assert.deepEqual(publishShop([good], () => ({ names })), []);
  assert.deepEqual(publishShop([good], () => undefined), []);
  assert.deepEqual(publishShop([good], () => ({ names, reward: "r", owners: ["x"] })), []);
  assert.deepEqual(publishShop([good], () => ({ names, reward: "r", cape: "f0" })), [{ ...good, reward: "r", names, cape: "f0" }]);
});

test("Bundles: Tage gelten in Berlin, Unsinn wird abgelehnt", () => {
  assert.equal(new Date(berlinMidnight("2027-01-08")).toISOString(), "2027-01-07T23:00:00.000Z");
  assert.equal(new Date(berlinMidnight("2027-07-01")).toISOString(), "2027-06-30T22:00:00.000Z");
  assert.equal(new Date(berlinMidnight("2027-03-28", 1)).toISOString(), "2027-03-28T22:00:00.000Z");
  const good = {
    id: "x", names: { en_us: "X" }, texts: { en_us: "X" }, colors: ["#000000", "#ffffff"],
    from: "2027-01-01", to: "2027-01-02", claimUntil: "2027-01-03",
    items: [{ type: "hat", id: "a", minutes: 60 }, { type: "belt", id: "b", minutes: 90, points: 5 }],
  };
  assert.equal(parseBundle(good).items[0].points, 0);
  for (const bad of [
    { from: "2027-02-30" }, { to: "2026-12-31" }, { claimUntil: "2027-01-01" }, { colors: ["red", "#ffffff"] }, { items: [] },
    { texts: { de_de: "X" } }, { items: [good.items[1], good.items[0]] }, { items: [good.items[0], good.items[0]] },
    { items: [{ type: "sword", id: "a", minutes: 1 }] },
    { always: 1 }, { always: true }, { always: true, to: undefined },
  ]) assert.throws(() => parseBundle({ ...good, ...bad }), CatalogError, JSON.stringify(bad));
  // ohne Ende: to und claimUntil dürfen fehlen oder genau so dastehen, from bleibt Pflicht
  const { to, claimUntil, ...open } = good;
  const forever = { ...parseBundle(good), always: true, to: "2099-12-31", claimUntil: "2099-12-31" };
  assert.deepEqual(parseBundle({ ...open, always: true }), forever);
  assert.deepEqual(parseBundle(forever), forever);
  assert.throws(() => parseBundle({ ...open, always: true, from: undefined }), CatalogError);
  assert.throws(() => parseBundle(open), CatalogError);
  assert.equal("always" in parseBundle({ ...good, always: false }), false);
});

test("Bundles: mehr als 12 Teile stehen in more, alte Launcher sehen weiter die ersten 12", () => {
  const step = (id, minutes) => ({ type: "hat", id, minutes, points: 0 });
  const twelve = Array.from({ length: 12 }, (_, i) => step(`a${i}`, 60 * (i + 1)));
  const good = {
    id: "x", names: { en_us: "X" }, texts: { en_us: "X" }, colors: ["#000000", "#ffffff"], from: "2027-01-01", always: true, items: twelve,
    more: [step("b", 90), step("c", 18_000)],
  };
  const bundle = parseBundle(good);
  assert.deepEqual(parseBundle(bundle), bundle);
  assert.equal(bundle.more[1].minutes, 18_000);
  const names = { en_us: "N" };
  const [out] = publishBundles([bundle], (type, id) => (id === "b" ? { names } : { names, reward: `r_${id}` }));
  // ohne reward fehlt ein Teil auch hier
  assert.deepEqual(out.more, [{ ...bundle.more[1], reward: "r_c", names }]);
  assert.equal(out.items.length, 12);
  assert.deepEqual(bundleSteps(bundle).map((i) => i.id).slice(0, 3), ["a0", "b", "a1"]);
  const [plain] = publishBundles([parseBundle({ ...good, more: undefined })], () => ({ names, reward: "r" }));
  assert.equal("more" in plain, false);
  for (const bad of [
    { items: [...twelve, step("z", 6000)] }, { items: [step("a", 6001)] }, { more: [] }, { more: [step("a0", 90)] }, { more: [step("c", 90), step("b", 60)] },
    { more: [step("c", 60_001)] }, { more: Array.from({ length: 53 }, (_, i) => step(`m${i}`, 60)) },
  ]) assert.throws(() => parseBundle({ ...good, ...bad }), CatalogError, JSON.stringify(bad).slice(0, 80));
});

test("Kataloge im Repo: Hüte, Buddys, Gürtel und Flügel sind gültig", () => {
  const read = (name) => JSON.parse(readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8"));
  assert.deepEqual(parseHatCatalog(read("./hats.json")).skipped, []);
  assert.deepEqual(parseBuddyCatalog(read("./buddies.json")).skipped, []);
  assert.deepEqual(parseBeltCatalog(read("./belts.json")).skipped, []);
  assert.deepEqual(parseWingsCatalog(read("./wings.json")).skipped, []);
});

test("Texturen und Schwingen: werden wie in scripts/cosmetics geprüft und bereinigt", () => {
  const names = { en_us: "Test" };
  const lack = { palette: { a: "#7a1420" }, rows: ["a."] };
  const entry = (texture, textures = { lack }, boxes = [[0, 0, 0, 2, 2, 2]]) => ({
    id: "test",
    names,
    textures,
    parts: [{ color: "#7a1420", texture, boxes }],
  });
  const parsers = [parseHat, parseBuddy, parseBelt, parseWings];

  for (const parse of parsers) {
    // Grundform und je Fläche kommen unverändert an, Unbekanntes fällt weg
    assert.deepEqual(parse(entry("lack")), entry("lack"));
    const faces = { all: "lack", front: "gesicht" };
    const gesicht = { palette: { "!": "#000000", "~": "#ffffff" }, rows: ["!~", "~!"], fit: true };
    assert.deepEqual(parse(entry(faces, { lack: { ...lack, texel: 1, fit: false, extra: 1 }, gesicht })), entry(faces, { lack, gesicht }));
    // ohne Texturen steht auch kein leeres Feld da
    assert.equal("textures" in parse({ ...entry("lack"), textures: {}, parts: [{ color: "#7a1420", boxes: [[0, 0, 0, 1, 1, 1]] }] }), false);
    // Unterteile dürfen Texturen haben
    const nested = { ...entry("lack"), parts: [{ parts: entry("lack").parts }] };
    assert.deepEqual(parse(nested), nested);

    const wrong = [
      entry("fehlt"),
      { ...entry("lack"), textures: undefined },
      entry("constructor"),
      entry({ vorn: "lack" }),
      entry({ front: "fehlt" }),
      entry(1),
      entry(null),
      entry(["lack"]),
      entry("lack", [lack]),
      entry("lack", { lack, Groß: lack }),
      entry("lack", { lack: null }),
      entry("lack", { lack: { rows: ["a"] } }),
      entry("lack", { lack: { palette: {}, rows: ["."] } }),
      entry("lack", { lack: { palette: { ".": "#000000" }, rows: ["."] } }),
      entry("lack", { lack: { palette: { " ": "#000000" }, rows: [" "] } }),
      entry("lack", { lack: { palette: { ab: "#000000" }, rows: ["."] } }),
      entry("lack", { lack: { palette: { ä: "#000000" }, rows: ["ä"] } }),
      entry("lack", { lack: { palette: { a: "rot" }, rows: ["a"] } }),
      entry("lack", { lack: { ...lack, palette: Object.fromEntries([..."abcdefghijklmnopqrstuvwxy"].map((c) => [c, "#000000"])) } }),
      entry("lack", { lack: { ...lack, rows: [] } }),
      entry("lack", { lack: { ...lack, rows: [""] } }),
      entry("lack", { lack: { ...lack, rows: "a" } }),
      entry("lack", { lack: { ...lack, rows: ["aa", "a"] } }),
      entry("lack", { lack: { ...lack, rows: ["ab"] } }),
      entry("lack", { lack: { ...lack, rows: Array(33).fill("a") } }),
      entry("lack", { lack: { ...lack, rows: ["a".repeat(33)] } }),
      entry("lack", { lack: { ...lack, texel: 0.2 } }),
      entry("lack", { lack: { ...lack, texel: 9 } }),
      entry("lack", { lack: { ...lack, texel: "1" } }),
      entry("lack", { lack: { ...lack, fit: 1 } }),
      entry("lack", Object.fromEntries(["lack", ...Array(16).keys()].map((n) => [String(n), lack]))),
    ];
    wrong.forEach((raw, i) => assert.throws(() => parse(raw), CatalogError, `Eintrag ${i} müsste ungültig sein`));
  }

  // höchstens 6000 Bildpunkte: ein Würfel 5 × 5 × 5 mit texel 0.25 hat 6 × 20 × 20 = 2400
  const fine = { lack: { ...lack, texel: 0.25 } };
  const cube = [0, 0, 0, 5, 5, 5];
  assert.ok(parseHat(entry("lack", fine, [cube, cube])));
  assert.throws(() => parseHat(entry("lack", fine, [cube, cube, cube])), CatalogError);
  assert.ok(parseHat(entry({ front: "lack" }, fine, Array(15).fill(cube))), "genau 6000");
  assert.throws(() => parseHat(entry({ front: "lack" }, fine, [...Array(15).fill(cube), [0, 0, 0, 0.1, 0.1, 1]])), CatalogError);
  // mit fit zählt das Bild, nicht die Fläche
  const fit = { lack: { ...lack, texel: 0.25, fit: true } };
  assert.ok(parseHat(entry("lack", fit, Array(64).fill([0, 0, 0, 32, 32, 32]))));
  // texel wird nicht gerundet: 8 / (1/3) = 24 Spalten, nicht 25 (10 × 24 × 24 = 5760, 10 × 25 × 25 = 6250)
  assert.ok(parseHat(entry({ front: "lack" }, { lack: { ...lack, texel: 1 / 3 } }, Array(10).fill([0, 0, 0, 8, 8, 8]))));

  // swing: nur bei Gürteln (je 0 bis 45 Grad) und Flügeln (je -45 bis 45), oberste Ebene, höchstens 4 Teile
  const swinging = (swing) => ({ color: "#7a1420", swing, boxes: [[0, 0, 0, 1, 1, 1]] });
  const model = (...parts) => ({ id: "test", names, parts });
  assert.deepEqual(parseBelt(model(swinging([0, 45, 4.5]))), model(swinging([0, 45, 4.5])));
  assert.ok(parseBelt(model(...Array(4).fill(swinging([1, 1, 1])))));
  assert.throws(() => parseBelt(model(...Array(5).fill(swinging([1, 1, 1])))), CatalogError);
  for (const swing of [[46, 0, 0], [-1, 0, 0], [1, 1], 5, null]) assert.throws(() => parseBelt(model(swinging(swing))), CatalogError);
  assert.throws(() => parseBelt(model({ parts: [swinging([1, 1, 1])] })), CatalogError);
  assert.deepEqual(parseWings(model(swinging([-45, 45, -4.5]))), model(swinging([-45, 45, -4.5])));
  assert.throws(() => parseWings(model(...Array(5).fill(swinging([1, 1, 1])))), CatalogError);
  for (const swing of [[46, 0, 0], [0, -46, 0], [1, 1], null]) assert.throws(() => parseWings(model(swinging(swing))), CatalogError);
  assert.throws(() => parseWings(model({ parts: [swinging([1, 1, 1])] })), CatalogError);
  assert.throws(() => parseHat(model(swinging([1, 1, 1]))), CatalogError);
  assert.throws(() => parseBuddy(model(swinging([1, 1, 1]))), CatalogError);

  // Emotes ohne eigene Texturen: beide Felder fallen weg wie bisher
  const emote = {
    id: "test",
    names,
    duration: 2,
    tracks: { right_arm: { keys: [{ t: 0, rot: [-90, 0, 0] }] } },
    props: [{ on: "right_arm", parts: [{ ...swinging([1, 1, 1]), texture: "lack" }] }],
  };
  assert.deepEqual(parseEmote(emote).props[0].parts, [{ color: "#7a1420", boxes: [[0, 0, 0, 1, 1, 1]] }]);
});

test("Emotes: Requisiten, Wurf, Geräusche und Verwandlung werden geprüft und bereinigt", () => {
  const ball = [{ color: "#FFFFFF", boxes: [[-1, -1, -1, 2, 2, 2]] }];
  const base = {
    id: "zauber",
    names: { en_us: "Magic" },
    duration: 2,
    tracks: { right_arm: { keys: [{ t: 0, rot: [-90, 0, 0] }] } },
  };
  const clean = [{ color: "#ffffff", boxes: [[-1, -1, -1, 2, 2, 2]] }];

  // ohne die neuen Felder bleibt alles wie bisher
  assert.deepEqual(parseEmote(base), base);

  const full = parseEmote({
    ...base,
    props: [{ on: "right_arm", from: 0, to: 0.6, at: [-1, 10, 0], rot: [0, 0, 0], scale: 1, parts: ball, extra: 1 }],
    throw: { t: 0.6, speed: 1.2, up: 0.1, gravity: 0.03, spin: 20, impact: "snow", parts: ball },
    sounds: [{ t: 0.6, sound: "snowball", loud: true }],
    costume: {
      hop: 1,
      parts: [
        { color: "#9a6a3c", boxes: [[-4, 6, -9, 8, 8, 18]] },
        { follow: "right_leg", at: [-2.5, 14, 7], color: "#6b4226", boxes: [[-1.5, 0, -1.5, 3, 10, 3]] },
      ],
      tracks: { right_leg: { cycle: 0.5, keys: [{ t: 0, rot: [0, 0, 0] }, { t: 0.25, rot: [-40, 0, 0] }] } },
    },
  });
  assert.deepEqual(full.props, [{ on: "right_arm", to: 0.6, at: [-1, 10, 0], rot: [0, 0, 0], parts: clean }]);
  assert.deepEqual(full.throw, { t: 0.6, speed: 1.2, up: 0.1, gravity: 0.03, spin: 20, impact: "snow", parts: clean });
  assert.deepEqual(full.sounds, [{ t: 0.6, sound: "snowball" }]);
  assert.deepEqual(full.costume, {
    hop: 1,
    hop_cycle: 0.5,
    parts: [
      { color: "#9a6a3c", boxes: [[-4, 6, -9, 8, 8, 18]] },
      { at: [-2.5, 14, 7], color: "#6b4226", boxes: [[-1.5, 0, -1.5, 3, 10, 3]], follow: "right_leg" },
    ],
    tracks: { right_leg: { cycle: 0.5, keys: [{ t: 0, rot: [0, 0, 0] }, { t: 0.25, rot: [-40, 0, 0] }] } },
  });

  // Fehler in einem der neuen Felder: das ganze Emote fällt weg (im Katalog wird es übersprungen)
  for (const broken of [
    { props: [{ on: "tail", parts: ball }] },
    { props: [{ on: "head", from: 1, to: 0.5, parts: ball }] },
    { props: Array(9).fill({ on: "head", parts: ball }) },
    { props: [{ on: "head", parts: [] }] },
    { throw: { parts: ball } },
    { throw: { t: 0.5, speed: 9, parts: ball } },
    { throw: { t: 0.5, impact: "explosion", parts: ball } },
    { sounds: [{ t: 0, sound: "creeper" }] },
    { costume: { parts: [] } },
    { costume: { parts: [{ follow: "tail", color: "#ffffff", boxes: [[0, 0, 0, 1, 1, 1]] }] } },
    { costume: { parts: [{ at: [0, 0, 0] }] } },
  ]) {
    assert.throws(() => parseEmote({ ...base, ...broken }), CatalogError, JSON.stringify(broken).slice(0, 60));
  }
});

test("Emotes: ganze Figur, Wege zwischen Schlüsselbildern, Texturen, Partikel und neue Geräusche", () => {
  const base = { id: "salto", names: { en_us: "Flip" }, duration: 2, tracks: { head: { keys: [{ t: 0, rot: [0, 0, 0] }] } } };
  const body = {
    pivot: 10,
    cycle: 1.2,
    keys: [
      { t: 0, pos: [0, 4, 0], rot: [0, 0, 0], curve: "out" },
      { t: 0.5, pos: [0, -20, 0], rot: [-360, 0, 0], curve: "bounce" },
    ],
  };
  const lack = { palette: { a: "#7a1420" }, rows: ["aa", "a."] };
  const plain = { color: "#ffffff", boxes: [[-1, -1, -1, 2, 2, 2]] };
  const cube = { ...plain, texture: "lack" };
  const particles = [{ kind: "portal", from: 0.2, to: 1, on: "right_arm", at: [-1, 10, 0], rate: 40, spread: 0 }, { kind: "spark" }];
  const sounds = ["whoosh", "boom", "portal", "chime", "step", "eat", "guitar"].map((sound, i) => ({ t: i / 4, sound }));
  const full = {
    ...base,
    body,
    textures: { lack },
    particles,
    sounds,
    props: Array(8).fill({ on: "head", parts: [cube] }),
    throw: { t: 0.6, parts: [cube] },
    costume: { parts: [{ ...cube, at: [0, 0, 0], follow: "head" }, { ...cube, texture: { front: "lack" } }] },
  };
  assert.deepEqual(parseEmote(full), full, "alles bleibt, wie es ist");
  assert.deepEqual(parseEmote(parseEmote(full)), full, "zweimal bereinigt ist einmal bereinigt");

  // Standards fallen weg, pos und rot werden ergänzt, Unbekanntes und Schwingen fällt weg
  assert.deepEqual(
    parseEmote({
      ...base,
      body: { pivot: 12, extra: 1, keys: [{ t: 0, curve: "sine" }] },
      textures: { lack },
      particles: [{ kind: "snow", from: 0, on: "body", farbe: 1 }],
      props: [{ on: "body", parts: [{ ...cube, swing: [99, 0, 0] }] }],
    }),
    {
      ...base,
      body: { keys: [{ t: 0, pos: [0, 0, 0], rot: [0, 0, 0] }] },
      textures: { lack },
      particles: [{ kind: "snow" }],
      props: [{ on: "body", parts: [cube] }],
    },
  );
  assert.equal(parseEmote({ ...base, particles: [], textures: {} }).particles, undefined);

  // curve geht vor "ease": auf einer gleichmäßigen Spur bleibt "sine" stehen, "linear" ist dort schon der Standard
  const keys = (...curves) => curves.map((curve, t) => ({ t, rot: [0, 0, 0], ...(curve ? { curve } : {}) }));
  const track = (ease, ...curves) => parseEmote({ ...base, tracks: { head: { ...(ease ? { ease } : {}), keys: keys(...curves) } } }).tracks.head.keys;
  assert.deepEqual(track("linear", "sine", "linear", "hold"), keys("sine", undefined, "hold"));
  assert.deepEqual(track(undefined, "sine", "linear", "in", "back"), keys(undefined, "linear", "in", "back"));

  for (const broken of [
    { tracks: { head: { keys: [{ t: 0, rot: [0, 0, 0], curve: "wild" }] } } },
    { tracks: {} },
    { body: [] },
    { body: {} },
    { body: { keys: [] } },
    { body: { keys: [{ t: 0, pos: [0, 65, 0] }] } },
    { body: { keys: [{ t: 0, rot: [1081, 0, 0] }] } },
    { body: { keys: [{ t: 0, pos: [0, 0] }] } },
    { body: { keys: [{ t: 0 }, { t: 0 }] } },
    { body: { cycle: 1, keys: [{ t: 1 }] } },
    { body: { pivot: 25, keys: [{ t: 0 }] } },
    { body: { keys: [{ t: 0, curve: 3 }] } },
    { particles: {} },
    { particles: Array(7).fill({ kind: "snow" }) },
    { particles: [{ kind: "explosion" }] },
    { particles: [{ kind: "snow", on: "tail" }] },
    { particles: [{ kind: "snow", rate: 41 }] },
    { particles: [{ kind: "snow", rate: 0 }] },
    { particles: [{ kind: "snow", spread: 33 }] },
    { particles: [{ kind: "snow", from: 1, to: 1 }] },
    { textures: { lack: { palette: {}, rows: ["a"] } } },
    { textures: { lack }, props: [{ on: "head", parts: [{ ...plain, texture: "samt" }] }] },
  ]) {
    assert.throws(() => parseEmote({ ...base, ...broken }), CatalogError, JSON.stringify(broken).slice(0, 80));
  }
});

test("Plätze: slot und covers werden geprüft, der übliche Platz steht nicht extra da", () => {
  const model = { id: "teil", names: { en_us: "x" }, parts: [{ color: "#ffffff", boxes: [[0, 0, 0, 1, 1, 1]] }] };
  assert.deepEqual(parseHat({ ...model, slot: "head" }), model);
  assert.deepEqual(parseHat({ ...model, slot: "face" }), { ...model, slot: "face" });
  assert.deepEqual(parseHat({ ...model, covers: ["face", "face", "head"] }), { ...model, covers: ["face"] });
  assert.deepEqual(parseHat({ ...model, slot: "top", covers: ["top"] }), { ...model, slot: "top" });
  assert.deepEqual(parseBelt({ ...model, slot: "hip", covers: ["neck"] }), model);
  for (const slot of ["neck", "back", "tail"]) assert.equal(parseBelt({ ...model, slot }).slot, slot);
  for (const wrong of [{ slot: "hip" }, { slot: null }, { covers: "face" }, { covers: ["neck"] }, { covers: Array(4).fill("face") }]) {
    assert.throws(() => parseHat({ ...model, ...wrong }), CatalogError, JSON.stringify(wrong));
  }
  assert.throws(() => parseBelt({ ...model, slot: "head" }), CatalogError);
});

test("Mehrere Cosmetics zugleich: je Platz eins, das erste steht für ältere Spiele im einzelnen Feld", async () => {
  const names = { en_us: "x" };
  const write = (file, key, items) => writeFileSync(file, JSON.stringify({ [key]: items }));
  const live = await openEvents();
  try {
    write(hatsFile, "hats", [
      { id: "test_cap", names, parts: testParts },
      { ...TEST_BUDDY, anchor: "shoulder" },
      { id: "m_helm", names, parts: testParts },
      { id: "m_brille", names, slot: "face", parts: testParts },
      { id: "m_ring", names, slot: "top", parts: testParts },
      { id: "m_haube", names, covers: ["face"], parts: testParts },
      { id: "m_teuer", names, slot: "face", reward: "nie_verdient", parts: testParts },
    ]);
    await live.next((e) => e.kind === "hats");
    write(beltsFile, "belts", [
      { id: "katana", names, parts: testParts },
      ...["neck", "back", "hip", "tail"].map((slot) => ({ id: `m_${slot}`, names, slot, parts: testParts })),
    ]);
    await live.next((e) => e.kind === "belts");
    write(buddiesFile, "buddies", [TEST_BUDDY, ...["m_eins", "m_zwei", "m_drei"].map((id) => ({ id, names, parts: testParts }))]);
    await live.next((e) => e.kind === "buddies");

    const uuid = uuidOf("Brotzeit");
    const lookup = async () => (await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid];
    const wear = async (worn) => {
      assert.equal((await setCape("Brotzeit", null, worn)).status, 200);
      return lookup();
    };

    // alles voll: drei Hüte, vier Körperteile, drei Buddys – Reihenfolge wie geschickt, Mützen zuerst im einzelnen Feld
    const buddies = [{ id: "m_eins", place: "hand" }, { id: "m_zwei", place: "head" }, { id: "m_drei", place: "follow" }];
    const hats = ["m_ring", "m_brille", "m_helm"];
    const belts = ["m_tail", "m_neck", "m_back", "m_hip"];
    const all = { hat: "m_helm", belt: "m_tail", buddy: buddies[0], hats, belts, buddies };
    assert.deepEqual(await wear({ hats, belts, buddies }), all);
    assert.deepEqual(await live.next((e) => e.uuid === uuid), { uuid, cape: all });

    // ohne Mütze steht der erste Hut im einzelnen Feld; das mitgeschickte einzelne Feld zählt neben einer Liste nicht
    assert.deepEqual(await wear({ hat: "m_helm", hats: ["m_ring", "m_brille"] }), { hat: "m_ring", hats: ["m_ring", "m_brille"] });
    // gleicher Platz, doppelt, unbekannt, nicht verdient, kein Text: fällt still weg
    assert.deepEqual(await wear({ hats: ["gibts_nicht", 7, null, "m_teuer", "m_helm", "test_cap", "m_helm", "m_ring"] }), { hat: "m_helm", hats: ["m_helm", "m_ring"] });
    // die Haube füllt das Gesicht mit aus – wer zuerst kommt, bleibt
    assert.deepEqual(await wear({ hats: ["m_haube", "m_brille", "m_ring"] }), { hat: "m_haube", hats: ["m_haube", "m_ring"] });
    assert.deepEqual(await wear({ hats: ["m_brille", "m_haube"] }), { hat: "m_brille", hats: ["m_brille"] });
    assert.deepEqual(await wear({ belts: ["m_hip", "katana", "m_neck"] }), { belt: "m_hip", belts: ["m_hip", "m_neck"] });
    assert.deepEqual(
      await wear({ buddies: [buddies[0], { id: "m_zwei", place: "hand" }, { id: "m_eins", place: "head" }, { id: "m_drei", place: "rucksack" }, buddies[1]] }),
      { buddy: buddies[0], buddies: [buddies[0], buddies[1]] },
    );

    // leere Liste: nichts – nur ein Buddy über der Schulter darf für ältere Spiele als Hut dastehen
    const shoulder = { id: "test_buddy", place: "shoulder" };
    assert.deepEqual(await wear({ hats: [], hat: "test_buddy", buddies: [shoulder] }), { hat: "test_buddy", buddy: shoulder, buddies: [shoulder] });
    assert.equal(await wear({ hats: [], hat: "m_helm", belts: [], belt: "m_hip", buddies: [], buddy: shoulder }), undefined);

    // älterer Client: schickt nur einzelne Felder – die Listen sind weg. Etwas anderes als eine Liste zählt nicht
    await wear({ hats, belts, buddies });
    assert.deepEqual(await wear({ hat: "m_brille", belt: "m_neck", buddy: buddies[1] }), { hat: "m_brille", belt: "m_neck", buddy: buddies[1] });
    assert.deepEqual(await wear({ hats: "m_ring", hat: "m_brille" }), { hat: "m_brille" });

    // übersteht einen Neustart
    await wear({ hats, belts, buddies });
    await new Promise((r) => setTimeout(r, 700)); // Speichern ist um 500 ms verzögert
    live.close();
    await stopServer();
    await startServer(serverPort, mojangPort);
    assert.deepEqual(await lookup(), all);
    await setCape("Brotzeit", null);
  } finally {
    live.close();
  }
});

test("Daten überstehen einen Neustart", async () => {
  await setCape("Salamander", { builtin: "neon" }, { belt: "katana" });
  await new Promise((r) => setTimeout(r, 700)); // Speichern ist um 500 ms verzögert
  await stopServer();
  await startServer(serverPort, mojangPort);
  assert.deepEqual((await call("POST", "/v1/capes/lookup", { uuids: [uuidOf("Salamander")] })).body.capes, {
    [uuidOf("Salamander")]: { builtin: "neon", belt: "katana" },
  });
});

test("Admin-Seite wird mit CSP ausgeliefert", async () => {
  const response = await fetch(`${base}/admin/`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-security-policy"), /script-src 'self'/);
  assert.match(await response.text(), /Salami Capes/);
  assert.equal((await fetch(`${base}/admin/app.js`)).status, 200);
  assert.equal((await fetch(`${base}/admin/../server.mjs`)).status, 404);
});

test("Admin-Seite ist als App installierbar", async () => {
  const manifest = await fetch(`${base}/admin/manifest.webmanifest`);
  assert.equal(manifest.status, 200);
  assert.match(manifest.headers.get("content-type"), /application\/manifest\+json/);
  assert.match(manifest.headers.get("content-security-policy"), /manifest-src 'self'; worker-src 'self'/);
  assert.ok((await manifest.json()).icons.some((icon) => icon.purpose === "maskable"));
  assert.match((await fetch(`${base}/admin/sw.js`)).headers.get("content-type"), /text\/javascript/);
  for (const icon of ["icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "badge-96.png"]) {
    const response = await fetch(`${base}/admin/${icon}`);
    assert.equal(response.status, 200, icon);
    assert.equal(response.headers.get("content-type"), "image/png");
  }
});

test("Admin-Sperre nach 10 falschen Schlüsseln", async () => {
  for (let i = 0; i < 10; i++) {
    await call("GET", "/v1/admin/me", undefined, { Authorization: `Bearer falsch-${i}` });
  }
  assert.equal((await call("GET", "/v1/admin/me", undefined, { Authorization: "Bearer falsch" })).status, 429);
  assert.equal((await admin("GET", "/v1/admin/me")).status, 200); // richtiger Schlüssel geht trotz Sperre
});

test("Beta-Tester: nur wer in beta-testers.json steht, Owner extra, Änderungen wirken ohne Neustart", async () => {
  const get = async (id) => (await fetch(`${base}/v1/beta/${id}`)).json();
  const a = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
  const b = "11111111-2222-3333-4444-555555555555";
  const c = "22222222-3333-4444-5555-666666666666";
  assert.deepEqual(await get(a), { beta: false, owner: false }, "ohne Datei niemand");
  writeFileSync(join(dataDir, "beta-testers.json"), JSON.stringify({ testers: { [a.toUpperCase()]: "Salamander", "kein-uuid": "x" }, owners: { [c]: "Brotzeit" } }));
  assert.deepEqual(await get(a), { beta: true, owner: false });
  assert.deepEqual(await get(a.toUpperCase()), { beta: true, owner: false }, "Großschreibung egal");
  assert.deepEqual(await get(b), { beta: false, owner: false });
  assert.deepEqual(await get(c), { beta: true, owner: true }, "Owner sind auch Tester");
  assert.equal((await fetch(`${base}/v1/beta/`)).status, 404);
  assert.equal((await fetch(`${base}/v1/beta/kaputt`)).status, 404);
  await new Promise((r) => setTimeout(r, 30));
  writeFileSync(join(dataDir, "beta-testers.json"), "kaputt");
  assert.deepEqual(await get(a), { beta: false, owner: false }, "kaputte Datei = niemand");
});

test("Prüfen im Launcher: nur wer auf der Liste steht, mit Mojang-Anmeldung, und sofort vorbei, wenn er herunterfällt", async () => {
  const file = join(dataDir, "cape-reviewers.json");
  const session = async (name, { join: join_ = true } = {}) => {
    const { body } = await call("POST", "/v1/auth/challenge");
    if (join_) joined.add(`${name}|${body.serverId}`);
    return call("POST", "/v1/review/session", { name, serverId: body.serverId });
  };
  const beta = async (name) => (await call("GET", `/v1/beta/${uuidOf(name)}`)).body.reviewer;
  assert.equal((await session("Salamander")).status, 403); // noch keine Liste
  writeFileSync(file, JSON.stringify({ reviewers: { [uuidOf("Salamander").toUpperCase()]: "Salamander" } }));
  assert.deepEqual([await beta("Salamander"), await beta("Brotzeit")], [true, undefined]);
  assert.equal((await session("Salamander", { join: false })).status, 401);
  assert.equal((await session("Brotzeit")).status, 403);

  const { status, body } = await session("Salamander");
  assert.equal(status, 200);
  const auth = { Authorization: `Bearer ${body.token}` };
  const png = (seed) => encodeRgba(64, 32, capePixels(64, seed).rgba).toString("base64");
  const [gut, schlecht] = [(await submitCape("Brotzeit", png(9001))).body.id, (await submitCape("Brotzeit", png(9002))).body.id];
  const list = await call("GET", "/v1/admin/capes?status=pending", undefined, auth);
  assert.ok([gut, schlecht].every((id) => list.body.capes.some((c) => c.id === id && c.submittedName === "Brotzeit")));
  assert.equal((await fetch(`${base}/v1/admin/img/${gut}.png`, { headers: auth })).status, 200);
  assert.equal((await fetch(`${base}/v1/admin/img/${gut}.png`)).status, 401);
  assert.equal((await call("POST", `/v1/admin/capes/${gut}/approve`, undefined, auth)).body.status, "approved");
  assert.equal((await call("POST", `/v1/admin/capes/${schlecht}/reject`, { reason: "Logo" }, auth)).body.status, "rejected");
  // Hat inzwischen jemand anders entschieden, gilt dessen Urteil
  assert.equal((await call("POST", `/v1/admin/capes/${schlecht}/approve?if=pending`, undefined, auth)).status, 409);
  const done = (await admin("GET", "/v1/admin/capes?status=approved")).body.capes.find((c) => c.id === gut);
  assert.equal(done.reviewedBy, "Salamander (Launcher)");
  // Ein Token für Emotes ist keins zum Prüfen
  const emote = await emoteSession("Salamander");
  const fremd = await call("GET", "/v1/admin/me", undefined, { Authorization: `Bearer ${emote.body.token}` });
  assert.ok([401, 429].includes(fremd.status)); // 429: ein früherer Test hat diese IP schon gesperrt

  writeFileSync(file, JSON.stringify({ reviewers: {} }));
  assert.equal((await call("GET", "/v1/admin/capes", undefined, auth)).status, 401);
});

test("Verkleidung: Deckname zeigt anderen zufällige freie Cosmetics und läuft ab", async () => {
  const uuid = "00000000-0000-4000-8000-00000000d15e";
  const arena = (body, token = APP_TOKEN + "-arena") => call("POST", "/v1/arena/disguise", body, { Authorization: `Bearer ${token}` });
  const seen = async () => (await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid] ?? null;
  assert.equal((await arena({ uuid, seed: "a" }, "falsch")).status, 401);
  assert.equal((await arena({ uuid, seed: "a" }, APP_TOKEN)).status, 401);
  assert.equal((await arena({ uuid: "x", seed: "a" })).status, 400);
  assert.equal((await arena({ uuid, seed: 5 })).status, 400);
  assert.equal(await seen(), null);
  const looks = new Set();
  const free = new Set();
  for (const kind of ["hats", "belts", "wings", "buddies"]) {
    for (const item of (await call("GET", `/v1/${kind}/catalog`)).body[kind]) if (!item.reward && !item.owners) free.add(item.id);
  }
  for (let i = 0; i < 24; i++) {
    const { status, body } = await arena({ uuid, seed: `nick${i}` });
    assert.equal(status, 200);
    assert.deepEqual(await seen(), body.look);
    for (const id of [body.look.hat, body.look.belt, body.look.wings, body.look.buddy?.id]) assert.ok(id === undefined || free.has(id), id);
    looks.add(JSON.stringify(body.look));
  }
  assert.ok(looks.size > 3, `nur ${looks.size} verschiedene`);
  const first = (await arena({ uuid, seed: "gleich" })).body.look;
  await arena({ uuid, seed: "anders" });
  assert.deepEqual((await arena({ uuid, seed: "gleich" })).body.look, first);
  assert.equal((await arena({ uuid, seed: null })).status, 200);
  assert.equal(await seen(), null);
  await arena({ uuid, seed: "ablauf" });
  assert.ok(await seen());
  for (let i = 0; i < 60 && (await seen()); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(await seen(), null);
});

test("Verkleidung ersetzt die eigenen Cosmetics nur nach außen und meldet sich live", async () => {
  const set = await setCape("Brotzeit", { builtin: "neon" }, { hats: [] });
  assert.equal(set.status, 200);
  const uuid = uuidOf("Brotzeit");
  const seen = async () => (await call("POST", "/v1/capes/lookup", { uuids: [uuid] })).body.capes[uuid] ?? null;
  const real = await seen();
  const stream = await openEvents();
  const { body } = await call("POST", "/v1/arena/disguise", { uuid, seed: "s" }, { Authorization: `Bearer ${APP_TOKEN}-arena` });
  assert.notEqual(body.look.builtin, "neon");
  assert.deepEqual((await stream.next((e) => e.uuid === uuid)).cape, body.look);
  await setCape("Brotzeit", { builtin: "prism" });
  assert.deepEqual(await seen(), body.look, "neue Auswahl bleibt verdeckt");
  await call("POST", "/v1/arena/disguise", { uuid, seed: null }, { Authorization: `Bearer ${APP_TOKEN}-arena` });
  const shown = (await stream.next((e) => e.uuid === uuid)).cape;
  assert.deepEqual(shown, { ...real, builtin: "prism" });
  stream.close();
});

test("Emotes: Gelenke (bend), Taille (waist) und Hälften (half) bleiben erhalten, Falsches fällt auf", () => {
  const emote = (mehr = {}, key = {}) => ({ id: "knick", names: { en_us: "Knick" }, duration: 1, tracks: { right_arm: { keys: [{ t: 0, rot: [0, 0, 0], ...key }] } }, ...mehr });
  const prop = { on: "right_arm", half: "upper", parts: [{ color: "#ffffff", boxes: [[0, 0, 0, 1, 1, 1]] }] };
  const gut = parseEmote(emote({ waist: { keys: [{ t: 0, rot: [90, -45, 60] }] }, props: [prop], particles: [{ kind: "note", half: "lower" }] }, { bend: [90, 30] }));
  assert.deepEqual(gut.tracks.right_arm.keys[0].bend, [90, 30]);
  assert.deepEqual(gut.waist.keys[0].rot, [90, -45, 60]);
  assert.equal(gut.props[0].half, "upper");
  assert.equal(gut.particles[0].half, "lower");
  assert.equal(parseEmote(emote({}, { bend: [40, 0] })).tracks.right_arm.keys[0].bend, 40);
  assert.equal("bend" in parseEmote(emote({}, { bend: 0 })).tracks.right_arm.keys[0], false);
  for (const falsch of [
    emote({}, { bend: 131 }), emote({}, { bend: -5 }), emote({}, { bend: "90" }), emote({}, { bend: [90, 200] }),
    emote({ waist: { keys: [{ t: 0, rot: [0, 50, 0] }] } }), emote({ waist: { keys: [{ t: 0 }] } }),
    emote({ props: [{ ...prop, half: "middle" }] }), emote({ props: [{ ...prop, on: "head" }] }),
    emote({ tracks: { head: { keys: [{ t: 0, rot: [0, 0, 0], bend: 20 }] } } }),
  ]) assert.throws(() => parseEmote(falsch));
});
