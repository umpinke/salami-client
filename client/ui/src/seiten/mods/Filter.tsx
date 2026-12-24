import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Suche as Suchfeld } from "../../bausteine/Feld";
import { befehle } from "../../bruecke/befehle";
import type { Bereich, Kategorie, Lader, Plattform, Profil } from "../../bruecke/typen";
import { useT } from "../../sprache";
import { LADER } from "../gemeinsam";
import { kategoriename, useMinecraftVersionen } from "./gemeinsam";
import type { Sucher, Suchstand } from "./suchstand";

function Gruppe({ name, anzahl, offen: anfangs, children }: { name: string; anzahl: number; offen?: boolean; children: ReactNode }) {
  const [offen, setOffen] = useState(anfangs || anzahl > 0);
  const id = useId();
  return (
    <section className="modfilter-gruppe">
      <h2>
        <button type="button" aria-expanded={offen} aria-controls={id} onClick={() => setOffen(!offen)}>
          {name}
          {anzahl > 0 && <small>{anzahl}</small>}
          <ChevronDown aria-hidden />
        </button>
      </h2>
      <div id={id} hidden={!offen}>
        {children}
      </div>
    </section>
  );
}

function Wahlpunkt({ text, an, tun }: { text: string; an: boolean; tun: () => void }) {
  return (
    <button type="button" className="modfilter-punkt" role="checkbox" aria-checked={an} onClick={tun}>
      <span>{text}</span>
      {an && <Check aria-hidden />}
    </button>
  );
}

/** Je Plattform und Art einmal je Sitzung geladen */
const kategorienLager = new Map<string, Promise<Kategorie[]>>();
function kategorienHolen(plattform: Plattform, bereich: Bereich): Promise<Kategorie[]> {
  const name = `${plattform}/${bereich}`;
  let da = kategorienLager.get(name);
  if (!da) {
    da = befehle.plattform_kategorien({ plattform, bereich });
    kategorienLager.set(name, da);
    da.catch(() => kategorienLager.delete(name));
  }
  return da;
}

/** `null`: lädt noch, `"fehler"`: nicht zu bekommen */
export function useKategorien(plattform: Plattform, bereich: Bereich, aus: boolean): Kategorie[] | "fehler" | null {
  const [stand, setStand] = useState<{ name: string; liste: Kategorie[] | "fehler" } | null>(null);
  const name = `${plattform}/${bereich}`;
  useEffect(() => {
    if (aus) return;
    let da = true;
    kategorienHolen(plattform, bereich).then(
      (liste) => da && setStand({ name, liste }),
      () => da && setStand({ name, liste: "fehler" }),
    );
    return () => {
      da = false;
    };
  }, [plattform, bereich, name, aus]);
  return stand?.name === name ? stand.liste : null;
}

const umlegen = <W,>(liste: W[], wert: W) => (liste.includes(wert) ? liste.filter((x) => x !== wert) : [...liste, wert]);
const KURZ = 5;

function Versionen({ stand, sucher }: { stand: Suchstand; sucher: Sucher }) {
  const t = useT().modsSeite;
  const alle = useMinecraftVersionen();
  const [suche, setSuche] = useState("");
  const [ganz, setGanz] = useState(false);
  const wort = suche.trim();
  const treffer = wort ? alle.filter((v) => v.startsWith(wort)) : ganz ? alle : [...new Set([...alle.slice(0, KURZ), ...stand.minecraft])];
  return (
    <>
      <Suchfeld name={t.versionSuchen} wert={suche} aendern={setSuche} />
      <div className="modfilter-liste">
        {treffer.map((v) => (
          <Wahlpunkt key={v} text={v} an={stand.minecraft.includes(v)} tun={() => sucher.aendern({ minecraft: umlegen(stand.minecraft, v) })} />
        ))}
        {!treffer.length && wort && <p>{t.versionKeine}</p>}
      </div>
      {!wort && !ganz && alle.length > KURZ && (
        <button type="button" className="textknopf" onClick={() => setGanz(true)}>
          {t.mehrVersionen}
        </button>
      )}
    </>
  );
}

const LADERLISTE: Lader[] = ["fabric", "neoforge", "forge", "quilt"];

export function Filter({ stand, sucher, profil, kategorien }: { stand: Suchstand; sucher: Sucher; profil?: Profil; kategorien: Kategorie[] | "fehler" | null }) {
  const t = useT();
  const m = t.modsSeite;
  const mitLader = stand.art === "mod" || stand.art === "modpack";
  const gruppen = Array.isArray(kategorien) ? [...new Set(kategorien.map((k) => k.gruppe))] : [];
  return (
    <aside className="modfilter" aria-label={m.filter}>
      {profil ? (
        <p className="modfilter-profil">{mitLader && profil.loader !== "vanilla" ? m.profilfilter(profil.game_version, LADER[profil.loader]) : m.profilfilterVersion(profil.game_version)}</p>
      ) : (
        <Gruppe name={m.versionen} anzahl={stand.minecraft.length} offen>
          <Versionen stand={stand} sucher={sucher} />
        </Gruppe>
      )}
      {mitLader && !profil && (
        <Gruppe name={m.loader} anzahl={stand.lader.length} offen>
          <div className="modfilter-liste">
            {LADERLISTE.map((l) => (
              <Wahlpunkt key={l} text={LADER[l]} an={stand.lader.includes(l)} tun={() => sucher.aendern({ lader: umlegen(stand.lader, l) })} />
            ))}
          </div>
        </Gruppe>
      )}
      {kategorien === "fehler" ? (
        <Gruppe name={m.kategorienTitel} anzahl={0}>
          <p>{m.kategorienFehler}</p>
        </Gruppe>
      ) : (
        gruppen.map((g) => {
          const liste = (kategorien as Kategorie[]).filter((k) => k.gruppe === g);
          return (
            <Gruppe key={`${stand.art}/${g}`} name={(g && m.gruppen[g]) || m.kategorienTitel} anzahl={liste.filter((k) => stand.kategorien.includes(k.id)).length} offen={!!profil}>
              <div className="modfilter-liste">
                {liste.map((k) => (
                  <Wahlpunkt
                    key={k.id}
                    text={kategoriename(k.name, t)}
                    an={stand.kategorien.includes(k.id)}
                    tun={() => sucher.aendern({ kategorien: umlegen(stand.kategorien, k.id) })}
                  />
                ))}
              </div>
            </Gruppe>
          );
        })
      )}
      {stand.quelle === "modrinth" && mitLader && (
        <Gruppe name={m.umgebung} anzahl={stand.seite ? 1 : 0}>
          <div className="modfilter-liste">
            {(["client", "server"] as const).map((s) => (
              <Wahlpunkt key={s} text={m[s]} an={stand.seite === s} tun={() => sucher.aendern({ seite: stand.seite === s ? null : s })} />
            ))}
          </div>
        </Gruppe>
      )}
    </aside>
  );
}
