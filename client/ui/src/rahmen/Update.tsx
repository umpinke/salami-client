import { ArrowDownToLine, CircleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Fehlerkasten } from "../anmeldung/Anmeldestand";
import { Dialog } from "../bausteine/Dialog";
import { Knopf } from "../bausteine/Knopf";
import { Balken } from "../bausteine/Zustand";
import type { Neuigkeiten, Updatestand } from "../bruecke/neues";
import { Fremdtext } from "../seiten/mods/Fremdtext";
import { useAnsicht } from "../speicher/ansicht";
import { useGrund } from "../speicher/beschaeftigt";
import { oeffnen, useFenster } from "../speicher/fenster";
import { melden } from "../speicher/meldungen";
import { gibtEtwas, neuigkeitenGesehen, updateInstallieren, useNeues } from "../speicher/neues";
import { prozent, useT } from "../sprache";

const geladen = (u: { bytes: number; bytes_gesamt: number | null }) => (u.bytes_gesamt ? Math.min(1, u.bytes / u.bytes_gesamt) : undefined);

/** Steht nur in der Leiste, wenn es wirklich ein Update gibt. */
export function Updateknopf() {
  const t = useT().gemein.update;
  const sprache = useAnsicht((s) => s.sprache);
  const u = useNeues((s) => s.update);
  if (!gibtEtwas(u)) return null;
  const anteil = u.art === "laedt" ? geladen(u) : undefined;
  const name = u.art === "fehler" ? t.fehlerKnopf : u.art === "laedt" ? t.laedtTitel(u.version) : t.knopfName(u.version ?? "");
  return (
    <button type="button" className="updateknopf" data-art={u.art} aria-haspopup="dialog" aria-label={name} data-hinweis={name} onClick={() => oeffnen({ update: true })}>
      {u.art === "fehler" ? <CircleAlert aria-hidden /> : <ArrowDownToLine aria-hidden />}
      {/* Wird es eng, bleibt nur die Zahl. */}
      <span data-lang>{u.art === "laedt" && anteil === undefined ? t.laedtOhne : t.knopf}</span>
      {anteil !== undefined && <span className="updateprozent">{prozent(anteil, sprache)}</span>}
    </button>
  );
}

function Halt({ grund }: { grund: NonNullable<Extract<Updatestand, { art: "bereit" }>["haelt_auf"]> }) {
  const t = useT().gemein.update;
  return (
    <p className="updatehalt" role="status">
      <CircleAlert aria-hidden />
      {t[grund]}
    </p>
  );
}

function Fenster() {
  const { gemein, allgemein } = useT();
  const t = gemein.update;
  const u = useNeues((s) => s.update);
  // Zwischen Einbau und Neustart weiß nur die Oberfläche, worauf noch gewartet wird.
  const grund = useGrund();
  const zu = () => oeffnen({ update: false });
  const da = gibtEtwas(u);
  useEffect(() => {
    if (!da) oeffnen({ update: false });
  }, [da]);
  if (!gibtEtwas(u)) return null;
  const haelt = u.art === "bereit" ? u.haelt_auf : null;
  const fuss = (
    <>
      <Knopf onClick={zu}>{allgemein.schliessen}</Knopf>
      {(u.art === "bereit" || u.art === "fehler") && (
        <Knopf stufe="haupt" disabled={haelt !== null} data-fokus onClick={() => void updateInstallieren()}>
          {u.art === "fehler" ? allgemein.nochmal : u.geladen ? t.neustart : t.jetzt}
        </Knopf>
      )}
    </>
  );
  return (
    <Dialog titel={t.titel(u.version ?? "")} zu={zu} fuss={fuss}>
      <div className="updatefenster">
        {u.art === "bereit" && (
          <>
            {u.kanal !== "normal" && <p className="warnzeichen">{t.kanal[u.kanal]}</p>}
            <p>{u.geladen ? t.geladen : t.bereit}</p>
            {haelt && (
              <Halt grund={haelt} />
            )}
            {u.neuigkeiten.trim() && (
              <section>
                {/* Meist bringt der Text eine eigene Überschrift mit. */}
                {!u.neuigkeiten.trimStart().startsWith("#") && <h3>{t.neu}</h3>}
                <Fremdtext text={u.neuigkeiten} istHtml={false} />
              </section>
            )}
          </>
        )}
        {u.art === "laedt" && (
          <>
            <p>{t.ladetext}</p>
            <Balken name={t.laedtTitel(u.version)} anteil={geladen(u)} />
          </>
        )}
        {u.art === "installiert" && (
          <>
            <p role="status">{grund ? t.wartetNeustart : t.installiert}</p>
            {grund ? <Halt grund={grund} /> : <Balken name={t.installiert} />}
          </>
        )}
        {u.art === "fehler" && <Fehlerkasten fehler={u.fehler} />}
      </div>
    </Dialog>
  );
}

/** Das Fenster zum Update und nach dem Neustart ein Hinweis, was neu ist */
export function Updates() {
  const t = useT();
  const offen = useFenster((s) => s.update);
  const neu = useNeues((s) => s.neuigkeiten);
  const [zeigen, setZeigen] = useState<Neuigkeiten | null>(null);
  const { aktualisiert, ansehen, neuInVersion } = t.gemein.update;
  useEffect(() => {
    if (!neu) return;
    melden("gut", aktualisiert(neu.version), undefined, neu.text.trim() ? { text: ansehen, tun: () => setZeigen(neu) } : undefined);
    neuigkeitenGesehen();
  }, [neu, aktualisiert, ansehen]);
  return (
    <>
      {offen && <Fenster />}
      {zeigen && (
        <Dialog
          titel={neuInVersion(zeigen.version)}
          zu={() => setZeigen(null)}
          fuss={
            <Knopf stufe="haupt" data-fokus onClick={() => setZeigen(null)}>
              {t.allgemein.schliessen}
            </Knopf>
          }
        >
          <Fremdtext text={zeigen.text} istHtml={false} />
        </Dialog>
      )}
    </>
  );
}
