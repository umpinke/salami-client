import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { Video } from "./Video";

const ruhe = () => act(() => new Promise((r) => setTimeout(r, 5)));
const scheitern = () => act(() => void document.querySelector("video")?.dispatchEvent(new Event("error")));
afterEach(() => vi.unstubAllGlobals());

async function zeigen(url: string, antwort: () => Promise<Response>) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", antwort);
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = vi.fn();
  const kaputt = vi.fn();
  document.body.innerHTML = "<div></div>";
  const w = createRoot(document.body.firstElementChild!);
  await act(() => w.render(<Video url={url} name="Clip" kaputt={kaputt} />));
  return { kaputt, w };
}

it("nimmt den Film aus dem Speicher, wenn er direkt nicht läuft", async () => {
  const { kaputt, w } = await zeigen("http://salami-bild.localhost/a", async () => new Response("x"));
  expect(document.querySelector("video")?.getAttribute("src")).toBe("http://salami-bild.localhost/a");
  scheitern();
  await ruhe();
  expect(document.querySelector("video")?.getAttribute("src")).toBe("blob:x");
  expect(kaputt).not.toHaveBeenCalled();
  scheitern();
  expect(kaputt).toHaveBeenCalledTimes(1);
  act(() => w.unmount());
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:x");
});

it("meldet, wenn auch das nicht geht", async () => {
  const { kaputt } = await zeigen("salami-bild://a", async () => new Response("", { status: 404 }));
  await ruhe();
  expect(kaputt).toHaveBeenCalledTimes(1);
});

it("versucht es mit dem eigenen Schema gar nicht erst direkt", async () => {
  await zeigen("salami-bild://a", async () => new Response("x"));
  await ruhe();
  expect(document.querySelector("video")?.getAttribute("src")).toBe("blob:x");
});
