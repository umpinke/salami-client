import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Rueckfrage } from "../../bausteine/Dialog";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { befehle } from "../../bruecke/befehle";
import type { Konto } from "../../bruecke/typen";
import { fehlerMelden, kontenLaden, useDaten } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { fragen } from "../../speicher/start";
import { useT } from "../../sprache";
import { Abschnitt, Zeile } from "./teile";

export function Kontenliste() {
  const t = useT();
  const k = t.dialogSeiten.einstellungen.konten;
  const konten = useDaten((s) => s.konten) ?? [];
  const [weg, setWeg] = useState<Konto | null>(null);
  const [laedt, setLaedt] = useState(false);
  const wechseln = async (konto: Konto) => {
    try {
      await befehle.konto_aktiv_setzen({ konto: konto.id });
      await kontenLaden();
      melden("gut", t.konto.gewechselt(konto.name));
    } catch (f) {
      fehlerMelden(f);
    }
  };
  const entfernen = async (konto: Konto) => {
    setLaedt(true);
    try {
      await befehle.konto_entfernen({ konto: konto.id });
      await kontenLaden();
      setWeg(null);
    } catch (f) {
      fehlerMelden(f);
    } finally {
      setLaedt(false);
    }
  };
  return (
    <Abschnitt titel={t.konto.konten}>
      <Zeile
        name={k.name}
        text={k.text}
        auch="Microsoft Minecraft Account Login"
        stand={konten.length ? undefined : k.keins}
        unten={
          konten.length > 0 && (
            <ul className="eliste">
              {konten.map((konto) => (
                <li key={konto.id}>
                  <span className="kontokopf" aria-hidden>
                    {konto.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <b>{konto.name}</b>
                    <small data-warnung={konto.neuanmeldung_noetig || undefined}>{konto.neuanmeldung_noetig ? k.abgelaufen : konto.aktiv ? k.aktiv : k.bereit}</small>
                  </div>
                  {konto.neuanmeldung_noetig ? (
                    <Knopf onClick={() => fragen({ art: "anmelden", grund: "abgelaufen", name: konto.name })}>{k.neuAnmelden}</Knopf>
                  ) : (
                    !konto.aktiv && <Knopf onClick={() => void wechseln(konto)}>{k.benutzen}</Knopf>
                  )}
                  <Symbolknopf name={t.konto.entfernen(konto.name)} onClick={() => setWeg(konto)}>
                    <Trash2 />
                  </Symbolknopf>
                </li>
              ))}
            </ul>
          )
        }
      >
        <Knopf symbol={<Plus aria-hidden />} onClick={() => fragen({ art: "anmelden", grund: "wunsch" })}>
          {konten.length ? t.konto.hinzufuegen : t.konto.anmelden}
        </Knopf>
      </Zeile>
      {weg && (
        <Rueckfrage titel={t.konto.entfernenFrage} ja={t.konto.entfernenJa} gefahr laedt={laedt} bestaetigen={() => void entfernen(weg)} zu={() => setWeg(null)}>
          <p>{t.konto.entfernenText(weg.name)}</p>
        </Rueckfrage>
      )}
    </Abschnitt>
  );
}
