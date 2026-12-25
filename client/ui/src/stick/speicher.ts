import { create } from "zustand";
import { befehle } from "../bruecke/befehle";
import type { Laufwerk, Stickstand, Stickumfang } from "../bruecke/stick";
import type { Id } from "../bruecke/typen";

interface Stick {
  /** `null`: noch nicht gefragt */
  stand: Stickstand | null;
  dialog: "erstellen" | "passwort" | "beenden" | null;
  /** Läuft weiter, sobald das Passwort festgelegt ist, z. B. die Anmeldung. */
  danach: (() => void) | null;
}

export const useStick = create<Stick>(() => ({ stand: null, dialog: null, danach: null }));

export const stickHolen = async () => useStick.setState({ stand: await befehle.stick_stand().catch(() => null) });
export const stickDialog = (dialog: Stick["dialog"], danach: Stick["danach"] = null) => useStick.setState({ dialog, danach });

export const PASSWORT_MIN = 8;
export type Passwortfehler = "kurz" | "ungleich" | null;

/** Erst meckern, wenn der Spieler mit dem Feld fertig sein könnte. */
export function passwortPruefen(neu: string, wieder: string): Passwortfehler {
  if ([...neu].length < PASSWORT_MIN) return "kurz";
  return neu === wieder ? null : "ungleich";
}

export interface Rechnung {
  noetig: number;
  passt: boolean;
  /** Bleiben auf FAT32 weg. */
  zuGross: string[];
}

/** Was auf den Stick käme. Bei einem vorhandenen zählt das Programm genauer nach; deshalb gilt dort nichts als voll. */
export function rechnen(umfang: Stickumfang | undefined, laufwerk: Laufwerk | undefined, profile: Id[], spieldateien: boolean): Rechnung {
  const dabei = umfang?.profile.filter((p) => profile.includes(p.id)) ?? [];
  const noetig = (umfang?.programm ?? 0) + (spieldateien ? (umfang?.spieldateien ?? 0) : 0) + dabei.reduce((a, p) => a + p.bytes, 0);
  return {
    noetig,
    passt: !laufwerk || laufwerk.vorhanden !== null || noetig <= laufwerk.frei,
    zuGross: laufwerk?.bis_4_gb ? dabei.flatMap((p) => p.zu_gross) : [],
  };
}
