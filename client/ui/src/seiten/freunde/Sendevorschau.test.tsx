import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { verbindungSetzen } from "../../bruecke/befehle";
import { Sendevorschau, vorDemSenden, type Ware } from "./Sendevorschau";
import { useFreunde } from "./speicher";

it("schickt erst nach „Senden“, Abbrechen schickt nichts", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  const gerufen: string[] = [];
  verbindungSetzen({ rufe: (name: string) => (gerufen.push(name), new Promise(() => {})), hoere: async () => () => {}, bild: (r: string) => r } as never);
  useFreunde.setState({ stand: { verbindung: "verbunden" } as never });
  document.body.innerHTML = "<div></div>";
  const w = createRoot(document.body.firstElementChild!);
  await act(() => w.render(<Sendevorschau />));
  const ware = (n: number): Ware => ({ quelle: { art: "datei", datei: String(n) }, name: `${n}.png`, url: "data:,", film: false });
  const gesendet = () => gerufen.filter((n) => n === "chat_anhang_senden").length;
  const knopf = (text: RegExp) => [...document.querySelectorAll<HTMLButtonElement>("dialog button")].find((b) => text.test(b.textContent ?? ""))!;

  await act(() => vorDemSenden({ uuid: "u", name: "Wurstwasser" }, [ware(1)]));
  expect(document.querySelector("dialog")?.textContent).toContain("Wurstwasser");
  await act(() => knopf(/Abbrechen|Cancel/).click());
  expect(document.querySelector("dialog")).toBeNull();
  expect(gesendet()).toBe(0);

  await act(() => vorDemSenden({ uuid: "u", name: "Wurstwasser" }, [1, 2, 3, 4, 5, 6, 7].map(ware)));
  await act(() => knopf(/senden|send/i).click());
  expect(gesendet()).toBe(5);
  act(() => w.unmount());
  vi.unstubAllGlobals();
});
