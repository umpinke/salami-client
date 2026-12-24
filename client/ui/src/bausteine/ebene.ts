/** Oberster offener Dialog, sonst die Seite: Nur dort sind Menüs sichtbar und bedienbar. */
export function obersteEbene(): HTMLElement {
  const offen = document.querySelectorAll<HTMLElement>("dialog[open]");
  return offen[offen.length - 1] ?? document.body;
}

export interface Stelle {
  links: number;
  rechts: number;
  oben: number;
  unten: number;
}

export function stelleVon(e: Element): Stelle {
  const r = e.getBoundingClientRect();
  return { links: r.left, rechts: r.right, oben: r.top, unten: r.bottom };
}

/** Legt `kasten` unter oder über die Stelle, immer ganz im Fenster. */
export function anlegen(kasten: HTMLElement, an: Stelle, seite: "links" | "rechts" | "mitte", abstand = 6) {
  const { width: b, height: h } = kasten.getBoundingClientRect();
  const [fb, fh] = [window.innerWidth, window.innerHeight];
  const wunsch = { links: an.links, rechts: an.rechts - b, mitte: (an.links + an.rechts - b) / 2 }[seite];
  const x = Math.max(8, Math.min(wunsch, fb - b - 8));
  const passtUnten = an.unten + abstand + h <= fh - 8;
  const passtOben = an.oben - abstand - h >= 8;
  const y = passtUnten ? an.unten + abstand : passtOben ? an.oben - abstand - h : Math.max(8, fh - h - 8);
  kasten.style.left = `${x}px`;
  kasten.style.top = `${y}px`;
}
