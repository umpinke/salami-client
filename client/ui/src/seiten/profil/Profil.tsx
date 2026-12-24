import { lazy, Suspense, useRef, type KeyboardEvent } from "react";
import { Knopf } from "../../bausteine/Knopf";
import { Zustand } from "../../bausteine/Zustand";
import type { Profil as Profildaten } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { profileLaden, useDaten } from "../../speicher/daten";
import { gehen, useOrt, type Inhaltsteil, type Profilreiter } from "../../speicher/seiten";
import { useT } from "../../sprache";
import { Suche } from "../mods/Suche";
import { useBestand } from "./bestand";
import { Inhalte } from "./Inhalte";
import { Kopf } from "./Kopf";
import type { Eintrag } from "./liste";
import { useProfilmenue } from "./menue";
import { Salami } from "./Salami";
import { Kaputt, Laedt, Laufhinweis } from "./teile";

const Welten = lazy(() => import("./Welten"));
const Screenshots = lazy(() => import("./Screenshots"));
const Logs = lazy(() => import("./Protokolle"));

const TEILE: Inhaltsteil[] = ["mod", "ressourcenpaket", "shader", "datenpaket", "salami"];

function Reiter({ profil, reiter, art, liste }: { profil: Profildaten; reiter: Profilreiter; art: Inhaltsteil; liste?: Eintrag[] }) {
  const t = useT().profilSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const kasten = useRef<HTMLDivElement>(null);
  const zahl = (a: Inhaltsteil) => (a === "salami" ? 0 : (liste?.filter((e) => e.art === a).length ?? 0));
  const alle = [
    ...TEILE.map((a) => ({ id: a as string, text: t.teile[a], anzahl: zahl(a), an: reiter === "inhalte" && art === a, tun: () => gehen({ seite: "profil", profil: profil.id, reiter: "inhalte", art: a }) })),
    ...(["durchsuchen", "welten", "screenshots", "logs"] as const).map((r) => ({
      id: r as string,
      text: t.reiter[r],
      anzahl: 0,
      an: reiter === r,
      tun: () => gehen({ seite: "profil", profil: profil.id, reiter: r }),
    })),
  ];
  const taste = (e: KeyboardEvent) => {
    const stelle = alle.findIndex((r) => r.an);
    const ziel = { ArrowRight: (stelle + 1) % alle.length, ArrowLeft: (stelle - 1 + alle.length) % alle.length, Home: 0, End: alle.length - 1 }[e.key];
    if (ziel === undefined || e.altKey) return;
    e.preventDefault();
    alle[ziel]?.tun();
    kasten.current?.querySelectorAll<HTMLElement>("[role=tab]")[ziel]?.focus();
  };
  return (
    <div className="preiter" role="tablist" aria-label={t.reiter.name} ref={kasten} onKeyDown={taste}>
      {alle.map((r) => (
        <button key={r.id} type="button" role="tab" id={`reiter-${r.id}`} aria-selected={r.an} aria-controls="profil-blatt" tabIndex={r.an ? 0 : -1} data-gruppe={r.id === "durchsuchen" || undefined} onClick={r.tun}>
          {r.text}
          {r.anzahl > 0 && <small>{r.anzahl.toLocaleString(sprache)}</small>}
        </button>
      ))}
    </div>
  );
}

function Seite({ profil, reiter, art }: { profil: Profildaten; reiter: Profilreiter; art: Inhaltsteil }) {
  const t = useT().profilSeite;
  const menue = useProfilmenue();
  const bestand = useBestand(profil);
  const inhalt = () => {
    if (reiter === "welten") return <Welten profil={profil} />;
    if (reiter === "screenshots") return <Screenshots profil={profil} />;
    if (reiter === "logs") return <Logs profil={profil} />;
    if (reiter === "durchsuchen") {
      return (
        <div className="profil-suche">
          <Suche profil={profil.id} art={art === "salami" ? "mod" : art} />
        </div>
      );
    }
    if (art === "salami") return <Salami profil={profil} />;
    return <Inhalte key={art} profil={profil} art={art} bestand={bestand} />;
  };
  return (
    <div className="profilseite">
      <Kopf profil={profil} menue={menue} />
      <Reiter profil={profil} reiter={reiter} art={art} liste={bestand.liste} />
      {(reiter === "inhalte" || reiter === "durchsuchen") && <Laufhinweis profil={profil} />}
      <section className="profil-blatt" id="profil-blatt" role="tabpanel" aria-labelledby={`reiter-${reiter === "inhalte" ? art : reiter}`}>
        <Suspense fallback={<Laedt titel={t.laedt} />}>{inhalt()}</Suspense>
      </section>
      {menue.knoten}
    </div>
  );
}

export default function Profil() {
  const t = useT();
  const ort = useOrt();
  const { profile, profilfehler } = useDaten();
  const id = ort.seite === "profil" ? ort.profil : null;
  const profil = profile?.find((p) => p.id === id);
  if (ort.seite !== "profil") return null;
  if (profil) return <Seite key={profil.id} profil={profil} reiter={ort.reiter ?? "inhalte"} art={ort.art ?? "mod"} />;
  if (profilfehler) return <Kaputt titel={t.profile.fehlerTitel} fehler={profilfehler} nochmal={() => void profileLaden()} />;
  if (!profile) return <Laedt titel={t.profile.laedt} />;
  return (
    <Zustand
      titel={t.profilSeite.wegTitel}
      text={t.profilSeite.wegText}
      knoepfe={
        <Knopf stufe="haupt" onClick={() => gehen("profile")}>
          {t.spielen.alle}
        </Knopf>
      }
    />
  );
}
