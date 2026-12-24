import { useState } from "react";
import { Rueckfrage } from "../bausteine/Dialog";
import { befehle } from "../bruecke/befehle";
import type { Profil } from "../bruecke/typen";
import { fehlerMelden, profileLaden, waehlen } from "../speicher/daten";
import { melden } from "../speicher/meldungen";
import { gehen, useSeiten } from "../speicher/seiten";
import { useT } from "../sprache";

export function Loeschen({ profil, zu }: { profil: Profil; zu: () => void }) {
  const t = useT();
  const [laedt, setLaedt] = useState(false);
  const loeschen = async () => {
    setLaedt(true);
    try {
      const weg = await befehle.profil_loeschen({ profil: profil.id });
      // Von der Seite des Profils geht es zurück zur Liste.
      const { liste, stelle } = useSeiten.getState();
      const ort = liste[stelle];
      if (ort?.seite === "profil" && ort.profil === profil.id) gehen("profile");
      await profileLaden();
      melden("gut", t.profile.geloescht(profil.name), undefined, {
        text: t.profile.rueckgaengig,
        tun: () =>
          void befehle
            .papierkorb_wiederherstellen({ name: weg.name })
            .then((p) => profileLaden().then(() => waehlen(p.id)))
            .catch(fehlerMelden),
      });
    } catch (f) {
      fehlerMelden(f);
    }
    zu();
  };
  return (
    <Rueckfrage titel={t.profile.loeschenTitel} ja={t.profile.loeschen} gefahr laedt={laedt} bestaetigen={() => void loeschen()} zu={zu}>
      <p>{t.profile.loeschenText(profil.name)}</p>
    </Rueckfrage>
  );
}
