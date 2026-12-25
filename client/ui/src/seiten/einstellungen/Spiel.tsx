import { Speicherregler } from "../../bausteine/Speicherregler";
import { Knopf } from "../../bausteine/Knopf";
import { useDaten, useGewaehltes } from "../../speicher/daten";
import { gehen } from "../../speicher/seiten";
import { useT } from "../../sprache";
import { Textfeld } from "../profil/teile";
import { Abschnitt, aendern, Kippzeile, Zeile } from "./teile";

export function Spiel({ zu }: { zu: () => void }) {
  const s = useT().dialogSeiten.einstellungen.spiel;
  const werte = useDaten((d) => d.einstellungen);
  const profil = useGewaehltes();
  if (!werte) return null;
  return (
    <>
      <Abschnitt titel={s.leistung}>
        <Zeile name={s.speicher} text={s.speicherText} auch="RAM Memory Speicher" unten={<Speicherregler wert={werte.global_memory_settings} speichern={(w) => void aendern({ global_memory_settings: w })} />} />
        <Kippzeile name={s.grafik} text={s.grafikText} auch="GPU FPS Karte" an={werte.prefer_high_performance_gpu} aendern={(an) => void aendern({ prefer_high_performance_gpu: an })} />
      </Abschnitt>
      <Abschnitt titel="Java">
        <Zeile
          name={s.argumente}
          text={s.argumenteText}
          auch="JVM"
          unten={<Textfeld name={s.argumenteFeld} wert={werte.global_custom_jvm_args ?? ""} platzhalter="-XX:+UseG1GC" mehrzeilig speichern={(w) => aendern({ global_custom_jvm_args: w || null })} />}
        />
        <Zeile name={s.jeProfil} text={s.jeProfilText} auch={s.jeProfilAuch}>
          {profil && (
            <Knopf
              onClick={() => {
                zu();
                gehen({ seite: "profil", profil: profil.id });
              }}
            >
              {s.zumProfil}
            </Knopf>
          )}
        </Zeile>
      </Abschnitt>
    </>
  );
}
