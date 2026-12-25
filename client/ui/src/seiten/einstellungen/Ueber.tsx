import { ExternalLink } from "lucide-react";
import { Knopf } from "../../bausteine/Knopf";
import { befehle } from "../../bruecke/befehle";
import { fehlerMelden, useDaten } from "../../speicher/daten";
import { useT } from "../../sprache";
import { Abschnitt, Zeile } from "./teile";

const QUELLTEXT = "https://github.com/umpinke/salami-client";
const GPL = "https://www.gnu.org/licenses/gpl-3.0.html";
const MITWIRKENDE = "Umpinke";

/** Was in der Oberfläche steckt */
const TEILE = [
  ["Tauri", "MIT / Apache-2.0"],
  ["React", "MIT"],
  ["three.js", "MIT"],
  ["Zustand", "MIT"],
  ["TanStack Virtual", "MIT"],
  ["Lucide", "ISC"],
  ["marked", "MIT"],
  ["DOMPurify", "Apache-2.0 / MPL-2.0"],
  ["Opus (@evan/opus)", "MIT / BSD-3-Clause"],
  ["Archivo", "SIL OFL 1.1"],
] as const;
const SYSTEM = { linux: "Linux", windows: "Windows", macos: "macOS" } as const;

export function Ueber() {
  const u = useT().dialogSeiten.einstellungen.ueber;
  const programm = useDaten((s) => s.programm);
  const link = (url: string) => void befehle.link_oeffnen({ url }).catch(fehlerMelden);
  return (
    <>
      <Abschnitt titel="Salami Client">
        <Zeile name={u.fassung} text={u.fassungText} auch="Version" stand={programm && `${programm.version}, ${SYSTEM[programm.system]}`}>
          <img className="elogo" src="/logo.png" alt="" />
        </Zeile>
        <Zeile name={u.mitwirkende} text={u.mitwirkendeText} auch="Credits" stand={MITWIRKENDE} />
      </Abschnitt>
      <Abschnitt titel={u.rechtliches}>
        <Zeile name={u.herkunft} text={u.herkunftText} auch="NoRisk GPL" stand={u.herkunftStand}>
          <Knopf symbol={<ExternalLink aria-hidden />} onClick={() => link(QUELLTEXT)}>
            {u.quelltext}
          </Knopf>
        </Zeile>
        <Zeile name={u.lizenz} text={u.lizenzText} stand="GNU GPL 3.0">
          <Knopf symbol={<ExternalLink aria-hidden />} onClick={() => link(GPL)}>
            {u.lizenzLesen}
          </Knopf>
        </Zeile>
        <Zeile
          name={u.teile}
          text={u.teileText}
          auch="Open Source"
          unten={
            <dl className="eteile">
              {TEILE.map(([name, lizenz]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{lizenz}</dd>
                </div>
              ))}
            </dl>
          }
        />
        <Zeile name="Minecraft" text={u.minecraftText} auch="Mojang Microsoft" stand={u.minecraft} />
      </Abschnitt>
    </>
  );
}
