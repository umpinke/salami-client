import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { verbindungSetzen } from "../bruecke/befehle";
import { gehen, useOrt } from "../speicher/seiten";
import { einzelheiten, Fehlergrenze } from "./Fehlergrenze";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let kaputt = true;
function Bombe() {
  if (kaputt) throw new Error("Bumm");
  return <p>heil</p>;
}
function Seite() {
  const ort = useOrt();
  return (
    <Fehlergrenze ort={ort}>
      <Bombe />
    </Fehlergrenze>
  );
}

test("Fehlerseite: melden, kopieren, Ausweg, neuer Ort als neuer Versuch", async () => {
  gehen("spielen");
  vi.spyOn(console, "error").mockImplementation(() => {});
  const rufe = vi.fn(() => Promise.resolve(null));
  verbindungSetzen({ rufe: rufe as never, hoere: () => Promise.resolve(() => {}), bild: () => "" });
  const kasten = document.body.appendChild(document.createElement("div"));
  const wurzel = createRoot(kasten);
  const knopf = (n: number) => kasten.querySelectorAll<HTMLButtonElement>(".knopf")[n];

  await act(async () => wurzel.render(<Seite />));
  expect(kasten.querySelector('[role="alert"]')).not.toBeNull();
  expect(rufe).toHaveBeenCalledWith("fehler_melden", { text: expect.stringContaining("Bumm") });
  await act(async () => knopf(2)?.click());
  expect(rufe).toHaveBeenCalledWith("text_kopieren", { text: expect.stringContaining("Bumm") });

  kaputt = false;
  await act(async () => gehen("mods"));
  expect(kasten.textContent).toBe("heil");
  await act(async () => wurzel.unmount());

  // Fällt alles aus, bleiben die Fensterknöpfe und der Weg zurück.
  kaputt = true;
  const neu = createRoot(kasten);
  await act(async () =>
    neu.render(
      <Fehlergrenze ganz>
        <Bombe />
      </Fehlergrenze>,
    ),
  );
  expect(kasten.querySelectorAll(".fensterknoepfe button")).toHaveLength(3);
  kaputt = false;
  await act(async () => knopf(1)?.click());
  expect(kasten.textContent).toBe("heil");
  await act(async () => neu.unmount());
});

test("Einzelheiten auch ohne Meldung im stack", () => {
  const e = new Error("weg");
  e.stack = "a@b:1:2";
  expect(einzelheiten(e, "3.0")).toBe("Salami Client 3.0\nError: weg\na@b:1:2");
  expect(einzelheiten(undefined)).toContain("undefined");
});
