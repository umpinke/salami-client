import { act, useRef } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useFokushalt } from "./fokus";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

function Liste({ namen }: { namen: string[] }) {
  const liste = useRef<HTMLUListElement>(null);
  useFokushalt(liste);
  return (
    <ul ref={liste}>
      {namen.map((n) => (
        <li key={n}>
          <button type="button">{n}</button>
        </li>
      ))}
    </ul>
  );
}

it("nach dem Löschen steht der Fokus auf der nächsten Zeile, am Ende auf der letzten", () => {
  document.body.innerHTML = '<div id="r"></div>';
  const wurzel = createRoot(document.getElementById("r") as HTMLElement);
  const zeigen = (...namen: string[]) => act(() => wurzel.render(<Liste namen={namen} />));
  zeigen("a", "b", "c");
  act(() => document.querySelectorAll("button")[1]?.focus());
  zeigen("a", "c");
  expect(document.activeElement?.textContent).toBe("c");
  zeigen("a");
  expect(document.activeElement?.textContent).toBe("a");
  act(() => wurzel.unmount());
});
