/**
 * Nachgebauter USB-Stick. Schalter in der Adresse: `stick` = kein | da | ro | voll | defekt | weg | steht | flatpak (am Rechner),
 * gesperrt | ohne | offen | verloren | schutz (vom Stick gestartet). Das Passwort ist immer „salami123“.
 */
import { useAnsicht } from "../../speicher/ansicht";
import type { Befehl, Befehle } from "../befehle";
import type { Laufwerk, Stickbefehle, Stickstand } from "../stick";
import { fehler, wahl, warten, type Nachbau, type Umfeld } from "./umfeld";

const t = (de: string, en: string) => (useAnsicht.getState().sprache === "en" ? en : de);
const GB = 1e9;
let passwort = "salami123";

export function stick(u: Umfeld): Nachbau<keyof Stickbefehle> {
  const art = wahl("stick");
  const vom = ["gesperrt", "ohne", "offen", "verloren", "schutz"].includes(art);
  const stand: Stickstand = {
    schloss: vom ? (art === "gesperrt" || art === "ohne" ? art : "offen") : null,
    ordner: vom ? "E:\\Salami Client" : null,
    hindernis: vom ? "stick" : art === "flatpak" ? "flatpak" : null,
  };
  schloss = () => stand.schloss;
  const laufwerk = (name: string, rest: Partial<Laufwerk> = {}): Laufwerk => ({
    pfad: `/media/${name}`,
    name,
    dateisystem: "FAT32",
    gesamt: 32 * GB,
    frei: 24.6 * GB,
    schreibgeschuetzt: false,
    bis_4_gb: true,
    vorhanden: null,
    ...rest,
  });
  const falsch = () => fehler("passwort_falsch", t("Das Passwort stimmt nicht.", "The password is not correct."));
  // Zum Nachsehen für `werkzeug/durchspielen-stick.mjs`
  const rufe: unknown[] = [];
  Object.assign(window, { stickrufe: rufe });
  return {
    stick_stand: () => ({ ...stand }),
    async stick_entsperren({ passwort: p }) {
      await warten(500);
      if (p !== passwort) throw falsch();
      stand.schloss = "offen";
      return null;
    },
    async stick_passwort_setzen({ alt, neu }) {
      await warten(500);
      if (stand.schloss === "offen" && alt !== passwort) throw falsch();
      passwort = neu;
      stand.schloss = "offen";
      return null;
    },
    async stick_zuruecksetzen() {
      await warten(300);
      stand.schloss = "ohne";
      return true;
    },
    stick_laufwerke() {
      if (art === "kein") return [];
      if (art === "ro") return [laufwerk("SCHULE", { schreibgeschuetzt: true })];
      const erste = u.profile().slice(0, 2);
      const da = { ordner: "/media/SALAMI/Salami Client", version: "2.9.4", passwort: true, profile: erste.map((p) => p.id) };
      return [
        laufwerk("INTENSO", { frei: art === "voll" ? 1.2 * GB : 24.6 * GB }),
        laufwerk("SALAMI", { dateisystem: "exFAT", bis_4_gb: false, gesamt: 128 * GB, frei: 71 * GB, vorhanden: da }),
        laufwerk("KAMERA", { schreibgeschuetzt: true }),
      ];
    },
    async stick_umfang() {
      await warten(400);
      return {
        programm: 0.18 * GB,
        spieldateien: 2.4 * GB,
        profile: u.profile().map((p, i) => ({ id: p.id, bytes: (0.12 + ((i * 37) % 50) / 20) * GB, zu_gross: i === 1 ? ["replay_recordings/Turnier.mcpr"] : [], ausgelassen: [] })),
      };
    },
    async stick_erstellen({ wunsch: w, vorgang }) {
      rufe.push(structuredClone(w));
      const neu = !w.laufwerk.endsWith("SALAMI");
      await warten(200);
      if (!neu && w.passwort !== null && w.passwort !== passwort) throw falsch();
      const gesamt = 5.2 * GB;
      for (const schritt of ["kopieren", "pruefen"] as const) {
        for (let i = 0; i <= 20; i++) {
          do {
            if (u.abbrueche.has(vorgang)) throw fehler("abgebrochen", t("Abgebrochen.", "Cancelled."), "", { abbruch: true });
            u.sende("vorgang", { vorgang, ereignis: { art: "fortschritt", schritt, dateien: i * 160, dateien_gesamt: 3200, bytes: (gesamt * i) / 20, bytes_gesamt: gesamt } });
            await warten(60);
          } while (art === "steht" && i === 13);
          if (art === "weg" && i === 8) throw fehler("stick_weg", t("Der Stick ist nicht mehr da.", "The stick is gone."), t("Steck ihn wieder ein und versuche es noch einmal.", "Plug it back in and try again."));
        }
      }
      if (art === "defekt") {
        throw fehler("stick_pruefung", t("Der Stick hat nicht richtig gespeichert.", "The stick did not save correctly."), t("Der Stick ist wahrscheinlich kaputt. Nimm lieber einen anderen.", "The stick is probably faulty. Better use a different one."));
      }
      const namen = u.profile().filter((p) => w.profile.includes(p.id));
      return {
        ordner: `${w.laufwerk}/Salami Client`,
        neu,
        programm_behalten: false,
        profile: namen.map((p) => p.name),
        vorhanden: [],
        ohne_argumente: [],
        ausgelassen: neu ? ["Turnier/replay_recordings/Turnier.mcpr"] : [],
        ausgelassen_gesamt: neu ? 1 : 0,
        konten: w.konten.length,
        dateien: 3200,
        bytes: gesamt,
      };
    },
    async stick_beenden() {
      rufe.push("beenden");
      await warten(400);
      return null;
    },
  };
}

let schloss: () => Stickstand["schloss"] = () => null;

/** Vom Stick aus geht ohne Passwort nichts auf, und ohne festgelegtes keine Anmeldung. */
export function stickEinhaengen(nachbau: { [B in Befehl]?: (a: Parameters<Befehle[B]>[0]) => ReturnType<Befehle[B]> | Promise<ReturnType<Befehle[B]>> }) {
  const { programm_start: start, konto_anmelden: anmelden } = nachbau;
  if (!start || !anmelden) return;
  let verloren = wahl("stick") === "verloren";
  nachbau.programm_start = () => {
    if (schloss() === "gesperrt") throw fehler("stick_gesperrt", t("Der Stick ist gesperrt.", "The stick is locked."));
    if (verloren) throw fehler("stick_weg", t("Der Stick ist nicht mehr da.", "The stick is gone."), t("Steck ihn wieder ein und versuche es noch einmal.", "Plug it back in and try again."));
    if (wahl("stick") === "schutz") {
      throw fehler("stick_schreibgeschuetzt", t("Der Stick ist schreibgeschützt.", "The stick is write-protected."), t("Manche Sticks haben dafür einen kleinen Schieber. Sonst nimm einen anderen.", "Some sticks have a small switch for this. Otherwise use a different one."));
    }
    return start(undefined);
  };
  nachbau.programm_erneut_oeffnen = () => {
    verloren = false;
    return nachbau.programm_start!(undefined);
  };
  nachbau.konto_anmelden = (a) => {
    if (schloss() === "ohne") throw fehler("stick_passwort_fehlt", t("Der Stick braucht zuerst ein Passwort.", "The stick needs a password first."));
    return anmelden(a);
  };
}
