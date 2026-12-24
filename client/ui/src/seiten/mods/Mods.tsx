import { Zustand } from "../../bausteine/Zustand";
import { useT } from "../../sprache";

export default function Mods() {
  const t = useT();
  return <Zustand titel="Mods" text={t.programm.folgt} />;
}
