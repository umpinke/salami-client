import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Slice } from "./Slice";

const SLOT = "schnitt-head-slot";
const BAND_SLOT = "schnitt-band-slot";
const BACK_SLOT = "schnitt-back-slot";
const DISC_SLOT = "schnitt-disc-slot";
const TITLE_SLOT = "schnitt-title-slot";

export interface PageBand {
  /** flach = eine Zeile (76 px), mittel = Titel und Unterzeile, gross = eigene Bühne; Bedienung dann darunter. */
  size: "flach" | "mittel" | "gross";
  /**
   * Scheibe: "band" liegt rechts im Band und wird vom Blatt angeschnitten; "links" und "rechts" ziehen das Band als
   * Spalte hinter der Figur nach unten (Breite `--figur`, Skins und Shop).
   */
  disc?: "band" | "links" | "rechts";
}

/** Band der Hauptseiten. Wer hier fehlt, ist eine Arbeitsseite: flach und ohne Scheibe. */
export const PAGE_BAND: Record<string, PageBand | undefined> = {
  profiles: { size: "gross", disc: "band" },
  skins: { size: "flach", disc: "links" },
  capes: { size: "mittel", disc: "rechts" },
};

/** Rotes Band unter der Leiste mit dem Namen der Seite; daneben (bei „gross“ darunter) Platz für `HeadSlot`. */
export function PageHead({ title, band = { size: "flach" } }: { title: string; band?: PageBand }) {
  const large = band.size === "gross";
  return (
    <>
      <header className="schnitt-head" data-size={band.size}>
        {band.disc === "band" && <Disc />}
        <div id={BACK_SLOT} />
        <h1>
          <span id={TITLE_SLOT} />
          <span>{title}</span>
        </h1>
        <div id={large ? BAND_SLOT : SLOT} />
      </header>
      {large && <div id={SLOT} className="schnitt-werkzeug" />}
      {(band.disc === "links" || band.disc === "rechts") && (
        <div className="schnitt-figurband" data-side={band.disc}>
          <Disc />
        </div>
      )}
    </>
  );
}

/** Die große Scheibe. Der Behälter muss sie anschneiden (`overflow: hidden`) und ihre Lage setzen. */
export function Disc() {
  return (
    <div className="schnitt-disc">
      <Slice />
      <div id={DISC_SLOT} />
    </div>
  );
}

function Slot({ id, children }: { id: string; children: ReactNode }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setTarget(document.getElementById(id)), [id]);
  return target ? createPortal(children, target) : null;
}

/** Suche und Knöpfe der Seite: im flachen Band rechts neben dem Titel, beim großen Band in der Zeile darunter. */
export function HeadSlot({ children }: { children: ReactNode }) {
  return <Slot id={SLOT}>{children}</Slot>;
}

/** Inhalt des großen Bandes (z. B. das gewählte Profil). Der Seitenname wird dann nur noch vorgelesen. */
export function BandSlot({ children }: { children: ReactNode }) {
  return <Slot id={BAND_SLOT}>{children}</Slot>;
}

/** `BackButton` links oben im Band, über dem Titel; das flache Band wird dafür etwas höher. */
export function BackSlot({ children }: { children: ReactNode }) {
  return <Slot id={BACK_SLOT}>{children}</Slot>;
}

/** Eigener Titel einer Unterseite im flachen Band statt des Reiternamens (Mod-Detailseite, Sync Packs). */
export function HeadTitle({ children }: { children: ReactNode }) {
  return <Slot id={TITLE_SLOT}>{children}</Slot>;
}

/** Etwas mitten auf die Scheibe legen (Profilbild). */
export function DiscSlot({ children }: { children: ReactNode }) {
  return <Slot id={DISC_SLOT}>{children}</Slot>;
}

/** Die Scheibe weiterdrehen, z. B. beim Wechsel des gewählten Profils. */
export function turnSlice(degrees: number) {
  document.documentElement.style.setProperty("--schnitt-turn", `${degrees}deg`);
}
