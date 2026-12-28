import { useRef, useState } from "react";
import { Fehlerkasten } from "../../anmeldung/Anmeldestand";
import { useAbbruch } from "../../bausteine/Abbruch";
import { Dialog } from "../../bausteine/Dialog";
import { Knopf } from "../../bausteine/Knopf";
import { Balken } from "../../bausteine/Zustand";
import { befehle, neuerVorgang } from "../../bruecke/befehle";
import type { Fehler, Modpack, Paket, Plattform, Profil, Version } from "../../bruecke/typen";
import { alsFehler, profileLaden } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { fragen, reparieren } from "../../speicher/start";
import { useT } from "../../sprache";
import { LADER } from "../gemeinsam";
import { useLaden, type Geladen } from "./arbeit";
import { Laedt } from "./teile";
import { Punkte, Versionsliste } from "./Versionswahl";

const herkunft = (m: Modpack): { plattform: Plattform; projekt: string; version: string } =>
  m.source.type === "modrinth"
    ? { plattform: "modrinth", projekt: m.source.project_id, version: m.source.version_id }
    : { plattform: "curse_forge", projekt: String(m.source.project_id), version: String(m.source.file_id) };

const gemerkt = new Map<string, Promise<Version[]>>();

/** Alle Versionen des Modpacks und die eingebaute; je Sitzung einmal gefragt */
export function useModpack(profil: Profil): Geladen<Version[]> & { jetzt?: Version } {
  const m = profil.modpack_info;
  const h = m && herkunft(m);
  const k = h ? `${h.plattform}:${h.projekt}` : "";
  const geladen = useLaden(k, () => {
    if (!h) return Promise.resolve([]);
    const da = gemerkt.get(k) ?? befehle.plattform_versionen({ plattform: h.plattform, projekt: h.projekt, minecraft: null, lader: [] });
    gemerkt.set(k, da);
    da.catch(() => gemerkt.delete(k));
    return da;
  });
  return { ...geladen, jetzt: geladen.daten?.find((v) => v.id === h?.version) };
}

/** Modpack auf eine andere Version umstellen. Vor dem Umstellen steht da, was sich ändert. */
export default function Modpackversion({ profil, zu }: { profil: Profil; zu: () => void }) {
  const t = useT();
  const m = t.profilSeite.modpack;
  const { daten, fehler, nochmal, jetzt } = useModpack(profil);
  const [wahl, setWahl] = useState<Version | null>(null);
  const [paket, setPaket] = useState<Paket | null>(null);
  const [vorgang, setVorgang] = useState<string | null>(null);
  const [panne, setPanne] = useState<Fehler | null>(null);
  const zuDa = useRef(true);

  const verwerfen = () => {
    if (paket) void befehle.modpack_verwerfen({ paket: paket.paket }).catch(() => {});
    setPaket(null);
  };
  const beenden = () => {
    zuDa.current = false;
    if (vorgang) void befehle.vorgang_abbrechen({ vorgang }).catch(() => {});
    verwerfen();
    zu();
  };
  const [schliessen, abbruchfrage] = useAbbruch(vorgang !== null, beenden);
  const mit = async (tun: (vorgang: string) => Promise<void>) => {
    const neu = neuerVorgang();
    setVorgang(neu);
    setPanne(null);
    try {
      await tun(neu);
    } catch (f) {
      const e = alsFehler(f);
      if (!e.abbruch && e.code !== "bestaetigung_noetig") setPanne(e);
    }
    setVorgang(null);
  };
  const laden = () =>
    wahl &&
    mit(async (v) => {
      const p = await befehle.modpack_laden({ plattform: wahl.plattform, version: wahl.id, vorgang: v });
      // Inzwischen geschlossen: Das Paket braucht niemand mehr.
      if (zuDa.current) setPaket(p);
      else void befehle.modpack_verwerfen({ paket: p.paket }).catch(() => {});
    });
  const umstellen = (p: Paket) =>
    mit(async (v) => {
      const { hand, sicherung } = await befehle.modpack_umstellen({ profil: profil.id, paket: p.paket, ohne: [], vorgang: v });
      await profileLaden();
      zu();
      melden("gut", m.fertig(profil.name, p.vorschau.version), sicherung ? m.sicherung(sicherung) : undefined);
      if (hand) fragen({ art: "handladung", hand, danach: () => void reparieren(profil.id, profil.name) });
    });

  const v = paket?.vorschau;
  return (
    <Dialog
      titel={m.titel}
      zu={schliessen}
      fuss={
        <>
          {paket && (
            <Knopf stufe="still" className="links" disabled={vorgang !== null} onClick={verwerfen}>
              {t.profilSeite.versionen.andere}
            </Knopf>
          )}
          <Knopf onClick={schliessen}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" laedt={vorgang !== null} disabled={!wahl || wahl.id === jetzt?.id} onClick={() => void (paket ? umstellen(paket) : laden())}>
            {paket ? m.umstellen : t.profilSeite.wechseln.weiter}
          </Knopf>
        </>
      }
    >
      {v ? (
        <div className="planliste">
          <p>{m.text(v.name, v.version)}</p>
          <dl className="angaben">
            <div>
              <dt>Minecraft</dt>
              <dd>{v.minecraft}</dd>
            </div>
            <div>
              <dt>{t.neu.loader}</dt>
              <dd>
                {LADER[v.lader]} {v.lader_version}
              </dd>
            </div>
            <div>
              <dt>{m.inhalte}</dt>
              <dd>{v.inhalte.length}</dd>
            </div>
          </dl>
          <Punkte titel={m.fehlt} liste={v.fehlt} warnung />
          <Punkte titel={m.programme} liste={v.programme} warnung />
          <Punkte titel={m.skriptmods} liste={v.skript_mods} warnung />
          <Punkte titel={m.unbekannt} liste={v.unbekannte_mods} warnung />
          <p className="leise">{m.eigenes}</p>
        </div>
      ) : fehler ? (
        <>
          <Fehlerkasten fehler={fehler} />
          <Knopf onClick={nochmal}>{t.allgemein.nochmal}</Knopf>
        </>
      ) : !daten ? (
        <Laedt titel={t.profilSeite.versionen.laedt} />
      ) : (
        <Versionsliste name={m.titel} versionen={daten} jetzt={jetzt?.nummer ?? null} wahl={wahl?.id ?? null} waehlen={setWahl} />
      )}
      {vorgang && <Balken name={paket ? t.profilSeite.wechseln.stelltUm : m.laedt} />}
      {abbruchfrage}
      {panne && <Fehlerkasten fehler={panne} />}
    </Dialog>
  );
}
