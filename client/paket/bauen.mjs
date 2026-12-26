// Baut die fertigen Pakete (Installer, .dmg, AppImage, .deb).
//
//   node client/paket/bauen.mjs [--target <ziel>] [--bundles deb,appimage] [--mods <ordner>] [--probe]
//
// --probe  baut auch ohne Microsoft-Kennung; so ein Paket kann niemanden anmelden und darf nicht hinaus.
// --mods   nimmt fertige Mod-Dateien, statt sie zu bauen.
//
// Die Version steht nur in launcher/src-tauri/tauri.conf.json, die Release-Skripte setzen sie dort.
// Die Pakete liegen am Ende unter launcher/src-tauri/target/[<ziel>/]release/bundle, wo sie der Ablauf
// auf GitHub erwartet.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const hier = dirname(fileURLToPath(import.meta.url));
const client = join(hier, "..");
const wurzel = join(client, "..");
const launcher = join(wurzel, "launcher");
const windows = process.platform === "win32";
const args = process.argv.slice(2);
const wert = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const probe = args.includes("--probe");
const ziel = wert("--target");

function ende(text) {
  console.error(`Paketbau: ${text}`);
  process.exit(1);
}

function lauf(befehl, argumente, { cwd = client, env = process.env } = {}) {
  console.log(`> ${befehl} ${argumente.join(" ")}`);
  // Unter Windows sind npm und npx Skripte und starten nur über die Shell. Kein Argument hier hat Leerzeichen.
  const r = spawnSync(befehl, argumente, { cwd, env, stdio: "inherit", shell: windows && befehl !== process.execPath });
  if (r.status !== 0) ende(`${befehl} ${argumente[0]} ist gescheitert (${r.status ?? r.error})`);
}

const { version } = JSON.parse(readFileSync(join(launcher, "src-tauri/tauri.conf.json"), "utf8"));
if (!/^\d+\.\d+\.\d+(-beta\.\d+)?$/.test(version ?? "")) ende(`ungültige Version: ${version}`);

/** Trägt die Version in Cargo.toml und Cargo.lock ein; das Programm liest sie beim Bauen von dort. */
function stempeln() {
  const toml = join(client, "Cargo.toml");
  const lock = join(client, "Cargo.lock");
  const text = readFileSync(toml, "utf8");
  const treffer = text.match(/(\[workspace\.package\]\r?\nversion = ")([^"]+)"/);
  if (!treffer) ende("keine Versionszeile in client/Cargo.toml");
  if (treffer[2] === version) return;
  writeFileSync(toml, text.replace(treffer[0], `${treffer[1]}${version}"`));
  // Nur eigene Pakete haben keine Quelle; `salami-` heißt sonst keins.
  const sperre = readFileSync(lock, "utf8");
  const neu = sperre.replace(/(name = "salami-[^"]+"\r?\nversion = ")([^"]+)"/g, `$1${version}"`);
  if (neu === sperre) ende("keine eigenen Pakete in client/Cargo.lock");
  writeFileSync(lock, neu);
}

/** Alle Mod-Dateien, die das Paketverzeichnis als mitgeliefert nennt, und nur die. */
function beilagen() {
  const verzeichnis = JSON.parse(readFileSync(join(client, "core/pack/salami.json"), "utf8"));
  const namen = verzeichnis.mods.flatMap((m) => m.dateien).filter((d) => d.quelle.art === "mitgeliefert").map((d) => d.datei);
  let von = wert("--mods");
  if (!von) {
    lauf(process.execPath, [join(launcher, "scripts/bundle-salami-core.mjs")], { cwd: launcher });
    von = join(wurzel, "mod/build/launcher");
  }
  const nach = join(hier, "beilagen");
  rmSync(nach, { recursive: true, force: true });
  mkdirSync(nach, { recursive: true });
  for (const name of namen) {
    if (!existsSync(join(von, name))) ende(`${name} fehlt in ${von}`);
    cpSync(join(von, name), join(nach, name));
  }
  const uebrig = readdirSync(von).filter((n) => n.endsWith(".jar") && !namen.includes(n));
  if (uebrig.length) ende(`steht nicht in core/pack/salami.json: ${uebrig.join(", ")}`);
}

const umgebung = { ...process.env };
// Der Ablauf auf GitHub setzt das für den alten Launcher mit Symbol in der Leiste; hier zöge es nur eine
// Bibliothek herein, die keiner benutzt.
if (umgebung.RUSTFLAGS?.includes("ayatana")) delete umgebung.RUSTFLAGS;
umgebung.SALAMI_CURSEFORGE_KEY ??= umgebung.SALAMI_CURSEFORGE_API_KEY?.trim() ?? "";
if (!umgebung.SALAMI_CURSEFORGE_KEY) delete umgebung.SALAMI_CURSEFORGE_KEY;
delete umgebung.SALAMI_CURSEFORGE_API_KEY;
const angaben = JSON.parse(readFileSync(join(hier, "angaben.json"), "utf8"));
umgebung.SALAMI_MS_CLIENT_ID ||= angaben.microsoftKennung ?? "";
if (!umgebung.SALAMI_MS_CLIENT_ID) {
  if (!probe) ende("Ohne Microsoft-Kennung (client/paket/angaben.json) kann sich niemand anmelden. Nur mit --probe.");
  delete umgebung.SALAMI_MS_CLIENT_ID;
  console.warn("Paketbau: PROBE ohne Microsoft-Kennung, nicht veröffentlichen.");
}

stempeln();
beilagen();
lauf("npm", ["ci", "--no-audit", "--no-fund"], { cwd: join(client, "ui") });
lauf("npm", ["run", "build"], { cwd: join(client, "ui") });
lauf(process.execPath, [join(hier, "lizenzen.mjs"), join(hier, "LIZENZEN.txt"), ...(ziel ? [ziel] : [])]);

const bau = ["build", "--config", join("..", "paket", "paket.json"), "--ci"];
if (ziel) bau.push("--target", ziel);
if (wert("--bundles")) bau.push("--bundles", wert("--bundles"));
const cli = join(launcher, "node_modules/@tauri-apps/cli/tauri.js");
if (!existsSync(cli)) ende("Tauri fehlt: erst in launcher/ `yarn install --frozen-lockfile`");
const unter = join(...(ziel ? [ziel] : []), "release", "bundle");
const cargoZiel = umgebung.CARGO_TARGET_DIR ?? join(client, "target");
// Sonst käme ein Paket von gestern mit
rmSync(join(cargoZiel, unter), { recursive: true, force: true });
lauf(process.execPath, [cli, ...bau, "--", "--locked"], { cwd: join(client, "desktop"), env: umgebung });

// Die Wayland-Bibliotheken müssen vom System des Spielers kommen, sonst startet das Fenster dort nicht. Der Ablauf
// auf GitHub nimmt sie auch heraus, bricht aber ab, wenn noch ein Ordner mit ihrem Lizenztext da ist.
const appimages = join(cargoZiel, unter, "appimage");
if (existsSync(appimages)) {
  const appdir = readdirSync(appimages).find((n) => n.endsWith(".AppDir"));
  const paket = readdirSync(appimages).find((n) => n.endsWith(".AppImage"));
  // Dasselbe Werkzeug, mit dem Tauri eben gepackt hat
  const packer = join(appimages, "tools/linuxdeploy-plugin-appimage.AppImage");
  if (!appdir || !paket) ende(`kein AppImage in ${appimages}`);
  if (!existsSync(packer)) ende(`Tauri-Werkzeug fehlt: ${packer}`);
  const wurzelDir = join(appimages, appdir);
  for (const weg of readdirSync(wurzelDir, { recursive: true })) if (/wayland[^/]*$/.test(weg)) rmSync(join(wurzelDir, weg), { recursive: true, force: true });
  rmSync(join(appimages, paket));
  lauf(packer, ["--appdir", wurzelDir], {
    cwd: appimages,
    env: { ...umgebung, ARCH: "x86_64", APPIMAGE_EXTRACT_AND_RUN: "1", OUTPUT: paket, LDAI_OUTPUT: paket },
  });
  if (!existsSync(join(appimages, paket))) ende("AppImage nicht neu gepackt");
}

const nach = join(launcher, "src-tauri/target", unter);
rmSync(nach, { recursive: true, force: true });
// Im .app-Paket stecken Verweise, die genau so bleiben müssen, sonst bricht die Signatur.
cpSync(join(cargoZiel, unter), nach, { recursive: true, verbatimSymlinks: true });
console.log(`Paketbau: ${version} liegt unter ${nach}`);
