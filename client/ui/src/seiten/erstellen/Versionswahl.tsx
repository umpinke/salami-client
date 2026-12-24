import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Suche } from "../../bausteine/Feld";
import { Schalterzeile } from "../../bausteine/Schalter";
import { befehle } from "../../bruecke/befehle";
import type { Lader, Versionsliste } from "../../bruecke/typen";
import { alsFehler } from "../../speicher/daten";
import { useT } from "../../sprache";

export const REIHE: Lader[] = ["fabric", "vanilla", "neoforge", "forge", "quilt"];

export function Versionswahl({ liste, wert, aendern }: { liste: Versionsliste; wert: string; aendern: (v: string) => void }) {
  const t = useT().neu;
  const [suche, setSuche] = useState("");
  const [vorab, setVorab] = useState(() => liste.versions.some((v) => v.id === wert && v.type !== "release"));
  const kasten = useRef<HTMLDivElement>(null);
  const treffer = useMemo(
    () => liste.versions.filter((v) => (vorab || v.type === "release") && v.id.toLowerCase().includes(suche.trim().toLowerCase())),
    [liste, suche, vorab],
  );
  // eslint-disable-next-line react-hooks/incompatible-library -- der Rechner lebt nur in diesem Bauteil
  const zeilen = useVirtualizer({ count: treffer.length, getScrollElement: () => kasten.current, estimateSize: () => 36, overscan: 6, initialOffset: () => Math.max(0, (treffer.findIndex((v) => v.id === wert) - 2) * 36) });
  const wandern = (e: React.KeyboardEvent) => {
    const schritt = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!schritt) return;
    e.preventDefault();
    const stelle = Math.max(0, Math.min(treffer.length - 1, treffer.findIndex((v) => v.id === wert) + schritt));
    const neu = treffer[stelle];
    if (!neu) return;
    aendern(neu.id);
    zeilen.scrollToIndex(stelle);
  };
  return (
    <div className="feld">
      <span className="feld-name" id="versionswahl">
        {t.version}
      </span>
      <Suche name={t.versionSuchen} wert={suche} aendern={setSuche} />
      <div
        ref={kasten}
        className="versionswahl"
        role="listbox"
        tabIndex={0}
        aria-labelledby="versionswahl"
        aria-activedescendant={treffer.some((v) => v.id === wert) ? `v-${wert}` : undefined}
        onKeyDown={wandern}
      >
        {!treffer.length && <p>{t.keine}</p>}
        <div style={{ height: zeilen.getTotalSize(), position: "relative" }}>
          {zeilen.getVirtualItems().map((z) => {
            const v = treffer[z.index];
            if (!v) return null;
            return (
              <div key={v.id} id={`v-${v.id}`} role="option" aria-selected={v.id === wert} style={{ transform: `translateY(${z.start}px)` }} onClick={() => aendern(v.id)}>
                {v.id}
                {v.id === liste.latest.release && <small>{t.neueste}</small>}
              </div>
            );
          })}
        </div>
      </div>
      <Schalterzeile name={t.snapshots} an={vorab} aendern={setVorab} />
    </div>
  );
}

/** Lader, die es für die gewählte Version nicht gibt; je Version einmal gefragt */
export function useGesperrteLader(version: string): Lader[] {
  const [fehlt, setFehlt] = useState<Record<string, Lader[]>>({});
  useEffect(() => {
    if (!version || fehlt[version]) return;
    let da = true;
    const uhr = setTimeout(async () => {
      const pruefen = REIHE.filter((l) => l !== "vanilla").map(async (l) => {
        try {
          const gibt = await befehle.lader_versionen({ lader: l, minecraft: version });
          return gibt.length ? null : l;
        } catch (f) {
          // Nur ein klares Nein sperrt; ohne Netz bleibt alles wählbar.
          return alsFehler(f).code === "lader_fehlt" ? l : null;
        }
      });
      const weg = (await Promise.all(pruefen)).filter((l) => l !== null);
      if (da) setFehlt((s) => ({ ...s, [version]: weg }));
    }, 200);
    return () => {
      da = false;
      clearTimeout(uhr);
    };
  }, [version, fehlt]);
  return fehlt[version] ?? [];
}
