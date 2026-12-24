import { useState, type FormEvent } from "react";
import { Dialog, Rueckfrage } from "../bausteine/Dialog";
import { Feld } from "../bausteine/Feld";
import { Knopf } from "../bausteine/Knopf";
import { Schalterzeile } from "../bausteine/Schalter";
import { Balken } from "../bausteine/Zustand";
import { Fehlerkasten } from "../anmeldung/Anmeldestand";
import { befehle, neuerVorgang } from "../bruecke/befehle";
import type { Fehler, Ordnereintrag, Profil } from "../bruecke/typen";
import { alsFehler, fehlerMelden, profileLaden, waehlen } from "../speicher/daten";
import { melden } from "../speicher/meldungen";
import { useT } from "../sprache";

export function Loeschen({ profil, zu }: { profil: Profil; zu: () => void }) {
  const t = useT();
  const [laedt, setLaedt] = useState(false);
  const loeschen = async () => {
    setLaedt(true);
    try {
      const weg = await befehle.profil_loeschen({ profil: profil.id });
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

const TEILE = {
  welten: ["saves"],
  mods: ["mods", "config"],
  pakete: ["resourcepacks", "shaderpacks"],
  einstellungen: ["options.txt", "optionsof.txt", "optionsshaders.txt", "servers.dat"],
};
type Teil = keyof typeof TEILE;

/** Abgewähltes fehlt, alles Unbekannte im Spielordner kommt immer mit. */
export function kopierauswahl(vorhanden: Pick<Ordnereintrag, "pfad">[], an: Record<Teil, boolean>): string[] | null {
  const ohne = new Set((Object.keys(TEILE) as Teil[]).filter((k) => !an[k]).flatMap((k) => TEILE[k]));
  return ohne.size ? vorhanden.map((e) => e.pfad).filter((p) => !ohne.has(p)) : null;
}

export function Duplizieren({ profil, zu }: { profil: Profil; zu: () => void }) {
  const t = useT();
  const p = t.profile;
  const [name, setName] = useState(() => p.kopieVorschlag(profil.name).slice(0, 64));
  const [an, setAn] = useState<Record<Teil, boolean>>({ welten: true, mods: true, pakete: true, einstellungen: true });
  const [vorgang, setVorgang] = useState<string | null>(null);
  const [fehler, setFehler] = useState<Fehler | null>(null);

  const schliessen = () => {
    if (vorgang) void befehle.vorgang_abbrechen({ vorgang }).catch(() => {});
    else zu();
  };
  const kopieren = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || vorgang) return;
    const neu = neuerVorgang();
    setVorgang(neu);
    setFehler(null);
    try {
      const teile = Object.values(an).every(Boolean) ? null : kopierauswahl(await befehle.profil_dateien({ profil: profil.id, ordner: null }), an);
      const { profil: kopie } = await befehle.profil_kopieren({ profil: profil.id, name: name.trim(), teile, vorgang: neu });
      await profileLaden();
      waehlen(kopie.id);
      melden("gut", p.kopieFertig(kopie.name));
      zu();
    } catch (f) {
      const e = alsFehler(f);
      setVorgang(null);
      if (!e.abbruch) setFehler(e);
    }
  };

  const schalter = (teil: Teil, text: string, mehr?: string) => (
    <Schalterzeile name={text} erklaerung={mehr} an={an[teil]} aendern={(neu) => setAn((s) => ({ ...s, [teil]: neu }))} />
  );
  return (
    <Dialog
      titel={p.kopieTitel}
      zu={schliessen}
      schmal
      fuss={
        <>
          <Knopf onClick={schliessen}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" type="submit" form="kopie" laedt={vorgang !== null}>
            {p.duplizieren}
          </Knopf>
        </>
      }
    >
      <form id="kopie" className="formular" onSubmit={(e) => void kopieren(e)}>
        <Feld name={p.kopieName} wert={name} aendern={setName} maxLength={64} fehler={name.trim() ? undefined : p.nameFehlt} data-fokus onFocus={(e) => e.target.select()} />
        <fieldset disabled={vorgang !== null}>
          <legend className="feld-name">{p.kopieWas}</legend>
          {schalter("welten", p.kopieWelten)}
          {schalter("mods", p.kopieMods)}
          {schalter("pakete", p.kopiePakete)}
          {schalter("einstellungen", p.kopieEinstellungen, p.kopieEinstellungenText)}
        </fieldset>
      </form>
      {vorgang && <Balken name={p.kopieTitel} />}
      {fehler && <Fehlerkasten fehler={fehler} />}
    </Dialog>
  );
}
