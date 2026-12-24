import type { LookDefinition } from "./types";
import { look } from "./anschnitt";

/** Das Erscheinungsbild des Launchers. Es gibt nur noch „Anschnitt“. */
export function useLook(): LookDefinition {
  return look;
}
