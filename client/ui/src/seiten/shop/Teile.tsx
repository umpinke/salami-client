import { Zustand } from "../../bausteine/Zustand";
import { Knopf } from "../../bausteine/Knopf";
import type { Buddyplatz, Emote, Guertel, Hut, Katalog, Teilart } from "../../bruecke/dienste";
import { useAnsicht } from "../../speicher/ansicht";
import { useT } from "../../sprache";
import type { Aussehen3d } from "./drei/bilder";
import { Motivbild, Raster, type Karte } from "./Karte";
import { bundlesSortiert, gehoert, liste, nameVon, PLAETZE, platzVon, traegt } from "./modell";
import { motivVon } from "./motive";
import { Preis } from "./Punkte";
import { hin, useShop } from "./useShop";

/** Hüte, Körper, Flügel, Buddys und Emotes: erst, was allen gehört, dann das Gesperrte in der Reihenfolge des Katalogs */
export function Teile({ katalog, art, aussehen, jetzt }: { katalog: Katalog; art: Teilart; aussehen: Aussehen3d | null; jetzt: number }) {
  const t = useT().shopSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const { angelegtes, belohnungen, quests } = useShop((s) => s.werte);
  const { wahl, nurMeine } = useShop();
  const bundles = bundlesSortiert(katalog.bundles, jetzt);
  const alle = liste(katalog, art);
  // Getragenes gehört dazu, auch wenn der Server gerade nicht sagt, ob es verdient ist.
  const meins = (id: string, reward?: string) => gehoert(reward, belohnungen ?? null, quests ?? null) || traegt(angelegtes ?? null, art, id) === true;
  const gezeigt = nurMeine ? alle.filter((x) => meins(x.id, x.reward)) : [...alle.filter((x) => !x.reward), ...alle.filter((x) => x.reward)];

  if (!alle.length) return <Zustand titel={t.leer} text={t.leerText} />;
  if (!gezeigt.length)
    return <Zustand titel={t.keineMeinen} text={t.keineMeinenText} knoepfe={<Knopf onClick={() => useShop.setState({ nurMeine: false })}>{t.alle}</Knopf>} />;

  const etikett = (x: (typeof alle)[number]) => (art === "hat" ? t.platz[platzVon(x as Hut)] : art === "belt" ? t.platz[(x as Guertel).slot ?? "hip"] : undefined);
  const notiz = (x: (typeof alle)[number]) => {
    if (x.reward) {
      const kaufbar = katalog.shop.find((i) => i.type === art && i.id === x.id);
      const b = bundles.find((y) => y.items.some((i) => i.type === art && i.id === x.id));
      return meins(x.id, x.reward) ? t.gehoertDir : kaufbar ? <Preis punkte={kaufbar.price} /> : b ? nameVon(b.names, sprache) : undefined;
    }
    if (art !== "emote") return t.fuerAlle;
    const { duration } = x as Emote;
    return duration ? t.emote.sekunden(duration.toLocaleString(sprache, { maximumFractionDigits: 1 })) : t.emote.dauerhaft;
  };
  return (
    <>
      {art === "buddy" && angelegtes?.buddies && <p className="shopsatz">{t.buddy.zaehler(angelegtes.buddies.length)}</p>}
      <Raster
        name={t.bereich[art]}
        gewaehlt={wahl}
        waehlen={(id) => hin({ wahl: id === wahl ? null : id })}
        karten={gezeigt.map((x): Karte => ({
          id: x.id,
          name: nameVon(x.names, sprache),
          notiz: notiz(x),
          etikett: etikett(x),
          gesperrt: !meins(x.id, x.reward),
          an: traegt(angelegtes ?? null, art, x.id) === true,
          bild: <Motivbild motiv={motivVon(art, x)} aussehen={aussehen} />,
        }))}
      />
    </>
  );
}

export function Mini({ platz, aussehen }: { platz: Buddyplatz; aussehen: Aussehen3d | null }) {
  const t = useT().shopSeite;
  const sitzt = useShop((s) => s.werte.mini);
  return (
    <>
      <p className="shopsatz">{t.mini.text}</p>
      <Raster
        name={t.bereich.mini}
        gewaehlt={platz}
        waehlen={(id) => hin({ wahl: id })}
        karten={PLAETZE.map((p) => ({ id: p, name: t.buddy.plaetzeLang[p], an: sitzt === p, bild: <Motivbild motiv={{ kennung: `mini/${p}`, mini: p }} aussehen={aussehen} /> }))}
      />
    </>
  );
}
