import { ChevronRight, FileArchive, KeyRound, MonitorDown, Package, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Dialog } from "../../bausteine/Dialog";
import { gehen } from "../../speicher/seiten";
import { useT } from "../../sprache";
import { sucherFuer } from "../mods/suchstand";
import Einloesen from "../../teilen/Einloesen";
import { Eigenes } from "./Eigenes";
import { erstellen, packWaehlen, type Weg } from "./einfuhr";
import { Launcher } from "./Launcher";

/** „Neues Profil“: erst der Weg, dann dessen Schritte */
export default function Erstellen({ weg }: { weg: Weg }) {
  if (weg === "eigen") return <Eigenes />;
  if (weg === "launcher") return <Launcher />;
  if (weg === "code") return <Einloesen />;
  return <Wege />;
}

function Wege() {
  const t = useT();
  const w = t.erstellenSeite.wege;
  const zeile = (symbol: ReactNode, name: string, text: string, tun: () => void) => (
    <li>
      <button type="button" onClick={tun}>
        {symbol}
        <span>
          <b>{name}</b>
          <small>{text}</small>
        </span>
        <ChevronRight aria-hidden />
      </button>
    </li>
  );
  const zumModpack = () => {
    sucherFuer().aendern({ art: "modpack" });
    erstellen(null);
    gehen("mods");
  };
  return (
    <Dialog titel={t.neu.titel} zu={() => erstellen(null)}>
      <div className="wege">
        <button type="button" className="weg-eigen" onClick={() => erstellen("eigen")} data-fokus>
          <i>
            <Plus aria-hidden />
          </i>
          <span>
            <b>{w.eigen}</b>
            <small>{w.eigenText}</small>
          </span>
          <ChevronRight aria-hidden />
        </button>
        <p className="leise">{w.oder}</p>
        <ul>
          {zeile(<Package aria-hidden />, w.modpack, w.modpackText, zumModpack)}
          {zeile(<FileArchive aria-hidden />, w.datei, w.dateiText, () => void packWaehlen())}
          {zeile(<KeyRound aria-hidden />, t.gemein.teilen.weg, t.gemein.teilen.wegText, () => erstellen("code"))}
          {zeile(<MonitorDown aria-hidden />, w.launcher, w.launcherText, () => erstellen("launcher"))}
        </ul>
      </div>
    </Dialog>
  );
}
