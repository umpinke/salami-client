import { useMemo } from "react";
import { Knopf } from "../../bausteine/Knopf";
import { Balken, Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import type { Bundle, Katalog } from "../../bruecke/dienste";
import { useAnsicht } from "../../speicher/ansicht";
import { melden } from "../../speicher/meldungen";
import { texte, useT } from "../../sprache";
import { ausruesten, datum } from "./Anprobe";
import type { Aussehen3d } from "./drei/bilder";
import { bundleCape } from "./capeliste";
import { Capebild, Motivbild, Raster, type Karte } from "./Karte";
import { bundlelage, bundlesSortiert, etappe, nameVon, setAnprobe, tageBis, teilVon } from "./modell";
import { motivVon } from "./motive";
import { anziehen } from "./Capes";
import { anmelden, hin, neuLaden, setzen, tun, useAngemeldet, useShop } from "./useShop";

/** Bundles mit eigenem Titelbild unter `public/bundle` */
const TITELBILDER = new Set(["silvester"]);

/** Kurz, wie lange es das Bundle noch gibt */
export function useBundlezeit() {
  const t = useT().shopSeite.bundles;
  const sprache = useAnsicht((s) => s.sprache);
  return (b: Bundle, jetzt: number): string => {
    const lage = bundlelage(b, jetzt);
    if (lage === "bald") return t.ab(datum(b.beginn, sprache));
    if (lage === "vorbei") return t.vorbei;
    if (b.ende === null) return t.dauer;
    return lage === "laeuft" ? t.noch(tageBis(b.ende, jetzt)) : t.nochAbholen(tageBis(b.abholbar_bis ?? b.ende, jetzt));
  };
}

export function gezeigtesBundle(k: Katalog | undefined, wunsch: string | null, jetzt: number): Bundle | null {
  if (!k) return null;
  return k.bundles.find((b) => b.id === wunsch) ?? bundlesSortiert(k.bundles, jetzt)[0] ?? null;
}

async function abholen(i: Bundle["items"][number], name: string) {
  await tun(`abholen:${i.quest}`, async () => {
    setzen("quests", await befehle.quest_abholen({ quest: i.quest }));
    // Erst jetzt nennt der Server Name und Bewegung des Capes.
    if (i.type === "cape") void neuLaden("galerie");
    const t = texte().shopSeite.bundles;
    const { type } = i;
    melden("gut", t.abgeholt(name), t.abgeholtMehr, type === "emote" ? undefined : type === "cape" ? i.cape ? { text: t.anziehen, tun: () => void anziehen(bundleCape(i, name, true, undefined, undefined)) } : undefined : { text: t.anziehen, tun: () => void ausruesten(type, i.id, name) });
  });
}

export function Bundles({ katalog, bundle, aussehen, jetzt }: { katalog: Katalog; bundle: Bundle | null; aussehen: Aussehen3d | null; jetzt: number }) {
  const { shopSeite: t, gemein } = useT();
  const sprache = useAnsicht((s) => s.sprache);
  const { quests, belohnungen, sammlung, galerie } = useShop((s) => s.werte);
  const questfehler = useShop((s) => s.fehler.quests);
  const { wahl, arbeitet } = useShop();
  const zeit = useBundlezeit();
  const angemeldet = useAngemeldet();
  const andere = useMemo(() => {
    const abholbar = (b: Bundle) => b.items.filter((i) => etappe(i, belohnungen ?? null, quests ?? null).art === "abholbar").length;
    const liste = bundlesSortiert(katalog.bundles, jetzt).filter((b) => b.id !== bundle?.id);
    return liste.map((b) => ({ b, bereit: abholbar(b) })).sort((x, y) => Number(y.bereit > 0) - Number(x.bereit > 0));
  }, [katalog.bundles, bundle, jetzt, belohnungen, quests]);

  if (!bundle) return <Zustand titel={t.bundles.keine} text={t.bundles.keineText} />;

  const lage = bundlelage(bundle, jetzt);
  const etappen = bundle.items.map((i) => ({ i, e: etappe(i, belohnungen ?? null, quests ?? null), name: nameVon(i.names, sprache) }));
  const bereit = etappen.filter((x) => x.e.art === "abholbar").length;
  const naechste = etappen.find((x) => x.e.art === "laeuft");
  const alles = etappen.every((x) => x.e.art === "meins");
  const satz = alles
    ? t.bundles.alles
    : lage === "bald"
      ? t.bundles.bald
      : lage === "vorbei"
        ? t.bundles.zuEnde
        : bereit
          ? t.bundles.bereit(bereit)
          : lage === "abholen"
            ? t.bundles.nurAbholen
            : naechste?.e.art === "laeuft"
              ? t.bundles.weiter(naechste.name, naechste.e.ziel - naechste.e.minuten)
              : null;

  const abholbaresZuerst = [...etappen].sort((x, y) => Number(y.e.art === "abholbar") - Number(x.e.art === "abholbar"));
  const karten = abholbaresZuerst.map(({ i, e, name }): Karte => {
    const teil = i.type === "cape" ? undefined : teilVon(katalog, i.type, i.id);
    return {
      id: `${i.type}/${i.id}`,
      name,
      farben: bundle.colors,
      bild:
        i.type === "cape" ? (
          <Capebild cape={bundleCape(i, name, e.art === "meins", sammlung, galerie)} />
        ) : (
          teil && <Motivbild motiv={motivVon(i.type, teil)} aussehen={aussehen} />
        ),
      gesperrt: e.art === "zu" || (e.art === "laeuft" && lage !== "laeuft"),
      notiz: e.art === "meins" ? t.gehoertDir : e.art === "zu" ? t.bundles.nach(e.ziel) : undefined,
      extra:
        e.art === "abholbar" ? (
          <Knopf stufe="haupt" className="etappe-abholen" aria-label={t.bundles.abholenName(name)} laedt={arbeitet === `abholen:${i.quest}`} onClick={() => void abholen(i, name)}>
            {t.bundles.abholen}
          </Knopf>
        ) : e.art === "laeuft" ? (
          <>
            <Balken name={t.bundles.standLang(e.minuten, e.ziel)} anteil={e.minuten / e.ziel} />
            <small aria-hidden>{t.bundles.stand(e.minuten, e.ziel)}</small>
          </>
        ) : undefined,
    };
  });

  return (
    <>
      {TITELBILDER.has(bundle.id) && <img className="bundletitel" src={`/bundle/${bundle.id}.webp`} alt="" draggable={false} />}
      <p className="shopsatz">{nameVon(bundle.texts, sprache)}</p>
      {!angemeldet ? (
        <Zaehlen text={quests?.lage === "abgelaufen" ? t.bundles.abgelaufen : t.bundles.abgemeldet} knopf={t.anmelden} tun={anmelden} />
      ) : quests?.lage === "aus" && !alles && lage !== "vorbei" ? (
        <Zaehlen
          titel={t.bundles.aus}
          text={gemein.spielzeit}
          knopf={t.bundles.einschalten}
          laedt={arbeitet === "quests"}
          tun={zaehlenEinschalten}
        />
      ) : questfehler && !quests ? (
        <p className="shopsatz" role="status">
          {t.bundles.standFehlt}{" "}
          <button type="button" className="textknopf" onClick={() => void neuLaden("quests")}>
            {t.nochmal}
          </button>
        </p>
      ) : (
        satz && (
          <p className="shopsatz" data-wichtig={bereit > 0 || undefined} role="status">
            {satz}
          </p>
        )
      )}
      <Raster name={nameVon(bundle.names, sprache)} art="etappen" karten={karten} gewaehlt={wahl} waehlen={(id) => hin({ wahl: id === wahl ? null : id })} />
      {andere.length > 0 && (
        <>
          <h2 className="shoptitel">{t.bundles.weitere}</h2>
          <Raster
            name={t.bundles.weitere}
            art="etappen"
            karten={andere.map(({ b, bereit }) => ({
              id: b.id,
              name: nameVon(b.names, sprache),
              notiz: bereit ? gemein.leiste.imShopAbholbar(bereit) : `${t.bundles.teile(b.items.length)}, ${zeit(b, jetzt)}`,
              farben: b.colors,
              bild: <Motivbild motiv={{ kennung: `set/${b.id}`, stuecke: setAnprobe(katalog, b) }} aussehen={aussehen} />,
            }))}
            waehlen={(id) => {
              hin({ bundle: id });
              document.querySelector(".shopliste")?.scrollTo({ top: 0 });
              document.querySelector<HTMLElement>(".shopband h1")?.focus({ preventScroll: true });
            }}
          />
        </>
      )}
    </>
  );
}

export const zaehlenEinschalten = () =>
  void tun("quests", async () => {
    await befehle.quests_schalten({ an: true });
    melden("gut", texte().shopSeite.bundles.eingeschaltet);
    await neuLaden("quests");
  });

export function Zaehlen({ titel, text, knopf, laedt, tun: tunJetzt }: { titel?: string; text: string; knopf: string; laedt?: boolean; tun: () => void }) {
  return (
    <div className="shopkasten">
      <div>
        {titel && <h2>{titel}</h2>}
        <p>{text}</p>
      </div>
      <Knopf laedt={laedt} onClick={tunJetzt}>
        {knopf}
      </Knopf>
    </div>
  );
}
