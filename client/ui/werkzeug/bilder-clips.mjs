// Bilder zu den Clips: `node werkzeug/bilder-clips.mjs <zielordner> [muster]`. Vite muss laufen (Port 1440 oder `SALAMI_PORT`).
import { mkdir } from "node:fs/promises";
import { oeffnen, ohneNeuladen, PORT } from "./browser.mjs";

const [ziel, muster = ""] = process.argv.slice(2);
if (!ziel) throw new Error("Zielordner fehlt");
await mkdir(ziel, { recursive: true });

const M = { 1000: 700, 1280: 760, 1600: 900 };
const ALLE = [1000, 1280, 1600];
const S = "seite=clips&clips=";
const erste = (s) => s.locator(".clipbild").first();
const ansehen = async (s) => {
  await erste(s).click();
  await s.locator(".clipfilm video").waitFor();
  await s.waitForTimeout(700);
};
const schneiden = async (s) => {
  await ansehen(s);
  await s.getByRole("button", { name: /^(Schneiden|Cut)$/ }).click();
  const griff = s.locator(".clipgriff").first();
  await griff.focus();
  for (let i = 0; i < 6; i++) await s.keyboard.press("ArrowRight");
  await s.locator(".clipgriff").last().focus();
  for (let i = 0; i < 9; i++) await s.keyboard.press("Shift+ArrowLeft");
};
const einst = async (s) => {
  await s.locator(".leiste button[aria-label=Einstellungen], .leiste button[aria-label=Settings]").click();
  await s.locator("#e-clips").click();
};
const eigene = async (s) => {
  await einst(s);
  await s.getByRole("button", { name: /^Qualität/ }).click();
  await s.getByRole("menuitemradio", { name: "Eigene" }).click();
  await s.getByRole("switch", { name: "Mikrofon" }).click();
  await s.locator(".eabschnitt").last().evaluate((e) => e.scrollIntoView({ block: "end" }));
};
const taste = async (s) => {
  await einst(s);
  await s.getByRole("button", { name: /^Clip speichern:/ }).click();
  await s.keyboard.press("k");
};
const chat = async (s) => {
  await s.locator(".freund-wahl", { hasText: "Wurstwasser" }).click();
  await s.getByRole("button", { name: "Bild oder Clip senden" }).click();
};
const chatwahl = async (s) => {
  await chat(s);
  await s.getByRole("menuitem", { name: "Clip aus dem Launcher" }).click();
  await s.locator(".clipwahl li").first().waitFor();
};
const menue = (s) => s.locator(".clipknopf[data-seite=rechts]").nth(1).click();

/** Name, Adresse, Breiten, Handlungen vor dem Bild */
const LISTE = [
  ["liste", `${S}an`, ALLE],
  ["einschalten", `${S}aus`, ALLE],
  ["laeuft", `${S}laeuft`, ALLE],
  ["leer", `${S}leer`, [1280]],
  ["wartet", `${S}sucht`, [1280]],
  ["pausiert", `${S}pausiert`, [1000, 1280]],
  ["recht", `${S}recht`, ALLE],
  ["absturz", `${S}absturz`, [1280]],
  ["hinweise", `${S}hinweise`, [1000, 1280]],
  ["voll", `${S}voll`, [1280]],
  ["ladefehler", `${S}ladefehler`, [1280]],
  ["englisch", `${S}laeuft&sprache=en`, [1000, 1280]],
  ["menue", `${S}an`, [1280], menue],
  ["ansehen", `${S}an`, ALLE, ansehen],
  ["kaputt", `${S}kaputt`, [1280], async (s) => (await erste(s).click(), s.getByText("lässt sich nicht abspielen").waitFor())],
  ["schneiden", `${S}an`, ALLE, schneiden],
  ["schneiden-laeuft", `${S}steht`, [1280], async (s) => (await schneiden(s), s.getByRole("button", { name: "Als neuen Clip speichern" }).click())],
  ["schneiden-englisch", `${S}an&sprache=en`, [1000], schneiden],
  ["umbenennen", `${S}an`, [1280], async (s) => (await menue(s), s.getByRole("menuitem", { name: "Umbenennen" }).click())],
  ["loeschen", `${S}an`, [1280], async (s) => (await menue(s), s.getByRole("menuitem", { name: "Löschen" }).click())],
  ["senden", `${S}an`, [1280], async (s) => (await menue(s), s.getByRole("menuitem", { name: "An Freund senden" }).click())],
  ["einstellungen", `${S}laeuft`, ALLE, einst],
  ["einstellungen-mehr", `${S}laeuft`, [1000, 1280], eigene],
  ["einstellungen-taste", `${S}laeuft`, [1280], taste],
  ["einstellungen-englisch", `${S}laeuft&sprache=en`, [1000], einst],
  ["chat", "seite=freunde&clips=an", [1280], chat],
  ["chat-wahl", "seite=freunde&clips=an", [1000, 1280], chatwahl],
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
      const eng = await s.evaluate(() => [...document.querySelectorAll(".flachband > *, .leiste > *, .dialog-fuss > *")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map((e) => e.className || e.tagName));
      if (eng.length) console.log(`${name}-${b}: zu eng: ${eng.join(", ")}`);
    } catch (e) {
      console.log(`${name}-${b}: ${e.message.split("\n").slice(0, 3).join(" ")}`);
    }
    await s.screenshot({ path: `${ziel}/clips-${name}-${b}.png`, timeout: 90_000 });
    await s.close();
  }
}
await browser.close();
