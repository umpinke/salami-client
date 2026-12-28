// node --test scripts/release-ci.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ciRunHistoryProblems, ciRunProblems, findReusableRun, ownRuns, spawnPlain } from "./release-ci.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const COMMIT = "a".repeat(40);
const NEWER = "b".repeat(40);
const OTHER = "c".repeat(40);
const LABEL = `Release-Build ${COMMIT} (macOS/Linux + Windows)`;
const expected = { repo: "umpinke/salami-client", login: "besitzer" };
const NOW = Date.parse("2026-12-28T12:00:00Z");

const run = (changes = {}) => ({
  id: 1,
  display_title: LABEL,
  status: "completed",
  conclusion: "success",
  created_at: "2026-12-28T10:00:00Z",
  path: ".github/workflows/launcher-mac-linux.yml",
  head_branch: "main",
  head_sha: COMMIT,
  event: "workflow_dispatch",
  actor: { login: "besitzer" },
  triggering_actor: { login: "besitzer" },
  repository: { full_name: "umpinke/salami-client" },
  head_repository: { full_name: "umpinke/salami-client" },
  ...changes,
});

test("eigener Lauf zählt, auch wiederholt und mit neuerem main", () => {
  assert.deepEqual(ciRunProblems(run(), expected), []);
  assert.deepEqual(ciRunProblems(run({ run_attempt: 3, head_sha: NEWER }), expected), []);
  assert.deepEqual(ciRunProblems(run({ path: ".github/workflows/launcher-mac-linux.yml@refs/heads/main" }), expected), []);
});

test("der Name allein reicht nicht", () => {
  const foreign = {
    actor: { login: "fremd" },
    triggering_actor: { login: "fremd" },
    head_branch: "anderer-zweig",
    path: ".github/workflows/anderer.yml",
    event: "push",
    repository: { full_name: "fremd/salami-client" },
    head_repository: { full_name: "fremd/salami-client" },
    head_sha: undefined,
  };
  for (const [key, value] of Object.entries(foreign)) {
    const candidate = run({ [key]: value });
    assert.equal(ciRunProblems(candidate, expected).length, 1, key);
    assert.equal(findReusableRun([candidate], LABEL, expected, NOW), undefined, key);
  }
  // fehlende Angaben und ein unbekanntes eigenes Konto zählen nie als eigen
  assert.ok(ciRunProblems({}, expected).length > 0);
  assert.ok(ciRunProblems(run({ actor: null, triggering_actor: null }), { ...expected, login: null }).length > 0);
});

test("fremder erfolgreicher Lauf wird nicht statt des gescheiterten eigenen genommen", () => {
  const runs = [run({ id: 666, actor: { login: "fremd" } }), run({ id: 1, conclusion: "cancelled" })];
  assert.equal(findReusableRun(runs, LABEL, expected, NOW), undefined);
  assert.deepEqual(ownRuns(runs, LABEL, expected).foreign.map((r) => r.id), [666]);
  assert.equal(findReusableRun([...runs, run({ id: 2 })], LABEL, expected, NOW).id, 2);
});

test("zu alte Läufe und andere Namen bleiben außen vor", () => {
  assert.equal(findReusableRun([run({ created_at: "2026-12-01T00:00:00Z" })], LABEL, expected, NOW), undefined);
  assert.equal(findReusableRun([run({ display_title: "Prüfbau" })], LABEL, expected, NOW), undefined);
});

test("Stand des Laufs: enthält den Release-Commit und liegt auf main", () => {
  // Verlauf: COMMIT → NEWER = main; OTHER ist ein Nebenzweig
  const compare = (base, head) => (base === COMMIT && head === NEWER ? "ahead" : "diverged");
  const check = (head_sha, mainSha = NEWER) => ciRunHistoryProblems(run({ head_sha }), { commit: COMMIT, mainSha, compare });
  assert.deepEqual(check(COMMIT), []);
  assert.deepEqual(check(NEWER), []);
  assert.equal(check(OTHER).length, 2);
  assert.equal(check(COMMIT, null).length, 1);
  assert.equal(ciRunHistoryProblems(run({ head_sha: NEWER }), { commit: COMMIT, mainSha: NEWER, compare: () => null }).length, 1);
});

test("Argumente laufen nie durch eine Shell", () => {
  const nasty = 'main;echo${IFS}X>beweis.txt;# "&|%PATH%';
  const result = spawnPlain(process.execPath, ["-e", "process.stdout.write(process.argv[1])", nasty], { encoding: "utf8", shell: true });
  assert.equal(result.stdout, nasty);
  assert.throws(() => spawnPlain("gh release view", undefined), TypeError);
  // In den Release-Skripten gibt es nur den einen festen Aufruf von npx über die Shell
  const source = readFileSync(join(here, "release.mjs"), "utf8");
  assert.equal(source.match(/shell:\s*true/g).length, 1);
  assert.match(source, /const build =\s*"npx [^"`$]*";\s*finish\(spawnSync\(build, \{[^}]*shell: true/);
  for (const file of ["release-mod.mjs", "auto-release.mjs"]) assert.doesNotMatch(readFileSync(join(here, file), "utf8"), /shell:\s*true/);
});
