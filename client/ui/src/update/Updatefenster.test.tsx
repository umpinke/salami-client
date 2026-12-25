import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { Updatestand } from "../bruecke/neues";
import { Updatefenster } from "./Updatefenster";

const seite = (stand: Updatestand, sprache: "de" | "en" = "de") => {
  const d = document.createElement("div");
  d.innerHTML = renderToStaticMarkup(<Updatefenster stand={stand} sprache={sprache} />);
  return d;
};

test("Laden zeigt Prozent und Größe", () => {
  const d = seite({ art: "laedt", version: "3.1.0", bytes: 62_400_000, bytes_gesamt: 100_000_000 });
  expect(d.textContent).toContain("Update wird geladen … 62 %");
  expect(d.textContent).toContain("62,4 von 100,0 MB");
  expect(d.querySelector("[role=progressbar]")?.getAttribute("aria-valuenow")).toBe("62");
});

test("Unbekannte Größe kommt ohne Prozent aus", () => {
  const d = seite({ art: "laedt", version: "3.1.0", bytes: 5_000_000, bytes_gesamt: null }, "en");
  expect(d.textContent).toContain("5.0 MB");
  expect(d.textContent).not.toContain("%");
});

test("Fehler sagt, dass es trotzdem weitergeht", () => {
  const fehler = { code: "dienst_weg", titel: "Kein <b>Netz</b>", text: "", abbruch: false };
  const d = seite({ art: "fehler", version: null, fehler });
  expect(d.querySelector("[role=alert]")?.textContent).toBe("Kein <b>Netz</b>");
  expect(d.textContent).toContain("startet jetzt ohne Update");
  expect(d.querySelector("[role=progressbar]")).toBeNull();
});

test("Jeder Stand hat in beiden Sprachen einen Text", () => {
  const alle: Updatestand[] = [
    { art: "ungeprueft" },
    { art: "prueft" },
    { art: "aktuell", geprueft: 1 },
    { art: "bereit", version: "3.1.0", kanal: "normal", neuigkeiten: "", geladen: false, haelt_auf: null },
    { art: "bereit", version: "3.1.0", kanal: "normal", neuigkeiten: "", geladen: false, haelt_auf: "spiel" },
    { art: "installiert", version: "3.1.0" },
    { art: "zeit_abgelaufen" },
    { art: "nicht_moeglich", grund: "paket" },
  ];
  for (const s of alle)
    for (const sprache of ["de", "en"] as const)
      expect(seite(s, sprache).querySelector("p")?.textContent, s.art).toMatch(/\S/);
});
