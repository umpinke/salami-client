// Tests für „Profile per Code teilen“: `node --test "server/capes/*test.mjs"`
// Startet server.mjs wie friends.test.mjs mit einem Schein-Mojang und einem leeren Datenordner.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { parseCode, profileProblem } from "./shares.mjs";

const PLAYERS = {
  Salamander: "0f1e2d3c4b5a69788796a5b4c3d2e1f0",
  Pepper_99: "11111111222233334444555555555555",
  Brotzeit: "22222222333344445555666666666666",
  Kaese: "33333333444455556666777777777777",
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
const dataDir = mkdtempSync(join(tmpdir(), "salami-shares-test-"));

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
      ADMIN_TOKENS: "leo:test-admin-token-1234567890",
      MOJANG_SESSION_URL: `http://127.0.0.1:${mojangPort}`,
      RATE_PER_MINUTE: "1000",
      FRIENDS_RATE_PER_MINUTE: "10000",
      SHARES_RATE_PER_MINUTE: "10000",
      SHARES_PER_PLAYER: "4",
      SHARES_PER_HOUR: "12",
      SHARES_WRONG_CODES: "5",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  child.stdout.resume();
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${base}/health`)).ok) return;
    } catch {}
    await sleep(50);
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const uuidOf = (name) => PLAYERS[name].replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");

async function call(method, path, body, token) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json() };
}

/** Wie salami-core: Challenge holen, bei „Mojang“ anmelden, Freunde-Sitzung holen. */
async function login(name, { join = true } = {}) {
  const { body } = await call("POST", "/v1/auth/challenge");
  if (join) joined.add(`${name}|${body.serverId}`);
  return call("POST", "/v1/friends/session", { name, serverId: body.serverId });
}

/** Angemeldeter Spieler mit Abkürzungen für die API. */
async function player(name) {
  const res = await login(name);
  assert.equal(res.status, 200);
  const p = {
    ...res.body,
    get: (path) => call("GET", path, undefined, p.token),
    post: (path, body) => call("POST", path, body, p.token),
  };
  return p;
}

// ------------------------------------------------------------------ Tests

const SODIUM = { kind: "mod", enabled: true, display_name: "Sodium", source: { type: "modrinth", project_id: "AANobbMI", version_id: "tFw0iWAk", file_name: "sodium.jar" } };
const JEI = { kind: "mod", enabled: true, display_name: "JEI", source: { type: "curse_forge", project_id: "238222", file_id: "5846880", file_name: "jei.jar" } };
const DATA = { name: "PvP", game_version: "1.21.11", loader: "fabric", loader_version: null, description: null, mods: [SODIUM, JEI], contents: [] };
let leo, pepper, brot, kaese;
const share = (p, extra) => p.post("/v1/shares", { kind: "profile", name: "PvP", access: "everyone", data: DATA, ...extra });
const open = (p, code, extra) => p.post("/v1/shares/open", { code, ...extra });
const wipe = async (p) => {
  for (const s of (await p.get("/v1/shares")).body.shares) await p.post("/v1/shares/delete", { code: s.code });
};

test("Anmelden und befreunden", async () => {
  [leo, pepper, brot, kaese] = await Promise.all(["Salamander", "Pepper_99", "Brotzeit", "Kaese"].map(player));
  await leo.post("/v1/friends/request", { name: "Pepper_99" });
  assert.equal((await pepper.post("/v1/friends/request", { name: "Salamander" })).body.status, "friends");
});

test("ohne Anmeldung geht nichts", async () => {
  for (const [m, p] of [["GET", "/v1/shares"], ["POST", "/v1/shares"], ["POST", "/v1/shares/open"]]) {
    assert.equal((await call(m, p, m === "POST" ? {} : undefined)).status, 401);
  }
});

test("alle mit dem Code: jeder bekommt genau den Inhalt, Schreibweise egal", async () => {
  const { status, body } = await share(leo);
  assert.equal(status, 200);
  assert.match(body.code, /^[2-9A-HJ-KM-NP-TV-Z]{4}-[2-9A-HJ-KM-NP-TV-Z]{4}$/);
  for (const [p, code] of [[brot, body.code], [kaese, ` ${body.code.toLowerCase().replace("-", " ")} `], [pepper, body.code.replace("-", "")]]) {
    const got = await open(p, code, { kind: "profile" });
    assert.equal(got.status, 200);
    assert.deepEqual(got.body, { kind: "profile", name: "PvP", from: { uuid: uuidOf("Salamander"), name: "Salamander" }, data: DATA });
  }
  await open(leo, body.code); // der eigene zählt nicht mit
  assert.equal((await leo.get("/v1/shares")).body.shares[0].uses, 3);
  await wipe(leo);
});

test("nur Freunde: Freund ja, Fremder nein – und nach dem Ende der Freundschaft auch der Freund nicht mehr", async () => {
  const { code } = (await share(leo, { access: "friends" })).body;
  assert.equal((await open(pepper, code)).status, 200);
  const denied = await open(brot, code);
  assert.equal(denied.status, 403);
  assert.equal(denied.body.data, undefined);
  assert.equal((await open(leo, code)).status, 200);
  await leo.post("/v1/friends/remove", { uuid: uuidOf("Pepper_99") });
  assert.equal((await open(pepper, code)).status, 403);
  await wipe(leo);
});

test("nur bestimmte Leute, und die Freigabe lässt sich ändern", async () => {
  const made = await share(leo, { access: "people", people: ["brotzeit"] });
  assert.deepEqual(made.body.people, [{ uuid: uuidOf("Brotzeit"), name: "Brotzeit" }]);
  const { code } = made.body;
  assert.equal((await open(brot, code)).status, 200);
  assert.equal((await open(kaese, code)).status, 403);
  assert.equal((await leo.post("/v1/shares/update", { code, access: "people", people: ["Kaese"] })).status, 200);
  assert.equal((await open(brot, code)).status, 403);
  assert.equal((await open(kaese, code)).status, 200);
  assert.equal((await leo.post("/v1/shares/update", { code, access: "everyone" })).status, 200);
  assert.equal((await open(brot, code)).status, 200);
  // unbekannte Spieler, leere Liste, nur man selbst
  assert.equal((await share(leo, { access: "people", people: ["Niemand"] })).status, 404);
  assert.equal((await share(leo, { access: "people", people: [] })).status, 400);
  assert.equal((await share(leo, { access: "people", people: ["Salamander"] })).status, 400);
  assert.equal((await share(leo, { access: "irgendwer" })).status, 400);
  await wipe(leo);
});

test("fremde Codes kann man weder sehen noch ändern noch löschen", async () => {
  const { code } = (await share(leo)).body;
  assert.deepEqual((await brot.get("/v1/shares")).body.shares, []);
  assert.equal((await brot.post("/v1/shares/update", { code, access: "friends" })).status, 404);
  assert.equal((await brot.post("/v1/shares/delete", { code })).status, 404);
  assert.equal((await open(brot, code)).status, 200);
  await wipe(leo);
  assert.equal((await open(brot, code)).status, 404);
  assert.deepEqual(readdirSync(join(dataDir, "shares")), []);
});

test("falsche Art: der Code sagt, wo er hingehört", async () => {
  const { code } = (await share(leo, { kind: "settings" })).body;
  const wrong = await open(brot, code, { kind: "profile" });
  assert.equal(wrong.status, 409);
  assert.match(wrong.body.error, /im Spiel/);
  await wipe(leo);
});

test("Grenzen: Größe, Anzahl, Eingaben", async () => {
  assert.equal((await share(leo, { data: { x: "a".repeat(513 * 1024) } })).status, 413);
  assert.equal((await share(leo, { data: [1] })).status, 400);
  assert.equal((await share(leo, { kind: "virus" })).status, 400);
  assert.equal((await share(leo, { name: " \u0000§ " })).status, 400);
  for (let i = 0; i < 4; i++) assert.equal((await share(kaese)).status, 200);
  assert.equal((await share(kaese)).status, 409);
  await wipe(kaese);
});

test("Codes durchprobieren wird gebremst", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await open(pepper, "2222-222" + (i + 2))).status, 404);
  assert.equal((await open(pepper, "2222-2222")).status, 429);
});

test("Codes überleben einen Neustart", async () => {
  const { code } = (await share(leo)).body;
  await stopServer();
  await startServer(serverPort, mojangPort);
  assert.deepEqual((await open(brot, code)).body.data, DATA);
  assert.equal(Object.keys(JSON.parse(readFileSync(join(dataDir, "shares.json"), "utf-8"))).length, 1);
});

test("Profile nennen nur Mods von Modrinth und CurseForge – keine Adressen, keine Dateien", async () => {
  const fremd = (source) => ({ kind: "mod", enabled: true, display_name: "Sodium Extra FPS", source });
  const boese = [
    fremd({ type: "url", url: "https://github.com/x/y/releases/download/v1/fps.jar", file_name: "fps.jar" }),
    fremd({ type: "local", file_name: "fps.jar" }),
    fremd({ type: "maven", coordinates: "a:b:c", repository_url: "https://example.org/m2" }),
    fremd({ type: "embedded", name: "fps" }),
    fremd({ type: "Modrinth", project_id: "p", version_id: "v", file_name: "f.jar" }),
    fremd({ type: ["modrinth"] }),
    fremd(null),
    { kind: "mod" },
    "sodium",
    null,
    [SODIUM],
  ];
  await wipe(brot);
  for (const eintrag of boese) {
    for (const liste of ["mods", "contents"]) {
      const res = await share(brot, { data: { ...DATA, [liste]: [SODIUM, eintrag] } });
      assert.equal(res.status, 400, `${liste}: ${JSON.stringify(eintrag)}`);
      assert.match(res.body.error, /Modrinth und CurseForge/);
    }
  }
  for (const liste of [{ 0: SODIUM }, "sodium", 7, true]) {
    assert.equal((await share(brot, { data: { ...DATA, mods: liste } })).status, 400, JSON.stringify(liste));
    assert.equal((await share(brot, { data: { ...DATA, contents: liste } })).status, 400, JSON.stringify(liste));
  }
  assert.equal((await brot.get("/v1/shares")).body.shares.length, 0); // nichts davon wurde angelegt
  // Was der Launcher wirklich schickt, geht weiter: neuer Launcher, alter Launcher (ohne contents, mit eigenen Feldern), leeres Profil.
  const alt = { name: "PvP", game_version: "1.21.11", loader: "fabric", mods: [{ enabled: true, source: { ...SODIUM.source, download_url: "https://cdn.modrinth.com/data/AANobbMI/versions/tFw0iWAk/sodium.jar", file_hash_sha1: "da39a3ee5e6b4b0d3255bfef95601890afd80709" } }], disabled_norisk_mods_detailed: [], settings: { use_overwrite_loader_version: false } };
  for (const data of [DATA, alt, { ...DATA, mods: [], contents: null }, { name: "leer", game_version: "1.21.11", loader: "vanilla" }]) {
    const res = await share(brot, { data });
    assert.equal(res.status, 200, JSON.stringify(data));
    assert.deepEqual((await open(kaese, res.body.code)).body.data, data);
    await wipe(brot);
  }
  // Einstellungs-Profile aus dem Mod-Menü sind nicht betroffen.
  assert.equal((await share(brot, { kind: "settings", data: { mods: [{ id: "zoom" }], contents: "egal" } })).status, 200);
  await wipe(brot);
});

test("ein von Hand abgelegter Inhalt mit fremder Quelle wird nicht ausgeliefert", async () => {
  const vorher = new Set(readdirSync(join(dataDir, "shares")));
  const { status, body } = await share(brot);
  assert.equal(status, 200);
  const [datei] = readdirSync(join(dataDir, "shares")).filter((d) => !vorher.has(d));
  const inhalt = JSON.parse(readFileSync(join(dataDir, "shares", datei), "utf-8"));
  inhalt.mods.push({ kind: "mod", source: { type: "url", url: "https://github.com/x/y/z.jar", file_name: "z.jar" } });
  writeFileSync(join(dataDir, "shares", datei), JSON.stringify(inhalt));
  assert.equal((await open(kaese, body.code)).status, 404);
  assert.equal((await brot.get("/v1/shares")).body.shares.length, 0); // der Code ist danach weg
  assert.equal((await open(kaese, body.code)).status, 404);
});

test("profileProblem", () => {
  assert.equal(profileProblem(DATA), null);
  assert.equal(profileProblem({}), null);
  assert.match(profileProblem({ mods: [{ source: { type: "url" } }] }), /Modrinth/);
  assert.match(profileProblem({ contents: {} }), /ungültige/);
});

test("parseCode", () => {
  assert.equal(parseCode("abcd-efgh"), "ABCDEFGH");
  for (const bad of ["ABCD-EFG", "ABCD-EFGO", "../../etc", null, 12345678, "ABCDEFGHJ"]) assert.equal(parseCode(bad), null);
});
