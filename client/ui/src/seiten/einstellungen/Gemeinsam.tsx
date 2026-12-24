import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Dialog, Rueckfrage } from "../../bausteine/Dialog";
import { Feld, Suche } from "../../bausteine/Feld";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Umschalter } from "../../bausteine/Schalter";
import { befehle } from "../../bruecke/befehle";
import type { Gemeinsam as Satz, Id, Profil } from "../../bruecke/typen";
import { useDaten } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { useT } from "../../sprache";
import { arbeiten, useArbeit, useLaden } from "../profil/arbeit";
import { Haken } from "../profil/teile";
import { andere, fest, leer, mitTeilen, TEILE, teileAus, type Teil } from "./ordner";
import { Abschnitt, ohneNein, Stand, Zeile } from "./teile";
import { passt } from "./suche";

const SCHLUESSEL = "einstellungen/gemeinsam";

/** Mit den Profilen, die jeden Satz benutzen */
async function laden(profile: Profil[]) {
  const [saetze, zuordnungen] = await Promise.all([befehle.gemeinsame_liste(), Promise.all(profile.map((p) => befehle.gemeinsame_zuordnungen({ profil: p.id })))]);
  return saetze.map((satz) => ({ satz, profile: profile.filter((_, i) => zuordnungen[i]?.includes(satz.id)).map((p) => p.id) }));
}

type Eintrag = Awaited<ReturnType<typeof laden>>[number];

export function Gemeinsam() {
  const g = useT().dialogSeiten.einstellungen.gemeinsam;
  const profile = useDaten((s) => s.profile);
  const liste = useLaden(`${SCHLUESSEL}/${profile ? "da" : ""}`, () => laden(useDaten.getState().profile ?? []));
  const [offen, setOffen] = useState<Eintrag | "neu" | null>(null);
  const [weg, setWeg] = useState<Eintrag | null>(null);
  const arbeit = useArbeit(SCHLUESSEL);

  const loeschen = (e: Eintrag) =>
    void arbeiten([SCHLUESSEL], async (vorgang) => {
      try {
        for (const profil of e.profile) await befehle.gemeinsame_loesen({ profil, gemeinsam: e.satz.id, behalten: true, vorgang });
        await befehle.gemeinsame_entfernen({ gemeinsam: e.satz.id });
        melden("gut", g.geloescht(e.satz.name));
      } finally {
        await liste.neu();
      }
    });

  const beschreibung = ({ satz, profile: p }: Eintrag) => [[...teileAus(satz).map((x) => g.teile[x]), ...andere(satz), ...(satz.mods.length ? [g.mods(satz.mods.length)] : [])].join(", ") || g.nichts, g.profile(p.length)].join(" · ");

  return (
    <Abschnitt titel={g.titel}>
      <Zeile
        name={g.name}
        text={g.text}
        auch={g.auch}
        stand={liste.daten?.length === 0 ? g.keine : undefined}
        unten={
          <>
            <Stand von={liste} />
            {!!liste.daten?.length && (
              <ul className="eliste">
                {liste.daten.map((e) => (
                  <li key={e.satz.id}>
                    <div>
                      <b>{e.satz.name}</b>
                      <small>{beschreibung(e)}</small>
                    </div>
                    {!e.satz.enabled && (
                      <Knopf
                        disabled={arbeit !== undefined}
                        onClick={() =>
                          void arbeiten([SCHLUESSEL], async () => {
                            await befehle.gemeinsame_speichern({ gemeinsam: { ...e.satz, enabled: true } }).catch(ohneNein);
                            await liste.neu();
                          })
                        }
                      >
                        {g.einschalten}
                      </Knopf>
                    )}
                    <Symbolknopf name={g.aendern(e.satz.name)} disabled={arbeit !== undefined} onClick={() => setOffen(e)}>
                      <Pencil />
                    </Symbolknopf>
                    <Symbolknopf name={g.loeschenName(e.satz.name)} disabled={arbeit !== undefined} onClick={() => setWeg(e)}>
                      <Trash2 />
                    </Symbolknopf>
                  </li>
                ))}
              </ul>
            )}
          </>
        }
      >
        <Knopf symbol={<Plus aria-hidden />} disabled={!liste.daten} laedt={arbeit !== undefined} onClick={() => setOffen("neu")}>
          {g.neu}
        </Knopf>
      </Zeile>
      {offen && <Bearbeiten eintrag={offen === "neu" ? null : offen} platz={liste.daten?.length ?? 0} profile={profile ?? []} fertig={liste.neu} zu={() => setOffen(null)} />}
      {weg && (
        <Rueckfrage
          titel={g.loeschenTitel}
          ja={g.loeschen}
          gefahr
          bestaetigen={() => {
            loeschen(weg);
            setWeg(null);
          }}
          zu={() => setWeg(null)}
        >
          <p>{g.loeschenText(weg.satz.name)}</p>
          {weg.profile.length > 0 && <p className="leise">{g.loeschenKopie(weg.profile.length)}</p>}
        </Rueckfrage>
      )}
    </Abschnitt>
  );
}

interface BearbeitenProps {
  eintrag: Eintrag | null;
  platz: number;
  profile: Profil[];
  fertig: () => Promise<void>;
  zu: () => void;
}

function Bearbeiten({ eintrag, platz, profile, fertig, zu }: BearbeitenProps) {
  const t = useT();
  const g = t.dialogSeiten.einstellungen.gemeinsam;
  const [satz] = useState<Satz>(() => eintrag?.satz ?? leer(platz));
  const [name, setName] = useState(satz.name);
  const [teile, setTeile] = useState<Teil[]>(() => (eintrag ? teileAus(satz) : ["optionen"]));
  const [dabei, setDabei] = useState<Id[]>(eintrag?.profile ?? []);
  const [behalten, setBehalten] = useState<"ja" | "nein">("ja");
  const [suche, setSuche] = useState("");
  const arbeit = useArbeit(SCHLUESSEL);
  const vorher = eintrag?.profile ?? [];
  const raus = vorher.filter((p) => !dabei.includes(p));
  const weitere = [...andere(satz), ...(satz.mods.length ? [g.mods(satz.mods.length)] : [])];
  const zeigen = suche ? profile.filter((p) => passt(suche, p.name, p.game_version)) : profile;
  const umschalten = <W,>(liste: W[], wert: W) => (liste.includes(wert) ? liste.filter((x) => x !== wert) : [...liste, wert]);

  const speichern = async () => {
    const gut = await arbeiten([SCHLUESSEL], async (vorgang) => {
      try {
        const neu: Satz = mitTeilen(satz, name.trim(), teile);
        await befehle.gemeinsame_speichern({ gemeinsam: neu });
        for (const profil of raus) await befehle.gemeinsame_loesen({ profil, gemeinsam: neu.id, behalten: behalten === "ja", vorgang });
        for (const profil of dabei.filter((p) => !vorher.includes(p))) await befehle.gemeinsame_zuordnen({ profil, gemeinsam: neu.id });
      } finally {
        await fertig();
      }
    });
    if (gut) zu();
  };

  return (
    <Dialog
      titel={eintrag ? g.aendernTitel : g.neuTitel}
      zu={zu}
      fuss={
        <>
          <Knopf onClick={zu}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" laedt={arbeit !== undefined} disabled={!name.trim() || (!teile.length && !weitere.length)} onClick={() => void speichern()}>
            {g.speichern}
          </Knopf>
        </>
      }
    >
      <Feld name={g.feldName} wert={name} aendern={setName} placeholder={g.feldBeispiel} maxLength={64} data-fokus />
      <fieldset className="ewahl">
        <legend>{g.was}</legend>
        <ul className="eliste" data-zwei>
          {TEILE.map((x) => {
            const zu = fest(eintrag?.satz ?? null, x, vorher.length);
            return (
              <li key={x} data-aus={zu || undefined} onClick={() => !zu && setTeile(umschalten(teile, x))}>
                <Haken name={g.teile[x]} an={teile.includes(x)} aendern={() => !zu && setTeile(umschalten(teile, x))} />
                <div>
                  <b>{g.teile[x]}</b>
                </div>
              </li>
            );
          })}
        </ul>
        {weitere.length > 0 && <p className="leise">{g.weitere(weitere.join(", "))}</p>}
        {vorher.length > 0 && TEILE.some((x) => fest(satz, x, vorher.length)) && <p className="leise">{g.festText}</p>}
      </fieldset>
      <fieldset className="ewahl">
        <legend>{g.fuer}</legend>
        {profile.length > 8 && <Suche name={g.profilSuchen} wert={suche} aendern={setSuche} />}
        <ul className="eliste" data-rollt>
          {zeigen.map((p) => (
            <li key={p.id} onClick={() => setDabei(umschalten(dabei, p.id))}>
              <Haken name={p.name} an={dabei.includes(p.id)} aendern={() => setDabei(umschalten(dabei, p.id))} />
              <div>
                <b>{p.name}</b>
              </div>
              <span className="ezahl">{p.game_version}</span>
            </li>
          ))}
        </ul>
        {!zeigen.length && <p className="leise">{suche ? g.keinTreffer : g.keinProfil}</p>}
        <p className="leise">{g.verschieben}</p>
      </fieldset>
      {raus.length > 0 && (
        <div className="eraus" role="group" aria-label={g.raus(raus.length)}>
          <p>{g.raus(raus.length)}</p>
          <Umschalter
            name={g.raus(raus.length)}
            wert={behalten}
            liste={[
              { wert: "ja", text: g.rausKopie },
              { wert: "nein", text: g.rausLeer },
            ]}
            aendern={setBehalten}
          />
        </div>
      )}
    </Dialog>
  );
}
