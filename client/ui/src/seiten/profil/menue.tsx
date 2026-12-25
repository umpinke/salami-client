import { Copy, Ellipsis, FileOutput, FolderOpen, Package, PackageOpen, Pencil, Pin, PinOff, Play, Share2, Trash2, UserRound, Wrench } from "lucide-react";
import { lazy, Suspense, useCallback, useState, type ReactNode } from "react";
import { stelleVon, type Stelle } from "../../bausteine/ebene";
import { Symbolknopf } from "../../bausteine/Knopf";
import { Menue, type Menuepunkt } from "../../bausteine/Menue";
import { befehle } from "../../bruecke/befehle";
import type { Id, Profil } from "../../bruecke/typen";
import { fehlerMelden, profileLaden, useDaten } from "../../speicher/daten";
import { gehen } from "../../speicher/seiten";
import { reparieren, starten, useAblauf } from "../../speicher/start";
import { useT } from "../../sprache";
import { Duplizieren } from "../erstellen/Duplizieren";
import type { Bereich } from "./Einstellungen";
import { Loeschen } from "../Profildialoge";

const Profileinstellungen = lazy(() => import("./Einstellungen"));
const Wechseln = lazy(() => import("./Wechseln"));
const Modpackversion = lazy(() => import("./Modpackversion"));
const Exportieren = lazy(() => import("../erstellen/Exportieren"));

const Teilen = lazy(() => import("../../teilen/Teilen"));

export type Profildialog = "bearbeiten" | "teilen" | "wechseln" | "modpack" | "exportieren" | "duplizieren" | "loeschen";

export const anheften = (p: Profil) => void befehle.profil_aendern({ profil: p.id, aenderung: { pinned: !p.pinned } }).then(profileLaden).catch(fehlerMelden);

function Dialoge({ art, id, bereich, wechsel, zu }: { art: Profildialog; id: Id; bereich?: Bereich; wechsel: (d: Profildialog) => void; zu: () => void }) {
  const profil = useDaten((s) => s.profile?.find((p) => p.id === id));
  if (!profil) return null;
  switch (art) {
    case "bearbeiten":
      return <Profileinstellungen profil={profil} wechsel={wechsel} zu={zu} start={bereich} />;
    case "wechseln":
      return <Wechseln profil={profil} zu={zu} />;
    case "modpack":
      return <Modpackversion profil={profil} zu={zu} />;
    case "exportieren":
      return <Exportieren profil={profil} zu={zu} />;
    case "teilen":
      return <Teilen profil={profil} zu={zu} />;
    case "duplizieren":
      return <Duplizieren profil={profil} zu={zu} />;
    case "loeschen":
      return <Loeschen profil={profil} zu={zu} />;
  }
}

/** Das Menü eines Profils mit all seinen Dialogen: in der Liste, auf „Spielen“ und im Kopf der Profilseite dasselbe. */
export function useProfilmenue(): {
  offen: Id | null;
  zeigen: (p: Profil, an: Stelle) => void;
  umschalten: (p: Profil, an: Stelle) => void;
  dialog: (p: Profil, art: Profildialog, bereich?: Bereich) => void;
  knoten: ReactNode;
} {
  const t = useT();
  const konten = useDaten((s) => s.konten);
  const [menue, setMenue] = useState<{ profil: Profil; an: Stelle } | null>(null);
  const [offen, setOffen] = useState<{ art: Profildialog; id: Id; bereich?: Bereich } | null>(null);
  const zeigen = useCallback((profil: Profil, an: Stelle) => setMenue({ profil, an }), []);
  const umschalten = useCallback((profil: Profil, an: Stelle) => setMenue((m) => (m?.profil.id === profil.id ? null : { profil, an })), []);
  const dialog = useCallback((p: Profil, art: Profildialog, bereich?: Bereich) => setOffen({ art, id: p.id, bereich }), []);

  const punkte = (p: Profil): Menuepunkt[] => {
    const beschaeftigt = p.id in useAblauf.getState().vorgaenge || useDaten.getState().laeufe.some((l) => l.laeuft && l.profil === p.id);
    const andere = (konten ?? []).filter((k) => !k.aktiv);
    const m = t.profilSeite.menue;
    const oeffnen = (art: Profildialog) => () => dialog(p, art);
    return [
      { id: "spielen", text: t.profile.spielen, symbol: <Play />, aus: beschaeftigt, tun: () => void starten({ profil: p.id }) },
      ...andere.map((k) => ({
        id: k.id,
        text: t.start.mitKonto(k.name),
        symbol: <UserRound />,
        aus: beschaeftigt,
        tun: () => void starten({ profil: p.id, konto: k.id }),
      })),
      { id: "bearbeiten", text: m.bearbeiten, symbol: <Pencil />, abgesetzt: true, tun: oeffnen("bearbeiten") },
      { id: "inhalte", text: m.inhalte, symbol: <Package />, tun: () => gehen({ seite: "profil", profil: p.id, reiter: "inhalte" }) },
      ...(p.modpack_info ? [{ id: "modpack", text: m.modpack, symbol: <PackageOpen />, aus: beschaeftigt, tun: oeffnen("modpack") }] : []),
      { id: "ordner", text: t.profile.ordner, symbol: <FolderOpen />, tun: () => void befehle.profil_ordner_oeffnen({ profil: p.id, ordner: "spiel" }).catch(fehlerMelden) },
      { id: "anheften", text: p.pinned ? t.profile.loesen : t.profile.anheften, symbol: p.pinned ? <PinOff /> : <Pin />, tun: () => anheften(p) },
      { id: "duplizieren", text: t.profile.duplizieren, symbol: <Copy />, abgesetzt: true, tun: oeffnen("duplizieren") },
      { id: "teilen", text: t.gemein.teilen.menue, symbol: <Share2 />, tun: oeffnen("teilen") },
      { id: "exportieren", text: m.exportieren, symbol: <FileOutput />, tun: oeffnen("exportieren") },
      { id: "reparieren", text: t.profile.reparieren, symbol: <Wrench />, aus: beschaeftigt, tun: () => void reparieren(p.id, p.name) },
      {
        id: "loeschen",
        text: t.profile.loeschen,
        symbol: <Trash2 />,
        abgesetzt: true,
        gefahr: !p.is_standard_version,
        aus: p.is_standard_version || beschaeftigt,
        zusatz: p.is_standard_version ? t.profile.standardBleibt : undefined,
        tun: oeffnen("loeschen"),
      },
    ];
  };

  const knoten = (
    <>
      {menue && <Menue name={t.profile.mehrName(menue.profil.name)} an={menue.an} punkte={punkte(menue.profil)} zu={() => setMenue(null)} />}
      {offen && (
        <Suspense fallback={null}>
          <Dialoge key={`${offen.art}-${offen.id}`} art={offen.art} id={offen.id} bereich={offen.bereich} wechsel={(art) => setOffen({ art, id: offen.id })} zu={() => setOffen(null)} />
        </Suspense>
      )}
    </>
  );
  return { offen: menue?.profil.id ?? null, zeigen, umschalten, dialog, knoten };
}

/** Die drei Punkte */
export function Mehrknopf({ profil, menue }: { profil: Profil; menue: ReturnType<typeof useProfilmenue> }) {
  const t = useT();
  return (
    <Symbolknopf name={t.profile.mehrName(profil.name)} aria-haspopup="menu" aria-expanded={menue.offen === profil.id} onClick={(e) => menue.umschalten(profil, stelleVon(e.currentTarget))}>
      <Ellipsis />
    </Symbolknopf>
  );
}
