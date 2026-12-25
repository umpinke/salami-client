import { AppWindow, Coffee, ImageUp, MonitorCog, Package, PackageOpen, RefreshCw, Settings2, Trash2, Wrench } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Dialog } from "../../bausteine/Dialog";
import { Knopf } from "../../bausteine/Knopf";
import { Auswahl } from "../../bausteine/Menue";
import { Schalterzeile } from "../../bausteine/Schalter";
import { Speicherregler } from "../../bausteine/Speicherregler";
import { befehle } from "../../bruecke/befehle";
import type { Einstellungsaenderung, JavaAngaben, Profil } from "../../bruecke/typen";
import { Fehlerkasten } from "../../anmeldung/Anmeldestand";
import { alsFehler, fehlerMelden, profileLaden, useDaten, useLauf } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { reparieren, useAblauf } from "../../speicher/start";
import { useT } from "../../sprache";
import { LADER } from "../gemeinsam";
import { arbeiten, useArbeit, useLaden } from "./arbeit";
import { bildEntfernen, bildWaehlen, useGruppen } from "./Kopf";
import { ohneFarbcodes } from "./liste";
import type { Profildialog } from "./menue";
import { useModpack } from "./Modpackversion";
import { Profilbild } from "./Profilbild";
import { Salami } from "./Salami";
import { aendern, Laufhinweis, Textfeld } from "./teile";

const BEREICHE = { allgemein: Settings2, installation: Wrench, java: Coffee, fenster: AppWindow, salami: Package } as const;
export type Bereich = keyof typeof BEREICHE;

interface TeilProps {
  profil: Profil;
  wechsel: (d: Profildialog) => void;
}

/** Zeile mit Name und Erklärung links, Bedienung rechts */
function Zeile({ name, text, children }: { name: string; text?: ReactNode; children: ReactNode }) {
  return (
    <div className="schalterzeile">
      <div>
        <b>{name}</b>
        {text && <small>{text}</small>}
      </div>
      <div className="zeilenende">{children}</div>
    </div>
  );
}

function Allgemein({ profil }: TeilProps) {
  const t = useT().profilSeite;
  const e = t.einstellungen;
  const konten = useDaten((s) => s.konten);
  const gruppen = useGruppen(profil);
  const konto = konten?.find((k) => k.id === profil.preferred_account_id);
  const ziele = useLaden(profil.id, async () => {
    const [welten, server] = await Promise.allSettled([befehle.welten_liste({ profil: profil.id }), befehle.server_liste({ profil: profil.id })]);
    return {
      welten: welten.status === "fulfilled" ? welten.value : [],
      server: server.status === "fulfilled" ? server.value.server.filter((s) => !s.versteckt) : [],
    };
  }).daten;
  const ziel = profil.settings.quick_play_path;
  const zielname = ohneFarbcodes(ziele?.welten.find((w) => w.ordner === ziel)?.name ?? ziele?.server.find((s) => s.adresse === ziel)?.name ?? ziel ?? "");
  const zielSetzen = (quick_play_path: string | null) => void aendern(profil.id, { settings: { quick_play_path } });
  return (
    <>
      <div className="einst-kopf">
        <Profilbild profil={profil} />
        <div>
          <Knopf symbol={<ImageUp aria-hidden />} onClick={() => void bildWaehlen(profil)}>
            {t.kopf.bildWaehlen}
          </Knopf>
          {profil.banner && (
            <Knopf stufe="still" symbol={<Trash2 aria-hidden />} onClick={() => bildEntfernen(profil)}>
              {t.kopf.bildWeg}
            </Knopf>
          )}
        </div>
      </div>
      <Textfeld name={t.kopf.name} wert={profil.name} pflicht maxLength={64} speichern={(name) => aendern(profil.id, { name })} />
      <Textfeld name={e.notiz} wert={profil.description ?? ""} platzhalter={e.notizBeispiel} mehrzeilig maxLength={500} speichern={(d) => aendern(profil.id, { description: d || null })} />
      <div>
        <Zeile name={t.kopf.gruppe} text={e.gruppeText}>
          <Auswahl name={t.kopf.gruppe} text={profil.group ?? t.kopf.gruppeKeine} punkte={gruppen.punkte} />
        </Zeile>
        <Zeile name={e.konto} text={e.kontoText}>
          <Auswahl
            name={e.konto}
            text={konto?.name ?? e.kontoAktiv}
            punkte={[
              { id: "", text: e.kontoAktiv, gewaehlt: !konto, tun: () => void aendern(profil.id, { preferred_account_id: null }) },
              ...(konten ?? []).map((k, i) => ({ id: k.id, text: k.name, abgesetzt: i === 0, gewaehlt: k.id === konto?.id, tun: () => void aendern(profil.id, { preferred_account_id: k.id }) })),
            ]}
          />
        </Zeile>
        <Zeile name={e.direkt} text={e.direktText}>
          <Auswahl
            name={e.direkt}
            text={ziel ? zielname : e.direktMenue}
            aus={!ziele}
            punkte={[
              { id: "", text: e.direktMenue, gewaehlt: !ziel, tun: () => zielSetzen(null) },
              // Ein Name mit Punkt gilt dem Programm als Server.
              ...(ziele?.welten ?? [])
                .filter((w) => !w.ordner.includes("."))
                .map((w, i) => ({ id: `w-${w.ordner}`, text: ohneFarbcodes(w.name), zusatz: e.welt, abgesetzt: i === 0, gewaehlt: ziel === w.ordner, tun: () => zielSetzen(w.ordner) })),
              ...(ziele?.server ?? [])
                .filter((s) => s.adresse.includes("."))
                .map((s, i) => ({ id: `s-${i}`, text: ohneFarbcodes(s.name), zusatz: e.server, abgesetzt: i === 0, gewaehlt: ziel === s.adresse, tun: () => zielSetzen(s.adresse) })),
            ]}
          />
        </Zeile>
      </div>
      {gruppen.knoten}
    </>
  );
}

function Installation({ profil, wechsel }: TeilProps) {
  const t = useT();
  const e = t.profilSeite.einstellungen;
  const pack = useModpack(profil);
  const repariert = useAblauf((s) => s.vorgaenge[profil.id]);
  const beschaeftigt = useLauf(profil.id) !== undefined || repariert !== undefined;
  return (
    <div>
      <Zeile name={`Minecraft ${profil.game_version}`} text={e.versionText}>
        <Knopf disabled={beschaeftigt} onClick={() => wechsel("wechseln")}>
          {e.aendern}
        </Knopf>
      </Zeile>
      <Zeile name={`${LADER[profil.loader]} ${profil.loader_version ?? ""}`.trim()} text={profil.loader === "vanilla" ? e.vanillaText : profil.loader_version ? e.laderFest : e.laderAuto}>
        <Knopf disabled={beschaeftigt} onClick={() => wechsel("wechseln")}>
          {e.aendern}
        </Knopf>
      </Zeile>
      {profil.modpack_info && (
        <Zeile name={pack.jetzt ? `Modpack ${pack.jetzt.nummer}` : "Modpack"} text={e.modpackText}>
          <Knopf symbol={<PackageOpen aria-hidden />} disabled={beschaeftigt} onClick={() => wechsel("modpack")}>
            {t.profilSeite.menue.modpack}
          </Knopf>
        </Zeile>
      )}
      <Zeile name={t.profile.reparieren} text={e.reparierenText}>
        <Knopf symbol={<Wrench aria-hidden />} laedt={repariert?.art === "reparatur"} disabled={beschaeftigt} onClick={() => void reparieren(profil.id, profil.name)}>
          {t.profile.reparieren}
        </Knopf>
      </Zeile>
    </div>
  );
}

const GIB = 1024;

/** Launcher-weite Werte; auch hier fragt das Programm bei Heiklem selbst nach. */
async function fuerAlle(aenderung: Einstellungsaenderung): Promise<boolean> {
  try {
    useDaten.setState({ einstellungen: await befehle.einstellungen_aendern({ aenderung }) });
    return true;
  } catch (f) {
    if (alsFehler(f).code !== "bestaetigung_noetig") fehlerMelden(f);
    return false;
  }
}

const zeilenweise = (text: string) =>
  text
    .split("\n")
    .map((z) => z.trim())
    .filter(Boolean);

function JavaUndSpeicher({ profil }: TeilProps) {
  const t = useT();
  const e = t.profilSeite.einstellungen;
  const { memory, java_path, use_custom_java_path, custom_jvm_args, extra_game_args } = profil.settings;
  const launcher = useDaten((s) => s.einstellungen);
  const [sucht, setSucht] = useState(false);
  const [probe, setProbe] = useState<{ fuer: string | null; java: JavaAngaben } | null>(null);
  const arbeit = useArbeit(`${profil.id}/java`);
  const standard = profil.is_standard_version;
  const vorgabe = launcher?.global_memory_settings ?? { min: 1024, max: 4096 };
  const eigenes = use_custom_java_path && java_path !== null;

  const mitJava = (tun: () => Promise<JavaAngaben | null>) =>
    void arbeiten([`${profil.id}/java`], async () => {
      try {
        const java = await tun();
        await profileLaden();
        if (java) setProbe({ fuer: java.programm, java });
        if (java) setSucht(false);
      } catch (f) {
        if (alsFehler(f).code !== "bestaetigung_noetig") throw f;
      }
    });
  const testen = () =>
    mitJava(async () => {
      const java = await befehle.java_testen({ profil: profil.id });
      melden("gut", e.javaGeht(java.haupt));
      return java;
    });

  return (
    <>
      <section>
        <h3>{e.speicher}</h3>
        {standard ? (
          <p className="leise">{e.standardText}</p>
        ) : (
          <Schalterzeile name={e.speicherEigen} erklaerung={e.speicherEigenText(vorgabe.max / GIB)} an={memory !== null} aendern={(an) => void aendern(profil.id, { settings: { memory: an ? vorgabe : null } })} />
        )}
        {(standard || memory) && (
          <Speicherregler wert={standard ? vorgabe : (memory ?? vorgabe)} speichern={(s) => (standard ? fuerAlle({ global_memory_settings: s }) : aendern(profil.id, { settings: { memory: s } }))} />
        )}
      </section>
      <section>
        <h3>Java</h3>
        <Zeile name={eigenes ? e.javaEigen : e.javaAuto} text={eigenes ? <span className="javapfad">{java_path}</span> : e.javaAutoText}>
          {eigenes && (
            <>
              <Knopf laedt={arbeit !== undefined} onClick={testen}>
                {e.testen}
              </Knopf>
              <Knopf disabled={arbeit !== undefined} onClick={() => void aendern(profil.id, { settings: { use_custom_java_path: false } })}>
                {e.javaZurueck}
              </Knopf>
            </>
          )}
        </Zeile>
        {eigenes && probe?.fuer === java_path && <p className="gutzeile">{e.javaGefunden(probe.java.haupt, probe.java.bauart)}</p>}
        {sucht ? (
          <Javaliste aus={arbeit !== undefined} jetzt={eigenes ? java_path : null} nehmen={(java) => mitJava(() => befehle.java_uebernehmen({ profil: profil.id, java }))} />
        ) : null}
        <div className="knopfzeile">
          {!sucht && (
            <Knopf symbol={<Coffee aria-hidden />} onClick={() => setSucht(true)}>
              {e.javaSuchen}
            </Knopf>
          )}
          <Knopf stufe="still" disabled={arbeit !== undefined} onClick={() => mitJava(() => befehle.java_waehlen({ profil: profil.id }))}>
            {e.javaDatei}
          </Knopf>
        </div>
      </section>
      <section className="einst-felder">
        <h3>{e.argumente}</h3>
        <Textfeld
          name={e.jvm}
          wert={(standard ? launcher?.global_custom_jvm_args : custom_jvm_args) ?? ""}
          platzhalter="-XX:+UseG1GC"
          hilfe={standard ? `${e.jvmText} ${e.standardText}` : e.jvmText}
          mehrzeilig
          speichern={(a) => (standard ? fuerAlle({ global_custom_jvm_args: a || null }) : aendern(profil.id, { settings: { custom_jvm_args: a || null } }))}
        />
        <Textfeld name={e.spiel} wert={extra_game_args.join("\n")} hilfe={e.spielText} mehrzeilig speichern={(a) => aendern(profil.id, { settings: { extra_game_args: zeilenweise(a) } })} />
      </section>
    </>
  );
}

function Javaliste({ jetzt, aus, nehmen }: { jetzt: string | null; aus: boolean; nehmen: (java: string) => void }) {
  const t = useT();
  const e = t.profilSeite.einstellungen;
  const { daten, fehler, nochmal } = useLaden("java", () => befehle.java_liste());
  if (fehler) {
    return (
      <>
        <Fehlerkasten fehler={fehler} />
        <Knopf onClick={nochmal}>{t.allgemein.nochmal}</Knopf>
      </>
    );
  }
  if (!daten) {
    return (
      <p className="leise mit-symbol" role="status">
        <RefreshCw className="dreht" aria-hidden />
        {e.javaSucht}
      </p>
    );
  }
  if (!daten.length) return <p className="leise">{e.javaKeins}</p>;
  return (
    <ul className="javaliste">
      {daten.map((j) => (
        <li key={j.java}>
          <div>
            <b>
              Java {j.haupt} <small>{j.version}</small>
            </b>
            <small title={j.programm}>
              {e.javaHerkunft[j.herkunft]}
              {!j.bit64 && `, ${e.java32}`} · {j.programm}
            </small>
          </div>
          {jetzt === j.programm ? (
            <span className="gewaehlt-text">{e.javaGewaehlt}</span>
          ) : (
            <Knopf disabled={aus} onClick={() => nehmen(j.java)}>
              {e.nehmen}
            </Knopf>
          )}
        </li>
      ))}
    </ul>
  );
}

const GROESSEN = ["854 × 480", "1280 × 720", "1600 × 900", "1920 × 1080", "2560 × 1440"];

function Fenster({ profil }: TeilProps) {
  const e = useT().profilSeite.einstellungen;
  const { resolution, fullscreen } = profil.settings;
  const setzen = (r: { width: number; height: number } | null) => aendern(profil.id, { settings: { resolution: r } });
  const zahl = (text: string) => {
    const n = Math.round(Number(text));
    return Number.isFinite(n) && n >= 320 && n <= 16_384 ? n : null;
  };
  const jetzt = resolution ? `${resolution.width} × ${resolution.height}` : null;
  return (
    <>
      <div>
        <Schalterzeile name={e.vollbild} erklaerung={e.vollbildText} an={fullscreen} aendern={(an) => void aendern(profil.id, { settings: { fullscreen: an } })} />
        <Schalterzeile name={e.groesseEigen} erklaerung={e.groesseText} an={resolution !== null} aendern={(an) => void setzen(an ? { width: 1280, height: 720 } : null)} />
      </div>
      {resolution && (
        <div className="masse">
          <Textfeld
            name={e.breite}
            wert={String(resolution.width)}
            pflicht
            speichern={async (w) => {
              const width = zahl(w);
              return width !== null && setzen({ ...resolution, width });
            }}
          />
          <span aria-hidden>×</span>
          <Textfeld
            name={e.hoehe}
            wert={String(resolution.height)}
            pflicht
            speichern={async (h) => {
              const height = zahl(h);
              return height !== null && setzen({ ...resolution, height });
            }}
          />
          <div className="feld">
            <span className="feld-name">{e.vorlage}</span>
            <Auswahl
              name={e.vorlage}
              text={jetzt && GROESSEN.includes(jetzt) ? jetzt : e.eigene}
              symbol={<MonitorCog aria-hidden />}
              punkte={GROESSEN.map((g) => ({
                id: g,
                text: g,
                gewaehlt: g === jetzt,
                tun: () => {
                  const [width = 1280, height = 720] = g.split(" × ").map(Number);
                  void setzen({ width, height });
                },
              }))}
            />
          </div>
        </div>
      )}
    </>
  );
}

function Salamipaket({ profil }: TeilProps) {
  const s = useT().profilSeite.salami;
  return (
    <>
      {profil.loader === "fabric" && <Schalterzeile name={s.paket} erklaerung={s.paketText} an={profil.client_pack} aendern={(an) => void aendern(profil.id, { client_pack: an })} />}
      <Salami profil={profil} eng />
    </>
  );
}

const INHALT: Record<Bereich, (p: TeilProps) => ReactNode> = { allgemein: Allgemein, installation: Installation, java: JavaUndSpeicher, fenster: Fenster, salami: Salamipaket };

export default function Profileinstellungen({ profil, wechsel, zu, start = "allgemein" }: TeilProps & { zu: () => void; start?: Bereich }) {
  const e = useT().profilSeite.einstellungen;
  const [bereich, setBereich] = useState<Bereich>(start);
  const leiste = useRef<HTMLDivElement>(null);
  const Inhalt = INHALT[bereich];
  const alle = Object.keys(BEREICHE) as Bereich[];
  const taste = (k: KeyboardEvent) => {
    const schritt = { ArrowDown: 1, ArrowUp: -1 }[k.key];
    if (!schritt) return;
    k.preventDefault();
    const stelle = (alle.indexOf(bereich) + schritt + alle.length) % alle.length;
    setBereich(alle[stelle] ?? "allgemein");
    leiste.current?.querySelectorAll<HTMLElement>("[role=tab]")[stelle]?.focus();
  };
  return (
    <Dialog titel={profil.name} zu={zu} breit>
      <div className="einst">
        <div className="seitenwahl" role="tablist" aria-orientation="vertical" aria-label={e.titel} ref={leiste} onKeyDown={taste}>
          {alle.map((b) => {
            const Symbol = BEREICHE[b];
            return (
              <button key={b} type="button" role="tab" id={`einst-${b}`} aria-selected={b === bereich} aria-controls="einst-inhalt" tabIndex={b === bereich ? 0 : -1} data-fokus={b === bereich || undefined} onClick={() => setBereich(b)}>
                <Symbol aria-hidden />
                {e.bereiche[b]}
              </button>
            );
          })}
        </div>
        <div className="einst-inhalt" id="einst-inhalt" role="tabpanel" aria-labelledby={`einst-${bereich}`} key={bereich}>
          <Laufhinweis profil={profil} />
          <Inhalt profil={profil} wechsel={wechsel} />
        </div>
      </div>
    </Dialog>
  );
}
