/** Nachgebaute Freunde, Chat, Anrufe und geteilte Profile. */
import type { Anhang, Freigabe, Freund, Freundestand, Nachricht, Spieler, Teilcode } from "../dienste";
import type { Id, Paket } from "../typen";
import { angemeldet, fehler, uebertragen, warten, type Nachbau, type Umfeld } from "./umfeld";

const MINUTE = 60_000;
const TAG = 1440 * MINUTE;
const uuid = (nr: number): Id => `00000000-0000-4000-9000-${String(nr).padStart(12, "0")}`;
const freund = (nr: number, name: string, status: Freund["status"], anrufbar = false): Freund => ({ uuid: uuid(nr), name, status, anrufbar, seit: Date.now() - nr * 30 * TAG });

const BILD = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9" width="1280" height="720"><path fill="#7fb4e0" d="M0 0h16v9H0z"/><path fill="#4f8a3c" d="M0 6h16v3H0z"/><path fill="#8a6239" d="M9 4h4v2H9z"/></svg>')}`;
/** Ersatz für `salami-bild:`; `null`: gehört nicht hierher */
export const chatbild = (pfad: string): string | null => (pfad.startsWith("anhang/") ? BILD : null);

type Freundebefehl =
  | Extract<keyof import("../dienste").Dienstbefehle, `freund${string}` | `chat_${string}` | `anruf_${string}` | `teilen_${string}`>;

export function freunde(u: Umfeld): Nachbau<Freundebefehl> {
  let an = true;
  let anrufe = true;
  let nummer = 100;
  const ich = (): Spieler => ({ uuid: u.konto()?.id ?? uuid(0), name: u.konto()?.name ?? "" });
  let liste: Omit<NonNullable<Freundestand["liste"]>, "ich"> = {
    freunde: [freund(1, "Wurstwasser", "game", true), freund(2, "Pepper_99", "launcher", true), freund(3, "Brotzeit", null)],
    eingehend: [{ uuid: uuid(4), name: "KaeseKoenig", zeit: Date.now() - 20 * MINUTE }],
    ausgehend: [{ uuid: uuid(5), name: "Schinken_LP", zeit: Date.now() - TAG }],
    ungelesen: { [uuid(2)]: 2 },
  };
  const nachricht = (von: Id, an: Id, text: string, vorMinuten = 0, anhang: Anhang | null = null): Nachricht => ({
    id: (++nummer).toString(16).padStart(12, "0"),
    von,
    an,
    text,
    zeit: Date.now() - vorMinuten * MINUTE,
    anhang,
  });
  const bild = (id: string, da: boolean): Anhang => ({ id, art: "bild", mime: "image/png", bytes: 1_840_000, name: "neue-base.png", abgelaufen: false, da });
  let gespraeche: Map<Id, Nachricht[]> | undefined;
  // Erst beim ersten Lesen: Vorher ist das Konto noch nicht bekannt.
  const gespraech = (spieler: Id): Nachricht[] => {
    const [w, p, i] = [uuid(1), uuid(2), ich().uuid];
    gespraeche ??= new Map([
      [w, [nachricht(w, i, "Bist du gleich da?", 90), nachricht(i, w, "Ja, 5 Minuten", 88), nachricht(w, i, "[Bild] neue-base.png", 30, bild("a1", false))]],
      [p, [nachricht(p, i, "Hast du noch Eisen?", 12), nachricht(p, i, "Ich bau gerade den Bahnhof", 11)]],
    ]);
    const l = gespraeche.get(spieler) ?? [];
    gespraeche.set(spieler, l);
    return l;
  };

  const stand = (): Freundestand => {
    const k = u.konto();
    const verbindung = !k ? "abgemeldet" : k.neuanmeldung_noetig ? "abgelaufen" : an ? "verbunden" : "aus";
    return { verbindung, fehler: null, naechster_versuch: null, anrufe, liste: verbindung === "verbunden" ? structuredClone({ ich: ich(), ...liste }) : null, klingelt: null };
  };
  const setzen = (neu: Partial<typeof liste> = {}) => {
    liste = { ...liste, ...neu };
    u.sende("freunde_geaendert", null);
    return null;
  };
  const bereit = () => {
    angemeldet(u);
    if (!an) throw fehler("dienst_aus", "Freunde sind ausgeschaltet.");
  };
  const mitFreund = (spieler: Id) => {
    bereit();
    if (!liste.freunde.some((f) => f.uuid === spieler)) throw fehler("nicht_erlaubt", "Ihr seid keine Freunde.");
  };
  const gelesen = (spieler: Id) => {
    if (!liste.ungelesen[spieler]) return null;
    return setzen({ ungelesen: Object.fromEntries(Object.entries(liste.ungelesen).filter(([id]) => id !== spieler)) });
  };
  const senden = (spieler: Id, text: string, anhang: Anhang | null = null) => {
    const n = nachricht(ich().uuid, spieler, text, 0, anhang);
    gespraech(spieler).push(n);
    u.sende("chat_nachricht", { spieler, name: ich().name, nachricht: n });
    return n;
  };
  const findeAnhang = (id: string) => {
    const a = [...(gespraeche?.values() ?? [])].flat().find((n) => n.anhang?.id === id)?.anhang;
    if (!a || a.abgelaufen) throw fehler("gibt_es_nicht", "Diese Datei gibt es nicht mehr.");
    return a;
  };

  let codes: Teilcode[] = [
    { code: "K7MP-4XWB", kind: "profile", name: "Survival mit Freunden", freigabe: "freunde", leute: [], erstellt: Date.now() - 3 * TAG, ablauf: Date.now() + 87 * TAG, nutzungen: 2 },
  ];
  const freigegeben = (f: Freigabe): Pick<Teilcode, "freigabe" | "leute"> => ({
    freigabe: f.art,
    leute: f.art === "leute" ? f.namen.map((name, i) => ({ uuid: uuid(50 + i), name })) : [],
  });
  const profil = (id: Id) => {
    const p = u.profile().find((x) => x.id === id);
    if (!p) throw fehler("profil_fehlt", "Dieses Profil gibt es nicht mehr.");
    return p;
  };

  return {
    freunde_stand: stand,
    freunde_schalten({ an: neu }) {
      if (neu) angemeldet(u);
      an = neu;
      setzen();
      return stand();
    },
    freunde_anrufe_schalten({ an: neu }) {
      anrufe = neu;
      setzen();
      return stand();
    },
    freunde_verbinden: () => (bereit(), null),
    async freund_anfragen({ name }) {
      bereit();
      await warten(300);
      setzen({ ausgehend: [{ uuid: uuid(++nummer), name, zeit: Date.now() }, ...liste.ausgehend] });
      return "angefragt" as const;
    },
    freund_annehmen({ spieler }) {
      bereit();
      const a = liste.eingehend.find((x) => x.uuid === spieler);
      if (!a) throw fehler("gibt_es_nicht", "Diese Anfrage gibt es nicht mehr.");
      return setzen({
        eingehend: liste.eingehend.filter((x) => x !== a),
        freunde: [...liste.freunde, { uuid: a.uuid, name: a.name, status: null, anrufbar: false, seit: Date.now() }],
      });
    },
    freund_ablehnen({ spieler }) {
      bereit();
      const ohne = <A extends Spieler>(l: A[]) => l.filter((x) => x.uuid !== spieler);
      return setzen({ eingehend: ohne(liste.eingehend), ausgehend: ohne(liste.ausgehend) });
    },
    freund_entfernen({ spieler }) {
      bereit();
      gespraech(spieler).length = 0;
      return setzen({ freunde: liste.freunde.filter((f) => f.uuid !== spieler) });
    },
    freund_skin: () => ({ skin: null, arme: "classic" }),

    chat_lesen({ spieler }) {
      mitFreund(spieler);
      gelesen(spieler);
      return structuredClone(gespraech(spieler));
    },
    chat_gelesen: ({ spieler }) => gelesen(spieler),
    async chat_senden({ spieler, text }) {
      mitFreund(spieler);
      if (!text.trim() || text.length > 256) throw fehler("passt_nicht", "Eine Nachricht hat 1 bis 256 Zeichen.");
      await warten(150);
      return senden(spieler, text.trim());
    },
    async chat_anhang_senden({ spieler, anhang, vorgang }) {
      mitFreund(spieler);
      await uebertragen(u, vorgang, 1_840_000);
      const name = anhang.art === "screenshot" ? anhang.name : anhang.datei;
      return senden(spieler, `[Bild] ${name}`, { ...bild(`a${++nummer}`, true), name });
    },
    async chat_anhang_laden({ anhang, vorgang }) {
      bereit();
      const a = findeAnhang(anhang);
      await uebertragen(u, vorgang, a.bytes);
      a.da = true;
      return null;
    },
    chat_anhang_speichern: ({ anhang }) => findeAnhang(anhang).name,

    // Der Anruf selbst braucht einen echten Server; die Adresse führt absichtlich ins Leere.
    anruf_ticket: () => (bereit(), { adresse: "wss://anruf.invalid/", ticket: "vorschau" }),
    anruf_ablehnen: () => null,
    anruf_mikrofon: () => null,

    teilen_vorschau({ profil: id }) {
      const p = profil(id);
      return {
        name: p.name,
        minecraft: p.game_version,
        lader: p.loader,
        lader_version: p.loader_version,
        mods: [
          { titel: "Sodium", plattform: "modrinth" },
          { titel: "Lithium", plattform: "modrinth" },
          { titel: "Rezeptbuch Pro", plattform: "curse_forge" },
        ],
        ausgelassen: [{ name: "schulprojekt-0.3.1.jar", grund: "eigene_datei" }],
      };
    },
    async teilen_erstellen({ name, freigabe }) {
      angemeldet(u);
      await warten(400);
      const code: Teilcode = { code: `NEU${++nummer % 10}-ABCD`, kind: "profile", name, ...freigegeben(freigabe), erstellt: Date.now(), ablauf: Date.now() + 90 * TAG, nutzungen: 0 };
      codes = [code, ...codes];
      return code;
    },
    teilen_liste: () => (angemeldet(u), { codes: structuredClone(codes), hoechstens: 20 }),
    teilen_aendern({ code, freigabe }) {
      const alt = codes.find((c) => c.code === code);
      if (!alt) throw fehler("gibt_es_nicht", "Diesen Code gibt es nicht mehr.");
      Object.assign(alt, freigegeben(freigabe));
      return { ...alt };
    },
    teilen_loeschen: ({ code }) => ((codes = codes.filter((c) => c.code !== code)), null),
    async teilen_einloesen({ code }) {
      angemeldet(u);
      await warten(500);
      if (code.replace(/[\s-]/g, "").length !== 8) throw fehler("gibt_es_nicht", "Diesen Code gibt es nicht (mehr).", "Prüfe, ob du dich vertippt hast.");
      const paket: Paket = {
        paket: "geteilt",
        vorschau: {
          format: "geteilt",
          name: "Bauwelt",
          version: "",
          beschreibung: "",
          minecraft: "1.21.11",
          lader: "fabric",
          lader_version: null,
          inhalte: [],
          optional: [],
          dateien: [],
          groesse_download: 24_000_000,
          groesse_entpackt: 24_000_000,
          programme: [],
          unbekannte_mods: [],
          fremde_quellen: [],
          ignoriert: [],
          fehlt: [],
        },
        braucht_zustimmung: false,
        herkunft: null,
      };
      return { von: { uuid: uuid(1), name: "Wurstwasser" }, paket };
    },
  };
}
