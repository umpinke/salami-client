import { Check, ChevronDown, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Rueckfrage } from "../bausteine/Dialog";
import { Klappe, useKlappe } from "../bausteine/Klappe";
import { Symbolknopf } from "../bausteine/Knopf";
import { befehle } from "../bruecke/befehle";
import type { Konto } from "../bruecke/typen";
import { fehlerMelden, kontenLaden, useDaten } from "../speicher/daten";
import { melden } from "../speicher/meldungen";
import { fragen } from "../speicher/start";
import { useT } from "../sprache";

const Kopf = ({ name }: { name: string }) => (
  <span className="kontokopf" aria-hidden>
    {name.slice(0, 1).toUpperCase()}
  </span>
);

export function Konten() {
  const t = useT();
  const konten = useDaten((s) => s.konten);
  const klappe = useKlappe();
  const [weg, setWeg] = useState<Konto | null>(null);
  const [laedt, setLaedt] = useState(false);
  const aktives = konten?.find((k) => k.aktiv);

  if (!konten) return null;
  if (!konten.length) {
    return (
      <button type="button" className="leistenknopf anmeldeknopf" onClick={() => fragen({ art: "anmelden", grund: "wunsch" })}>
        {t.konto.anmelden}
      </button>
    );
  }

  const wechseln = async (k: Konto) => {
    klappe.zu();
    if (k.neuanmeldung_noetig) return fragen({ art: "anmelden", grund: "abgelaufen", name: k.name });
    if (k.aktiv) return;
    try {
      await befehle.konto_aktiv_setzen({ konto: k.id });
      await kontenLaden();
      melden("gut", t.konto.gewechselt(k.name));
    } catch (f) {
      fehlerMelden(f);
    }
  };
  const entfernen = async (k: Konto) => {
    setLaedt(true);
    try {
      await befehle.konto_entfernen({ konto: k.id });
      await kontenLaden();
    } catch (f) {
      fehlerMelden(f);
    }
    setLaedt(false);
    setWeg(null);
  };

  return (
    <>
      <button type="button" className="leistenknopf kontoknopf" aria-label={`${t.konto.konten}: ${aktives?.name ?? ""}`} {...klappe.knopf}>
        <Kopf name={aktives?.name ?? "?"} />
        <span>{aktives?.name}</span>
        {aktives?.neuanmeldung_noetig && <i className="punkt" data-art="warnung" />}
        <ChevronDown aria-hidden />
      </button>
      {klappe.an && (
        <Klappe name={t.konto.konten} an={klappe.an} zu={klappe.zu}>
          <div className="menue-kopf">{t.konto.konten}</div>
          <ul>
            {konten.map((k) => (
              <li key={k.id} className="klappzeile">
                <button type="button" className="klappwahl" aria-current={k.aktiv || undefined} onClick={() => void wechseln(k)}>
                  <Kopf name={k.name} />
                  <span>
                    <b>{k.name}</b>
                    {k.neuanmeldung_noetig && <small data-art="warnung">{t.konto.abgelaufen}</small>}
                  </span>
                  {k.aktiv && !k.neuanmeldung_noetig && <Check className="menue-haken" aria-label={t.konto.aktiv} />}
                </button>
                <Symbolknopf name={t.konto.entfernen(k.name)} onClick={() => setWeg(k)}>
                  <Trash2 />
                </Symbolknopf>
              </li>
            ))}
          </ul>
          <hr />
          <button
            type="button"
            className="menuepunkt"
            onClick={() => {
              klappe.zu();
              fragen({ art: "anmelden", grund: "wunsch" });
            }}
          >
            <Plus aria-hidden />
            <span>{t.konto.hinzufuegen}</span>
          </button>
        </Klappe>
      )}
      {weg && (
        <Rueckfrage titel={t.konto.entfernenFrage} ja={t.konto.entfernenJa} gefahr laedt={laedt} bestaetigen={() => void entfernen(weg)} zu={() => setWeg(null)}>
          <p>{t.konto.entfernenText(weg.name)}</p>
        </Rueckfrage>
      )}
    </>
  );
}
