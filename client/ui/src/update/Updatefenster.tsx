import type { Updatestand } from "../bruecke/neues";
import { Scheibe } from "../scheibe/Scheibe";
import type { Sprache } from "../sprache";

const TEXTE = {
  de: {
    sucht: "Suche nach Updates …",
    gefunden: (v: string) => `Version ${v} gefunden`,
    wartet: (v: string) => `Version ${v} liegt bereit`,
    laedt: "Update wird geladen …",
    von: (a: string, b: string) => `${a} von ${b} MB`,
    installiert: "Update wird installiert …",
    gleich: "Danach startet der Launcher von selbst neu.",
    aktuell: "Alles aktuell",
    startet: "Der Launcher startet.",
    lange: "Das dauert zu lange",
    ohne: "Der Launcher startet jetzt ohne Update.",
  },
  en: {
    sucht: "Checking for updates …",
    gefunden: (v: string) => `Found version ${v}`,
    wartet: (v: string) => `Version ${v} is ready`,
    laedt: "Downloading update …",
    von: (a: string, b: string) => `${a} of ${b} MB`,
    installiert: "Installing update …",
    gleich: "The launcher will restart on its own.",
    aktuell: "Everything is up to date",
    startet: "The launcher is starting.",
    lange: "This is taking too long",
    ohne: "The launcher will now start without the update.",
  },
} satisfies Record<Sprache, unknown>;

interface Zeilen {
  text: string;
  klein?: string;
  /** 0 bis 1; `null`: unbekannt, der Balken wandert */
  balken?: number | null;
  fehler?: boolean;
}

function zeilen(s: Updatestand, sprache: Sprache): Zeilen {
  const t = TEXTE[sprache];
  switch (s.art) {
    case "ungeprueft":
    case "prueft":
      return { text: t.sucht, balken: null };
    case "bereit":
      return s.haelt_auf ? { text: t.wartet(s.version), klein: t.startet } : { text: t.gefunden(s.version), balken: null };
    case "laedt": {
      const mb = (n: number) =>
        (n / 1e6).toLocaleString(sprache, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      if (!s.bytes_gesamt) return { text: t.laedt, klein: `${mb(s.bytes)} MB`, balken: null };
      const anteil = Math.min(1, s.bytes / s.bytes_gesamt);
      return {
        text: `${t.laedt} ${Math.floor(anteil * 100)} %`,
        klein: t.von(mb(s.bytes), mb(s.bytes_gesamt)),
        balken: anteil,
      };
    }
    case "installiert":
      return { text: t.installiert, klein: t.gleich, balken: 1 };
    case "zeit_abgelaufen":
      return { text: t.lange, klein: t.ohne };
    case "fehler":
      return { text: s.fehler.titel, klein: t.ohne, fehler: true };
    case "aktuell":
      return { text: t.aktuell, klein: t.startet };
    case "nicht_moeglich":
      return { text: t.startet };
  }
}

export function Updatefenster({ stand, sprache }: { stand: Updatestand; sprache: Sprache }) {
  const z = zeilen(stand, sprache);
  const laeuft = z.balken !== undefined;
  return (
    <main className="updatefenster">
      <header>
        <img src="/logo.png" alt="" />
        <strong>Salami Client</strong>
      </header>
      <Scheibe />
      <section>
        <h1>Update</h1>
        <p role={z.fehler ? "alert" : "status"} data-fehler={z.fehler || undefined}>
          {z.text}
        </p>
        {laeuft && (
          <div
            className="balken"
            role="progressbar"
            aria-label={z.text}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={z.balken == null ? undefined : Math.floor(z.balken * 100)}
            data-offen={z.balken == null || undefined}
          >
            <span style={z.balken == null ? undefined : { transform: `scaleX(${z.balken})` }} />
          </div>
        )}
        {z.klein && <small>{z.klein}</small>}
      </section>
    </main>
  );
}
