import { Ban, Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { befehle } from "../../bruecke/befehle";
import type { Datei, Profil } from "../../bruecke/typen";
import { fehlerMelden, useDaten } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { gehen, useOrt, useSeiten } from "../../speicher/seiten";
import { texte, useT } from "../../sprache";
import { arbeiten, useArbeit, useArbeiten, useEreignis } from "../profil/arbeit";
import { Laufzeile } from "../profil/teile";
import { passtHier, verteilen, type Ort } from "./auswahl";
import { packOeffnen } from "./einfuhr";

/** So viele Dateien nimmt das Programm auf einmal an. */
const HOECHSTENS = 100;
const dialogOffen = () => document.querySelector("dialog[open]") !== null;

async function einbauen(p: Profil, dateien: Datei[]) {
  const t = texte();
  const a = t.erstellenSeite.ablage;
  const schluessel = `${p.id}/ablage`;
  if (schluessel in useArbeiten.getState()) return melden("hinweis", a.laeuftNoch, a.laeuftNochText);
  await arbeiten([schluessel], async (vorgang) => {
    const raus = await befehle.dateien_uebernehmen({ profil: p.id, dateien: dateien.map((d) => d.datei), vorgang });
    for (const d of raus) if (d.fehler) fehlerMelden(d.fehler);
    const gut = raus.filter((d) => !d.fehler);
    if (!gut.length) return;
    // Steht das Neue woanders, führt ein Knopf hin.
    const welten = gut.every((d) => d.art === "welt");
    const { liste, stelle } = useSeiten.getState();
    const ort = liste[stelle];
    const reiter = welten ? "welten" : "inhalte";
    const hier = ort?.seite === "profil" && ort.profil === p.id && (ort.reiter ?? "inhalte") === reiter;
    melden("gut", t.profilSeite.inhalte.hinzugefuegt(gut.length), undefined, hier ? undefined : { text: a.ansehen, tun: () => gehen({ seite: "profil", profil: p.id, reiter }) });
  });
}

function annehmen(dateien: Datei[], ort: Ort, seite: string, profil: Profil | undefined) {
  const a = texte().erstellenSeite.ablage;
  const v = verteilen(dateien);
  const belegt = dialogOffen();
  const [pack] = v.packs;
  if (pack) void packOeffnen(pack.datei, pack.name, v.packs.length - 1);
  const imProfil = ort === "profil" && profil;
  if (belegt && v.inhalte.length + v.skins.length + v.bilder.length > 0) return melden("hinweis", a.dialogOffen);
  if (v.inhalte.length) {
    if (imProfil) void einbauen(profil, v.inhalte);
    else melden("hinweis", a.inProfil(v.inhalte.length), a.inProfilText, seite === "profile" ? undefined : { text: a.zuProfilen, tun: () => gehen("profile") });
  }
  if (ort === "shop") {
    // Das erste nimmt die Shop-Seite selbst.
    if (v.skins.length + v.bilder.length > 1) melden("hinweis", a.einCape);
  } else if (v.skins.length) {
    // Den ersten nimmt die Skin-Seite selbst.
    if (ort !== "skins") melden("hinweis", a.zuSkins, a.zuSkinsText, { text: a.zuSkinsKnopf, tun: () => gehen("skins") });
    else if (v.skins.length > 1) melden("hinweis", a.einSkin);
  }
  const fremd = ort === "skins" || ort === "shop" ? v.fremd : [...v.fremd, ...v.bilder];
  if (ort === "skins" && v.bilder.length) melden("hinweis", a.keinSkin, a.keinSkinText);
  if (fremd[0]) melden("hinweis", a.unbekannt(fremd.length, fremd[0].name), fremd.some((d) => /\.(jar|zip|mrpack|salamipack)$/i.test(d.name)) ? a.unbekanntText : undefined);
  if (dateien.length >= HOECHSTENS) melden("hinweis", a.zuViele);
}

/** Überdeckung für das ganze Fenster: sagt, was die gerade offene Seite annimmt, und verteilt das Abgelegte. */
export function Ablage() {
  const a = useT().erstellenSeite.ablage;
  const stelle = useOrt();
  const profil = useDaten((s) => (stelle.seite === "profil" ? s.profile?.find((p) => p.id === stelle.profil) : undefined));
  const ort: Ort = stelle.seite === "skins" || stelle.seite === "shop" ? stelle.seite : profil ? "profil" : "sonst";
  const [da, setDa] = useState<{ passt: boolean; dialog: boolean; packs: boolean } | null>(null);
  const feld = useRef<HTMLDivElement>(null);

  useEreignis("ablage", ({ art, dateien: alle }) => {
    const chat = stelle.seite === "freunde" && document.querySelector(".gespraech") !== null && !document.querySelector("dialog[open]:not(:has(.sendeschau))");
    // Im Gespräch nimmt der Chat alles außer Modpacks und sagt selbst, was nicht geht.
    const dateien = chat ? alle.filter((d) => d.art === "modpack") : alle;
    if (chat && !dateien.length) return setDa(null);
    if (art === "darueber") {
      const dialog = dialogOffen();
      return setDa({ passt: passtHier(dateien, ort, dialog), dialog, packs: dateien.length > 0 && dateien.every((d) => d.art === "modpack") });
    }
    setDa(null);
    if (art === "abgelegt") annehmen(dateien, ort, stelle.seite, profil);
  });
  // Als Popover liegt die Überdeckung auch über einem offenen Dialog.
  useEffect(() => {
    const f = feld.current;
    if (f && !f.matches(":popover-open")) f.showPopover();
  }, [da]);

  const laeuft = useArbeit(`${profil?.id}/ablage`);
  if (!da) {
    return laeuft ? (
      <div className="fall-lauf">
        <Laufzeile text={a.arbeitet} arbeit={laeuft} />
      </div>
    ) : null;
  }
  const nimmt = [a.arten.paket, ...(da.dialog ? [] : ort === "profil" ? [a.arten.mods, a.arten.pakete, a.arten.welten] : ort === "skins" ? [a.arten.skin] : ort === "shop" ? [a.arten.cape] : [])];
  const titel = !da.passt ? a.falsch : da.packs || da.dialog || ort === "sonst" ? a.paket : ort === "profil" && profil ? a.profil(profil.name) : ort === "shop" ? a.cape : a.skin;
  return (
    <div ref={feld} className="fall" popover="manual" data-falsch={!da.passt || undefined} role="status">
      <div>
        {da.passt ? <Download aria-hidden /> : <Ban aria-hidden />}
        <b>{titel}</b>
        <small>{a.nimmt}</small>
        <ul>
          {nimmt.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
