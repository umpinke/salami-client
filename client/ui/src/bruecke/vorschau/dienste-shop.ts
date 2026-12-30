/**
 * Nachgebauter Shop: Kataloge aus `server/capes`, Angelegtes, eigene Capes und Galerie. Schalter in der Adresse:
 * `bereich` = bundles | punkte | capes | hat | belt | wings | buddy | emote | mini, `teil` = Kennung des gewählten Teils
 * (Bundles: `hat/kabuto`, Capes: `eigen:c1`), `bundle` = Kennung, `capes` = salami | eigene | galerie;
 * `shop` = laedt | fehler | leer | gespeichert | unbekannt | alles | outfit | voll | weg (jede Änderung scheitert) |
 * abgelehnt | keinebundles | vorbei; `galerie` = leer | weg | laedt | gespeichert | 300; `eigene` = leer | kaputt | laedt;
 * `pruefen` = an | leer | weg (dieses Konto prüft Capes); `konto=abgelaufen`.
 */
import type { Angelegtes, Belohnungen, Bewegung, Bundle, Capesammlung, EigenesCape, Galeriecape, Hut, Katalog, Namen, Shopteil, Teilart, Wartend } from "../dienste";
import { ablaufend, angemeldet, fehler, wahl, warten, type Nachbau, type Umfeld } from "./umfeld";

// Lädt nur die Vorschau; in das fertige Programm kommt nichts davon (die Notfallkopie steckt im Rust-Teil).
const DATEIEN = import.meta.glob<string>(
  ["../../../../../server/capes/{hats,buddies,belts,wings,emotes,bundles,shop,official-capes}.json"],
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
  items: Rohteil[];
  more?: Rohteil[];
};
type Rohteil = { type: Teilart | "cape"; id: string; minutes: number; points: number };
const TAG = 86_400_000;
/** Beginn des Tages in Berlin; Bundles liegen im Winter, das genügt hier. */
const tag = (t: string) => Date.parse(`${t}T00:00:00+01:00`);

async function bauen(): Promise<Katalog> {
  const [{ hats }, { buddies }, { belts }, { wings }, { emotes }, { bundles }, { shop }, { capes }] = await Promise.all([
    datei<Pick<Katalog, "hats">>("hats"),
    datei<Pick<Katalog, "buddies">>("buddies"),
    datei<Pick<Katalog, "belts">>("belts"),
    datei<Pick<Katalog, "wings">>("wings"),
    datei<Pick<Katalog, "emotes">>("emotes"),
    datei<{ bundles: Rohbundle[] }>("bundles"),
    datei<{ shop: Pick<Shopteil, "type" | "id" | "price">[] }>("shop"),
    datei<{ capes: (Offiziell & { reward?: string })[] }>("official-capes"),
  ]);
  const alle = { hat: hats, belt: belts, wings, buddy: buddies, emote: emotes, cape: capes };
  return {
    stand: "frisch",
    hats: hats.filter((h) => !buddies.some((b) => b.id === h.id)),
    buddies,
    belts,
    wings,
    emotes,
    bundles: bundles.map(({ from, to, claimUntil, always, items, more = [], ...rest }) => ({
      ...rest,
      beginn: tag(from),
      ende: always || !to ? null : tag(to) + TAG,
      abholbar_bis: always || !claimUntil ? null : tag(claimUntil) + TAG,
      items: [...items, ...more].sort((x, y) => x.minutes - y.minutes).flatMap((i) => {
        const teil = alle[i.type].find((x) => x.id === i.id);
        return teil?.reward ? [{ ...i, quest: `b-${rest.id}-${i.id}`.replaceAll("_", "-"), reward: teil.reward, names: teil.names, ...(i.type === "cape" ? { cape: i.id } : {}) }] : [];
      }),
    })),
    shop: shop.flatMap((i) => {
      const teil = alle[i.type].find((x) => x.id === i.id);
      return teil?.reward ? [{ ...i, reward: teil.reward, names: teil.names, ...(i.type === "cape" ? { cape: i.id } : {}) }] : [];
    }),
  };
}
let geladen: Promise<Katalog> | undefined;
export const katalog = () => (geladen ??= bauen());

const WEG = fehler("dienst_weg", "Der Salami-Server antwortet nicht.", "Prüfe dein Internet oder versuch es gleich noch einmal.");
const nie = () => new Promise<never>(() => {});

/** Katalog, wie ihn die Seite bekommt; Angelegtes prüft weiter gegen den ganzen. */
async function gezeigt(zustand: string): Promise<Katalog> {
  if (zustand === "laedt") return nie();
  const k = await katalog();
  if (zustand === "leer") return { ...k, hats: [], buddies: [], belts: [], wings: [], emotes: [], bundles: [], shop: [] };
  if (zustand === "gespeichert") return { ...k, stand: "gespeichert" };
  if (zustand === "keinebundles") return { ...k, bundles: [] };
  if (zustand === "vorbei") {
    const jetzt = Date.now();
    const zeiten = [
      { beginn: jetzt - 30 * TAG, ende: jetzt - TAG, abholbar_bis: jetzt + 3 * TAG },
      { beginn: jetzt + 4 * TAG, ende: jetzt + 30 * TAG, abholbar_bis: jetzt + 37 * TAG },
      { beginn: jetzt - 60 * TAG, ende: jetzt - 30 * TAG, abholbar_bis: jetzt - 20 * TAG },
    ];
    return { ...k, bundles: k.bundles.slice(0, 3).map((b, i) => ({ ...b, ...zeiten[i] })) };
  }
  return k;
}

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
const GALERIEFARBEN: [[string, string], ...[string, string][]] = [["#7a3b1d", "#ffd98a"], ["#1f3d5c", "#9fe3ff"], ["#3d2a63", "#ffb3d1"], ["#24513a", "#fff6ea"], ["#8a1f2b", "#ffe08a"]];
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
  if (art === "galerie" || art === "pruefen") return adresse(id) || gemalt(...(GALERIEFARBEN[Number(id.replace(/\D/g, "")) % GALERIEFARBEN.length] ?? GALERIEFARBEN[0]));
  if (art === "capestreifen") return adresse(`${id}.anim`);
  return null;
}

type Shopbefehl =
  | "katalog_lesen"
  | "belohnungen_lesen"
  | "angelegtes_lesen"
  | "angelegtes_aendern"
  | "mini_me_lesen"
  | "mini_me_setzen"
  | `salamicape${string}` & keyof import("../dienste").Dienstbefehle
  | "galerie_lesen"
  | "galerie_uebernehmen"
  | "galerie_melden"
  | "pruefliste_lesen"
  | "cape_annehmen"
  | "cape_ablehnen";

/** `quests`: Abgeholtes gehört dem Spieler dann auch hier. */
export function shop(umfeld: Umfeld, quests?: Pick<Nachbau<"quests_lesen">, "quests_lesen">): Nachbau<Shopbefehl> {
  const u = ablaufend(umfeld);
  const zustand = wahl("shop");
  const eigene = wahl("eigene");
  let wartende: Wartend[] = wahl("pruefen") === "leer" ? [] : ["Wurstfinger", "PepperKing", null, "Brotzeit_09"].map((von, i) => ({ bild: `wartet-${i + 1}`, von, seit: Date.now() - (5 - i) * 7_200_000 }));
  const entscheiden = async (bild: string) => {
    await warten(300);
    if (wahl("pruefen") === "weg") throw WEG;
    wartende = wartende.filter((c) => c.bild !== bild);
    return null;
  };
  let belohnungen: Belohnungen = { stand: "frisch", rewards: [], capes: {} };
  let traegt: Angelegtes =
    zustand === "unbekannt"
      ? { hats: null, belts: null, wings: null, buddies: null, place: "shoulder" }
      : zustand === "leer"
        ? { hats: [], belts: [], wings: "", buddies: [], place: "shoulder" }
        : zustand === "outfit" || zustand === "voll"
          ? {
              hats: ["beanie", "shades", "neon_ears"],
              belts: ["scarf", "guitar"],
              wings: "",
              buddies: [{ id: "drone_buddy", place: "shoulder" }, ...(zustand === "voll" ? ([{ id: "jelly_buddy", place: "head" }, { id: "dino_buddy", place: "follow" }] as const) : [])],
              place: "shoulder",
            }
          : { hats: ["beanie"], belts: [], wings: "", buddies: [], place: "shoulder" };
  let sammlung: Capesammlung = {
    selected: "builtin:neon",
    capes: [cape("c1", "Waldläufer", "angenommen"), cape("c2", "Sonnenaufgang", "wird_geprueft"), cape("c3", "Nachtschicht", "abgelehnt", "Das Logo gehört einer Firma.")],
  };
  if (eigene === "leer") sammlung = { selected: null, capes: [] };
  if (eigene === "kaputt") sammlung.capes = sammlung.capes.map((c, i) => (i === 1 ? { ...c, bild: null } : c));
  let mini: Angelegtes["place"] | null = null;
  let katalogDa = zustand !== "fehler";
  let galerieDa = wahl("galerie") !== "weg";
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
      ...Array.from({ length: wahl("galerie") === "leer" ? 0 : Number(wahl("galerie")) || 3 }, (_, i) => i + 1).map((n) => ({ bild: `spieler${n}`, offiziell: false, names: null, seit: Date.now() - n * TAG, traeger: Math.max(1, 4 - n), bewegung: null, eigenes: eigenes(`spieler${n}`) })),
    ];
  };

  const belohnungenLesen = async (): Promise<Belohnungen> => {
    if (!u.konto()) return { ...belohnungen, stand: "unbekannt" };
    const k = await katalog();
    const q = await quests?.quests_lesen({ neu: false });
    const abgeholt = new Set(q?.lage === "an" ? q.quests.liste.flatMap((x) => (x.abgeholt ? x.belohnung.teile.map((t) => t.id) : [])) : []);
    const alle = [...k.hats, ...k.belts, ...k.wings, ...k.buddies, ...k.emotes];
    const da = zustand === "alles" ? [...alle.flatMap((x) => x.reward ?? []), ...k.bundles.flatMap((b) => b.items.map((i) => i.reward))] : alle.flatMap((x) => (x.reward && abgeholt.has(x.id) ? [x.reward] : []));
    belohnungen = { ...belohnungen, rewards: [...new Set([...belohnungen.rewards, ...da, ...(q?.lage === "an" ? q.quests.gekauft : [])])], capes: zustand === "leer" ? { prism: "test_prism" } : {} };
    return belohnungen;
  };

  return {
    // Erst „Noch einmal versuchen“ hilft; die Seite lädt im Entwicklungsmodus von selbst doppelt.
    katalog_lesen({ neu }) {
      katalogDa ||= neu;
      if (katalogDa) return gezeigt(zustand);
      throw fehler("dienst_weg", "Der Shop lässt sich nicht laden.", "Prüfe dein Internet oder versuch es gleich noch einmal.");
    },
    belohnungen_lesen: belohnungenLesen,
    angelegtes_lesen: () => traegt,
    mini_me_lesen: () => mini,
    mini_me_setzen({ platz }) {
      mini = platz;
      return null;
    },
    async angelegtes_aendern({ schritte }) {
      angemeldet(u);
      await belohnungenLesen();
      await warten(200);
      if (zustand === "weg") throw fehler("voll", "Das ließ sich nicht speichern.", "Die Festplatte ist voll. Räum etwas auf und versuch es noch einmal.");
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

    salamicapes_liste: () => (eigene === "laedt" ? nie() : structuredClone(sammlung)),
    async salamicape_hinzufuegen({ quelle, name, ersetzt }) {
      await warten(250);
      if (zustand === "abgelehnt") throw fehler("passt_nicht", "Das ist kein Cape-Bild.", "Es muss ein PNG sein, doppelt so breit wie hoch.");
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
    async galerie_lesen({ neu }) {
      if (wahl("galerie") === "laedt") return nie();
      galerieDa ||= neu;
      if (!galerieDa) throw WEG;
      const capes = await galerie();
      const bewegungen = Object.fromEntries(capes.flatMap((c) => (c.bewegung ? [[c.bild, c.bewegung]] : [])));
      return { stand: wahl("galerie") === "gespeichert" ? "gespeichert" : "frisch", capes, bewegungen };
    },
    async galerie_uebernehmen({ bild, waehlen }) {
      await warten(200);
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
    pruefliste_lesen: () => (wahl("pruefen") ? wartende : null),
    cape_annehmen: ({ bild }) => entscheiden(bild),
    cape_ablehnen: ({ bild }) => entscheiden(bild),
  };
}
