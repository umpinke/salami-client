// Wer Capes im Launcher prüfen darf. Auf dem Server:
//   sudo -u salami node /opt/salami-capes/cape-reviewers.mjs list
//   sudo -u salami node /opt/salami-capes/cape-reviewers.mjs add <uuid> <Name>
//   sudo -u salami node /opt/salami-capes/cape-reviewers.mjs remove <uuid|Name>
// Datei: $DATA_DIR/cape-reviewers.json (Standard /var/lib/salami-capes). Der Cape-Server liest sie von selbst neu.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const file = join(process.env.DATA_DIR || "/var/lib/salami-capes", "cape-reviewers.json");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const data = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
data.reviewers ??= {};
const save = () => { writeFileSync(`${file}.tmp`, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 }); renameSync(`${file}.tmp`, file); };

const [cmd, arg, ...rest] = process.argv.slice(2);
if (cmd === "list") {
  for (const [id, name] of Object.entries(data.reviewers)) console.log(`${id}  ${name}`);
} else if (cmd === "add" && arg && UUID.test(arg.toLowerCase())) {
  data.reviewers[arg.toLowerCase()] = rest.join(" ") || "?";
  save(); console.log(`${rest.join(" ")} darf jetzt Capes prüfen.`);
} else if (cmd === "remove" && arg) {
  const id = Object.keys(data.reviewers).find((k) => k === arg.toLowerCase() || data.reviewers[k].toLowerCase() === arg.toLowerCase());
  if (!id) { console.error("Nicht auf der Liste."); process.exit(1); }
  const name = data.reviewers[id]; delete data.reviewers[id];
  save(); console.log(`${name} prüft keine Capes mehr.`);
} else {
  console.error("Aufruf: list | add <uuid> <Name> | remove <uuid|Name>"); process.exit(1);
}
