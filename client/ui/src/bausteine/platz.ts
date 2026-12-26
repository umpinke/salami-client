/**
 * Eine Regel für alle Meldungen: Sie stehen in der ersten Ecke, in der nichts zu bedienen ist. Ist keine frei,
 * bekommen sie einen eigenen Streifen am unteren Rand, und Seite oder Dialog rücken zusammen (`--frei-unten`).
 */
export interface Rechteck {
  links: number;
  oben: number;
  rechts: number;
  unten: number;
}
export const ECKEN = ["unten-rechts", "unten-links", "unten-mitte", "oben-rechts"] as const;
export type Platz = (typeof ECKEN)[number] | "streifen";

const RAND = 24;
/** So viel Luft bleibt zu allem, was man anklicken kann. */
const LUFT = 6;

const trifft = (a: Rechteck, b: Rechteck, luft = 0) => a.links < b.rechts + luft && a.rechts > b.links - luft && a.oben < b.unten + luft && a.unten > b.oben - luft;

export function anEcke(ecke: (typeof ECKEN)[number], breite: number, hoehe: number, flaeche: Rechteck): Rechteck {
  const links = ecke === "unten-links" ? flaeche.links + RAND : ecke === "unten-mitte" ? (flaeche.links + flaeche.rechts - breite) / 2 : flaeche.rechts - RAND - breite;
  const oben = ecke === "oben-rechts" ? flaeche.oben + RAND / 2 : flaeche.unten - RAND - hoehe;
  return { links, oben, rechts: links + breite, unten: oben + hoehe };
}

export function platzWaehlen(breite: number, hoehe: number, flaeche: Rechteck, belegt: Rechteck[], jetzt: Platz | null): Platz {
  // Der Streifen bleibt bis zur letzten Meldung, sonst spränge der Inhalt hin und her.
  if (jetzt === "streifen") return jetzt;
  const frei = (e: (typeof ECKEN)[number]) => {
    const r = anEcke(e, breite, hoehe, flaeche);
    return r.links >= flaeche.links && r.oben >= flaeche.oben && !belegt.some((b) => trifft(r, b, LUFT));
  };
  if (jetzt && frei(jetzt)) return jetzt;
  return ECKEN.find(frei) ?? "streifen";
}

/** Überschriften zählen mit: Sie sollen lesbar bleiben. */
const BEDIENBAR = 'h1, h2, label, button, a[href], input, textarea, select, summary, video, [role="slider"], [role="button"], [contenteditable="true"]';

/** Alles Bedienbare auf der obersten Ebene, ohne das, was gerade weggerollt ist. */
export function bedienbares(ebene: HTMLElement, ohne: HTMLElement): Rechteck[] {
  const aus: Rechteck[] = [];
  for (const e of ebene.querySelectorAll<HTMLElement>(BEDIENBAR)) {
    if (ohne.contains(e) || (e.offsetParent === null && getComputedStyle(e).position !== "fixed")) continue;
    const k = e.getBoundingClientRect();
    if (!k.width || !k.height) continue;
    const r = { links: k.left, oben: k.top, rechts: k.right, unten: k.bottom };
    for (let v = e.parentElement; v && v !== ebene; v = v.parentElement) {
      if (getComputedStyle(v).overflow === "visible") continue;
      const g = v.getBoundingClientRect();
      r.links = Math.max(r.links, g.left);
      r.oben = Math.max(r.oben, g.top);
      r.rechts = Math.min(r.rechts, g.right);
      r.unten = Math.min(r.unten, g.bottom);
    }
    if (r.links < r.rechts && r.oben < r.unten) aus.push(r);
  }
  return aus;
}

/** Hält am Rand Platz frei; Seite und Dialoge richten sich danach (`rahmen.css`, `bausteine.css`). */
export function freihalten(seite: "oben" | "unten", hoehe: number) {
  const { style } = document.documentElement;
  if (hoehe > 0) style.setProperty(`--frei-${seite}`, `${Math.ceil(hoehe)}px`);
  else style.removeProperty(`--frei-${seite}`);
  // Dialoge liegen sonst auch über der Titelleiste; mit Anruf beginnen sie erst darunter.
  if (seite === "oben") document.documentElement.toggleAttribute("data-anruf", hoehe > 0);
}
