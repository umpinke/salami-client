import { ausrollen, begrenzen, type Blick, daempfen, folgeziel, mal, minus, plus, STARTBLICK, steht, TRAEGHEIT, ziehen } from "./blick";
import { bilderLaden, kontextHolen, type Zeichner, zeichnerBauen } from "./zeichner";

/** „bild“: ohne WebGL oder nach einem Fehler steht dort die vordere Seite */
export type Stand = "laedt" | "da" | "bild";

const NULL: Blick = { quer: 0, hoch: 0 };
const PFEILE: Record<string, Blick> = {
  ArrowLeft: { quer: -1, hoch: 0 },
  ArrowRight: { quer: 1, hoch: 0 },
  ArrowUp: { quer: 0, hoch: 1 },
  ArrowDown: { quer: 0, hoch: -1 },
};
/** Erst ab diesem Weg gilt es als Ziehen (für den Hinweis) */
const ZIEHWEG = 6;
/** Etwas länger als das Einblenden im CSS */
const NACHZEICHNEN = 600;

/** Hängt Bild und Bedienung in `flaeche` ein und gibt das Aufräumen zurück. Gezeichnet wird nur bei Bewegung. */
export function rundblickStarten(flaeche: HTMLElement, melde: (s: Stand) => void, umgesehen: () => void): () => void {
  const ende = new AbortController();
  const { signal } = ende;
  const weniger = window.matchMedia("(prefers-reduced-motion: reduce)");
  // Eigene Leinwand je Start: ein freigegebener Kontext lässt sich nicht wiederverwenden (StrictMode).
  const leinwand = document.createElement("canvas");
  flaeche.append(leinwand);
  const gl = kontextHolen(leinwand);

  let zeichner: Zeichner | null = null;
  let bestellt = 0;
  let zuletzt = 0;
  /** Bis dahin wird auch ohne Bewegung gezeichnet */
  let nachBis = 0;
  /** Blick = Grund (Ziehen, Pfeile) + Folgen (Maus); `rest` rollt noch aus */
  let grund = STARTBLICK;
  let folgen = NULL;
  let ziel = NULL;
  let rest = NULL;
  let griff: { id: number; x: number; y: number; zeit: number; weg: number; tempo: Blick } | null = null;

  const zeichnen = () => {
    const { clientWidth: b, clientHeight: h } = flaeche;
    if (b && h) zeichner?.zeichnen(begrenzen(plus(grund, folgen)), b, h);
  };
  const bild = (jetzt: number) => {
    bestellt = 0;
    const dt = zuletzt ? Math.min(0.05, Math.max(0, (jetzt - zuletzt) / 1000)) : 1 / 60;
    zuletzt = jetzt;
    folgen = daempfen(folgen, ziel, dt, TRAEGHEIT.folgen);
    const neu = daempfen(rest, NULL, dt, TRAEGHEIT.rollen);
    drehen(minus(rest, neu));
    rest = neu;
    zeichnen();
    if (steht(rest) && steht(minus(ziel, folgen)) && jetzt > nachBis) zuletzt = 0;
    else bestellen();
  };
  const bestellen = () => {
    if (!bestellt && zeichner && !document.hidden) bestellt = requestAnimationFrame(bild);
  };
  /** Die Grenze gilt für den ganzen Blick, nicht nur für den Grund. */
  const drehen = (um: Blick) => {
    grund = minus(begrenzen(plus(plus(grund, folgen), um)), folgen);
  };

  const zeigerlage = (e: PointerEvent) => {
    const r = flaeche.getBoundingClientRect();
    return folgeziel(e.clientX - r.left, e.clientY - r.top, r.width, r.height);
  };
  const folgtMaus = (e: PointerEvent) => e.pointerType === "mouse" && !weniger.matches && document.hasFocus();

  const greifen = (e: PointerEvent) => {
    if (griff || !zeichner || e.button !== 0) return;
    flaeche.setPointerCapture(e.pointerId);
    flaeche.dataset.zieht = "";
    griff = { id: e.pointerId, x: e.clientX, y: e.clientY, zeit: e.timeStamp, weg: 0, tempo: NULL };
    rest = NULL;
    ziel = folgen;
  };
  const bewegen = (e: PointerEvent) => {
    if (!griff) {
      if (!zeichner || !folgtMaus(e)) return;
      ziel = zeigerlage(e);
      bestellen();
      return;
    }
    if (e.pointerId !== griff.id) return;
    const [dx, dy] = [e.clientX - griff.x, e.clientY - griff.y];
    const um = ziehen(dx, dy, flaeche.clientWidth, grund.hoch + folgen.hoch);
    const dt = Math.max(1, e.timeStamp - griff.zeit) / 1000;
    const anteil = Math.min(1, dt / 0.04);
    const tempo = plus(mal(griff.tempo, 1 - anteil), mal(um, anteil / dt));
    const weg = griff.weg + Math.hypot(dx, dy);
    if (griff.weg < ZIEHWEG && weg >= ZIEHWEG) umgesehen();
    griff = { id: griff.id, x: e.clientX, y: e.clientY, zeit: e.timeStamp, weg, tempo };
    drehen(um);
    bestellen();
  };
  const loslassen = (e: PointerEvent) => {
    if (!griff || e.pointerId !== griff.id) return;
    // Wer vor dem Loslassen anhält, will genau dort bleiben.
    if (e.type === "pointerup" && e.timeStamp - griff.zeit < 60 && !weniger.matches) rest = ausrollen(griff.tempo);
    griff = null;
    delete flaeche.dataset.zieht;
    if (folgtMaus(e)) {
      // Das Folgen setzt an der neuen Mauslage ein, ohne dass der Blick springt.
      const hier = zeigerlage(e);
      grund = plus(grund, minus(folgen, hier));
      folgen = ziel = hier;
    }
    bestellen();
  };
  const taste = (e: KeyboardEvent) => {
    const pfeil = PFEILE[e.key];
    if (!pfeil || !zeichner || griff || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const um = mal(pfeil, e.repeat ? 3 : 10);
    if (weniger.matches) drehen(um);
    else rest = plus(rest, um);
    umgesehen();
    bestellen();
  };

  const aufbauen = async () => {
    try {
      if (!gl) throw new Error("Rundblick: kein WebGL");
      const bilder = await bilderLaden();
      if (signal.aborted || gl.isContextLost()) return;
      zeichner = zeichnerBauen(gl, bilder);
      zeichnen();
      melde("da");
      // Was in die noch unsichtbare Leinwand kam, muss nach dem Einblenden nicht stehen bleiben.
      nachBis = performance.now() + NACHZEICHNEN;
      bestellen();
    } catch {
      if (!signal.aborted) melde("bild");
    }
  };

  flaeche.addEventListener("pointerdown", greifen, { signal });
  window.addEventListener("pointermove", bewegen, { signal });
  flaeche.addEventListener("pointerup", loslassen, { signal });
  flaeche.addEventListener("pointercancel", loslassen, { signal });
  flaeche.addEventListener("lostpointercapture", loslassen, { signal });
  flaeche.addEventListener("keydown", taste, { signal });
  // andere Bildschirmdichte ohne neue Größe
  window.addEventListener("resize", bestellen, { signal });
  document.addEventListener("visibilitychange", bestellen, { signal });
  leinwand.addEventListener(
    "webglcontextlost",
    (e) => {
      e.preventDefault();
      cancelAnimationFrame(bestellt);
      bestellt = 0;
      zeichner = null;
      melde("bild");
    },
    { signal },
  );
  leinwand.addEventListener("webglcontextrestored", () => void aufbauen(), { signal });
  // sofort zeichnen: eine neue Größe leert die Leinwand
  const groesse = new ResizeObserver(zeichnen);
  groesse.observe(flaeche);
  void aufbauen();

  return () => {
    ende.abort();
    groesse.disconnect();
    cancelAnimationFrame(bestellt);
    zeichner?.freigeben();
    zeichner = null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    leinwand.remove();
  };
}
