import type { Konto } from "../bruecke/typen";
import { useDaten } from "./daten";

export const aktivesKonto = (konten: Konto[] | null): Konto | null => konten?.find((k) => k.aktiv) ?? null;
export const useKonto = (): Konto | null => useDaten((s) => aktivesKonto(s.konten));

/** Läuft bei jedem anderen Konto, beim Abmelden und nach einer neuen Anmeldung. */
export function beiKontowechsel(tun: () => void) {
  const schluessel = (k: Konto | null) => (k ? `${k.id}/${k.ablauf}` : "");
  let zuletzt: string | undefined;
  useDaten.subscribe(({ konten }) => {
    if (!konten) return;
    const jetzt = schluessel(aktivesKonto(konten));
    if (zuletzt !== undefined && zuletzt !== jetzt) tun();
    zuletzt = jetzt;
  });
}
