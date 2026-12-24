import { useLayoutEffect, useRef } from "react";
import { linkOeffnen } from "../../anmeldung/Anmeldestand";
import { useT } from "../../sprache";
import { bereinigen } from "./bereinigen";

/** Zeigt Text von einer Plattform. Links gehen nur in den Browser, nie ins Launcherfenster. */
export function Fremdtext({ text, istHtml }: { text: string; istHtml: boolean }) {
  const bildText = useT().modsSeite.bildAnsehen;
  const kasten = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    kasten.current?.replaceChildren(bereinigen(text, istHtml, bildText));
  }, [text, istHtml, bildText]);
  const klick = (e: React.MouseEvent) => {
    const a = (e.target as Element).closest("a");
    if (!a) return;
    e.preventDefault();
    if (e.button === 0) linkOeffnen(a.href);
  };
  return <div ref={kasten} className="fremdtext" onClick={klick} onAuxClick={klick} />;
}
