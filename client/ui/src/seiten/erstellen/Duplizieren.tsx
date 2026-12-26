import { useState, type FormEvent } from "react";
import { Fehlerkasten } from "../../anmeldung/Anmeldestand";
import { useAbbruch } from "../../bausteine/Abbruch";
import { Dialog } from "../../bausteine/Dialog";
import { Feld } from "../../bausteine/Feld";
import { Knopf } from "../../bausteine/Knopf";
import { Schalterzeile } from "../../bausteine/Schalter";
import { befehle, neuerVorgang } from "../../bruecke/befehle";
import type { Fehler, Id, InhaltArt, Profil } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { alsFehler, profileLaden, useDaten, useLauf, waehlen } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { useT } from "../../sprache";
import { groesse } from "../profil/teile";
import { ALLE_TEILE, kopierauswahl, TEILE, type Teil } from "./auswahl";
import { useDateien } from "./dateien";
import { Packstand } from "./Packstand";

/** Die Kopie übernimmt die ganze Inhaltsliste. Was keine Dateien mitbekam, muss auch dort heraus, sonst lädt der Start es wieder. */
async function austragen(kopie: Id, arten: InhaltArt[]) {
  const { inhalte } = await befehle.inhalte_liste({ profil: kopie });
  const weg = inhalte.filter((i) => arten.includes(i.kind)).map((i) => i.id);
  if (weg.length) await befehle.inhalte_loeschen({ profil: kopie, inhalte: weg, kennungen: [] });
}

export function Duplizieren({ profil, zu }: { profil: Profil; zu: () => void }) {
  const t = useT();
  const p = t.profile;
  const k = t.erstellenSeite.kopie;
  const sprache = useAnsicht((s) => s.sprache);
  const laeuft = useLauf(profil.id);
  const dateien = useDateien(profil.id);
  const [name, setName] = useState(() => p.kopieVorschlag(profil.name).slice(0, 64));
  const [an, setAn] = useState<Record<Teil, boolean>>({ welten: true, mods: true, pakete: true, einstellungen: true, screenshots: true });
  const [vorgang, setVorgang] = useState<string | null>(null);
  const [fehler, setFehler] = useState<Fehler | null>(null);

  const beenden = () => {
    if (vorgang) void befehle.vorgang_abbrechen({ vorgang }).catch(() => {});
    else zu();
  };
  const [schliessen, abbruchfrage] = useAbbruch(vorgang !== null, beenden);
  const kopieren = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || vorgang) return;
    const neu = neuerVorgang();
    setVorgang(neu);
    setFehler(null);
    try {
      const teile = ALLE_TEILE.every((x) => an[x]) ? null : kopierauswahl(await befehle.profil_dateien({ profil: profil.id, ordner: null }), an);
      const { profil: kopie } = await befehle.profil_kopieren({ profil: profil.id, name: name.trim(), teile, vorgang: neu });
      const arten: InhaltArt[] = [...(an.mods ? [] : ["mod" as const]), ...(an.pakete ? [] : ["ressourcenpaket" as const, "shader" as const])];
      const uebrig = arten.length > 0 && (await austragen(kopie.id, arten).then(
        () => false,
        () => true,
      ));
      await profileLaden();
      waehlen(kopie.id);
      melden(uebrig ? "hinweis" : "gut", p.kopieFertig(kopie.name), uebrig ? k.modsBlieben : undefined);
      zu();
    } catch (f) {
      const e = alsFehler(f);
      setVorgang(null);
      if (!e.abbruch) setFehler(e);
    }
  };

  // Geladene Mods liegen nicht im Spielordner, sondern stehen nur in der Liste des Profils.
  const mods = useDaten((s) => s.modzahlen[profil.id]) ?? 0;
  const mass = (teil: Teil): string | undefined => {
    if (teil === "mods" && mods) return t.spielen.mods(mods);
    if (!dateien.wurzel) return undefined;
    const hier = dateien.wurzel.filter((e) => TEILE[teil].includes(e.pfad));
    if (!hier.length) return k.keine;
    const bytes = hier.map((e) => dateien.bytes[e.pfad]);
    return bytes.includes(undefined) ? undefined : groesse(bytes.reduce<number>((a, b) => a + (b ?? 0), 0), sprache);
  };
  const namen: Record<Teil, string> = { welten: p.kopieWelten, mods: k.mods, pakete: p.kopiePakete, einstellungen: p.kopieEinstellungen, screenshots: k.screenshots };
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
        <Feld name={p.kopieName} wert={name} aendern={setName} maxLength={64} disabled={vorgang !== null} fehler={name.trim() ? undefined : p.nameFehlt} data-fokus onFocus={(e) => e.target.select()} />
        {laeuft && <p className="neuhinweis">{k.laeuftSpiel}</p>}
        <fieldset className="kopieteile" disabled={vorgang !== null}>
          <legend className="feld-name">{p.kopieWas}</legend>
          {ALLE_TEILE.map((teil) => (
            <Schalterzeile
              key={teil}
              name={namen[teil]}
              // Der Platz bleibt frei, bis die Größe da ist.
              erklaerung={[teil === "einstellungen" ? p.kopieEinstellungenText : null, mass(teil)].filter(Boolean).join(" · ") || "\u00a0"}
              an={an[teil]}
              aendern={(neu) => setAn((s) => ({ ...s, [teil]: neu }))}
            />
          ))}
        </fieldset>
        {!vorgang && <small className="feld-hilfe">{k.rest}</small>}
      </form>
      {vorgang && <Packstand titel={k.laeuft} vorgang={vorgang} />}
      {abbruchfrage}
      {fehler && <Fehlerkasten fehler={fehler} />}
    </Dialog>
  );
}
