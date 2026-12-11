// Mod-Update ohne Launcher-Release: baut salami-core für alle Minecraft-Versionen, signiert ein
// Mod-Manifest und lädt alles per `gh` zu GitHub hoch. Installierte Launcher holen es beim Start und vor
// jedem Spielstart (src-tauri/src/integrations/mod_hotupdate.rs).
//
//   node scripts/release-mod.mjs --setup                 Signierschlüssel anlegen (einmalig) bzw. öffentlichen zeigen
//   node scripts/release-mod.mjs --dry-run               bauen + signieren zur Probe, nichts hochladen
//   node scripts/release-mod.mjs --notes "Was ist neu"   veröffentlichen (Kanal stable)
//   node scripts/release-mod.mjs --beta --notes "…"      nur für den Beta-Kanal (Einstellungen → Beta Updates)
//   node scripts/release-mod.mjs --clear [--beta]        Mod-Updates zurücknehmen: alle spielen wieder die mitgelieferte Jar
//
// Weitere Optionen: --skip-build (Jars aus mod/build/launcher nehmen; sie müssen schon die neue Version tragen),
// --number N (laufende Nummer statt automatisch), --min-launcher X.Y.Z (Standard: Version in tauri.conf.json),
// --key <pfad> (Standard: ~/.salami-client/mod-manifest.key).
//
// Version der Jars: Launcher-Version + laufende Nummer, z. B. 1.9.3.2. Installierte Launcher nehmen ein
// Mod-Update nur, wenn es neuer ist als ihre mitgelieferte Jar (1.9.3.2 > 1.9.3, aber < 1.9.4) – mit dem
// nächsten Launcher-Release gilt also automatisch wieder dessen Jar.
//
// GitHub: Jars + Manifest im Release `mod-<version>`, das Manifest zusätzlich im festen Release `mod-latest`
// (bzw. `mod-beta`). Alle sind Vorab-Versionen und nie „latest“ – sonst fänden die Launcher ihr eigenes
// Update (releases/latest/download/latest.json) nicht mehr.
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, createPrivateKey } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildPayload,
  compareVersions,
  hotModVersion,
  jarModVersion,
  nextModNumber,
  publicKeyBase64,
  signManifest,
  verifySignedManifest,
} from "./mod-manifest.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(root, "..");
const modDir = join(repoRoot, "mod");
const brandingFile = join(root, "src-tauri", "src", "branding.rs");
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const FALLBACK_REPO = "umpinke/salami-client";

function fail(message) {
  console.error(message);
  process.exit(1);
}

function capture(command, commandArgs) {
  const result = spawnSync(command, commandArgs, { cwd: root, encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : null;
}

function run(command, commandArgs) {
  const result = spawnSync(command, commandArgs, { cwd: root, stdio: "inherit" });
  if (result.status !== 0) fail(`Fehlgeschlagen (${result.status}): ${command} ${commandArgs.join(" ")}`);
}

const keyFile = option("--key") ?? join(homedir(), ".salami-client", "mod-manifest.key");

/** Öffentlicher Schlüssel, den der Launcher kennt (branding.rs). */
function launcherPubkey() {
  const m = readFileSync(brandingFile, "utf8").match(/MOD_MANIFEST_PUBKEY:\s*Option<&str>\s*=\s*Some\("([^"]*)"\)/);
  return m ? m[1] : null;
}

// --- Schlüssel einrichten --------------------------------------------------------------------------
if (flag("--setup")) {
  if (existsSync(keyFile)) {
    const pub = publicKeyBase64(createPrivateKey(readFileSync(keyFile)));
    console.log(`Schlüssel gibt es schon: ${keyFile} (wird nicht überschrieben)`);
    console.log(`Öffentlicher Schlüssel: ${pub}`);
    console.log(pub === launcherPubkey() ? "branding.rs: passt." : "branding.rs: MOD_MANIFEST_PUBKEY passt NICHT – dort eintragen.");
    process.exit(0);
  }
  mkdirSync(dirname(keyFile), { recursive: true, mode: 0o700 });
  const { privateKey } = generateKeyPairSync("ed25519");
  // Nur in die Datei, nie auf die Konsole
  writeFileSync(keyFile, privateKey.export({ format: "pem", type: "pkcs8" }), { mode: 0o600, flag: "wx" });
  chmodSync(keyFile, 0o600);
  const pub = publicKeyBase64(privateKey);
  console.log(`Neuer Signierschlüssel: ${keyFile} (chmod 600) – SICHERN, nicht ins Repo.`);
  console.log(`Öffentlicher Schlüssel: ${pub}`);
  console.log("In launcher/src-tauri/src/branding.rs als MOD_MANIFEST_PUBKEY eintragen (gilt ab dem nächsten Launcher-Release).");
  process.exit(0);
}

// --- Vorbereitung ----------------------------------------------------------------------------------
const dryRun = flag("--dry-run");
const beta = flag("--beta");
const clear = flag("--clear");
const channel = beta ? "beta" : "stable";
const channelTag = beta ? "mod-beta" : "mod-latest";
const notes = option("--notes") ?? "";
if (!dryRun && !clear && !notes.trim()) fail('Bitte --notes "Was ist neu" angeben.');

if (!existsSync(keyFile)) fail(`Signierschlüssel fehlt: ${keyFile} – einmalig: node scripts/release-mod.mjs --setup`);
const privateKey = createPrivateKey(readFileSync(keyFile));
const pubkey = publicKeyBase64(privateKey);
if (pubkey !== launcherPubkey()) {
  fail(
    `Der Schlüssel ${keyFile} passt nicht zu MOD_MANIFEST_PUBKEY in branding.rs –\n` +
      "installierte Launcher würden das Manifest ablehnen.",
  );
}

const base = JSON.parse(readFileSync(join(root, "src-tauri", "tauri.conf.json"), "utf8")).version;
if (!beta && base.includes("-")) fail(`tauri.conf.json steht auf der Vorab-Version ${base} – Mod-Update dafür nur mit --beta.`);

const repo = capture("gh", ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]);
if (!repo && !dryRun) fail("Kein GitHub-Repo gefunden – `gh auth login` erledigt?");
const releaseRepo = repo ?? FALLBACK_REPO;
if (!repo) console.warn(`Hinweis: gh nicht verfügbar – Dry Run mit ${FALLBACK_REPO} und ohne bisherige Manifeste.`);

/** Bisher veröffentlichtes Manifest eines Kanals (geprüft) oder null. */
function publishedManifest(tag) {
  if (!repo) return null;
  const text = capture("gh", ["release", "download", tag, "--repo", repo, "--pattern", "mod-manifest.json", "--output", "-"]);
  if (!text) return null;
  try {
    return verifySignedManifest(text, pubkey);
  } catch (e) {
    console.warn(`Hinweis: Manifest in ${tag} ist ungültig (${e.message}) – wird überschrieben.`);
    return null;
  }
}
const published = { stable: publishedManifest("mod-latest"), beta: publishedManifest("mod-beta") };

// Mindest-Launcherversion: Standard ist die Version aus tauri.conf.json – die muss es dann aber schon geben
const minLauncher = option("--min-launcher") ?? base;
if (compareVersions(minLauncher, base) > 0) fail(`--min-launcher ${minLauncher} ist neuer als der Launcher im Repo (${base}).`);
if (repo && !capture("gh", ["release", "view", `v${minLauncher}`, "--repo", repo, "--json", "tagName"])) {
  const message =
    `Launcher ${minLauncher} ist (noch) nicht veröffentlicht – niemand bekäme dieses Mod-Update.\n` +
    "Mit --min-launcher <veröffentlichte Version> bauen, wenn die Mod nichts Neues vom Launcher braucht.";
  if (!dryRun) fail(message);
  console.warn(`Hinweis: ${message}`);
}

const number = option("--number") ? Number(option("--number")) : nextModNumber(base, [published.stable?.mod_version, published.beta?.mod_version]);
const version = clear ? null : hotModVersion(base, number);
const lastSequence = Math.max(published.stable?.sequence ?? 0, published.beta?.sequence ?? 0);
const sequence = Math.max(Date.now(), lastSequence + 1);

// Unveröffentlichte Änderungen würden im Mod-Update stecken, aber nicht im Repo
if (!clear && capture("git", ["status", "--porcelain", "--untracked-files=no", "--", "../mod", "../packs"])) {
  const message = "Nicht committete Änderungen in mod/ oder packs/ – erst committen und pushen.";
  if (!dryRun) fail(message);
  console.warn(`Hinweis: ${message}`);
}
const commit = capture("git", ["rev-parse", "HEAD"]);
if (!dryRun && (!commit || !capture("gh", ["api", `repos/${repo}/commits/${commit}`, "--jq", ".sha"]))) {
  fail(`Commit ${commit?.slice(0, 7)} ist nicht auf GitHub – erst pushen.`);
}

console.log(
  clear
    ? `Mod-Updates zurücknehmen (Kanal ${channel})${dryRun ? " – Dry Run" : ""}`
    : `Mod-Update ${version} (Kanal ${channel}, ab Launcher ${minLauncher})${dryRun ? " – Dry Run, nichts wird veröffentlicht" : ""}`,
);

// --- Bauen -----------------------------------------------------------------------------------------
const stonecutter = readFileSync(join(modDir, "stonecutter.properties.toml"), "utf8");
const builds = [...stonecutter.matchAll(/^\["([^"]+)"\]\s*$/gm)].map((m) => m[1]);
/** mod.mc_releases je Build (nur Info im Manifest). */
function releasesOf(build) {
  const section = stonecutter.split(/^\[/m).find((s) => s.startsWith(`"${build}"]`)) ?? "";
  const m = section.match(/mod\.mc_releases\s*=\s*\[([^\]]*)\]/);
  return m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : [];
}

const jars = [];
if (!clear) {
  if (!flag("--skip-build")) run(process.execPath, [join(root, "scripts", "bundle-salami-core.mjs"), "--salami-version", version]);
  const tag = `mod-${version}`;
  for (const build of builds) {
    const file = join(modDir, "build", "launcher", `salami-core-${build}.jar`);
    if (!existsSync(file)) fail(`Jar fehlt: ${file}`);
    const bytes = readFileSync(file);
    const jarVersion = jarModVersion(bytes);
    if (jarVersion !== `${version}+${build}`) {
      fail(`${file} trägt die Version ${jarVersion}, erwartet ${version}+${build}${flag("--skip-build") ? " (ohne --skip-build bauen)" : ""}.`);
    }
    jars.push({
      build,
      file,
      bytes,
      url: `https://github.com/${releaseRepo}/releases/download/${tag}/salami-core-${build}.jar`,
      minecraft: releasesOf(build),
    });
  }
}

// --- Manifest --------------------------------------------------------------------------------------
const payload = buildPayload({
  channel,
  sequence,
  modVersion: version,
  minLauncher,
  publishedAt: new Date(sequence).toISOString(),
  jars,
});
const manifestText = signManifest(payload, privateKey);
verifySignedManifest(manifestText, launcherPubkey()); // dieselbe Prüfung wie im Launcher

const outDir = join(modDir, "build", "mod-release", version ?? `clear-${channel}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const manifestFile = join(outDir, "mod-manifest.json");
writeFileSync(manifestFile, manifestText);
const assets = jars.map((jar) => {
  const target = join(outDir, `salami-core-${jar.build}.jar`);
  copyFileSync(jar.file, target);
  return target;
});
console.log(`Manifest: ${manifestFile} (sequence ${sequence})`);
for (const [build, entry] of Object.entries(payload.jars)) console.log(`  ${build}: ${entry.sha256} ${entry.size} B → ${entry.url}`);

if (dryRun) {
  console.log("Dry run – nichts hochgeladen.");
  process.exit(0);
}

// --- Veröffentlichen ------------------------------------------------------------------------------
const notesFile = join(outDir, "notes.md");
if (!clear) {
  writeFileSync(notesFile, `${notes}\n\nMod-Update ohne Launcher-Release (ab Launcher ${minLauncher}, Kanal ${channel}).\n`);
  run("gh", [
    "release", "create", `mod-${version}`, ...assets, manifestFile,
    "--repo", repo,
    "--target", commit,
    "--title", `salami-core ${version} (Mod-Update${beta ? ", Beta" : ""})`,
    "--notes-file", notesFile,
    "--prerelease", "--latest=false",
  ]);
}
if (!capture("gh", ["release", "view", channelTag, "--repo", repo, "--json", "tagName"])) {
  writeFileSync(notesFile, `Mod-Manifest für den Kanal ${channel}. Die Jars stehen bei den Releases mod-<version>.\n`);
  run("gh", [
    "release", "create", channelTag,
    "--repo", repo,
    "--target", commit,
    "--title", `Mod-Updates (${channel})`,
    "--notes-file", notesFile,
    "--prerelease", "--latest=false",
  ]);
}
run("gh", ["release", "upload", channelTag, manifestFile, "--repo", repo, "--clobber"]);
console.log(clear ? `Kanal ${channel}: Mod-Updates zurückgenommen.` : `Kanal ${channel} zeigt jetzt auf salami-core ${version}.`);
