import { useState } from "react";
import { Dialog } from "../../bausteine/Dialog";
import { Knopf } from "../../bausteine/Knopf";
import { Balken } from "../../bausteine/Zustand";
import type { Quest } from "../../bruecke/dienste";
import { useJetzt } from "../../rahmen/Laeufe";
import { useAnsicht } from "../../speicher/ansicht";
import { gehen } from "../../speicher/seiten";
import { useT } from "../../sprache";
import { anteil, belohnungen, fortschritt, frist, questname, questtext, sonderquest } from "./gemeinsam";
import { abholen, useQuests } from "./speicher";
import { Torte } from "./Torte";

function Einzelheiten({ q, zu }: { q: Quest; zu: () => void }) {
  const t = useT();
  const x = t.gemein.quests;
  const sprache = useAnsicht((s) => s.sprache);
  const holt = useQuests((s) => s.holt.includes(q.id));
  const tag = (zeit: number) => new Intl.DateTimeFormat(sprache, { day: "numeric", month: "long" }).format(zeit);
  const bereit = q.geschafft && !q.abgeholt;
  return (
    <Dialog
      titel={questname(q, t, sprache)}
      zu={zu}
      fuss={
        <>
          <Knopf
            onClick={() => {
              zu();
              gehen("quests");
            }}
          >
            {x.zuDenQuests}
          </Knopf>
          <Knopf stufe="haupt" data-fokus laedt={holt} onClick={() => (bereit ? void abholen(q.id).then(zu) : zu())}>
            {bereit ? x.abholen : t.allgemein.schliessen}
          </Knopf>
        </>
      }
    >
      <div className="sonderquest">
        <Torte anteil={anteil(q)} saat={q.id} />
        <div>
          <p>{questtext(q, t, sprache)}</p>
          <b>{fortschritt(q, t, sprache)}</b>
          {q.beginn && q.ende && <small>{x.zeitraum(tag(q.beginn), tag(q.ende - 1))}</small>}
          <h3>{x.dasGibtEs}</h3>
          <ul>
            {belohnungen(q, t).map((b) => (
              <li key={b}>{b}</li>
            ))}
            <li>{x.punkte(q.belohnung.punkte)}</li>
          </ul>
          <small>
            {x.soGehts} {q.abholbar_bis && x.abholenTag(tag(q.abholbar_bis - 1))}
          </small>
        </div>
      </div>
    </Dialog>
  );
}

/** Rechts unten auf „Spielen“: wie viele online sind und die Quest, die gerade läuft */
export function Startecke() {
  const t = useT();
  const x = t.gemein.quests;
  const sprache = useAnsicht((s) => s.sprache);
  const online = useQuests((s) => s.online);
  const stand = useQuests((s) => s.stand);
  const jetzt = useJetzt(true);
  const [offen, setOffen] = useState(false);
  const q = stand?.lage === "an" ? sonderquest(stand.quests.liste, jetzt) : null;
  if (!q && online === null) return null;
  const name = q && questname(q, t, sprache);
  return (
    <div className="startecke">
      <div className="fuss-kopf">
        {name && <h2>{name}</h2>}
        {online !== null && (
          <span className="onlinezahl">
            <span className="statuspunkt" data-status="game" aria-hidden />
            {x.online(online.toLocaleString(sprache))}
          </span>
        )}
      </div>
      {q && name && (
        <button type="button" className="startquest" aria-label={`${x.details(name)}: ${fortschritt(q, t, sprache)}`} onClick={() => setOffen(true)}>
          <Torte anteil={anteil(q)} saat={q.id} />
          <span>
            <b>{fortschritt(q, t, sprache)}</b>
            <Balken name={x.fortschritt(name)} anteil={anteil(q)} />
            <small>{q.geschafft ? x.abholen : (frist(q, t, sprache, jetzt) ?? x.ohneEnde)}</small>
          </span>
        </button>
      )}
      {offen && q && <Einzelheiten q={q} zu={() => setOffen(false)} />}
    </div>
  );
}
