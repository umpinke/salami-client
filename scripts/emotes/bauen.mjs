#!/usr/bin/env node
/**
 * node scripts/emotes/bauen.mjs [ausgabe.json]   schreibt alle Emotes nach server/capes/emotes.json
 * Prüft sie dabei mit derselben Prüfung wie der Server. Die Bewegungen stehen in den Dateien daneben, das Werkzeug in werkzeug.mjs.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseCatalog } from "../../server/capes/emotes.mjs";

/** Reihenfolge im Menü; jedes Emote steht in <id>.mjs. Verdiente und gekaufte brauchen `reward`, sonst hat sie jeder gratis. */
const REIHE = [
  "wave", "cheer", "clap", "facepalm", "point", "shrug", "salute", "bow", "dance", "tpose", "backflip", "roundhouse", "chill",
  "guitar_solo", "campfire", "paper_plane", "idea", "balloon", "jetpack", "salami_snack", "hide", "void_step", "levitate", "merry_christmas",
  "pushups", "twerk", "hand_heart", "salami_boxing", "salami_throne", "rocket_ride", "mic_drop", "titan_palm", "play_dead",
];
/** Die bisherigen Weihnachts-Emotes blieben auf Wunsch unverändert, als alle anderen neu gemacht wurden. */
const weihnachten = JSON.parse(readFileSync(new URL("./weihnachten.json", import.meta.url), "utf8"));
const emotes = (await Promise.all(REIHE.map((id) => import(`./${id}.mjs`)))).flatMap((datei) => datei.default);
// neben „Frohe Weihnachten“ einreihen
emotes.splice(emotes.findIndex((emote) => emote.id === "merry_christmas"), 0, ...weihnachten);
const { emotes: gut, skipped } = parseCatalog({ emotes });
if (skipped.length) { console.error("ungültig:", skipped); process.exit(1); }

/** Je Schlüsselbild kurz in einer Zeile, damit Änderungen lesbar bleiben. */
const zeilen = (wert, tiefe = 0) => {
  const kurz = JSON.stringify(wert);
  if (kurz.length <= 150 || typeof wert !== "object" || wert === null) return kurz;
  const ein = " ".repeat(tiefe + 1), aus = " ".repeat(tiefe);
  if (Array.isArray(wert)) {
    // viele kleine Einträge (Schlüsselbilder, Würfel) nebeneinander
    if (wert.every((w) => JSON.stringify(w).length < 110)) {
      const reihen = [""];
      for (const w of wert.map((w) => JSON.stringify(w))) {
        if (reihen.at(-1).length + w.length > 160) reihen.push("");
        reihen[reihen.length - 1] += (reihen.at(-1) ? "," : "") + w;
      }
      return `[\n${reihen.map((r) => ein + r).join(",\n")}\n${aus}]`;
    }
    return `[\n${wert.map((w) => ein + zeilen(w, tiefe + 1)).join(",\n")}\n${aus}]`;
  }
  return `{\n${Object.entries(wert).map(([k, w]) => `${ein}${JSON.stringify(k)}:${zeilen(w, tiefe + 1)}`).join(",\n")}\n${aus}}`;
};
const datei = process.argv[2] ?? fileURLToPath(new URL("../../server/capes/emotes.json", import.meta.url));
/** Steht oben in der Datei, für alle, die sie zuerst öffnen. */
const KOMMENTAR = [
  "Emote-Katalog des Salami Clients. Der Cape-Server liefert ihn unter /v1/emotes/catalog aus; das Spiel lädt ihn beim Start",
  "und sofort neu, wenn sich diese Datei auf dem Server ändert – ohne Launcher-Update. Eine Kopie steckt als Notfall-Liste in der Mod.",
  "Diese Datei entsteht aus scripts/emotes (node scripts/emotes/bauen.mjs): Bewegungen dort ändern, nicht hier. Format: README.md.",
];
const text = `{"_comment":${JSON.stringify(KOMMENTAR, null, 1)},\n"emotes":[\n${gut.map((e) => zeilen(e)).join(",\n")}\n]}\n`;
JSON.parse(text);
writeFileSync(datei, text);
for (const e of gut) {
  const bilder = Object.values(e.tracks).map((s) => s.keys.length).join("/");
  console.log(e.id.padEnd(16), (e.loop ? "Schleife" : `${e.duration} s`).padEnd(9), `Bilder ${bilder} + ${e.body?.keys.length ?? 0}`.padEnd(28), `${(JSON.stringify(e).length / 1024).toFixed(1)} KB`, e.reward ?? "");
}
console.log(`${gut.length} Emotes, ${(text.length / 1024).toFixed(0)} KB → ${datei}`);
