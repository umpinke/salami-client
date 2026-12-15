import { useEffect } from "react";
import { useLook } from "./registry";

/** Setzt `<html data-look="anschnitt">`, woran die Regeln in `themes/looks/anschnitt/*.css` hängen. */
export function LookSync() {
  const look = useLook();
  useEffect(() => {
    document.documentElement.dataset.look = look.id;
  }, [look.id]);
  return null;
}
