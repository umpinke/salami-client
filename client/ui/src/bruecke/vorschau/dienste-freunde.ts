/**
 * Nachgebaute Freunde, Chat, Anrufe und geteilte Profile. Schalter in der Adresse:
 * `freunde` = aus | verbindet | getrennt | leer | viele | weg | bremse | voll | klingelt, `konto=abgelaufen`,
 * `chat` = leer | lang | weg | sendefehler, `anrufziel=ws://…` (Gegenpart),
 * `teilen` = leer | voll | weg.
 */
import type { Anhang, Freigabe, Freund, Freundestand, Nachricht, Spieler, Teilcode } from "../dienste";
import type { Fehler, Id, Paket } from "../typen";
import { skins } from "./skins";
import { ablaufend, angemeldet, fehler, uebertragen, wahl, warten, type Nachbau, type Umfeld } from "./umfeld";

const MINUTE = 60_000;
const TAG = 1440 * MINUTE;
const uuid = (nr: number): Id => `00000000-0000-4000-9000-${String(nr).padStart(12, "0")}`;
const freund = (nr: number, name: string, status: Freund["status"], anrufbar = false): Freund => ({ uuid: uuid(nr), name, status, anrufbar, seit: Date.now() - nr * 30 * TAG });

const BILD = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9" width="1280" height="720"><path fill="#7fb4e0" d="M0 0h16v9H0z"/><path fill="#4f8a3c" d="M0 6h16v3H0z"/><path fill="#8a6239" d="M9 4h4v2H9z"/></svg>')}`;
/** Ersatz für `salami-bild:`; `null`: gehört nicht hierher */
export const chatbild = (pfad: string): string | null => (pfad.startsWith("anhang/") || pfad.startsWith("datei/") ? BILD : null);

type Freundebefehl =
  | Extract<keyof import("../dienste").Dienstbefehle, `freund${string}` | `chat_${string}` | "zwischenablage_bild" | `anruf_${string}` | `teilen_${string}`>;

const WEG: Fehler = fehler("dienst_weg", "Der Salami-Server antwortet nicht.", "Prüfe dein Internet oder versuch es gleich noch einmal.");
const BREMSE = fehler("zu_viele_anfragen", "Das ging zu schnell.", "Warte 20 Sekunden und versuch es noch einmal.", { warten: 20 });
const VOLL = fehler("voll", "Deine Freundesliste ist voll.", "Mehr als 100 Freunde gehen nicht. Entferne zuerst jemanden.");

export function freunde(umfeld: Umfeld): Nachbau<Freundebefehl> {
  const u = ablaufend(umfeld);
  const art = wahl("freunde");
  const chat = wahl("chat");
  const teil = wahl("teilen");
  let an = art !== "aus";
  let anrufe = true;
  let verbunden = !["verbindet", "getrennt"].includes(art);
  let klingelt: Freundestand["klingelt"] = null;
  let sendefehler = chat === "sendefehler";
  let nummer = 100;
  const ich = (): Spieler => ({ uuid: u.konto()?.id ?? uuid(0), name: u.konto()?.name ?? "" });
  let liste: Omit<NonNullable<Freundestand["liste"]>, "ich"> = {
    freunde: [
      freund(1, "Wurstwasser", "game", true),
      freund(6, "Mettigel_Max", "game"),
      freund(2, "Pepper_99", "launcher", true),
      freund(7, "Zwiebelmett_2010", "app", true),
      freund(3, "Brotzeit", null),
      freund(8, "Grillmeister07", null),
    ],
    eingehend: [{ uuid: uuid(4), name: "KaeseKoenig", zeit: Date.now() - 20 * MINUTE }],
    ausgehend: [{ uuid: uuid(5), name: "Schinken_LP", zeit: Date.now() - TAG }],
    ungelesen: { [uuid(2)]: 2 },
  };
  if (art === "leer") liste = { freunde: [], eingehend: [], ausgehend: [], ungelesen: {} };
  if (art === "viele") {
    const mehr = Array.from({ length: 94 }, (_, i) => freund(200 + i, `Salamifreund_${String(i + 1).padStart(2, "0")}`, i < 8 ? "launcher" : null, i < 4));
    liste.freunde = [...liste.freunde, ...mehr].sort((a, b) => Number(!a.status) - Number(!b.status) || a.name.localeCompare(b.name));
    liste.ungelesen[uuid(203)] = 134;
  }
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
      [w, [
          nachricht(w, i, "Kommst du heute noch auf den Server?", 1500),
          nachricht(i, w, "Nach den Hausaufgaben, so gegen fünf", 1492),
          nachricht(w, i, "[Bild] erster-versuch.png", 1480, { ...bild("a0", false), name: "erster-versuch.png", abgelaufen: true }),
          nachricht(w, i, "Bist du gleich da?", 90),
          nachricht(i, w, "Ja, 5 Minuten", 88),
          nachricht(w, i, "[Bild] neue-base.png", 30, bild("a1", false)),
          nachricht(w, i, "[Clip] creeper.mp4", 29, { ...bild("a2", false), art: "clip", mime: "video/mp4", name: "creeper.mp4", bytes: 18_400_000 }),
          nachricht(w, i, "Hier ist der Bauplan: https://example.com/bauplan", 27),
          nachricht(i, w, "Sieht stark aus! Ich bring Holz mit.", 25),
        ]],
      [p, [nachricht(p, i, "Hast du noch Eisen?", 12), nachricht(p, i, "Ich bau gerade den Bahnhof", 11)]],
    ]);
    if (chat === "leer") gespraeche.clear();
    if (chat === "lang" && !gespraeche.get(w)?.some((n) => n.text.startsWith("Nummer"))) {
      const saetze = ["Komm mal zum Turm", "Hab Diamanten!", "Warte kurz, ich muss essen", "Schau mal hier: https://example.com/bauplan?teil=2 und sag, wie du es findest. Ich würde den Turm noch zwei Blöcke höher machen.", "ok", "<b>nicht fett</b> javascript:alert(1)"];
      gespraeche.set(w, Array.from({ length: 100 }, (_, n) => nachricht(n % 3 ? w : i, n % 3 ? i : w, `Nummer ${n + 1}: ${saetze[n % saetze.length] ?? ""}`, (100 - n) * 41)));
    }
    const l = gespraeche.get(spieler) ?? [];
    gespraeche.set(spieler, l);
    return l;
  };

  const stand = (): Freundestand => {
    const k = u.konto();
    const offen = verbunden ? "verbunden" : art === "getrennt" ? "getrennt" : "verbindet";
    const verbindung = !k ? "abgemeldet" : k.neuanmeldung_noetig ? "abgelaufen" : an ? offen : "aus";
    const ohneStatus = { freunde: liste.freunde.map((f) => ({ ...f, status: null, anrufbar: false })) };
    return {
      verbindung,
      fehler: verbindung === "getrennt" ? WEG : null,
      naechster_versuch: verbindung === "getrennt" ? Date.now() + 25_000 : null,
      anrufe,
      liste: verbindung === "verbunden" || verbindung === "getrennt" ? structuredClone({ ich: ich(), ...liste, ...(verbunden ? {} : ohneStatus) }) : null,
      klingelt,
    };
  };
  const setzen = (neu: Partial<typeof liste> = {}) => {
    liste = { ...liste, ...neu };
    u.sende("freunde_geaendert", null);
    return null;
  };
  const bereit = () => {
    angemeldet(u);
    if (!an) throw fehler("dienst_aus", "Freunde sind ausgeschaltet.");
    if (!verbunden || art === "weg") throw WEG;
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

  const vorbei = (grund: "answered" | "declined" | "timeout") => {
    const k = klingelt;
    klingelt = null;
    if (k) u.sende("anruf", { art: "vorbei", anruf: k.anruf, grund });
  };
  const klingeln = () => {
    const f = liste.freunde.find((x) => x.anrufbar);
    if (!f || klingelt || !anrufe || !an) return;
    klingelt = { anruf: "00112233445566aa", von: { uuid: f.uuid, name: f.name } };
    u.sende("anruf", { art: "klingelt", ...klingelt });
  };
  if (art === "klingelt") setTimeout(klingeln, 600);
  // Für Bilder und Durchspielen: Was sonst der Server anstößt
  Object.assign(window, {
    freundeVorschau: {
      klingeln,
      vorbei,
      schreibt: (name: string, text: string) => {
        const f = liste.freunde.find((x) => x.name === name);
        if (!f) return;
        const n = nachricht(f.uuid, ich().uuid, text);
        gespraech(f.uuid).push(n);
        u.sende("chat_nachricht", { spieler: f.uuid, name, nachricht: n });
        setzen({ ungelesen: { ...liste.ungelesen, [f.uuid]: (liste.ungelesen[f.uuid] ?? 0) + 1 } });
      },
    },
  });

  let codes: Teilcode[] = [
    { code: "K7MP-4XWB", kind: "profile", name: "Survival mit Freunden", freigabe: "freunde", leute: [], erstellt: Date.now() - 3 * TAG, ablauf: Date.now() + 87 * TAG, nutzungen: 2 },
    { code: "9HTR-WQ3C", kind: "profile", name: "Bauwelt mit Papa", freigabe: "leute", leute: [{ uuid: uuid(1), name: "Wurstwasser" }, { uuid: uuid(7), name: "Zwiebelmett_2010" }], erstellt: Date.now() - 20 * TAG, ablauf: Date.now() + 5 * TAG, nutzungen: 0 },
    { code: "PVP2-8DKM", kind: "settings", name: "Meine PvP-Einstellungen", freigabe: "alle", leute: [], erstellt: Date.now() - 41 * TAG, ablauf: Date.now() + 49 * TAG, nutzungen: 17 },
  ];
  if (teil === "leer") codes = [];
  if (teil === "voll") codes = Array.from({ length: 20 }, (_, i) => ({ ...(codes[0] as Teilcode), code: `AB${String(i + 22)}-CDEF`, name: `Profil ${i + 1}` }));
  const teilbar = () => {
    angemeldet(u);
    if (teil === "weg") throw WEG;
  };
  const freigegeben = (f: Freigabe): Pick<Teilcode, "freigabe" | "leute"> => ({
    freigabe: f.art,
    leute: f.art === "leute" ? f.namen.map((name, i) => ({ uuid: uuid(50 + i), name })) : [],
  });
  const bekannt = (f: Freigabe) => {
    const fremd = f.art === "leute" && f.namen.find((n) => n.toLowerCase().startsWith("nix"));
    if (fremd) throw fehler("gibt_es_nicht", `${fremd} nutzt den Salami Client nicht.`, "Prüfe, ob der Name richtig geschrieben ist.");
  };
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
      klingelt = null;
      if (neu && !verbunden && art === "getrennt") verbunden = true;
      setzen();
      return stand();
    },
    freunde_anrufe_schalten({ an: neu }) {
      anrufe = neu;
      setzen();
      return stand();
    },
    async freunde_verbinden() {
      await warten(300);
      verbunden = true;
      return setzen();
    },
    async freund_anfragen({ name }) {
      bereit();
      await warten(300);
      if (art === "bremse") throw BREMSE;
      if (art === "voll") throw VOLL;
      const klein = name.toLowerCase();
      if (klein === ich().name.toLowerCase()) throw fehler("passt_nicht", "Das bist du selbst.");
      if (klein.startsWith("nix")) throw fehler("gibt_es_nicht", `${name} nutzt den Salami Client nicht.`, "Prüfe, ob der Name richtig geschrieben ist.");
      if (liste.freunde.some((f) => f.name.toLowerCase() === klein)) throw fehler("schon_erledigt", `Du bist schon mit ${name} befreundet.`);
      const er = liste.eingehend.find((a) => a.name.toLowerCase() === klein);
      if (er) {
        setzen({ eingehend: liste.eingehend.filter((x) => x !== er), freunde: [...liste.freunde, { uuid: er.uuid, name: er.name, status: null, anrufbar: false, seit: Date.now() }] });
        return "befreundet" as const;
      }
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
    async freund_skin({ spieler }) {
      bereit();
      await warten(60);
      const s = skins()[Number(spieler.slice(-2)) % 5];
      return s ? { skin: s.bild, arme: s.arme } : { skin: null, arme: "classic" };
    },

    async chat_lesen({ spieler }) {
      mitFreund(spieler);
      await warten(120);
      if (chat === "weg") throw WEG;
      gelesen(spieler);
      return structuredClone(gespraech(spieler));
    },
    chat_gelesen: ({ spieler }) => gelesen(spieler),
    async chat_senden({ spieler, text }) {
      mitFreund(spieler);
      if (!text.trim() || text.length > 256) throw fehler("passt_nicht", "Eine Nachricht hat 1 bis 256 Zeichen.");
      await warten(150);
      if (sendefehler) {
        sendefehler = false;
        throw WEG;
      }
      return senden(spieler, text.trim());
    },
    async chat_anhang_senden({ spieler, anhang, vorgang }) {
      mitFreund(spieler);
      await uebertragen(u, vorgang, 1_840_000);
      const name = anhang.art === "screenshot" ? anhang.name : anhang.datei;
      if (/zu-gross/.test(name)) throw fehler("zu_gross", "Diese Datei ist zu groß.", "Bilder dürfen höchstens 10 MB haben, Clips 50 MB.");
      return senden(spieler, `[Bild] ${name}`, { ...bild(`a${++nummer}`, true), name });
    },
    // `window.kopiert`: Was in der Zwischenablage liegt
    zwischenablage_bild: () => ((window as { kopiert?: string }).kopiert ? { datei: "eingefuegt.png", name: "Eingefügtes Bild.png", ordner: false, art: "bild" } : null),
    async chat_anhang_laden({ anhang, vorgang }) {
      bereit();
      const a = findeAnhang(anhang);
      await uebertragen(u, vorgang, a.bytes);
      a.da = true;
      return null;
    },
    chat_anhang_speichern: ({ anhang }) => findeAnhang(anhang).name,

    // Der Anruf selbst braucht einen Gegenpart (`anrufziel`); ohne ihn führt die Adresse absichtlich ins Leere.
    anruf_ticket() {
      bereit();
      klingelt = null;
      return { adresse: wahl("anrufziel") || "wss://anruf.invalid/", ticket: "vorschau" };
    },
    anruf_ablehnen: () => (vorbei("declined"), null),
    anruf_mikrofon({ anruf }) {
      ((window as { mikrofonrecht?: (string | null)[] }).mikrofonrecht ??= []).push(anruf);
      return null;
    },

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
      teilbar();
      await warten(400);
      bekannt(freigabe);
      if (codes.length >= 20) throw fehler("voll", "Du hast schon 20 Codes.", "Lösche einen alten, dann geht ein neuer.");
      const code: Teilcode = { code: `NEU${++nummer % 10}-ABCD`, kind: "profile", name, ...freigegeben(freigabe), erstellt: Date.now(), ablauf: Date.now() + 90 * TAG, nutzungen: 0 };
      codes = [code, ...codes];
      return code;
    },
    teilen_liste: () => (teilbar(), { codes: structuredClone(codes), hoechstens: 20 }),
    teilen_aendern({ code, freigabe }) {
      bekannt(freigabe);
      const alt = codes.find((c) => c.code === code);
      if (!alt) throw fehler("gibt_es_nicht", "Diesen Code gibt es nicht mehr.");
      Object.assign(alt, freigegeben(freigabe));
      return { ...alt };
    },
    teilen_loeschen: ({ code }) => ((codes = codes.filter((c) => c.code !== code)), null),
    async teilen_einloesen({ code: roh }) {
      teilbar();
      await warten(500);
      const code = roh.replace(/[\s-]/g, "").toUpperCase();
      if (code.startsWith("PVP")) throw fehler("passt_nicht", "Dieser Code ist für Einstellungen im Spiel.", "Gib ihn im Spiel im Salami-Menü ein.");
      if (code.startsWith("NEIN")) throw fehler("nicht_erlaubt", "Dieser Code ist nicht für dich freigegeben.", "Bitte den Besitzer, dich dazuzunehmen.");
      if (code.length !== 8 || code.startsWith("XX")) throw fehler("gibt_es_nicht", "Diesen Code gibt es nicht (mehr).", "Prüfe, ob du dich vertippt hast.");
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
          skript_mods: [],
          fremde_quellen: [],
          ignoriert: [],
          fehlt: [],
          alles_bekannt: true,
        },
        braucht_zustimmung: false,
        herkunft: null,
      };
      return { von: { uuid: uuid(1), name: "Wurstwasser" }, paket };
    },
  };
}
