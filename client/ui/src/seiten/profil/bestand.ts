import { useCallback, useEffect, useMemo } from "react";
import { create } from "zustand";
import { befehle } from "../../bruecke/befehle";
import type { Fehler, Id, Kurzinfo, Plattform, Profil, Profilinhalte } from "../../bruecke/typen";
import { alsFehler, fehlerMelden } from "../../speicher/daten";
import { fragen } from "../../speicher/start";
import { arbeiten, useEreignis } from "./arbeit";
import { eintraege, kurzSchluessel, type Eintrag, type Updates } from "./liste";

interface Suchlauf {
  neu: Updates;
  laeuft: boolean;
  fehler: Fehler | null;
}

interface Bestand {
  inhalte: Record<Id, { liste?: Profilinhalte; fehler?: Fehler }>;
  /** Titel und Bild von den Plattformen; `null`: gefragt, aber unbekannt */
  kurz: Record<string, Kurzinfo | null>;
  /** Gefundene Updates je Profil, Version und Loader; einmal je Sitzung von allein gesucht */
  updates: Record<string, Suchlauf>;
}

const useSpeicher = create<Bestand>(() => ({ inhalte: {}, kurz: {}, updates: {} }));

const JE_ANFRAGE = 100;

/** Bilder sind Beiwerk: Ohne Netz fehlen sie einfach. */
async function kurzLaden(liste: Profilinhalte) {
  const { kurz } = useSpeicher.getState();
  const offen: Record<Plattform, Set<string>> = { modrinth: new Set(), curse_forge: new Set() };
  for (const { source: q } of liste.inhalte) {
    if (q.type !== "modrinth" && q.type !== "curse_forge") continue;
    const id = String(q.project_id);
    if (id && !(kurzSchluessel(q.type, id) in kurz)) offen[q.type].add(id);
  }
  for (const plattform of ["modrinth", "curse_forge"] as const) {
    const ids = [...offen[plattform]];
    for (let i = 0; i < ids.length; i += JE_ANFRAGE) {
      const teil = ids.slice(i, i + JE_ANFRAGE);
      try {
        const infos = await befehle.plattform_projekte({ plattform, projekte: teil });
        const neu: Record<string, Kurzinfo | null> = Object.fromEntries(teil.map((id) => [kurzSchluessel(plattform, id), null]));
        for (const info of infos) neu[kurzSchluessel(plattform, info.projekt)] = info;
        useSpeicher.setState((s) => ({ kurz: { ...s.kurz, ...neu } }));
      } catch {
        break;
      }
    }
  }
}

const laeufe: Record<Id, number> = {};
async function laden(profil: Id) {
  const meiner = (laeufe[profil] = (laeufe[profil] ?? 0) + 1);
  let raus: { liste?: Profilinhalte; fehler?: Fehler };
  try {
    raus = { liste: await befehle.inhalte_liste({ profil }) };
  } catch (f) {
    raus = { fehler: alsFehler(f) };
  }
  if (meiner !== laeufe[profil]) return;
  useSpeicher.setState((s) => ({ inhalte: { ...s.inhalte, [profil]: raus } }));
  if (raus.liste) void kurzLaden(raus.liste);
}

const suchschluessel = (p: Profil) => `${p.id}/${p.game_version}/${p.loader}`;
const LEER: Updates = {};

/** `still`: von allein, dann ohne Meldung bei Fehlern */
export async function updatesSuchen(p: Profil, still = false) {
  const k = suchschluessel(p);
  const alt = useSpeicher.getState().updates[k];
  if (alt?.laeuft) return;
  const setzen = (s: Partial<Suchlauf>) =>
    useSpeicher.setState((b) => ({ updates: { ...b.updates, [k]: { neu: LEER, laeuft: false, fehler: null, ...b.updates[k], ...s } } }));
  setzen({ laeuft: true, fehler: null });
  try {
    const { neu, fehler } = await befehle.inhalte_aktualisierungen({ profil: p.id, vorgang: crypto.randomUUID() });
    setzen({ neu: Object.fromEntries(neu.map((a) => [a.inhalt, a])), laeuft: false, fehler: fehler[0]?.fehler ?? null });
    if (!still) for (const f of fehler) fehlerMelden(f.fehler);
  } catch (f) {
    setzen({ laeuft: false, fehler: alsFehler(f) });
    if (!still) fehlerMelden(f);
  }
}

/** Nach dem Einbauen: Diese Einträge haben kein Update mehr. */
function erledigt(p: Profil, ids: string[]) {
  const k = suchschluessel(p);
  useSpeicher.setState((b) => {
    const alt = b.updates[k];
    if (!alt) return b;
    return { updates: { ...b.updates, [k]: { ...alt, neu: Object.fromEntries(Object.entries(alt.neu).filter(([id]) => !ids.includes(id))) } } };
  });
}

export const eintragschluessel = (profil: Id, id: string) => `${profil}/inhalt/${id}`;

/** `fertig` bekommt die neuen Titel. */
export async function aktualisieren(p: Profil, ids: string[], fertig: (neu: string[]) => void) {
  await arbeiten(
    ids.map((id) => eintragschluessel(p.id, id)),
    async (vorgang) => {
      const a = await befehle.inhalte_aktualisieren({ profil: p.id, inhalte: ids, vorgang });
      await laden(p.id);
      const { hand } = a;
      for (const f of a.fehler) fehlerMelden(f.fehler);
      erledigt(p, ids);
      if (a.neu.length && !hand) fertig(a.neu);
      if (hand) fragen({ art: "handladung", hand, danach: () => void aktualisieren(p, ids, fertig) });
    },
  );
  await updatesSuchen(p, true);
}

/** Inhalte eines Profils samt gefundener Updates; bleibt beim Reiterwechsel erhalten. */
export function useBestand(p: Profil) {
  const stand = useSpeicher((s) => s.inhalte[p.id]);
  const kurz = useSpeicher((s) => s.kurz);
  const lauf = useSpeicher((s) => s.updates[suchschluessel(p)]);
  // Das Alte bleibt stehen, bis das Neue da ist: Unter „Mods“ kann inzwischen etwas dazugekommen sein.
  useEffect(() => void laden(p.id), [p.id]);
  useEreignis("inhalte_geaendert", ({ profil }) => {
    if (profil === p.id) void laden(p.id);
  });
  const liste = useMemo<Eintrag[] | undefined>(() => stand?.liste && eintraege(stand.liste, kurz), [stand, kurz]);
  const nochmal = useCallback(() => {
    useSpeicher.setState((s) => {
      const inhalte = { ...s.inhalte };
      delete inhalte[p.id];
      return { inhalte };
    });
    void laden(p.id);
  }, [p.id]);
  return { liste, fehler: stand?.fehler, kaputt: stand?.liste?.kaputt.length ?? 0, updates: lauf?.neu ?? LEER, sucht: lauf?.laeuft ?? false, gesucht: lauf !== undefined, nochmal };
}

export type Profilbestand = ReturnType<typeof useBestand>;
