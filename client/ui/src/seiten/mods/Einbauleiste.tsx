import { X } from "lucide-react";
import { Symbolknopf } from "../../bausteine/Knopf";
import { Balken } from "../../bausteine/Zustand";
import { useAnsicht } from "../../speicher/ansicht";
import { useDaten } from "../../speicher/daten";
import { prozent, useT } from "../../sprache";
import { einbauAbbrechen, useEinbau, type Einbau } from "./einbau";

function Zeile({ lauf }: { lauf: Einbau }) {
  const t = useT().modsSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const profil = useDaten((s) => s.profile?.find((p) => p.id === lauf.profil)?.name);
  const titel = lauf.waren.length === 1 ? (lauf.waren[0]?.titel ?? "") : t.mehrereInhalte(lauf.waren.length);
  const stand = lauf.bricht ? t.wirdAbgebrochen : lauf.phase === "prueft" ? t.wirdGeprueft : t.wirdGeladen;
  return (
    <div className="einbauleiste-zeile">
      <b>{profil ? t.nachProfil(titel, profil) : titel}</b>
      <span>{stand}</span>
      <Balken name={titel} anteil={lauf.anteil} />
      <small>{lauf.anteil !== undefined && prozent(lauf.anteil, sprache)}</small>
      <Symbolknopf name={t.abbrechenName(titel)} disabled={lauf.bricht} onClick={() => einbauAbbrechen(lauf.vorgang)}>
        <X />
      </Symbolknopf>
    </div>
  );
}

/** Was gerade lädt, unten auf der Seite; auch wenn der Treffer selbst längst weggerollt ist */
export function Einbauleiste() {
  const laeufe = useEinbau((s) => s.laeufe);
  if (!laeufe.length) return null;
  return (
    <div className="einbauleiste">
      {laeufe.slice(0, 3).map((l) => (
        <Zeile key={l.vorgang} lauf={l} />
      ))}
    </div>
  );
}
