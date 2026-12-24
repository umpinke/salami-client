import { useState } from "react";
import { bildVomProfil } from "../../bruecke/befehle";
import type { Profil } from "../../bruecke/typen";
import { MiniScheibe } from "../../scheibe/MiniScheibe";

/** Andere Zahl bei anderem Bild, sonst zeigt das Fenster das alte weiter. */
function fassung(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) >>> 0;
  return h;
}

/** Eigenes Bild des Profils, sonst seine Scheibe */
export function Profilbild({ profil }: { profil: Profil }) {
  const quelle = profil.banner ? JSON.stringify(profil.banner.source).slice(0, 400) : null;
  const [kaputt, setKaputt] = useState<string | null>(null);
  if (!quelle || kaputt === quelle) return <MiniScheibe saat={profil.id} />;
  return <img className="minischeibe profilbild" src={bildVomProfil(profil.id, "banner", fassung(quelle))} alt="" draggable={false} onError={() => setKaputt(quelle)} />;
}
