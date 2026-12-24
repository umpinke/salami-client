import { FileImage } from "lucide-react";
import { useState } from "react";
import { Dialog, Rueckfrage } from "../../bausteine/Dialog";
import { Feld } from "../../bausteine/Feld";
import { Knopf } from "../../bausteine/Knopf";
import { Umschalter } from "../../bausteine/Schalter";
import { befehle } from "../../bruecke/befehle";
import type { Arme, Datei, Skin, Skinquelle } from "../../bruecke/typen";
import { alsFehler, fehlerMelden } from "../../speicher/daten";
import { useT } from "../../sprache";
import { armeNachsehen } from "./useSkins";

type Armwahl = Arme | "auto";

/** Ein Feld für alles: Link, UUID oder Spielername */
export function quelleAus(eingabe: string): Skinquelle | null {
  const e = eingabe.trim();
  if (/^https:\/\//i.test(e)) return { art: "adresse", adresse: e };
  const uuid = /^[0-9a-f]{8}-?([0-9a-f]{4}-?){3}[0-9a-f]{12}$/i;
  return uuid.test(e) || /^\w{1,16}$/.test(e) ? { art: "spieler", spieler: e } : null;
}

export function Hinzufuegen({ start, fertig, zu }: { start?: Datei; fertig: (skin: Skin) => void; zu: () => void }) {
  const t = useT().dialogSeiten.skins;
  const [eingabe, setEingabe] = useState("");
  const [datei, setDatei] = useState<Datei | null>(start ?? null);
  const [name, setName] = useState("");
  const [arme, setArme] = useState<Armwahl>("auto");
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<string>();

  const waehlen = async () => {
    try {
      const [d] = await befehle.datei_waehlen({ zweck: "skin" });
      if (!d) return;
      setDatei(d);
      setEingabe("");
      setFehler(undefined);
    } catch (f) {
      fehlerMelden(f);
    }
  };
  const los = async () => {
    const quelle: Skinquelle | null = datei ? { art: "datei", datei: datei.datei } : quelleAus(eingabe);
    if (!quelle) {
      setFehler(t.quelleFalsch);
      return;
    }
    setLaedt(true);
    setFehler(undefined);
    try {
      let skin = await befehle.skin_hinzufuegen({ quelle, name: name.trim() || null, arme: arme === "auto" ? null : arme });
      if (arme === "auto" && quelle.art !== "spieler") skin = await armeNachsehen(skin);
      fertig(skin);
    } catch (e) {
      const f = alsFehler(e);
      setFehler([f.titel, f.text].filter(Boolean).join(" "));
      setLaedt(false);
    }
  };

  return (
    <Dialog
      titel={t.neuTitel}
      zu={zu}
      schmal
      fuss={
        <>
          <Knopf onClick={zu}>{t.abbrechen}</Knopf>
          <Knopf stufe="haupt" laedt={laedt} disabled={!datei && !eingabe.trim()} onClick={() => void los()}>
            {t.hinzufuegen}
          </Knopf>
        </>
      }
    >
      <form
        className="formular"
        onSubmit={(e) => {
          e.preventDefault();
          if (!laedt && (datei || eingabe.trim())) void los();
        }}
      >
        <div className="skinquelle">
          <Feld
            name={t.quelle}
            placeholder={t.quelleBeispiel}
            wert={datei ? datei.name : eingabe}
            readOnly={!!datei}
            fehler={fehler}
            aendern={(w) => {
              setEingabe(w);
              setFehler(undefined);
            }}
            data-fokus
          />
          {datei ? (
            <Knopf onClick={() => setDatei(null)}>{t.andereQuelle}</Knopf>
          ) : (
            <Knopf symbol={<FileImage aria-hidden />} onClick={() => void waehlen()}>
              {t.datei}
            </Knopf>
          )}
        </div>
        <Feld name={t.name} placeholder={t.nameLeer} maxLength={40} wert={name} aendern={setName} />
        <div className="feld">
          <span className="feld-name">{t.arme}</span>
          <Umschalter
            name={t.arme}
            wert={arme}
            liste={[
              { wert: "auto", text: t.armeAuto },
              { wert: "classic", text: t.armeNormal },
              { wert: "slim", text: t.armeSchmal },
            ]}
            aendern={setArme}
          />
        </div>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

export function Bearbeiten({ skin, fertig, zu }: { skin: Skin; fertig: () => void; zu: () => void }) {
  const t = useT().dialogSeiten.skins;
  const [name, setName] = useState(skin.name);
  const [arme, setArme] = useState<Arme>(skin.arme);
  const [laedt, setLaedt] = useState(false);
  const speichern = async () => {
    if (!name.trim()) return;
    setLaedt(true);
    try {
      await befehle.skin_aendern({ skin: skin.id, name: name.trim(), arme });
      fertig();
    } catch (f) {
      fehlerMelden(f);
      setLaedt(false);
    }
  };
  return (
    <Dialog
      titel={t.aendernTitel}
      zu={zu}
      schmal
      fuss={
        <>
          <Knopf onClick={zu}>{t.abbrechen}</Knopf>
          <Knopf stufe="haupt" laedt={laedt} disabled={!name.trim()} onClick={() => void speichern()}>
            {t.speichern}
          </Knopf>
        </>
      }
    >
      <form
        className="formular"
        onSubmit={(e) => {
          e.preventDefault();
          void speichern();
        }}
      >
        <Feld name={t.name} maxLength={40} wert={name} aendern={setName} fehler={name.trim() ? undefined : t.nameFehlt} data-fokus onFocus={(e) => e.target.select()} />
        <div className="feld">
          <span className="feld-name">{t.arme}</span>
          <Umschalter
            name={t.arme}
            wert={arme}
            liste={[
              { wert: "classic", text: t.armeNormal },
              { wert: "slim", text: t.armeSchmal },
            ]}
            aendern={setArme}
          />
        </div>
      </form>
    </Dialog>
  );
}

export function Loeschen({ skin, getragen, fertig, zu }: { skin: Skin; getragen: boolean; fertig: () => void; zu: () => void }) {
  const t = useT().dialogSeiten.skins;
  const [laedt, setLaedt] = useState(false);
  const loeschen = async () => {
    setLaedt(true);
    try {
      await befehle.skin_loeschen({ skin: skin.id });
      fertig();
    } catch (f) {
      fehlerMelden(f);
      setLaedt(false);
    }
  };
  return (
    <Rueckfrage titel={t.loeschenTitel} ja={t.loeschen} gefahr laedt={laedt} bestaetigen={() => void loeschen()} zu={zu}>
      <p>{t.loeschenText(skin.name)}</p>
      {getragen && <p className="leise">{t.loeschenGetragen}</p>}
    </Rueckfrage>
  );
}
