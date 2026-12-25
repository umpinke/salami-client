import { expect, it, vi } from "vitest";
import { verbindungSetzen } from "../bruecke/befehle";
import { anTitelleiste } from "./ebene";

const an = (e: Element, links: number, rechts: number) => vi.spyOn(e, "getBoundingClientRect").mockReturnValue({ left: links, right: rechts, top: 0, bottom: 52 } as DOMRect);

it("die Titelleiste geht auch neben einem offenen Dialog", () => {
  document.body.innerHTML = '<header class="leiste"><button id="mods"></button><div class="fensterknoepfe"><button id="zu"></button></div></header>';
  const [leiste, mods, knopf] = ["header", "#mods", "#zu"].map((s) => document.querySelector<HTMLElement>(s) as HTMLElement) as [HTMLElement, HTMLElement, HTMLElement];
  an(leiste, 0, 1000);
  an(mods, 100, 200);
  an(knopf, 950, 1000);
  const [geklickt, ziehen] = [vi.fn(), vi.fn(() => Promise.resolve(null))];
  verbindungSetzen({ rufe: ziehen as never, hoere: () => Promise.resolve(() => {}), bild: () => "" });
  knopf.onclick = geklickt;
  const klick = (x: number, y: number) => anTitelleiste({ clientX: x, clientY: y, button: 0 });
  expect(klick(970, 20)).toBe(true);
  expect(geklickt).toHaveBeenCalledOnce();
  expect(ziehen).not.toHaveBeenCalled();
  expect(klick(500, 20)).toBe(true);
  expect(ziehen.mock.calls).toEqual([["fenster_ziehen", undefined]]);
  // Reiter und alles darunter schließen den Dialog wie bisher.
  expect(klick(150, 20)).toBe(false);
  expect(klick(500, 300)).toBe(false);
});
