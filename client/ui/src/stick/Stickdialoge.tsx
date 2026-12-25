import { useState } from "react";
import { Rueckfrage } from "../bausteine/Dialog";
import { befehle } from "../bruecke/befehle";
import { fehlerMelden } from "../speicher/daten";
import { useT } from "../sprache";
import { Erstelldialog } from "./Erstellen";
import { Passwortdialog } from "./Passwort";
import { stickDialog, useStick } from "./speicher";

function Beenden({ zu }: { zu: () => void }) {
  const t = useT().stick.beenden;
  const [laedt, setLaedt] = useState(false);
  const los = async () => {
    setLaedt(true);
    try {
      await befehle.stick_beenden();
      await befehle.fenster_schliessen({ sofort: true });
    } catch (f) {
      fehlerMelden(f);
      zu();
    }
  };
  return (
    <Rueckfrage titel={t.titel} ja={t.ja} laedt={laedt} bestaetigen={() => void los()} zu={() => !laedt && zu()}>
      <p>{t.text}</p>
    </Rueckfrage>
  );
}

export function Stickdialoge() {
  const dialog = useStick((s) => s.dialog);
  const zu = () => stickDialog(null);
  if (dialog === "erstellen") return <Erstelldialog zu={zu} />;
  if (dialog === "passwort") return <Passwortdialog zu={zu} />;
  if (dialog === "beenden") return <Beenden zu={zu} />;
  return null;
}
