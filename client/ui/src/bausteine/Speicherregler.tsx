import { useRef, useState } from "react";
import type { Speicher } from "../bruecke/typen";
import { useAnsicht } from "../speicher/ansicht";
import { useDaten } from "../speicher/daten";
import { useT } from "../sprache";

const GIB = 1024;

/** Regler für den Höchstwert; gespeichert wird beim Loslassen. */
export function Speicherregler({ wert, speichern }: { wert: Speicher; speichern: (s: Speicher) => unknown }) {
  const e = useT().profilSeite.einstellungen;
  const sprache = useAnsicht((s) => s.sprache);
  const gesamt = useDaten((s) => s.programm?.arbeitsspeicher) ?? 8 * GIB;
  const grenze = Math.max(GIB, Math.floor(gesamt / 512) * 512);
  const [zieht, setZieht] = useState<number | null>(null);
  const max = Math.min(zieht ?? wert.max, grenze);
  const gb = (mib: number) => `${new Intl.NumberFormat(sprache, { maximumFractionDigits: 1 }).format(mib / GIB)} GB`;
  const gesendet = useRef<number | null>(null);
  // Gibt `speichern` ein Versprechen zurück, bleibt der neue Wert so lange stehen; sonst spränge der Regler kurz zurück.
  const fertig = async () => {
    if (zieht === null || zieht === gesendet.current) return;
    gesendet.current = zieht;
    if (zieht !== wert.max) await speichern({ min: Math.min(wert.min, zieht), max: zieht });
    if (gesendet.current === zieht) gesendet.current = null;
    setZieht((z) => (z === zieht ? null : z));
  };
  const anteil = (max - 512) / (grenze - 512);
  return (
    <div className="regler">
      <div className="regler-kopf">
        <b>{gb(max)}</b>
        <small data-warnung={max > gesamt * 0.75 || undefined}>{max > gesamt * 0.75 ? e.speicherViel : max < 2 * GIB ? e.speicherWenig : e.speicherVon(gb(gesamt))}</small>
      </div>
      <input
        type="range"
        aria-label={e.speicher}
        aria-valuetext={gb(max)}
        min={512}
        max={grenze}
        step={512}
        value={max}
        ref={(r) => r?.style.setProperty("--voll", `${anteil * 100}%`)}
        onChange={(x) => setZieht(Number(x.target.value))}
        onPointerUp={() => void fertig()}
        onKeyUp={() => void fertig()}
        onBlur={() => void fertig()}
      />
    </div>
  );
}
