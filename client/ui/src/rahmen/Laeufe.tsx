import { Gamepad2, ScrollText, Square, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Klappe, useKlappe } from "../bausteine/Klappe";
import { Symbolknopf } from "../bausteine/Knopf";
import { befehle } from "../bruecke/befehle";
import { fehlerMelden, useDaten } from "../speicher/daten";
import { gehen } from "../speicher/seiten";
import { fragen, stoppen } from "../speicher/start";
import { dauer, useT, wann } from "../sprache";
import { useAnsicht } from "../speicher/ansicht";

const STUNDE = 3_600_000;

/** Aktuelle Zeit, solange jemand sie braucht */
export function useJetzt(an: boolean, takt = 10_000): number {
  const [jetzt, setJetzt] = useState(() => Date.now());
  useEffect(() => {
    if (!an) return;
    const ticken = () => setJetzt(Date.now());
    const uhr = setInterval(ticken, takt);
    const sofort = setTimeout(ticken);
    return () => {
      clearInterval(uhr);
      clearTimeout(sofort);
    };
  }, [an, takt]);
  return jetzt;
}

export function Laeufe() {
  const t = useT();
  const sprache = useAnsicht((s) => s.sprache);
  const laeufe = useDaten((s) => s.laeufe);
  const profile = useDaten((s) => s.profile);
  const klappe = useKlappe();
  const jetzt = useJetzt(klappe.an !== null);
  const laufend = laeufe.filter((l) => l.laeuft);
  const abgestuerzt = laeufe.filter((l) => {
    if (l.laeuft || l.ende?.grund.art !== "absturz") return false;
    return jetzt - (l.begonnen + l.ende.dauer_sekunden * 1000) < STUNDE;
  });
  const name = (id: string) => profile?.find((p) => p.id === id)?.name ?? "Minecraft";
  const zumLog = (lauf?: string) => {
    klappe.zu();
    gehen({ seite: "logs", lauf });
  };
  const titel = laufend.length ? t.leiste.laeufeAnzahl(laufend.length) : t.leiste.laeufe;

  return (
    <>
      <button type="button" className="leistenknopf" data-laeuft={laufend.length > 0 || undefined} aria-label={titel} data-hinweis={titel} {...klappe.knopf}>
        <Gamepad2 aria-hidden />
        {laufend.length > 0 && <span className="laufzahl">{laufend.length}</span>}
      </button>
      {klappe.an && (
        <Klappe name={t.leiste.laeufe} an={klappe.an} zu={klappe.zu}>
          <div className="menue-kopf">{t.leiste.laeufe}</div>
          {!laufend.length && !abgestuerzt.length && <p className="klappe-leer">{t.leiste.keineLaeufe}</p>}
          <ul>
            {laufend.map((l) => (
              <li key={l.id} className="klappzeile">
                <button type="button" className="klappwahl" aria-label={t.dialogSeiten.logs.ansehen(name(l.profil))} data-hinweis={t.dialogSeiten.logs.ansehen(name(l.profil))} onClick={() => zumLog(l.id)}>
                  <i className="punkt" />
                  <span>
                    <b>{name(l.profil)}</b>
                    <small>{t.leiste.laeuftSeit(dauer((jetzt - l.begonnen) / 1000, sprache))}</small>
                  </span>
                </button>
                <Symbolknopf name={t.leiste.stoppen(name(l.profil))} onClick={() => void stoppen(l.id)}>
                  <Square />
                </Symbolknopf>
              </li>
            ))}
            {abgestuerzt.map((l) => (
              <li key={l.id} className="klappzeile">
                <button
                  type="button"
                  className="klappwahl"
                  aria-label={t.leiste.ansehen(name(l.profil))}
                  onClick={() => {
                    klappe.zu();
                    fragen({ art: "absturz", lauf: l });
                  }}
                >
                  <TriangleAlert className="warnzeichen" aria-hidden />
                  <span>
                    <b>{name(l.profil)}</b>
                    <small>
                      {t.leiste.abgestuerzt}, {wann(l.begonnen + (l.ende?.dauer_sekunden ?? 0) * 1000, sprache, jetzt)}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <hr />
          <button type="button" className="menuepunkt" onClick={() => zumLog()}>
            <ScrollText aria-hidden />
            <span>{t.dialogSeiten.logs.oeffnen}</span>
          </button>
          {laufend.length > 1 && (
            <button type="button" className="menuepunkt" onClick={() => void befehle.laeufe_beenden().catch(fehlerMelden)}>
              <Square aria-hidden />
              <span>{t.leiste.alleStoppen}</span>
            </button>
          )}
        </Klappe>
      )}
    </>
  );
}
