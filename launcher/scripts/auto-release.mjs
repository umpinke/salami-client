// Automatische Releases auf dem Linux-Server (Wunsch des Nutzers vom 18.12.2026; Takt seit 21.12.2026: normales
// Release täglich statt alle zwei Tage, Beta-Kanal stündlich statt täglich). Der systemd-Timer
// `salami-auto-release` ruft das Skript alle 15 Minuten auf; es macht höchstens eine Sache pro Lauf:
//
//   1. Normales Release  – einmal am Tag (ab 15 Uhr), falls es seit dem letzten Änderungen gab.
//   2. Beta-Kanal        – einmal pro Stunde auf den neuesten Owner-Build stellen (kein neuer Build).
//   3. Owner-Build       – sofort, sobald auf main etwas Neues an Launcher, Mod oder Packs liegt
//                          (Vorab-Version X.Y.Z-beta.N, nur im Owner-Kanal).
//
//   node scripts/auto-release.mjs            (prüfen und bei Bedarf veröffentlichen)
//   node scripts/auto-release.mjs --dry-run  (nur sagen, was passieren würde)
//   node scripts/auto-release.mjs --stable-now (normales Release jetzt, nur auf Ansage des Nutzers)
//   touch ~/.salami-client/auto-release/pause-fuer-alle  (neue Stände nur noch an den Owner, bis die Datei weg ist)
//   ~/.salami-client/auto-release/notes-next.md          (eigener Text fürs nächste normale Release statt der
//                                                         Commit-Überschriften; steht so im Launcher und im Discord)
//
// Es veröffentlicht nur, was auf `main` committet ist. Bei offenen (nicht committeten) Änderungen,
// einem laufenden Build oder fehlgeschlagener Prüfung passiert nichts – dann beim nächsten Lauf wieder.
// Deshalb gehört nur Fertiges auf main (Entwürfe, die der Nutzer noch nicht gesehen hat, auf einen Branch).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const launcher = join(dirname(fileURLToPath(import.meta.url)), "..");
const repo = join(launcher, "..");
const dryRun = process.argv.includes("--dry-run");
const DAILY_HOUR = 15; // ab dieser Stunde (Ortszeit des Servers) kommt das normale Release
/** Nur Änderungen hier brauchen ein Launcher-Release (Server und Website laufen ohne). */
const RELEASE_PATHS = ["launcher", "mod", "packs"];
/** Die Versionsstellen ändert das Skript selbst – sie zählen nicht als Änderung. */
const VERSION_FILES = ["launcher/src-tauri/tauri.conf.json", "launcher/src-tauri/Cargo.toml", "launcher/src-tauri/Cargo.lock"];
const WEBSITE = "/mnt/ssd/webapps/salami-client/Salami.html";
const outDir = join(homedir(), ".salami-client", "auto-release");
mkdirSync(outDir, { recursive: true });

const log = (text) => console.log(`[auto-release ${new Date().toISOString()}] ${text}`);
const quiet = (text) => { if (dryRun) log(text); process.exit(0); }; // nichts zu tun: nur im Probelauf melden
function sh(cmd, args, { cwd = repo, check = true } = {}) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", maxBuffer: 64 << 20 });
  if (check && r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} → ${r.status}\n${(r.stderr || r.stdout || "").slice(-1500)}`);
  return (r.stdout || "").trim();
}
/** Semver-Vergleich inkl. Vorab-Teil (2.1.3-beta.2 < 2.1.3). */
export function compareVersions(x, y) {
  const split = (v) => { const [core, pre] = v.split("-"); return [core.split(".").map(Number), pre ? pre.split(".").map((p) => (/^\d+$/.test(p) ? Number(p) : p)) : null]; };
  const [a, ap] = split(x), [b, bp] = split(y);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  if (!ap || !bp) return ap ? -1 : bp ? 1 : 0;
  for (let i = 0; i < Math.max(ap.length, bp.length); i++) {
    if (ap[i] === bp[i]) continue;
    if (ap[i] === undefined) return -1;
    if (bp[i] === undefined) return 1;
    return typeof ap[i] === "number" && typeof bp[i] === "number" ? ap[i] - bp[i] : String(ap[i]) < String(bp[i]) ? -1 : 1;
  }
  return 0;
}
const channelVersion = (channel) => {
  const r = spawnSync("gh", ["release", "download", channel, "--pattern", "latest.json", "--output", "-"], { cwd: repo, encoding: "utf8" });
  try { return r.status === 0 ? JSON.parse(r.stdout).version : null; } catch { return null; }
};

// ---------------------------------------------------------------- Stand des Repos
if (sh("git", ["rev-parse", "--abbrev-ref", "HEAD"]) !== "main") quiet("nicht auf main");
if (sh("git", ["status", "--porcelain"])) quiet("es gibt nicht committete Änderungen");
sh("git", ["fetch", "--quiet", "--tags", "origin", "main"]);
if (sh("git", ["rev-list", "--count", "HEAD..origin/main"]) !== "0") quiet("origin/main ist weiter als der Server (erst abgleichen)");

const releases = JSON.parse(sh("gh", ["release", "list", "--limit", "100", "--json", "tagName,isDraft,publishedAt"]))
  .filter((r) => !r.isDraft && /^v\d+\.\d+\.\d+(-beta\.\d+)?$/.test(r.tagName))
  .map((r) => ({ version: r.tagName.slice(1), tag: r.tagName, at: Date.parse(r.publishedAt) }))
  .sort((x, y) => compareVersions(x.version, y.version));
const stable = releases.filter((r) => !r.version.includes("-")).at(-1);
if (!stable) quiet("kein früheres Release gefunden");
const newest = releases.at(-1); // neuester Build überhaupt (Beta oder normal)
const [ma, mi, pa] = stable.version.split(".").map(Number);
const next = `${ma}.${mi}.${pa + 1}`;
const changedSince = (tag) => sh("git", ["diff", "--name-only", `${tag}..HEAD`, "--", ...RELEASE_PATHS]).split("\n").filter((f) => f && !VERSION_FILES.includes(f));
const notesSince = (tag) => {
  const subjects = sh("git", ["log", "--no-merges", "--format=%s", `${tag}..HEAD`, "--", ...RELEASE_PATHS]).split("\n").filter((s) => s && !/^(release|wip):/i.test(s));
  return subjects.map((s) => `- ${s.replace(/^(fix|feat|chore|refactor)(\([^)]*\))?:\s*/i, "").replace(/^./, (ch) => ch.toUpperCase())}`).join("\n") || "- Kleine Verbesserungen";
};
const building = () => JSON.parse(sh("gh", ["run", "list", "--limit", "20", "--json", "status"])).some((r) => r.status !== "completed");
// `--stable-now`: das normale Release sofort (ohne Uhrzeit, auch ein zweites am selben Tag), nur auf Ansage des Nutzers.
const stableNow = process.argv.includes("--stable-now");
// Liegt die Datei `pause-fuer-alle` neben dem Protokoll, gehen neue Stände nur an den Owner
// (kein normales Release, kein Nachziehen des Beta-Kanals) – z. B. solange der Nutzer etwas erst selbst testet.
const paused = existsSync(join(outDir, "pause-fuer-alle"));
const afterDailyHour = new Date().getHours() >= DAILY_HOUR;
const today = new Date().toLocaleDateString("sv");
const thisHour = `${today} ${String(new Date().getHours()).padStart(2, "0")}`;

const conf = join(launcher, "src-tauri", "tauri.conf.json");
const current = JSON.parse(readFileSync(conf, "utf8")).version;
/** Version an den drei Stellen setzen, committen, pushen. */
function setVersion(version, message) {
  if (current !== version) {
    const swap = (file, from, to) => {
      const text = readFileSync(file, "utf8");
      if (text.split(from).length !== 2) throw new Error(`${file}: Versionsstelle nicht eindeutig`);
      writeFileSync(file, text.replace(from, to));
    };
    swap(conf, `"version": "${current}"`, `"version": "${version}"`);
    for (const file of ["Cargo.toml", "Cargo.lock"]) swap(join(launcher, "src-tauri", file), `name = "salami-client-launcher"\nversion = "${current}"`, `name = "salami-client-launcher"\nversion = "${version}"`);
    sh("git", ["add", ...VERSION_FILES]);
    sh("git", ["commit", "-q", "-m", `release: ${version}\n\n${message}`]);
  }
  sh("git", ["push", "--quiet", "origin", "main"]);
}
// Scheitert derselbe Stand zweimal, wird er nicht alle 15 Minuten neu gebaut – erst ein neuer Commit versucht es wieder.
const MAX_TRIES = 2;
const failFile = join(outDir, "fehlversuche.json");
const fails = () => { try { return JSON.parse(readFileSync(failFile, "utf8")); } catch { return {}; } };
/** Stand ohne die eigenen Versions-Commits: der letzte Commit, der nicht "release: …" heißt. */
const workHead = () => sh("git", ["log", "-1", "--format=%H", "--invert-grep", "--grep=^release: "]);
function givenUp() {
  const f = fails();
  return f.commit === workHead() && f.count >= MAX_TRIES;
}
function publish(version, notes, extra) {
  const notesFile = join(outDir, `notes-${version}.md`);
  writeFileSync(notesFile, `${notes}\n`);
  const rel = spawnSync(process.execPath, ["scripts/release.mjs", ...extra, "--notes-file", notesFile], { cwd: launcher, stdio: "inherit" });
  if (rel.status !== 0) {
    const f = fails(), commit = workHead();
    const count = f.commit === commit ? f.count + 1 : 1;
    writeFileSync(failFile, JSON.stringify({ commit, count, version, at: new Date().toISOString() }));
    log(`release.mjs ist mit ${rel.status} gescheitert (Versuch ${count} von ${MAX_TRIES} für diesen Stand).`);
    process.exit(1);
  }
}

// ---------------------------------------------------------------- 1. Normales Release, einmal am Tag
const stableChanges = changedSince(stable.tag);
const stableAge = (Date.now() - stable.at) / 86400_000;
// Höchstens eins pro Kalendertag: zählt der Tag, an dem das letzte erschienen ist (Ortszeit) – so rutscht die
// Uhrzeit nicht jeden Tag nach hinten, wenn ein Build einmal länger braucht.
const stableToday = new Date(stable.at).toLocaleDateString("sv") === today;
if (stableChanges.length && (stableNow || (!paused && afterDailyHour && !stableToday))) {
  if (building()) quiet("normales Release fällig, aber auf GitHub läuft gerade ein Build");
  if (givenUp()) quiet("normales Release fällig, aber dieser Stand ist schon zweimal gescheitert (siehe Protokoll)");
  // Eigener Text (für Spieler geschrieben) geht vor; sonst die Commit-Überschriften seit dem letzten Release.
  const ownNotesFile = join(outDir, "notes-next.md");
  const ownNotes = existsSync(ownNotesFile) ? readFileSync(ownNotesFile, "utf8").trim() : "";
  const notes = ownNotes || notesSince(stable.tag);
  log(`Normales Release: ${stable.tag} (${stableAge.toFixed(1)} Tage alt) → ${next}, ${stableChanges.length} geänderte Dateien\n${notes}`);
  if (dryRun) process.exit(0);
  sh("npx", ["tsc", "--noEmit", "-p", "."], { cwd: launcher });
  setVersion(next, "Automatisches Release (täglich, falls es Änderungen gab).");
  publish(next, notes, []);
  if (ownNotes) renameSync(ownNotesFile, join(outDir, `notes-next-benutzt-${next}.md`)); // gilt nur für dieses eine Release
  if (existsSync(WEBSITE)) {
    // Das Release ist schon draußen: an der Website darf der Lauf nicht mehr scheitern (21.12.2026: Datei gehörte root).
    try {
      const html = readFileSync(WEBSITE, "utf8");
      const updated = html.split(stable.version).join(next);
      if (updated !== html) { writeFileSync(WEBSITE, updated); log("Website zeigt die neue Version."); }
    } catch (e) {
      log(`Website NICHT aktualisiert (${e.code ?? e.message}) – ${WEBSITE} von Hand auf ${next} stellen.`);
    }
  }
  log(`Salami Client ${next} ist veröffentlicht.`);
  process.exit(0);
}

// ---------------------------------------------------------------- 2. Beta-Kanal, einmal pro Stunde
const marker = join(outDir, "beta-kanal-stunde.txt");
if (!paused && (!existsSync(marker) || readFileSync(marker, "utf8").trim() !== thisHour)) {
  const owner = channelVersion("owner"), beta = channelVersion("beta");
  if (owner && (!beta || compareVersions(owner, beta) > 0)) {
    log(`Beta-Kanal: ${beta ?? "leer"} → ${owner}`);
    if (dryRun) process.exit(0);
    const file = join(outDir, "latest.json");
    writeFileSync(file, sh("gh", ["release", "download", "owner", "--pattern", "latest.json", "--output", "-"]));
    sh("gh", ["release", "upload", "beta", file, "--clobber"]);
    writeFileSync(marker, `${thisHour}\n`);
    log(`Beta-Tester bekommen jetzt ${owner}.`);
    process.exit(0);
  }
  if (!dryRun) writeFileSync(marker, `${thisHour}\n`); // in dieser Stunde geprüft, nichts Neues
}

// ---------------------------------------------------------------- 3. Owner-Build, sofort bei Änderungen
const ownerChanges = changedSince(newest.tag);
if (!ownerChanges.length) quiet(`nichts Neues seit ${newest.tag}`);
if (building()) quiet("Owner-Build fällig, aber auf GitHub läuft gerade ein Build");
if (givenUp()) quiet("Owner-Build fällig, aber dieser Stand ist schon zweimal gescheitert (siehe Protokoll)");
const betaCount = releases.filter((r) => r.version.startsWith(`${next}-beta.`)).length;
const version = `${next}-beta.${betaCount + 1}`;
const notes = notesSince(newest.tag);
log(`Owner-Build: ${newest.tag} → ${version}, ${ownerChanges.length} geänderte Dateien\n${notes}`);
if (dryRun) process.exit(0);
sh("npx", ["tsc", "--noEmit", "-p", "."], { cwd: launcher });
setVersion(version, "Automatischer Owner-Build (sofort bei Änderungen).");
publish(version, notes, ["--beta", "--owner-only"]);
log(`Owner-Build ${version} ist veröffentlicht.`);
