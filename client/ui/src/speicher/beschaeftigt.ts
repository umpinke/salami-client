/**
 * Sagt dem Programm, wenn ein Neustart fürs Update dem Spieler gerade etwas wegnähme: Ungespeichertes, ein Stick, der
 * geschrieben wird, ein Anruf. Die Meldung wiederholt sich, damit das Programm eine hängende Oberfläche erkennt.
 */
import { useEffect } from "react";
import { create } from "zustand";
import { imAnruf, useAnruf } from "../anruf/speicher";
import { befehle } from "../bruecke/befehle";
import type { Beschaeftigt } from "../bruecke/neues";

const WIEDERHOLEN = 20_000;
/** Der wichtigste Grund zuerst; nur einer steht im Update-Fenster. */
const REIHE: Beschaeftigt[] = ["anruf", "stick", "cape", "schnitt"];

const useGruende = create<Partial<Record<Beschaeftigt, number>>>(() => ({}));
const grundAus = (g: Partial<Record<Beschaeftigt, number>>) => REIHE.find((r) => (g[r] ?? 0) > 0) ?? null;
export const useGrund = () => useGruende(grundAus);

/** Ab jetzt beschäftigt; der Rückgabewert gibt wieder frei. */
export function beschaeftigen(grund: Beschaeftigt) {
  const um = (n: number) => useGruende.setState((s) => ({ [grund]: (s[grund] ?? 0) + n }));
  um(1);
  let frei = false;
  return () => {
    if (!frei) um(-1);
    frei = true;
  };
}

export function useBeschaeftigt(grund: Beschaeftigt, an: boolean) {
  useEffect(() => (an ? beschaeftigen(grund) : undefined), [grund, an]);
}

export function beschaeftigtVerbinden() {
  let uhr: ReturnType<typeof setInterval> | undefined;
  let gemeldet: Beschaeftigt | null = null;
  const senden = (grund: Beschaeftigt | null) => void befehle.beschaeftigt_melden({ grund }).catch(() => {});
  useGruende.subscribe((s) => {
    const grund = grundAus(s);
    if (grund === gemeldet) return;
    gemeldet = grund;
    clearInterval(uhr);
    senden(grund);
    if (grund) uhr = setInterval(() => senden(grund), WIEDERHOLEN);
  });
  let auf: (() => void) | null = null;
  useAnruf.subscribe(({ anruf }) => {
    // Klingeln zählt mit, in beide Richtungen.
    if (imAnruf(anruf)) auf ??= beschaeftigen("anruf");
    else {
      auf?.();
      auf = null;
    }
  });
}
