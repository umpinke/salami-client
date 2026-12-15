import type { LookDefinition } from "./types";
import { look } from "./anschnitt";
import "./gold.css";

/** Das Erscheinungsbild des Launchers. Es gibt nur noch „Anschnitt“. */
export function useLook(): LookDefinition {
  return look;
}
