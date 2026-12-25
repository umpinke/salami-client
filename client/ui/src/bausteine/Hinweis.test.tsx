import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { Hinweisblase } from "./Hinweis";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
afterEach(() => vi.useRealTimers());

it("die Blase verschwindet mit ihrem Knopf", async () => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="r"></div><p><button data-hinweis="Mehr zu Welt">…</button></p>';
  const wurzel = createRoot(document.getElementById("r") as HTMLElement);
  act(() => wurzel.render(<Hinweisblase />));
  act(() => {
    document.querySelector("button")?.dispatchEvent(Object.assign(new MouseEvent("pointerover", { bubbles: true }), { pointerType: "mouse" }));
    vi.advanceTimersByTime(500);
  });
  expect(document.querySelector(".hinweis")?.textContent).toBe("Mehr zu Welt");
  await act(async () => {
    document.querySelector("p")?.remove();
    await Promise.resolve();
  });
  expect(document.querySelector(".hinweis")).toBeNull();
  act(() => wurzel.unmount());
});
