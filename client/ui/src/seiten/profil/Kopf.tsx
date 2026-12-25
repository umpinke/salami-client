import { CalendarClock, ChevronDown, Clock, FolderOpen, HardDrive, ImageUp, Layers, PackageOpen, Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Absturzhinweis } from "../../ablauf/Absturzhinweis";
import { Dialog } from "../../bausteine/Dialog";
import { stelleVon, type Stelle } from "../../bausteine/ebene";
import { Feld } from "../../bausteine/Feld";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Menue, type Menuepunkt } from "../../bausteine/Menue";
import { befehle } from "../../bruecke/befehle";
import type { Profil } from "../../bruecke/typen";
import { useJetzt } from "../../rahmen/Laeufe";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden, profileLaden, useDaten, useLauf } from "../../speicher/daten";
import { useAblauf } from "../../speicher/start";
import { dauer, useT, wann } from "../../sprache";
import { LADER, namensstufe } from "../gemeinsam";
import { Startknopf } from "../Startknopf";
import { useArbeiten, useLaden } from "./arbeit";
import { Mehrknopf, type useProfilmenue } from "./menue";
import { useModpack } from "./Modpackversion";
import { Profilbild } from "./Profilbild";
import { aendern, groesse } from "./teile";

export async function bildWaehlen(p: Profil) {
  try {
    const [datei] = await befehle.datei_waehlen({ zweck: "bild" });
    if (!datei) return;
    await befehle.profil_bild_setzen({ profil: p.id, stelle: "banner", datei: datei.datei });
    await profileLaden();
  } catch (f) {
    fehlerMelden(f);
  }
}
export const bildEntfernen = (p: Profil) =>
  void befehle.profil_bild_setzen({ profil: p.id, stelle: "banner", datei: null }).then(profileLaden).catch(fehlerMelden);

function Symbolbild({ profil }: { profil: Profil }) {
  const t = useT().profilSeite.kopf;
  const [an, setAn] = useState<Stelle | null>(null);
  const punkte: Menuepunkt[] = [
    { id: "neu", text: t.bildWaehlen, symbol: <ImageUp />, tun: () => void bildWaehlen(profil) },
    { id: "weg", text: t.bildWeg, symbol: <Trash2 />, aus: !profil.banner, tun: () => bildEntfernen(profil) },
  ];
  return (
    <>
      <button type="button" className="pkopf-bild" aria-label={t.bild} data-hinweis={t.bild} aria-haspopup="menu" aria-expanded={an !== null} onClick={(e) => setAn(an ? null : stelleVon(e.currentTarget))}>
        <Profilbild profil={profil} />
        <span aria-hidden>
          <Pencil />
        </span>
      </button>
      {an && <Menue name={t.bild} an={an} punkte={punkte} zu={() => setAn(null)} />}
    </>
  );
}

/** Der Name; ein Klick macht ihn zum Feld. Eingabe speichert, Esc nimmt zurück. */
function Name({ profil }: { profil: Profil }) {
  const t = useT().profilSeite.kopf;
  const [text, setText] = useState<string | null>(null);
  const feld = useRef<HTMLInputElement>(null);
  const knopf = useRef<HTMLButtonElement>(null);
  const tippt = text !== null;
  useEffect(() => {
    if (tippt) feld.current?.select();
  }, [tippt]);

  const fertig = (speichern: boolean, zurueck = false) => {
    const neu = text?.trim();
    setText(null);
    if (zurueck) setTimeout(() => knopf.current?.focus());
    if (speichern && neu && neu !== profil.name) void aendern(profil.id, { name: neu });
  };
  const taste = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    fertig(e.key === "Enter", true);
  };
  return (
    <div className="pkopf-name" data-stufe={namensstufe(profil.name)}>
      {tippt ? (
        <input ref={feld} aria-label={t.name} value={text} maxLength={64} spellCheck={false} autoComplete="off" onChange={(e) => setText(e.target.value)} onBlur={() => fertig(true)} onKeyDown={taste} />
      ) : (
        <>
          <h1 title={profil.name} onDoubleClick={() => setText(profil.name)}>
            {profil.name}
          </h1>
          <Symbolknopf ref={knopf} name={t.umbenennen} onClick={() => setText(profil.name)}>
            <Pencil />
          </Symbolknopf>
        </>
      )}
    </div>
  );
}

function Chip({ name, symbol, children, leer, ...rest }: { name: string; symbol?: ReactNode; children: ReactNode; leer?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="chip" data-leer={leer || undefined} aria-label={name} data-hinweis={name} {...rest}>
      {symbol}
      <span>{children}</span>
      <ChevronDown aria-hidden />
    </button>
  );
}

function NeueGruppe({ profil, zu }: { profil: Profil; zu: () => void }) {
  const t = useT();
  const k = t.profilSeite.kopf;
  const [name, setName] = useState("");
  const speichern = async () => {
    if (name.trim() && (await aendern(profil.id, { group: name.trim() }))) zu();
  };
  return (
    <Dialog
      titel={k.gruppeNeu}
      zu={zu}
      schmal
      fuss={
        <>
          <Knopf onClick={zu}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" type="submit" form="neue-gruppe" disabled={!name.trim()}>
            {k.gruppeAnlegen}
          </Knopf>
        </>
      }
    >
      <form
        id="neue-gruppe"
        onSubmit={(e) => {
          e.preventDefault();
          void speichern();
        }}
      >
        <Feld name={k.gruppeName} wert={name} aendern={setName} placeholder={k.gruppeBeispiel} maxLength={32} data-fokus />
      </form>
    </Dialog>
  );
}

/** Punkte für „Gruppe“, im Kopf und in den Einstellungen gleich */
export function useGruppen(profil: Profil): { punkte: Menuepunkt[]; knoten: ReactNode } {
  const t = useT().profilSeite.kopf;
  const profile = useDaten((s) => s.profile);
  const [neu, setNeu] = useState(false);
  const namen = [...new Set((profile ?? []).flatMap((p) => p.group ?? []))].sort((a, b) => a.localeCompare(b));
  const punkte: Menuepunkt[] = [
    { id: "", text: t.gruppeKeine, gewaehlt: !profil.group, tun: () => void aendern(profil.id, { group: null }) },
    ...namen.map((g, i) => ({ id: `g-${g}`, text: g, abgesetzt: i === 0, gewaehlt: g === profil.group, tun: () => void aendern(profil.id, { group: g }) })),
    { id: "neu", text: t.gruppeNeu, symbol: <Plus />, abgesetzt: true, tun: () => setNeu(true) },
  ];
  return { punkte, knoten: neu && <NeueGruppe profil={profil} zu={() => setNeu(false)} /> };
}

function Gruppe({ profil }: { profil: Profil }) {
  const t = useT().profilSeite.kopf;
  const [an, setAn] = useState<Stelle | null>(null);
  const { punkte, knoten } = useGruppen(profil);
  return (
    <>
      <Chip name={t.gruppe} symbol={<Layers aria-hidden />} leer={!profil.group} aria-haspopup="menu" aria-expanded={an !== null} onClick={(e) => setAn(an ? null : stelleVon(e.currentTarget))}>
        {profil.group ?? t.gruppeOhne}
      </Chip>
      {an && <Menue name={t.gruppe} an={an} punkte={punkte} zu={() => setAn(null)} />}
      {knoten}
    </>
  );
}

export function Kopf({ profil, menue }: { profil: Profil; menue: ReturnType<typeof useProfilmenue> }) {
  const t = useT();
  const k = t.profilSeite.kopf;
  const sprache = useAnsicht((s) => s.sprache);
  const lauf = useLauf(profil.id);
  const beschaeftigt = useAblauf((s) => profil.id in s.vorgaenge) || lauf !== undefined;
  const jetzt = useJetzt(true);
  const pack = useModpack(profil);
  // Nach dem Spielen kann der Ordner gewachsen sein.
  const platz = useLaden(`${profil.id}/${profil.last_played}/${lauf ? 1 : 0}`, () => befehle.profil_groesse({ profil: profil.id }));
  // Ebenso nach dem Kopieren, Importieren oder Löschen darin.
  const arbeitet = useArbeiten((s) => Object.keys(s).some((k) => k.startsWith(profil.id)));
  const { neu: platzNeu } = platz;
  useEffect(() => {
    if (!arbeitet) return;
    return () => void platzNeu();
  }, [arbeitet, platzNeu]);
  const zeit = lauf ? t.spielen.laeuftSeit(dauer(Math.max(0, jetzt - lauf.begonnen) / 1000, sprache)) : profil.last_played ? wann(profil.last_played, sprache, jetzt) : t.spielen.nieGespielt;

  return (
    <header className="pkopf auf-band">
      <Symbolbild profil={profil} />
      <div className="pkopf-text">
        <Name profil={profil} />
        <div className="pkopf-angaben">
          <Chip name={k.version} aria-haspopup="dialog" disabled={beschaeftigt} onClick={() => menue.dialog(profil, "wechseln")}>
            Minecraft {profil.game_version}
          </Chip>
          <Chip name={k.loader} aria-haspopup="dialog" disabled={beschaeftigt} onClick={() => menue.dialog(profil, "wechseln")}>
            {LADER[profil.loader]} {profil.loader !== "vanilla" && profil.loader_version}
          </Chip>
          {profil.modpack_info && (
            <Chip name={k.modpack} symbol={<PackageOpen aria-hidden />} aria-haspopup="dialog" disabled={beschaeftigt} onClick={() => menue.dialog(profil, "modpack")}>
              {pack.jetzt ? `Modpack ${pack.jetzt.nummer}` : "Modpack"}
            </Chip>
          )}
          <Gruppe profil={profil} />
          <ul className="pkopf-werte">
            <li data-hinweis={k.zuletzt}>
              <CalendarClock aria-hidden />
              <span className="nur-vorlesen">{k.zuletzt}: </span>
              {zeit}
            </li>
            {profil.playtime_seconds >= 60 && (
              <li data-hinweis={k.spielzeit}>
                <Clock aria-hidden />
                <span className="nur-vorlesen">{k.spielzeit}: </span>
                {dauer(profil.playtime_seconds >= 36_000 ? Math.round(profil.playtime_seconds / 3600) * 3600 : profil.playtime_seconds, sprache)}
              </li>
            )}
            {platz.daten !== undefined && (
              <li data-hinweis={k.groesse}>
                <HardDrive aria-hidden />
                <span className="nur-vorlesen">{k.groesse}: </span>
                {groesse(platz.daten, sprache)}
              </li>
            )}
          </ul>
        </div>
        <div className="pkopf-knoepfe">
          <Startknopf profil={profil} text={t.profile.spielen} />
          <Knopf symbol={<Settings2 aria-hidden />} onClick={() => menue.dialog(profil, "bearbeiten")}>
            {k.einstellungen}
          </Knopf>
          <Knopf symbol={<FolderOpen aria-hidden />} onClick={() => void befehle.profil_ordner_oeffnen({ profil: profil.id, ordner: "spiel" }).catch(fehlerMelden)}>
            {k.ordner}
          </Knopf>
          <Mehrknopf profil={profil} menue={menue} />
          <Absturzhinweis profil={profil.id} />
        </div>
      </div>
    </header>
  );
}
