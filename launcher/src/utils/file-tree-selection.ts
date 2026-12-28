import type { FileNode } from "../types/fileSystem";

/**
 * Auswahl im Dateibaum (Profil-Export). Ein ausgewählter Ordner steht für alles darin – auch für
 * Dateien, die der Baum nicht zeigt (`.name`). Deshalb ist ein Ordner nur ausgewählt, wenn nichts
 * darunter fehlt.
 *
 * Verglichen wird immer mit den Namen im Baum, nie mit dem vollen Pfad: Unter Windows liegt jedes Profil
 * in `…\salamiclient\SalamiClient\…`, ein Vergleich mit „SalamiClient“ träfe dort jede Datei.
 */

/** Persönliches, das nie von allein ausgewählt wird – auch nicht innerhalb vorausgewählter Ordner. */
const PRIVATE_FOLDERS = new Set(["saves", "screenshots", "logs", "crash-reports", "ias"]);
const PRIVATE_WORDS = new Set(["account", "accounts", "credential", "credentials", "session", "sessions", "ias"]);

export function isPrivateNode(node: FileNode): boolean {
  const name = node.name.toLowerCase();
  if (node.is_dir) return PRIVATE_FOLDERS.has(name);
  if (/\.(?:log|log\.gz|key|pem)$/.test(name)) return true;
  // z. B. microsoft_accounts.json (Essential), accounts.json, ias.json (Konten-Wechsler)
  return /\.(?:json|dat|bin|txt|db)(?:\.[^.]+)?$/.test(name) && name.split(/[^a-z0-9]+/).some((word) => PRIVATE_WORDS.has(word));
}

function addTree(node: FileNode, selected: Set<string>) {
  selected.add(node.path);
  node.children?.forEach((child) => addTree(child, selected));
}

/** Fügt hinzu, was nicht persönlich ist; `true`, wenn dabei nichts ausgelassen wurde. */
function addPublic(node: FileNode, selected: Set<string>): boolean {
  if (isPrivateNode(node)) return false;
  let complete = true;
  for (const child of node.children ?? []) complete = addPublic(child, selected) && complete;
  if (complete) selected.add(node.path);
  return complete;
}

/** Vorauswahl: Einträge direkt im Profilordner, die genau so heißen (Groß-/Kleinschreibung egal). */
export function preselectedPaths(root: FileNode, names: readonly string[]): Set<string> {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  const selected = new Set<string>();
  for (const child of root.children ?? []) {
    if (wanted.has(child.name.toLowerCase())) addPublic(child, selected);
  }
  return selected;
}

/** Neue Auswahl nach einem Klick. Fehlt etwas in einem Ordner, gilt auch der Ordner nicht mehr als ausgewählt. */
export function toggledSelection(root: FileNode, selected: ReadonlySet<string>, node: FileNode, select: boolean): Set<string> {
  const next = new Set(selected);
  if (select) {
    addTree(node, next);
    return next;
  }
  const removeTree = (entry: FileNode) => {
    next.delete(entry.path);
    entry.children?.forEach(removeTree);
  };
  removeTree(node);
  const dropParents = (entry: FileNode): boolean => {
    if (entry.path === node.path) return true;
    const inside = entry.children?.some(dropParents) ?? false;
    if (inside) next.delete(entry.path);
    return inside;
  };
  dropParents(root);
  return next;
}
