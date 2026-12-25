import { useState } from "react";
import { Dialog } from "../../bausteine/Dialog";
import { Auswahl } from "../../bausteine/Menue";
import { Knopf } from "../../bausteine/Knopf";
import { Zustand } from "../../bausteine/Zustand";
import { befehle, bildVomScreenshotKlein } from "../../bruecke/befehle";
import type { Id } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { useDaten, useGewaehltes, zuletztZuerst } from "../../speicher/daten";
import { useT } from "../../sprache";
import { useLaden } from "../profil/arbeit";
import { datum } from "../profil/teile";

/** Ein Screenshot aus einem der eigenen Profile */
export function Screenshotwahl({ waehlen, zu }: { waehlen: (profil: Id, name: string) => void; zu: () => void }) {
  const t = useT();
  const c = t.gemein.chat;
  const sprache = useAnsicht((s) => s.sprache);
  const profile = useDaten((s) => s.profile) ?? [];
  const erstes = useGewaehltes();
  const [id, setId] = useState(erstes?.id ?? null);
  const profil = profile.find((p) => p.id === id);
  const bilder = useLaden(`chat/${id}`, async () => (id ? (await befehle.screenshots_liste({ profil: id })).toSorted((a, b) => b.geaendert - a.geaendert) : []));
  return (
    <Dialog titel={c.screenshotWahl} zu={zu}>
      <div className="screenshotwahl">
        <Auswahl name={c.profil} text={profil?.name ?? ""} breit punkte={[...profile].sort(zuletztZuerst).map((p) => ({ id: p.id, text: p.name, gewaehlt: p.id === id, tun: () => setId(p.id) }))} />
        {bilder.fehler ? (
          <Zustand fehler titel={bilder.fehler.titel} text={bilder.fehler.text} knoepfe={<Knopf onClick={bilder.nochmal}>{t.allgemein.nochmal}</Knopf>} />
        ) : !bilder.daten ? (
          <Zustand laedt titel={t.programm.oeffnet} />
        ) : !bilder.daten.length || !profil ? (
          <Zustand titel={c.screenshotLeer} text={c.screenshotLeerText} />
        ) : (
          <ul>
            {bilder.daten.map((b) => (
              <li key={b.name}>
                <button type="button" aria-label={c.screenshotNr(datum(b.geaendert, sprache))} onClick={() => waehlen(profil.id, b.name)}>
                  <img src={bildVomScreenshotKlein(profil.id, b.name, 320)} alt="" loading="lazy" draggable={false} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
