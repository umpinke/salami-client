import { Check, Download } from "lucide-react";
import { memo } from "react";
import type { Bereich, Kurzinfo } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { useGewaehltes } from "../../speicher/daten";
import { useT } from "../../sprache";
import { LADER } from "../gemeinsam";
import { useInstalliert } from "./bestand";
import { Einbauknopf, Merkknopf } from "./Einbauknopf";
import { detailZeigen, kategoriename, kurzzahl } from "./gemeinsam";
import { Kachel } from "./Kachel";

interface TrefferProps {
  info: Kurzinfo;
  art: Bereich;
  profil?: string;
  nr: number;
  gesamt: number;
}

export const Treffer = memo(function Treffer({ info, art, profil, nr, gesamt }: TrefferProps) {
  const t = useT();
  const m = t.modsSeite;
  const sprache = useAnsicht((s) => s.sprache);
  // Ohne Zielprofil: Steckt es schon in dem Profil, das man gerade spielt?
  const gewaehlt = useGewaehltes();
  const da = useInstalliert(profil || art === "modpack" ? undefined : gewaehlt?.id, info);
  const zeigen = () => detailZeigen(info, art, profil);
  return (
    <li className="modzeile" aria-setsize={gesamt} aria-posinset={nr} onClick={zeigen}>
      <Kachel titel={info.titel} bild={info.bild} />
      <div className="modzeile-text">
        <div className="modzeile-kopf">
          <button
            type="button"
            data-name
            title={info.titel}
            onClick={(e) => {
              e.stopPropagation();
              zeigen();
            }}
          >
            {info.titel}
          </button>
          {info.autor && <span>{info.autor}</span>}
        </div>
        <p>{info.beschreibung}</p>
        <div className="modfakten">
          <span aria-label={m.downloads(kurzzahl(info.downloads, sprache))}>
            <Download aria-hidden />
            {kurzzahl(info.downloads, sprache)}
          </span>
          {da && gewaehlt && (
            <span data-da>
              <Check aria-hidden />
              {m.installiertIn(gewaehlt.name)}
            </span>
          )}
          {(art === "mod" || art === "modpack") && info.lader.map((l) => <span key={l}>{LADER[l]}</span>)}
          {info.kategorien.slice(0, 3).map((k) => (
            <span key={k}>{kategoriename(k, t)}</span>
          ))}
        </div>
      </div>
      <div className="modzeile-knoepfe" onClick={(e) => e.stopPropagation()}>
        {art !== "modpack" && <Merkknopf info={info} art={art} />}
        <Einbauknopf info={info} art={art} profil={profil} />
      </div>
    </li>
  );
});
