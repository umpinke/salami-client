// Salami-Release: signierte Installer für Windows, macOS und Linux bauen und als GitHub-Release
// veröffentlichen.
//
//   node scripts/release.mjs --notes "Was ist neu"            (bauen + hochladen)
//   node scripts/release.mjs --notes-file notes.md            (Notizen aus Datei)
//   node scripts/release.mjs --notes "..." --skip-build       (vorhandenen Windows-Build hochladen)
//   node scripts/release.mjs --notes "..." --windows-only     (nur Windows, ohne macOS/Linux)
//   node scripts/release.mjs --notes "..." --windows-from-ci  (Windows auch auf GitHub bauen, nicht lokal)
//   node scripts/release.mjs --dry-run                        (nur bauen + latest.json schreiben)
//   node scripts/release.mjs --beta --notes "..."             (Beta, Version z. B. 1.1.0-beta.1)
//   node scripts/release.mjs --beta --owner-only --notes "…"  (Beta nur für den Owner-Kanal, siehe auto-release.mjs)
//   node scripts/release.mjs --setup-ci                       (CurseForge-Key einmalig als GitHub-Secret)
//   node scripts/release.mjs --check-signing                  (nur Updater-Schlüssel + Passwort prüfen)
//   node scripts/release.mjs ... --allow-version-jump         (nur auf ausdrückliche Ansage des Nutzers)
//
// Versionsnummer: immer letzte veröffentlichte Version + 0.0.1 (1.8.1 → 1.8.2, Betas 1.8.2-beta.N).
// Das Skript bricht sonst ab; größere Sprünge (1.9.0, 2.0.0) nur, wenn der Nutzer es so sagt.
//
// Auf Windows baut das Skript den Windows-Installer lokal. macOS und Linux baut GitHub Actions
// (.github/workflows/launcher-mac-linux.yml) parallel dazu aus dem Release-Commit – der muss
// deshalb committet und gepusht sein. Läuft das Skript nicht auf Windows (der Linux-Server) oder
// mit --windows-from-ci, baut derselbe Workflow auch Windows; --skip-build ist dann bedeutungslos.
// Danach lädt das Skript die Pakete herunter und signiert die Update-Dateien dort, wo es läuft:
// Der Updater-Schlüssel kommt nie zu GitHub. Ein Lauf für denselben Commit wird wiederverwendet,
// ein erneuter Aufruf nach einem Fehler baut also nicht alles neu. Signiert wird nur ein Lauf, der
// nachweislich vom eigenen gh-Konto auf main gestartet (und ggf. wiederholt) wurde (release-ci.mjs).
//
// Kanäle: Normale Releases sind „latest“ → .../releases/latest/download/latest.json.
// Betas sind Vorab-Versionen; ihre Updatedatei liegt zusätzlich im festen Release `beta`
// → .../releases/download/beta/latest.json (client/neues: UPDATE_BASE_URL_BETA). Ein normales
// Release aktualisiert die Beta-Updatedatei mit, sobald es neuer ist als die letzte Beta.
//
// Voraussetzungen: Version in src-tauri/tauri.conf.json erhöht, `gh auth login` erledigt,
// Signaturschlüssel in ~/.salami-client/updater.key (Windows: %USERPROFILE%\.salami-client\updater.key,
// oder TAURI_SIGNING_PRIVATE_KEY), für einen lokalen Windows-Build der CurseForge-API-Key in
// ~/.salami-client/curseforge.key (oder SALAMI_CURSEFORGE_API_KEY) und für die Builds auf GitHub das
// Secret SALAMI_CURSEFORGE_API_KEY (--setup-ci).
// Der Launcher liest .../releases/latest/download/latest.json (client/neues: UPDATE_BASE_URL).
//
// Signieren ist ein eigener Schritt am Ende (release-signing.mjs): Der Build läuft ohne den
// Updater-Schlüssel, erst danach signiert `tauri signer sign` alle Update-Dateien (Windows und die
// heruntergeladenen von macOS/Linux). Hat der Schlüssel ein Passwort, fragt das Skript dort verdeckt
// danach (oder nimmt TAURI_SIGNING_PRIVATE_KEY_PASSWORD aus der eigenen Shell); ohne Passwort fragt
// es nicht.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CI_BRANCH, CI_WORKFLOW, ciRunHistoryProblems, ciRunProblems, findReusableRun, ownRuns, spawnPlain } from "./release-ci.mjs";
import { checkSigning, signUpdateFiles, takeSigningVars, verifyUpdateSignature } from "./release-signing.mjs";

// Updater-Schlüssel und Passwort aus der eigenen Shell: sofort aus der Umgebung nehmen, damit sie kein
// Kindprozess erbt (Build, git, gh …) – nur der Signierschritt bekommt sie.
const signingFromShell = takeSigningVars();

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tauriDir = join(root, "src-tauri");
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Nie über eine Shell: Tag-, Zweig- und Repo-Namen oder Notizen sind keine Befehle.
function finish(result, line) {
  if (result.status !== 0) {
    console.error(`Fehlgeschlagen (${result.error?.message ?? result.status}): ${line}`);
    process.exit(result.status || 1);
  }
}

function run(command, commandArgs) {
  finish(spawnPlain(command, commandArgs, { stdio: "inherit", cwd: root }), [command, ...commandArgs].join(" "));
}

function capture(command, commandArgs) {
  const result = spawnPlain(command, commandArgs, { cwd: root, encoding: "utf8", maxBuffer: 64 << 20 });
  return result.status === 0 ? result.stdout.trim() : null;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

const secretsDir = join(homedir(), ".salami-client");
const curseforgeKeyFile = join(secretsDir, "curseforge.key");
const readSecret = (file) => (existsSync(file) ? readFileSync(file, "utf8").trim() : "");

const CI_SECRET = "SALAMI_CURSEFORGE_API_KEY";
const CI_TIMEOUT_MS = 150 * 60 * 1000;

if (flag("--setup-ci")) {
  const key = process.env.SALAMI_CURSEFORGE_API_KEY?.trim() || readSecret(curseforgeKeyFile);
  if (!key) fail(`CurseForge-API-Key fehlt: ${curseforgeKeyFile} (oder SALAMI_CURSEFORGE_API_KEY)`);
  // Über stdin, damit der Key in keiner Befehlszeile auftaucht
  const result = spawnPlain("gh", ["secret", "set", CI_SECRET], { cwd: root, input: key, stdio: ["pipe", "inherit", "inherit"] });
  if (result.status !== 0) fail("GitHub-Secret konnte nicht gesetzt werden.");
  console.log(`GitHub-Secret ${CI_SECRET} gesetzt – macOS/Linux-Builds haben jetzt CurseForge.`);
  process.exit(0);
}

if (flag("--check-signing")) {
  // Nur prüfen (z. B. nach dem Setzen eines Passworts): Schlüssel + Passwort signieren eine Probedatei,
  // die Signatur muss zu plugins.updater.pubkey passen – also zu dem, was installierte Launcher annehmen
  const { pubkey } = JSON.parse(readFileSync(join(tauriDir, "tauri.conf.json"), "utf8")).plugins.updater;
  try {
    await checkSigning({
      cli: join(root, "node_modules", "@tauri-apps", "cli", "tauri.js"),
      keyFile: join(secretsDir, "updater.key"),
      fromShell: signingFromShell,
      pubkey,
    });
  } catch (e) {
    fail(e.message);
  }
  console.log("Updater-Schlüssel und Passwort passen: Probedatei signiert und gegen plugins.updater.pubkey geprüft.");
  process.exit(0);
}

const tauriConf = JSON.parse(readFileSync(join(tauriDir, "tauri.conf.json"), "utf8"));
const version = tauriConf.version;
const tag = `v${version}`;
const beta = flag("--beta");
const dryRun = flag("--dry-run");
const crossPlatform = !flag("--windows-only");
// Windows lokal bauen geht nur auf Windows – sonst (der Linux-Server) baut GitHub Actions es mit
const windowsFromCi = flag("--windows-from-ci") || process.platform !== "win32";
const useCi = crossPlatform || windowsFromCi;
const BETA_CHANNEL_TAG = "beta";
if (beta !== version.includes("-")) {
  console.error(
    beta
      ? `Beta braucht eine Vorab-Version wie 1.1.0-beta.1 (tauri.conf.json: ${version}).`
      : `${version} ist eine Vorab-Version – mit --beta veröffentlichen.`,
  );
  process.exit(1);
}

/** Semver-Vergleich inkl. Vorab-Teil (1.1.0-beta.2 < 1.1.0). */
function compareVersions(a, b) {
  const parse = (v) => {
    const [core, pre] = v.split("-", 2);
    return { core: core.split(".").map(Number), pre: pre ? pre.split(".") : [] };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
  if (!x.pre.length || !y.pre.length) return y.pre.length - x.pre.length;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined || q === undefined) return p === undefined ? -1 : 1;
    if (p === q) continue;
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn) return Number(p) - Number(q);
    if (pn !== qn) return pn ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

/** Pakete aus dem Workflow; `platform` = Eintrag in latest.json für die Update-Datei. */
const ciAssets = [
  { name: `Salami-Client_${version}_macOS-Apple-Silicon.dmg` },
  { name: `Salami-Client_${version}_macOS-Apple-Silicon.app.tar.gz`, platform: "darwin-aarch64" },
  { name: `Salami-Client_${version}_macOS-Intel.dmg` },
  { name: `Salami-Client_${version}_macOS-Intel.app.tar.gz`, platform: "darwin-x86_64" },
  { name: `Salami-Client_${version}_Linux.AppImage`, platform: "linux-x86_64" },
  // .deb-Installationen fragen diesen Eintrag ab (client/desktop/src/update.rs)
  { name: `Salami-Client_${version}_Linux.deb`, platform: "linux-x86_64-deb" },
];

/** Name des Workflow-Laufs – darüber findet ein erneuter Aufruf ihn wieder. */
function ciLabel(commit) {
  if (!windowsFromCi) return `Release-Build ${commit}`;
  return `Release-Build ${commit} (${crossPlatform ? "macOS/Linux + Windows" : "nur Windows"})`;
}

function ciRuns(repo) {
  const json = capture("gh", ["api", `repos/${repo}/actions/workflows/${CI_WORKFLOW}/runs?event=workflow_dispatch&per_page=50`]);
  return json ? JSON.parse(json).workflow_runs : [];
}

/**
 * Bricht ab, wenn der Lauf nicht nachweislich der eigene ist (Repo, Workflow, Zweig, Konto, Stand).
 * Vor dem Warten und noch einmal nach dem Herunterladen: Dazwischen könnte ihn jemand wiederholt haben.
 */
function assertOwnRun(repo, runId, commit, login) {
  const json = capture("gh", ["api", `repos/${repo}/actions/runs/${runId}`]);
  if (!json) fail(`GitHub-Lauf ${runId} ließ sich nicht prüfen – nichts signiert.`);
  const info = JSON.parse(json);
  let problems = ciRunProblems(info, { repo, login });
  if (problems.length === 0) {
    problems = ciRunHistoryProblems(info, {
      commit,
      mainSha: capture("gh", ["api", `repos/${repo}/git/ref/heads/${CI_BRANCH}`, "--jq", ".object.sha"]),
      compare: (base, head) => capture("gh", ["api", `repos/${repo}/compare/${base}...${head}?per_page=1`, "--jq", ".status"]),
    });
  }
  if (problems.length > 0) {
    fail(`GitHub-Lauf ${runId} ist nicht der eigene Release-Build – nichts signiert:\n  ${problems.join("\n  ")}\n  ${info.html_url}`);
  }
  return info;
}

/** Startet den Build auf GitHub für `commit` – oder nimmt einen eigenen laufenden/fertigen dafür. */
async function startCiRun(repo, commit, login) {
  const label = ciLabel(commit);
  const expected = { repo, login };
  const before = ciRuns(repo);
  for (const r of ownRuns(before, label, expected).foreign) {
    console.warn(`ACHTUNG: fremder Lauf mit dem Namen dieses Releases (wird nicht benutzt): ${r.html_url}\n  ${ciRunProblems(r, expected).join("\n  ")}`);
  }
  const reusable = findReusableRun(before, label, expected);
  if (reusable) {
    console.log(`GitHub-Build: vorhandener Lauf für ${commit.slice(0, 7)} – ${reusable.html_url}`);
    return reusable.id;
  }
  // Die Eingaben nur setzen, wenn sie vom Standard abweichen (mac_linux an, windows aus)
  const inputs = [
    ...(windowsFromCi ? ["-f", "windows=true"] : []),
    ...(crossPlatform ? [] : ["-f", "mac_linux=false"]),
  ];
  run("gh", ["workflow", "run", CI_WORKFLOW, "--repo", repo, "--ref", CI_BRANCH, "-f", `commit=${commit}`, "-f", `label=${label}`, ...inputs]);
  const known = new Set(before.map((r) => r.id));
  for (let i = 0; i < 30; i++) {
    await sleep(3000);
    const started = ownRuns(ciRuns(repo), label, expected).own.find((r) => r.status !== "completed" && !known.has(r.id));
    if (started) {
      console.log(`GitHub-Build gestartet – ${started.html_url}`);
      return started.id;
    }
  }
  fail(`Der gestartete Workflow-Lauf „${label}“ ist nicht aufgetaucht – auf GitHub unter Actions nachsehen.`);
}

async function waitForCiRun(runId) {
  const started = Date.now();
  let last = "";
  for (;;) {
    const json = capture("gh", ["run", "view", String(runId), "--json", "status,conclusion,url,jobs"]);
    if (json) {
      const info = JSON.parse(json);
      const jobs = info.jobs.map((j) => `${j.name}: ${j.conclusion || j.status}`).join(", ");
      if (jobs !== last) {
        console.log(`GitHub-Build: ${jobs}`);
        last = jobs;
      }
      if (info.status === "completed") {
        if (info.conclusion !== "success") {
          fail(
            `GitHub-Build fehlgeschlagen (${info.conclusion}): ${info.url}\n` +
              (windowsFromCi
                ? "Hängt nur ein Job (z. B. macOS „not acquired by Runner“): gh run rerun " +
                  `${runId} --failed, danach dieses Skript erneut starten – es nimmt den Lauf wieder.`
                : "Nach dem Beheben erneut starten – mit --skip-build bleibt der Windows-Build erhalten."),
          );
        }
        return;
      }
    }
    if (Date.now() - started > CI_TIMEOUT_MS) fail(`GitHub-Build dauert zu lange: gh run view ${runId}`);
    await sleep(30000);
  }
}

const notesFileArg = option("--notes-file");
const notes = notesFileArg
  ? readFileSync(notesFileArg, "utf8").trim()
  : option("--notes") ?? `Salami Client ${version}`;
console.log(
  `Salami Client ${version}${crossPlatform ? "" : " (nur Windows)"}` +
    `${windowsFromCi ? " – Windows baut GitHub Actions" : ""}${dryRun ? " – Dry Run, nichts wird veröffentlicht" : ""}`,
);

// Im Dry Run sind die Versions-Sperren nur Hinweise: Er veröffentlicht nichts und soll sich auch mit
// der Version des letzten Releases (also ohne Versionssprung) zur Probe starten lassen.
const guard = (message) => {
  if (!dryRun) fail(message);
  console.warn(`Hinweis (Dry Run, kein Abbruch): ${message}`);
};

const repo = capture("gh", ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]);
if (!repo && !dryRun) {
  console.error("Kein GitHub-Repo gefunden – `gh auth login` und `git remote add origin …` erledigt?");
  process.exit(1);
}
if (repo && capture("gh", ["release", "view", tag, "--json", "tagName"])) {
  guard(`Release ${tag} gibt es schon – Version in src-tauri/tauri.conf.json erhöhen.`);
}

// Versionen gehen immer nur einen Mini-Schritt weiter: letzte veröffentlichte Version + 0.0.1
// (Betas davon: z. B. 1.8.2-beta.1 nach 1.8.1). Größere Sprünge nur, wenn der Nutzer es
// ausdrücklich sagt – dann mit --allow-version-jump.
if (repo) {
  const releases = JSON.parse(capture("gh", ["release", "list", "--limit", "300", "--json", "tagName"]) || "[]");
  const stable = releases
    .map((r) => r.tagName.replace(/^v/, ""))
    .filter((v) => /^\d+\.\d+\.\d+$/.test(v))
    .sort(compareVersions)
    .at(-1);
  if (stable) {
    const [major, minor, patch] = stable.split(".").map(Number);
    const expected = `${major}.${minor}.${patch + 1}`;
    const core = version.split("-")[0];
    if (core !== expected && !flag("--allow-version-jump")) {
      guard(
        `Version ${version} passt nicht: Releases gehen immer nur +0.0.1 über die letzte veröffentlichte Version ` +
          `(${stable}), also ${expected}${beta ? ` bzw. ${expected}-beta.N` : ""}.\n` +
          "Einen größeren Sprung nur, wenn der Nutzer das ausdrücklich will – dann mit --allow-version-jump.",
      );
    }
  }
}

// GitHub zuerst anstoßen: Dort wird gebaut, während hier (auf Windows) Windows baut
let ciRunId = null;
// Der gepushte Release-Commit – das Tag kommt genau darauf, auch wenn main inzwischen weiter ist
let releaseCommit = null;
// Das eigene gh-Konto: nur dessen Läufe werden signiert
let ciLogin = null;
if (useCi) {
  const ciWhat = windowsFromCi ? "Windows" : "macOS/Linux";
  if (!repo) fail(`${ciWhat} baut GitHub – dafür braucht es das GitHub-Repo.`);
  if (capture("git", ["status", "--porcelain", "--untracked-files=no", "--", ".", "../client", "../mod"])) {
    fail(
      windowsFromCi
        ? "Nicht committete Änderungen in launcher/, client/ oder mod/. GitHub baut aus dem Commit –\n" +
            "die Änderungen wären nicht im Release. Erst committen und pushen."
        : "Nicht committete Änderungen in launcher/, client/ oder mod/. GitHub baut macOS/Linux aus dem\n" +
            "Commit, Windows enthielte sie aber – erst committen und pushen (oder --windows-only).",
    );
  }
  const commit = capture("git", ["rev-parse", "HEAD"]);
  if (!commit || !capture("gh", ["api", `repos/${repo}/commits/${commit}`, "--jq", ".sha"])) {
    fail(`Commit ${commit?.slice(0, 7)} ist nicht auf GitHub – erst pushen${windowsFromCi ? "" : " (oder --windows-only)"}.`);
  }
  releaseCommit = commit;
  const secrets = capture("gh", ["secret", "list", "--json", "name", "--jq", ".[].name"]);
  if (secrets === null) {
    // Nur Admins dürfen Secrets auflisten – der Workflow warnt selbst, falls der Key fehlt
    console.warn(`Hinweis: GitHub-Secrets ließen sich nicht abfragen – ${CI_SECRET} wird nicht vorab geprüft.`);
  } else if (!secrets.split(/\r?\n/).includes(CI_SECRET)) {
    fail(
      `GitHub-Secret ${CI_SECRET} fehlt – die Builds auf GitHub hätten kein CurseForge.\n` +
        "Einmalig setzen: node scripts/release.mjs --setup-ci",
    );
  }
  ciLogin = capture("gh", ["api", "user", "--jq", ".login"]);
  if (!ciLogin) fail("Das eigene GitHub-Konto ließ sich nicht abfragen (gh auth status) – ohne lässt sich der Build nicht zuordnen.");
  ciRunId = await startCiRun(repo, commit, ciLogin);
  assertOwnRun(repo, ciRunId, commit, ciLogin);
}

// Der Schlüssel wird erst beim Signieren gelesen – hier nur früh prüfen, dass es ihn gibt
const updaterKeyFile = join(secretsDir, "updater.key");
if (!signingFromShell.TAURI_SIGNING_PRIVATE_KEY && !existsSync(updaterKeyFile)) {
  console.error(`Signaturschlüssel fehlt: ${updaterKeyFile}`);
  process.exit(1);
}
const tauriCli = join(root, "node_modules", "@tauri-apps", "cli", "tauri.js");

// GitHub ersetzt Leerzeichen in Dateinamen – daher ohne Leerzeichen hochladen
const outDir = join(tauriDir, "target", "release", "github-release");
mkdirSync(outDir, { recursive: true });
const assetName = `Salami-Client_${version}_x64-setup.exe`;
const releaseUrl = (name) => `https://github.com/${repo ?? "OWNER/salami-client"}/releases/download/${tag}/${name}`;

// Update-Dateien je Eintrag in latest.json: [hochgeladene Datei, signierte Datei]
const toSign = {};
const assets = [];

if (!windowsFromCi) {
  if (!flag("--skip-build")) {
    // client/paket baut den CurseForge-Key ein – ohne ihn wäre CurseForge im Release aus
    if (!process.env.SALAMI_CURSEFORGE_API_KEY && !readSecret(curseforgeKeyFile)) {
      console.error(`CurseForge-API-Key fehlt: ${curseforgeKeyFile} (oder SALAMI_CURSEFORGE_API_KEY)`);
      process.exit(1);
    }
    // Ohne Updater-Schlüssel bauen (release-local.json: createUpdaterArtifacts aus, wie die macOS/Linux-Builds);
    // signiert wird unten in einem eigenen Schritt
    // npx ist unter Windows eine .cmd-Datei und startet nur über die Shell – die Zeile ist fest, ohne fremde Werte.
    const build =
      "npx yarn@1.22.22 tauri build --config src-tauri/tauri.release-local.json --config src-tauri/tauri.release-windows.json";
    finish(spawnSync(build, { stdio: "inherit", shell: true, cwd: root }), build);
  }

  const bundleDir = join(tauriDir, "target", "release", "bundle", "nsis");
  const built = join(bundleDir, `Salami Client_${version}_x64-setup.exe`);
  if (!existsSync(built)) {
    console.error(`Nicht gefunden: ${built}`);
    process.exit(1);
  }
  const asset = join(outDir, assetName);
  copyFileSync(built, asset);
  // Windows signiert die Datei im Bundle-Ordner (wie früher tauri build, gleicher Name im Signatur-Kommentar)
  toSign["windows-x86_64"] = [asset, built];
  assets.push(asset);
}

if (ciRunId) {
  await waitForCiRun(ciRunId);
  const ciDir = join(outDir, "ci");
  rmSync(ciDir, { recursive: true, force: true });
  run("gh", ["run", "download", String(ciRunId), "--repo", repo, "--dir", ciDir]);
  assertOwnRun(repo, ciRunId, releaseCommit, ciLogin);
  const fromCi = [
    ...(windowsFromCi ? [{ name: assetName, platform: "windows-x86_64", artifact: "launcher-Windows" }] : []),
    ...(crossPlatform ? ciAssets : []),
  ];
  for (const { name, platform, artifact } of fromCi) {
    const suffix = name.slice(`Salami-Client_${version}_`.length).split(".")[0];
    const file = join(ciDir, artifact ?? `launcher-${suffix}`, name);
    if (!existsSync(file)) fail(`Nicht im GitHub-Build: ${name} (stimmt die Version im gepushten Commit?)`);
    if (platform) toSign[platform] = [file, file];
    assets.push(file);
  }
}

const pubkey = tauriConf.plugins.updater.pubkey;

// Eigener Signierschritt: nur `tauri signer sign` bekommt Schlüssel und Passwort
console.log(`Signiere ${Object.keys(toSign).join(", ")} …`);
try {
  await signUpdateFiles({
    files: Object.values(toSign).map(([, signed]) => signed),
    version,
    cli: tauriCli,
    keyFile: updaterKeyFile,
    fromShell: signingFromShell,
    pubkey,
  });
} catch (e) {
  fail(e.message);
}
// Eintrag in latest.json → [Datei, Signatur]
const updates = Object.fromEntries(
  Object.entries(toSign).map(([platform, [file, signed]]) => [platform, [file, readFileSync(`${signed}.sig`, "utf8").trim()]]),
);
for (const [platform, [file, signature]] of Object.entries(updates)) {
  if (!verifyUpdateSignature(file, signature, pubkey, version)) {
    fail(`Signatur passt nicht zum Updater-Schlüssel in tauri.conf.json: ${platform} (${file})`);
  }
}
console.log(`Signaturen geprüft: ${Object.keys(updates).join(", ")}`);

const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: Object.fromEntries(
    Object.entries(updates).map(([platform, [file, signature]]) => [
      platform,
      { signature, url: releaseUrl(file.split(/[\\/]/).pop()) },
    ]),
  ),
};
const manifestFile = join(outDir, "latest.json");
writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + "\n");
console.log(`latest.json geschrieben: ${manifestFile}`);

if (dryRun) {
  console.log("Dry run – nichts hochgeladen.");
  process.exit(0);
}

// Notizen über eine Datei: mehrzeilig und beliebig lang
const notesFile = join(outDir, "notes.md");
writeFileSync(notesFile, `${notes}\n`);
run("gh", [
  "release", "create", tag, ...assets, manifestFile,
  // Neues Tag genau auf den gebauten Commit, nicht auf das, was main gerade ist (PC und Server pushen
  // beide); gibt es das Tag schon, lässt GitHub es, wo es ist
  ...(releaseCommit ? ["--target", releaseCommit] : []),
  "--title", beta ? `Salami Client ${version} (Beta)` : `Salami Client ${version}`,
  "--notes-file", notesFile,
  beta ? "--prerelease" : "--latest",
]);
console.log(`Veröffentlicht: https://github.com/${repo}/releases/tag/${tag}`);
for (const file of assets) console.log(`  ${releaseUrl(file.split(/[\\/]/).pop())}`);

// Kanäle: Updatedatei in festen Releases (Vorab-Versionen, nie „latest“).
//   owner – jeder Build sofort (nur Accounts, die der Cape-Server als Owner meldet)
//   beta  – freigeschaltete Beta-Tester; `--owner-only` lässt ihn aus, dann zieht ihn
//           `auto-release.mjs` einmal pro Stunde auf den neuesten Owner-Build nach.
const CHANNELS = {
  [BETA_CHANNEL_TAG]: ["Beta-Kanal", "Updatedatei für den Beta-Kanal (Einstellungen → Beta Updates, nur freigeschaltete Spieler). Die Installer stehen bei den Vorab-Versionen.\n"],
  owner: ["Owner-Kanal", "Updatedatei für den Owner-Kanal: jeder Build sofort. Die Installer stehen bei den Vorab-Versionen.\n"],
};
for (const channel of flag("--owner-only") ? ["owner"] : [BETA_CHANNEL_TAG, "owner"]) {
  const [title, text] = CHANNELS[channel];
  if (!capture("gh", ["release", "view", channel, "--json", "tagName"])) {
    const channelNotes = join(outDir, `${channel}-channel.md`);
    writeFileSync(channelNotes, text);
    run("gh", ["release", "create", channel, "--prerelease", "--target", "main", "--title", title, "--notes-file", channelNotes]);
  }
  const channelManifest = capture("gh", ["release", "download", channel, "--pattern", "latest.json", "--output", "-"]);
  const channelVersion = (() => {
    try {
      return channelManifest ? JSON.parse(channelManifest).version : null;
    } catch {
      return null;
    }
  })();
  if (!channelVersion || compareVersions(version, channelVersion) >= 0) {
    run("gh", ["release", "upload", channel, manifestFile, "--clobber"]);
    console.log(`${title} zeigt jetzt auf ${version}.`);
  } else {
    console.log(`${title} bleibt bei ${channelVersion} (neuer als ${version}).`);
  }
}
