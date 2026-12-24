import { Dialog } from "../bausteine/Dialog";
import { Knopf } from "../bausteine/Knopf";
import { Anmeldeschritte, FAMILIE, Fehlerkasten, Kinderhilfe, linkOeffnen } from "../anmeldung/Anmeldestand";
import { useAnmeldung } from "../anmeldung/useAnmeldung";
import { melden } from "../speicher/meldungen";
import { beantwortet, starten, type Frage } from "../speicher/start";
import { useT } from "../sprache";

export function Anmelden({ frage }: { frage: Extract<Frage, { art: "anmelden" | "kinderkonto" }> }) {
  const t = useT();
  const a = t.anmeldung;
  const { stand, anmelden } = useAnmeldung((k) => {
    beantwortet();
    if (frage.danach) void starten(frage.danach);
    else melden("gut", a.fertig(k.name));
  });
  const kind = stand.art === "fehler" ? stand.fehler.code === "kinderkonto" : stand.art === "ruht" && frage.art === "kinderkonto";
  const [titel, text] =
    frage.art === "kinderkonto" || frage.grund === "wunsch"
      ? [a.titel, a.wunschText]
      : frage.grund === "abgelaufen"
        ? [a.neuTitel, a.neuText(frage.name ?? "")]
        : [a.noetigTitel, a.noetigText];

  return (
    <Dialog
      titel={kind ? a.kindTitel : titel}
      zu={beantwortet}
      schmal={!kind}
      fuss={
        <>
          {!kind && <Knopf onClick={beantwortet}>{t.allgemein.abbrechen}</Knopf>}
          {kind && <Knopf onClick={() => linkOeffnen(FAMILIE)}>{a.familie}</Knopf>}
          {stand.art !== "laeuft" && (
            <Knopf stufe="haupt" data-fokus onClick={() => void anmelden()}>
              {kind || stand.art === "fehler" ? t.allgemein.nochmal : t.willkommen.anmelden}
            </Knopf>
          )}
        </>
      }
    >
      {kind ? <Kinderhilfe /> : stand.art !== "laeuft" && <p>{text}</p>}
      {stand.art === "laeuft" && <Anmeldeschritte schritt={stand.schritt} />}
      {stand.art === "fehler" && !kind && <Fehlerkasten fehler={stand.fehler} />}
    </Dialog>
  );
}
