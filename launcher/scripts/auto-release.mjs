// Automatisches Release auf dem Linux-Server: veröffentlicht alle zwei Tage, falls es seit dem letzten
// Release Änderungen gab (Wunsch des Nutzers vom 18.12.2026). Gestartet vom systemd-Timer
// `salami-auto-release` (täglich; das Skript selbst hält den Abstand von zwei Tagen ein).
//
//   node scripts/auto-release.mjs            (prüfen und bei Bedarf veröffentlichen)
//   node scripts/auto-release.mjs --dry-run  (nur sagen, was passieren würde)
//
// Es veröffentlicht nur, was auf `main` committet ist. Bei offenen (nicht committeten) Änderungen,
// einem laufenden Build oder fehlgeschlagener Prüfung passiert nichts – dann beim nächsten Lauf wieder.
// Deshalb gehört nur Fertiges auf main (Entwürfe, die der Nutzer noch nicht gesehen hat, auf einen Branch).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const launcher = join(dirname(fileURLToPath(import.meta.url)), "..");
const repo = join(launcher, "..");
const dryRun = process.argv.includes("--dry-run");
const MIN_DAYS = 2;
/** Nur Änderungen hier brauchen ein Launcher-Release (Server und Website laufen ohne). */
const RELEASE_PATHS = ["launcher", "mod", "packs"];
const WEBSITE = "/mnt/ssd/webapps/salami-client/Salami.html";

const log = (text) => console.log(`[auto-release ${new Date().toISOString()}] ${text}`);
const stop = (text) => { log(`Kein Release: ${text}`); process.exit(0); };
function sh(cmd, args, { cwd = repo, check = true } = {}) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", maxBuffer: 64 << 20 });
  if (check && r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} → ${r.status}\n${(r.stderr || r.stdout || "").slice(-1500)}`);
  return (r.stdout || "").trim();
}

// 1. Stand des Repos: main, sauber, nichts Fremdes auf origin
if (sh("git", ["rev-parse", "--abbrev-ref", "HEAD"]) !== "main") stop("nicht auf main");
if (sh("git", ["status", "--porcelain"])) stop("es gibt nicht committete Änderungen");
sh("git", ["fetch", "--quiet", "origin", "main"]);
if (sh("git", ["rev-list", "--count", "HEAD..origin/main"]) !== "0") stop("origin/main ist weiter als der Server (erst abgleichen)");

// 2. Letztes Release: Version, Alter, Änderungen seitdem
const releases = JSON.parse(sh("gh", ["release", "list", "--limit", "30", "--json", "tagName,isPrerelease,isDraft,publishedAt"]));
const last = releases.find((r) => !r.isPrerelease && !r.isDraft && /^v\d+\.\d+\.\d+$/.test(r.tagName));
if (!last) stop("kein früheres Release gefunden");
const ageDays = (Date.now() - Date.parse(last.publishedAt)) / 86400_000;
sh("git", ["fetch", "--quiet", "origin", "tag", last.tagName], { check: false });
const changed = sh("git", ["diff", "--name-only", `${last.tagName}..HEAD`, "--", ...RELEASE_PATHS]).split("\n").filter(Boolean);
if (!changed.length) stop(`seit ${last.tagName} hat sich an Launcher, Mod und Packs nichts geändert`);
if (ageDays < MIN_DAYS - 0.1) stop(`${last.tagName} ist erst ${ageDays.toFixed(1)} Tage alt (Abstand ${MIN_DAYS} Tage)`);
const running = JSON.parse(sh("gh", ["run", "list", "--limit", "20", "--json", "status"])).filter((r) => r.status !== "completed");
if (running.length) stop("auf GitHub läuft gerade ein Build");

// 3. Nächste Version: immer +0.0.1
const [a, b, c] = last.tagName.slice(1).split(".").map(Number);
const version = `${a}.${b}.${c + 1}`;
const conf = join(launcher, "src-tauri", "tauri.conf.json");
const current = JSON.parse(readFileSync(conf, "utf8")).version;
if (current !== last.tagName.slice(1) && current !== version) stop(`unerwartete Version ${current} in tauri.conf.json (letztes Release ${last.tagName})`);

// 4. Notizen aus den Commits (ohne Release-Commits und technische Zeilen)
const subjects = sh("git", ["log", "--no-merges", "--format=%s", `${last.tagName}..HEAD`, "--", ...RELEASE_PATHS])
  .split("\n").filter((s) => s && !/^release:/i.test(s));
const notes = subjects.map((s) => `- ${s.replace(/^(fix|feat|chore|refactor)(\([^)]*\))?:\s*/i, "").replace(/^./, (ch) => ch.toUpperCase())}`).join("\n") || "- Kleine Verbesserungen";
log(`${last.tagName} (${ageDays.toFixed(1)} Tage alt) → ${version}, ${changed.length} geänderte Dateien\n${notes}`);
if (dryRun) { log("Probelauf: nichts verändert."); process.exit(0); }

// 5. Prüfen, bevor irgendetwas veröffentlicht wird
sh("npx", ["tsc", "--noEmit", "-p", "."], { cwd: launcher });

// 6. Version an den drei Stellen setzen, committen, pushen
if (current !== version) {
  const swap = (file, from, to) => {
    const text = readFileSync(file, "utf8");
    if (text.split(from).length !== 2) throw new Error(`${file}: Versionsstelle nicht eindeutig`);
    writeFileSync(file, text.replace(from, to));
  };
  swap(conf, `"version": "${current}"`, `"version": "${version}"`);
  swap(join(launcher, "src-tauri", "Cargo.toml"), `name = "salami-client-launcher"\nversion = "${current}"`, `name = "salami-client-launcher"\nversion = "${version}"`);
  swap(join(launcher, "src-tauri", "Cargo.lock"), `name = "salami-client-launcher"\nversion = "${current}"`, `name = "salami-client-launcher"\nversion = "${version}"`);
  sh("git", ["add", "launcher/src-tauri/tauri.conf.json", "launcher/src-tauri/Cargo.toml", "launcher/src-tauri/Cargo.lock"]);
  sh("git", ["commit", "-q", "-m", `release: ${version}\n\nAutomatisches Release (alle zwei Tage, falls es Änderungen gab).`]);
}
sh("git", ["push", "--quiet", "origin", "main"]);

// 7. Bauen (GitHub), signieren (hier) und veröffentlichen
const outDir = join(homedir(), ".salami-client", "auto-release");
mkdirSync(outDir, { recursive: true });
const notesFile = join(outDir, `notes-${version}.md`);
writeFileSync(notesFile, `${notes}\n`);
const rel = spawnSync(process.execPath, ["scripts/release.mjs", "--notes-file", notesFile], { cwd: launcher, stdio: "inherit" });
if (rel.status !== 0) { log(`release.mjs ist mit ${rel.status} gescheitert – ein neuer Lauf setzt den Build fort.`); process.exit(1); }

// 8. Versionsangabe auf der Website nachziehen
if (existsSync(WEBSITE)) {
  const html = readFileSync(WEBSITE, "utf8");
  const next = html.split(last.tagName.slice(1)).join(version);
  if (next !== html) { writeFileSync(WEBSITE, next); log("Website zeigt die neue Version."); }
}
log(`Salami Client ${version} ist veröffentlicht.`);
