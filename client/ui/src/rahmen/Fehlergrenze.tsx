import { Component, type ReactNode } from "react";
import { Knopf } from "../bausteine/Knopf";
import { Zustand } from "../bausteine/Zustand";
import { gehen } from "../speicher/seiten";
import { useT } from "../sprache";

function Fehlerseite({ fehler, zurueck }: { fehler: Error; zurueck: () => void }) {
  const t = useT();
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
        <pre>{fehler.stack ?? String(fehler)}</pre>
      </details>
    </div>
  );
}

export class Fehlergrenze extends Component<{ children: ReactNode }, { fehler: Error | null }> {
  override state = { fehler: null };
  static getDerivedStateFromError(fehler: Error) {
    return { fehler };
  }
  override render() {
    const { fehler } = this.state;
    return fehler ? <Fehlerseite fehler={fehler} zurueck={() => this.setState({ fehler: null })} /> : this.props.children;
  }
}
