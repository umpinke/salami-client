import type { Bereich, Plattform } from "../../bruecke/typen";
import { useOrt } from "../../speicher/seiten";
import { useDaten } from "../../speicher/daten";
import { useT } from "../../sprache";
import { Detail, Zurueck } from "./Detail";
import { ARTEN } from "./gemeinsam";
import { Suche } from "./Suche";

const istPlattform = (q: string): q is Plattform => q === "modrinth" || q === "curse_forge";

/** Die Suche für ein bestimmtes Profil als eigene Seite */
function ImProfil({ id }: { id: string }) {
  const t = useT().modsSeite;
  const name = useDaten((s) => s.profile?.find((p) => p.id === id)?.name);
  if (!name) return <Suche />;
  return (
    <div className="moddetail">
      <section className="modband auf-band">
        <Zurueck />
        <h1 title={name}>{t.imProfil(name)}</h1>
      </section>
      <div className="modimprofil">
        <Suche profil={id} />
      </div>
    </div>
  );
}

export default function Mods() {
  const ort = useOrt();
  if (ort.seite !== "mods") return null;
  const { projekt: p, zielprofil } = ort;
  if (p && istPlattform(p.quelle)) {
    const art = ARTEN.find((a) => a === p.art) as Bereich | undefined;
    return <Detail key={`${p.quelle}/${p.id}/${p.versionen}`} plattform={p.quelle} id={p.id} art={art} versionenZuerst={p.versionen} zielprofil={zielprofil} />;
  }
  return zielprofil ? <ImProfil id={zielprofil} /> : <Suche />;
}
