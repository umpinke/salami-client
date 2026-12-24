import { ChevronDown } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Knopf } from "../../bausteine/Knopf";
import { Auswahl } from "../../bausteine/Menue";
import { Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import type { Bereich, Fehler, Kurzinfo, Lader, Profil, Version } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { alsFehler } from "../../speicher/daten";
import { versionVergleichen } from "../../speicher/liste";
import { useT } from "../../sprache";
import { LADER } from "../gemeinsam";
import { useInstalliert } from "./bestand";
import { einbauen, packHolen, useEinbauVon } from "./einbau";
import { alsWare, dateigroesse, datum, passendeLader, useMinecraftVersionen, versionsbereiche } from "./gemeinsam";
import { Fremdtext } from "./Fremdtext";

const STUECK = 30;

function Aenderungen({ version }: { version: Version }) {
  const t = useT().modsSeite;
  const [text, setText] = useState<string | Fehler | null>(null);
  useEffect(() => {
    let da = true;
    befehle.plattform_aenderungen({ plattform: version.plattform, version: version.id }).then(
      (x) => da && setText(x),
      (f) => da && setText(alsFehler(f)),
    );
    return () => {
      da = false;
    };
  }, [version]);
  if (text === null) return <p className="leise">{t.detailLaedt}</p>;
  if (typeof text !== "string") return <p role="alert">{text.titel}</p>;
  return text.trim() ? <Fremdtext text={text} istHtml={version.plattform === "curse_forge"} /> : <p className="leise">{t.aenderungenKeine}</p>;
}

function Zeile({ version: v, info, art, profil, alle }: { version: Version; info: Kurzinfo; art: Bereich; profil?: Profil; alle: string[] }) {
  const t = useT().modsSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const [offen, setOffen] = useState(false);
  const id = useId();
  const da = useInstalliert(profil?.id, info) === v.id;
  const beschaeftigt = useEinbauVon(info) !== undefined;
  const bereiche = versionsbereiche(v.minecraft, alle);
  const gesperrt = v.datei.url === null;
  return (
    <li className="modversion">
      <div className="modversion-zeile">
        <button type="button" className="modversion-auf" aria-expanded={offen} aria-controls={id} aria-label={t.aenderungenZeigen(v.nummer)} onClick={() => setOffen(!offen)}>
          <ChevronDown aria-hidden />
          <span>
            <b title={v.name}>
              {v.nummer}
              {v.reife !== "fertig" && <i data-reife={v.reife}>{t.reife[v.reife]}</i>}
            </b>
            <small className="modfakten">
              <span title={v.minecraft.join(", ")}>{bereiche.slice(0, 3).join(", ")}</span>
              {(art === "mod" || art === "modpack") && v.lader.map((l) => <span key={l}>{LADER[l]}</span>)}
              {gesperrt && <span data-einwand>{t.nurWebseite}</span>}
            </small>
          </span>
        </button>
        <span className="modversion-datum">
          {datum(v.veroeffentlicht, sprache)}
          {v.datei.groesse !== null && <small>{dateigroesse(v.datei.groesse, sprache)}</small>}
        </span>
        {da ? (
          <span className="modda">{t.installiert}</span>
        ) : (
          <Knopf
            aria-label={t.versionInstallieren(v.nummer)}
            disabled={beschaeftigt}
            onClick={() => (art === "modpack" ? void packHolen(info, v) : einbauen({ waren: [alsWare(info, art)], version: v }, profil?.id))}
          >
            {t.installieren}
          </Knopf>
        )}
      </div>
      <div id={id} className="modversion-text" hidden={!offen}>
        {offen && <Aenderungen version={v} />}
      </div>
    </li>
  );
}

interface VersionenProps {
  versionen: Version[] | null;
  fehler: Fehler | null;
  nochmal: () => void;
  info: Kurzinfo;
  art: Bereich;
  profil?: Profil;
}

export function Versionen({ versionen, fehler, nochmal, info, art, profil }: VersionenProps) {
  const t = useT();
  const m = t.modsSeite;
  const alle = useMinecraftVersionen();
  const [minecraft, setMinecraft] = useState<string | null>(profil?.game_version ?? null);
  const [lader, setLader] = useState<Lader | null>(null);
  const [zeigt, setZeigt] = useState(STUECK);
  if (fehler) {
    return <Zustand fehler titel={m.versionenFehler} text={`${fehler.titel} ${fehler.text}`.trim()} knoepfe={<Knopf onClick={nochmal}>{t.allgemein.nochmal}</Knopf>} />;
  }
  if (!versionen) return <Zustand laedt titel={m.detailLaedt} />;

  const mitLader = art === "mod" || art === "modpack";
  const fertig = [...new Set(versionen.flatMap((v) => v.minecraft))].filter((v) => /^\d+(\.\d+)+$/.test(v)).sort((a, b) => versionVergleichen(b, a));
  const laderliste = mitLader ? [...new Set(versionen.flatMap((v) => v.lader))] : [];
  const mc = minecraft && fertig.includes(minecraft) ? minecraft : null;
  const imProfil = profil && mitLader ? passendeLader(profil.loader) : null;
  const passt = versionen.filter(
    (v) => (!mc || v.minecraft.includes(mc)) && (!lader || v.lader.includes(lader)) && (!imProfil || lader !== null || mc === null || v.lader.some((l) => imProfil.includes(l))),
  );
  return (
    <div className="modversionen">
      <div className="modversionen-filter">
        <Auswahl
          name={m.minecraft}
          text={mc ?? m.versionenAlle}
          punkte={[
            { id: "", text: m.versionenAlle, gewaehlt: !mc, tun: () => setMinecraft(null) },
            ...fertig.map((v, i) => ({ id: v, text: v, abgesetzt: i === 0, gewaehlt: v === mc, tun: () => setMinecraft(v) })),
          ]}
        />
        {laderliste.length > 1 && (
          <Auswahl
            name={m.loader}
            text={lader ? LADER[lader] : m.versionenAlleLoader}
            punkte={[
              { id: "", text: m.versionenAlleLoader, gewaehlt: !lader, tun: () => setLader(null) },
              ...laderliste.map((l, i) => ({ id: l, text: LADER[l], abgesetzt: i === 0, gewaehlt: l === lader, tun: () => setLader(l) })),
            ]}
          />
        )}
      </div>
      {passt.length ? (
        <ul>
          {passt.slice(0, zeigt).map((v) => (
            <Zeile key={v.id} version={v} info={info} art={art} profil={profil} alle={alle} />
          ))}
        </ul>
      ) : (
        <p className="leise">{m.versionenKeine}</p>
      )}
      {passt.length > zeigt && <Knopf onClick={() => setZeigt(zeigt + STUECK)}>{m.versionenMehr}</Knopf>}
    </div>
  );
}
