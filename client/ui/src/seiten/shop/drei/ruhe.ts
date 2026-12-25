/** Bewegt sich etwas? Nur mit Fensterfokus, sichtbar und ohne „weniger Bewegung“. */
const wenig = () => window.matchMedia("(prefers-reduced-motion: reduce)");
export const ruhig = () => wenig().matches;
export const wach = () => document.hasFocus() && !document.hidden && !ruhig();

/** Meldet jeden Wechsel; der Rückgabewert meldet ab. */
export function beiWechsel(tun: () => void): () => void {
  const m = wenig();
  window.addEventListener("focus", tun);
  window.addEventListener("blur", tun);
  document.addEventListener("visibilitychange", tun);
  m.addEventListener("change", tun);
  return () => {
    window.removeEventListener("focus", tun);
    window.removeEventListener("blur", tun);
    document.removeEventListener("visibilitychange", tun);
    m.removeEventListener("change", tun);
  };
}

/** Gemeinsamer Takt aller bewegten Karten, etwa 15 Bilder je Sekunde */
const TAKT = 66;
const mitglieder = new Set<(sekunden: number) => void>();
let uhr = 0;
let ab: (() => void) | null = null;

function stellen() {
  const soll = mitglieder.size > 0 && wach();
  if (soll && !uhr) uhr = window.setInterval(() => mitglieder.forEach((m) => m(performance.now() / 1000)), TAKT);
  if (!soll && uhr) {
    clearInterval(uhr);
    uhr = 0;
  }
}

export function mitlaufen(tun: (sekunden: number) => void): () => void {
  mitglieder.add(tun);
  ab ??= beiWechsel(stellen);
  stellen();
  return () => {
    mitglieder.delete(tun);
    stellen();
    if (!mitglieder.size) {
      ab?.();
      ab = null;
    }
  };
}
