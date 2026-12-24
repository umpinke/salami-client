import { Zustand } from "../../bausteine/Zustand";
import { useT } from "../../sprache";

export default function Logs() {
  const t = useT();
  return <Zustand titel="Logs" text={t.programm.folgt} />;
}
