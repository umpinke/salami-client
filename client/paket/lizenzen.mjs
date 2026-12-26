// Sammelt die Lizenztexte von allem, was im Programm steckt, in eine Datei fürs Paket.
//   node client/paket/lizenzen.mjs <Zieldatei> [<ziel>]
// Bricht ab, wenn etwas eine Lizenz hat, die hier nicht ausdrücklich erlaubt ist.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const client = join(dirname(fileURLToPath(import.meta.url)), "..");
const [nach, ziel] = process.argv.slice(2);
// MPL-2.0 gilt nur je Datei: Quelltext nennen reicht, solange wir an den Paketen nichts ändern.
const FREI = new Set("MIT MIT-0 Apache-2.0 BSD-2-Clause BSD-3-Clause ISC Zlib 0BSD CC0-1.0 Unlicense Unicode-3.0 Unicode-DFS-2016 MPL-2.0 BSL-1.0 CDLA-Permissive-2.0 OFL-1.1 bzip2-1.0.6".split(" "));

/** Reicht eine der wählbaren Lizenzen? `A OR B`, `A AND B`, Klammern, `WITH`, altes `A/B` */
function erlaubt(ausdruck) {
  const t = (ausdruck ?? "").replaceAll("/", " OR ").replace(/ WITH [\w.-]+/g, "").match(/\(|\)|[\w.+-]+/g) ?? [];
  let i = 0;
  const oder = () => { let w = und(); while (t[i] === "OR") { i++; const r = und(); w = w || r; } return w; };
  const und = () => { let w = teil(); while (t[i] === "AND") { i++; const r = teil(); w = w && r; } return w; };
  const teil = () => { if (t[i] !== "(") return FREI.has(t[i++]); i++; const w = oder(); i++; return w; };
  return t.length > 0 && oder() && i === t.length;
}

const teile = [];
const args = ["metadata", "--format-version", "1", "--locked", ...(ziel ? ["--filter-platform", ziel] : [])];
const daten = JSON.parse(execFileSync("cargo", args, { cwd: client, maxBuffer: 1 << 28 }));
const knoten = new Map(daten.resolve.nodes.map((k) => [k.id, k]));
const pakete = new Map(daten.packages.map((p) => [p.id, p]));
// Nur, was wirklich ins Programm kommt, also ohne Prüf- und Bauhilfen
const drin = new Set();
const offen = [daten.packages.find((p) => p.name === "salami-desktop").id];
while (offen.length) {
  const id = offen.pop();
  if (drin.has(id)) continue;
  drin.add(id);
  for (const d of knoten.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) offen.push(d.pkg);
}
for (const id of drin) {
  const p = pakete.get(id);
  if (p.source) teile.push({ name: `${p.name} ${p.version}`, lizenz: p.license, quelle: p.repository, ordner: dirname(p.manifest_path) });
}
const ui = join(client, "ui");
const sperre = JSON.parse(readFileSync(join(ui, "package-lock.json"), "utf8")).packages;
for (const [pfad, p] of Object.entries(sperre)) {
  if (!pfad || p.dev || p.devOptional || p.optional) continue;
  const ordner = join(ui, pfad);
  const j = JSON.parse(readFileSync(join(ordner, "package.json"), "utf8"));
  teile.push({ name: `${j.name} ${j.version}`, lizenz: j.license, quelle: j.repository?.url ?? j.repository, ordner });
}
teile.push({ name: "Archivo", lizenz: "OFL-1.1", quelle: "https://github.com/Omnibus-Type/Archivo", ordner: join(ui, "public"), datei: "archivo-OFL.txt" });

const schlecht = teile.filter((t) => !erlaubt(t.lizenz));
if (schlecht.length) {
  for (const t of schlecht) console.error(`Lizenz prüfen: ${t.name}: ${t.lizenz}`);
  process.exit(1);
}
const texte = new Map();
for (const t of teile.sort((a, b) => a.name.localeCompare(b.name))) {
  const dateien = t.datei ? [t.datei] : existsSync(t.ordner) ? readdirSync(t.ordner).filter((n) => /^(licen[cs]e|copying|notice|copyright|unlicense)([-._].*)?$/i.test(n)) : [];
  const text = dateien.sort().map((n) => { try { return readFileSync(join(t.ordner, n), "utf8").trim(); } catch { return ""; } }).filter(Boolean).join("\n\n") || `Lizenz: ${t.lizenz}`;
  if (!texte.has(text)) texte.set(text, []);
  texte.get(text).push(`${t.name} (${t.lizenz})${t.quelle ? ` ${t.quelle}` : ""}`);
}
const strich = "=".repeat(80);
const kopf = "Der Salami Client benutzt diese freien Bausteine. / Salami Client uses these open source components.\n";
writeFileSync(nach, kopf + [...texte].map(([text, namen]) => `\n${strich}\n${namen.join("\n")}\n${strich}\n\n${text}\n`).join(""));
console.log(`Lizenzen: ${teile.length} Bausteine, ${texte.size} Texte`);
