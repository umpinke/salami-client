import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Buddyplatz, Emote } from "../../../bruecke/dienste";
import { Dreher } from "../../../skin3d/Skinfigur";
import { skinLaden } from "../../../skin3d/textur";
import { aufnehmen, HOCH, type Blick } from "./ausschnitt";
import { standzeit, uhr } from "./bewegung";
import type { Aussehen3d } from "./bilder";
import { flachMalen } from "./flach";
import { Puppe, stueckname, type Rueckenart, type Stueck } from "./puppe";
import { beiWechsel, ruhig, wach } from "./ruhe";
import { umhangLaden, type GeladenerUmhang, type Umhang } from "./umhaenge";

export interface Aufstellung {
  stuecke: Stueck[];
  umhang: Umhang | null;
  ruecken: Rueckenart;
  emote: Emote | null;
  mini: Buddyplatz | null;
  blick: Blick;
}

/** Etwa 30 Bilder je Sekunde; ein langsamer Rechner zeichnet seltener. */
const ABSTAND = 32;

/** Hält eine Puppe in Bewegung, solange das Fenster vorn ist und sie zu sehen ist. */
class Regie {
  readonly dreher: Dreher;
  private umhang: GeladenerUmhang | null = null;
  private ruecken: Rueckenart = "umhang";
  private emote: { was: Emote; ab: number } | null = null;
  private zeit = 0;
  private bild = 0;
  private zuletzt = 0;
  private sichtbar = true;
  private erstesMal = true;
  private ab: () => void;

  constructor(readonly puppe: Puppe) {
    this.dreher = new Dreher({
      drehen: (q, h) => puppe.drehen(q, h),
      // Läuft die Bewegung, zeichnet sie ohnehin gleich.
      zeichnen: () => {
        if (!this.bild) this.malen();
      },
    });
    this.dreher.hoch = HOCH;
    this.ab = beiWechsel(() => this.anstossen());
  }

  sehen(sichtbar: boolean) {
    this.sichtbar = sichtbar;
    this.anstossen();
  }

  umhaengen(u: GeladenerUmhang | null, art: Rueckenart) {
    this.umhang = u;
    this.ruecken = art;
    this.puppe.umhaengen(u?.flaeche ?? null, art);
  }

  stellen(a: Aufstellung) {
    const { puppe, dreher } = this;
    if (this.emote?.was !== a.emote) this.emote = a.emote && { was: a.emote, ab: this.zeit };
    puppe.spielen(a.emote);
    puppe.tragen(a.stuecke);
    puppe.miniMe(a.mini);
    puppe.bewegen(this.zeit);
    const { quer, kasten, mitte } = aufnehmen(puppe, a.blick, false);
    const sofort = this.erstesMal || !wach();
    puppe.fassen(kasten, { mitte, sofort });
    if (sofort) dreher.quer = quer;
    this.erstesMal = false;
    dreher.hin(quer);
    puppe.drehen(dreher.quer, dreher.hoch);
    this.anstossen();
  }

  /** Ein Bild zeichnen und weiterlaufen, wenn sich etwas bewegen darf */
  anstossen = () => {
    if (!this.bild) this.bild = requestAnimationFrame(this.schritt);
  };

  private schritt = (jetzt: number) => {
    this.bild = 0;
    if (!this.sichtbar) return;
    const laeuft = wach();
    const vorbei = jetzt - this.zuletzt;
    if (laeuft && vorbei < Math.max(ABSTAND, this.puppe.dauer * 3) - 4) return this.anstossen();
    this.zuletzt = jetzt;
    if (laeuft) {
      this.zeit += Math.min(0.1, vorbei / 1000);
      this.puppe.gleiten(Math.min(6, vorbei / 16.7));
      if (this.umhang?.zeigen?.(this.zeit)) this.puppe.umhaengen(this.umhang.flaeche, this.ruecken);
    }
    this.malen();
    if (laeuft) this.anstossen();
  };

  private malen() {
    const e = this.emote;
    this.puppe.bewegen(this.zeit, e ? (ruhig() ? { t: standzeit(e.was), kraft: 1 } : uhr(e.was, this.zeit - e.ab)) : undefined);
    this.puppe.zeichnen();
  }

  weg() {
    this.ab();
    this.dreher.halt();
    cancelAnimationFrame(this.bild);
    this.puppe.weg();
  }
}

/** Umhang, der gerade gemalt wird: dieselbe Zeichenfläche, `stand` zählt die Änderungen */
export interface Gemaltes {
  flaeche: HTMLCanvasElement;
  stand: number;
}

interface BuehneProps {
  name: string;
  aussehen: Aussehen3d;
  aufstellung: Aufstellung;
  gemalt?: Gemaltes;
}

/** Große Figur mit allem, was sie trägt. Drehen mit Maus, Finger oder Pfeiltasten; ohne WebGL ein flaches Bild. */
export function Buehne({ name, aussehen, aufstellung, gemalt }: BuehneProps) {
  const kasten = useRef<HTMLDivElement>(null);
  const zug = useRef<{ x: number; y: number; zeit: number } | null>(null);
  const [regie, setRegie] = useState<Regie | null>(null);
  const [angezogen, setAngezogen] = useState("");
  const [ohne3d, setOhne3d] = useState(false);
  const [flach, setFlach] = useState<string | null>(null);
  const [zieht, setZieht] = useState(false);
  const { bild, arme } = aussehen;
  const { umhang, ruecken } = aufstellung;

  useEffect(() => {
    const k = kasten.current;
    if (!k || ohne3d) return;
    let r: Regie;
    try {
      r = new Regie(new Puppe());
    } catch {
      const spaeter = setTimeout(() => setOhne3d(true));
      return () => clearTimeout(spaeter);
    }
    const { flaeche } = r.puppe;
    if (flaeche) k.prepend(flaeche);
    const messen = new ResizeObserver(() => {
      if (!k.clientWidth || !k.clientHeight) return;
      r.puppe.groesse(k.clientWidth, k.clientHeight, Math.min(2, window.devicePixelRatio || 1));
      r.anstossen();
    });
    messen.observe(k);
    const sehen = new IntersectionObserver(([e]) => r.sehen(!!e?.isIntersecting));
    sehen.observe(k);
    const verloren = () => setOhne3d(true);
    flaeche?.addEventListener("webglcontextlost", verloren);
    const bereit = setTimeout(() => setRegie(r));
    return () => {
      clearTimeout(bereit);
      messen.disconnect();
      sehen.disconnect();
      flaeche?.removeEventListener("webglcontextlost", verloren);
      r.weg();
      setRegie(null);
      setAngezogen("");
    };
  }, [ohne3d]);

  useEffect(() => {
    if (!regie) return;
    let da = true;
    skinLaden(bild)
      .then((skin) => {
        if (!da) return;
        regie.puppe.anziehen(skin, arme);
        regie.anstossen();
        setAngezogen(bild);
      })
      .catch(() => {});
    return () => {
      da = false;
    };
  }, [regie, bild, arme]);

  const kennung = umhang?.kennung;
  const [geladen, setGeladen] = useState("");
  const malt = !!gemalt;
  useEffect(() => {
    if (!regie || malt) return;
    let da = true;
    const laden = umhang ? umhangLaden(umhang, ruhig()) : Promise.resolve(null);
    laden
      .catch(() => null)
      .then((u) => {
        if (!da) return;
        regie.umhaengen(u, ruecken);
        regie.anstossen();
        setGeladen(`${umhang?.kennung}/${ruecken}`);
      });
    return () => {
      da = false;
    };
    // `umhang` ist bei jedem Zeichnen neu, seine Kennung nicht.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regie, malt, kennung, umhang?.bild, ruecken]);

  useEffect(() => {
    if (!regie || !gemalt) return;
    regie.umhaengen({ flaeche: gemalt.flaeche }, ruecken);
    regie.anstossen();
  }, [regie, gemalt, ruecken]);

  const { stuecke, emote, mini, blick } = aufstellung;
  const stand = [stuecke.map(stueckname).join(), emote?.id, mini, blick.art, blick.art === "stueck" ? stueckname(blick.stueck) : "", malt ? ruecken : geladen, angezogen].join("|");
  const jetzt = useMemo(
    () => aufstellung,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stand],
  );
  useEffect(() => {
    if (regie && angezogen) regie.stellen(jetzt);
  }, [regie, angezogen, jetzt]);

  useEffect(() => {
    if (!ohne3d) return;
    let da = true;
    const k = kasten.current;
    void skinLaden(bild)
      .then((skin) => flachMalen(skin, arme, jetzt.stuecke, jetzt.blick, (k?.clientWidth ?? 300) * 2, (k?.clientHeight ?? 400) * 2))
      .then((b) => da && setFlach(b))
      .catch(() => {});
    return () => {
      da = false;
    };
  }, [ohne3d, bild, arme, jetzt]);

  const taste = (e: KeyboardEvent) => {
    const [x, y] = ({ ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] } as Record<string, [number, number]>)[e.key] ?? [0, 0];
    if ((!x && !y) || !regie || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    regie.dreher.ziehen(x, y);
    regie.dreher.loslassen(1000);
  };
  const los = (e: PointerEvent) => {
    if (zug.current) regie?.dreher.loslassen(e.timeStamp - zug.current.zeit);
    zug.current = null;
    setZieht(false);
  };

  return (
    <div
      ref={kasten}
      className="skinfigur shopfigur"
      role="img"
      aria-label={name}
      tabIndex={ohne3d ? undefined : 0}
      data-flach={ohne3d || undefined}
      data-zieht={zieht || undefined}
      data-bereit={(ohne3d ? !!flach : !!angezogen) || undefined}
      onKeyDown={taste}
      onPointerDown={(e) => {
        if (e.button !== 0 || !regie || ohne3d) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        zug.current = { x: e.clientX, y: e.clientY, zeit: e.timeStamp };
        regie.dreher.halten();
        setZieht(true);
      }}
      onPointerMove={(e) => {
        const z = zug.current;
        if (!z || !regie) return;
        regie.dreher.ziehen(e.clientX - z.x, e.clientY - z.y);
        zug.current = { x: e.clientX, y: e.clientY, zeit: e.timeStamp };
      }}
      onPointerUp={los}
      onPointerCancel={los}
    >
      {ohne3d && flach && <img src={flach} alt="" draggable={false} />}
    </div>
  );
}
