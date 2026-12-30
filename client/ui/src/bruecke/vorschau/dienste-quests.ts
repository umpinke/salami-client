/**
 * Nachgebaute Quests, Handy-App und Online-Zahl. Schalter in der Adresse:
 * `quests` = aus | leer | weg | alt | fertig | hoch | ohnesonder | vorbei | abholfehler, `konto=abgelaufen`,
 * `app` = aus | gekoppelt | laeuft | voll | weg | langsam, `online` = weg | eins.
 */
import type { Geraet, Kopplung, Quest, Quests, Queststand } from "../dienste";
import type { Id } from "../typen";
import { katalog } from "./dienste-shop";
import { ablaufend, angemeldet, fehler, wahl, warten, type Nachbau, type Umfeld } from "./umfeld";

const STUNDE = 3_600_000;
const quest = (id: string, art: Quest["art"], ziel: number, fortschritt: number, punkte: number, rest: Partial<Quest> = {}): Quest => ({
  id,
  art,
  ziel,
  fortschritt: Math.min(ziel, fortschritt),
  geschafft: fortschritt >= ziel,
  abgeholt: false,
  belohnung: { punkte, sticker: null, titel: null, teile: [] },
  wechsel: art === "taeglich" ? Date.now() + 5 * STUNDE : art === "woechentlich" ? Date.now() + 77 * STUNDE : null,
  beginn: null,
  ende: null,
  abholbar_bis: null,
  bundle: null,
  names: null,
  ...rest,
});

async function anfang(): Promise<Quest[]> {
  const jetzt = Date.now();
  const bundles = (await katalog()).bundles.filter((b) => b.beginn <= jetzt && (b.abholbar_bis ?? Infinity) > jetzt);
  const gespielt = 135;
  return [
    quest("x-xmas2026", "sonder", 600, 205, 300, {
      belohnung: { punkte: 300, sticker: null, titel: null, teile: [{ type: "emote", id: "merry_christmas" }] },
      beginn: jetzt - 300 * STUNDE,
      ende: jetzt + 200 * STUNDE,
      abholbar_bis: jetzt + 500 * STUNDE,
    }),
    ...bundles.flatMap((b) =>
      b.items.map((i) =>
        quest(i.quest, "bundle", i.minutes, gespielt, i.points, {
          belohnung: { punkte: i.points, sticker: null, titel: null, teile: [{ type: i.type, id: i.id }] },
          beginn: b.beginn,
          ende: b.ende,
          abholbar_bis: b.abholbar_bis,
          bundle: { id: b.id, names: b.names, colors: b.colors },
          names: i.names,
        }),
      ),
    ),
    quest("d-play5", "taeglich", 5, 42, 10),
    quest("d-play30", "taeglich", 30, 42, 30),
    quest("d-shot", "taeglich", 1, 0, 20),
    quest("w-play5h", "woechentlich", 300, 135, 100),
    quest("w-days3", "woechentlich", 3, 2, 80),
    quest("a-shot25", "erfolg", 25, 11, 75, { belohnung: { punkte: 75, sticker: "rainbow", titel: null, teile: [] } }),
    quest("a-hours25", "erfolg", 25, 14, 150),
    quest("a-hours100", "erfolg", 100, 14, 350),
    quest("a-days25", "erfolg", 25, 12, 120),
    quest("a-weekends5", "erfolg", 5, 3, 75),
    quest("a-version4", "erfolg", 4, 2, 150),
    quest("a-streak14", "erfolg", 14, 6, 175),
    quest("a-streak100", "erfolg", 100, 6, 800, { belohnung: { punkte: 800, sticker: null, titel: "eisern", teile: [] } }),
    quest("a-shot100", "erfolg", 100, 11, 200, { belohnung: { punkte: 200, sticker: null, titel: "fotograf", teile: [] } }),
    quest("a-cape-ok", "erfolg", 1, 0, 100, { belohnung: { punkte: 100, sticker: null, titel: "designer", teile: [] } }),
    quest("a-capeok3", "erfolg", 3, 0, 250),
    quest("a-daily10", "erfolg", 10, 7, 75),
    quest("a-level5", "erfolg", 5, 3, 50),
    quest("a-ach10", "erfolg", 10, 4, 100),
    quest("a-on1231", "erfolg", 1, 0, 75),
    quest("a-on0517", "erfolg", 1, 0, 75),
    quest("a-hours10", "erfolg", 10, 10, 100, { abgeholt: true, belohnung: { punkte: 100, sticker: "pickaxe", titel: null, teile: [] } }),
  ];
}

type Questbefehl = Extract<keyof import("../dienste").Dienstbefehle, "shopteil_kaufen" | `quest${string}` | `app_${string}` | "online_zahl">;

const WEG = fehler("dienst_weg", "Der Salami-Server antwortet nicht.", "Prüfe dein Internet oder versuch es gleich noch einmal.");

export function quests(umfeld: Umfeld): Nachbau<Questbefehl> {
  const u = ablaufend(umfeld);
  const art = wahl("quests");
  const app = wahl("app");
  let an = art !== "aus";
  let loeschenOffen = app === "loeschen";
  let punkte = art === "hoch" ? 19_240 : 385;
  let ausgegeben = 0;
  const gekauft: string[] = [];
  let liste: Promise<Quest[]> | undefined;
  let weg = art === "weg";
  let geraete: Geraet[] = ["gekoppelt", "laeuft", "voll", "weg"].includes(app)
    ? [
        { id: "g1", name: "Pixel 9", gekoppelt: Date.now() - 40 * 24 * STUNDE, zuletzt: Date.now() - STUNDE / 6 },
        { id: "g2", name: "Altes Tablet aus dem Wohnzimmer", gekoppelt: Date.now() - 200 * 24 * STUNDE, zuletzt: Date.now() - 60 * 24 * STUNDE },
      ]
    : [];
  let wartet: Id | null = null;

  const stufe = (): Omit<Quests, "liste" | "abholbar"> => {
    const ab = (n: number) => (100 * (n - 1) * n) / 2;
    let n = 1;
    while (punkte >= ab(n + 1)) n++;
    return { punkte, guthaben: punkte - ausgegeben, gekauft: [...gekauft], stufe: n, stufe_ab: ab(n), naechste_ab: ab(n + 1), titel: n >= 5 ? "feinschmecker" : n >= 3 ? "stammgast" : "neuling" };
  };
  const zurecht = (l: Quest[]) => {
    if (art === "leer") return [];
    if (art === "ohnesonder") return l.filter((q) => q.art !== "sonder");
    if (art === "fertig") return l.map((q) => ({ ...q, fortschritt: q.ziel, geschafft: true, abgeholt: true }));
    if (art === "vorbei") return l.map((q) => (q.art === "sonder" ? { ...q, fortschritt: q.ziel, geschafft: true, ende: Date.now() - STUNDE } : q));
    return l;
  };
  const stand = async (): Promise<Queststand> => {
    const k = u.konto();
    if (!k) return { lage: "abgemeldet" };
    if (k.neuanmeldung_noetig) return { lage: "abgelaufen" };
    if (!an) return { lage: "aus" };
    if (weg) {
      weg = false;
      throw WEG;
    }
    const l = await (liste ??= anfang().then(zurecht));
    const alt = art === "alt";
    return { lage: "an", geholt: Date.now() - (alt ? 3 * STUNDE : 0), fehler: alt ? WEG : null, quests: { ...stufe(), abholbar: l.filter((q) => q.geschafft && !q.abgeholt).length, liste: structuredClone(l) } };
  };

  return {
    quests_lesen: stand,
    quests_schalten({ an: neu }) {
      angemeldet(u);
      an = neu;
      u.sende("quests_geaendert", null);
      u.sende("app_geaendert", null);
      return null;
    },
    async quest_abholen({ quest: id }) {
      angemeldet(u);
      if (!an) throw fehler("dienst_aus", "Quests sind ausgeschaltet.");
      await warten(300);
      if (art === "abholfehler") throw WEG;
      const q = (await (liste ??= anfang().then(zurecht))).find((x) => x.id === id);
      if (!q) throw fehler("gibt_es_nicht", "Diese Quest ist vorbei.");
      if (q.abgeholt) throw fehler("schon_erledigt", "Das hast du schon abgeholt.");
      if (!q.geschafft) throw fehler("nicht_erlaubt", "Diese Quest ist noch nicht geschafft.");
      q.abgeholt = true;
      punkte += q.belohnung.punkte;
      u.sende("quests_geaendert", null);
      u.sende("belohnungen_geaendert", null);
      return stand();
    },

    async shopteil_kaufen({ teil, id, preis }) {
      angemeldet(u);
      if (!an) throw fehler("dienst_aus", "Quests sind ausgeschaltet.");
      await warten(300);
      if (art === "abholfehler") throw WEG;
      const i = (await katalog()).shop.find((x) => x.type === teil && x.id === id);
      if (!i) throw fehler("gibt_es_nicht", "Das gibt es im Punkte-Shop nicht mehr.");
      if (gekauft.includes(i.reward)) throw fehler("schon_erledigt", "Das gehört dir schon.");
      if (i.price !== preis) throw fehler("nicht_erlaubt", "Der Preis hat sich gerade geändert.");
      if (punkte - ausgegeben < preis) throw fehler("nicht_erlaubt", "Dafür reichen deine Salami-Punkte noch nicht.");
      gekauft.push(i.reward);
      ausgegeben += preis;
      u.sende("quests_geaendert", null);
      u.sende("belohnungen_geaendert", null);
      return stand();
    },

    app_stand() {
      const k = u.konto();
      const lage = !k ? "abgemeldet" : k.neuanmeldung_noetig ? "abgelaufen" : geraete.length ? "gekoppelt" : an ? "nur_quests" : "aus";
      const laeuft = app === "laeuft";
      return {
        lage,
        abgleich: {
          laeuft,
          sitzungen_offen: laeuft ? 2 : 0,
          dateien: laeuft ? 14 : 0,
          dateien_gesamt: laeuft ? 40 : 0,
          zuletzt: lage === "aus" ? null : Date.now() - 240_000,
          halt: app === "voll" ? "voll" : app === "weg" ? "dienst_weg" : null,
        },
        loeschen_offen: loeschenOffen,
      };
    },
    app_koppeln(): Kopplung {
      angemeldet(u);
      if (app === "aus") throw WEG;
      const meins = (wartet = crypto.randomUUID());
      const dauer = Number(wahl("koppeln")) || 8000;
      setTimeout(() => {
        if (wartet !== meins) return;
        const neu = { id: meins, name: "Pixel 9", gekoppelt: Date.now(), zuletzt: Date.now() };
        geraete = [neu, ...geraete];
        u.sende("app_gekoppelt", neu);
        u.sende("app_geaendert", null);
      }, dauer);
      return { code: "482913", adresse: "https://salami.invalid/app/#koppeln=482913", ablauf: Date.now() + (app === "langsam" ? 3000 : 600_000) };
    },
    app_koppeln_beenden: () => ((wartet = null), null),
    app_geraete: () => (angemeldet(u), structuredClone(geraete)),
    app_geraet_trennen({ geraet }) {
      geraete = geraete.filter((g) => g.id !== geraet);
      u.sende("app_geaendert", null);
      return null;
    },
    async app_alles_loeschen() {
      angemeldet(u);
      await warten(400);
      geraete = [];
      an = false;
      punkte = 0;
      liste = undefined;
      loeschenOffen = app === "weg";
      u.sende("app_geaendert", null);
      u.sende("quests_geaendert", null);
      if (loeschenOffen) throw fehler("dienst_weg", "Das Löschen ist noch nicht bestätigt.", "Handy-App und Quests sind hier schon aus. Der Launcher versucht es von selbst weiter; du kannst es auch noch einmal versuchen.");
      return null;
    },

    online_zahl: () => (wahl("online") === "weg" ? null : wahl("online") === "eins" ? 1 : 42),
  };
}
