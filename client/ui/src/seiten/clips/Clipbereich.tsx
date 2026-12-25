import { useEffect, useRef, useState } from "react";
import { Knopf } from "../../bausteine/Knopf";
import { Auswahl } from "../../bausteine/Menue";
import { befehle } from "../../bruecke/befehle";
import type { Clipaenderung, Clipeinstellungen, Clipkodierer, Clipqualitaet } from "../../bruecke/clips";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden } from "../../speicher/daten";
import { gehen } from "../../speicher/seiten";
import { dauer, prozent, useT } from "../../sprache";
import { Abschnitt, Kippzeile, Zaehler, Zeile } from "../einstellungen/teile";
import { useLaden } from "../profil/arbeit";
import { groesse } from "../profil/teile";
import { kuerzelVon, ringgroesse } from "./modell";
import { clipEinstellen, clipOrdnerWaehlen, clipOrdnerZurueck, useClips } from "./speicher";
import { useMac, useTaste } from "./teile";

const LAENGEN = [15, 30, 45, 60, 90, 120, 180, 300];
const NACHLAUF = [0, 2, 5, 10, 15, 30];
const GRENZEN = [5, 10, 20, 50, 100, 200, 500, 0];
const HOEHEN = [720, 1080, 1440, 2160];
const BILDER = [24, 30, 60, 120];
const RATEN = [2_000, 4_000, 8_000, 14_000, 20_000, 30_000, 50_000];

const melde = async (tun: Promise<unknown>) => {
  const f = await tun;
  if (f) fehlerMelden(f);
};
const stellen = (a: Clipaenderung) => void melde(clipEinstellen(a));

/** Der Nachbar in der Liste; ein Wert dazwischen, etwa von Hand eingetragen, rückt auf den nächsten. */
function nachbar(liste: number[], wert: number, richtung: 1 | -1): number | undefined {
  return richtung === 1 ? liste.find((x) => x > wert) : liste.findLast((x) => x < wert);
}

/** Klick, Taste drücken, fertig. Esc behält die alte, Rücktaste entfernt sie. */
function Tastenfeld({ name, wert, andere, speichern }: { name: string; wert: string | null; andere: string | null; speichern: (taste: string | null) => void }) {
  const t = useT().clips.einst;
  const mac = useMac();
  const zeigen = useTaste();
  const [wartet, setWartet] = useState(false);
  const [falsch, setFalsch] = useState<string | null>(null);
  const knopf = useRef<HTMLButtonElement>(null);
  const text = wert ? zeigen(wert) : t.tasteKeine;
  useEffect(() => {
    if (!wartet) return;
    // Vor allen anderen: Auch Esc und Strg gehören hier nur diesem Feld.
    const taste = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      const ende = () => {
        setWartet(false);
        setFalsch(null);
      };
      if (e.key === "Escape") return ende();
      if (e.key === "Backspace" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        ende();
        return speichern(null);
      }
      const neu = kuerzelVon(e, mac);
      if (neu === null) return;
      if (neu === "falsch") return setFalsch(t.tasteFalsch);
      if (neu === andere) return setFalsch(t.tasteGleich);
      ende();
      if (neu !== wert) speichern(neu);
    };
    window.addEventListener("keydown", taste, true);
    return () => window.removeEventListener("keydown", taste, true);
  }, [wartet, mac, andere, wert, speichern, t]);
  return (
    <div className="tastenfeld">
      <button
        type="button"
        ref={knopf}
        aria-label={wartet ? t.tasteDruecken : t.tasteAendern(name, text)}
        data-wartet={wartet || undefined}
        onClick={() => setWartet(!wartet)}
        onBlur={() => {
          setWartet(false);
          setFalsch(null);
        }}
      >
        {wartet ? t.tasteDruecken : <kbd>{text}</kbd>}
      </button>
      {wartet && <small role="status">{falsch ?? t.tasteHilfe}</small>}
    </div>
  );
}

function Lautstaerke({ name, wert, speichern }: { name: string; wert: number; speichern: (w: number) => void }) {
  const sprache = useAnsicht((s) => s.sprache);
  const [zieht, setZieht] = useState<number | null>(null);
  const jetzt = zieht ?? wert;
  const fertig = () => {
    if (zieht !== null && zieht !== wert) speichern(zieht);
    setZieht(null);
  };
  return (
    <div className="clipregler">
      <input
        type="range"
        aria-label={name}
        aria-valuetext={prozent(jetzt, sprache)}
        min={0}
        max={2}
        step={0.05}
        value={jetzt}
        ref={(r) => r?.style.setProperty("--voll", `${jetzt * 50}%`)}
        onChange={(e) => setZieht(Number(e.target.value))}
        onPointerUp={fertig}
        onKeyUp={fertig}
        onBlur={fertig}
      />
      <span>{prozent(jetzt, sprache)}</span>
    </div>
  );
}

function Mikrofonwahl({ e }: { e: Clipeinstellungen }) {
  const t = useT().clips.einst;
  const geraete = useLaden("clipmikrofone", () => befehle.clips_mikrofone());
  const liste = geraete.daten ?? [];
  const id = e.microphone_device_id;
  const text = id === null ? t.mikrofonSystem : (liste.find((m) => m.id === id)?.name ?? (geraete.daten ? t.mikrofonWeg : "…"));
  return (
    <Zeile name={t.mikrofonGeraet} text={t.mikrofonGeraetText} auch="Headset Microphone">
      <Auswahl
        name={t.mikrofonGeraet}
        text={text}
        punkte={[
          { id: "system", text: t.mikrofonSystem, gewaehlt: id === null, tun: () => stellen({ microphone_device_id: null }) },
          ...liste.map((m) => ({ id: m.id, text: m.name, gewaehlt: m.id === id, tun: () => stellen({ microphone_device_id: m.id }) })),
        ]}
      />
    </Zeile>
  );
}

/** Bereich „Clips“ der Einstellungen */
export function Clipbereich({ zu }: { zu: () => void }) {
  const t = useT().clips.einst;
  const sprache = useAnsicht((s) => s.sprache);
  const mac = useMac();
  const e = useClips((s) => s.einstellungen);
  if (!e) return null;
  const zahl = (n: number) => new Intl.NumberFormat(sprache, { maximumFractionDigits: 1 }).format(n);
  const mbit = t.mbit(zahl(e.bitrate_kbps / 1000));
  const eigene = e.quality === "custom";
  const zaehler = (feld: "pre_roll_seconds" | "post_roll_seconds", liste: number[], text: string) => (
    <Zaehler
      weniger={t.kuerzer}
      mehr={t.laenger}
      text={text}
      unten={nachbar(liste, e[feld], -1) === undefined}
      oben={nachbar(liste, e[feld], 1) === undefined}
      schritt={(r) => {
        const neu = nachbar(liste, e[feld], r);
        if (neu !== undefined) stellen({ [feld]: neu });
      }}
    />
  );
  const wahl = <W extends string | number>(name: string, liste: W[], jetzt: W, text: (w: W) => string, tun: (w: W) => void) => (
    <Auswahl name={name} text={text(jetzt)} punkte={liste.map((w) => ({ id: String(w), text: text(w), gewaehlt: w === jetzt, tun: () => tun(w) }))} />
  );
  const kodierer: Clipkodierer[] = mac ? ["auto", "video_toolbox", "software"] : ["auto", "nvenc", "amf", "quick_sync", "software"];
  return (
    <>
      <Abschnitt titel={t.aufnahme}>
        <Kippzeile name={t.an} text={t.anText} auch="Replay Highlight F8" an={e.enabled} aendern={(an) => stellen({ enabled: an })} />
        <Zeile name={t.laenge} text={t.laengeText} stand={t.speicher(groesse(ringgroesse(e), sprache))} auch="Sekunden seconds RAM">
          {zaehler("pre_roll_seconds", LAENGEN, dauer(e.pre_roll_seconds, sprache))}
        </Zeile>
        <Zeile name={t.nachlauf} text={t.nachlaufText}>
          {zaehler("post_roll_seconds", NACHLAUF, e.post_roll_seconds ? dauer(e.post_roll_seconds, sprache) : t.nachlaufAus)}
        </Zeile>
        <Zeile name={t.qualitaet} text={t.qualitaetText} stand={t.werte(e.height, e.fps, mbit)} auch="Quality FPS HD">
          {wahl<Clipqualitaet>(t.qualitaet, ["low", "standard", "high", "custom"], e.quality, (q) => t.stufen[q], (quality) => stellen({ quality }))}
        </Zeile>
        <Zeile name={t.zurSeite} text={t.anText}>
          <Knopf
            onClick={() => {
              zu();
              gehen("clips");
            }}
          >
            {t.zurSeite}
          </Knopf>
        </Zeile>
      </Abschnitt>
      <Abschnitt titel={t.tasten}>
        <Zeile name={t.tasteSpeichern} text={t.tasteSpeichernText} auch="Hotkey F8">
          <Tastenfeld name={t.tasteSpeichern} wert={e.hotkey_save} andere={e.hotkey_toggle} speichern={(hotkey_save) => stellen({ hotkey_save })} />
        </Zeile>
        <Zeile name={t.tastePause} text={t.tastePauseText} auch="Hotkey">
          <Tastenfeld name={t.tastePause} wert={e.hotkey_toggle} andere={e.hotkey_save} speichern={(hotkey_toggle) => stellen({ hotkey_toggle })} />
        </Zeile>
      </Abschnitt>
      <Abschnitt titel={t.ton}>
        <Kippzeile name={t.spielton} text={t.spieltonText} auch="Audio Sound" an={e.capture_audio} aendern={(an) => stellen({ capture_audio: an })} />
        {e.capture_audio && (
          <Zeile name={t.spielLaut} text={t.lautText}>
            <Lautstaerke name={t.spielLaut} wert={e.game_volume} speichern={(game_volume) => stellen({ game_volume })} />
          </Zeile>
        )}
        <Kippzeile name={t.mikrofon} text={t.mikrofonText} auch="Stimme Voice" an={e.capture_microphone} aendern={(an) => stellen({ capture_microphone: an })} />
        {e.capture_microphone && (
          <>
            <Mikrofonwahl e={e} />
            <Zeile name={t.mikrofonLaut} text={t.lautText}>
              <Lautstaerke name={t.mikrofonLaut} wert={e.microphone_volume} speichern={(microphone_volume) => stellen({ microphone_volume })} />
            </Zeile>
          </>
        )}
      </Abschnitt>
      <Abschnitt titel={t.platz}>
        <Zeile name={t.grenze} text={t.grenzeText} auch="GB Limit Speicher">
          {wahl(t.grenze, GRENZEN, e.max_storage_gb, (n) => (n ? t.gb(n) : t.ohneGrenze), (max_storage_gb) => stellen({ max_storage_gb }))}
        </Zeile>
        <Zeile name={t.ordner} text={t.ordnerText} stand={<span className="javapfad">{e.output_dir ?? t.ordnerEigen}</span>} auch="Folder Pfad">
          {e.output_dir && <Knopf onClick={() => void melde(clipOrdnerZurueck())}>{t.ordnerZurueck}</Knopf>}
          <Knopf onClick={() => void melde(clipOrdnerWaehlen())}>{t.ordnerWaehlen}</Knopf>
        </Zeile>
      </Abschnitt>
      <Abschnitt titel={t.mehr}>
        {eigene && (
          <>
            <Zeile name={t.aufloesung} text={t.aufloesungText} auch="Resolution 4K">
              {wahl(t.aufloesung, HOEHEN, e.height, (h) => `${Math.round((h * 16) / 9)} × ${h}`, (h) => stellen({ height: h, width: Math.round((h * 16) / 9) }))}
            </Zeile>
            <Zeile name={t.bilder} text={t.bilderText} auch="FPS">
              {wahl(t.bilder, BILDER, e.fps, String, (fps) => stellen({ fps }))}
            </Zeile>
            <Zeile name={t.bitrate} text={t.bitrateText} auch="Bitrate">
              {wahl(t.bitrate, RATEN, e.bitrate_kbps, (k) => t.mbit(zahl(k / 1000)), (bitrate_kbps) => stellen({ bitrate_kbps }))}
            </Zeile>
          </>
        )}
        <Zeile name={t.kodierer} text={t.kodiererText} auch="Encoder NVENC AMF QuickSync GPU">
          {wahl(t.kodierer, kodierer, e.encoder, (k) => t.kodiererName[k], (encoder) => stellen({ encoder }))}
        </Zeile>
      </Abschnitt>
    </>
  );
}
