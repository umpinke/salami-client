import { useEffect } from "react";
import { create } from "zustand";
import { befehle } from "../../bruecke/befehle";
import { hoere } from "../../bruecke/ereignisse";
import type { Id, Profil, Profilinhalte, Quelle } from "../../bruecke/typen";
import { schluessel, type Kennung } from "./gemeinsam";

export interface Bestand {
  /** „plattform:projekt“ → Version */
  projekte: Map<string, string>;
  roh: Profilinhalte;
}

/** Was in den Profilen steckt, die gerade zu sehen sind. Jede Änderung wirft den Stand des Profils weg. */
const useBestaende = create<{ liste: Record<Id, Bestand> }>(() => ({ liste: {} }));
const unterwegs = new Map<Id, Promise<Bestand>>();
let hoert = false;

function ausQuelle(q: Quelle): [string, string] | null {
  if (q.type === "modrinth") return [schluessel({ plattform: "modrinth", projekt: q.project_id }), q.version_id];
  if (q.type === "curse_forge") return [schluessel({ plattform: "curse_forge", projekt: String(q.project_id) }), String(q.file_id)];
  return null;
}

export function bestandLaden(profil: Id): Promise<Bestand> {
  if (!hoert) {
    hoert = true;
    void hoere("inhalte_geaendert", ({ profil: p }) => {
      unterwegs.delete(p);
      if (p in useBestaende.getState().liste) void bestandLaden(p).catch(() => {});
    });
  }
  const schon = unterwegs.get(profil);
  if (schon) return schon;
  const neu = befehle.inhalte_liste({ profil }).then((roh) => {
    const projekte = new Map(roh.inhalte.map((i) => ausQuelle(i.source)).filter((x) => x !== null));
    const b = { projekte, roh };
    if (unterwegs.get(profil) === neu) useBestaende.setState((s) => ({ liste: { ...s.liste, [profil]: b } }));
    return b;
  });
  unterwegs.set(profil, neu);
  neu.catch(() => unterwegs.get(profil) === neu && unterwegs.delete(profil));
  return neu;
}

/** Lädt den Bestand, sobald das Bauteil kurz stehen bleibt; beim schnellen Rollen durch viele Profile also nicht. */
export function useBestand(profil: Id | undefined): Bestand | undefined {
  useEffect(() => {
    if (!profil) return;
    const uhr = setTimeout(() => void bestandLaden(profil).catch(() => {}), 80);
    return () => clearTimeout(uhr);
  }, [profil]);
  return useBestaende((s) => (profil ? s.liste[profil] : undefined));
}

export const useInstalliert = (profil: Id | undefined, k: Kennung): string | undefined => useBestand(profil)?.projekte.get(schluessel(k));

/** Steckt das Projekt schon in jedem dieser Profile? Solange einer der Bestände fehlt: nein. */
export function useUeberall(k: Kennung | undefined, profile: Profil[]): boolean {
  return useBestaende((s) => k !== undefined && profile.length > 0 && profile.every((p) => s.liste[p.id]?.projekte.has(schluessel(k))));
}
