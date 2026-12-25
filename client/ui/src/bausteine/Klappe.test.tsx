import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { gehen } from "../speicher/seiten";
import { Klappe } from "./Klappe";
import { Menue } from "./Menue";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

it("Klappe und Menü schließen, wenn die Seite wechselt", () => {
  const an = { links: 0, rechts: 9, oben: 0, unten: 9 };
  const zu = [vi.fn(), vi.fn()] as const;
  const wurzel = createRoot(document.body.appendChild(document.createElement("div")));
  act(() =>
    wurzel.render(
      <>
        <Klappe name="Läufe" an={an} zu={zu[0]}>
          x
        </Klappe>
        <Menue name="Mehr" an={an} zu={zu[1]} punkte={[{ id: "a", text: "A", tun: () => {} }]} />
      </>,
    ),
  );
  zu.forEach((z) => z.mockClear());
  act(() => gehen("mods"));
  zu.forEach((z) => expect(z).toHaveBeenCalledOnce());
  act(() => wurzel.unmount());
});
