import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Clip } from "../../bruecke/clips";

const speichern = vi.hoisted(() => vi.fn());
vi.mock("../../bruecke/befehle", async (alt) => ({ ...(await alt<object>()), befehle: { clip_titelbild: speichern } }));
const { titelbildHolen, useFilmbilder } = await import("./filmbilder");
const { titelstelle } = await import("./modell");

let nummer = 0;
const clip = (mehr: Partial<Clip> = {}) => ({ id: `c${++nummer}`, titelbild: false, streifen: null, ...mehr }) as Clip;
const kommt = (id: string) => vi.waitFor(() => expect(useFilmbilder.getState().titel[id]).toBeTruthy());
let geoeffnet: string[] = [];

beforeEach(() => {
  vi.stubGlobal("__TAURI_INTERNALS__", { convertFileSrc: (pfad: string, schema: string) => `${schema}://localhost/${pfad}` });
  geoeffnet = [];
  speichern.mockReset().mockImplementation(async ({ clip: id }: { clip: string }) => clip({ id, titelbild: true }));
  const p = HTMLMediaElement.prototype;
  vi.spyOn(p, "load").mockImplementation(() => {});
  vi.spyOn(p, "duration", "get").mockReturnValue(30);
  vi.spyOn(HTMLVideoElement.prototype, "videoWidth", "get").mockReturnValue(1280);
  vi.spyOn(HTMLVideoElement.prototype, "videoHeight", "get").mockReturnValue(720);
  // Hier hat das Bildprotokoll sein eigenes Schema, der Film kommt also über den Speicher.
  vi.spyOn(p, "src", "set").mockImplementation(function (this: HTMLMediaElement) {
    setTimeout(() => this.dispatchEvent(new Event("loadeddata")));
  });
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = () => {};
  vi.spyOn(p, "currentTime", "set").mockImplementation(function (this: HTMLMediaElement) {
    setTimeout(() => this.dispatchEvent(new Event("seeked")));
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: () => {} } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,QUJD");
  vi.stubGlobal("fetch", async (url: string) => {
    geoeffnet.push(url);
    return new Response("x", { status: url.includes("kaputt") ? 404 : 200 });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("malt ein fehlendes Vorschaubild und speichert es", async () => {
  const c = clip();
  titelbildHolen(c);
  await kommt(c.id);
  await vi.waitFor(() => expect(speichern).toHaveBeenCalledWith({ clip: c.id, bild: "QUJD" }));
});

it("überschreibt ein vorhandenes nicht, auch wenn es sich nicht laden lässt", async () => {
  const c = clip({ titelbild: true });
  titelbildHolen(c);
  await kommt(c.id);
  expect(speichern).not.toHaveBeenCalled();
});

it("lässt weg, was niemand mehr sieht, und versucht Kaputtes nur einmal", async () => {
  const [a, b, c] = [clip({ id: "kaputt" }), clip(), clip()];
  titelbildHolen(a);
  titelbildHolen(b)();
  titelbildHolen(c);
  await kommt(c.id);
  expect(geoeffnet.some((u) => u.includes(b.id))).toBe(false);
  const vorher = geoeffnet.length;
  titelbildHolen(a);
  await new Promise((r) => setTimeout(r, 20));
  expect(geoeffnet.length).toBe(vorher);
});

it("nimmt eine Stelle kurz vor dem Ende", () => {
  expect(titelstelle(30)).toBe(27);
  expect(titelstelle(4)).toBe(2);
});
