// Beta-Tester verwalten (wer Beta-Updates des Launchers bekommt). Auf dem Server:
//   sudo -u salami node /opt/salami-capes/beta-testers.mjs list
//   sudo -u salami node /opt/salami-capes/beta-testers.mjs add <uuid> <Name>
//   sudo -u salami node /opt/salami-capes/beta-testers.mjs remove <uuid|Name>
//   … add-owner <uuid> <Name>   (Owner bekommen jeden Build sofort, Tester einmal pro Stunde)
// Datei: $DATA_DIR/beta-testers.json (Standard /var/lib/salami-capes). Der Cape-Server liest sie von selbst neu.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const file = join(process.env.DATA_DIR || "/var/lib/salami-capes", "beta-testers.json");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const data = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { testers: {} };
data.testers ??= {};
data.owners ??= {};
const save = () => { writeFileSync(`${file}.tmp`, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 }); renameSync(`${file}.tmp`, file); };
const dashed = (id) => { const h = id.toLowerCase().replace(/-/g, ""); return h.length === 32 ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : id.toLowerCase(); };

const [cmd, arg, ...rest] = process.argv.slice(2);
if (cmd === "list") {
  for (const [id, name] of Object.entries(data.owners)) console.log(`${id}  ${name}  (Owner)`);
  for (const [id, name] of Object.entries(data.testers)) console.log(`${id}  ${name}`);
  console.log(`${Object.keys(data.testers).length} Beta-Tester`);
} else if (cmd === "add" && arg) {
  const id = dashed(arg);
  if (!UUID.test(id)) { console.error("Das ist keine Minecraft-UUID."); process.exit(1); }
  data.testers[id] = rest.join(" ") || "?";
  save(); console.log(`${data.testers[id]} (${id}) bekommt jetzt Beta-Updates.`);
} else if (cmd === "add-owner" && arg) {
  const id = dashed(arg);
  if (!UUID.test(id)) { console.error("Das ist keine Minecraft-UUID."); process.exit(1); }
  data.owners[id] = rest.join(" ") || "?";
  delete data.testers[id];
  save(); console.log(`${data.owners[id]} (${id}) bekommt jetzt jeden Build sofort.`);
} else if (cmd === "remove" && arg) {
  const all = { ...data.testers, ...data.owners };
  const id = Object.keys(all).find((k) => k === dashed(arg) || all[k].toLowerCase() === arg.toLowerCase());
  if (!id) { console.error("Nicht auf der Liste."); process.exit(1); }
  const name = all[id]; delete data.testers[id]; delete data.owners[id];
  save(); console.log(`${name} bekommt keine Beta-Updates mehr.`);
} else {
  console.error("Aufruf: list | add <uuid> <Name> | add-owner <uuid> <Name> | remove <uuid|Name>"); process.exit(1);
}
