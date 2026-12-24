// Spielt die Vorschau mit Tastatur und Maus durch und misst die lange Liste. Vite muss auf 1440 laufen.
import { oeffnen } from "./browser.mjs";

const browser = await oeffnen();
let schlecht = 0;
const pruefe = (name, gut, mehr = "") => {
  if (!gut) schlecht++;
  console.log(`${gut ? "gut     " : "SCHLECHT"} ${name} ${mehr}`);
};
const fokus = (s) => s.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "");
async function mit(frage, tun) {
  const s = await browser.newPage({ viewport: { width: 1280, height: 760 }, locale: "de-DE" });
  s.setDefaultTimeout(8000);
  s.on("pageerror", (e) => pruefe(`${frage}: Seitenfehler`, false, e.message));
  s.on("console", (m) => m.type() === "error" && pruefe(`${frage}: Konsole`, false, m.text().slice(0, 200)));
  s.on("request", (r) => /^(http:\/\/127\.0\.0\.1:1440|data:|blob:)/.test(r.url()) || pruefe("nur eigener Rechner", false, r.url()));
  await s.goto(`http://127.0.0.1:1440/?${frage}`);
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
