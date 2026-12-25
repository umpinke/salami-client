import { FolderOpen, PowerOff, ScrollText, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog } from "../bausteine/Dialog";
import { Knopf } from "../bausteine/Knopf";
import { befehle } from "../bruecke/befehle";
import type { Absturzdeutung, Lauf, Profil } from "../bruecke/typen";
import { useProfilmenue } from "../seiten/profil/menue";
import { aendern } from "../seiten/profil/teile";
import { useAnsicht } from "../speicher/ansicht";
import { fehlerMelden, useDaten } from "../speicher/daten";
import { melden } from "../speicher/meldungen";
import { gehen } from "../speicher/seiten";
import { beantwortet, starten } from "../speicher/start";
import { dauer, useT } from "../sprache";

const LADERNAME = { fabric: "Fabric", quilt: "Quilt", neoforge: "NeoForge", forge: "Forge" };
const UNKLAR: Absturzdeutung = { art: null, mods: [], verlangt: [], stelle: null };
type Verdacht = Absturzdeutung["mods"][number];

function ausschalten(p: Profil, m: Verdacht): Promise<unknown> {
  if (m.ort === "inhalt") return befehle.inhalte_schalten({ profil: p.id, inhalte: [m.id], an: false });
  if (m.ort === "eigene") return befehle.eigene_schalten({ profil: p.id, kennungen: [m.kennung], an: false });
  return aendern(p.id, { disabled_pack_mods: [...p.disabled_pack_mods, { mod_id: m.id, game_version: p.game_version, loader: p.loader }] });
}

export function Absturz({ lauf }: { lauf: Lauf }) {
  const t = useT();
  const s = t.start;
  const sprache = useAnsicht((a) => a.sprache);
  const profil = useDaten((d) => d.profile?.find((p) => p.id === lauf.profil));
  const menue = useProfilmenue();
  const [bericht, setBericht] = useState<string | null>(null);
  const [deutung, setDeutung] = useState<Absturzdeutung | null>(null);
  const [aus, setAus] = useState<string[]>([]);
  const [schaltet, setSchaltet] = useState(false);
  const [laedt, setLaedt] = useState(false);
  const { ende } = lauf;

  useEffect(() => {
    let da = true;
    befehle
      .lauf_absturzbericht({ lauf: lauf.id })
      .then((b) => da && setBericht(b))
      .catch(() => {});
    befehle
      .lauf_absturz_deuten({ lauf: lauf.id })
      .catch(() => UNKLAR)
      .then((d) => da && setDeutung(d));
    return () => {
      da = false;
    };
  }, [lauf.id]);

  const hochladen = async () => {
    setLaedt(true);
    try {
      const link = await befehle.lauf_protokoll_hochladen({ lauf: lauf.id });
      await befehle.text_kopieren({ text: link });
      melden("gut", s.logKopiert, link);
    } catch (f) {
      fehlerMelden(f);
    }
    setLaedt(false);
  };
  const abschalten = async (m: Verdacht) => {
    if (!profil) return;
    setSchaltet(true);
    try {
      if ((await ausschalten(profil, m)) !== false) setAus((l) => [...l, m.name]);
    } catch (f) {
      fehlerMelden(f);
    }
    setSchaltet(false);
  };
  const weiter = (tun: () => void) => () => {
    beantwortet();
    tun();
  };

  const verdacht = (deutung?.mods ?? []).filter((m) => !aus.includes(m.name));
  const [erste, zweite] = verdacht;
  const { art } = deutung ?? UNKLAR;
  const javasache = art === "speicher_spiel" || art === "speicher_rechner" || art === "java_alt" || art === "java_argument";
  const probe = aus.length > 0;
  const nochmal = profil && (
    <Knopf stufe={probe || art === "platte_voll" || art === "grafik" ? "haupt" : "feld"} onClick={weiter(() => void starten({ profil: profil.id }))}>
      {s.nochmal}
    </Knopf>
  );
  const haupt = () => {
    if (!deutung || !profil || probe || art === "platte_voll" || art === "grafik") return null;
    if (javasache && !erste) {
      return (
        <Knopf stufe="haupt" onClick={() => menue.dialog(profil, "bearbeiten", "java")}>
          {s.absturzJava}
        </Knopf>
      );
    }
    if (erste && !zweite) {
      return (
        <Knopf stufe="haupt" symbol={<PowerOff aria-hidden />} laedt={schaltet} aria-label={s.absturzModAusName(erste.name)} onClick={() => void abschalten(erste)}>
          {s.absturzModAus}
        </Knopf>
      );
    }
    if (profil.loader === "vanilla") return null;
    return (
      <Knopf stufe={erste ? "feld" : "haupt"} onClick={weiter(() => gehen({ seite: "profil", profil: profil.id, reiter: "inhalte", art: "mod" }))}>
        {s.absturzMods}
      </Knopf>
    );
  };

  const angaben: [string, string][] = [
    [s.absturzVersion, [lauf.minecraft, lauf.lader && `${LADERNAME[lauf.lader.art]} ${lauf.lader.version}`].filter(Boolean).join(", ")],
    [s.absturzDauer, dauer(ende?.dauer_sekunden ?? 0, sprache)],
    [s.absturzCode, String(ende?.code ?? ende?.signal ?? "–")],
  ];

  return (
    <Dialog
      titel={s.absturzTitel(profil?.name ?? "Minecraft")}
      zu={beantwortet}
      dringend
      fuss={
        <>
          {nochmal}
          {haupt()}
        </>
      }
    >
      <div className="absturzgrund" role="status">
        {!deutung ? (
          <p>{s.absturzSucht}</p>
        ) : probe ? (
          <p>{s.absturzAus(aus.join(", "))}</p>
        ) : (
          <>
            {art && <b>{s.absturzArt[art][0]}</b>}
            {deutung.verlangt.length > 0 && (
              <ul>
                {deutung.verlangt.slice(0, 4).map((v) => (
                  <li key={v.mod_name + v.braucht}>{s.absturzBraucht(v.mod_name, v.braucht)}</li>
                ))}
              </ul>
            )}
            {art && <p>{s.absturzArt[art][1]}</p>}
            {erste && !deutung.verlangt.length && (
              <>
                <b>{s.absturzVielleicht(erste.name, zweite?.name)}</b>
                <p>{s.absturzProbe(zweite ? 2 : 1)}</p>
              </>
            )}
            {!art && !erste && <p>{s.absturzUnklar}</p>}
          </>
        )}
        {!probe && zweite && (
          <div className="absturzwahl">
            {verdacht.map((m) => (
              <Knopf key={m.name} symbol={<PowerOff aria-hidden />} disabled={schaltet} onClick={() => void abschalten(m)}>
                {s.absturzModAusName(m.name)}
              </Knopf>
            ))}
          </div>
        )}
      </div>
      <p>{s.absturzWelten}</p>
      <dl className="angaben">
        {angaben.map(([name, wert]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{wert}</dd>
          </div>
        ))}
      </dl>
      {bericht && (
        <details className="technisch">
          <summary>{s.absturzBericht}</summary>
          <pre tabIndex={0}>{bericht}</pre>
        </details>
      )}
      <div className="absturzhilfe">
        <button type="button" className="textknopf mit-symbol" onClick={weiter(() => gehen({ seite: "logs", lauf: lauf.id, stelle: deutung?.stelle ?? undefined }))}>
          <ScrollText aria-hidden />
          {s.logAnsehen}
        </button>
        {profil && (
          <button type="button" className="textknopf mit-symbol" onClick={() => void befehle.profil_ordner_oeffnen({ profil: profil.id, ordner: "logs" }).catch(fehlerMelden)}>
            <FolderOpen aria-hidden />
            {s.logOrdner}
          </button>
        )}
        <button type="button" className="textknopf mit-symbol" disabled={laedt} aria-busy={laedt || undefined} onClick={() => void hochladen()}>
          <Upload aria-hidden />
          {s.logHochladen}
        </button>
      </div>
      <p className="leise">{s.logHochladenText}</p>
      {menue.knoten}
    </Dialog>
  );
}
