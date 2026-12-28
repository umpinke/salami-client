import { test } from "node:test";
import assert from "node:assert/strict";
import type { FileNode } from "../types/fileSystem.ts";
import { preselectedPaths, toggledSelection } from "./file-tree-selection.ts";

const NAMES = ["resourcepacks", "options.txt", "SalamiClient", "config", "mods"];

/** Baut den Baum aus relativen Pfaden (`/` am Ende = leerer Ordner). */
function tree(base: string, separator: string, files: string[]): FileNode {
  const root: FileNode = { name: "profil", path: base, is_dir: true, children: [], size: 0, last_modified: null };
  for (const file of files) {
    let node = root;
    const parts = file.split("/").filter(Boolean);
    parts.forEach((name, i) => {
      let child = node.children!.find((c) => c.name === name);
      if (!child) {
        const isDir = i < parts.length - 1 || file.endsWith("/");
        child = { name, path: node.path + separator + name, is_dir: isDir, children: isDir ? [] : undefined, size: 0, last_modified: null };
        node.children!.push(child);
      }
      node = child;
    });
  }
  return root;
}

const FILES = [
  "mods/a.jar", "Config/a.toml", "SalamiClient/icon.png", "options.txt", "resourcepacks/a.zip",
  "saves/Welt/level.dat", "screenshots/a.png", "logs/latest.log", "crash-reports/x.txt", "servers.dat",
  "essential/microsoft_accounts.json", "accounts.json", "kubejs/config/a.json", "replay/mods/a.txt",
];

for (const [system, base, separator] of [
  ["Windows", "C:\\Users\\leo\\AppData\\Roaming\\salamiclient\\SalamiClient\\data\\profiles\\config-mods", "\\"],
  ["Linux", "/home/leo/.local/share/SalamiClient/mods/profil", "/"],
]) {
  test(`Vorauswahl nur nach Namen im Profil (${system})`, () => {
    const selected = [...preselectedPaths(tree(base, separator, FILES), NAMES)]
      .map((path) => path.slice(base.length + 1).split(separator).join("/"))
      .sort();
    assert.deepEqual(selected, [
      "Config", "Config/a.toml", "SalamiClient", "SalamiClient/icon.png", "mods", "mods/a.jar",
      "options.txt", "resourcepacks", "resourcepacks/a.zip",
    ].sort());
  });
}

test("Persönliches in vorausgewählten Ordnern bleibt draußen, der Ordner zählt dann nicht als ganz", () => {
  const root = tree("P", "/", [
    "config/sodium.json", "config/ias.json", "config/ias/accounts_v1.dat", "config/x/logs/a.txt", "config/x/debug.log",
    "config/x/ok.toml", "config/y/ok.toml", "config/accounting.json", "config/session-lock.toml", "mods/a.jar",
  ]);
  assert.deepEqual([...preselectedPaths(root, NAMES)].sort(), [
    "P/config/accounting.json", "P/config/session-lock.toml", "P/config/sodium.json", "P/config/x/ok.toml",
    "P/config/y", "P/config/y/ok.toml", "P/mods", "P/mods/a.jar",
  ].sort());
});

test("abgewählte Datei nimmt den Ordner darüber mit heraus", () => {
  const root = tree("P", "/", ["config/x/a.txt", "config/x/b.txt", "config/c.txt"]);
  const config = root.children![0];
  const all = toggledSelection(root, new Set(), config, true);
  assert.equal(all.size, 5);
  const a = config.children![0].children![0];
  assert.deepEqual([...toggledSelection(root, all, a, false)].sort(), ["P/config/c.txt", "P/config/x/b.txt"]);
  assert.equal(toggledSelection(root, all, config, false).size, 0);
});
