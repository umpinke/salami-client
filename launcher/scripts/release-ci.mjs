// GitHub-Läufe für release.mjs: welche davon als eigener Release-Build zählen. Was hier durchkommt,
// wird signiert und an alle Spieler verteilt – der Name eines Laufs ist frei wählbar und beweist nichts.
//
// Ohne Seiteneffekte, damit es sich testen lässt: node --test scripts/release-ci.test.mjs
import { spawnSync } from "node:child_process";

export const CI_WORKFLOW = "launcher-mac-linux.yml";
export const CI_BRANCH = "main";
const CI_WORKFLOW_PATH = `.github/workflows/${CI_WORKFLOW}`;
// Artefakte eines Workflow-Laufs hält GitHub 7 Tage (retention-days im Workflow)
const CI_RUN_MAX_AGE_MS = 6 * 24 * 60 * 60 * 1000;

const sameName = (a, b) => typeof a === "string" && typeof b === "string" && a !== "" && a.toLowerCase() === b.toLowerCase();

/** Programm ohne Shell starten: Argumente kommen genau so an, egal welche Zeichen darin stehen. */
export function spawnPlain(command, commandArgs, options = {}) {
  if (!Array.isArray(commandArgs)) throw new TypeError("Argumente als Liste übergeben, nicht als Befehlszeile");
  return spawnSync(command, commandArgs, { ...options, shell: false });
}

/**
 * Was am Lauf nicht stimmt (leer = alles in Ordnung). `run` ist die Antwort von
 * GET /repos/{repo}/actions/runs/{id}, `login` das eigene gh-Konto.
 *
 * `triggering_actor` ist bei `gh run rerun` der, der wiederholt hat – auch der muss es selbst sein.
 */
export function ciRunProblems(run, { repo, login }) {
  const problems = [];
  const expect = (ok, what, value) => { if (!ok) problems.push(`${what}: ${value ?? "fehlt"}`); };
  expect(sameName(run?.repository?.full_name, repo), "Repo", run?.repository?.full_name);
  expect(sameName(run?.head_repository?.full_name, repo), "Quell-Repo", run?.head_repository?.full_name);
  // GitHub hängt je nach Schnittstelle „@<ref>“ an den Pfad
  expect(run?.path?.split("@")[0] === CI_WORKFLOW_PATH, "Workflow", run?.path);
  expect(run?.head_branch === CI_BRANCH, "Zweig", run?.head_branch);
  expect(run?.event === "workflow_dispatch", "Auslöser", run?.event);
  expect(sameName(run?.actor?.login, login), "Gestartet von", run?.actor?.login);
  expect(sameName(run?.triggering_actor?.login, login), "Zuletzt angestoßen von", run?.triggering_actor?.login);
  expect(/^[0-9a-f]{40}$/.test(run?.head_sha ?? ""), "Stand", run?.head_sha);
  return problems;
}

/**
 * Stand des Laufs gegen die Zweige prüfen: `head_sha` ist die Spitze von main beim Start, nicht unbedingt
 * der gebaute Commit (den nennt nur die Eingabe `commit`). Er muss den Release-Commit enthalten und selbst
 * auf main liegen – ein Tag namens „main“ steht sonst genauso in `head_branch`.
 * `compare(a, b)` liefert den Status von GET /compare/{a}...{b}.
 */
export function ciRunHistoryProblems(run, { commit, mainSha, compare }) {
  const contains = (base, head) => base === head || ["ahead", "identical"].includes(compare(base, head));
  if (!mainSha) return [`Stand von ${CI_BRANCH} ließ sich nicht abfragen`];
  const problems = [];
  if (!contains(commit, run.head_sha)) problems.push(`Stand ${run.head_sha.slice(0, 7)} enthält den Release-Commit ${commit.slice(0, 7)} nicht`);
  if (!contains(run.head_sha, mainSha)) problems.push(`Stand ${run.head_sha.slice(0, 7)} liegt nicht auf ${CI_BRANCH}`);
  return problems;
}

/** Läufe mit dem gesuchten Namen, getrennt nach eigenen und fremden. */
export function ownRuns(runs, label, expected) {
  const named = runs.filter((r) => r.display_title === label);
  return {
    own: named.filter((r) => ciRunProblems(r, expected).length === 0),
    foreign: named.filter((r) => ciRunProblems(r, expected).length > 0),
  };
}

/** Eigener laufender oder fertiger Lauf, den ein erneuter Aufruf weiterbenutzen kann. */
export function findReusableRun(runs, label, expected, now = Date.now()) {
  return ownRuns(runs, label, expected).own.find(
    (r) => (r.status !== "completed" || r.conclusion === "success") && now - Date.parse(r.created_at) < CI_RUN_MAX_AGE_MS,
  );
}
