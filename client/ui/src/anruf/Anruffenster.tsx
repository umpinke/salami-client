import { Maximize2, Mic, MicOff, Minimize2, Phone, PhoneMissed, PhoneOff, SlidersHorizontal, UserRound, X } from "lucide-react";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useObersteEbene } from "../bausteine/ebene";
import { Knopf, Symbolknopf } from "../bausteine/Knopf";
import { freihalten } from "../bausteine/platz";
import { useSekunden } from "../bausteine/takt";
import { Kopf } from "../seiten/freunde/Kopf";
import { useFreunde } from "../seiten/freunde/speicher";
import { useAnsicht } from "../speicher/ansicht";
import { useKonto } from "../speicher/konto";
import { prozent, useT } from "../sprache";
import type { Texte } from "../sprache/de";
import type { Anruf } from "./ablauf";
import { gespraechsdauer } from "./dauer";
import { anrufen, ereignis, imAnruf, lautsprecherWaehlen, lautstaerke, mikrofonNochmal, mikrofonWaehlen, stumm, tonMoeglich, useAnruf, verpasst } from "./speicher";

// three kommt erst, wenn wirklich eine Figur zu sehen ist.
const Buehne = lazy(() => import("./Buehne").then((m) => ({ default: m.Buehne })));

export function endtext(a: Anruf, t: Texte): string {
  const g = t.gemein.anruf.gruende;
  if (a.reason === "timeout" && a.direction === "in") return g.timeoutEin;
  const text = g[(a.reason ?? "unknown") as keyof typeof g] ?? g.unknown;
  return typeof text === "function" ? text(a.peer?.name ?? "") : text;
}

function Klingelt({ anruf }: { anruf: Anruf }) {
  const a = useT().gemein.anruf;
  if (!anruf.peer) return null;
  return (
    <div className="anruf anruf-klingelt">
      <Kopf von={anruf.peer} gross />
      <div className="anruf-name">
        <b>{anruf.peer.name}</b>
        <span>{a.ruftAn}</span>
        <small>{a.mikrofonErst}</small>
      </div>
      <Symbolknopf className="abnehmen" name={a.annehmen} onClick={() => ereignis({ type: "accept" })}>
        <Phone />
      </Symbolknopf>
      <Symbolknopf className="auflegen" name={a.ablehnen} onClick={() => ereignis({ type: "decline" })}>
        <PhoneOff />
      </Symbolknopf>
    </div>
  );
}

function Geraetewahl({ name, art, wert, waehlen }: { name: string; art: "mics" | "speakers"; wert: string | null; waehlen: (id: string | null) => void }) {
  const a = useT().gemein.anruf;
  const liste = useAnruf((s) => s.geraete?.[art]) ?? [];
  const da = liste.some((g) => g.id === wert);
  return (
    <label className="anruf-feld">
      <span>{name}</span>
      <select value={da && wert ? wert : ""} onChange={(e) => waehlen(e.target.value || null)}>
        <option value="">{a.standard}</option>
        {liste
          .filter((g) => g.id && g.id !== "default")
          .map((g, i) => (
            <option key={g.id} value={g.id}>
              {g.label || a.geraet(i + 1)}
            </option>
          ))}
      </select>
    </label>
  );
}

function Geraete() {
  const a = useT().gemein.anruf;
  const { mikrofon, lautsprecher, anruflautstaerke, sprache } = useAnsicht();
  const wert = prozent(anruflautstaerke, sprache);
  return (
    <div className="anruf-geraete" id="anruf-geraete">
      <Geraetewahl name={a.mikrofon} art="mics" wert={mikrofon} waehlen={(id) => void mikrofonWaehlen(id)} />
      <Geraetewahl name={a.lautsprecher} art="speakers" wert={lautsprecher} waehlen={(id) => void lautsprecherWaehlen(id)} />
      <label className="anruf-feld">
        <span>
          {a.lautstaerke} <b>{wert}</b>
        </span>
        <input type="range" min={0} max={1.5} step={0.05} value={anruflautstaerke} aria-valuetext={wert} onChange={(e) => lautstaerke(Number(e.target.value))} />
      </label>
    </div>
  );
}

function Mikrofonhinweis() {
  const a = useT().gemein.anruf;
  const stand = useAnruf((s) => s.mikrofon);
  if (stand !== "verboten" && stand !== "fehlt") return null;
  return (
    <p className="anruf-hinweis" role="alert">
      {stand === "verboten" ? a.mikrofonVerboten : a.mikrofonFehlt}{" "}
      <button type="button" className="textknopf" onClick={() => void mikrofonNochmal()}>
        {a.mikrofonNochmal}
      </button>
    </p>
  );
}

function Laufend({ anruf }: { anruf: Anruf }) {
  const a = useT().gemein.anruf;
  const klein = useAnruf((s) => s.klein);
  const mikrofon = useAnruf((s) => s.mikrofon);
  const konto = useKonto();
  const [geraete, setGeraete] = useState(false);
  const aktiv = anruf.phase === "active";
  const jetzt = useSekunden(aktiv);
  const { peer } = anruf;
  if (!peer) return null;
  const stand = !aktiv ? (anruf.phase === "outgoing" ? a.klingelt : a.verbindet) : mikrofon === "oeffnet" ? a.mikrofonOeffnet : gespraechsdauer(jetzt - (anruf.connectedAt ?? jetzt));
  const aus = anruf.muted || mikrofon !== "offen";
  return (
    <div className="anruf anruf-laeuft" data-klein={klein || undefined}>
      {aktiv && !klein && (
        <Suspense fallback={<div className="anrufbuehne" />}>
          <Buehne du={peer} ich={konto && { uuid: konto.id, name: konto.name }} duZeigt={anruf.peerCam} ichZeige={anruf.camOn} ichName={a.deineFigur} />
        </Suspense>
      )}
      <div className="anruf-seite">
        <div className="anruf-kopf">
          {(!aktiv || klein) && <Kopf von={peer} />}
          <div className="anruf-name">
            <b>{peer.name}</b>
            <span>
              <span>{stand}</span>
              {aktiv && anruf.peerMuted && (
                <span className="anruf-stumm">
                  <MicOff aria-hidden />
                  <span className="nur-vorlesen">{a.erStumm(peer.name)}</span>
                </span>
              )}
            </span>
          </div>
          {aktiv && (
            <div className="anruf-knoepfe">
              <Symbolknopf name={anruf.muted ? a.laut : a.stumm} data-aus={aus || undefined} disabled={mikrofon !== "offen"} onClick={() => stumm(!anruf.muted)}>
                {aus ? <MicOff /> : <Mic />}
              </Symbolknopf>
              <Symbolknopf name={anruf.camOn ? a.figurAus : a.figurAn} data-aus={!anruf.camOn || undefined} onClick={() => ereignis({ type: "set_cam", on: !anruf.camOn })}>
                {/* „Aus“ sieht bei beiden Knöpfen gleich aus: durchgestrichen. */}
                <UserRound>{!anruf.camOn && <line x1="2" y1="2" x2="22" y2="22" />}</UserRound>
              </Symbolknopf>
              <Symbolknopf name={a.geraete} aria-expanded={geraete} aria-controls="anruf-geraete" onClick={() => setGeraete(!geraete)}>
                <SlidersHorizontal />
              </Symbolknopf>
              <Symbolknopf name={klein ? a.gross : a.klein} onClick={() => useAnruf.setState({ klein: !klein })}>
                {klein ? <Maximize2 /> : <Minimize2 />}
              </Symbolknopf>
            </div>
          )}
          <Knopf className="auflegen" symbol={<PhoneOff aria-hidden />} onClick={() => ereignis({ type: "hangup" })}>
            {a.auflegen}
          </Knopf>
        </div>
        {aktiv && geraete && <Geraete />}
        {aktiv && !klein && <p className="anruf-klein">{anruf.camOn ? a.figurText : a.figurTextAus}</p>}
        {aktiv && <Mikrofonhinweis />}
      </div>
      <span className="nur-vorlesen" role="status">
        {aktiv && anruf.muted ? a.duStumm : ""}
      </span>
    </div>
  );
}

function Beendet({ anruf }: { anruf: Anruf }) {
  const t = useT();
  const a = t.gemein.anruf;
  const fehler = useAnruf((s) => s.fehler);
  const weg = verpasst(anruf);
  const { peer } = anruf;
  // Zurückrufen nur, wenn es Aussicht hat
  const freund = useFreunde((s) => (s.stand?.verbindung === "verbunden" ? s.stand.liste?.freunde.find((f) => f.uuid === peer?.uuid) : undefined));
  const nochmal = freund?.anrufbar && tonMoeglich() && (weg || ["timeout", "peer_lost", "connection", "audio", "limit"].includes(anruf.reason ?? ""));
  return (
    <div className="anruf anruf-ende" data-verpasst={weg || undefined}>
      {weg ? <PhoneMissed aria-hidden /> : <PhoneOff aria-hidden />}
      <div className="anruf-name">
        <b>{weg ? a.verpasst : a.beendet}</b>
        <span>{fehler ? `${fehler.titel} ${fehler.text}` : endtext(anruf, t)}</span>
        {nochmal && peer && (
          <button type="button" className="textknopf" onClick={() => anrufen(peer)}>
            {weg ? a.zurueckrufen : a.nochmal}
          </button>
        )}
      </div>
      <Symbolknopf name={t.allgemein.schliessen} onClick={() => ereignis({ type: "dismiss" })}>
        <X />
      </Symbolknopf>
    </div>
  );
}

/** Der Anruf: ein Streifen unter der Titelleiste, dem jede Seite und jeder Dialog Platz macht. F6 springt hin und wieder zurück. */
export function Anruffenster() {
  const t = useT().gemein.anruf;
  const anruf = useAnruf((s) => s.anruf);
  const klein = useAnruf((s) => s.klein);
  const kasten = useRef<HTMLElement>(null);
  const zurueck = useRef<HTMLElement | null>(null);
  // Neben einem offenen Dialog ließe sich nichts anklicken, darum steckt der Anruf darin.
  const ebene = useObersteEbene();
  const { phase } = anruf;

  useEffect(() => {
    const k = kasten.current;
    if (!k?.isConnected || !k.showPopover) return;
    if (k.matches(":popover-open")) k.hidePopover();
    if (phase !== "idle") k.showPopover();
  }, [phase, ebene]);

  useLayoutEffect(() => {
    const k = kasten.current;
    if (phase === "idle" || !k) return;
    const messen = () => freihalten("oben", k.offsetHeight);
    messen();
    const beobachter = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(messen);
    beobachter?.observe(k);
    return () => {
      beobachter?.disconnect();
      freihalten("oben", 0);
    };
  }, [phase, ebene]);

  useEffect(() => {
    if (phase === "idle") return;
    const taste = (e: KeyboardEvent) => {
      const k = kasten.current;
      if (e.key !== "F6" || !k) return;
      e.preventDefault();
      if (k.contains(document.activeElement)) return zurueck.current?.focus();
      zurueck.current = document.activeElement as HTMLElement | null;
      k.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
    };
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  }, [phase]);

  // Geht der benutzte Knopf mit der alten Ansicht weg, bleibt der Fokus im Anruf.
  const drin = useRef(false);
  useEffect(() => {
    if (phase === "idle") drin.current = false;
    if (drin.current && document.activeElement === document.body) kasten.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  }, [phase, klein]);

  if (phase === "idle") return null;
  let inhalt: ReactNode = null;
  if (phase === "incoming") inhalt = <Klingelt anruf={anruf} />;
  else if (imAnruf(anruf)) inhalt = <Laufend anruf={anruf} />;
  else if (phase === "ended") inhalt = <Beendet anruf={anruf} />;
  return createPortal(
    <section
      ref={kasten}
      className="anruffenster"
      popover="manual"
      aria-label={t.bereich}
      aria-keyshortcuts="F6"
      onFocus={() => (drin.current = true)}
      onBlur={(e) => (drin.current = e.relatedTarget === null)}
    >
      {inhalt}
      {/* Eigene Zeile für Vorleser: Der Zeitzähler daneben würde sonst jede Sekunde vorgelesen. */}
      <span className="nur-vorlesen" role="alert">
        {phase === "incoming" && anruf.peer ? `${anruf.peer.name} ${t.ruftAn}. F6.` : ""}
      </span>
    </section>,
    ebene,
  );
}
