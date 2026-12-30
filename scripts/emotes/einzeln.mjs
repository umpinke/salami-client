#!/usr/bin/env node
/**
 * node scripts/emotes/einzeln.mjs <datei.mjs> <ausgabe.json> [id]   prüft die Emotes einer Datei mit der Prüfung des Servers
 * und schreibt sie als { "emotes": […] } – zum Ansehen mit ansicht.py, ohne emotes.json anzufassen.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseCatalog } from "../../server/capes/emotes.mjs";

const [datei, ausgabe, id] = process.argv.slice(2);
if (!datei || !ausgabe) { console.error("node scripts/emotes/einzeln.mjs <datei.mjs> <ausgabe.json> [id]"); process.exit(1); }
const alle = (await import(pathToFileURL(resolve(datei)).href)).default;
const { emotes, skipped } = parseCatalog({ emotes: id ? alle.filter((e) => e.id === id) : alle });
if (skipped.length || !emotes.length) { console.error("UNGÜLTIG:", skipped); process.exit(1); }
const zaehlen = (teile = []) => teile.reduce((n, t) => n + (t.boxes?.length ?? 0) + zaehlen(t.parts), 0);
for (const e of emotes) {
  const spuren = Object.entries(e.tracks).map(([k, s]) => `${k} ${s.keys.length}`).join(", ");
  const wuerfel = [...(e.props ?? []), ...(e.throw ? [e.throw] : []), ...(e.costume ? [e.costume] : [])].map((p) => zaehlen(p.parts));
  console.log(`${e.id}: gültig, Schlüsselbilder ${spuren}, Figur ${e.body?.keys.length ?? 0}; Würfel je Requisite ${wuerfel.join("/") || "–"}; ${(JSON.stringify(e).length / 1024).toFixed(1)} KB; reward ${e.reward ?? "FEHLT"}`);
}
writeFileSync(ausgabe, JSON.stringify({ emotes }));
