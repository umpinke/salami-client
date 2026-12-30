import { Copy, Trash2, X } from "lucide-react";
import type { ReactNode } from "react";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Umschalter } from "../../bausteine/Schalter";
import { befehle } from "../../bruecke/befehle";
import type { Anlegeschritt, Buddyplatz, Bundle, Emote, Katalog, Tragbar } from "../../bruecke/dienste";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden, useDaten } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { gehen } from "../../speicher/seiten";
import { texte, useT } from "../../sprache";
import type { Stueck } from "./drei/puppe";
import { anlegen, gehoert, gehtAb, HOECHSTENS_BUDDYS, herkunft, meinTeil, nameVon, outfit, PLAETZE, setAnprobe, traegt, type Teil } from "./modell";
import { Kauf } from "./Punkte";
import { anmelden, hin, setzen, tun, useAngemeldet, useShop } from "./useShop";

export const datum = (zeit: number, sprache: string) => new Intl.DateTimeFormat(sprache, { day: "numeric", month: "long" }).format(zeit);

async function aendern(schritte: Anlegeschritt[], danach: string) {
  await tun("anlegen", async () => {
    setzen("angelegtes", await befehle.angelegtes_aendern({ schritte }));
    melden("gut", danach, useDaten.getState().laeufe.length ? texte().shopSeite.imSpiel : undefined);
  });
}

export function ausruesten(teil: Tragbar, id: string, name: string, platz?: Buddyplatz) {
  return aendern([anlegen(teil, id, platz)], texte().shopSeite.angelegt(name));
}
const ablegen = (teil: Tragbar, id: string, name: string) => aendern([{ art: "ablegen", teil, id }], texte().shopSeite.abgelegt(name));

/** Fläche unter der Figur: was gewählt ist und was man damit machen kann */
export function Schild({ titel, children, outfit: zurueck }: { titel: string; children?: ReactNode; outfit?: boolean }) {
  const t = useT().shopSeite;
  return (
    <section className="schild">
      <div className="schild-kopf">
        <h2 aria-live="polite">{titel}</h2>
        {zurueck && (
          <button type="button" className="textknopf" onClick={() => hin({})}>
            {t.zumOutfit}
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

/** Woher ein gesperrtes Teil kommt und wohin es dafür geht */
export function Sperre({ katalog, art, id, jetzt }: { katalog: Katalog; art: Parameters<typeof herkunft>[1]; id: string; jetzt: number }) {
  const t = useT().shopSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const { quests, belohnungen } = useShop((s) => s.werte);
  const imBundle = useShop((s) => s.bereich === "bundles");
  const h = herkunft(katalog, art, id, quests ?? null, jetzt);
  if (h?.art === "punkte") return <Kauf teil={h.teil} />;
  const text = !h
    ? t.sperre.nichts
    : h.art === "quest"
      ? t.sperre.quest
      : h.lage === "laeuft"
        ? t.sperre.laeuft(nameVon(h.bundle.names, sprache), h.minuten)
        : h.lage === "bald"
          ? t.sperre.bald(nameVon(h.bundle.names, sprache), datum(h.bundle.beginn, sprache))
          : t.sperre[h.lage](nameVon(h.bundle.names, sprache));
  return (
    <>
      <p>{text}</p>
      {belohnungen?.stand === "unbekannt" && <p>{t.nichtEntschieden}</p>}
      {h?.art === "quest" && (
        <Knopf className="schild-knopf" onClick={() => gehen("quests")}>
          {t.sperre.zuQuests}
        </Knopf>
      )}
      {h?.art === "bundle" && !imBundle && h.lage !== "vorbei" && (
        <Knopf className="schild-knopf" onClick={() => hin({ bereich: "bundles", bundle: h.bundle.id })}>
          {t.sperre.zumBundle}
        </Knopf>
      )}
    </>
  );
}

/** Der Platz, den ein Buddy bekommt, wenn niemand einen aussucht */
export function buddyplatz(a: { buddies: { id: string; place: Buddyplatz }[] | null; place: Buddyplatz } | undefined, id: string): Buddyplatz {
  const da = a?.buddies ?? [];
  const seiner = da.find((b) => b.id === id)?.place;
  if (seiner) return seiner;
  const frei = (p: Buddyplatz) => !da.some((b) => b.place === p);
  const ueblich = a?.place ?? "shoulder";
  return frei(ueblich) || da.length >= HOECHSTENS_BUDDYS ? ueblich : (PLAETZE.find(frei) ?? ueblich);
}

/** Schild für ein Teil, das man anlegen kann */
export function Teilschild({ katalog, art, teil, stueck, jetzt }: { katalog: Katalog; art: Tragbar; teil: Teil; stueck: Stueck; jetzt: number }) {
  const t = useT().shopSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const { angelegtes, belohnungen, quests } = useShop((s) => s.werte);
  const arbeitet = useShop((s) => s.arbeitet);
  const angemeldet = useAngemeldet();
  const name = nameVon(teil.names, sprache);
  const an = traegt(angelegtes ?? null, art, teil.id) === true;
  const offen = gehoert(teil.reward, belohnungen ?? null, quests ?? null);
  const alles = outfit(katalog, angelegtes ?? null);
  const ab = gehtAb(alles, stueck).map((s) => nameVon(s.teil.names, sprache));
  const platz = stueck.art === "buddy" ? stueck.platz : null;
  const buddys = angelegtes?.buddies ?? [];
  const sitzt = buddys.find((b) => b.id === teil.id)?.place;
  const voll = platz !== null && !sitzt && buddys.length >= HOECHSTENS_BUDDYS && !buddys.some((b) => b.place === platz);
  const zieht = platz !== null && an && sitzt !== platz;

  return (
    <Schild titel={name} outfit>
      {platz && (
        <Umschalter
          name={t.buddy.platz}
          wert={platz}
          liste={PLAETZE.map((p) => ({ wert: p, text: t.buddy.plaetze[p] }))}
          aendern={(p) => useShop.setState({ platz: p })}
        />
      )}
      {!offen ? (
        <Sperre katalog={katalog} art={art} id={teil.id} jetzt={jetzt} />
      ) : !angemeldet ? (
        <>
          <p>{t.anmeldenText}</p>
          <Knopf stufe="haupt" className="schild-knopf" onClick={anmelden}>
            {t.anmelden}
          </Knopf>
        </>
      ) : an && !zieht ? (
        <Knopf className="schild-knopf" laedt={arbeitet === "anlegen"} onClick={() => void ablegen(art, teil.id, name)}>
          {t.ablegen}
        </Knopf>
      ) : (
        <>
          {voll ? <p>{t.buddy.voll}</p> : ab.length > 0 && <p>{t.gehtAb(new Intl.ListFormat(sprache).format(ab))}</p>}
          <Knopf stufe="haupt" className="schild-knopf" disabled={voll} laedt={arbeitet === "anlegen"} onClick={() => void ausruesten(art, teil.id, name, platz ?? undefined)}>
            {zieht ? t.buddy.hierhin : t.ausruesten}
          </Knopf>
        </>
      )}
    </Schild>
  );
}

export function Emoteschild({ katalog, emote, jetzt }: { katalog: Katalog; emote: Emote; jetzt: number }) {
  const t = useT().shopSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const { belohnungen, quests } = useShop((s) => s.werte);
  const befehl = `/salami emote ${emote.id}`;
  const kopieren = () =>
    befehle
      .text_kopieren({ text: befehl })
      .then(() => melden("gut", t.emote.kopiert))
      .catch(fehlerMelden);
  return (
    <Schild titel={nameVon(emote.names, sprache)} outfit>
      {gehoert(emote.reward, belohnungen ?? null, quests ?? null) ? (
        <>
          <p>{t.emote.text}</p>
          <div className="schild-befehl">
            <code>{befehl}</code>
            <Symbolknopf name={t.emote.kopieren} onClick={() => void kopieren()}>
              <Copy />
            </Symbolknopf>
          </div>
        </>
      ) : (
        <>
          <Sperre katalog={katalog} art="emote" id={emote.id} jetzt={jetzt} />
          <p>{t.emote.textGesperrt}</p>
        </>
      )}
    </Schild>
  );
}

export function Minischild({ platz }: { platz: Buddyplatz }) {
  const t = useT().shopSeite;
  const sitzt = useShop((s) => s.werte.mini);
  const arbeitet = useShop((s) => s.arbeitet);
  const laeuft = useDaten((s) => s.laeufe.length > 0);
  const an = sitzt === platz;
  const setzeMini = (neu: Buddyplatz | null) =>
    void tun("mini", async () => {
      await befehle.mini_me_setzen({ platz: neu });
      setzen("mini", neu);
      melden("gut", neu ? t.mini.an : t.mini.aus, laeuft ? t.mini.erstDann : undefined);
    });
  return (
    <Schild titel={t.buddy.plaetzeLang[platz]}>
      <p>{laeuft ? t.mini.erstDann : t.mini.gilt}</p>
      <Knopf stufe={an ? undefined : "haupt"} className="schild-knopf" disabled={sitzt === undefined} laedt={arbeitet === "mini"} onClick={() => setzeMini(an ? null : platz)}>
        {an ? t.mini.ausschalten : sitzt ? t.buddy.hierhin : t.mini.einschalten}
      </Knopf>
    </Schild>
  );
}

export function Setschild({ katalog, bundle }: { katalog: Katalog; bundle: Bundle }) {
  const t = useT().shopSeite.bundles;
  const { angelegtes, belohnungen, quests } = useShop((s) => s.werte);
  const arbeitet = useShop((s) => s.arbeitet);
  const angemeldet = useAngemeldet();
  const meine = bundle.items.filter((i) => meinTeil(i, belohnungen ?? null, quests ?? null));
  const anzuziehen = setAnprobe(katalog, { ...bundle, items: meine });
  const alleAn = anzuziehen.every((s) => traegt(angelegtes ?? null, s.art, s.teil.id));
  return (
    <Schild titel={t.set}>
      <p>{belohnungen?.stand === "unbekannt" || !belohnungen ? t.setImmer : `${t.setStand(meine.length, bundle.items.length)} ${t.setImmer}`}</p>
      {angemeldet && anzuziehen.length > 0 && !alleAn && (
        <Knopf
          className="schild-knopf"
          laedt={arbeitet === "anlegen"}
          onClick={() =>
            void aendern(
              // Buddys nehmen den üblichen Platz.
              anzuziehen.map((s) => anlegen(s.art, s.teil.id)),
              t.setAngezogen,
            )
          }
        >
          {t.setAnziehen}
        </Knopf>
      )}
    </Schild>
  );
}

const ARTEN: Tragbar[] = ["hat", "belt", "wings", "buddy"];

/** Nichts gewählt: alles, was der Spieler trägt */
export function Outfitschild({ katalog, cape }: { katalog: Katalog; cape: string | null }) {
  const t = useT().shopSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const angelegtes = useShop((s) => s.werte.angelegtes);
  const arbeitet = useShop((s) => s.arbeitet);
  const angemeldet = useAngemeldet();
  if (!angelegtes) return <Schild titel={t.duTraegst} />;
  const alles = outfit(katalog, angelegtes);
  const werte = { hat: angelegtes.hats, belt: angelegtes.belts, wings: angelegtes.wings, buddy: angelegtes.buddies };
  const offen = ARTEN.filter((a) => werte[a] === null);
  return (
    <Schild titel={!alles.length && !cape && !offen.length ? t.traegstNichts : t.duTraegst}>
      {!alles.length && !cape && !offen.length && <p>{t.traegstNichtsText}</p>}
      {(alles.length > 0 || cape || offen.length > 0) && (
        <ul className="outfit">
          {alles.map((s) => {
            const name = nameVon(s.teil.names, sprache);
            return (
              <li key={`${s.art}/${s.teil.id}`}>
                <button type="button" className="outfit-name" onClick={() => hin({ bereich: s.art, wahl: s.teil.id })}>
                  {name}
                </button>
                <small>{s.art === "buddy" ? t.buddy.plaetze[s.platz] : t.bereich[s.art]}</small>
                <Symbolknopf name={t.ablegenName(name)} disabled={arbeitet !== null || !angemeldet} onClick={() => void ablegen(s.art, s.teil.id, name)}>
                  <X />
                </Symbolknopf>
              </li>
            );
          })}
          {cape && (
            <li>
              <button type="button" className="outfit-name" onClick={() => hin({ bereich: "capes" })}>
                {cape}
              </button>
              <small>{t.capes.umhang}</small>
            </li>
          )}
          {offen.map((a) => (
            <li key={a} data-unbekannt>
              <span className="outfit-name">{t.unbekannt}</span>
              <small>{t.bereich[a]}</small>
            </li>
          ))}
        </ul>
      )}
      {offen.length > 0 && <p>{t.unbekanntText}</p>}
      {alles.length > 1 && angemeldet && (
        <Knopf
          className="schild-knopf"
          symbol={<Trash2 aria-hidden />}
          laedt={arbeitet === "anlegen"}
          onClick={() => void aendern(ARTEN.map((teil) => ({ art: "alles_ablegen", teil })), t.allesAb)}
        >
          {t.allesAblegen}
        </Knopf>
      )}
    </Schild>
  );
}
