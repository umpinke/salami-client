import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Freigabe } from "./Freigabe";

it("lässt zwei Auswahlen nebeneinander jede ihre eigene Wahl", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.body.innerHTML = "<div></div>";
  const w = createRoot(document.body.firstElementChild!);
  const nichts = () => {};
  await act(() =>
    w.render(
      <>
        <Freigabe wert={{ art: "alle", namen: [] }} aendern={nichts} />
        <Freigabe wert={{ art: "freunde", namen: [] }} aendern={nichts} />
      </>,
    ),
  );
  expect([...document.querySelectorAll("input")].map((e) => e.checked)).toEqual([true, false, false, false, true, false]);
  act(() => w.unmount());
  vi.unstubAllGlobals();
});
