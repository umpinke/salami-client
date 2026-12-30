/**
 * Profile per Code teilen – wird von server.mjs eingebunden (createShares).
 *
 * Wer teilt, bekommt einen Code (ABCD-EFGH) und legt fest, wer ihn einlösen darf: alle, die den Code
 * haben („everyone“), nur die eigenen Freunde („friends“) oder nur bestimmte Spieler („people“).
 * Geprüft wird beim Einlösen, nicht beim Anlegen: Endet eine Freundschaft, gilt der Code für den
 * anderen nicht mehr. Angemeldet wird mit demselben Token wie bei Freunde und Chat.
 *
 * Zwei Arten (`kind`): „profile“ (Launcher-Profil: Version, Loader, Liste der Mods – keine Dateien)
 * und „settings“ (Einstellungs-Profil aus dem Mod-Menü). Der Server prüft Größe und Form; was
 * davon übernommen wird, entscheiden Launcher und Mod beim Einlösen selbst. Bei „profile“ dürfen die
 * Einträge nur auf Mods bei Modrinth und CurseForge verweisen (siehe profileProblem).
 *
 * Gespeichert in DATA_DIR/shares.json: code → { id, kind, name, from, access, people, at, expires, uses }
 * und je Code der Inhalt in DATA_DIR/shares/<id>.json.
 */
import { randomBytes, randomInt } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DAY_MS = 86_400_000;
const KINDS = new Set(["profile", "settings"]);
const ACCESS = new Set(["everyone", "friends", "people"]);
/** Ohne 0/O, 1/I/L und U: gut vorzulesen und abzutippen. 8 Zeichen = rund 650 Milliarden Codes. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH = 8;
const PLAYER_NAME = /^[A-Za-z0-9_]{1,16}$/;
const MAX_NAME = 64;
const MAX_PEOPLE = 50;
const HOUR_MS = 3_600_000;
const GUESS_WINDOW_MS = 600_000;
/** Steuerzeichen und das Minecraft-Formatierungszeichen § */
const STRIP = /[\u0000-\u001f\u007f-\u009f§]/g;

/** „abcd efgh“, „ABCD-EFGH“ … → „ABCDEFGH“; null, wenn es kein Code sein kann. */
/** Listen eines Launcher-Profils, aus denen der Launcher beim Einlösen Inhalte übernimmt. */
const PROFILE_LISTS = ["mods", "contents"];
const PROFILE_SOURCES = new Set(["modrinth", "curse_forge"]);

/**
 * Ein geteiltes Profil nennt nur Mods bei Modrinth und CurseForge; der Launcher schlägt sie dort neu nach.
 * Alles andere (freie Adressen, eigene Dateien, Maven) gehört nicht in einen Code. Gibt den Grund zurück oder null.
 */
export function profileProblem(data) {
  for (const key of PROFILE_LISTS) {
    const list = data[key];
    if (list === undefined || list === null) continue;
    if (!Array.isArray(list)) return "Das Profil hat eine ungültige Mod-Liste";
    for (const entry of list) {
      const source = entry !== null && typeof entry === "object" ? entry.source : undefined;
      const type = source !== null && typeof source === "object" ? source.type : undefined;
      if (typeof type !== "string" || !PROFILE_SOURCES.has(type)) return "Über einen Code lassen sich nur Mods von Modrinth und CurseForge teilen";
    }
  }
  return null;
}

export function parseCode(raw) {
  const code = typeof raw === "string" ? raw.toUpperCase().replace(/[\s-]/g, "") : "";
  return code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c)) ? code : null;
}
export const formatCode = (code) => `${code.slice(0, 4)}-${code.slice(4)}`;

/**
 * @param {object} deps wie bei createFriends, dazu
 * @param {(req: object) => {uuid: string, name: string}} deps.authenticate  Token prüfen (401)
 * @param {(a: string, b: string) => boolean} deps.areFriends
 * @param {(name: string) => string | null} deps.findUser   Spieler per Name, der sich schon einmal angemeldet hat
 * @param {(uuid: string) => string} deps.nameOf
 */
export function createShares({ dataDir, env, HttpError, send, readJson, rateLimited, authenticate, areFriends, findUser, nameOf }) {
  const FILE = join(dataDir, "shares.json");
  const DIR = join(dataDir, "shares");
  const TTL_MS = env("SHARES_DAYS", 90) * DAY_MS;
  const MAX_BYTES = env("SHARES_MAX_KB", 512) * 1024;
  const MAX_PER_PLAYER = env("SHARES_PER_PLAYER", 20);
  const MAX_TOTAL = env("SHARES_TOTAL", 20_000);
  const CREATE_PER_HOUR = env("SHARES_PER_HOUR", 20);
  /** So viele falsche Codes darf ein Spieler in 10 Minuten eingeben (gegen Durchprobieren). */
  const WRONG_CODES = env("SHARES_WRONG_CODES", 15);
  const RATE_PER_MINUTE = env("SHARES_RATE_PER_MINUTE", 60);
  const SAVE_RETRY_MS = env("SAVE_RETRY_MS", 30_000);

  mkdirSync(DIR, { recursive: true });
  /** @type {Map<string, object>} */
  const shares = new Map(existsSync(FILE) ? Object.entries(JSON.parse(readFileSync(FILE, "utf-8"))) : []);
  // Dateien ohne Eintrag (Absturz zwischen Anlegen und Speichern) wegräumen
  const known = new Set([...shares.values()].map((s) => `${s.id}.json`));
  for (const file of readdirSync(DIR)) if (!known.has(file)) rmSync(join(DIR, file), { force: true });

  let saveTimer = null;
  function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = null;
    const tmp = `${FILE}.tmp`;
    try {
      writeFileSync(tmp, JSON.stringify(Object.fromEntries(shares)));
      renameSync(tmp, FILE);
    } catch (e) {
      console.error(`[salami-capes] shares.json nicht gespeichert (${e.code ?? e.message}), neuer Versuch in ${SAVE_RETRY_MS / 1000} s`);
      saveTimer = setTimeout(saveNow, SAVE_RETRY_MS);
    }
  }
  function scheduleSave() {
    if (!saveTimer) saveTimer = setTimeout(saveNow, 500);
  }

  const contentFile = (share) => join(DIR, `${share.id}.json`);
  function drop(code) {
    const share = shares.get(code);
    if (!share) return;
    shares.delete(code);
    rmSync(contentFile(share), { force: true });
    scheduleSave();
  }

  /** uuid → Zeitpunkte */
  const created = new Map();
  const wrong = new Map();
  const recent = (map, uuid, windowMs) => {
    const now = Date.now();
    const times = (map.get(uuid) ?? []).filter((t) => now - t < windowMs);
    map.set(uuid, times);
    return times;
  };

  function newCode() {
    for (;;) {
      let code = "";
      for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
      if (!shares.has(code)) return code;
    }
  }

  /** Was der Besitzer von seinem Code sieht. */
  const view = (code, s) => ({
    code: formatCode(code),
    kind: s.kind,
    name: s.name,
    access: s.access,
    people: s.people.map((uuid) => ({ uuid, name: nameOf(uuid) })),
    at: s.at,
    expires: new Date(s.expires).toISOString(),
    uses: s.uses,
  });

  /** Zugriff aus der Anfrage: { access, people } – Spieler per Name, nur solche, die es hier schon gibt. */
  function parseAccess(body, me) {
    if (!ACCESS.has(body.access)) throw new HttpError(400, "access fehlt oder ungültig");
    if (body.access !== "people") return { access: body.access, people: [] };
    if (!Array.isArray(body.people) || body.people.length === 0) throw new HttpError(400, "Wähle mindestens einen Spieler aus");
    if (body.people.length > MAX_PEOPLE) throw new HttpError(400, `höchstens ${MAX_PEOPLE} Spieler pro Code`);
    const people = new Set();
    for (const raw of body.people) {
      const name = typeof raw === "string" ? raw.trim() : "";
      if (!PLAYER_NAME.test(name)) throw new HttpError(400, "ungültiger Spielername");
      const uuid = findUser(name);
      if (!uuid) throw new HttpError(404, `${name} hat den Salami Client noch nicht benutzt`);
      if (uuid !== me.uuid) people.add(uuid);
    }
    if (people.size === 0) throw new HttpError(400, "Wähle mindestens einen Spieler aus");
    return { access: "people", people: [...people] };
  }

  /** Eigener Code aus der Anfrage. Fremde Codes sehen aus, als gäbe es sie nicht. */
  function own(body, me) {
    const code = parseCode(body.code);
    const share = code && shares.get(code);
    if (!share || share.from !== me.uuid) throw new HttpError(404, "Diesen Code gibt es nicht (mehr)");
    return [code, share];
  }

  const mine = (me) => [...shares].filter(([, s]) => s.from === me.uuid && s.expires > Date.now()).sort((a, b) => (a[1].at < b[1].at ? 1 : -1));

  async function handleCreate(req, res, me) {
    const body = await readJson(req, MAX_BYTES + 8192);
    if (!KINDS.has(body.kind)) throw new HttpError(400, "kind fehlt oder ungültig");
    const name = (typeof body.name === "string" ? body.name : "").replace(STRIP, "").trim().slice(0, MAX_NAME);
    if (!name) throw new HttpError(400, "name fehlt");
    if (!body.data || typeof body.data !== "object" || Array.isArray(body.data)) throw new HttpError(400, "data fehlt oder ungültig");
    const problem = body.kind === "profile" ? profileProblem(body.data) : null;
    if (problem) throw new HttpError(400, problem);
    const content = JSON.stringify(body.data);
    if (Buffer.byteLength(content) > MAX_BYTES) throw new HttpError(413, "Das Profil ist zu groß zum Teilen");
    const { access, people } = parseAccess(body, me);
    if (mine(me).length >= MAX_PER_PLAYER) throw new HttpError(409, `Du hast schon ${MAX_PER_PLAYER} Codes – lösche erst einen alten`);
    if (shares.size >= MAX_TOTAL) throw new HttpError(503, "Gerade lassen sich keine neuen Codes anlegen");
    const times = recent(created, me.uuid, HOUR_MS);
    if (times.length >= CREATE_PER_HOUR) throw new HttpError(429, "Zu viele neue Codes – versuch es später nochmal");
    times.push(Date.now());

    const code = newCode();
    const share = { id: randomBytes(16).toString("hex"), kind: body.kind, name, from: me.uuid, access, people, at: new Date().toISOString(), expires: Date.now() + TTL_MS, uses: 0 };
    writeFileSync(contentFile(share), content);
    shares.set(code, share);
    scheduleSave();
    send(res, 200, view(code, share));
  }

  async function handleUpdate(req, res, me) {
    const body = await readJson(req, 8192);
    const [code, share] = own(body, me);
    Object.assign(share, parseAccess(body, me));
    scheduleSave();
    send(res, 200, view(code, share));
  }

  async function handleDelete(req, res, me) {
    const [code] = own(await readJson(req, 8192), me);
    drop(code);
    send(res, 200, { ok: true });
  }

  function allowed(share, uuid) {
    if (share.from === uuid || share.access === "everyone") return true;
    return share.access === "friends" ? areFriends(share.from, uuid) : share.people.includes(uuid);
  }

  /** Code einlösen. Per POST, damit Codes nicht in Zugriffs-Protokollen stehen. */
  async function handleOpen(req, res, me) {
    const body = await readJson(req, 8192);
    const misses = recent(wrong, me.uuid, GUESS_WINDOW_MS);
    if (misses.length >= WRONG_CODES) throw new HttpError(429, "Zu viele falsche Codes – warte ein paar Minuten");
    const code = parseCode(body.code);
    const share = code && shares.get(code);
    if (!share || share.expires <= Date.now()) {
      misses.push(Date.now());
      throw new HttpError(404, "Diesen Code gibt es nicht (mehr)");
    }
    if (!allowed(share, me.uuid)) {
      throw new HttpError(403, share.access === "friends" ? `Diesen Code können nur Freunde von ${nameOf(share.from)} benutzen` : "Dieser Code ist nicht für dich freigegeben");
    }
    // z. B. ein Launcher-Profil im Spiel eingegeben: gleich sagen, wo der Code hingehört
    if (KINDS.has(body.kind) && body.kind !== share.kind) {
      throw new HttpError(409, share.kind === "profile" ? "Das ist der Code für ein Launcher-Profil – gib ihn im Launcher unter „Profile“ ein" : "Das ist der Code für ein Einstellungs-Profil – gib ihn im Spiel im Salami-Menü unter „Profile“ ein");
    }
    let data;
    try {
      data = JSON.parse(readFileSync(contentFile(share), "utf-8"));
    } catch {
      drop(code);
      throw new HttpError(404, "Diesen Code gibt es nicht (mehr)");
    }
    if (share.kind === "profile" && (!data || typeof data !== "object" || Array.isArray(data) || profileProblem(data))) {
      drop(code);
      throw new HttpError(404, "Diesen Code gibt es nicht (mehr)");
    }
    if (share.from !== me.uuid) {
      share.uses++;
      scheduleSave();
    }
    send(res, 200, { kind: share.kind, name: share.name, from: { uuid: share.from, name: nameOf(share.from) }, data });
  }

  const routes = new Map([
    ["GET /v1/shares", (req, res, me) => send(res, 200, { shares: mine(me).map(([code, s]) => view(code, s)), max: MAX_PER_PLAYER })],
    ["POST /v1/shares", handleCreate],
    ["POST /v1/shares/update", handleUpdate],
    ["POST /v1/shares/delete", handleDelete],
    ["POST /v1/shares/open", handleOpen],
  ]);

  /** Alles unter /v1/shares. */
  async function route(req, res, url, ip) {
    if (rateLimited("shares", ip, RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    const handler = routes.get(`${req.method} ${url.pathname}`);
    if (!handler) return send(res, 404, { error: "nicht gefunden" });
    return handler(req, res, authenticate(req));
  }

  /** Abgelaufene Codes samt Inhalt löschen. */
  function sweep(now = Date.now()) {
    for (const [code, share] of [...shares]) if (share.expires <= now) drop(code);
    for (const uuid of [...created.keys()]) if (recent(created, uuid, HOUR_MS).length === 0) created.delete(uuid);
    for (const uuid of [...wrong.keys()]) if (recent(wrong, uuid, GUESS_WINDOW_MS).length === 0) wrong.delete(uuid);
  }
  sweep();

  /** Beim Beenden: ausstehendes Speichern sofort erledigen. */
  function flush() {
    if (saveTimer) saveNow();
  }

  return { route, sweep, flush };
}
