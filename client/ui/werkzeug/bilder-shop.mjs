// Bilder des Shops: `node werkzeug/bilder-shop.mjs <zielordner> [muster]`. Vite muss laufen (Port 1440 oder `SALAMI_PORT`).
import { mkdir } from "node:fs/promises";
import { oeffnen, ohneNeuladen, PORT } from "./browser.mjs";

const [ziel, muster = ""] = process.argv.slice(2);
if (!ziel) throw new Error("Zielordner fehlt");
await mkdir(ziel, { recursive: true });

const M = { 1000: 700, 1280: 760, 1600: 900 };
/** erst fertig, wenn Figur und alle sichtbaren Karten gezeichnet sind */
const fertig = (s) =>
  s.waitForFunction(
    () => {
      const sichtbar = (e) => {
        const r = e.getBoundingClientRect();
        const l = e.closest(".shopliste").getBoundingClientRect();
        return r.bottom > l.top && r.top < l.bottom;
      };
      const karten = [...document.querySelectorAll(".motiv, .capebild")].filter(sichtbar);
      const buehne = document.querySelector(".shopfigur");
      return (!buehne || buehne.dataset.bereit) && karten.every((k) => k.dataset.bereit);
    },
    null,
    { timeout: 120_000 },
  );
const dialog = (name) => async (s) => {
  await s.getByRole("button", { name }).click();
  await s.locator("dialog[open]").waitFor();
};
const malen = async (s) => {
  await dialog("Cape malen")(s);
  const f = await s.locator(".malflaeche").boundingBox();
  const an = (x, y) => [f.x + f.width * x, f.y + f.height * y];
  await s.getByRole("button", { name: "Fläche füllen" }).click();
  await s.getByRole("button", { name: "Farbe #17255c" }).click();
  await s.mouse.click(...an(0.25, 0.5));
  await s.getByRole("button", { name: "Spiegeln" }).click();
  await s.getByRole("button", { name: "Farbe #f28882" }).click();
  await s.getByRole("button", { name: "Stift", exact: true }).click();
  await s.getByRole("radio", { name: "2 Punkte" }).click();
  for (const [a, b] of [[[0.1, 0.35], [0.18, 0.25]], [[0.18, 0.25], [0.27, 0.36]], [[0.1, 0.35], [0.27, 0.8]]]) {
    await s.mouse.move(...an(...a));
    await s.mouse.down();
    await s.mouse.move(...an(...b), { steps: 6 });
    await s.mouse.up();
  }
};

const langerName = async (s) => {
  await s.getByRole("button", { name: "Mehr" }).click();
  await s.getByRole("menuitem", { name: "Umbenennen" }).click();
  await s.locator("dialog[open]").getByRole("textbox").fill("Donnerdrachenschuppenumhangmitglitzer 99");
  await s.keyboard.press("Enter");
  await s.locator("dialog[open]").waitFor({ state: "detached" });
  await s.getByRole("heading", { name: "Donnerdrachen" }).waitFor();
};

/** Name, Adresse, Breiten, Handlungen vor dem Bild */
const LISTE = [
  ["bundles", "", [1000, 1280, 1600]],
  ["bundles-teil", "teil=wings/frost_wings", [1280]],
  ["bundles-japan", "bundle=japan", [1280]],
  ["bundles-mystery", "bundle=mystery&teil=emote/levitate", [1280]],
  ["bundles-aus", "quests=aus", [1280]],
  ["bundles-abgemeldet", "zustand=abgemeldet", [1280]],
  ["bundles-vorbei", "shop=vorbei", [1280]],
  ["bundles-keine", "shop=keinebundles", [1280]],
  ["bundles-alles", "shop=alles", [1280]],
  ["capes", "bereich=capes&teil=builtin:prism", [1000, 1280, 1600]],
  ["capes-elytra", "bereich=capes", [1280], (s) => s.getByRole("radio", { name: "Elytra" }).click()],
  ["capes-eigene", "bereich=capes&capes=eigene&teil=eigen:c3", [1000, 1280]],
  ["capes-langer-name", "bereich=capes&capes=eigene&teil=eigen:c1", [1000], langerName],
  ["capes-eigene-leer", "bereich=capes&capes=eigene&eigene=leer", [1280]],
  ["capes-galerie", "bereich=capes&capes=galerie&teil=galerie:spieler2", [1280]],
  ["capes-regeln", "bereich=capes&capes=eigene&teil=eigen:c3", [1280], dialog("Einreichen")],
  ["capes-melden", "bereich=capes&capes=galerie", [1280], dialog("Melden")],
  ["hats", "bereich=hat&teil=beanie", [1000, 1280, 1600]],
  ["hats-gesperrt", "bereich=hat&teil=kabuto&shop=outfit", [1280]],
  ["belts", "bereich=belt&teil=guitar", [1280]],
  ["wings", "bereich=wings&teil=neon_wings", [1280]],
  ["buddies", "bereich=buddy&teil=jelly_buddy", [1000, 1280]],
  ["buddies-voll", "bereich=buddy&teil=dragon_buddy&shop=alles", [1280]],
  ["emotes", "bereich=emote&teil=guitar_solo", [1280]],
  ["emotes-kostuem", "bereich=emote&teil=snowman", [1280]],
  ["mini", "bereich=mini", [1280]],
  ["outfit", "bereich=hat&shop=outfit", [1280]],
  ["unbekannt", "bereich=belt&shop=unbekannt", [1280]],
  ["laedt", "shop=laedt", [1280]],
  ["fehler", "shop=fehler", [1280]],
  ["leer", "shop=leer&bereich=wings", [1280]],
  ["gespeichert", "shop=gespeichert&bereich=wings", [1280], (s) => s.locator(".shopstand").waitFor()],
  ["englisch", "sprache=en&bereich=belt&teil=grimoire", [1000, 1280]],
  ["blau", "farbe=blau&bereich=wings&teil=cloud_wings", [1280]],
  ["gruen", "farbe=gruen&bereich=hat&teil=shades", [1280]],
  ["lila", "farbe=lila&bereich=buddy", [1280]],
  ["editor", "bereich=capes&capes=eigene", [1000, 1280, 1600], malen],
];

const browser = await oeffnen();
for (const [name, frage, breiten, vorher] of LISTE) {
  if (!new RegExp(`^(${muster || ".*"})`).test(name)) continue;
  for (const b of breiten) {
    const seite = await browser.newPage({ viewport: { width: b, height: M[b] }, locale: "de-DE" });
    await ohneNeuladen(seite);
    seite.on("pageerror", (e) => console.log(`${name}-${b}: ${e.message}`));
    seite.on("console", (m) => ["error", "warning"].includes(m.type()) && !/GPU stall/.test(m.text()) && console.log(`${name}-${b}: ${m.text().slice(0, 300)}`));
    await seite.goto(`http://127.0.0.1:${PORT}/?alle=1&seite=shop&${frage}`);
    if (frage.includes("zustand=abgemeldet")) await seite.getByRole("button", { name: "Ohne Konto" }).click();
    await seite.locator(".shopseite").waitFor({ timeout: 90_000 });
    await seite.evaluate(() => document.fonts.ready);
    if (!/^laedt/.test(name)) await seite.locator(".shopliste > :not(.zustand:has(.dreht))").first().waitFor();
    if (vorher) await vorher(seite);
    await fertig(seite);
    await seite.waitForTimeout(900);
    if (await seite.evaluate(() => document.documentElement.scrollWidth > innerWidth)) console.log(`${name}-${b}: Seite ist breiter als das Fenster`);
    await seite.screenshot({ path: `${ziel}/shop-${name}-${b}.png` });
    await seite.close();
  }
}
await browser.close();
