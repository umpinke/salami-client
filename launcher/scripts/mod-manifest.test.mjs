// node --test scripts/mod-manifest.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import {
  buildPayload,
  compareVersions,
  hotModVersion,
  jarModVersion,
  nextModNumber,
  privateKeyFromSeed,
  publicKeyBase64,
  signManifest,
  verifySignedManifest,
} from "./mod-manifest.mjs";

// RFC 8032, Testvektor 1 – nur für Tests. Derselbe Schlüssel steckt in den Rust-Tests (mod_hotupdate.rs).
const TEST_SEED = Buffer.from("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60", "hex");
const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "src-tauri", "fixtures", "mod-manifest-test.json");

/** Das Test-Manifest, das auch der Rust-Test prüft (src-tauri/fixtures/mod-manifest-test.json). */
export function fixtureText() {
  const payload = buildPayload({
    channel: "stable",
    sequence: 1,
    modVersion: "1.9.3.1",
    minLauncher: "1.9.3",
    publishedAt: "2026-12-11T00:00:00.000Z",
    jars: [
      {
        build: "26.3",
        bytes: Buffer.from("hello"),
        url: "https://github.com/umpinke/salami-client/releases/download/mod-1.9.3.1/salami-core-26.3.jar",
        minecraft: ["26.3"],
      },
    ],
  });
  return signManifest(payload, privateKeyFromSeed(TEST_SEED));
}

test("öffentlicher Schlüssel passt zum RFC-8032-Testvektor", () => {
  const pub = Buffer.from(publicKeyBase64(privateKeyFromSeed(TEST_SEED)), "base64").toString("hex");
  assert.equal(pub, "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
});

test("Rust-Fixture ist aktuell (sonst: node scripts/mod-manifest.test.mjs --write-fixture)", () => {
  assert.equal(readFileSync(FIXTURE, "utf8"), fixtureText());
});

test("gültiges Manifest wird angenommen", () => {
  const key = publicKeyBase64(privateKeyFromSeed(TEST_SEED));
  const payload = verifySignedManifest(fixtureText(), key);
  assert.equal(payload.mod_version, "1.9.3.1");
  assert.equal(payload.jars["26.3"].sha256, "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  assert.equal(payload.jars["26.3"].size, 5);
  assert.equal(payload.jars["26.3"].file, "salami-core-26.3.jar");
});

test("falscher Schlüssel und veränderter Inhalt fallen durch", () => {
  const other = publicKeyBase64(privateKeyFromSeed(Buffer.alloc(32, 7)));
  assert.throws(() => verifySignedManifest(fixtureText(), other), /Signatur/);
  const key = publicKeyBase64(privateKeyFromSeed(TEST_SEED));
  const tampered = fixtureText().replace("1.9.3.1", "9.9.9.9");
  assert.throws(() => verifySignedManifest(tampered, key), /Signatur/);
});

test("Versionen und laufende Nummer", () => {
  assert.equal(hotModVersion("1.9.3", 2), "1.9.3.2");
  assert.equal(hotModVersion("1.9.4-beta.1", 1), "1.9.4-beta.1.1");
  assert.equal(nextModNumber("1.9.3", ["1.9.3.1", "1.9.3.4", "1.9.2.9", null, "1.9.3"]), 5);
  assert.equal(nextModNumber("1.9.4", []), 1);
  assert.equal(compareVersions("1.9.3.1", "1.9.3+26.3"), 1);
  assert.equal(compareVersions("1.9.3.9", "1.9.4"), -1);
  assert.equal(compareVersions("1.9.4-beta.1.1", "1.9.4-beta.1"), 1);
  assert.equal(compareVersions("1.9.4-beta.1.1", "1.9.4"), -1);
  assert.throws(() => hotModVersion("1.9.3", 0));
});

test("leeres Manifest (Rücknahme) und ungültige Eingaben", () => {
  const p = buildPayload({ channel: "beta", sequence: 5, modVersion: null, minLauncher: "1.9.3", publishedAt: "x", jars: [] });
  assert.equal(p.mod_version, null);
  assert.deepEqual(p.jars, {});
  const base = { channel: "stable", sequence: 1, modVersion: "1.9.3.1", minLauncher: "1.9.3", publishedAt: "x" };
  assert.throws(() => buildPayload({ ...base, jars: [{ build: "../x", bytes: Buffer.from("a"), url: "https://a" }] }));
  assert.throws(() => buildPayload({ ...base, jars: [{ build: "26.3", bytes: Buffer.from("a"), url: "http://a" }] }));
  assert.throws(() => buildPayload({ ...base, channel: "nightly", jars: [] }));
});

test("Version aus fabric.mod.json einer Jar", () => {
  assert.equal(jarModVersion(makeZip("fabric.mod.json", JSON.stringify({ version: "1.9.3.1+26.3" }))), "1.9.3.1+26.3");
  assert.equal(jarModVersion(makeZip("other.txt", "x")), null);
});

/** Minimale Zip-Datei mit einem deflate-Eintrag. */
function makeZip(name, text) {
  const data = Buffer.from(text);
  const packed = deflateRawSync(data);
  const nameBytes = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(packed.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(packed.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  central.writeUInt32LE(0, 42);
  const cdOffset = local.length + nameBytes.length + packed.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length + nameBytes.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);
  return Buffer.concat([local, nameBytes, packed, central, nameBytes, eocd]);
}

if (process.argv.includes("--write-fixture")) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(FIXTURE, fixtureText());
  console.log(`geschrieben: ${FIXTURE}`);
}
