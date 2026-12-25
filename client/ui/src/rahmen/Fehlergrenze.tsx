import { Component, type ReactNode } from "react";
import { Knopf } from "../bausteine/Knopf";
import { Zustand } from "../bausteine/Zustand";
import { befehle } from "../bruecke/befehle";
import { fehlerMelden, useDaten } from "../speicher/daten";
import { melden } from "../speicher/meldungen";
import { gehen } from "../speicher/seiten";
import { useT } from "../sprache";
import { Fensterknoepfe } from "./Fensterknoepfe";

/** Aus Fehlern beliebiger Art etwas, das sich weitergeben lässt; WebKit nennt die Meldung nicht im `stack`. */
export function einzelheiten(fehler: unknown, version = ""): string {
  const e = fehler instanceof Error ? fehler : new Error(String(fehler));
  const kopf = `${e.name}: ${e.message}`;
  return [version && `Salami Client ${version}`, e.stack?.includes(e.message) ? e.stack : `${kopf}\n${e.stack ?? ""}`].filter(Boolean).join("\n").trim();
}

function Fehlerseite({ fehler, zurueck }: { fehler: unknown; zurueck: () => void }) {
  const t = useT();
  const text = einzelheiten(fehler, useDaten.getState().programm?.version);
  const kopieren = () =>
    void befehle
      .text_kopieren({ text })
      .then(() => melden("gut", t.allgemein.kopiert))
      .catch(fehlerMelden);
  return (
    <div className="fehlerseite">
      <Zustand
        fehler
        titel={t.fehler.titel}
        text={t.fehler.text}
        knoepfe={
          <>
            <Knopf onClick={() => location.reload()}>{t.fehler.neuLaden}</Knopf>
            <Knopf
              stufe="haupt"
              onClick={() => {
                gehen("spielen");
                zurueck();
              }}
            >
              {t.fehler.startseite}
            </Knopf>
          </>
        }
      />
      <details className="technisch">
        <summary>{t.allgemein.technisch}</summary>
        <pre tabIndex={0}>{text}</pre>
        <Knopf stufe="still" onClick={kopieren}>
          {t.fehler.kopieren}
        </Knopf>
      </details>
    </div>
  );
}

interface Props {
  children: ReactNode;
  /** Um alles herum: Fällt auch die Leiste aus, braucht das Fenster trotzdem seine Knöpfe. */
  ganz?: boolean;
  /** Ein anderer Ort ist ein neuer Versuch. */
  ort?: unknown;
}

export class Fehlergrenze extends Component<Props, { fehler: unknown; kaputt: boolean }> {
  override state = { fehler: null, kaputt: false };
  static getDerivedStateFromError(fehler: unknown) {
    return { fehler, kaputt: true };
  }
  override componentDidCatch(fehler: unknown) {
    void befehle.fehler_melden({ text: einzelheiten(fehler) }).catch(() => {});
  }
  override componentDidUpdate(vorher: Props) {
    if (this.state.kaputt && vorher.ort !== this.props.ort) this.setState({ fehler: null, kaputt: false });
  }
  override render() {
    if (!this.state.kaputt) return this.props.children;
    const seite = <Fehlerseite fehler={this.state.fehler} zurueck={() => this.setState({ fehler: null, kaputt: false })} />;
    if (!this.props.ganz) return seite;
    return (
      <div className="fenster">
        <header className="leiste" data-tauri-drag-region>
          <img className="leiste-logo" src="/logo.png" alt="" />
          <b className="leiste-name">Salami Client</b>
          <div className="leiste-ende">
            <Fensterknoepfe />
          </div>
        </header>
        <main className="inhalt">{seite}</main>
      </div>
    );
  }
}
