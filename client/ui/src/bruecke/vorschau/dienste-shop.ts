/** Nachgebauter Shop: Kataloge aus `server/capes`, Angelegtes, eigene Capes und Galerie. */
import type { Angelegtes, Belohnungen, Bewegung, Bundle, Capesammlung, EigenesCape, Galeriecape, Hut, Katalog, Namen, Teilart } from "../dienste";
import { angemeldet, fehler, warten, type Nachbau, type Umfeld } from "./umfeld";

// Lädt nur die Vorschau; in das fertige Programm kommt nichts davon (die Notfallkopie steckt im Rust-Teil).
const DATEIEN = import.meta.glob<string>(
  ["../../../../../server/capes/{hats,buddies,belts,wings,emotes,bundles,official-capes}.json"],
  { query: "?raw", import: "default" },
);
const BILDER = import.meta.glob<string>("../../../../../server/capes/official-capes/*.png", { query: "?url", import: "default", eager: true });
const adresse = (name: string) => BILDER[`../../../../../server/capes/official-capes/${name}.png`] ?? "";

async function datei<T>(name: string): Promise<T> {
  const lesen = DATEIEN[`../../../../../server/capes/${name}.json`];
  if (!lesen) throw new Error(`${name}.json fehlt`);
  return JSON.parse(await lesen()) as T;
}

type Rohbundle = Pick<Bundle, "id" | "names" | "texts" | "colors"> & {
  from: string;
  to?: string;
  claimUntil?: string;
  always?: boolean;
  items: { type: Teilart; id: string; minutes: number; points: number }[];
};
const TAG = 86_400_000;
/** Beginn des Tages in Berlin; Bundles liegen im Winter, das genügt hier. */
const tag = (t: string) => Date.parse(`${t}T00:00:00+01:00`);

async function bauen(): Promise<Katalog> {
  const [{ hats }, { buddies }, { belts }, { wings }, { emotes }, { bundles }] = await Promise.all([
    datei<Pick<Katalog, "hats">>("hats"),
    datei<Pick<Katalog, "buddies">>("buddies"),
    datei<Pick<Katalog, "belts">>("belts"),
    datei<Pick<Katalog, "wings">>("wings"),
    datei<Pick<Katalog, "emotes">>("emotes"),
    datei<{ bundles: Rohbundle[] }>("bundles"),
  ]);
  const alle = { hat: hats, belt: belts, wings, buddy: buddies, emote: emotes };
  return {
    stand: "frisch",
    hats: hats.filter((h) => !buddies.some((b) => b.id === h.id)),
    buddies,
    belts,
    wings,
    emotes,
    bundles: bundles.map(({ from, to, claimUntil, always, items, ...rest }) => ({
      ...rest,
      beginn: tag(from),
      ende: always || !to ? null : tag(to) + TAG,
      abholbar_bis: always || !claimUntil ? null : tag(claimUntil) + TAG,
      items: items.flatMap((i) => {
        const teil = alle[i.type].find((x) => x.id === i.id);
        return teil?.reward ? [{ ...i, quest: `b-${rest.id}-${i.id}`.replaceAll("_", "-"), reward: teil.reward, names: teil.names }] : [];
      }),
    })),
  };
}
let geladen: Promise<Katalog> | undefined;
export const katalog = () => (geladen ??= bauen());

const platz = (h: Hut) => h.slot ?? "head";
const hueteStreiten = (a: Hut, b: Hut) => platz(a) === platz(b) || !!a.covers?.includes(platz(b)) || !!b.covers?.includes(platz(a));

// ---------------------------------------------------------------- Capes

type Offiziell = { id: string; names: Namen; owners?: string[]; anim?: { frames: number; ms: number } };
const bewegung = (c: Offiziell): Bewegung | null => c.anim ? { bilder: c.anim.frames, ms: c.anim.ms, fassung: "1" } : null;

/** Schlichtes Cape-Bild im Raster 64 × 32 */
const gemalt = (grund: string, muster: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32" width="512" height="256" shape-rendering="crispEdges"><path fill="${grund}" d="M0 0h22v17H0zM22 0h24v22H22z"/><path fill="${muster}" d="M3 4h6v2H3zM3 8h6v2H3zM3 12h6v2H3zM38 5h6v3h-6zM38 11h6v3h-6z"/></svg>`,
  )}`;
const eigeneBilder = new Map([
  ["c1", gemalt("#24513a", "#e9d9a7")],
  ["c2", gemalt("#33415c", "#ff8f6b")],
  ["c3", gemalt("#5a2747", "#8fd3ff")],
]);
const cape = (id: string, name: string, stand: EigenesCape["pruefung"]["stand"], grund: string | null = null): EigenesCape => ({
  id,
  name,
  created: Date.now() - 5 * TAG,
  breite: 512,
  hoehe: 256,
  bild: `bild-${id}`,
  bewegung: null,
  pruefung: { stand, grund },
});

/** Ersatz für `salami-bild:`; `null`: gehört nicht hierher */
export function shopbild(pfad: string): string | null {
  const [art, id = ""] = pfad.split("/");
  if (art === "cape") return eigeneBilder.get(id) ?? "";
  if (art === "galerie") return adresse(id) || gemalt("#7a3b1d", "#ffd98a");
  if (art === "capestreifen") return adresse(`${id}.anim`);
  return null;
}

type Shopbefehl =
  | "katalog_lesen"
  | "belohnungen_lesen"
  | "angelegtes_lesen"
  | "angelegtes_aendern"
  | `salamicape${string}` & keyof import("../dienste").Dienstbefehle
  | "galerie_lesen"
  | "galerie_uebernehmen"
  | "galerie_melden";

export function shop(u: Umfeld): Nachbau<Shopbefehl> {
  const belohnungen: Belohnungen = { stand: "frisch", rewards: [], capes: {} };
  let traegt: Angelegtes = { hats: ["beanie"], belts: [], wings: "", buddies: [], place: "shoulder" };
  let sammlung: Capesammlung = {
    selected: "builtin:neon",
    capes: [cape("c1", "Waldläufer", "angenommen"), cape("c2", "Sonnenaufgang", "wird_geprueft"), cape("c3", "Nachtschicht", "abgelehnt", "Das Logo gehört einer Firma.")],
  };
  let nummer = 10;

  const finde = (id: string) => {
    const c = sammlung.capes.find((x) => x.id === id);
    if (!c) throw fehler("gibt_es_nicht", "Dieses Cape gibt es nicht mehr.");
    return c;
  };
  const setzen = (neu: Partial<Capesammlung>) => {
    sammlung = { ...sammlung, ...neu };
    u.sende("salamicapes_geaendert", null);
    return null;
  };
  const dazu = (neu: EigenesCape, bild: string, waehlen: boolean) => {
    eigeneBilder.set(neu.id, bild);
    setzen({ capes: [neu, ...sammlung.capes], ...(waehlen ? { selected: neu.id } : {}) });
    return neu;
  };
  const galerie = async (): Promise<Galeriecape[]> => {
    const { capes } = await datei<{ capes: Offiziell[] }>("official-capes");
    const ich = u.konto()?.id ?? "";
    const vomServer = capes.filter((c) => !c.owners || c.owners.includes(ich));
    const eigenes = (bild: string) => sammlung.capes.find((c) => c.bild === bild)?.id ?? null;
    return [
      ...vomServer.map((c) => ({ bild: c.id, offiziell: true, names: c.names, seit: Date.now() - 20 * TAG, traeger: 14, bewegung: bewegung(c), eigenes: eigenes(c.id) })),
      ...[1, 2, 3].map((n) => ({ bild: `spieler${n}`, offiziell: false, names: null, seit: Date.now() - n * TAG, traeger: 4 - n, bewegung: null, eigenes: eigenes(`spieler${n}`) })),
    ];
  };

  return {
    katalog_lesen: () => katalog(),
    belohnungen_lesen: () => (u.konto() ? belohnungen : { ...belohnungen, stand: "unbekannt" }),
    angelegtes_lesen: () => traegt,
    async angelegtes_aendern({ schritte }) {
      angemeldet(u);
      const k = await katalog();
      const listen = { hat: k.hats, belt: k.belts, wings: k.wings, buddy: k.buddies };
      const neu = { ...traegt, hats: traegt.hats ?? [], belts: traegt.belts ?? [], buddies: traegt.buddies ?? [] };
      for (const s of schritte) {
        const ohne = (id: string) => s.art === "alles_ablegen" || id === s.id;
        if (s.teil === "hat") neu.hats = neu.hats.filter((id) => !ohne(id));
        if (s.teil === "belt") neu.belts = neu.belts.filter((id) => !ohne(id));
        if (s.teil === "wings" && ohne(neu.wings ?? "")) neu.wings = "";
        if (s.teil === "buddy") neu.buddies = neu.buddies.filter((b) => !ohne(b.id));
        if (s.art !== "anlegen") continue;

        const teil = listen[s.teil].find((x) => x.id === s.id);
        if (!teil) throw fehler("gibt_es_nicht", "Das gibt es nicht mehr.");
        if (teil.reward && !belohnungen.rewards.includes(teil.reward)) throw fehler("nicht_erlaubt", "Das musst du dir erst verdienen.");
        if (s.teil === "hat") neu.hats = [...neu.hats.filter((id) => !k.hats.some((h) => h.id === id && hueteStreiten(h, teil))), s.id];
        if (s.teil === "belt") {
          const ort = (id: string) => k.belts.find((b) => b.id === id)?.slot ?? "hip";
          neu.belts = [...neu.belts.filter((id) => ort(id) !== ort(s.id)), s.id];
        }
        if (s.teil === "wings") neu.wings = s.id;
        if (s.teil === "buddy") {
          const place = s.platz ?? neu.place;
          const rest = neu.buddies.filter((b) => b.place !== place);
          if (rest.length >= 3) throw fehler("voll", "Mehr als drei Buddys gehen nicht.", "Leg erst einen ab.");
          neu.buddies = [...rest, { id: s.id, place }];
        }
      }
      traegt = neu;
      u.sende("angelegtes_geaendert", null);
      return traegt;
    },

    salamicapes_liste: () => structuredClone(sammlung),
    salamicape_hinzufuegen({ quelle, name, ersetzt }) {
      const alt = ersetzt ? finde(ersetzt) : null;
      const neu = cape(`c${++nummer}`, name ?? alt?.name ?? "Mein Cape", "nicht_eingereicht");
      const war = alt !== null && sammlung.selected === alt.id;
      if (alt) sammlung.capes = sammlung.capes.filter((c) => c !== alt);
      return dazu(neu, quelle.art === "gemalt" ? `data:image/png;base64,${quelle.png}` : gemalt("#3a5f8a", "#ffffff"), war);
    },
    salamicape_umbenennen: ({ cape: id, name }) => (finde(id), setzen({ capes: sammlung.capes.map((c) => (c.id === id ? { ...c, name } : c)) })),
    salamicape_loeschen: ({ cape: id }) => setzen({ capes: sammlung.capes.filter((c) => c.id !== id), selected: sammlung.selected === id ? null : sammlung.selected }),
    salamicape_waehlen({ cape: id }) {
      angemeldet(u);
      if (id && !id.startsWith("builtin:")) finde(id);
      return setzen({ selected: id });
    },
    async salamicape_einreichen({ cape: id }) {
      angemeldet(u);
      finde(id);
      await warten(500);
      const pruefung = { stand: "wird_geprueft" as const, grund: null };
      setzen({ capes: sammlung.capes.map((c) => (c.id === id ? { ...c, pruefung } : c)) });
      return pruefung;
    },
    salamicape_vorlage_speichern: () => "salami-cape-vorlage.png",
    galerie_lesen: async () => ({ stand: "frisch", capes: await galerie() }),
    async galerie_uebernehmen({ bild, waehlen }) {
      const g = (await galerie()).find((c) => c.bild === bild);
      if (!g) throw fehler("gibt_es_nicht", "Dieses Cape gibt es nicht mehr.");
      if (g.eigenes) {
        if (waehlen) setzen({ selected: g.eigenes });
        return finde(g.eigenes);
      }
      const neu = { ...cape(`c${++nummer}`, g.names?.de_de ?? g.names?.en_us ?? "Aus der Galerie", "angenommen"), bild, bewegung: g.bewegung };
      return dazu(neu, shopbild(`galerie/${bild}`) ?? "", waehlen);
    },
    async galerie_melden() {
      angemeldet(u);
      await warten(300);
      return "gemeldet" as const;
    },
  };
}
