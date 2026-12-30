import { Cat, Clock, CloudOff, Crown, Feather, Gift, Hand, Shirt, ShoppingBag, UsersRound, type LucideIcon } from "lucide-react";
import { lazy, Suspense, useLayoutEffect, useMemo, useState } from "react";
import { Knopf } from "../../bausteine/Knopf";
import { Umschalter } from "../../bausteine/Schalter";
import { Zustand } from "../../bausteine/Zustand";
import type { Buddyplatz, Bundleteil, Emote, Shopteil } from "../../bruecke/dienste";
import { useJetzt } from "../../rahmen/Laeufe";
import { Scheibe } from "../../scheibe/Scheibe";
import { METZGER, skinMalen } from "../../skin3d/beispiel";
import { useAnsicht } from "../../speicher/ansicht";
import { melden } from "../../speicher/meldungen";
import { useOrt } from "../../speicher/seiten";
import { texte, useT } from "../../sprache";
import { useEreignis } from "../profil/arbeit";
import { Punkt } from "../quests/Torte";
import { buddyplatz, Emoteschild, Minischild, Outfitschild, Schild, Setschild, Teilschild } from "./Anprobe";
import { Bundles, gezeigtesBundle, useBundlezeit } from "./Bundles";
import { Capedialoge, type Capedialog } from "./Capedialoge";
import { bundleCape, eigeneCapes, galerieCapes, getragenesCape, salamiCapes, wartendeCapes } from "./capeliste";
import { Capes, Capeschild } from "./Capes";
import { Buehne, type Aufstellung } from "./drei/Buehne";
import type { Aussehen3d } from "./drei/bilder";
import { anprobieren, BEREICHE, gehoert, meinTeil, nameVon, outfit, PLAETZE, setAnprobe, stueckVon, teilVon, type Bereich } from "./modell";
import { Mini, Teile } from "./Teile";
import { Punkte } from "./Punkte";
import { capeAusDatei, hin, neuLaden, ortZeigen, tun, useAngemeldet, useLange, useShop, useShopladen, type Capereiter } from "./useShop";
import "../../stil/shop.css";

const Editor = lazy(() => import("./editor/Editor"));

/** Kleiderbügel; den gibt es bei den Symbolen sonst nicht. */
function Buegel() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 6a2 2 0 1 1 3 1.7c-.6.4-1 .9-1 1.6v.4" />
      <path d="m12 9.7 8.2 5.6c1.3.9.7 2.7-.9 2.7H4.7c-1.6 0-2.2-1.8-.9-2.7z" />
      <path d="M8 18v2.5h8V18" />
    </svg>
  );
}

const SYMBOLE: Record<Bereich, LucideIcon | typeof Buegel> = { bundles: Gift, punkte: ShoppingBag, capes: Buegel, hat: Crown, belt: Shirt, wings: Feather, buddy: Cat, emote: Hand, mini: UsersRound };

export default function Shop() {
  const alles = useT();
  const t = alles.shopSeite;
  useShopladen();
  const s = useShop();
  const ort = useOrt();
  // Zurück und Vor gehen durch die Bereiche.
  useLayoutEffect(() => ortZeigen(ort), [ort]);
  // Was hier sonst abgelegt wird, erklärt `Ablage`.
  useEreignis("ablage", ({ art, dateien }) => {
    const bild = dateien.find((d) => d.art === "bild" || d.art === "skin");
    if (art !== "abgelegt" || !bild || document.querySelector("dialog[open]")) return;
    if (useShop.getState().arbeitet) return melden("hinweis", texte().erstellenSeite.ablage.laeuftNoch, texte().erstellenSeite.ablage.laeuftNochText);
    void tun("cape-neu", () => capeAusDatei(bild.datei));
  });
  const { katalog, angelegtes, belohnungen, sammlung, galerie, aussehen } = s.werte;
  const sprache = useAnsicht((a) => a.sprache);
  const jetzt = useJetzt(true);
  const zeit = useBundlezeit();
  const angemeldet = useAngemeldet();
  const [offen, setOffen] = useState<Capedialog | null>(null);
  const [standard] = useState(() => skinMalen(METZGER));

  // Der eigene Skin kommt manchmal spät; nach kurzem Warten reicht der Beispielskin.
  const wartet = angemeldet && !aussehen && !s.fehler.aussehen;
  const zuLange = useLange(wartet, 1500);
  const [bild, arme] = [aussehen?.skin ?? standard, aussehen?.skin ? aussehen.arme : ("classic" as const)];
  const aussehen3d = useMemo<Aussehen3d | null>(() => (wartet && !zuLange ? null : { bild, arme }), [wartet, zuLange, bild, arme]);

  const veraltet = useLange(!!katalog && katalog.stand !== "frisch", 4000);
  const { bereich, wahl } = s;
  const bundle = gezeigtesBundle(katalog, s.bundle, jetzt);

  // Nach einem Kontowechsel darf man vielleicht nicht mehr prüfen.
  const pruefliste = s.werte.pruefliste ?? null;
  const reiter: Capereiter = s.capes === "pruefen" && !pruefliste ? "salami" : s.capes;
  const capes = useMemo(() => {
    if (reiter === "salami") return salamiCapes(t.capes, sprache, sammlung, galerie, belohnungen);
    if (reiter === "eigene") return eigeneCapes(sammlung);
    return reiter === "pruefen" ? wartendeCapes(t.capes, pruefliste ?? []) : galerieCapes(t.capes, sammlung, galerie);
  }, [reiter, t, sprache, sammlung, galerie, belohnungen, pruefliste]);
  const cape = bereich === "capes" ? (capes.find((c) => c.id === wahl) ?? capes.find((c) => c.an) ?? capes[0] ?? null) : null;
  const getragen = getragenesCape(sammlung);
  const mojang = aussehen?.capes.find((c) => c.aktiv);
  const minecraft = mojang?.bild ? { kennung: `mojang:${mojang.id}`, bild: mojang.bild } : null;

  // ------------------------------------------------------------ Was die Figur zeigt
  const traegt = outfit(katalog ?? null, angelegtes ?? null);
  const basis: Aufstellung = { stuecke: traegt, umhang: getragen ?? minecraft, ruecken: "umhang", emote: null, mini: null, blick: { art: "ganz" } };
  let aufstellung = basis;
  let schild = <Schild titel={t.laedt} />;
  // Hier stehen alle Arten in einer Liste; die Wahl nennt auch die Art.
  const gemischt = bereich === "bundles" || bereich === "punkte";
  const [artImBundle, idImBundle = ""] = gemischt && wahl ? wahl.split("/") : [];
  const auswahl = bereich === "bundles" ? bundle?.items : bereich === "punkte" ? katalog?.shop : undefined;
  const imBundle = (auswahl as (Bundleteil | Shopteil)[] | undefined)?.find((i) => i.type === artImBundle && i.id === idImBundle);
  const meins = !!imBundle && ("quest" in imBundle ? meinTeil(imBundle, belohnungen ?? null, s.werte.quests ?? null) : gehoert(imBundle.reward, belohnungen ?? null, s.werte.quests ?? null));
  const capeImBundle =
    imBundle?.type === "cape" ? bundleCape(imBundle, nameVon(imBundle.names, sprache), meins, sammlung, galerie) : null;
  const art = gemischt ? (imBundle && imBundle.type !== "cape" ? imBundle.type : null) : bereich === "capes" || bereich === "mini" ? null : bereich;
  const id = gemischt ? idImBundle : (wahl ?? "");
  const teil = katalog && art && id ? teilVon(katalog, art, id) : undefined;

  if (katalog) {
    if (bereich === "capes" || capeImBundle) {
      const gewaehlt = cape ?? capeImBundle;
      if (gewaehlt) {
        // Flügel und Rucksäcke verdecken sonst das Cape.
        const frei = traegt.filter((x) => x.art !== "wings" && !(x.art === "belt" && x.teil.slot === "back"));
        aufstellung = { ...basis, stuecke: frei, umhang: gewaehlt.umhang ?? minecraft, ruecken: s.ruecken, blick: { art: "cape" } };
        schild = <Capeschild cape={gewaehlt} oeffnen={setOffen} />;
      } else {
        schild = <Outfitschild katalog={katalog} cape={null} />;
      }
    } else if (bereich === "mini") {
      const platz = PLAETZE.find((p) => p === wahl) ?? s.werte.mini ?? "shoulder";
      aufstellung = { ...basis, stuecke: traegt.filter((x) => x.art !== "buddy" || x.platz !== platz), mini: platz, blick: { art: "mini" } };
      schild = <Minischild platz={platz} />;
    } else if (teil && art === "emote") {
      aufstellung = { ...basis, emote: teil as Emote, blick: { art: "emote", emote: teil as Emote } };
      schild = <Emoteschild katalog={katalog} emote={teil as Emote} jetzt={jetzt} />;
    } else if (teil && art && art !== "emote") {
      const stueck = stueckVon(katalog, art, teil.id, art === "buddy" ? (s.platz ?? buddyplatz(angelegtes, teil.id)) : undefined);
      if (stueck) {
        const verdeckt = art === "belt" || art === "wings";
        aufstellung = { ...basis, stuecke: anprobieren(traegt, stueck), umhang: verdeckt ? null : basis.umhang, blick: { art: "stueck", stueck } };
        schild = <Teilschild katalog={katalog} art={art} teil={teil} stueck={stueck} jetzt={jetzt} />;
      }
    } else if (bereich === "bundles" && bundle) {
      aufstellung = { ...basis, stuecke: setAnprobe(katalog, bundle), umhang: null };
      schild = <Setschild katalog={katalog} bundle={bundle} />;
    } else {
      schild = <Outfitschild katalog={katalog} cape={sammlung?.selected ? (capename(sammlung.selected, sammlung.capes) ?? t.capes[sammlung.selected === "builtin:neon" ? "neon" : "prisma"]) : null} />;
    }
  }

  const titel = bereich === "bundles" && bundle ? nameVon(bundle.names, sprache) : t.bereich[bereich];
  const gezeigt = capeImBundle ? capeImBundle.name : bereich === "capes" ? cape?.name : teil ? nameVon(teil.names, sprache) : bereich === "bundles" && bundle ? titel : t.duTraegst;

  return (
    <div className="shopseite">
      <header className="shopband auf-band">
        <h1 tabIndex={-1} data-lang={titel.length > 14 || undefined}>
          {titel}
        </h1>
        {katalog && bereich === "bundles" && bundle && (
          <p className="shopzeit">
            <Clock aria-hidden />
            {zeit(bundle, jetzt)}
          </p>
        )}
        {bereich === "punkte" && s.werte.quests?.lage === "an" && (
          <p className="shopzeit">
            <Punkt />
            {t.punkte.guthaben(s.werte.quests.quests.guthaben.toLocaleString(sprache))}
          </p>
        )}
        {katalog && bereich === "capes" && (
          <Umschalter<Capereiter>
            name={t.capes.reiter}
            wert={reiter}
            liste={[
              { wert: "salami", text: t.capes.salami },
              { wert: "eigene", text: t.capes.eigene },
              { wert: "galerie", text: t.capes.galerie },
              ...(pruefliste ? [{ wert: "pruefen" as const, text: t.capes.pruefen.reiter, anzahl: pruefliste.length || undefined }] : []),
            ]}
            aendern={(r) => hin({ capes: r })}
          />
        )}
        {katalog && !["bundles", "punkte", "capes", "mini"].includes(bereich) && (
          <Umschalter
            name={t.zeigen}
            wert={s.nurMeine ? "meine" : "alle"}
            liste={[
              { wert: "alle", text: t.alle },
              { wert: "meine", text: t.meine },
            ]}
            aendern={(w) => useShop.setState({ nurMeine: w === "meine" })}
          />
        )}
      </header>

      <nav className="shopnav" aria-label={t.auswahl}>
        {BEREICHE.map((b) => {
          const Symbol = SYMBOLE[b];
          return (
            <button key={b} type="button" aria-current={b === bereich ? "true" : undefined} onClick={() => hin({ bereich: b, bundle: null })}>
              <Symbol aria-hidden />
              {t.bereich[b]}
              {b === "capes" && !!pruefliste?.length && (
                <span className="zahl" aria-label={t.capes.pruefen.warten(pruefliste.length)}>
                  {pruefliste.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Neuer Bereich, neue Liste: Sie beginnt oben. */}
      <main className="shopliste" key={`${bereich}/${reiter}`}>
        {veraltet && (
          <p className="shopstand" role="status">
            <CloudOff aria-hidden />
            <span>
              {t.gespeichert}{" "}
              <button type="button" className="textknopf" onClick={() => void neuLaden("katalog")}>
                {t.nochmal}
              </button>
            </span>
          </p>
        )}
        {!katalog ? (
          s.fehler.katalog ? (
            <Zustand fehler titel={s.fehler.katalog.titel} text={s.fehler.katalog.text} knoepfe={<Knopf onClick={() => void neuLaden("katalog")}>{t.nochmal}</Knopf>} />
          ) : (
            <Zustand laedt titel={t.laedt} />
          )
        ) : bereich === "bundles" ? (
          <Bundles katalog={katalog} bundle={bundle} aussehen={aussehen3d} jetzt={jetzt} />
        ) : bereich === "punkte" ? (
          <Punkte katalog={katalog} aussehen={aussehen3d} />
        ) : bereich === "capes" ? (
          <Capes reiter={reiter} capes={capes} gewaehlt={cape?.id ?? null} oeffnen={setOffen} />
        ) : bereich === "mini" ? (
          <Mini platz={(wahl as Buddyplatz | null) ?? "shoulder"} aussehen={aussehen3d} />
        ) : (
          <Teile katalog={katalog} art={bereich} aussehen={aussehen3d} jetzt={jetzt} />
        )}
      </main>

      <aside className="anprobe">
        <div className="anprobe-buehne auf-band">
          <Scheibe />
          {aussehen3d && <Buehne name={t.figur(gezeigt ?? t.duTraegst)} aussehen={aussehen3d} aufstellung={aufstellung} />}
        </div>
        {katalog && schild}
      </aside>

      {offen?.art === "editor" ? (
        <Suspense fallback={null}>
          <Editor cape={offen.cape} aussehen={aussehen3d ?? { bild, arme }} zu={() => setOffen(null)} />
        </Suspense>
      ) : (
        offen && <Capedialoge offen={offen} zu={() => setOffen(null)} />
      )}
    </div>
  );
}

const capename = (id: string, capes: { id: string; name: string }[]) => capes.find((c) => c.id === id)?.name;
