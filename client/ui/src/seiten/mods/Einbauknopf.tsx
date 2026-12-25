import { Bookmark, Check, ChevronDown, ExternalLink, FolderPlus, ListTree, X } from "lucide-react";
import { useState } from "react";
import { linkOeffnen } from "../../anmeldung/Anmeldestand";
import { stelleVon, type Stelle } from "../../bausteine/ebene";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Menue, type Menuepunkt } from "../../bausteine/Menue";
import type { Bereich, Kurzinfo } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { prozent, useT } from "../../sprache";
import { sichererLink } from "./bereinigen";
import { useInstalliert } from "./bestand";
import { einbauAbbrechen, einbauen, packHolen, useEinbauVon, type Einbau } from "./einbau";
import { alsWare, detailZeigen } from "./gemeinsam";
import { merken, useGemerkt } from "./merkliste";

export function Merkknopf({ info, art }: { info: Kurzinfo; art: Exclude<Bereich, "modpack"> }) {
  const t = useT().modsSeite;
  const an = useGemerkt(info);
  return (
    <Symbolknopf name={an ? t.vonMerkliste : t.aufMerkliste} gedrueckt={an} onClick={() => merken(alsWare(info, art))}>
      <Bookmark />
    </Symbolknopf>
  );
}

/** Wird während des Ladens zur Anzeige; ein Klick bricht ab. */
export function Ladeknopf({ lauf, titel, gross }: { lauf: Einbau; titel: string; gross?: boolean }) {
  const t = useT().modsSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const stand = lauf.bricht ? t.wirdAbgebrochen : lauf.phase === "prueft" ? t.wirdGeprueft : lauf.anteil === undefined ? t.wirdGeladen : prozent(lauf.anteil, sprache);
  return (
    <button type="button" className="modladen" data-gross={gross || undefined} aria-label={`${t.abbrechenName(titel)}. ${stand}`} disabled={lauf.bricht} onClick={() => einbauAbbrechen(lauf.vorgang)}>
      <span>{stand}</span>
      <X aria-hidden />
      <i data-unbestimmt={lauf.anteil === undefined || undefined} style={lauf.anteil === undefined ? undefined : { transform: `scaleX(${lauf.anteil})` }} />
    </button>
  );
}

/** Installieren, dazu ein Menü mit dem Seltenen. Ist es im Profil schon da, steht das statt des Knopfs. */
export function Einbauknopf({ info, art, profil }: { info: Kurzinfo; art: Bereich; profil?: string }) {
  const t = useT().modsSeite;
  const lauf = useEinbauVon(info);
  const da = useInstalliert(profil, info);
  const [an, setAn] = useState<Stelle | null>(null);
  if (lauf) return <Ladeknopf lauf={lauf} titel={info.titel} />;

  const seite = sichererLink(info.webseite);
  const punkte: Menuepunkt[] = [
    ...(da && art !== "modpack" ? [{ id: "weiteres", text: t.inWeiteres, symbol: <FolderPlus />, tun: () => einbauen({ waren: [alsWare(info, art)] }) }] : []),
    { id: "version", text: t.andereVersion, symbol: <ListTree />, tun: () => detailZeigen(info, art, profil, true) },
    ...(seite ? [{ id: "browser", text: t.imBrowser, symbol: <ExternalLink />, tun: () => linkOeffnen(seite) }] : []),
  ];
  return (
    <span className="modteiler">
      {da ? (
        <span className="modda">
          <Check aria-hidden />
          {t.installiert}
        </span>
      ) : (
        <Knopf aria-label={t.installierenName(info.titel)} onClick={() => (art === "modpack" ? void packHolen(info) : einbauen({ waren: [alsWare(info, art)] }, profil))}>
          {t.installieren}
        </Knopf>
      )}
      <button type="button" className="knopf modteiler-mehr" aria-label={t.mehrMoeglich(info.titel)} aria-haspopup="menu" aria-expanded={an !== null} onClick={(e) => setAn(an ? null : stelleVon(e.currentTarget))}>
        <ChevronDown aria-hidden />
      </button>
      {an && <Menue name={t.mehrMoeglich(info.titel)} an={an} seite="rechts" punkte={punkte} zu={() => setAn(null)} />}
    </span>
  );
}

