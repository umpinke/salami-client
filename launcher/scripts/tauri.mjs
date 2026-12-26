// `yarn tauri build …`, wie es der Ablauf auf GitHub aufruft: gibt an den Paketbau weiter.
// Liegt launcher/probe.json da (nur auf Prüfzweigen), wird ein Probepaket gebaut und danach geprüft.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const launcher = join(dirname(fileURLToPath(import.meta.url)), "..");
const paket = join(launcher, "../client/paket");
const args = process.argv.slice(2);
if (args.shift() !== "build") {
  console.error("Hier geht nur `tauri build`. Zum Entwickeln: client/README.md");
  process.exit(1);
}
// Die alten Zusatzangaben (--config) stehen jetzt in client/paket/paket.json.
const weiter = args.filter((a, i) => a !== "--config" && args[i - 1] !== "--config");
const probe = existsSync(join(launcher, "probe.json"));
const node = (datei, mit) => {
  const r = spawnSync(process.execPath, [join(paket, datei), ...mit], { stdio: "inherit", cwd: launcher });
  if (r.status !== 0) process.exit(r.status || 1);
};
node("bauen.mjs", [...weiter, ...(probe ? ["--probe"] : [])]);
if (probe) node("probe.mjs", weiter);
