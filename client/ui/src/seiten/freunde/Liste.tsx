import { Check, Phone, X } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { anrufen, imAnruf, tonMoeglich, useAnruf } from "../../anruf/speicher";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { useSekunden } from "../../bausteine/takt";
import { befehle } from "../../bruecke/befehle";
import type { Anfrage, Freund, Freundestand } from "../../bruecke/dienste";
import type { Fehler } from "../../bruecke/typen";
import { alsFehler, fehlerMelden } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { useT } from "../../sprache";
import { Kopf } from "./Kopf";
import { oeffnen, standLaden, useFreunde } from "./speicher";

const NAME = /^[A-Za-z0-9_]{1,16}$/;

function Hinzufuegen() {
  const t = useT().gemein.freunde;
  const [name, setName] = useState("");
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<Pick<Fehler, "titel" | "text"> | null>(null);
  const [frei, setFrei] = useState(0);
  const jetzt = useSekunden(frei > 0);
  const warten = Math.ceil((frei - jetzt) / 1000);
  const senden = async () => {
    const n = name.trim();
    if (!n || laedt || warten > 0) return;
    if (!NAME.test(n)) return setFehler({ titel: t.ungueltig, text: "" });
    setLaedt(true);
    setFehler(null);
    try {
      const raus = await befehle.freund_anfragen({ name: n });
      melden("gut", raus === "befreundet" ? t.befreundet(n) : t.angefragt(n));
      setName("");
    } catch (f) {
      const e = alsFehler(f);
      if (!e.abbruch) setFehler(e);
      if (e.code === "zu_viele_anfragen" && e.warten) setFrei(Date.now() + e.warten * 1000);
      if (e.code === "schon_erledigt") void standLaden();
    }
    setLaedt(false);
  };
  return (
    <form
      className="freund-neu"
      onSubmit={(e) => {
        e.preventDefault();
        void senden();
      }}
    >
      <div>
        <div className="eingabe" data-niedrig data-fehler={fehler ? "" : undefined}>
          <input
            value={name}
            placeholder={t.name}
            aria-label={t.name}
            aria-invalid={fehler ? true : undefined}
            aria-describedby={fehler ? "freund-fehler" : undefined}
            maxLength={16}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              setName(e.target.value);
              setFehler(null);
            }}
          />
        </div>
        <Knopf type="submit" laedt={laedt} disabled={!name.trim() || warten > 0}>
          {warten > 0 ? t.warten(warten) : t.hinzufuegen}
        </Knopf>
      </div>
      {fehler && (
        <p id="freund-fehler" className="feld-fehler" role="alert">
          {fehler.titel} {fehler.text}
        </p>
      )}
    </form>
  );
}

function Anfragezeile({ von, eigene }: { von: Anfrage; eigene?: boolean }) {
  const t = useT().gemein.freunde;
  const [laedt, setLaedt] = useState(false);
  const tun = (auftrag: () => Promise<unknown>, danach?: string) => {
    setLaedt(true);
    auftrag()
      .then(() => danach && melden("gut", danach))
      .catch((f) => {
        fehlerMelden(f);
        void standLaden();
      })
      .finally(() => setLaedt(false));
  };
  const weg = () => tun(() => befehle.freund_ablehnen({ spieler: von.uuid }));
  return (
    <li className="anfrage">
      <Kopf von={von} />
      <b>{von.name}</b>
      {!eigene && (
        <Symbolknopf className="ja" name={t.annehmen(von.name)} disabled={laedt} onClick={() => tun(() => befehle.freund_annehmen({ spieler: von.uuid }), t.befreundet(von.name))}>
          <Check />
        </Symbolknopf>
      )}
      <Symbolknopf name={eigene ? t.zurueckziehen(von.name) : t.ablehnen(von.name)} disabled={laedt} onClick={weg}>
        <X />
      </Symbolknopf>
    </li>
  );
}

/** Ohne Verbindung weiß der Launcher nicht, wer da ist; dann steht hier nichts. */
export function Status({ von }: { von: Freund }) {
  const t = useT();
  if (!useFreunde((s) => s.stand?.verbindung === "verbunden")) return null;
  const status = von.status ?? "offline";
  return (
    <small>
      <span className="statuspunkt" data-status={status} aria-hidden />
      {t.gemein.freunde.status[status]}
    </small>
  );
}

function Freundzeile({ freund, ungelesen, offen, erreichbar }: { freund: Freund; ungelesen: number; offen: boolean; erreichbar: boolean }) {
  const t = useT();
  const g = t.gemein;
  return (
    <li className="freund" data-offline={freund.status === null || undefined}>
      <button
        type="button"
        className="freund-wahl"
        aria-current={offen || undefined}
        onClick={() => {
          oeffnen(freund.uuid);
          // Gleich lostippen können
          setTimeout(() => document.getElementById("chat-eingabe")?.focus());
        }}
      >
        <Kopf von={freund} />
        <span>
          <b>{freund.name}</b>
          <Status von={freund} />
        </span>
        {ungelesen > 0 && (
          <span className="zahl" aria-label={g.freunde.ungelesen(ungelesen)}>
            {ungelesen > 99 ? "99+" : ungelesen}
          </span>
        )}
      </button>
      {erreichbar && (
        <Symbolknopf name={g.anruf.anrufen(freund.name)} onClick={() => anrufen(freund)}>
          <Phone />
        </Symbolknopf>
      )}
    </li>
  );
}

function Gruppe({ titel, children }: { titel: string; children: ReactNode }) {
  return (
    <section aria-label={titel}>
      <h3>{titel}</h3>
      <ul>{children}</ul>
    </section>
  );
}

export function Liste({ stand, liste }: { stand: Freundestand; liste: NonNullable<Freundestand["liste"]> }) {
  const t = useT().gemein.freunde;
  const offen = useFreunde((s) => s.offen);
  const telefoniert = useAnruf((s) => imAnruf(s.anruf));
  // Ohne Verbindung ist nicht bekannt, wer da ist.
  const da = liste.freunde.filter((f) => f.status !== null);
  const alle: [string, Freund[]][] =
    stand.verbindung === "verbunden" ? [[t.gruppeDa(da.length), da], [t.status.offline, liste.freunde.filter((f) => f.status === null)]] : [[t.titel, liste.freunde]];
  const gruppen = alle.filter(([, freunde]) => freunde.length > 0);
  const kasten = useRef<HTMLDivElement>(null);
  // Pfeile gehen durch die Freunde, Tab überspringt den Rest nicht: Jede Zeile bleibt erreichbar.
  const taste = (e: KeyboardEvent) => {
    const schritt = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!schritt || e.altKey) return;
    const alle = [...(kasten.current?.querySelectorAll<HTMLElement>(".freund-wahl") ?? [])];
    const stelle = alle.indexOf((e.target as HTMLElement).closest(".freund")?.querySelector<HTMLElement>(".freund-wahl") ?? document.body);
    if (stelle < 0) return;
    e.preventDefault();
    alle[Math.max(0, Math.min(alle.length - 1, stelle + schritt))]?.focus();
  };
  return (
    <div className="freunde-links">
      <Hinzufuegen />
      <div className="freunde-liste" ref={kasten} onKeyDown={taste}>
        {liste.eingehend.length > 0 && (
          <Gruppe titel={t.eingehend}>
            {liste.eingehend.map((a) => (
              <Anfragezeile key={a.uuid} von={a} />
            ))}
          </Gruppe>
        )}
        {liste.ausgehend.length > 0 && (
          <Gruppe titel={t.ausgehend}>
            {liste.ausgehend.map((a) => (
              <Anfragezeile key={a.uuid} von={a} eigene />
            ))}
          </Gruppe>
        )}
        {gruppen.map(([titel, freunde]) => (
          <Gruppe key={titel} titel={titel}>
            {freunde.map((f) => (
              <Freundzeile key={f.uuid} freund={f} ungelesen={liste.ungelesen[f.uuid] ?? 0} offen={f.uuid === offen} erreichbar={f.anrufbar && stand.verbindung === "verbunden" && !telefoniert && tonMoeglich()} />
            ))}
          </Gruppe>
        ))}
      </div>
    </div>
  );
}
