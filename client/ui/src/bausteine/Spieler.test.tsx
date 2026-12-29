import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAnsicht } from "../speicher/ansicht";
import { Spieler } from "./Spieler";

let w: Root;
let spielt = false;
const v = () => document.querySelector("video")!;
const knopf = (name: string) => document.querySelector<HTMLButtonElement>(`[aria-label="${name}"]`)!;
const taste = (key: string, ziel: Element = document.querySelector(".spieler")!) => act(() => void ziel.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  spielt = false;
  useAnsicht.setState({ sprache: "de" });
  const p = HTMLMediaElement.prototype;
  vi.spyOn(p, "paused", "get").mockImplementation(() => !spielt);
  vi.spyOn(p, "duration", "get").mockReturnValue(30);
  vi.spyOn(p, "play").mockImplementation(async function (this: HTMLMediaElement) {
    spielt = true;
    this.dispatchEvent(new Event("play"));
  });
  vi.spyOn(p, "pause").mockImplementation(function (this: HTMLMediaElement) {
    spielt = false;
    this.dispatchEvent(new Event("pause"));
  });
});
afterEach(() => {
  act(() => w.unmount());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function zeigen(mehr: Partial<Parameters<typeof Spieler>[0]> = {}) {
  document.body.innerHTML = "<div></div>";
  w = createRoot(document.body.firstElementChild!);
  await act(() => w.render(<Spieler url="http://salami-bild.localhost/clip/1" name="Clip" kaputt={() => {}} {...mehr} />));
  act(() => void v().dispatchEvent(new Event("loadedmetadata")));
}
const steht = async (z: number) => {
  v().currentTime = z;
  await act(() => void v().dispatchEvent(new Event("timeupdate")));
};

it("spielt mit eigener Bedienung statt der des Browsers", async () => {
  await zeigen();
  expect(v().controls).toBe(false);
  act(() => knopf("Abspielen").click());
  expect(spielt).toBe(true);
  taste(" ");
  expect(spielt).toBe(false);
  // Auf dem Regler gilt die Leertaste, auf einem Knopf drückt sie den Knopf.
  taste(" ", knopf("Lautstärke"));
  taste(" ", knopf("Ton aus"));
  expect(knopf("Anhalten")).toBeTruthy();
});

it("springt in Schritten und nie über den Rand", async () => {
  await zeigen();
  await steht(10);
  taste("ArrowRight");
  expect(v().currentTime).toBe(15);
  await steht(28);
  act(() => knopf("5 Sekunden vor").click());
  expect(v().currentTime).toBe(30);
  await steht(2);
  taste("ArrowLeft");
  expect(v().currentTime).toBe(0);
});

it("bleibt beim Schneiden im gewählten Teil", async () => {
  await zeigen({ teil: { ab: 5, bis: 9 } });
  expect(document.querySelector(".spieler-bahn")).toBeNull();
  act(() => knopf("Abspielen").click());
  expect(v().currentTime).toBe(5);
  await steht(9.02);
  expect(spielt).toBe(false);
  taste("ArrowRight");
  expect(v().currentTime).toBe(9);
});

it("merkt sich Ton und Tempo", async () => {
  await zeigen();
  taste("m");
  expect(v().muted).toBe(true);
  act(() => knopf("Tempo: 1×").click());
  expect(v().playbackRate).toBe(1.5);
  act(() => w.unmount());
  await zeigen();
  expect(v().muted).toBe(true);
  taste("m");
  expect(v().muted).toBe(false);
});
