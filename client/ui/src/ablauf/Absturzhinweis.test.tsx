import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { absturz, lauf, profil } from "../bruecke/vorschau/daten";
import { useAnsicht } from "../speicher/ansicht";
import { useDaten } from "../speicher/daten";
import { Absturzhinweis } from "./Absturzhinweis";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

it("der Hinweis gilt dem letzten Lauf und lässt sich wegklicken", () => {
  document.body.innerHTML = '<div id="r"></div>';
  const p = profil(1, "PVP", "1.21.11", "fabric");
  const kaputt = lauf(p, { id: "a", begonnen: 100, laeuft: false, ende: absturz });
  const gut = lauf(p, { id: "b", begonnen: 200, laeuft: false, ende: { ...absturz, grund: { art: "normal" } } });
  const wurzel = createRoot(document.getElementById("r") as HTMLElement);
  const da = () => document.querySelector(".absturzhinweis") !== null;
  useDaten.setState({ laeufe: [kaputt] });
  act(() => wurzel.render(<Absturzhinweis profil={p.id} />));
  expect(da()).toBe(true);
  act(() => useDaten.setState({ laeufe: [gut, kaputt] }));
  expect(da()).toBe(false);
  act(() => useDaten.setState({ laeufe: [kaputt] }));
  act(() => document.querySelector<HTMLElement>(".absturzhinweis .symbolknopf")?.click());
  expect(da()).toBe(false);
  expect(useAnsicht.getState().absturzGesehen).toContain("a");
  act(() => wurzel.unmount());
});
