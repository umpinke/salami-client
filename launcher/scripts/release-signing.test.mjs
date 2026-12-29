// Signaturen für Updates: node --test scripts/release-signing.test.mjs
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { signUpdateFiles, verifyUpdateSignature } from "./release-signing.mjs";

const b64 = (text) => Buffer.from(text).toString("base64");

test("Signatur muss die Version nennen, die das Update ankündigt", () => {
  const dir = mkdtempSync(join(tmpdir(), "salami-sig-"));
  try {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const id = randomBytes(8);
    const raw = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
    const pubkey = b64(`untrusted comment: test\n${Buffer.concat([Buffer.from("Ed"), id, raw]).toString("base64")}\n`);
    const file = join(dir, "paket.exe");
    writeFileSync(file, "Salami");
    const signature = (comment) => {
      const body = sign(null, createHash("blake2b512").update("Salami").digest(), privateKey);
      const global = sign(null, Buffer.concat([body, Buffer.from(comment)]), privateKey);
      return b64(`untrusted comment: x\n${Buffer.concat([Buffer.from("ED"), id, body]).toString("base64")}\ntrusted comment: ${comment}\n${global.toString("base64")}\n`);
    };
    const mit = signature("timestamp:1\tfile:paket.exe\tversion:2.1.10");
    assert.equal(verifyUpdateSignature(file, mit, pubkey, "2.1.10"), true);
    assert.equal(verifyUpdateSignature(file, mit, pubkey, "2.1.1"), false);
    const ohne = signature("timestamp:1\tfile:paket.exe");
    assert.equal(verifyUpdateSignature(file, ohne, pubkey), true);
    assert.equal(verifyUpdateSignature(file, ohne, pubkey, "2.1.10"), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ohne Version wird nichts signiert", async () => {
  await assert.rejects(signUpdateFiles({ files: [] }), /version fehlt/);
});
