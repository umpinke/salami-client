import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { melden, useMeldungen } from "../speicher/meldungen";
import { Dialog } from "./Dialog";
import { Meldungen } from "./Meldungen";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

it("Meldungen stecken im offenen Dialog, damit ihr Knopf bedienbar ist, und überleben ihn", () => {
  // jsdom kennt weder modale Dialoge noch Popover.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  HTMLElement.prototype.showPopover = function () {
    if (!this.isConnected) throw new Error("nicht im Dokument");
  };
  useMeldungen.setState({ liste: [] });
  document.body.innerHTML = '<div id="r"></div>';
  const wurzel = createRoot(document.getElementById("r") as HTMLElement);
  const zeigen = (offen: boolean) =>
    act(() =>
      wurzel.render(
        <>
          {offen && (
            <Dialog titel="Fenster" zu={() => {}}>
              x
            </Dialog>
          )}
          <Meldungen />
        </>,
      ),
    );
  zeigen(true);
  act(() => melden("gut", "Gelöscht.", undefined, { text: "Rückgängig", tun: () => {} }));
  expect(document.querySelector("dialog .meldung")).not.toBeNull();
  act(() => {
    wurzel.render(<Meldungen />);
    melden("gut", "Noch eine.");
  });
  expect(document.querySelectorAll("body > .meldungen .meldung")).toHaveLength(2);
  act(() => wurzel.unmount());
});
