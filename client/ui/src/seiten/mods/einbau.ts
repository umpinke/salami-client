import { create } from "zustand";
import { befehle, neuerVorgang } from "../../bruecke/befehle";
import { hoere } from "../../bruecke/ereignisse";
import type { Id, Kurzinfo, Lader, Paket, Plan, Plattform, Profil, Version, Vorgangsereignis, Wunsch } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { alsFehler, fehlerMelden, profileLaden, useDaten } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { gehen } from "../../speicher/seiten";
import { fragen } from "../../speicher/start";
import { texte } from "../../sprache";
import { bestandLaden, type Bestand } from "./bestand";
import { alsWare, passung, schluessel, type Kennung, type Ware } from "./gemeinsam";
import { vergessen } from "./merkliste";
import { sucherFuer, type Wahl } from "./suchstand";

/** Was der Spieler einbauen will: ein Projekt, eine bestimmte Version davon oder die ganze Merkliste */
export interface Auftrag {
  waren: Ware[];
  version?: Version;
  ausMerkliste?: boolean;
}

export interface Planfrage {
  auftrag: Auftrag;
  profil: Id;
  plan: Plan;
  /** Alles, was einmal empfohlen wurde; Angekreuztes nennt der neue Plan nicht mehr selbst. */
  angeboten: Kurzinfo[];
  gewaehlt: string[];
  /** Fehlt im Profil und wird für Shader gebraucht */
  shadermod: Kurzinfo | null;
  /** Von der Merkliste, aber nicht für dieses Profil zu haben */
  geht_nicht: string[];
  /** Profil, das nur für diesen Einbau entstand; beim Abbrechen kommt es wieder weg. */
  frisch: boolean;
  rechnet: boolean;
}

export interface Einbau {
  vorgang: Id;
  waren: Ware[];
  profil: Id | null;
  /** Fehlt, solange der Umfang unbekannt ist */
  anteil?: number;
  phase: "prueft" | "laedt";
  bricht?: boolean;
}

export type Einbaufrage =
  | { art: "ziel"; auftrag: Auftrag }
  | { art: "plan"; plan: Planfrage }
  | { art: "paket"; paket: Paket; titel: string; bild: string | null };

export const useEinbau = create<{ frage: Einbaufrage | null; laeufe: Einbau[] }>(() => ({ frage: null, laeufe: [] }));

const setzeFrage = (frage: Einbaufrage | null) => useEinbau.setState({ frage });
const aendereLauf = (vorgang: Id, teil: Partial<Einbau>) =>
  useEinbau.setState((s) => ({ laeufe: s.laeufe.map((l) => (l.vorgang === vorgang ? { ...l, ...teil } : l)) }));
const profilname = (id: Id) => useDaten.getState().profile?.find((p) => p.id === id)?.name ?? "";

export function anteilAus(e: Vorgangsereignis): number | undefined {
  if (e.art !== "fortschritt") return undefined;
  const roh = e.bytes_gesamt > 0 ? e.bytes / e.bytes_gesamt : e.dateien_gesamt > 0 ? e.dateien / e.dateien_gesamt : undefined;
  return roh === undefined ? undefined : Math.min(1, Math.max(0, roh));
}

let hoert = false;
/** Ein sichtbarer, abbrechbarer Vorgang. Das eigene Abbrechen ist kein Fehler. */
async function alsLauf<T>(l: Omit<Einbau, "vorgang">, tun: (vorgang: Id) => Promise<T>): Promise<T> {
  if (!hoert) {
    hoert = true;
    await hoere("vorgang", ({ vorgang, ereignis }) => {
      if (ereignis.art !== "hinweis" && useEinbau.getState().laeufe.some((x) => x.vorgang === vorgang)) aendereLauf(vorgang, { anteil: anteilAus(ereignis) });
    });
  }
  const vorgang = neuerVorgang();
  useEinbau.setState((s) => ({ laeufe: [...s.laeufe, { ...l, vorgang }] }));
  try {
    return await tun(vorgang);
  } finally {
    useEinbau.setState((s) => ({ laeufe: s.laeufe.filter((x) => x.vorgang !== vorgang) }));
  }
}

export function einbauAbbrechen(vorgang: Id) {
  aendereLauf(vorgang, { bricht: true });
  void befehle.vorgang_abbrechen({ vorgang }).catch(fehlerMelden);
}

/** Der Lauf, in dem dieses Projekt gerade geprüft oder geladen wird */
export const useEinbauVon = (k: Kennung) => useEinbau((s) => s.laeufe.find((l) => l.waren.some((w) => schluessel(w) === schluessel(k))));

/** Anfang: Steht das Ziel fest, geht es gleich los, sonst wählt der Spieler. */
export function einbauen(auftrag: Auftrag, profil?: Id) {
  if (!auftrag.waren.length) return;
  if (profil) void planen(auftrag, profil);
  else setzeFrage({ art: "ziel", auftrag });
}

// ---------------------------------------------------------------- Shader

const SHADERMODS: Partial<Record<Lader, string[]>> = { fabric: ["iris"], quilt: ["iris"], neoforge: ["iris", "oculus"], forge: ["oculus"] };
const SHADERNAME = /\b(iris|oculus|optifine)\b/i;

export function hatShadermod({ roh }: Bestand, packmods: string[]): boolean {
  const namen = [
    ...roh.inhalte.filter((i) => i.kind === "mod" && i.enabled).map((i) => i.display_name ?? ("file_name" in i.source ? i.source.file_name : "")),
    ...roh.eigene.filter((e) => e.art === "mod" && e.an).flatMap((e) => [e.name, ...e.angaben.map((a) => a.id)]),
    ...packmods,
  ];
  return namen.some((n) => SHADERNAME.test(n.replaceAll("_", " ")));
}

/** Die Mod, ohne die Shader in diesem Profil nichts tun; `null`: schon da oder nicht zu haben */
async function fehlendeShadermod(p: Profil): Promise<Kurzinfo | null> {
  const namen = SHADERMODS[p.loader];
  if (!namen) return null;
  const aus = p.disabled_pack_mods.filter((m) => m.game_version === p.game_version && m.loader === p.loader).map((m) => m.mod_id);
  const pack = p.client_pack ? await befehle.salami_pack({ minecraft: p.game_version }).catch(() => []) : [];
  if (hatShadermod(await bestandLaden(p.id), pack.filter((m) => m.verfuegbar && !aus.includes(m.id)).map((m) => m.id))) return null;
  const da = await befehle.plattform_projekte({ plattform: "modrinth", projekte: namen });
  // In der Reihenfolge der Wünsche, die Plattform antwortet beliebig.
  const passt = da.filter((k) => passung(alsWare(k, "mod"), p) === "passt");
  return namen.map((n) => passt.find((k) => k.titel.toLowerCase().includes(n))).find((k) => k !== undefined) ?? null;
}

// ---------------------------------------------------------------- Planen

const wuensche = (a: Auftrag): Wunsch[] =>
  a.waren.map((w) => ({ plattform: w.plattform, projekt: w.projekt, art: w.art, ...(a.version && { version: a.version.id }) }));
const alsWunsch = (k: Kurzinfo): Wunsch => ({
  plattform: k.plattform,
  projekt: k.projekt,
  art: k.bereich && k.bereich !== "modpack" ? k.bereich : "mod",
});

/** Bei mehreren verdirbt eins ohne passende Version den ganzen Plan. Dann einzeln fragen und die übrigen nehmen. */
async function planenMitRest(profil: Id, a: Auftrag, mehr: Wunsch[], vorgang: Id): Promise<{ plan: Plan; auftrag: Auftrag; geht_nicht: string[] }> {
  const einmal = (l: Wunsch[]) => befehle.inhalte_planen({ profil, wuensche: l, vorgang });
  try {
    return { plan: await einmal([...wuensche(a), ...mehr]), auftrag: a, geht_nicht: [] };
  } catch (f) {
    if (alsFehler(f).code !== "keine_version" || a.waren.length < 2) throw f;
  }
  const gut: Ware[] = [];
  const geht_nicht: string[] = [];
  for (const w of a.waren) {
    try {
      await einmal(wuensche({ waren: [w] }));
      gut.push(w);
    } catch (f) {
      if (alsFehler(f).code !== "keine_version") throw f;
      geht_nicht.push(w.titel);
    }
  }
  const auftrag = { ...a, waren: gut };
  return { plan: await einmal([...wuensche(auftrag), ...mehr]), auftrag, geht_nicht };
}

/** Muss der Spieler etwas wissen oder entscheiden? */
export function brauchtRueckfrage(p: Pick<Planfrage, "plan" | "shadermod" | "geht_nicht">, ohneNachfrage: boolean): boolean {
  const { plan } = p;
  if (plan.konflikte.length || plan.fehlt.length || plan.posten.some((x) => x.unpassend) || p.shadermod || p.geht_nicht.length) return true;
  return !ohneNachfrage && (plan.optional.length > 0 || plan.einschalten.length > 0 || plan.posten.some((x) => x.fuer !== null));
}

async function planen(auftrag: Auftrag, profil: Id, frisch = false) {
  const suche = () => useDaten.getState().profile?.find((x) => x.id === profil);
  // Ein eben angelegtes oder kopiertes Profil steht noch nicht in der Liste.
  if (!suche()) await profileLaden();
  // Hat eine andere Abfrage die eigene überholt, steht es dort vielleicht noch nicht.
  const p = suche() ?? (await befehle.profil_lesen({ profil }).catch(() => null));
  if (!p) return fehlerMelden({ code: "profil_fehlt", titel: texte().modsSeite.profilFehlt, text: "", abbruch: false });
  const vorhaben = auftrag.waren.filter((w) => !useEinbau.getState().laeufe.some((l) => l.profil === profil && l.waren.some((x) => schluessel(x) === schluessel(w))));
  if (!vorhaben.length) return;
  try {
    const frage = await alsLauf({ waren: vorhaben, profil, phase: "prueft" }, async (vorgang): Promise<Planfrage> => {
      const shader = auftrag.waren.some((w) => w.art === "shader");
      // Nur ein Angebot: Ohne Antwort geht der Einbau trotzdem.
      const shadermod = shader ? await fehlendeShadermod(p).catch(() => null) : null;
      const r = await planenMitRest(profil, { ...auftrag, waren: vorhaben }, shadermod ? [alsWunsch(shadermod)] : [], vorgang);
      return {
        ...r,
        profil,
        angeboten: r.plan.optional,
        gewaehlt: shadermod ? [schluessel(shadermod)] : [],
        shadermod,
        frisch,
        rechnet: false,
      };
    });
    if (brauchtRueckfrage(frage, useAnsicht.getState().ohneNachfrage)) setzeFrage({ art: "plan", plan: frage });
    else await laden(frage);
  } catch (f) {
    fehlerMelden(f);
    if (frisch) wegwerfen(profil);
  }
}

const wegwerfen = (profil: Id) => void befehle.profil_loeschen({ profil }).catch(fehlerMelden);

let rechnung: Id | null = null;

/** Kreuzt ein empfohlenes Projekt an oder ab und rechnet neu, denn es kann selbst wieder etwas brauchen. */
export async function dazu(k: Kurzinfo) {
  const f = useEinbau.getState().frage;
  if (f?.art !== "plan") return;
  const name = schluessel(k);
  const vorher = f.plan;
  const gewaehlt = vorher.gewaehlt.includes(name) ? vorher.gewaehlt.filter((x) => x !== name) : [...vorher.gewaehlt, name];
  setzeFrage({ art: "plan", plan: { ...vorher, gewaehlt, rechnet: true } });
  if (rechnung) void befehle.vorgang_abbrechen({ vorgang: rechnung }).catch(() => {});
  const meine = neuerVorgang();
  rechnung = meine;
  const extra = [...(vorher.shadermod ? [vorher.shadermod] : []), ...vorher.angeboten].filter((x) => gewaehlt.includes(schluessel(x)));
  const aktuell = () => {
    const jetzt = useEinbau.getState().frage;
    return rechnung === meine && jetzt?.art === "plan" && jetzt.plan.auftrag === vorher.auftrag ? jetzt.plan : null;
  };
  try {
    const plan = await befehle.inhalte_planen({ profil: vorher.profil, wuensche: [...wuensche(vorher.auftrag), ...extra.map(alsWunsch)], vorgang: meine });
    const jetzt = aktuell();
    if (!jetzt) return;
    const bekannt = new Set(jetzt.angeboten.map(schluessel));
    setzeFrage({ art: "plan", plan: { ...jetzt, plan, angeboten: [...jetzt.angeboten, ...plan.optional.filter((x) => !bekannt.has(schluessel(x)))], rechnet: false } });
  } catch (e) {
    const jetzt = aktuell();
    if (!jetzt) return;
    // Der alte Plan gilt weiter, also auch die alte Auswahl.
    setzeFrage({ art: "plan", plan: { ...jetzt, gewaehlt: vorher.gewaehlt, rechnet: false } });
    fehlerMelden(e);
  }
}

export function planBestaetigen() {
  const f = useEinbau.getState().frage;
  if (f?.art !== "plan" || f.plan.rechnet) return;
  setzeFrage(null);
  void laden(f.plan).catch(fehlerMelden);
}

export function frageSchliessen() {
  const f = useEinbau.getState().frage;
  setzeFrage(null);
  if (f?.art === "plan" && f.plan.frisch) wegwerfen(f.plan.profil);
  if (f?.art === "paket") void befehle.modpack_verwerfen({ paket: f.paket.paket }).catch(() => {});
}

// ---------------------------------------------------------------- Laden

const zumProfil = (profil: Id) => ({ text: texte().modsSeite.zumProfil, tun: () => gehen({ seite: "profil", profil, reiter: "inhalte" }) });

async function laden(f: Planfrage) {
  const t = texte().modsSeite;
  const { plan, auftrag, profil } = f;
  const titel = auftrag.waren.length === 1 ? (auftrag.waren[0]?.titel ?? "") : null;
  if (!plan.posten.length && !plan.einschalten.length) {
    melden("gut", titel ? t.schonDa(titel, profilname(profil)) : t.alleSchonDa(profilname(profil)));
    if (auftrag.ausMerkliste) vergessen(auftrag.waren);
    return;
  }
  const hand = await alsLauf({ waren: auftrag.waren, profil, phase: "laedt" }, (vorgang) => befehle.inhalte_installieren({ plan: plan.plan, vorgang }));
  if (auftrag.ausMerkliste) vergessen(auftrag.waren);
  const fertig = () => {
    const laeuft = useDaten.getState().laeufe.some((l) => l.laeuft && l.profil === profil);
    const text = titel ? t.eingebaut(titel, profilname(profil)) : t.alleEingebaut(auftrag.waren.length, profilname(profil));
    melden("gut", text, laeuft ? t.nachNeustart : undefined, zumProfil(profil));
  };
  // Die Einträge stehen schon im Profil; gefundene Dateien legt das Programm selbst an ihren Platz.
  if (hand) fragen({ art: "handladung", hand, danach: fertig });
  else fertig();
}

export interface NeuesZiel {
  name: string;
  minecraft: string;
  lader: Lader;
}

/** Legt erst ein Profil an und baut dann dort ein. Wirft, wenn schon das Anlegen scheitert. */
export async function einbauenInNeues(auftrag: Auftrag, neu: NeuesZiel) {
  const p = await befehle.profil_anlegen({ angaben: { name: neu.name, minecraft: neu.minecraft, lader: neu.lader, salami_pack: neu.lader === "fabric" } });
  setzeFrage(null);
  void planen(auftrag, p.id, true);
}

export async function einbauenInKopie(auftrag: Auftrag, vorlage: Profil, name: string) {
  setzeFrage(null);
  try {
    const { profil } = await alsLauf({ waren: auftrag.waren, profil: vorlage.id, phase: "prueft" }, (vorgang) =>
      befehle.profil_kopieren({ profil: vorlage.id, name, teile: null, vorgang }),
    );
    await planen(auftrag, profil.id, true);
  } catch (f) {
    fehlerMelden(f);
  }
}

// ---------------------------------------------------------------- Modpacks

/** Alle Versionen, neueste zuerst. CurseForge und Modrinth sortieren verschieden. */
export async function versionenLaden(k: Kennung): Promise<Version[]> {
  const l = await befehle.plattform_versionen({ plattform: k.plattform, projekt: k.projekt, minecraft: null, lader: [] });
  return l.sort((a, b) => b.veroeffentlicht.localeCompare(a.veroeffentlicht));
}

/** Holt das Pack (ohne `version` die neueste fertige) und zeigt die Vorschau; angelegt wird erst danach. */
/** Die neueste fertige Version, die zu den gewählten Filtern der Suche passt; sonst die neueste überhaupt. */
export function packversion(alle: Version[], filter: Pick<Wahl, "minecraft" | "lader">): Version | undefined {
  const passend = alle.filter((v) => (!filter.minecraft.length || v.minecraft.some((m) => filter.minecraft.includes(m))) && (!filter.lader.length || v.lader.some((l) => filter.lader.includes(l))));
  const wahl = passend.length ? passend : alle;
  return wahl.find((v) => v.reife === "fertig") ?? wahl[0];
}

export async function packHolen(info: Kurzinfo, version?: Version) {
  const ware: Ware = alsWare(info, "mod");
  if (useEinbau.getState().laeufe.some((l) => l.waren.some((w) => schluessel(w) === schluessel(ware)))) return;
  try {
    const paket = await alsLauf({ waren: [ware], profil: null, phase: "laedt" }, async (vorgang) => {
      const t = texte().modsSeite;
      const alle = version ? [version] : await versionenLaden(info);
      const v = version ?? packversion(alle, sucherFuer().stand.getState());
      if (!v) throw { code: "keine_version", titel: t.keineVersion(info.titel), text: "", abbruch: false };
      if (!v.datei.url) throw { code: "nur_webseite", titel: t.packGesperrt(info.titel), text: t.packGesperrtText, abbruch: false };
      return befehle.modpack_laden({ plattform: v.plattform, version: v.id, vorgang });
    });
    setzeFrage({ art: "paket", paket, titel: info.titel, bild: info.bild });
  } catch (f) {
    fehlerMelden(f);
  }
}

export const andere = (p: Plattform): Plattform => (p === "modrinth" ? "curse_forge" : "modrinth");
