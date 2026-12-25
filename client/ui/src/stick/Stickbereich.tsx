import { Usb } from "lucide-react";
import { Knopf } from "../bausteine/Knopf";
import { Abschnitt, Zeile } from "../seiten/einstellungen/teile";
import { useT } from "../sprache";
import { stickDialog, useStick } from "./speicher";

/** Abschnitt in den Einstellungen; vom Stick aus ein anderer als am Rechner */
export function Stickbereich() {
  const t = useT().stick;
  const b = t.bereich;
  const stand = useStick((s) => s.stand);
  if (!stand) return null;
  if (!stand.schloss) {
    const geht = stand.hindernis !== "flatpak";
    return (
      <Abschnitt titel={t.titel}>
        <Zeile name={b.neu} text={`${b.neuText} ${b.auffrischen}`} auch="Portable Laufwerk aktualisieren update" stand={geht ? b.neuStand : b.flatpak}>
          {geht && (
            <Knopf symbol={<Usb aria-hidden />} onClick={() => stickDialog("erstellen")}>
              {b.neuKnopf}
            </Knopf>
          )}
        </Zeile>
      </Abschnitt>
    );
  }
  const ohne = stand.schloss === "ohne";
  return (
    <Abschnitt titel={t.titel}>
      <Zeile name={b.vomStick} text={b.vomStickText} auch="Portable" stand={stand.ordner} />
      <Zeile name={b.passwort} text={b.passwortText} stand={ohne ? b.passwortOhne : undefined}>
        <Knopf onClick={() => stickDialog("passwort")}>{ohne ? b.passwortFestlegen : b.passwortAendern}</Knopf>
      </Zeile>
      <Zeile name={b.version} text={b.versionText} auch="Update aktualisieren" stand={b.versionStand} />
      <Zeile name={b.spuren} text={b.spurenText} auch="Datenschutz privat fremder Rechner" stand={b.spurenStand} />
      <Zeile name={b.beenden} text={b.beendenText} auch="auswerfen abziehen eject">
        <Knopf onClick={() => stickDialog("beenden")}>{b.beenden}</Knopf>
      </Zeile>
    </Abschnitt>
  );
}
