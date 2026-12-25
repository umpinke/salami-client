import { useMemo, useState } from "react";
import { Absturzhinweis } from "../ablauf/Absturzhinweis";
import { Knopf } from "../bausteine/Knopf";
import { Zustand } from "../bausteine/Zustand";
import { bildVomHintergrund } from "../bruecke/befehle";
import type { Profil } from "../bruecke/typen";
import { useJetzt } from "../rahmen/Laeufe";
import { Scheibe } from "../scheibe/Scheibe";
import { useAnsicht } from "../speicher/ansicht";
import { profileLaden, useDaten, useGewaehltes, useLauf, waehlen, zuletztZuerst } from "../speicher/daten";
import { gehen } from "../speicher/seiten";
import { useAblauf } from "../speicher/start";
import { dauer, useT, wann } from "../sprache";
import { erstellen } from "./erstellen/einfuhr";
import { namensstufe, versionstext } from "./gemeinsam";
import { Mehrknopf, useProfilmenue } from "./profil/menue";
import { Startecke } from "./quests/Sonderquest";
import { Startknopf } from "./Startknopf";

/** Das eigene Bild oder die Scheibe. Lässt sich das Bild nicht zeigen, kommt die Scheibe zurück. */
function Kulisse() {
  const fassung = useDaten((s) => s.hintergrund);
  const [kaputt, setKaputt] = useState<string | null>(null);
  if (!fassung || fassung === kaputt) return <Scheibe />;
  return <img className="buehne-bild" src={bildVomHintergrund(fassung)} alt="" draggable={false} onError={() => setKaputt(fassung)} />;
}

function Buehne({ profil }: { profil: Profil }) {
  const t = useT();
  const sprache = useAnsicht((s) => s.sprache);
  const mods = useDaten((s) => s.modzahlen[profil.id]);
  const lauf = useLauf(profil.id);
  const startet = useAblauf((s) => profil.id in s.vorgaenge);
  const jetzt = useJetzt(true);
  const menue = useProfilmenue();
  const zeit = lauf
    ? t.spielen.laeuftSeit(dauer(Math.max(0, jetzt - lauf.begonnen) / 1000, sprache))
    : profil.last_played
      ? t.spielen.zuletzt(wann(profil.last_played, sprache, jetzt))
      : t.spielen.nieGespielt;
  return (
    <section className="buehne auf-band" data-startet={startet || undefined}>
      <Kulisse />
      <div className="buehne-text">
        <h1 className="riese" data-stufe={namensstufe(profil.name)} title={profil.name}>
          {profil.name}
        </h1>
        <p>
          <span>{versionstext(profil, t)}</span>
          <span>{mods ? `${t.spielen.mods(mods)}, ${zeit}` : zeit}</span>
        </p>
        <div className="buehne-start">
          <Startknopf profil={profil} text={t.spielen.los} gross />
          <Mehrknopf profil={profil} menue={menue} />
        </div>
        <Absturzhinweis profil={profil.id} />
      </div>
      {menue.knoten}
    </section>
  );
}

function AndereProfile({ profile, gewaehlt }: { profile: Profil[]; gewaehlt: Profil }) {
  const t = useT();
  const sprache = useAnsicht((s) => s.sprache);
  const andere = useMemo(() => profile.filter((p) => p.id !== gewaehlt.id).sort(zuletztZuerst).slice(0, 3), [profile, gewaehlt.id]);
  if (!andere.length) {
    return (
      <footer className="fuss" data-allein>
        <Startecke />
      </footer>
    );
  }
  return (
    <footer className="fuss">
      <div>
      <div className="fuss-kopf">
        <h2>{t.spielen.andere}</h2>
        <button type="button" className="textknopf" onClick={() => gehen("profile")}>
          {t.spielen.alle}
        </button>
      </div>
      <div className="fuss-karten">
        {andere.map((p) => (
          <button key={p.id} type="button" aria-label={t.spielen.waehlen(p.name)} onClick={() => waehlen(p.id)}>
            <b>{p.name}</b>
            <small>
              {p.game_version}, {p.last_played ? wann(p.last_played, sprache) : t.spielen.nieGespielt}
            </small>
          </button>
        ))}
      </div>
      </div>
      <Startecke />
    </footer>
  );
}

export default function Spielen() {
  const t = useT();
  const { profile, profilfehler } = useDaten();
  const gewaehlt = useGewaehltes();

  if (gewaehlt && profile) {
    return (
      <div className="spielen">
        <Buehne profil={gewaehlt} />
        <AndereProfile profile={profile} gewaehlt={gewaehlt} />
      </div>
    );
  }
  if (profilfehler) {
    return (
      <Zustand
        fehler
        titel={t.spielen.fehler}
        text={`${profilfehler.titel} ${profilfehler.text}`}
        knoepfe={
          <Knopf stufe="haupt" onClick={() => void profileLaden()}>
            {t.allgemein.nochmal}
          </Knopf>
        }
      />
    );
  }
  if (!profile) return <Zustand laedt titel={t.profile.laedt} />;
  return (
    <div className="spielen">
      <section className="buehne auf-band">
        <Kulisse />
        <div className="buehne-text">
          <h1 className="riese" data-stufe="l">
            {t.spielen.leerTitel}
          </h1>
          <p>{t.spielen.leerText}</p>
          <button type="button" className="startknopf" data-gross data-zustand="bereit" onClick={() => erstellen()}>
            {t.spielen.leerKnopf}
          </button>
        </div>
      </section>
    </div>
  );
}
