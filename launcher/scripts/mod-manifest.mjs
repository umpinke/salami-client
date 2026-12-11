// Mod-Manifest für Mod-Updates ohne Launcher-Release (Gegenstück: src-tauri/src/integrations/mod_hotupdate.rs).
// Reine Funktionen ohne Netz und ohne Dateizugriff – benutzt von release-mod.mjs, getestet in mod-manifest.test.mjs.
//
// Datei `mod-manifest.json`: { "payload": "<Manifest als JSON-Text>", "signature": "<Base64>" }
// Signiert (Ed25519) sind genau die Bytes `SIGNING_CONTEXT + payload`.
import { createHash, createPrivateKey, createPublicKey, sign, verify } from "node:crypto";
import { inflateRawSync } from "node:zlib";

export const SIGNING_CONTEXT = "salami-mod-manifest-v1\n";
export const FORMAT = 1;

/** Versionen wie in mod_hotupdate.rs: Zahlenteil beliebig lang, Vorab-Teil nach Semver, `+…` zählt nicht. */
export function parseVersion(raw) {
  const withoutBuild = String(raw).trim().split("+")[0];
  const dash = withoutBuild.indexOf("-");
  const core = (dash < 0 ? withoutBuild : withoutBuild.slice(0, dash)).split(".");
  const pre = dash < 0 ? [] : withoutBuild.slice(dash + 1).split(".");
  if (!core.length || core.some((p) => !/^\d+$/.test(p)) || pre.some((p) => !p)) return null;
  return { core: core.map(Number), pre };
}

export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) throw new Error(`Ungültige Version: ${!x ? a : b}`);
  for (let i = 0; i < Math.max(x.core.length, y.core.length); i++) {
    const d = (x.core[i] ?? 0) - (y.core[i] ?? 0);
    if (d) return Math.sign(d);
  }
  if (!x.pre.length || !y.pre.length) return Math.sign(y.pre.length - x.pre.length);
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined || q === undefined) return p === undefined ? -1 : 1;
    if (p === q) continue;
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn) return Math.sign(Number(p) - Number(q));
    if (pn !== qn) return pn ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

/** Mod-Version eines Updates: Launcher-Version + laufende Nummer (1.9.3 → 1.9.3.2, 1.9.4-beta.1 → 1.9.4-beta.1.2). */
export function hotModVersion(base, number) {
  if (!parseVersion(base) || base.includes("+")) throw new Error(`Ungültige Launcher-Version: ${base}`);
  if (!Number.isInteger(number) || number < 1) throw new Error(`Ungültige laufende Nummer: ${number}`);
  return `${base}.${number}`;
}

/** Nächste laufende Nummer zu `base`, aus den Mod-Versionen der bisher veröffentlichten Manifeste. */
export function nextModNumber(base, publishedVersions) {
  let max = 0;
  for (const v of publishedVersions) {
    if (typeof v !== "string" || !v.startsWith(`${base}.`)) continue;
    const rest = v.slice(base.length + 1);
    if (/^\d+$/.test(rest)) max = Math.max(max, Number(rest));
  }
  return max + 1;
}

export const sha256Hex = (bytes) => createHash("sha256").update(bytes).digest("hex");

/**
 * Manifest-Inhalt. `jars`: [{ build, bytes, url, minecraft }]; ohne Jars = alle spielen wieder die
 * mitgelieferte Jar (Rücknahme).
 */
export function buildPayload({ channel, sequence, modVersion, minLauncher, publishedAt, jars }) {
  if (channel !== "stable" && channel !== "beta") throw new Error(`Unbekannter Kanal: ${channel}`);
  if (!Number.isSafeInteger(sequence) || sequence < 1) throw new Error(`Ungültige sequence: ${sequence}`);
  if (!parseVersion(minLauncher)) throw new Error(`Ungültige Mindest-Launcherversion: ${minLauncher}`);
  if (jars.length && !parseVersion(modVersion ?? "")) throw new Error(`Ungültige Mod-Version: ${modVersion}`);
  const entries = {};
  for (const jar of jars) {
    if (!/^[0-9A-Za-z][0-9A-Za-z.-]*$/.test(jar.build) || jar.build.includes("..")) throw new Error(`Ungültiger Build: ${jar.build}`);
    if (!jar.url.startsWith("https://")) throw new Error(`Adresse muss https sein: ${jar.url}`);
    entries[jar.build] = {
      file: `salami-core-${jar.build}.jar`,
      url: jar.url,
      sha256: sha256Hex(jar.bytes),
      size: jar.bytes.length,
      ...(jar.minLauncher ? { min_launcher: jar.minLauncher } : {}),
      minecraft: jar.minecraft ?? [],
    };
  }
  return {
    format: FORMAT,
    channel,
    sequence,
    mod_version: jars.length ? modVersion : null,
    min_launcher: minLauncher,
    published_at: publishedAt,
    jars: entries,
  };
}

/** Signiert den Inhalt und liefert den Text von `mod-manifest.json`. */
export function signManifest(payloadObject, privateKey) {
  const payload = JSON.stringify(payloadObject);
  const signature = sign(null, Buffer.from(SIGNING_CONTEXT + payload, "utf8"), privateKey);
  return `${JSON.stringify({ payload, signature: signature.toString("base64") }, null, 2)}\n`;
}

/** Prüft die Signatur (wie der Launcher) und liefert den Inhalt; wirft bei falscher Signatur. */
export function verifySignedManifest(text, publicKeyBase64) {
  const { payload, signature } = JSON.parse(text);
  if (typeof payload !== "string" || typeof signature !== "string") throw new Error("Kein signiertes Mod-Manifest");
  const ok = verify(null, Buffer.from(SIGNING_CONTEXT + payload, "utf8"), publicKeyFromBase64(publicKeyBase64), Buffer.from(signature, "base64"));
  if (!ok) throw new Error("Signatur passt nicht zum öffentlichen Schlüssel");
  return JSON.parse(payload);
}

const toBase64Url = (b) => Buffer.from(b).toString("base64url");

/** Öffentlicher Schlüssel als Base64 der 32 Roh-Bytes (Format von branding.rs: MOD_MANIFEST_PUBKEY). */
export function publicKeyBase64(key) {
  const jwk = createPublicKey(key).export({ format: "jwk" });
  return Buffer.from(jwk.x, "base64url").toString("base64");
}

export function publicKeyFromBase64(b64) {
  const raw = Buffer.from(b64, "base64");
  if (raw.length !== 32) throw new Error("Öffentlicher Schlüssel muss 32 Bytes haben");
  return createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: toBase64Url(raw) }, format: "jwk" });
}

/** Privater Schlüssel aus den 32 Bytes Seed (nur für Tests mit festen Schlüsseln). */
export function privateKeyFromSeed(seed) {
  const der = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(seed)]);
  return createPrivateKey({ key: der, format: "der", type: "pkcs8" });
}

/** Liest eine Datei aus einem Zip (Jar) – ohne Abhängigkeiten, nur „stored“ und „deflate“. */
export function readZipEntry(zip, name) {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 65535); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Keine Zip-Datei");
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error("Zip-Verzeichnis kaputt");
    const method = zip.readUInt16LE(p + 10);
    const compressed = zip.readUInt32LE(p + 20);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const entryName = zip.toString("utf8", p + 46, p + 46 + nameLen);
    if (entryName === name) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + compressed);
      if (method === 0) return data;
      if (method === 8) return inflateRawSync(data);
      throw new Error(`Zip-Methode ${method} nicht unterstützt`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

/** `version` aus fabric.mod.json einer Jar. */
export function jarModVersion(jarBytes) {
  const entry = readZipEntry(jarBytes, "fabric.mod.json");
  return entry ? JSON.parse(entry.toString("utf8")).version ?? null : null;
}
