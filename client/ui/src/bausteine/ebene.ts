import { useSyncExternalStore } from "react";
import { befehle } from "../bruecke/befehle";

/** Oberster offener Dialog, sonst die Seite: Nur dort sind Menüs sichtbar und bedienbar. */
export function obersteEbene(): HTMLElement {
  const offen = document.querySelectorAll<HTMLElement>("dialog[open]");
  return offen[offen.length - 1] ?? document.body;
}

const hoerer = new Set<() => void>();
const mithoeren = (neu: () => void) => {
  hoerer.add(neu);
  return () => void hoerer.delete(neu);
};
export const useObersteEbene = () => useSyncExternalStore(mithoeren, obersteEbene);

/** Öffnet einen Dialog; der Rückgabewert schließt ihn und gibt den Fokus zurück. */
export function modalOeffnen(d: HTMLDialogElement, start: HTMLElement = d) {
  const vorher = document.activeElement as HTMLElement | null;
  if (!d.open) d.showModal();
  start.focus();
  hoerer.forEach((h) => h());
  return () => {
    d.close();
    hoerer.forEach((h) => h());
    if (vorher?.isConnected) vorher.focus();
  };
}

/**
 * Neben einem offenen Dialog ist die Titelleiste zu sehen, nimmt aber keine Klicks an. Fensterknöpfe und Verschieben
 * sollen trotzdem gehen, ohne den Dialog zu schließen. Sagt, ob der Klick dafür gedacht war.
 */
export function anTitelleiste({ clientX: x, clientY: y, button }: { clientX: number; clientY: number; button: number }): boolean {
  const trifft = (e: Element) => {
    const r = e.getBoundingClientRect();
    return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
  };
  const leiste = document.querySelector(".leiste");
  if (button !== 0 || !leiste || !trifft(leiste)) return false;
  const knopf = [...leiste.querySelectorAll<HTMLElement>("button, a")].find(trifft);
  if (!knopf) void befehle.fenster_ziehen().catch(() => {});
  else if (knopf.closest(".fensterknoepfe")) knopf.click();
  else return false;
  return true;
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
