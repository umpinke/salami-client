import { Smartphone, Trash2, Unlink } from "lucide-react";
import { useState } from "react";
import { Rueckfrage } from "../../bausteine/Dialog";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Balken } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import type { Geraet } from "../../bruecke/dienste";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden, useDaten } from "../../speicher/daten";
import { oeffnen } from "../../speicher/fenster";
import { useKonto } from "../../speicher/konto";
import { melden } from "../../speicher/meldungen";
import { gehen } from "../../speicher/seiten";
import { useT, wann } from "../../sprache";
import { schalten as freundeSchalten, useFreunde } from "../freunde/speicher";
import { useEreignis, useLaden } from "../profil/arbeit";
import { appLaden, questsLaden, schalten as questsSchalten, useQuests } from "../quests/speicher";
import { Abschnitt, aendern, Kippzeile, Stand, Zeile } from "./teile";

function Geraeteliste() {
  const t = useT().gemein.handy;
  const sprache = useAnsicht((s) => s.sprache);
  const konto = useKonto();
  const geraete = useLaden(`geraete/${konto?.id}`, async () => (konto ? befehle.app_geraete() : []));
  const [weg, setWeg] = useState<Geraet | null>(null);
  const [laedt, setLaedt] = useState(false);
  useEreignis("app_gekoppelt", geraete.nochmal);
  const trennen = async (g: Geraet) => {
    setLaedt(true);
    try {
      await befehle.app_geraet_trennen({ geraet: g.id });
      melden("gut", t.getrennt(g.name));
    } catch (f) {
      fehlerMelden(f);
    }
    setLaedt(false);
    setWeg(null);
    geraete.nochmal();
    void appLaden();
  };
  const liste = geraete.daten;
  return (
    <Zeile
      name={t.geraete}
      text={t.geraeteText}
      auch={`App Android QR ${t.titel}`}
      stand={liste?.length === 0 ? t.keine : undefined}
      unten={
        <>
          <Stand von={geraete} />
          {!!liste?.length && (
            <ul className="eliste">
              {liste.map((g) => (
                <li key={g.id} className="egeraet">
                  <Smartphone aria-hidden />
                  <span>
                    <b>{g.name}</b>
                    <small>
                      {t.zuletzt(wann(g.zuletzt, sprache))}, {t.seit(new Intl.DateTimeFormat(sprache, { dateStyle: "medium" }).format(g.gekoppelt))}
                    </small>
                  </span>
                  <Symbolknopf name={`${g.name}: ${t.trennen}`} onClick={() => setWeg(g)}>
                    <Unlink />
                  </Symbolknopf>
                </li>
              ))}
            </ul>
          )}
          {weg && (
            <Rueckfrage titel={t.trennenTitel(weg.name)} ja={t.trennen} gefahr laedt={laedt} bestaetigen={() => void trennen(weg)} zu={() => setWeg(null)}>
              <p>{t.trennenText}</p>
              {liste?.length === 1 && <p>{t.trennenLetztes}</p>}
            </Rueckfrage>
          )}
        </>
      }
    >
      <Knopf onClick={() => oeffnen({ koppeln: true })}>{t.titel}</Knopf>
    </Zeile>
  );
}

function Loeschzeile() {
  const t = useT().gemein.handy;
  const konto = useKonto();
  const wartet = useQuests((s) => s.app?.loeschen_offen);
  const [offen, setOffen] = useState(false);
  const [laedt, setLaedt] = useState(false);
  const loeschen = async () => {
    setLaedt(true);
    try {
      await befehle.app_alles_loeschen();
      melden("gut", t.allesFertig);
      void appLaden();
      void questsLaden();
    } catch (f) {
      fehlerMelden(f);
      // Hier ist schon alles aus, auch wenn der Server noch nicht geantwortet hat.
      void appLaden();
      void questsLaden();
    }
    setLaedt(false);
    setOffen(false);
  };
  return (
    <Zeile name={t.alles} text={t.allesText} auch="Datenschutz privacy" warnung={wartet ? t.allesOffen : undefined}>
      <Knopf stufe="still" symbol={<Trash2 aria-hidden />} disabled={!konto} onClick={() => setOffen(true)}>
        {t.allesJa}
      </Knopf>
      {offen && (
        <Rueckfrage titel={t.allesTitel} ja={t.allesJa} gefahr laedt={laedt} bestaetigen={() => void loeschen()} zu={() => setOffen(false)}>
          <p>{t.allesFrage}</p>
        </Rueckfrage>
      )}
    </Zeile>
  );
}

/** Handy-App, Discord und die beiden Dienste, die etwas zum Server schicken */
export function Dienste({ zu }: { zu: () => void }) {
  const t = useT();
  const { einstellungen: e, handy: h } = t.gemein;
  const sprache = useAnsicht((s) => s.sprache);
  const werte = useDaten((s) => s.einstellungen);
  const freunde = useFreunde((s) => s.stand);
  const quests = useQuests((s) => s.stand);
  const app = useQuests((s) => s.app);
  const konto = useKonto();
  const discord = useLaden(`discord/${werte?.enable_discord_presence}`, () => befehle.discord_stand());
  useEreignis("discord_geaendert", discord.nochmal);
  const a = app?.abgleich;
  const gekoppelt = app?.lage === "gekoppelt";
  const abgleich = !gekoppelt || !a ? undefined : a.halt ? h.halt[a.halt] : a.laeuft ? (a.dateien_gesamt ? h.laeuft(a.dateien, a.dateien_gesamt) : h.laeuftOhne) : a.zuletzt ? h.zuletztFertig(wann(a.zuletzt, sprache)) : h.nie;
  const zurSeite = (seite: "freunde" | "quests") => {
    zu();
    gehen(seite);
  };
  const dienst = (name: string, text: string, an: boolean, seite: "freunde" | "quests", aus: () => Promise<unknown>) => (
    <Zeile name={name} text={text} stand={an ? e.an : e.aus} auch="Server Datenschutz privacy">
      {an && (
        <Knopf stufe="still" onClick={() => void aus()}>
          {t.gemein[seite].ausschalten}
        </Knopf>
      )}
      <Knopf disabled={!konto && !an} onClick={() => zurSeite(seite)}>
        {e.oeffnen}
      </Knopf>
    </Zeile>
  );
  const melde = (p: Promise<Parameters<typeof fehlerMelden>[0] | null>) => p.then((f) => f && fehlerMelden(f));
  return (
    <>
      <Abschnitt titel={e.app}>
        <Geraeteliste />
        {gekoppelt && werte && (
          <>
            <Kippzeile
              name={h.abgleich}
              text={h.abgleichText}
              an={werte.salami_app_sync}
              aendern={(an) => void aendern({ salami_app_sync: an })}
              stand={werte.salami_app_sync && !a?.halt ? abgleich : undefined}
              warnung={werte.salami_app_sync && a?.halt ? abgleich : undefined}
              unten={werte.salami_app_sync && a?.laeuft && !a.halt && <Balken name={h.stand} anteil={a.dateien_gesamt ? a.dateien / a.dateien_gesamt : undefined} />}
            />
            {werte.salami_app_sync && <Kippzeile name={h.clips} text={h.clipsText} an={werte.salami_app_clips} aendern={(an) => void aendern({ salami_app_clips: an })} />}
          </>
        )}
        <Loeschzeile />
      </Abschnitt>
      <Abschnitt titel="Discord">
        {werte && (
          <Kippzeile
            name={e.discord}
            text={e.discordText}
            an={werte.enable_discord_presence}
            aendern={(an) => void aendern({ enable_discord_presence: an })}
            stand={werte.enable_discord_presence && discord.daten ? e.discordStand[discord.daten] : undefined}
          />
        )}
      </Abschnitt>
      <Abschnitt titel={e.freunde}>
        {dienst(e.freundeAn, e.freundeText, !!freunde && ["verbindet", "verbunden", "getrennt"].includes(freunde.verbindung), "freunde", () => melde(freundeSchalten(false)))}
        {dienst(e.questsAn, t.gemein.spielzeit, quests?.lage === "an", "quests", () => melde(questsSchalten(false)))}
      </Abschnitt>
    </>
  );
}
