import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Dialog } from "../../bausteine/Dialog";
import { Knopf } from "../../bausteine/Knopf";
import type { Kurzinfo, Plan as Planung } from "../../bruecke/typen";
import { setzen, useAnsicht } from "../../speicher/ansicht";
import { useDaten } from "../../speicher/daten";
import { useT } from "../../sprache";
import { LADER } from "../gemeinsam";
import { dazu, frageSchliessen, planBestaetigen, type Planfrage } from "./einbau";
import { dateigroesse, schluessel } from "./gemeinsam";
import { Haken } from "./Haken";
import { Kachel } from "./Kachel";

function Warnung({ titel, zeilen, text }: { titel: string; zeilen: string[]; text?: string }) {
  return (
    <section className="planwarnung">
      <TriangleAlert aria-hidden />
      <div>
        <h3>{titel}</h3>
        <ul>
          {zeilen.map((z) => (
            <li key={z}>{z}</li>
          ))}
        </ul>
        {text && <p>{text}</p>}
      </div>
    </section>
  );
}

function Teil({ titel, text, children }: { titel: string; text?: string; children: ReactNode }) {
  return (
    <section className="planteil">
      <h3>{titel}</h3>
      {text && <p className="leise">{text}</p>}
      <ul>{children}</ul>
    </section>
  );
}

/** Übersicht vor dem Einbau: was mitkommt, was empfohlen ist, was nicht zusammenpasst */
export function Plan({ frage }: { frage: Planfrage }) {
  const t = useT();
  const m = t.modsSeite;
  const { sprache, ohneNachfrage } = useAnsicht();
  const { plan, auftrag, angeboten, gewaehlt, shadermod, rechnet } = frage;
  const profil = useDaten((s) => s.profile?.find((p) => p.id === frage.profil));
  const eigene = new Set(auftrag.waren.map(schluessel));
  const extra = new Map([...(shadermod ? [shadermod] : []), ...angeboten].map((k) => [schluessel(k), k]));
  const von = (l: Planung["posten"]) => l.map((x) => ({ ...x, name: schluessel(x.version) }));
  const posten = von(plan.posten);
  const selbst = posten.filter((x) => eigene.has(x.name));
  const noetig = posten.filter((x) => !eigene.has(x.name) && !extra.has(x.name));
  const unpassend = plan.posten.filter((x) => x.unpassend);
  const heikel = plan.konflikte.length > 0 || plan.fehlt.length > 0 || unpassend.length > 0;
  const bild = (name: string) => auftrag.waren.find((w) => schluessel(w) === name)?.bild ?? null;

  const zeile = (x: (typeof posten)[number]) => (
    <li key={x.name}>
      <Kachel titel={x.titel} bild={bild(x.name)} groesse="klein" />
      <div>
        <b>{x.titel}</b>
        <small>
          <span>{x.version.nummer}</span>
          {x.fuer && <span>{m.planFuer(x.fuer)}</span>}
          {x.ersetzt && <span>{m.planErsetzt}</span>}
        </small>
      </div>
      {x.version.datei.groesse && <small>{dateigroesse(x.version.datei.groesse, sprache)}</small>}
    </li>
  );
  const wahl = (k: Kurzinfo, text: string) => {
    const an = gewaehlt.includes(schluessel(k));
    return (
      <li key={schluessel(k)} data-wahl onClick={() => void dazu(k)}>
        <Haken name={k.titel} an={an} aendern={() => void dazu(k)} />
        <Kachel titel={k.titel} bild={k.bild} groesse="klein" />
        <div>
          <b>{text}</b>
          <small>
            <span>{k.beschreibung}</span>
          </small>
        </div>
      </li>
    );
  };

  return (
    <Dialog
      titel={auftrag.waren.length === 1 ? m.planTitel(auftrag.waren[0]?.titel ?? "") : m.zielMerkliste}
      zu={frageSchliessen}
      fuss={
        <>
          <Knopf onClick={frageSchliessen}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" data-fokus laedt={rechnet} disabled={!plan.posten.length && !plan.einschalten.length} onClick={planBestaetigen}>
            {heikel ? m.planTrotzdem : m.planInstallieren(plan.posten.length)}
          </Knopf>
        </>
      }
    >
      {profil && <p className="planziel">{m.planZiel(profil.name, `${profil.game_version} ${LADER[profil.loader]}`)}</p>}
      {plan.konflikte.length > 0 && <Warnung titel={m.planKonflikt} zeilen={plan.konflikte.map((k) => m.planKonfliktZeile(k.titel, k.mit))} text={m.planKonfliktText} />}
      {plan.fehlt.length > 0 && <Warnung titel={m.planFehlt} zeilen={plan.fehlt.map((f) => m.planFehltZeile(f.titel, f.fuer))} text={m.planFehltText} />}
      {unpassend.length > 0 && <Warnung titel={m.planUnpassend} zeilen={unpassend.map((x) => `${x.titel} ${x.version.nummer}`)} text={m.planUnpassendText} />}
      {frage.geht_nicht.length > 0 && <Warnung titel={m.planGehtNicht} zeilen={frage.geht_nicht} />}
      {shadermod && <Teil titel={m.planShader}>{wahl(shadermod, m.planShaderText(shadermod.titel))}</Teil>}
      {selbst.length > 0 && <Teil titel={m.planInstalliert}>{selbst.map(zeile)}</Teil>}
      {(noetig.length > 0 || plan.einschalten.length > 0) && (
        <Teil titel={m.planNoetig} text={plan.einschalten.length ? m.planEinschalten(plan.einschalten.length) : undefined}>
          {noetig.map(zeile)}
        </Teil>
      )}
      {angeboten.length > 0 && (
        <Teil titel={m.planOptional} text={m.planOptionalText}>
          {angeboten.map((k) => wahl(k, k.titel))}
        </Teil>
      )}
      {!heikel && !shadermod && (
        <label className="plannicht">
          <Haken name={m.planNichtFragen} an={ohneNachfrage} aendern={() => setzen({ ohneNachfrage: !ohneNachfrage })} />
          <span>{m.planNichtFragen}</span>
        </label>
      )}
    </Dialog>
  );
}
