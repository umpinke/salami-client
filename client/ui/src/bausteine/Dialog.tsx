import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { useT } from "../sprache";
import { Knopf, Symbolknopf } from "./Knopf";

interface DialogProps {
  titel: string;
  zu: () => void;
  children: ReactNode;
  fuss?: ReactNode;
  schmal?: boolean;
  /** groß und mit fester Höhe, für Dialoge mit Bereichen an der Seite */
  breit?: boolean;
  /** `alertdialog` für Rückfragen und Fehler */
  dringend?: boolean;
}

/** Echter `<dialog>`: Tab bleibt drin, Esc schließt, der Fokus geht zurück. Startfokus: `data-fokus`. */
export function Dialog({ titel, zu, children, fuss, schmal, breit, dringend }: DialogProps) {
  const t = useT();
  const id = useId();
  const kasten = useRef<HTMLDialogElement>(null);
  const zuletzt = useRef(zu);
  useEffect(() => {
    zuletzt.current = zu;
  });

  useEffect(() => {
    const d = kasten.current;
    if (!d) return;
    const vorher = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    (d.querySelector<HTMLElement>("[data-fokus]") ?? d).focus();
    const abgebrochen = (e: Event) => {
      if (e.target !== d) return;
      e.preventDefault();
      zuletzt.current();
    };
    d.addEventListener("cancel", abgebrochen);
    return () => {
      d.removeEventListener("cancel", abgebrochen);
      d.close();
      if (vorher?.isConnected) vorher.focus();
    };
  }, []);

  return (
    <dialog
      ref={kasten}
      className="dialog"
      role={dringend ? "alertdialog" : undefined}
      aria-labelledby={id}
      data-schmal={schmal || undefined}
      data-breit={breit || undefined}
      tabIndex={-1}
      onPointerDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        const drin = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        if (!drin) zu();
      }}
    >
      <div className="dialog-kopf">
        <h2 id={id}>{titel}</h2>
        <Symbolknopf name={t.allgemein.schliessen} onClick={zu}>
          <X />
        </Symbolknopf>
      </div>
      <div className="dialog-inhalt">{children}</div>
      {fuss && <div className="dialog-fuss">{fuss}</div>}
    </dialog>
  );
}

interface RueckfrageProps {
  titel: string;
  children: ReactNode;
  ja: string;
  gefahr?: boolean;
  laedt?: boolean;
  bestaetigen: () => void;
  zu: () => void;
}

export function Rueckfrage({ titel, children, ja, gefahr, laedt, bestaetigen, zu }: RueckfrageProps) {
  const t = useT();
  return (
    <Dialog
      titel={titel}
      zu={zu}
      schmal
      dringend
      fuss={
        <>
          <Knopf onClick={zu} data-fokus={gefahr || undefined}>
            {t.allgemein.abbrechen}
          </Knopf>
          <Knopf stufe={gefahr ? "gefahr" : "haupt"} laedt={laedt} onClick={bestaetigen} data-fokus={gefahr ? undefined : true}>
            {ja}
          </Knopf>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
