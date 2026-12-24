import { createStore, type StoreApi } from "zustand";
import { befehle } from "../../bruecke/befehle";
import type { Bereich, Fehler, Id, Kurzinfo, Lader, Plattform, Suche } from "../../bruecke/typen";
import { alsFehler, useDaten } from "../../speicher/daten";
import { passendeLader, schluessel } from "./gemeinsam";

export type Sortierung = NonNullable<Suche["sortierung"]>;
export const SORTIERUNGEN: Sortierung[] = ["relevanz", "downloads", "beliebt", "neu", "aktualisiert"];

export interface Wahl {
  text: string;
  art: Bereich;
  quelle: Plattform;
  sortierung: Sortierung;
  minecraft: string[];
  lader: Lader[];
  kategorien: string[];
  seite: "client" | "server" | null;
}

export interface Suchstand extends Wahl {
  filterOffen: boolean;
  /** `null`: noch keine Antwort auf die jetzige Suche */
  treffer: Kurzinfo[] | null;
  gesamt: number;
  /** Mehr gibt es nicht. */
  ende: boolean;
  laedtMehr: boolean;
  fehler: Fehler | null;
  /** Das Nachladen ging schief; das Bisherige bleibt stehen. */
  mehrFehler: Fehler | null;
  /** So weit war die Liste gerollt, für den Rückweg von der Detailseite. */
  rolle: number;
}

export const OHNE_FILTER = { minecraft: [], lader: [], kategorien: [], seite: null } satisfies Partial<Wahl>;
const SEITE = 40;
const RUHE = 300;

const ANFANG: Suchstand = {
  text: "",
  art: "mod",
  quelle: "modrinth",
  sortierung: "relevanz",
  ...OHNE_FILTER,
  filterOffen: true,
  treffer: null,
  gesamt: 0,
  ende: false,
  laedtMehr: false,
  fehler: null,
  mehrFehler: null,
  rolle: 0,
};

export interface Sucher {
  stand: StoreApi<Suchstand>;
  /** Ändert die Suche; Tippen wartet kurz, alles andere gilt sofort. */
  aendern(teil: Partial<Wahl>): void;
  /** Sucht jetzt neu. */
  suchen(): void;
  mehr(): void;
  /** Beim Anzeigen der Seite: sucht nur, wenn noch nichts da ist oder sich das Profil geändert hat. */
  zeigen(art?: Bereich): void;
}

/** Was wirklich gefragt wird. Im Profil bestimmen dessen Version und Loader. */
export function anfrage(w: Wahl, profil: { game_version: string; loader: Lader } | undefined): Suche {
  const mitLader = w.art === "mod" || w.art === "modpack";
  return {
    text: w.text.trim(),
    bereich: w.art,
    minecraft: profil ? [profil.game_version] : w.minecraft,
    lader: !mitLader ? [] : profil ? passendeLader(profil.loader) : w.lader,
    kategorien: w.kategorien,
    seite: w.quelle === "modrinth" ? w.seite : null,
    sortierung: w.sortierung,
    anzahl: SEITE,
  };
}

export function sucherAnlegen(profil?: Id): Sucher {
  const stand = createStore<Suchstand>(() => ({ ...ANFANG, filterOffen: !profil }));
  /** Nur die Antwort auf die jeweils letzte Frage zählt. */
  let lauf = 0;
  let uhr = 0;
  let zuletzt = "";
  let vorgabe: Bereich | undefined;

  const ziel = () => (profil ? useDaten.getState().profile?.find((p) => p.id === profil) : undefined);
  const suchen = () => {
    clearTimeout(uhr);
    const meiner = ++lauf;
    const s = stand.getState();
    const suche = anfrage(s, ziel());
    zuletzt = JSON.stringify([s.quelle, suche]);
    stand.setState({ treffer: null, gesamt: 0, ende: false, fehler: null, mehrFehler: null, laedtMehr: false, rolle: 0 });
    // Ohne Schlüssel gibt es nichts zu fragen; die Seite erklärt das.
    if (s.quelle === "curse_forge" && useDaten.getState().programm?.curseforge === false) return;
    befehle.plattform_suche({ plattform: s.quelle, suche: { ...suche, ab: 0 } }).then(
      (a) => {
        if (meiner === lauf) stand.setState({ treffer: ohneDoppelte(a.treffer), gesamt: a.gesamt, ende: a.treffer.length < SEITE || a.treffer.length >= a.gesamt });
      },
      (f) => {
        if (meiner === lauf) stand.setState({ fehler: alsFehler(f) });
      },
    );
  };

  /** Stelle auf der Plattform; Doppelte zählen dort mit. */
  let gelesen = 0;
  stand.subscribe((s) => {
    if (s.treffer === null) gelesen = 0;
  });

  return {
    stand,
    suchen,
    aendern(teil) {
      const vorher = stand.getState();
      const neu = { ...teil };
      // Kategorien heißen je Art und Plattform anders.
      if ((teil.art && teil.art !== vorher.art) || (teil.quelle && teil.quelle !== vorher.quelle)) neu.kategorien = [];
      stand.setState(neu);
      clearTimeout(uhr);
      lauf++;
      if (Object.keys(teil).every((k) => k === "text")) uhr = window.setTimeout(suchen, RUHE);
      else suchen();
    },
    mehr() {
      const s = stand.getState();
      if (!s.treffer || s.ende || s.laedtMehr) return;
      const meiner = lauf;
      const ab = Math.max(gelesen, SEITE);
      stand.setState({ laedtMehr: true, mehrFehler: null });
      befehle.plattform_suche({ plattform: s.quelle, suche: { ...anfrage(s, ziel()), ab } }).then(
        (a) => {
          if (meiner !== lauf) return;
          gelesen = ab + a.treffer.length;
          stand.setState((x) => ({
            treffer: ohneDoppelte([...(x.treffer ?? []), ...a.treffer]),
            gesamt: a.gesamt,
            ende: a.treffer.length === 0 || gelesen >= a.gesamt,
            laedtMehr: false,
          }));
        },
        (f) => {
          if (meiner === lauf) stand.setState({ mehrFehler: alsFehler(f), laedtMehr: false });
        },
      );
    },
    zeigen(art) {
      const s = stand.getState();
      if (art !== vorgabe) {
        vorgabe = art;
        if (art && art !== s.art) stand.setState({ art, kategorien: [] });
      }
      const jetzt = stand.getState();
      const frage = JSON.stringify([jetzt.quelle, anfrage(jetzt, ziel())]);
      if (frage !== zuletzt || jetzt.fehler) suchen();
    },
  };
}

function ohneDoppelte(liste: Kurzinfo[]): Kurzinfo[] {
  const da = new Set<string>();
  return liste.filter((k) => !da.has(schluessel(k)) && da.add(schluessel(k)));
}

const alle = new Map<string, Sucher>();

/** Je Profil (und einmal für die Seite „Mods“) bleibt die Suche beim Wechseln der Seite erhalten. */
export function sucherFuer(profil?: Id): Sucher {
  const name = profil ?? "";
  let s = alle.get(name);
  if (!s) alle.set(name, (s = sucherAnlegen(profil)));
  return s;
}
