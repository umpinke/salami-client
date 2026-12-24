import type { Lader, Profil } from "../bruecke/typen";
import type { Texte } from "../sprache/de";

export const LADER: Record<Lader, string> = { vanilla: "Vanilla", fabric: "Fabric", quilt: "Quilt", neoforge: "NeoForge", forge: "Forge" };

export const versionstext = (p: Profil, t: Texte) =>
  p.loader === "vanilla" ? t.spielen.minecraftOhne(p.game_version) : t.spielen.minecraftMit(p.game_version, LADER[p.loader]);

/** Wie groß ein Name im Band stehen darf. Es zählen die Länge und das längste Wort, denn das bricht nicht um. */
export function namensstufe(name: string): "xl" | "l" | "m" | "s" {
  const wort = Math.max(...name.split(/[\s-]+/).map((w) => w.length));
  if (name.length <= 4) return "xl";
  if (wort <= 8 && name.length <= 17) return "l";
  if (wort <= 11 && name.length <= 26) return "m";
  return "s";
}
