import { BookOpen, Bug, Check, ChevronLeft, ChevronRight, Code, Download, ExternalLink, FolderPlus, Globe, MessageCircle } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { linkOeffnen } from "../../anmeldung/Anmeldestand";
import { Knopf } from "../../bausteine/Knopf";
import { Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import type { Bereich, Fehler, Kurzinfo, Plattform, Profil, Projekt, Version } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { alsFehler, useDaten, zuletztZuerst } from "../../speicher/daten";
import { blaettern, gehen, useSeiten } from "../../speicher/seiten";
import { useT, wann } from "../../sprache";
import { LADER } from "../gemeinsam";
import { sichererLink } from "./bereinigen";
import { Profilbild } from "../profil/Profilbild";
import { useInstalliert } from "./bestand";
import { einbauen, packHolen, useEinbauVon, versionenLaden } from "./einbau";
import { Einbaudialoge } from "./Einbaudialoge";
import { Ladeknopf, Merkknopf } from "./Einbauknopf";
import { Einbauleiste } from "./Einbauleiste";
import { Fremdtext } from "./Fremdtext";
import { alsWare, detailZeigen, kategoriename, kurzzahl, PLATTFORM, useMinecraftVersionen, useOnline, versionsbereiche, zeigbaresBild, type Ware } from "./gemeinsam";
import { Grossansicht } from "./Grossansicht";
import { Kachel } from "./Kachel";
import { Textreiter } from "./Textreiter";
import { Versionen } from "./Versionen";
import { genauePassung } from "./Zielwahl";

export function Zurueck() {
  const t = useT().modsSeite;
  const stelle = useSeiten((s) => s.stelle);
  return (
    <button type="button" className="modzurueck" onClick={() => (stelle > 0 ? blaettern(-1) : gehen("mods"))}>
      <ChevronLeft aria-hidden />
      {t.detailZurueck}
    </button>
  );
}

function Galerie({ bilder }: { bilder: Projekt["galerie"] }) {
  const t = useT().modsSeite;
  const [gross, setGross] = useState<number | null>(null);
  if (!bilder.length) return null;
  return (
    <section className="modgalerie">
      <h2>
        {t.galerie}
        <small>{t.bilder(bilder.length)}</small>
      </h2>
      <ul>
        {bilder.map((b, i) => (
          <li key={b.url}>
            <button type="button" aria-label={t.bildGross(i + 1, b.titel)} onClick={() => setGross(i)}>
              <img src={b.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} />
              {b.titel && <span>{b.titel}</span>}
            </button>
          </li>
        ))}
      </ul>
      {gross !== null && <Grossansicht bilder={bilder} anfang={gross} zu={() => setGross(null)} />}
    </section>
  );
}

const Abschnitt = ({ titel, children }: { titel: string; children: ReactNode }) => (
  <section>
    <h2>{titel}</h2>
    {children}
  </section>
);

function Profilzeile({ profil: p, ware, versionen }: { profil: Profil; ware: Ware; versionen: Version[] | null }) {
  const t = useT().modsSeite;
  const da = useInstalliert(p.id, ware) !== undefined;
  const grund = genauePassung(ware, versionen, p);
  const stand = da && grund === "ohne_lader" ? t.installiertRuht : da ? t.installiertNr : grund === "passt" ? t.passt : grund === "ohne_lader" ? t.passtNicht.ohne_lader : grund === "lader" ? t.passtNicht.lader(LADER[p.loader]) : t.passtNicht.version(p.game_version);
  return (
    <li>
      <Profilbild profil={p} />
      <span title={p.name}>{p.name}</span>
      <small data-gut={da || grund === "passt" ? "" : undefined}>
        {da && <Check aria-hidden />}
        {stand}
      </small>
    </li>
  );
}

/** Zu jeder Abhängigkeit der neuesten Version der Name; Unbekannte fehlen. */
function Abhaengigkeiten({ version, profil }: { version: Version; profil?: string }) {
  const t = useT().modsSeite;
  const [infos, setInfos] = useState<Kurzinfo[] | null>(null);
  useEffect(() => {
    const ids = [...new Set(version.abhaengigkeiten.map((a) => a.projekt).filter((p) => p !== null))];
    let da = true;
    (ids.length ? befehle.plattform_projekte({ plattform: version.plattform, projekte: ids }) : Promise.resolve([])).then(
      (l) => da && setInfos(l),
      () => da && setInfos([]),
    );
    return () => {
      da = false;
    };
  }, [version]);
  if (!infos) return <p className="leise">{t.detailLaedt}</p>;
  const reihe = ["noetig", "optional", "unvertraeglich"] as const;
  const liste = reihe.flatMap((bezug) =>
    version.abhaengigkeiten.filter((a) => a.bezug === bezug).flatMap((a) => infos.filter((i) => i.projekt === a.projekt).map((info) => ({ info, bezug }))),
  );
  if (!liste.length) return <p className="leise">{t.abhaengigkeitenKeine}</p>;
  return (
    <ul className="modneben">
      {liste.map(({ info, bezug }) => (
        <li key={info.projekt}>
          <button type="button" onClick={() => detailZeigen(info, info.bereich ?? "mod", profil)}>
            <Kachel titel={info.titel} bild={info.bild} groesse="klein" />
            <span>
              {info.titel}
              <small data-einwand={bezug === "unvertraeglich" ? "" : undefined}>{t.bezug[bezug]}</small>
            </span>
            <ChevronRight aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

const LINKSYMBOL = { webseite: Globe, quelltext: Code, fehler: Bug, wiki: BookOpen, discord: MessageCircle };

function Seitenspalte({ projekt, art, versionen, profil }: { projekt: Projekt; art: Bereich; versionen: Version[] | null; profil?: Profil }) {
  const t = useT();
  const m = t.modsSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const alle = useMinecraftVersionen();
  const profile = useDaten((s) => s.profile);
  const { info } = projekt;
  const bereiche = versionsbereiche(info.minecraft, alle);
  const neueste = versionen?.find((v) => v.reife === "fertig") ?? versionen?.[0];
  const ware = art === "modpack" ? null : alsWare(info, art);
  const eigene = profil ? [profil] : [...(profile ?? [])].sort(zuletztZuerst).slice(0, 4);
  const links = [{ art: "webseite" as const, url: info.webseite }, ...projekt.links].flatMap((l) => {
    const url = sichererLink(l.url);
    return url ? [{ art: l.art, url }] : [];
  });
  const lader = versionen?.length ? [...new Set([...info.lader, ...versionen.flatMap((v) => v.lader)])] : info.lader;
  return (
    <aside className="modseite">
      <Abschnitt titel={m.vertraeglich}>
        <dl>
          <dt>{m.minecraft}</dt>
          <dd title={bereiche.join(", ")}>
            {bereiche.slice(0, 5).join(", ")}
            {bereiche.length > 5 && ` ${m.mehrAnzahl(bereiche.length - 5)}`}
          </dd>
          {(art === "mod" || art === "modpack") && lader.length > 0 && (
            <>
              <dt>{m.loader}</dt>
              <dd>{lader.map((l) => LADER[l]).join(", ")}</dd>
            </>
          )}
          {(art === "mod" || art === "modpack") && projekt.seiten && (
            <>
              <dt>{m.umgebung}</dt>
              <dd>{m.seiten(projekt.seiten.client, projekt.seiten.server)}</dd>
            </>
          )}
        </dl>
      </Abschnitt>
      {ware && eigene.length > 0 && (
        <Abschnitt titel={m.deineProfile}>
          <ul className="modprofile">
            {eigene.map((p) => (
              <Profilzeile key={p.id} profil={p} ware={ware} versionen={versionen} />
            ))}
          </ul>
        </Abschnitt>
      )}
      {art !== "modpack" && neueste && (
        <Abschnitt titel={m.abhaengigkeiten}>
          <Abhaengigkeiten version={neueste} profil={profil?.id} />
        </Abschnitt>
      )}
      {links.length > 0 && (
        <Abschnitt titel={m.links}>
          <ul className="modneben">
            {links.map((l) => {
              const Symbol = LINKSYMBOL[l.art];
              return (
                <li key={l.art}>
                  <button type="button" title={l.url} onClick={() => linkOeffnen(l.url)}>
                    <Symbol aria-hidden />
                    <span>{m.linkArten[l.art]}</span>
                    <ExternalLink aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        </Abschnitt>
      )}
      {projekt.mitwirkende.length > 0 && (
        <Abschnitt titel={m.team}>
          <ul className="modteam">
            {projekt.mitwirkende.slice(0, 12).map((p) => (
              <li key={p.name}>
                <Kachel titel={p.name} bild={p.bild} groesse="klein" />
                <span>
                  {p.name}
                  {p.rolle && <small>{m.rollen[p.rolle.toLowerCase()] ?? p.rolle}</small>}
                </span>
              </li>
            ))}
          </ul>
        </Abschnitt>
      )}
      <Abschnitt titel={m.mehrAngaben}>
        <dl>
          <dt>{m.geladen}</dt>
          <dd>{new Intl.NumberFormat(sprache).format(info.downloads)}</dd>
          {info.geaendert && (
            <>
              <dt>{m.aktualisiert}</dt>
              <dd>{wann(Date.parse(info.geaendert), sprache)}</dd>
            </>
          )}
          {projekt.lizenz && (
            <>
              <dt>{m.lizenz}</dt>
              <dd>{projekt.lizenz}</dd>
            </>
          )}
        </dl>
      </Abschnitt>
    </aside>
  );
}

function Hauptknopf({ info, art, profil }: { info: Kurzinfo; art: Bereich; profil?: string }) {
  const t = useT().modsSeite;
  const lauf = useEinbauVon(info);
  const da = useInstalliert(profil, info);
  if (lauf) return <Ladeknopf lauf={lauf} titel={info.titel} gross />;
  if (da) {
    return (
      <>
        <span className="modda" data-gross>
          <Check aria-hidden />
          {t.installiert}
        </span>
        {art !== "modpack" && (
          <Knopf gross symbol={<FolderPlus aria-hidden />} onClick={() => einbauen({ waren: [alsWare(info, art)] })}>
            {t.inWeiteres}
          </Knopf>
        )}
      </>
    );
  }
  return (
    <Knopf stufe="haupt" gross symbol={<Download aria-hidden />} onClick={() => (art === "modpack" ? void packHolen(info) : einbauen({ waren: [alsWare(info, art)] }, profil))}>
      {t.installieren}
    </Knopf>
  );
}

interface DetailProps {
  plattform: Plattform;
  id: string;
  art?: Bereich;
  versionenZuerst?: boolean;
  zielprofil?: string;
}

/** Seite eines Projekts. Der Aufrufer gibt je Projekt einen eigenen Schlüssel. */
export function Detail({ plattform, id, art: gefunden, versionenZuerst, zielprofil }: DetailProps) {
  const t = useT();
  const m = t.modsSeite;
  const online = useOnline();
  const sprache = useAnsicht((s) => s.sprache);
  const profil = useDaten((s) => (zielprofil ? s.profile?.find((p) => p.id === zielprofil) : undefined));
  const [projekt, setProjekt] = useState<Projekt | null>(null);
  const [fehler, setFehler] = useState<Fehler | null>(null);
  const [versionen, setVersionen] = useState<Version[] | null>(null);
  const [versionsfehler, setVersionsfehler] = useState<Fehler | null>(null);
  const [versuch, setVersuch] = useState(0);
  const [reiter, setReiter] = useState<"text" | "versionen">(versionenZuerst ? "versionen" : "text");

  useEffect(() => {
    let da = true;
    befehle.plattform_projekt({ plattform, projekt: id }).then(
      (p) => da && setProjekt(p),
      (f) => da && setFehler(alsFehler(f)),
    );
    versionenLaden({ plattform, projekt: id }).then(
      (l) => da && setVersionen(l),
      (f) => da && setVersionsfehler(alsFehler(f)),
    );
    return () => {
      da = false;
    };
  }, [plattform, id, versuch]);

  const nochmal = () => {
    setFehler(null);
    setVersionsfehler(null);
    setVersuch((n) => n + 1);
  };
  const bilder = useMemo(() => projekt?.galerie.filter((b) => zeigbaresBild(b.url)) ?? [], [projekt]);

  if (!projekt) {
    const weg = fehler?.code === "nicht_gefunden";
    return (
      <div className="moddetail">
        <section className="modband auf-band">
          <Zurueck />
        </section>
        {!fehler ? (
          <Zustand laedt titel={m.detailLaedt} />
        ) : (
          <Zustand
            fehler
            titel={weg ? m.detailFehltTitel : !online ? m.offlineTitel : fehler.code === "kein_curseforge" ? m.ohneSchluesselTitel : m.dienstFehler(PLATTFORM[plattform])}
            text={weg ? m.detailFehltText : !online ? m.offlineText : fehler.code === "kein_curseforge" ? m.ohneSchluesselText : `${fehler.titel} ${fehler.text}`.trim()}
            knoepfe={weg || fehler.code === "kein_curseforge" ? undefined : <Knopf stufe="haupt" onClick={nochmal}>{t.allgemein.nochmal}</Knopf>}
          />
        )}
      </div>
    );
  }

  const { info } = projekt;
  // Der Reiter der Suche weiß es besser: Modrinth nennt Datenpakete hier „mod“.
  const art = gefunden ?? info.bereich ?? "mod";
  const autor = info.autor ?? projekt.mitwirkende.find((p) => p.rolle?.toLowerCase() === "owner")?.name ?? projekt.mitwirkende[0]?.name;
  return (
    <div className="moddetail">
      <section className="modband auf-band">
        <Zurueck />
        <h1 title={info.titel}>{info.titel}</h1>
      </section>
      <div className="modrolle">
        <header className="modkoerper-kopf">
          <Kachel titel={info.titel} bild={info.bild} groesse="gross" />
          <div>
            {autor && <p className="leise">{m.von(autor)}</p>}
            <p>{info.beschreibung}</p>
            <div className="modfakten">
              <span aria-label={m.downloads(kurzzahl(info.downloads, sprache))}>
                <Download aria-hidden />
                {kurzzahl(info.downloads, sprache)}
              </span>
              <span>{PLATTFORM[info.plattform]}</span>
              <span>{m.artEinzeln[art]}</span>
              {info.kategorien.slice(0, 4).map((k) => (
                <span key={k}>{kategoriename(k, t)}</span>
              ))}
            </div>
          </div>
          <div className="modkoerper-knoepfe">
            <Hauptknopf info={info} art={art} profil={profil?.id} />
            {art !== "modpack" && <Merkknopf info={info} art={art} />}
          </div>
        </header>
        <div className="modkoerper">
          <div className="modkoerper-haupt">
            <Textreiter
              name={m.detailReiter}
              wert={reiter}
              liste={[
                { wert: "text", text: m.beschreibung },
                { wert: "versionen", text: m.versionenReiter, anzahl: versionen?.length },
              ]}
              aendern={setReiter}
            />
            {reiter === "versionen" ? (
              <Versionen versionen={versionen} fehler={versionsfehler} nochmal={nochmal} info={info} art={art} profil={profil} />
            ) : (
              <>
                <Galerie bilder={bilder} />
                {projekt.text.trim() ? <Fremdtext text={projekt.text} istHtml={projekt.text_ist_html} /> : <p className="leise">{m.keineBeschreibung}</p>}
              </>
            )}
          </div>
          <Seitenspalte projekt={projekt} art={art} versionen={versionen} profil={profil} />
        </div>
      </div>
      <Einbauleiste />
      <Einbaudialoge />
    </div>
  );
}
