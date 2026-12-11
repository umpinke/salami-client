// Baut salami-core für alle Minecraft-Versionen und legt die Jars nach
// mod/build/launcher/salami-core-<version>.jar, von wo der Installer sie als
// mods/salami-core-<version>.jar mitliefert (bundle.resources in src-tauri/tauri.release-local.json).
// Danach muss packs/salami-packs.json dazu passen (scripts/update-salami-pack.mjs).
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const modDir = join(root, "..", "mod");
const outDir = join(modDir, "build", "launcher");
const windows = process.platform === "win32";

// Erwartete Jars: eine pro Stonecutter-Version ([„…“]-Abschnitte in stonecutter.properties.toml)
const builds = [...readFileSync(join(modDir, "stonecutter.properties.toml"), "utf8").matchAll(/^\["([^"]+)"\]\s*$/gm)].map((m) => m[1]);

// Alte Jars weg, damit der Installer nichts Veraltetes mitnimmt
rmSync(outDir, { recursive: true, force: true });

// Voller Pfad: cmd sucht nicht immer im aktuellen Ordner (NoDefaultCurrentDirectoryInExePath).
// .bat-Dateien lassen sich nur über die Shell starten, daher dort selbst quoten.
// "launcherBundle" ohne Projektpfad läuft in allen Versionen.
// Die Jars tragen die Launcher-Version (Watermark „Version“, Mod Menu), nicht die Platzhalter-Version der Mod.
// release-mod.mjs (Mod-Update ohne Launcher-Release) gibt eine eigene Version vor: --salami-version 1.9.3.2
const versionArg = process.argv.indexOf("--salami-version");
const launcherVersion =
  versionArg >= 0
    ? process.argv[versionArg + 1]
    : JSON.parse(readFileSync(join(root, "src-tauri", "tauri.conf.json"), "utf8")).version;
if (!/^[0-9A-Za-z.+-]+$/.test(launcherVersion ?? "")) {
  console.error(`Launcher-Version in src-tauri/tauri.conf.json ist ungültig: ${launcherVersion}`);
  process.exit(1);
}
const args = ["launcherBundle", `-PsalamiVersion=${launcherVersion}`, "--console=plain"];
const options = { cwd: modDir, stdio: "inherit" };
const result = windows
  ? spawnSync(`"${join(modDir, "gradlew.bat")}" ${args.join(" ")}`, { ...options, shell: true })
  : spawnSync(join(modDir, "gradlew"), args, options);

const jars = builds.map((build) => join(outDir, `salami-core-${build}.jar`));
const missing = jars.filter((jar) => !existsSync(jar));
if (result.status !== 0 || builds.length === 0 || missing.length > 0) {
  console.error(`salami-core konnte nicht gebaut werden (fehlt: ${missing.join(", ") || "alles"})`);
  process.exit(result.status || 1);
}
console.log(`salami-core bereit: ${jars.join(", ")}`);
