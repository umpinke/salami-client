import { Square, X } from "lucide-react";
import type { Profil } from "../bruecke/typen";
import { useLauf } from "../speicher/daten";
import { abbrechen, starten, stoppen, useAblauf } from "../speicher/start";
import { useAnsicht } from "../speicher/ansicht";
import { prozent, useT } from "../sprache";

/** Startet, zeigt dabei Schritt und Fortschritt (Klick bricht ab) und stoppt das laufende Spiel. */
export function Startknopf({ profil, text, gross }: { profil: Profil; text: string; gross?: boolean }) {
  const t = useT();
  const sprache = useAnsicht((s) => s.sprache);
  const vorgang = useAblauf((s) => s.vorgaenge[profil.id]);
  const lauf = useLauf(profil.id);
  const schliesst = useAblauf((s) => lauf !== undefined && s.schliessen.includes(lauf.id));
  const form = { className: "startknopf", "data-gross": gross || undefined };

  if (vorgang) {
    const { stand, art, bricht } = vorgang;
    const schritt = bricht
      ? t.spielen.wirdAbgebrochen
      : stand
        ? t.spielen.schritte[stand.schritt]
        : art === "reparatur"
          ? t.profile.repariere
          : t.spielen.startet;
    const anteil = stand?.anteil;
    return (
      <button type="button" {...form} data-zustand="startet" aria-label={`${schritt}. ${t.spielen.startAbbrechen}`} disabled={bricht} onClick={() => void abbrechen(profil.id)}>
        <span className="startknopf-schritt">
          <b>{schritt}</b>
          <small>{t.allgemein.abbrechen}</small>
        </span>
        {anteil !== undefined && <span className="startknopf-zahl">{prozent(anteil, sprache)}</span>}
        <X aria-hidden />
        <span className="startknopf-balken" data-unbestimmt={anteil === undefined || undefined}>
          <i style={anteil === undefined ? undefined : { transform: `scaleX(${anteil})` }} />
        </span>
      </button>
    );
  }
  if (lauf) {
    return (
      <button type="button" {...form} data-zustand="laeuft" aria-label={t.profile.stoppenName(profil.name)} disabled={schliesst} onClick={() => stoppen([lauf.id])}>
        {!schliesst && <Square aria-hidden />}
        {schliesst ? t.spielen.wirdBeendet : t.spielen.stoppen}
      </button>
    );
  }
  return (
    <button type="button" {...form} data-zustand="bereit" aria-label={t.profile.spielenName(profil.name)} onClick={() => void starten({ profil: profil.id })}>
      {text}
    </button>
  );
}
