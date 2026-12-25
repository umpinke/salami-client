import { Box, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Rueckfrage } from "../../bausteine/Dialog";
import { Suche } from "../../bausteine/Feld";
import { Knopf } from "../../bausteine/Knopf";
import { Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import type { PackMod, Profil } from "../../bruecke/typen";
import { useLauf } from "../../speicher/daten";
import { useAblauf } from "../../speicher/start";
import { useT } from "../../sprache";
import { arbeiten, useArbeit, useLaden } from "./arbeit";
import { salamiAktiv } from "./liste";
import { useProfilmenue } from "./menue";
import { aendern, Kaputt, Kippschalter, Laedt, Werkzeug } from "./teile";

/** Mods des Salami-Pakets. Abgeschaltet wird je Version und Loader. `eng`: im Einstellungsdialog, ohne Suche */
export function Salami({ profil, eng }: { profil: Profil; eng?: boolean }) {
  const t = useT();
  const s = t.profilSeite.salami;
  const { daten, fehler, nochmal } = useLaden(profil.game_version, () => befehle.salami_pack({ minecraft: profil.game_version }));
  const [suche, setSuche] = useState("");
  const menue = useProfilmenue();
  const arbeit = useArbeit(`${profil.id}/salami`);
  const ersetzt = useLaden(`${profil.id}/${profil.client_pack}/${profil.disabled_pack_mods.length}`, () => befehle.paket_ersetzt({ profil: profil.id })).daten;
  const [frage, setFrage] = useState<{ namen: string[]; name: string; tun: () => void } | null>(null);
  const vorgang = useAblauf((a) => profil.id in a.vorgaenge);
  const lauf = useLauf(profil.id);
  const beschaeftigt = vorgang || lauf !== undefined;

  if (profil.loader !== "fabric") {
    return (
      <>
        <Zustand
          titel={s.nurFabric}
          text={s.nurFabricText}
          knoepfe={
            !eng && (
              <Knopf stufe="haupt" disabled={beschaeftigt} onClick={() => menue.dialog(profil, "wechseln")}>
                {s.wechseln}
              </Knopf>
            )
          }
        />
        {menue.knoten}
      </>
    );
  }
  if (fehler) return <Kaputt titel={s.fehlerTitel} fehler={fehler} nochmal={nochmal} />;
  if (!daten) return <Laedt titel={s.laedt} />;

  const gilt = (m: PackMod) => m.game_version === profil.game_version && m.loader === profil.loader;
  const aus = new Set(profil.disabled_pack_mods.filter(gilt).map((m) => m.mod_id));
  const an = salamiAktiv(daten, aus);
  const speichern = (aenderung: Parameters<typeof aendern>[1]) => void arbeiten([`${profil.id}/salami`], () => aendern(profil.id, aenderung));
  /** Fragt, wenn eingeschaltete Mods sonst ohne eine nötige dastehen. */
  const erstFragen = async (paket: string[], titel: string, tun: () => void) => {
    const namen = await befehle.mods_gebraucht({ profil: profil.id, inhalte: [], kennungen: [], paket }).catch(() => []);
    if (namen.length) setFrage({ namen, name: titel, tun });
    else tun();
  };
  const schalten = (id: string, neu: boolean) => {
    // Wer eine Mod einschaltet, will auch das, was sie braucht.
    const mit = new Set([id]);
    if (neu) for (const m of mit) daten.find((d) => d.id === m)?.braucht.forEach((b) => mit.add(b));
    const rest = profil.disabled_pack_mods.filter((m) => !(gilt(m) && mit.has(m.mod_id)));
    if (!neu) rest.push({ mod_id: id, game_version: profil.game_version, loader: profil.loader });
    speichern({ disabled_pack_mods: rest });
  };
  const wort = suche.trim().toLowerCase();
  const treffer = daten.filter((m) => m.name.toLowerCase().includes(wort));
  const name = (id: string) => daten.find((m) => m.id === id)?.name ?? id;

  return (
    <div className={eng ? "salami" : "pliste salami"}>
      {!eng && (
        <Werkzeug>
          <Suche name={s.suchen} wert={suche} aendern={setSuche} />
          <span className="salami-zahl">{profil.client_pack ? s.anzahl(an.size, daten.length) : s.ausgeschaltet}</span>
          <div className="werkzeug-ende salami-haupt">
            <ShieldCheck aria-hidden />
            <span>{s.paket}</span>
            <Kippschalter name={s.paket} an={profil.client_pack} aus={arbeit !== undefined} aendern={(neu) => (neu ? speichern({ client_pack: true }) : void erstFragen([...an], s.paket, () => speichern({ client_pack: false })))} />
          </div>
        </Werkzeug>
      )}
      <div className={eng ? undefined : "profilliste"}>
        {!treffer.length && <Zustand titel={t.profile.keineTitel} text={s.keineText} knoepfe={<Knopf onClick={() => setSuche("")}>{t.profile.zuruecksetzen}</Knopf>} />}
        <ul className="salamiliste" aria-label={s.titel} data-aus={!profil.client_pack || undefined}>
          {treffer.map((m) => {
            const laeuft = an.has(m.id);
            // selbst eingeschaltet, aber etwas Nötiges ruht
            const fehlt = !laeuft && m.verfuegbar && !aus.has(m.id) ? m.braucht.filter((b) => !an.has(b)) : [];
            return (
              <li key={m.id} className="szeile" data-aus={!laeuft || undefined}>
                <span className="kachel">
                  <Box aria-hidden />
                </span>
                <div className="izeile-name">
                  <b>{m.name}</b>
                  {ersetzt?.some((e) => e.paket === m.id) ? (
                    <small>{s.ersetzt}</small>
                  ) : (!m.verfuegbar || m.braucht.length > 0) && (
                    <small>{!m.verfuegbar ? s.nichtDa(profil.game_version) : fehlt.length ? s.wartet(fehlt.map(name).join(", ")) : s.braucht(m.braucht.map(name).join(", "))}</small>
                  )}
                </div>
                <Kippschalter name={t.profilSeite.inhalte.schaltenName(m.name)} an={laeuft && profil.client_pack} aus={!m.verfuegbar || !profil.client_pack} arbeitet={arbeit !== undefined} aendern={(neu) => (neu ? schalten(m.id, true) : void erstFragen([m.id], m.name, () => schalten(m.id, false)))} />
              </li>
            );
          })}
        </ul>
      </div>
      {frage && (
        <Rueckfrage
          titel={t.profilSeite.inhalte.brauchtTitel}
          ja={t.profilSeite.inhalte.trotzdemAus}
          bestaetigen={() => {
            setFrage(null);
            frage.tun();
          }}
          zu={() => setFrage(null)}
        >
          <p>{t.profilSeite.inhalte.brauchtText(1, frage.name)}</p>
          <ul className="namensliste">
            {frage.namen.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Rueckfrage>
      )}
    </div>
  );
}
