import { useEffect, useState } from "react";

/** Uhrzeit, die jede Sekunde weitergeht, solange `an` ist: für Fristen und Gesprächsdauer. */
export function useSekunden(an: boolean): number {
  const [jetzt, setJetzt] = useState(() => Date.now());
  useEffect(() => {
    if (!an) return;
    const start = setTimeout(() => setJetzt(Date.now()));
    const uhr = setInterval(() => setJetzt(Date.now()), 1000);
    return () => {
      clearTimeout(start);
      clearInterval(uhr);
    };
  }, [an]);
  return jetzt;
}
