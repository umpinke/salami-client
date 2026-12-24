// Bilder der Vorschau: `node werkzeug/bilder.mjs <zielordner> [muster]`. Vite muss laufen (Port 1440 oder `SALAMI_PORT`).
import { mkdir } from "node:fs/promises";
import { oeffnen, PORT } from "./browser.mjs";

const [ziel, muster = ""] = process.argv.slice(2);
if (!ziel) throw new Error("Zielordner fehlt");
await mkdir(ziel, { recursive: true });

const klick = (...namen) => async (s) => {
  for (const n of namen) await s.locator(n).first().click();
};
const M = { 1000: 700, 1280: 760, 1600: 900 };
/** Name, Adresse, Breiten, Handlungen vor dem Bild */
const LISTE = [
  ["spielen", "", [1000, 1280, 1600]],
  ["spielen-blau", "farbe=blau", [1280]],
  ["spielen-gruen", "farbe=gruen", [1280]],
  ["spielen-englisch", "sprache=en", [1000, 1280]],
  ["spielen-langer-name", "lang=1", [1000, 1280]],
  ["spielen-leer", "zustand=leer", [1280]],
  ["spielen-fehler", "zustand=fehler", [1280]],
  ["spielen-alle-reiter", "alle=1", [1000, 1280]],
  ["start-laeuft", "zustand=start", [1000, 1280]],
  ["spiel-laeuft", "zustand=laeuft", [1280], klick("button[aria-label='2 Spiele laufen']")],
  ["absturz", "zustand=absturz", [1000, 1280]],
  ["start-ordner-fehlt", "zustand=ordner", [1280]],
  ["start-handladung", "zustand=hand", [1280]],
  ["start-kinderkonto", "zustand=kind", [1280]],
  ["start-abgelaufen", "zustand=abgelaufen", [1280]],
  ["start-fehler", "zustand=startfehler", [1280]],
  ["start-von-aussen", "zustand=fremd", [1280]],
  ["profile", "seite=profile", [1000, 1280, 1600]],
  ["profile-blau", "seite=profile&farbe=blau", [1280]],
  ["profile-englisch", "seite=profile&sprache=en", [1000]],
  ["profile-langer-name", "seite=profile&lang=1", [1000, 1280]],
  ["profile-1200", "seite=profile&zustand=viele", [1000, 1280]],
  ["profile-startet", "seite=profile&zustand=start", [1280]],
  ["profile-laeuft", "seite=profile&zustand=laeuft", [1280]],
  ["profile-leer", "seite=profile&zustand=leer", [1280]],
  ["profile-fehler", "seite=profile&zustand=fehler", [1280]],
  ["profile-laedt", "seite=profile&zustand=laedt", [1280]],
  ["profile-kompakt", "seite=profile&zustand=viele", [1280], klick("[role=radio][aria-label=Kompakt]")],
  ["profile-menue", "seite=profile", [1280], (s) => s.locator(".profilzeile").nth(2).click({ button: "right", position: { x: 400, y: 30 } })],
  ["profile-loeschen", "seite=profile", [1280], async (s) => {
    await s.locator(".profilzeile").nth(2).click({ button: "right" });
    await s.getByRole("menuitem", { name: "Löschen" }).click();
  }],
  ["profile-duplizieren", "seite=profile", [1280], async (s) => {
    await s.locator(".profilzeile").nth(2).click({ button: "right" });
    await s.getByRole("menuitem", { name: "Duplizieren" }).click();
  }],
  ["profile-erstellen", "seite=profile", [1000, 1280], klick("text=Erstellen")],
  ["profile-filter", "seite=profile&zustand=viele", [1280], async (s) => {
    await s.getByRole("button", { name: /^Versionen/ }).click();
    await s.getByRole("menuitemcheckbox", { name: /^26\.3/ }).click();
    await s.getByRole("menuitemcheckbox", { name: /^1\.21/ }).click();
  }],
  ["profile-keine-treffer", "seite=profile", [1280], (s) => s.getByRole("searchbox").fill("gibt es nicht")],
  ["konten", "", [1280], klick(".kontoknopf")],
  ["einstellungen", "", [1280], klick("[aria-label=Einstellungen]")],
  ["willkommen", "zustand=abgemeldet", [1000, 1280, 1600]],
  ["willkommen-englisch", "zustand=abgemeldet&sprache=en", [1000]],
  ["willkommen-wartet", "zustand=abgemeldet&steht=1", [1280], async (s) => {
    await s.locator(".willkommen-anmelden").click();
    await s.waitForTimeout(350);
  }],
  ["willkommen-fehler", "zustand=abgemeldet&anmeldefehler=1", [1280], async (s) => {
    await s.locator(".willkommen-anmelden").click();
    await s.waitForSelector(".fehlerkasten");
  }],
  ["willkommen-kinderkonto", "zustand=abgemeldet&anmeldefehler=kinderkonto", [1000, 1280], async (s) => {
    await s.locator(".willkommen-anmelden").click();
    await s.waitForSelector(".schritte");
  }],
  ["datenfehler", "zustand=datenfehler", [1280]],
];

const browser = await oeffnen();
for (const [name, frage, breiten, vorher] of LISTE) {
  if (!name.includes(muster)) continue;
  for (const b of breiten) {
    const seite = await browser.newPage({ viewport: { width: b, height: M[b] }, locale: "de-DE" });
    seite.on("pageerror", (e) => console.log(`${name}-${b}: ${e.message}`));
    seite.on("console", (m) => ["error", "warning"].includes(m.type()) && console.log(`${name}-${b}: ${m.text().slice(0, 300)}`));
    await seite.goto(`http://127.0.0.1:${PORT}/?${frage}`);
    await seite.waitForSelector(".startknopf, .zustand, .willkommen");
    await seite.evaluate(() => document.fonts.ready);
    if (vorher) await vorher(seite);
    await seite.waitForTimeout(frage.includes("zustand") ? 1700 : 500);
    const breiter = await seite.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (breiter) console.log(`${name}-${b}: Seite ist breiter als das Fenster`);
    await seite.screenshot({ path: `${ziel}/${name}-${b}.png` });
    await seite.close();
  }
}
await browser.close();
