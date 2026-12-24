// Spielt die Vorschau mit Tastatur und Maus durch und misst die lange Liste. Vite muss laufen (Port 1440 oder `SALAMI_PORT`).
// Auswahl: `node werkzeug/durchspielen.mjs abgemeldet` nimmt nur Abläufe, deren Adresse das enthält.
import { oeffnen, PORT } from "./browser.mjs";

const muster = process.argv[2] ?? "";
const browser = await oeffnen();
let schlecht = 0;
const pruefe = (name, gut, mehr = "") => {
  if (!gut) schlecht++;
  console.log(`${gut ? "gut     " : "SCHLECHT"} ${name} ${mehr}`);
};
const fokus = (s) => s.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "");
async function mit(frage, tun) {
  if (!frage.includes(muster)) return;
  const s = await browser.newPage({ viewport: { width: 1280, height: 760 }, locale: "de-DE" });
  s.setDefaultTimeout(8000);
  s.on("pageerror", (e) => pruefe(`${frage}: Seitenfehler`, false, e.message));
  s.on("console", (m) => m.type() === "error" && pruefe(`${frage}: Konsole`, false, m.text().slice(0, 200)));
  s.on("request", (r) => [`http://127.0.0.1:${PORT}/`, "data:", "blob:"].some((a) => r.url().startsWith(a)) || pruefe("nur eigener Rechner", false, r.url()));
  await s.goto(`http://127.0.0.1:${PORT}/?${frage}`);
  await s.waitForSelector(".startknopf, .zustand, .willkommen");
  try {
    await tun(s);
  } catch (e) {
    pruefe(`${frage}: Ablauf`, false, e.message.split("\n").slice(0, 3).join(" "));
  }
  await s.close();
}

await mit("", async (s) => {
  await s.getByRole("button", { name: "Anschneiden" }).click();
  await s.locator('.startknopf[data-zustand="startet"]').waitFor();
  await s.locator('.startknopf[data-zustand="laeuft"]').waitFor({ timeout: 20000 });
  pruefe("Start bis ins Spiel", true);
  await s.locator(".startknopf").click();
  await s.getByRole("button", { name: "Anschneiden" }).waitFor();
  pruefe("Stoppen", true);
  await s.getByRole("button", { name: "Anschneiden" }).click();
  await s.locator('.startknopf[data-zustand="startet"]').click();
  await s.getByRole("button", { name: "Anschneiden" }).waitFor();
  pruefe("Start abbrechen, keine Rückfrage", (await s.locator("dialog[open]").count()) === 0);

  await s.locator(".kontoknopf").focus();
  await s.keyboard.press("Enter");
  await s.locator(".klappe").waitFor();
  await s.keyboard.press("Escape");
  pruefe("Konto-Menü: Esc, Fokus zurück", (await s.locator(".klappe").count()) === 0 && (await fokus(s)).includes("SalamiFan"), await fokus(s));
  await s.locator(".kontoknopf").click();
  await s.locator(".klappe").waitFor();
  await s.locator(".kontoknopf").click();
  pruefe("Konto-Menü: zweiter Klick schließt", (await s.locator(".klappe").count()) === 0);

  await s.getByRole("button", { name: "Profile", exact: true }).click();
  const sortieren = s.locator(".werkzeug > .auswahl").first();
  await sortieren.click();
  await s.getByRole("menu").waitFor();
  await sortieren.click();
  pruefe("Auswahl: zweiter Klick schließt", (await s.getByRole("menu").count()) === 0);
  await s.keyboard.press("Control+Equal");
  pruefe("Zoom per Tastatur", (await s.locator(".leiste").innerText()).includes("110"));
  await s.keyboard.press("Control+0");

  await s.getByRole("button", { name: "Einstellungen" }).click();
  await s.getByRole("radio", { name: "English" }).click();
  pruefe("Sprache wechselt sofort", await s.getByRole("heading", { name: "Settings" }).isVisible());
  await s.keyboard.press("Escape");
  pruefe("Dialog: Esc, Fokus zurück", (await fokus(s)) === "Settings", await fokus(s));
});

await mit("seite=profile", async (s) => {
  const namen = () => s.locator("[data-name]").allInnerTexts();
  await s.locator("[data-name]").first().focus();
  await s.keyboard.press("ArrowDown");
  await s.keyboard.press("ArrowDown");
  pruefe("Pfeile in der Liste", (await fokus(s)) === "Survival", await fokus(s));
  await s.keyboard.press("Tab");
  await s.keyboard.press("Enter");
  await s.getByRole("menu").waitFor();
  await s.keyboard.press("d");
  pruefe("Menü: Anfangsbuchstabe", (await fokus(s)).includes("Duplizieren"), await fokus(s));
  await s.keyboard.press("Enter");
  await s.getByRole("textbox", { name: "Name der Kopie" }).fill("Survival 2");
  await s.keyboard.press("Enter");
  await s.locator("dialog[open]").waitFor({ state: "detached" });
  pruefe("Duplizieren", (await namen()).includes("Survival 2"));

  await s.locator(".profilzeile", { hasText: "Survival 2" }).click({ button: "right" });
  await s.getByRole("menuitem", { name: "Löschen" }).click();
  pruefe("Löschen: Fokus auf Abbrechen", (await fokus(s)) === "Abbrechen", await fokus(s));
  await s.locator("dialog[open]").getByRole("button", { name: "Löschen" }).click();
  await s.getByRole("button", { name: "Rückgängig" }).waitFor();
  pruefe("gelöscht", !(await namen()).includes("Survival 2"));
  await s.getByRole("button", { name: "Rückgängig" }).click();
  await s.locator("[data-name]", { hasText: "Survival 2" }).waitFor();
  pruefe("Rückgängig", true);

  await s.locator(".profilzeile", { hasText: "Salami Client" }).click({ button: "right" });
  pruefe("Standard nicht löschbar", (await s.getByRole("menuitem", { name: "Löschen" }).getAttribute("aria-disabled")) === "true" || (await s.getByRole("menuitem", { name: "Löschen" }).isDisabled()));
  await s.keyboard.press("Escape");

  await s.getByRole("button", { name: "Erstellen" }).click();
  await s.keyboard.type("Neue Welt");
  await s.getByRole("option", { name: "26.3", exact: true }).click();
  await s.getByRole("radio", { name: "Quilt" }).click();
  await s.getByRole("button", { name: "Profil erstellen" }).click();
  await s.locator(".profilband h1", { hasText: "Neue Welt" }).waitFor();
  pruefe("Erstellen und auswählen", (await s.locator(".profilband").innerText()).includes("26.3 mit Quilt"));

  await s.keyboard.press("Alt+ArrowLeft");
  await s.locator(".spielen").waitFor();
  pruefe("Alt+Links geht zurück", true);
});

await mit("zustand=abgemeldet", async (s) => {
  // zählt, wie oft WebGL zeichnet
  await s.evaluate(() => {
    const p = WebGL2RenderingContext.prototype;
    const echt = p.drawArrays;
    window.gezeichnet = 0;
    p.drawArrays = function (...a) {
      window.gezeichnet++;
      return echt.apply(this, a);
    };
  });
  const gezeichnet = () => s.evaluate(() => window.gezeichnet);
  const aussehen = async () => (await s.locator(".rundblick").screenshot()).toString("base64");
  /** wartet, bis nichts mehr gezeichnet wird */
  const ruhe = async () => {
    for (let i = 0, vorher = -1; i < 40; i++) {
      const n = await gezeichnet();
      if (n === vorher) return true;
      vorher = n;
      await s.waitForTimeout(300);
    }
    return false;
  };
  await s.locator('.rundblick[data-stand="da"]').waitFor();
  const hinweis = s.locator(".rundblick-hinweis:not([data-weg])");
  pruefe("Rundblick: Hinweis steht da", (await hinweis.count()) === 1);
  await s.mouse.move(400, 400);
  pruefe("Rundblick: folgt der Maus und hält dann an", (await ruhe()) && (await gezeichnet()) > 3, `${await gezeichnet()} Bilder`);
  const vorher = await aussehen();
  // auf dem Titel anfangen: der Text darf nicht im Weg sein
  await s.mouse.move(120, 150);
  await s.mouse.down();
  pruefe("Rundblick: Zeiger beim Ziehen", (await s.locator(".rundblick").evaluate((e) => getComputedStyle(e).cursor)) === "grabbing");
  await s.mouse.move(420, 200, { steps: 8 });
  await s.mouse.up();
  pruefe("Rundblick: Ausrollen endet", await ruhe());
  await s.mouse.move(400, 400);
  await ruhe();
  const nachher = await aussehen();
  pruefe("Rundblick: Ziehen dreht das Bild", vorher !== nachher);
  pruefe("Rundblick: Hinweis ist weg", (await hinweis.count()) === 0);
  await s.locator(".rundblick").focus();
  await s.keyboard.press("ArrowRight");
  await ruhe();
  pruefe("Rundblick: Pfeiltaste dreht das Bild", nachher !== (await aussehen()));

  await s.emulateMedia({ reducedMotion: "reduce" });
  const still = await gezeichnet();
  await s.mouse.move(700, 600);
  await s.waitForTimeout(300);
  pruefe("Rundblick: weniger Bewegung, kein Folgen", (await gezeichnet()) === still);
  await s.mouse.down();
  await s.mouse.move(500, 500, { steps: 4 });
  await s.mouse.up();
  const los = await gezeichnet();
  await s.waitForTimeout(400);
  pruefe("Rundblick: weniger Bewegung, Ziehen geht, kein Ausrollen", los > still && (await gezeichnet()) - los <= 1);

  await s.evaluate(() => {
    const gl = document.querySelector(".rundblick canvas").getContext("webgl2");
    window.verlust = gl.getExtension("WEBGL_lose_context");
    window.verlust.loseContext();
  });
  await s.locator('.rundblick[data-stand="bild"] img').waitFor();
  await s.evaluate(() => window.verlust.restoreContext());
  await s.locator('.rundblick[data-stand="da"]').waitFor();
  pruefe("Rundblick: Grafik weg, Ersatzbild, Grafik wieder da", true);
});
await mit("zustand=abgemeldet", async (s) => {
  await s.locator(".willkommen-anmelden").click();
  await s.locator(".kontoknopf").waitFor();
  pruefe("Anmeldung", true);
});
await mit("zustand=abgemeldet", async (s) => {
  await s.getByRole("button", { name: "Ohne Konto umsehen" }).click();
  await s.getByRole("button", { name: "Anschneiden" }).click();
  await s.locator("dialog[open]").getByRole("button", { name: "Mit Microsoft anmelden" }).click();
  await s.locator('.startknopf[data-zustand="laeuft"]').waitFor({ timeout: 25000 });
  pruefe("ohne Konto: Start fragt nach Anmeldung und macht danach weiter", true);
});
for (const [z, knopf] of [["ordner", "Mit leerem Ordner starten"], ["startfehler", "Noch einmal versuchen"], ["fremd", "Ja, starten"], ["absturz", "Noch einmal starten"], ["abgelaufen", "Mit Microsoft anmelden"]]) {
  await mit(`zustand=${z}`, async (s) => {
    await s.locator("dialog[open]").getByRole("button", { name: knopf }).click();
    if (z === "fremd") await s.locator("[data-laeuft]").first().waitFor({ timeout: 25000 });
    else await s.locator('.startknopf[data-zustand="laeuft"]').waitFor({ timeout: 25000 });
    pruefe(`${z}: „${knopf}“ führt ins Spiel`, true);
  });
}
await mit("zustand=hand", async (s) => {
  const weiter = s.getByRole("button", { name: "Weiter starten" });
  await weiter.waitFor();
  pruefe("Handladen: erst gesperrt", await weiter.isDisabled());
  await s.waitForFunction(() => [...document.querySelectorAll("dialog button")].some((b) => b.textContent === "Weiter starten" && !b.disabled), null, { timeout: 30000 });
  await weiter.click();
  await s.locator('.startknopf[data-zustand="laeuft"]').waitFor({ timeout: 25000 });
  pruefe("Handladen: findet Dateien und startet", true);
});

await mit("seite=profile&zustand=viele", async (s) => {
  await s.waitForTimeout(800);
  const m = await s.evaluate(async () => {
    const liste = document.querySelector(".profilliste");
    const bild = () => new Promise((r) => requestAnimationFrame(r));
    const zeiten = [];
    let vorher = await bild();
    let leer = 0;
    for (let i = 0; i < 300; i++) {
      liste.scrollTop += 130;
      const jetzt = await bild();
      zeiten.push(jetzt - vorher);
      vorher = jetzt;
      const r = liste.getBoundingClientRect();
      if (!document.elementFromPoint(r.left + 300, r.top + r.height / 2)?.closest(".profilzeile")) leer++;
    }
    zeiten.sort((a, b) => a - b);
    return { mittel: zeiten[150], p95: zeiten[285], max: zeiten[299], leer, zeilen: document.querySelectorAll(".profilzeile").length };
  });
  pruefe("1.200 Profile scrollen", m.p95 < 34 && !m.leer, JSON.stringify(m));
  await s.locator("[data-name]").first().focus();
  await s.keyboard.press("End");
  await s.waitForTimeout(300);
  const letzte = await s.evaluate(() => document.activeElement.closest(".profilzeile")?.getAttribute("aria-posinset"));
  pruefe("Ende-Taste springt zum letzten Profil", letzte === "1200", letzte);
  const start = Date.now();
  await s.getByRole("searchbox").fill("skyblock 14");
  await s.waitForFunction(() => document.querySelector("[role=status]")?.textContent !== "1200 Profile");
  pruefe("Suche in 1.200", true, `${Date.now() - start} ms`);
});

await browser.close();
console.log(schlecht ? `${schlecht} schlecht` : "alles gut");
process.exitCode = schlecht ? 1 : 0;
