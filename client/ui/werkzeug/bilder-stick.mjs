// Bilder zum USB-Stick: `node werkzeug/bilder-stick.mjs <zielordner> [muster]`. Vite muss laufen (Port 1440 oder `SALAMI_PORT`).
import { mkdir } from "node:fs/promises";
import { oeffnen, ohneNeuladen, PORT } from "./browser.mjs";

const [ziel, muster = ""] = process.argv.slice(2);
if (!ziel) throw new Error("Zielordner fehlt");
await mkdir(ziel, { recursive: true });

const M = { 1000: 700, 1280: 760, 1600: 900 };
const ALLE = [1000, 1280, 1600];
const abschnitt = async (s) => {
  await s.locator(".leiste button[aria-label=Einstellungen], .leiste button[aria-label=Settings]").click();
  await s.locator("#e-erweitert").click();
  const h = s.getByRole("heading", { name: /^USB[- ][Ss]tick$/ });
  await h.waitFor();
  await h.evaluate((e) => e.scrollIntoView({ block: "start" }));
};
const erstellen = async (s) => {
  await abschnitt(s);
  await s.getByRole("button", { name: /Stick einrichten|Set up stick/ }).click();
  await s.locator(".sticksumme").waitFor();
};
const mitKonto = async (s) => {
  await erstellen(s);
  await s.locator(".stickteil").last().locator("li").first().click();
  await s.locator(".stickpasswort").scrollIntoViewIfNeeded();
};
const vorhanden = async (s) => {
  await erstellen(s);
  await s.getByRole("radio", { name: /SALAMI/ }).click();
};
const los = async (s) => {
  await erstellen(s);
  await s.getByRole("button", { name: /^(Stick erstellen|Create stick)$/ }).click();
};
const fertig = async (s) => {
  await los(s);
  await s.locator(".stickfertig").waitFor();
};
const falsch = async (s) => {
  await s.locator("input[type=password]").fill("falsches");
  await s.keyboard.press("Enter");
  await s.locator(".feld-fehler").waitFor();
};
const E = "a=1";

/** Name, Adresse, Breiten, Handlungen vor dem Bild */
const LISTE = [
  ["gesperrt", "stick=gesperrt", ALLE],
  ["gesperrt-falsch", "stick=gesperrt", [1280], falsch],
  ["gesperrt-vergessen", "stick=gesperrt", [1000, 1280], (s) => s.getByRole("button", { name: "Passwort vergessen?" }).click()],
  ["gesperrt-englisch", "stick=gesperrt&sprache=en", [1000]],
  ["verloren", "stick=verloren", [1280]],
  ["schutz", "stick=schutz", [1280]],
  ["einstellungen", E, ALLE, abschnitt],
  ["einstellungen-flatpak", `${E}&stick=flatpak`, [1280], abschnitt],
  ["einstellungen-vom-stick", `${E}&stick=offen`, ALLE, abschnitt],
  ["einstellungen-englisch", `${E}&stick=offen&sprache=en`, [1000], abschnitt],
  ["erstellen", E, ALLE, erstellen],
  ["erstellen-konto", E, [1000, 1280], mitKonto],
  ["erstellen-vorhanden", E, [1280], vorhanden],
  ["erstellen-keiner", `${E}&stick=kein`, [1280], erstellen],
  ["erstellen-voll", `${E}&stick=voll`, [1280], erstellen],
  ["erstellen-englisch", `${E}&sprache=en`, [1000], mitKonto],
  ["laeuft", `${E}&stick=steht`, [1000, 1280], async (s) => (await los(s), s.waitForTimeout(1500))],
  ["weg", `${E}&stick=weg`, [1280], async (s) => (await los(s), s.locator(".stickform .fehlerkasten, .stickform [role=alert]").first().scrollIntoViewIfNeeded())],
  ["fertig", E, ALLE, fertig],
  ["passwort", `${E}&stick=offen`, [1280], async (s) => (await abschnitt(s), s.getByRole("button", { name: "Passwort ändern" }).click())],
  ["passwort-ohne", `${E}&stick=ohne`, [1280], async (s) => (await abschnitt(s), s.getByRole("button", { name: "Passwort festlegen" }).click())],
  ["beenden", `${E}&stick=offen`, [1280], async (s) => (await abschnitt(s), s.getByRole("button", { name: "Sicher beenden", exact: true }).click())],
];

const browser = await oeffnen();
for (const [name, frage, breiten, vorher] of LISTE) {
  if (!new RegExp(`^(${muster || ".*"})`).test(name)) continue;
  for (const b of breiten) {
    const s = await browser.newPage({ viewport: { width: b, height: M[b] }, locale: "de-DE" });
    s.setDefaultTimeout(30_000);
    await ohneNeuladen(s);
    s.on("pageerror", (e) => console.log(`${name}-${b}: ${e.message}`));
    s.on("console", (m) => ["error", "warning"].includes(m.type()) && !/GPU stall/.test(m.text()) && console.log(`${name}-${b}: ${m.text().slice(0, 300)}`));
    try {
      await s.goto(`http://127.0.0.1:${PORT}/?${frage}`);
      await s.evaluate(() => document.fonts.ready);
      if (vorher) await vorher(s);
      await s.waitForTimeout(900);
      if (await s.evaluate(() => document.documentElement.scrollWidth > innerWidth)) console.log(`${name}-${b}: Seite ist breiter als das Fenster`);
    } catch (e) {
      console.log(`${name}-${b}: ${e.message.split("\n").slice(0, 3).join(" ")}`);
    }
    await s.screenshot({ path: `${ziel}/stick-${name}-${b}.png` });
    await s.close();
  }
}
await browser.close();
