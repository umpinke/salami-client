import type { Gemeinsam, ZielArt } from "../../bruecke/typen";

/** Was sich ohne Bedenken zwischen Profilen teilen lässt. Welten nicht: Eine neuere Version macht sie für ältere unlesbar. */
const TEILBAR = {
  optionen: { path: "options.txt", kind: { type: "file_merge", format: "minecraft_options", local_keys: ["resourcePacks", "incompatibleResourcePacks"] } },
  server: { path: "servers.dat", kind: { type: "file_copy" } },
  pakete: { path: "resourcepacks", kind: { type: "dir_link" } },
  shader: { path: "shaderpacks", kind: { type: "dir_link" } },
  screenshots: { path: "screenshots", kind: { type: "dir_link" } },
  bauplaene: { path: "schematics", kind: { type: "dir_link" } },
} as const;

export type Teil = keyof typeof TEILBAR;
export const TEILE = Object.keys(TEILBAR) as Teil[];

const istTeil = (pfad: string, teil: Teil) => pfad.replace(/\/+$/, "") === TEILBAR[teil].path;

export const teileAus = (g: Gemeinsam): Teil[] => TEILE.filter((t) => g.targets.some((z) => z.enabled && istTeil(z.path, t)));

/** Selbst angelegte Pfade aus dem alten Launcher */
export const andere = (g: Gemeinsam): string[] => g.targets.filter((z) => z.enabled && z.kind.type !== "mods" && !TEILE.some((t) => istTeil(z.path, t))).map((z) => z.path);

/** Ordner sind Verknüpfungen im Profil. Solange eines dabei ist, würde Abwählen sie dort stehen lassen. */
export const fest = (g: Gemeinsam | null, teil: Teil, profile: number): boolean => !!g && profile > 0 && TEILBAR[teil].kind.type === "dir_link" && teileAus(g).includes(teil);

/** Übernimmt die Auswahl; alles, was diese Oberfläche nicht kennt, bleibt unangetastet. */
export function mitTeilen(g: Gemeinsam, name: string, auswahl: Teil[]): Gemeinsam {
  const targets = g.targets.map((z) => {
    const teil = TEILE.find((t) => istTeil(z.path, t));
    return teil ? { ...z, enabled: auswahl.includes(teil) } : z;
  });
  for (const teil of auswahl) {
    if (targets.some((z) => istTeil(z.path, teil))) continue;
    const { path, kind } = TEILBAR[teil];
    targets.push({ id: crypto.randomUUID(), path, enabled: true, kind: structuredClone(kind) as unknown as ZielArt, external_path: null });
  }
  return { ...g, name, targets };
}

export const leer = (platz: number): Gemeinsam => ({ id: crypto.randomUUID(), name: "", description: null, enabled: true, sort_order: platz, targets: [], mods: [] });
