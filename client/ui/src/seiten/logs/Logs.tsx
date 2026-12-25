import { ExternalLink, Square } from "lucide-react";
import { useMemo } from "react";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Zustand } from "../../bausteine/Zustand";
import type { Laufansicht } from "../../bruecke/typen";
import { useJetzt } from "../../rahmen/Laeufe";
import { MiniScheibe } from "../../scheibe/MiniScheibe";
import { useAnsicht } from "../../speicher/ansicht";
import { useDaten } from "../../speicher/daten";
import { gehen, useOrt } from "../../speicher/seiten";
import { stoppen } from "../../speicher/start";
import { dauer, useT, wann } from "../../sprache";
import { Profilbild } from "../profil/Profilbild";
import { Logansicht } from "./Logansicht";
import { quelleVomLauf } from "./quellen";

export default function Logs() {
  const t = useT();
  const tl = t.dialogSeiten.logs;
  const ort = useOrt();
  const laeufe = useDaten((s) => s.laeufe);
  const wunsch = ort.seite === "logs" ? ort.lauf : undefined;
  const laufend = laeufe.filter((l) => l.laeuft);
  const beendet = laeufe.filter((l) => !l.laeuft);
  const lauf = laeufe.find((l) => l.id === wunsch) ?? laufend[0] ?? beendet[0];

  return (
    <div className="logseite">
      <header className="flachband auf-band">
        <h1>{tl.titel}</h1>
      </header>
      {lauf ? (
        <div className="logseite-inhalt">
          <nav className="logliste" aria-label={tl.spiele}>
            <Gruppe titel={tl.laufend} laeufe={laufend} gewaehlt={lauf.id} />
            <Gruppe titel={tl.beendet} laeufe={beendet} gewaehlt={lauf.id} />
          </nav>
          <Laufprotokoll key={lauf.id} lauf={lauf} stelle={ort.seite === "logs" ? ort.stelle : undefined} />
        </div>
      ) : (
        <Zustand titel={tl.keinSpiel} text={tl.keinSpielText} knoepfe={<Knopf onClick={() => gehen("spielen")}>{tl.zumSpielen}</Knopf>} />
      )}
    </div>
  );
}

function Laufprotokoll({ lauf, stelle }: { lauf: Laufansicht; stelle?: string }) {
  const { id, laeuft } = lauf;
  const quelle = useMemo(() => quelleVomLauf({ id, laeuft }), [id, laeuft]);
  return <Logansicht quelle={quelle} haupt start={lauf.ende?.grund.art === "absturz" ? { text: stelle } : undefined} />;
}

function Gruppe({ titel, laeufe, gewaehlt }: { titel: string; laeufe: Laufansicht[]; gewaehlt: string }) {
  const t = useT();
  const sprache = useAnsicht((s) => s.sprache);
  const profile = useDaten((s) => s.profile);
  const jetzt = useJetzt(true);
  if (!laeufe.length) return null;
  return (
    <>
      <h2>{titel}</h2>
      <ul>
        {laeufe.map((l) => {
          const profil = profile?.find((p) => p.id === l.profil);
          const name = profil?.name ?? "Minecraft";
          const ende = l.begonnen + (l.ende?.dauer_sekunden ?? 0) * 1000;
          const absturz = l.ende?.grund.art === "absturz";
          return (
            <li key={l.id} data-gewaehlt={l.id === gewaehlt || undefined}>
              <button type="button" className="logliste-wahl" aria-current={l.id === gewaehlt || undefined} onClick={() => gehen({ seite: "logs", lauf: l.id })}>
                {profil ? <Profilbild profil={profil} /> : <MiniScheibe saat={l.profil} />}
                <span>
                  <b>{name}</b>
                  <small data-art={l.laeuft ? "laeuft" : absturz ? "absturz" : undefined}>
                    {l.laeuft ? dauer((jetzt - l.begonnen) / 1000, sprache) : `${absturz ? `${t.leiste.abgestuerzt}, ` : ""}${wann(ende, sprache, jetzt)}`}
                  </small>
                </span>
              </button>
              {l.laeuft && (
                <Symbolknopf name={t.leiste.stoppen(name)} onClick={() => stoppen([l.id])}>
                  <Square />
                </Symbolknopf>
              )}
              {profil && (
                <Symbolknopf name={t.dialogSeiten.logs.profilOeffnen(name)} onClick={() => gehen({ seite: "profil", profil: profil.id })}>
                  <ExternalLink />
                </Symbolknopf>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
