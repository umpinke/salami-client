#!/usr/bin/env node
/**
 * Prüfstand für alles, was der Launcher bei den Salami-Diensten macht: Schein-Mojang, Cape-Server (mit Freunden,
 * Chat, Anrufen und Teilen), Online-Zähler und App-Server, je mit leerem Ordner und auf einem freien Port. Davor
 * sitzt ein Verteiler mit denselben Wegen wie im Netz (`/`, `/capes`, `/app`), der mitschreibt und stören kann.
 * Nie echte Server: Alles bleibt auf 127.0.0.1.
 *
 *   node werkzeug/dienste.mjs                 läuft bis Strg+C oder bis die Standardeingabe endet
 *   node werkzeug/dienste.mjs -- <befehl …>   startet den Befehl mit SALAMI_DIENSTE und SALAMI_MOJANG_SITZUNG,
 *                                             räumt auf und gibt dessen Ergebnis zurück
 *
 * Erste Zeile der Ausgabe: {"dienste":"http://127.0.0.1:…","mojang":"http://127.0.0.1:…/mojang","steuer":"…/steuer"}
 *
 * Anmelden: Das Minecraft-Token eines Spielers heißt hier `pruef-<Name>`; die UUID nennt der Launcher beim Beitritt.
 *
 * Steuern (POST mit JSON, außer `protokoll`):
 *   GET  /steuer/protokoll   {anfragen:[{methode,weg,status,anmeldung,browser}]}; mit ?leeren=1 danach leer
 *   POST /steuer/stoerung    {weg:"/capes/v1/friends", status?:503, kopf?:{}, text?:"…", trennen?:true, warten?:ms, mal?:n}
 *                            für Wege, die so beginnen; {weg:"…", aus:true} oder {} (alle) beendet sie
 *   POST /steuer/trennen     {weg:"/capes/v1/friends/events"}: offene Antworten dieses Wegs abreißen lassen
 *   POST /steuer/cape        {id, entscheidung:"approve"|"reject", grund?}
 *   POST /steuer/pruefer     {uuids:[…]}: wer im Launcher Capes prüfen darf
 *   POST /steuer/koppeln     {code, geraet}: spielt das Handy, liefert {token,uuid,name}
 *   POST /steuer/belohnung   {uuid, reward}
 *   POST /steuer/punkte      {uuid, punkte}: dem Spieler Salami-Punkte schenken
 *   POST /steuer/neustart    {dienst:"capes"|"app"|"online"}: beenden und mit demselben Ordner neu starten
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { connect } from "node:net";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const hier = dirname(fileURLToPath(import.meta.url));
const SERVER = resolve(hier, "../../server");
const APP_SERVER = process.env.SALAMI_APP_SERVER || join(homedir(), "projekte/salami-app/server/server.mjs");
const ADMIN = "pruefstand-admin-1234567890";
const APP_SCHLUESSEL = "pruefstand-app-1234567890";
/** Hier laufen die echten Dienste. */
const TABU = new Set([8787, 8788, 8790]);

const trenner = process.argv.indexOf("--");
const befehl = trenner < 0 ? null : process.argv.slice(trenner + 1);
const daten = mkdtempSync(join(tmpdir(), "salami-pruefstand-"));
/** Name → { ziel, prozess, port } */
const dienste = {};
let endet = false;

// ------------------------------------------------------------------ Schein-Mojang

/** `Name|serverId` → UUID ohne Striche; gilt einmal */
const beigetreten = new Map();

async function mojang(req, res, weg, url) {
  if (req.method === "POST" && weg === "/session/minecraft/join") {
    const { accessToken, selectedProfile, serverId } = JSON.parse((await koerper(req)).toString() || "{}");
    const name = /^pruef-([A-Za-z0-9_]{1,16})$/.exec(accessToken ?? "")?.[1];
    if (!name || !/^[0-9a-f]{32}$/.test(selectedProfile ?? "")) return json(res, 403, { error: "ForbiddenOperationException" });
    beigetreten.set(`${name}|${serverId}`, selectedProfile);
    res.writeHead(204);
    return res.end();
  }
  if (req.method === "GET" && weg === "/session/minecraft/hasJoined") {
    const name = url.searchParams.get("username");
    const wer = `${name}|${url.searchParams.get("serverId")}`;
    const id = beigetreten.get(wer);
    beigetreten.delete(wer);
    if (id) return json(res, 200, { id, name, properties: [] });
    res.writeHead(204);
    return res.end();
  }
  json(res, 404, { error: "nicht gefunden" });
}

// ------------------------------------------------------------------ Dienste

async function freierPort() {
  for (;;) {
    const probe = createServer();
    await new Promise((ok, nein) => probe.once("error", nein).listen(0, "127.0.0.1", ok));
    const { port } = probe.address();
    await new Promise((ok) => probe.close(ok));
    if (!TABU.has(port)) return port;
  }
}

/** Nur das Nötigste aus der Umgebung: Kein Schlüssel eines echten Dienstes rutscht hinein. */
const umgebung = { PATH: process.env.PATH, HOME: daten, TMPDIR: tmpdir(), LANG: process.env.LANG ?? "C.UTF-8" };

async function starten(name) {
  const dienst = dienste[name];
  const prozess = spawn(process.execPath, [dienst.datei], {
    env: { ...umgebung, ...dienst.env, HOST: "127.0.0.1", PORT: String(dienst.port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  dienst.prozess = prozess;
  let ausgabe = "";
  await new Promise((ok, nein) => {
    const lesen = (stueck) => {
      ausgabe = (ausgabe + stueck).slice(-4000);
      if (process.env.PRUEFSTAND_LAUT) process.stderr.write(`[${name}] ${stueck}`);
      if (ausgabe.includes("listening")) ok();
    };
    prozess.stdout.on("data", lesen);
    prozess.stderr.on("data", lesen);
    prozess.once("error", nein);
    prozess.once("exit", (code) => nein(new Error(`${name} endete mit ${code}:\n${ausgabe}`)));
  });
}

const beenden = (name) =>
  new Promise((ok) => {
    const { prozess } = dienste[name];
    if (!prozess || prozess.exitCode !== null || prozess.signalCode !== null) return ok();
    const hart = setTimeout(() => prozess.kill("SIGKILL"), 4000);
    prozess.once("exit", () => {
      clearTimeout(hart);
      ok();
    });
    prozess.kill("SIGTERM");
  });

// ------------------------------------------------------------------ Verteiler

let protokoll = [];
/** { weg, status, kopf, text, trennen, warten, mal } */
let stoerungen = [];
/** offene Antworten: { weg, res } */
const offen = new Set();

const json = (res, status, inhalt) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(inhalt));
};
async function koerper(req) {
  const teile = [];
  for await (const teil of req) teile.push(teil);
  return Buffer.concat(teile);
}

function ziel(weg) {
  if (weg.startsWith("/capes/")) return [dienste.capes, weg.slice(6)];
  if (weg.startsWith("/app/")) return [dienste.app, weg.slice(4)];
  return [dienste.online, weg];
}

const verteiler = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const weg = url.pathname;
  try {
    if (weg.startsWith("/steuer/")) return await steuern(req, res, weg.slice(8), url);
    const eintrag = {
      methode: req.method,
      weg: req.url,
      status: 0,
      anmeldung: Boolean(req.headers.authorization),
      browser: req.headers["user-agent"] ?? "",
    };
    protokoll.push(eintrag);
    res.once("close", () => (eintrag.status ||= res.statusCode));
    const stoerung = stoerungen.find((s) => weg.startsWith(s.weg));
    if (stoerung) {
      if (stoerung.mal && --stoerung.mal === 0) stoerungen = stoerungen.filter((s) => s !== stoerung);
      if (stoerung.warten) await new Promise((ok) => setTimeout(ok, stoerung.warten));
      if (stoerung.trennen) return req.destroy();
      if (stoerung.status) {
        req.resume();
        eintrag.status = stoerung.status;
        res.writeHead(stoerung.status, { "Content-Type": "application/json", ...stoerung.kopf });
        return res.end(stoerung.text ?? JSON.stringify({ error: "Störung im Prüfstand" }));
      }
    }
    if (weg.startsWith("/mojang/")) return await mojang(req, res, weg.slice(7), url);
    weiterleiten(req, res, weg, url, eintrag);
  } catch (fehler) {
    if (!res.headersSent) json(res, 500, { error: String(fehler) });
    else res.destroy();
  }
});

function weiterleiten(req, res, weg, url, eintrag) {
  const [dienst, rest] = ziel(weg);
  if (!dienst) return json(res, 503, { error: "Dienst fehlt" });
  const hin = request(
    { host: "127.0.0.1", port: dienst.port, method: req.method, path: rest + url.search, headers: req.headers },
    (antwort) => {
      eintrag.status = antwort.statusCode;
      res.writeHead(antwort.statusCode, antwort.headers);
      res.flushHeaders();
      const laufend = { weg, res };
      offen.add(laufend);
      res.once("close", () => {
        offen.delete(laufend);
        hin.destroy();
      });
      antwort.on("error", () => res.destroy());
      antwort.pipe(res);
    },
  );
  hin.on("error", () => (res.headersSent ? res.destroy() : json(res, 502, { error: "Dienst weg" })));
  req.pipe(hin);
}

// WebSocket der Anrufe
verteiler.on("upgrade", (req, socke, anfang) => {
  const [dienst, rest] = ziel(req.url);
  protokoll.push({ methode: "WS", weg: req.url.split("?")[0], status: 101, anmeldung: false, browser: "" });
  const hin = connect(dienst.port, "127.0.0.1", () => {
    const kopf = req.rawHeaders.reduce((text, wert, i) => text + wert + (i % 2 ? "\r\n" : ": "), `GET ${rest} HTTP/1.1\r\n`);
    hin.write(`${kopf}\r\n`);
    hin.write(anfang);
    hin.pipe(socke).pipe(hin);
  });
  for (const s of [hin, socke]) s.on("error", () => (hin.destroy(), socke.destroy()));
});

async function anDienst(name, methode, weg, inhalt, token) {
  const antwort = await fetch(`http://127.0.0.1:${dienste[name].port}${weg}`, {
    method: methode,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(inhalt),
  });
  return [antwort.status, await antwort.json()];
}

async function steuern(req, res, was, url) {
  if (was === "protokoll") {
    json(res, 200, { anfragen: protokoll });
    if (url.searchParams.has("leeren")) protokoll = [];
    return;
  }
  const a = JSON.parse((await koerper(req)).toString() || "{}");
  switch (was) {
    case "stoerung":
      stoerungen = a.weg ? stoerungen.filter((s) => s.weg !== a.weg) : [];
      if (a.weg && !a.aus) stoerungen.push(a);
      return json(res, 200, { ok: true });
    case "trennen": {
      const treffer = [...offen].filter((o) => o.weg.startsWith(a.weg));
      for (const o of treffer) o.res.destroy();
      return json(res, 200, { getrennt: treffer.length });
    }
    case "cape":
      return json(res, ...(await anDienst("capes", "POST", `/v1/admin/capes/${a.id}/${a.entscheidung}`, { reason: a.grund }, ADMIN)));
    case "pruefer":
      writeFileSync(join(daten, "capes/cape-reviewers.json"), JSON.stringify({ reviewers: Object.fromEntries(a.uuids.map((id) => [id, "Test"])) }));
      return json(res, 200, { ok: true });
    case "koppeln":
      return json(res, ...(await anDienst("app", "POST", "/v1/pair/claim", { code: a.code, deviceName: a.geraet })));
    case "belohnung":
      return json(res, ...(await anDienst("capes", "POST", "/v1/app/rewards", { uuid: a.uuid, reward: a.reward }, APP_SCHLUESSEL)));
    case "punkte": {
      const { DatabaseSync } = await import("node:sqlite");
      const db = new DatabaseSync(join(daten, "app/app.db"), { timeout: 5000 });
      db.prepare("INSERT INTO quest_claims (uuid, quest_id, period, points, claimed_at) VALUES (?, 'geschenk', ?, ?, ?)").run(a.uuid, String(Date.now()), a.punkte, Date.now());
      db.close();
      return json(res, 200, { ok: true });
    }
    case "neustart":
      await beenden(a.dienst);
      await starten(a.dienst);
      return json(res, 200, { ok: true });
    default:
      return json(res, 404, { error: "nicht gefunden" });
  }
}

// ------------------------------------------------------------------ Ablauf

let kind = null;
async function schluss(code) {
  if (endet) return;
  endet = true;
  if (kind && kind.exitCode === null) kind.kill("SIGTERM");
  await Promise.all(Object.keys(dienste).map(beenden));
  verteiler.close();
  verteiler.closeAllConnections();
  rmSync(daten, { recursive: true, force: true });
  process.exit(code);
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => schluss(130));
process.on("uncaughtException", (fehler) => {
  // Eine abgerissene Verbindung ist hier der Normalfall.
  if (["ECONNRESET", "EPIPE"].includes(fehler.code)) return;
  console.error(fehler);
  schluss(1);
});

try {
  const port = await freierPort();
  await new Promise((ok) => verteiler.listen(port, "127.0.0.1", ok));
  const basis = `http://127.0.0.1:${port}`;
  const viel = { RATE_PER_MINUTE: "100000" };
  dienste.capes = {
    port: await freierPort(),
    datei: join(SERVER, "capes/server.mjs"),
    env: {
      ...viel,
      DATA_DIR: join(daten, "capes"),
      MOJANG_SESSION_URL: `${basis}/mojang`,
      ADMIN_TOKENS: `pruefer:${ADMIN}`,
      APP_SUBMIT_TOKEN: APP_SCHLUESSEL,
      LOOKUP_RATE_PER_MINUTE: "100000",
      FRIENDS_RATE_PER_MINUTE: "100000",
      SHARES_RATE_PER_MINUTE: "100000",
      SHARES_PER_HOUR: "1000",
      MAX_CHALLENGES_PER_IP: "1000",
    },
  };
  dienste.online = { port: await freierPort(), datei: join(SERVER, "online-counter/server.mjs"), env: { ...viel, MAX_PER_IP: "1000" } };
  dienste.app = {
    port: await freierPort(),
    datei: APP_SERVER,
    env: {
      DATA_DIR: join(daten, "app"),
      MOJANG_SESSION_URL: `${basis}/mojang`,
      CAPES_API: `http://127.0.0.1:${dienste.capes.port}`,
      CAPES_ADMIN_TOKEN: ADMIN,
      CAPES_SUBMIT_TOKEN: APP_SCHLUESSEL,
      RATE_FACTOR: "1000",
      // liefert sonst Kopfbilder aus dem Netz
      AVATAR_URL: `${basis}/mojang/avatar/{uuid}`,
    },
  };
  // Der Server der Handy-App liegt in einem privaten Repo; auf GitHub gibt es ihn nicht.
  if (process.env.GITHUB_ACTIONS && !existsSync(APP_SERVER)) delete dienste.app;
  await Promise.all(Object.keys(dienste).map(starten));
  for (const [name, dienst] of Object.entries(dienste)) {
    dienst.prozess.removeAllListeners("exit");
    dienst.prozess.on("exit", (code) => endet || console.error(`${name} endete mit ${code}`));
  }

  const umfeld = { SALAMI_DIENSTE: basis, SALAMI_MOJANG_SITZUNG: `${basis}/mojang` };
  if (befehl) {
    kind = spawn(befehl[0], befehl.slice(1), { stdio: "inherit", env: { ...process.env, ...umfeld, SALAMI_PRUEFSTAND: `${basis}/steuer` } });
    kind.once("error", (fehler) => (console.error(fehler.message), schluss(127)));
    kind.once("exit", (code) => schluss(code ?? 1));
  } else {
    console.log(JSON.stringify({ dienste: basis, mojang: `${basis}/mojang`, steuer: `${basis}/steuer` }));
    // Stirbt der Aufrufer, endet auch der Prüfstand. Am Terminal bleibt die Eingabe offen.
    process.stdin.resume();
    process.stdin.once("end", () => schluss(0));
  }
} catch (fehler) {
  console.error(fehler.message ?? fehler);
  await schluss(1);
}
