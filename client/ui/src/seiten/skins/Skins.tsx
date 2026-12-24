import { Zustand } from "../../bausteine/Zustand";
import { useT } from "../../sprache";

export default function Skins() {
  const t = useT();
  return <Zustand titel="Skins" text={t.programm.folgt} />;
}
