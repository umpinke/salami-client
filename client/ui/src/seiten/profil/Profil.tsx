import { Zustand } from "../../bausteine/Zustand";
import { useT } from "../../sprache";

export default function Profil() {
  const t = useT();
  return <Zustand titel="Profil" text={t.programm.folgt} />;
}
