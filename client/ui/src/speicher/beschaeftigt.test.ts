import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RUHE } from "../anruf/ablauf";
import { useAnruf } from "../anruf/speicher";
import { verbindungSetzen } from "../bruecke/befehle";
import { beschaeftigen, beschaeftigtVerbinden } from "./beschaeftigt";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("meldet den wichtigsten Grund, wiederholt ihn und gibt wieder frei", () => {
  const melden = vi.fn<(befehl: string, argumente: unknown) => Promise<null>>(() => Promise.resolve(null));
  verbindungSetzen({ rufe: melden, hoere: async () => () => {}, bild: () => "" });
  const zuletzt = () => (melden.mock.calls.at(-1)?.[1] as { grund: string | null }).grund;
  beschaeftigtVerbinden();

  const cape = beschaeftigen("cape");
  expect(zuletzt()).toBe("cape");
  vi.advanceTimersByTime(60_000);
  expect(melden).toHaveBeenCalledTimes(4);

  useAnruf.setState({ anruf: { ...RUHE, phase: "incoming" } });
  expect(zuletzt()).toBe("anruf");
  cape();
  cape();
  expect(zuletzt()).toBe("anruf");
  useAnruf.setState({ anruf: { ...RUHE, phase: "ended" } });
  expect(zuletzt()).toBeNull();

  const vorher = melden.mock.calls.length;
  vi.advanceTimersByTime(120_000);
  expect(melden).toHaveBeenCalledTimes(vorher);
});
