// Spielt die Vorschau mit Tastatur und Maus durch und misst die lange Liste. Vite muss laufen (Port 1440 oder `SALAMI_PORT`).
// Auswahl: `node werkzeug/durchspielen.mjs abgemeldet` nimmt nur Abläufe, deren Adresse das enthält.
import { oeffnen, ohneNeuladen, PORT } from "./browser.mjs";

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
  s.setDefaultTimeout(45000);
  await ohneNeuladen(s);
  s.on("pageerror", (e) => pruefe(`${frage}: Seitenfehler`, false, e.message));
  s.on("console", (m) => m.type() === "error" && pruefe(`${frage}: Konsole`, false, m.text().slice(0, 200)));
  s.on("request", (r) => [`http://127.0.0.1:${PORT}/`, "data:", "blob:"].some((a) => r.url().startsWith(a)) || pruefe("nur eigener Rechner", false, r.url()));
  await s.goto(`http://127.0.0.1:${PORT}/?${frage}`);
  await s.waitForSelector(".startknopf, .zustand, .willkommen, .logansicht, .skinseite, .modsuche, .moddetail", { timeout: 60000 });
  try {
    await tun(s);
  } catch (e) {
    pruefe(`${frage}: Ablauf`, false, e.message.split("\n").slice(0, 3).join(" "));
  }
  await s.close();
}

await mit("", async (s) => {
  const profil = await s.locator(".buehne h1").innerText();
  pruefe("Reiter und Startknopf heißen verschieden", (await s.getByRole("button", { name: "Spielen", exact: true }).count()) === 1 && (await s.getByRole("button", { name: `${profil} spielen`, exact: true }).count()) === 1);
  await s.locator('.startknopf[data-zustand="bereit"]').click();
  await s.locator('.startknopf[data-zustand="startet"]').waitFor();
  await s.locator('.startknopf[data-zustand="laeuft"]').waitFor({ timeout: 20000 });
  pruefe("Start bis ins Spiel", true);
  await s.locator(".startknopf").click();
  await s.locator("dialog[open]").waitFor();
  pruefe("Stoppen: Rückfrage steht auf Abbrechen", (await fokus(s)) === "Abbrechen", await fokus(s));
  await s.keyboard.press("Escape");
  await s.locator("dialog[open]").waitFor({ state: "detached" });
  pruefe("Stoppen: Esc lässt das Spiel laufen", (await s.locator('.startknopf[data-zustand="laeuft"]').count()) === 1);
  await s.locator(".startknopf").click();
  await s.locator("dialog[open]").getByRole("button", { name: "Stoppen" }).click();
  await s.locator('.startknopf[data-zustand="bereit"]').waitFor();
  pruefe("Stoppen", true);
  await s.locator('.startknopf[data-zustand="bereit"]').click();
  await s.locator('.startknopf[data-zustand="startet"]').click();
  await s.locator('.startknopf[data-zustand="bereit"]').waitFor();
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
  await s.keyboard.press("ArrowUp");
  await s.keyboard.press("ArrowRight");
  await s.keyboard.press("ArrowRight");
  pruefe("Pfeile zwischen den Kacheln", (await fokus(s)) === "Survival", await fokus(s));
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
  await s.getByRole("button", { name: /^Eigenes Profil/ }).click();
  await s.keyboard.type("Neue Welt");
  await s.getByRole("option", { name: "26.3", exact: true }).click();
  await s.getByRole("button", { name: "Mehr Einstellungen" }).click();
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
  await s.locator('.startknopf[data-zustand="bereit"]').click();
  await s.locator("dialog[open]").getByRole("button", { name: "Mit Microsoft anmelden" }).click();
  await s.locator('.startknopf[data-zustand="laeuft"]').waitFor({ timeout: 25000 });
  pruefe("ohne Konto: Start fragt nach Anmeldung und macht danach weiter", true);
});
for (const [z, knopf] of [["ordner", "Mit leerem Ordner starten"], ["startfehler", "Noch einmal versuchen"], ["absturz", "Noch einmal starten"], ["abgelaufen", "Mit Microsoft anmelden"]]) {
  await mit(`zustand=${z}`, async (s) => {
    await s.locator("dialog[open]").getByRole("button", { name: knopf }).click();
    await s.locator('.startknopf[data-zustand="laeuft"]').waitFor({ timeout: 25000 });
    pruefe(`${z}: „${knopf}“ führt ins Spiel`, true);
  });
}
await mit("zustand=fremd", async (s) => {
  await s.locator("[data-laeuft]").first().waitFor({ timeout: 25000 });
  pruefe("Start von außen fragt nicht noch einmal", (await s.locator("dialog[open]").count()) === 0);
});
await mit("zustand=hand", async (s) => {
  const weiter = s.getByRole("button", { name: "Weiter starten" });
  await weiter.waitFor();
  pruefe("Handladen: erst gesperrt", await weiter.isDisabled());
  await s.waitForFunction(() => [...document.querySelectorAll("dialog button")].some((b) => b.textContent === "Weiter starten" && !b.disabled), null, { timeout: 30000 });
  await weiter.click();
  await s.locator('.startknopf[data-zustand="laeuft"]').waitFor({ timeout: 25000 });
  pruefe("Handladen: findet Dateien und startet", true);
});

// Ohne Grafikkarte zeichnet der Prüfbrowser Kacheln langsamer als Zeilen, darum zwei Grenzen.
for (const [ansicht, grenze] of [["Liste", 34], ["Kacheln", 67]]) await mit("seite=profile&zustand=viele", async (s) => {
  await s.locator(".profilliste .profilzeile").first().waitFor();
  await s.getByRole("radio", { name: ansicht }).click();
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
      // Zwei Punkte: Einer davon darf in die Lücke zwischen zwei Reihen fallen.
      if (![0, 20].some((y) => document.elementFromPoint(r.left + 150, r.top + r.height / 2 + y)?.closest(".profilzeile"))) leer++;
    }
    zeiten.sort((a, b) => a - b);
    return { mittel: zeiten[150], p95: zeiten[285], max: zeiten[299], leer, zeilen: document.querySelectorAll(".profilzeile").length };
  });
  pruefe(`1.200 Profile scrollen (${ansicht})`, m.p95 < grenze && !m.leer, JSON.stringify(m));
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

await mit("seite=skins", async (s) => {
  const name = () => s.locator(".skinkopf .riese").innerText();
  await s.locator(".skinkarte-bild img").nth(3).waitFor();
  await s.waitForTimeout(800);
  // Jeder Zeichenaufruf der Grafikkarte zählt.
  await s.evaluate(() => {
    window.gezeichnet = 0;
    const alt = WebGL2RenderingContext.prototype.clear;
    WebGL2RenderingContext.prototype.clear = function (...a) {
      window.gezeichnet++;
      return alt.apply(this, a);
    };
    window.grafik = document.querySelector(".skinfigur canvas").getContext("webgl2");
  });
  const gezeichnet = () => s.evaluate(() => window.gezeichnet);
  await s.waitForTimeout(1000);
  pruefe("Skin: ruht, ohne zu zeichnen", (await gezeichnet()) === 0, String(await gezeichnet()));
  const k = await s.locator(".skinfigur").boundingBox();
  const bildpunkte = () => s.locator(".skinfigur").screenshot().then((b) => b.toString("base64"));
  const vorher = await bildpunkte();
  await s.mouse.move(k.x + 200, k.y + 200);
  await s.mouse.down();
  await s.mouse.move(k.x + 320, k.y + 210, { steps: 8 });
  await s.mouse.up();
  await s.waitForTimeout(1500);
  const beimDrehen = await gezeichnet();
  pruefe("Skin: Ziehen dreht", beimDrehen > 3 && (await bildpunkte()) !== vorher, `${beimDrehen} Bilder`);
  await s.waitForTimeout(700);
  pruefe("Skin: danach wieder Ruhe", (await gezeichnet()) === beimDrehen);
  await s.locator(".skinfigur").focus();
  await s.keyboard.press("ArrowRight");
  await s.waitForTimeout(300);
  pruefe("Skin: Pfeiltaste dreht", (await gezeichnet()) > beimDrehen);

  await s.locator(".skinkarte", { hasText: "Alltag" }).click();
  await s.getByRole("button", { name: "Tragen", exact: true }).click();
  await s.getByText("Trägst du gerade").waitFor();
  pruefe("Skin tragen", (await name()) === "Alltag", await name());
  await s.getByRole("button", { name: "Alltag umbenennen" }).click();
  await s.keyboard.type("Sonntag");
  await s.keyboard.press("Enter");
  await s.locator(".skinkopf .riese", { hasText: "Sonntag" }).waitFor();
  pruefe("Skin umbenennen mit der Tastatur", (await s.locator("dialog[open]").count()) === 0);
  await s.getByRole("button", { name: "Sonntag löschen" }).click();
  await s.locator("dialog[open]").getByRole("button", { name: "Löschen", exact: true }).click();
  await s.locator(".skinkarte", { hasText: "Sonntag" }).waitFor({ state: "detached" });
  pruefe("Skin löschen mit Rückfrage", true);

  await s.locator("[data-neu]").click();
  await s.keyboard.type("niemand");
  await s.keyboard.press("Enter");
  await s.locator("dialog[open] [role=alert]").waitFor();
  pruefe("Skin: unbekannter Spieler bleibt im Dialog", (await s.locator("dialog[open] [role=alert]").innerText()).includes("niemand"));
  await s.keyboard.press("Control+a");
  await s.keyboard.type("Krustenkoenig");
  await s.keyboard.press("Enter");
  await s.locator(".skinkopf .riese", { hasText: "Krustenkoenig" }).waitFor();
  pruefe("Skin hinzufügen per Name", true);
  await s.locator("[data-neu]").click();
  await s.locator("dialog[open]").getByRole("button", { name: "Datei" }).click();
  await s.locator("dialog[open]").getByRole("button", { name: "Andere" }).waitFor();
  const datei = await s.locator("dialog[open] input").first().inputValue();
  await s.keyboard.press("Escape");
  pruefe("Skin per Datei wählbar", datei === "mein-skin.png", datei);

  await s.getByRole("searchbox").fill("tann");
  await s.waitForTimeout(200);
  pruefe("Skins durchsuchen", (await s.locator(".skinkarte b").allInnerTexts()).includes("Tannengrün") && (await s.locator(".skinkarte", { hasText: "PvP" }).count()) === 0);
  await s.keyboard.press("Escape");
  await s.getByRole("radio", { name: /Capes/ }).click();
  await s.locator(".skinkarte", { hasText: "Kirschblüte" }).click();
  await s.getByRole("button", { name: "Cape anlegen" }).click();
  await s.getByText("Trägst du gerade").waitFor();
  pruefe("Cape anlegen", (await name()) === "Kirschblüte");
  await s.locator(".skinkarte", { hasText: "Kein Cape" }).click();
  await s.getByRole("button", { name: "Cape ablegen" }).click();
  await s.getByText("Du trägst keins").waitFor();
  pruefe("Cape ablegen", true);

  await s.getByRole("button", { name: "Spielen", exact: true }).click();
  await s.locator(".startknopf").waitFor();
  pruefe("Skin: Grafikkarte wieder frei", await s.evaluate(() => window.grafik.isContextLost()));

  await s.addInitScript(() => {
    const alt = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (art, ...a) {
      return art.startsWith("webgl") ? null : alt.call(this, art, ...a);
    };
  });
  s.removeAllListeners("console");
  await s.reload();
  await s.locator(".skinfigur > img").waitFor();
  await s.locator(".skinkarte-bild img").first().waitFor();
  pruefe("Skin ohne 3D: flaches Bild, auch auf den Karten", true);
  await s.screenshot({ path: `${process.env.SALAMI_BILDER ?? "/tmp"}/skins-ohne-3d.png` });
});

await mit("einstellungen=1", async (s) => {
  const zeile = (n) => s.locator(".ezeile", { has: s.locator("b", { hasText: n }) }).first();
  await s.getByRole("button", { name: "Einstellungen" }).focus();
  await s.keyboard.press("Enter");
  await s.locator(".einstellungen").waitFor();
  pruefe("Einstellungen: Fokus auf dem Bereich", (await fokus(s)) === "Allgemein", await fokus(s));
  await s.keyboard.press("ArrowDown");
  await zeile("Arbeitsspeicher").waitFor();
  pruefe("Einstellungen: Pfeile wechseln den Bereich", (await fokus(s)) === "Spiel und Java", await fokus(s));
  const regler = s.getByRole("slider");
  await regler.focus();
  await s.keyboard.press("ArrowRight");
  await s.locator(".regler b", { hasText: "4,5 GB" }).waitFor();
  pruefe("Einstellungen: Speicher mit der Tastatur", true);

  await s.locator(".eseite input").fill("downloads");
  await zeile("Downloads gleichzeitig").waitFor();
  await zeile("Downloads gleichzeitig").getByRole("button", { name: "Mehr" }).click();
  await zeile("Downloads gleichzeitig").getByText("6", { exact: true }).waitFor();
  pruefe("Einstellungen: Suche findet, Ändern gilt sofort", (await zeile("Arbeitsspeicher").count()) === 0);
  await s.locator(".eseite input").focus();
  await s.keyboard.press("Escape");
  pruefe("Einstellungen: Esc leert erst die Suche", (await s.locator(".einstellungen").count()) === 1);
  await zeile("Arbeitsspeicher").waitFor();

  await s.getByRole("tab", { name: "Allgemein" }).click();
  await zeile("Farbe").getByRole("button", { name: /Was bedeutet/ }).click();
  pruefe("Einstellungen: Erklärung hinter „?“", await s.getByText("Färbt das Band oben").isVisible());
  await s.getByRole("button", { name: "Alle Erklärungen zeigen" }).click();
  pruefe("Einstellungen: alle Erklärungen", (await s.locator(".ezeile-text").count()) === (await s.locator(".ezeile").count()));
  await s.getByRole("button", { name: "Erklärungen ausblenden" }).click();
  await zeile("Logs beim Start").getByRole("switch").click();

  await s.getByRole("tab", { name: "Gemeinsame Ordner" }).click();
  await s.getByRole("button", { name: "Ordner teilen" }).click();
  await s.keyboard.type("Shader für alle");
  await s.getByRole("checkbox", { name: "Shader" }).click();
  await s.getByRole("checkbox", { name: "Survival" }).click();
  await s.getByRole("button", { name: "Speichern" }).click();
  await s.locator(".eliste li", { hasText: "Shader für alle" }).getByText("1 Profil").waitFor();
  pruefe("Gemeinsame Ordner: Satz anlegen", true);
  await s.getByRole("button", { name: "Meine Tasten ändern" }).click();
  await s.locator('.ewahl [data-rollt] [aria-checked="true"]').first().click();
  await s.getByText("Eigene Kopie").waitFor();
  await s.getByRole("button", { name: "Speichern" }).click();
  await s.locator(".eliste li", { hasText: "Meine Tasten" }).getByText("1 Profil").waitFor();
  pruefe("Gemeinsame Ordner: Profil herausnehmen", true);
  await s.getByRole("button", { name: "Meine Tasten löschen" }).click();
  await s.locator("dialog[open]").last().getByRole("button", { name: "Löschen", exact: true }).click();
  await s.locator(".eliste li", { hasText: "Meine Tasten" }).waitFor({ state: "detached" });
  pruefe("Gemeinsame Ordner: Satz löschen", true);

  await s.getByRole("tab", { name: "Daten" }).click();
  await s.getByRole("button", { name: "Skyblock mit Freunden wiederherstellen" }).click();
  await s.locator(".eliste li", { hasText: "Skyblock" }).waitFor({ state: "detached" });
  await s.getByRole("button", { name: "Test endgültig löschen" }).click();
  pruefe("Papierkorb: Rückfrage steht auf Abbrechen", (await fokus(s)) === "Abbrechen", await fokus(s));
  await s.getByRole("button", { name: "Endgültig löschen", exact: true }).click();
  await s.getByText("Der Papierkorb ist leer.").waitFor();
  pruefe("Papierkorb: zurückholen und löschen", true);
  await s.getByRole("checkbox", { name: "Alte Protokolle" }).click();
  await s.getByRole("button", { name: /freigeben/ }).click();
  await s.locator("dialog[open]").last().getByRole("button", { name: /freigeben/ }).click();
  await s.locator(".eliste li", { hasText: "Vorschaubilder" }).waitFor({ state: "detached" });
  pruefe("Aufräumen: Abgewähltes bleibt", (await s.locator(".eliste li", { hasText: "Alte Protokolle" }).count()) === 1);
  await s.getByRole("button", { name: "Jetzt sichern" }).click();
  await s.getByText("Alle 7 zeigen").waitFor();
  pruefe("Sicherung anlegen", true);
  await s.getByRole("button", { name: /^Sicherung vom/ }).first().click();
  await s.locator(".meldung").getByRole("button", { name: "Rückgängig" }).click();
  await s.getByText("Es gilt wieder der Stand von vorher.").waitFor();
  pruefe("Sicherung wiederherstellen und zurücknehmen", true);

  await s.getByRole("tab", { name: "Allgemein" }).focus();
  await s.keyboard.press("Escape");
  await s.locator(".einstellungen").waitFor({ state: "detached" });
  pruefe("Einstellungen: Esc, Fokus zurück", (await fokus(s)) === "Einstellungen", await fokus(s));
  await s.locator('.startknopf[data-zustand="bereit"]').click();
  await s.locator(".logansicht").waitFor({ timeout: 20000 });
  pruefe("Logs öffnen sich beim Start", true);
});

await mit("seite=logs&zustand=laeuft", async (s) => {
  await s.locator(".logzeile").first().waitFor();
  const unten = () => s.locator(".logzeilen").evaluate((r) => r.scrollHeight - r.scrollTop - r.clientHeight < 30);
  const zahl = async () => Number((await s.locator(".logzahl").innerText()).replace(/\D/g, ""));
  const vorher = await zahl();
  await s.waitForTimeout(2600);
  pruefe("Log läuft mit und bleibt am Ende", (await zahl()) > vorher && (await unten()), `${vorher} → ${await zahl()}`);
  await s.locator(".logzeilen").hover();
  await s.mouse.wheel(0, -200);
  await s.getByText("Angehalten").waitFor();
  const stelle = await s.locator(".logzeilen").evaluate((r) => r.scrollTop);
  await s.waitForTimeout(2000);
  pruefe("Log: Hochscrollen hält an", (await s.locator(".logzeilen").evaluate((r) => r.scrollTop)) === stelle);
  await s.getByRole("button", { name: "Ans Ende" }).click();
  pruefe("Log: ans Ende", (await unten()) && (await s.getByText("Live").count()) === 1);
  await s.keyboard.press("Control+f");
  await s.keyboard.type("salami");
  await s.locator(".logzeile[data-ziel] mark").first().waitFor();
  const treffer = () => s.locator(".logtreffer").innerText();
  const erster = await treffer();
  await s.keyboard.press("Enter");
  const zweiter = await treffer();
  await s.keyboard.press("Shift+Enter");
  await s.keyboard.press("Shift+Enter");
  pruefe("Log: Strg+F, Eingabe vor und zurück", erster.startsWith("1 von") && zweiter.startsWith("2 von") && !(await treffer()).startsWith("1 "), `${erster}, ${zweiter}, ${await treffer()}`);
  await s.keyboard.press("Escape");
  await s.locator(".logtreffer").waitFor({ state: "detached" });
  pruefe("Log: Esc leert die Suche", true);
  await s.locator(".logstufen button", { hasText: "Info" }).click();
  await s.locator(".logstufen button", { hasText: "Debug" }).click();
  pruefe("Log: Stufen ausblenden", (await s.locator(".logzeile:is([data-stufe=info], [data-stufe=debug])").count()) === 0 && (await s.locator(".logzahl").innerText()).startsWith("7 von"), await s.locator(".logzahl").innerText());
  await s.getByRole("button", { name: "Hochladen" }).click();
  await s.locator("dialog[open]").getByText("öffentlich auf mclo.gs").waitFor();
  await s.locator("dialog[open]").getByRole("button", { name: "Hochladen" }).click();
  await s.getByText("Der Link ist kopiert.").waitFor();
  pruefe("Log: Hochladen fragt, Link kopiert", (await s.locator("dialog[open]").count()) === 0);
  await s.getByRole("button", { name: "Survival stoppen" }).click();
  await s.locator("dialog[open]").getByRole("button", { name: "Stoppen" }).click();
  await s.getByRole("heading", { name: "Zuletzt beendet" }).waitFor();
  pruefe("Log: Spiel stoppen", true);
  await s.locator(".logliste-wahl", { hasText: "Survival" }).click();
  pruefe("Log: beendetes Spiel läuft nicht mit", (await s.locator(".loglebt").count()) === 0);
  await s.getByRole("button", { name: "Profil PVP öffnen" }).click();
  await s.locator(".logseite").waitFor({ state: "detached" });
  await s.keyboard.press("Alt+ArrowLeft");
  await s.locator(".logseite").waitFor();
  await s.getByRole("button", { name: "Spielen", exact: true }).click();
  await s.getByRole("button", { name: "1 Spiel läuft" }).click();
  await s.getByRole("button", { name: "Log von PVP ansehen" }).click();
  await s.locator(".logansicht").waitFor();
  pruefe("Log: aus der Leiste erreichbar", true);
});

await mit("seite=logs&zustand=laeuft&zeilen=100000", async (s) => {
  const los = Date.now();
  await s.waitForFunction(() => document.querySelector(".logzahl")?.textContent.startsWith("100."), null, { timeout: 90000 });
  pruefe("100.000 Zeilen gelesen", true, `${Date.now() - los} ms`);
  for (const umbruch of [false, true]) {
    if (umbruch) await s.getByRole("button", { name: "Lange Zeilen umbrechen" }).click();
    const m = await s.evaluate(async () => {
      const liste = document.querySelector(".logzeilen");
      const bild = () => new Promise((r) => requestAnimationFrame(r));
      liste.scrollTop = 0;
      await bild();
      await bild();
      const zeiten = [];
      let vorher = await bild();
      let leer = 0;
      for (let i = 0; i < 300; i++) {
        liste.scrollTop += i < 200 ? 160 : 9000;
        const jetzt = await bild();
        zeiten.push(jetzt - vorher);
        vorher = jetzt;
        const r = liste.getBoundingClientRect();
        if (!document.elementFromPoint(r.left + 200, r.top + r.height / 2)?.closest(".logzeile")) leer++;
      }
      zeiten.sort((a, b) => a - b);
      return { mittel: zeiten[150], p95: zeiten[285], max: zeiten[299], leer, zeilen: document.querySelectorAll(".logzeile").length };
    });
    pruefe(`100.000 Zeilen scrollen${umbruch ? ", mit Umbruch" : ""}`, m.p95 < 34 && !m.leer, JSON.stringify(m));
  }
  const start = Date.now();
  await s.getByRole("searchbox").fill("overloaded");
  await s.locator(".logzeile[data-ziel] mark").first().waitFor();
  pruefe("Suche in 100.000 Zeilen", Date.now() - start < 1000, `${Date.now() - start} ms, ${await s.locator(".logtreffer").innerText()}`);
  const lang = await s.evaluate(
    () =>
      new Promise((r) => {
        const dauern = [];
        const b = new PerformanceObserver((l) => l.getEntries().forEach((e) => dauern.push(Math.round(e.duration))));
        b.observe({ type: "longtask" });
        setTimeout(() => (b.disconnect(), r(dauern)), 5000);
      }),
  );
  pruefe("Mitlaufen bei 100.000 Zeilen mit Suche: keine langen Aussetzer", Math.max(0, ...lang) < 120, `Aufgaben über 50 ms: ${JSON.stringify(lang)}`);
});

await mit("seite=mods", async (s) => {
  const suche = s.getByRole("search").getByRole("searchbox");
  await s.locator("[data-name]").first().waitFor();
  await s.locator("[data-name]").first().focus();
  await s.keyboard.press("ArrowDown");
  await s.keyboard.press("ArrowDown");
  const dritter = await s.locator("[data-stelle='2'] [data-name]").innerText();
  pruefe("Mods: Pfeile in der Liste", (await fokus(s)) === dritter, await fokus(s));
  await s.keyboard.press("End");
  await s.waitForTimeout(600);
  const gesamt = await s.locator(".modzeile").count();
  pruefe("Mods: nur Sichtbares im Dokument", gesamt < 40, `${gesamt} Zeilen`);
  for (let i = 0; i < 90; i++) {
    await s.locator(".modliste").evaluate((l) => l.scrollTo(0, l.scrollHeight));
    await s.waitForTimeout(160);
  }
  const letzte = await s.locator(".modzeile").last().getAttribute("aria-posinset");
  pruefe("Mods: über 1.000 beim Rollen geladen", Number(letzte) > 1000, `bis ${letzte}`);
  const stelle = await s.locator(".modliste").evaluate((l) => l.scrollTop);
  await s.locator(".modzeile [data-name]").last().click();
  await s.locator(".moddetail h1").waitFor();
  await s.keyboard.press("Alt+ArrowLeft");
  await s.locator(".modliste").waitFor();
  await s.waitForTimeout(200);
  const wieder = await s.locator(".modliste").evaluate((l) => l.scrollTop);
  pruefe("Mods: zurück an dieselbe Stelle", Math.abs(wieder - stelle) < 200, `${stelle} / ${wieder}`);

  await suche.fill("sodium");
  await s.waitForTimeout(600);
  pruefe("Mods: Suche", (await s.locator("[data-name]").first().innerText()) === "Sodium");
  await s.getByRole("button", { name: "Sodium installieren" }).focus();
  await s.keyboard.press("Enter");
  await s.locator("dialog[open]").waitFor();
  pruefe("Ziel: unpassende Profile gekennzeichnet", (await s.locator(".zielzeile[data-aus] [data-einwand]").count()) > 0);
  await s.keyboard.press("Escape");
  pruefe("Ziel: Esc, Fokus zurück", (await fokus(s)) === "Sodium installieren", await fokus(s));
  await s.keyboard.press("Enter");
  await s.locator(".zielzeile > .knopf").first().click();
  await s.locator(".modladen").first().waitFor();
  await s.locator(".modzeile .modladen").first().click();
  await s.getByRole("button", { name: "Sodium installieren" }).waitFor();
  pruefe("Installieren abbrechen, keine Meldung als Fehler", (await s.locator('.meldung[data-art="fehler"]').count()) === 0);
  await s.getByRole("button", { name: "Sodium installieren" }).click();
  await s.locator(".zielzeile > .knopf").first().click();
  await s.locator('.meldung[data-art="gut"]').waitFor();
  await s.getByRole("button", { name: "Sodium installieren" }).click();
  pruefe("Ziel: danach als installiert erkennbar", (await s.locator(".zielzeile .modda").count()) > 0);
  await s.getByRole("button", { name: "Neues Profil" }).click();
  await s.locator("dialog").getByRole("textbox").fill("Nur zum Testen");
  await s.keyboard.press("Enter");
  await s.locator("dialog[open]").waitFor({ state: "detached" });
  await s.locator(".meldung", { hasText: "Nur zum Testen" }).waitFor();
  pruefe("Neues Profil mit Mod", true);

  await suche.fill("");
  await s.locator("[role=tab]").nth(1).focus();
  await s.keyboard.press("ArrowRight");
  await s.locator("[data-name]", { hasText: "Klare Sicht" }).waitFor();
  pruefe("Mods: Reiter mit Pfeiltasten", (await fokus(s)) === "Ressourcenpakete", await fokus(s));
});

await mit("seite=mods&gemerkt=1&ziel=1", async (s) => {
  await s.locator(".modmerk").click();
  await s.getByRole("button", { name: "Alle installieren" }).click();
  await s.locator("dialog[open]").waitFor();
  pruefe("Merkliste: nennt, was nicht passt", await s.locator(".planwarnung").first().isVisible());
  await s.locator("dialog [data-stufe=haupt]").click();
  await s.locator('.meldung[data-art="gut"]').waitFor();
  const rest = await s.evaluate(() => JSON.parse(localStorage.getItem("salami-merkliste")).map((w) => w.titel).join());
  pruefe("Merkliste: Installiertes ist weg, der Rest bleibt", rest === "Zahnradwelt", rest);
});

await mit("seite=mods&ziel=1&projekt=brotzeit", async (s) => {
  await s.locator(".modkoerper-knoepfe .knopf").click();
  await s.locator("dialog[open]").waitFor();
  const zahl = () => s.locator("dialog [data-stufe=haupt]").innerText();
  const vorher = await zahl();
  await s.locator("dialog").getByRole("checkbox", { name: "Zimmerei" }).click();
  await s.waitForTimeout(400);
  pruefe("Plan: Empfohlenes dazunehmen", (await zahl()) !== vorher, `${vorher} / ${await zahl()}`);
  await s.keyboard.press("Escape");
  await s.locator(".modgalerie li button").first().click();
  await s.locator(".grossansicht").waitFor();
  await s.keyboard.press("ArrowRight");
  pruefe("Galerie: blättern", (await s.locator(".grossansicht [role=status]").innerText()).includes("2"));
  await s.keyboard.press("Space");
  pruefe("Galerie: vergrößern", (await s.locator(".grossansicht-mitte[data-gross]").count()) === 1);
  await s.keyboard.press("Escape");
  pruefe("Galerie: Esc schließt", (await s.locator(".grossansicht").count()) === 0);
  pruefe("Beschreibung: nichts Fremdes läuft", (await s.locator(".fremdtext :is(script, iframe, img)").count()) === 0 && (await s.title()) !== "kaputt");
});

await mit("seite=mods&projekt=dunkelwald", async (s) => {
  await s.locator(".modkoerper-knoepfe .knopf").click();
  await s.locator(".packkopf").waitFor();
  pruefe("Modpack: warnt vor fremden Dateien", await s.locator(".planwarnung").isVisible());
  await s.locator("dialog [data-stufe=haupt]").click();
  await s.locator('.meldung[data-art="gut"]').waitFor({ timeout: 15000 });
  pruefe("Modpack angelegt", true);
});

await mit("seite=mods&mods=fehler", async (s) => {
  for (let i = 0; i < 2; i++) await s.getByRole("button", { name: "Noch einmal" }).click();
  await s.locator("[data-name]").first().waitFor();
  pruefe("Mods: nach Fehler neuer Versuch", true);
});

await mit("seite=profil", async (s) => {
  const zeile = (name) => s.locator(".izeile", { has: s.locator(`[title="${name}"]`) });
  const weg = (wahl) => s.locator(wahl).waitFor({ state: "detached" });
  await zeile("Sodium").waitFor();
  // Kopf
  await s.getByRole("button", { name: "Umbenennen" }).click();
  await s.keyboard.type("PVP mit Mia");
  await s.keyboard.press("Enter");
  await s.getByRole("heading", { level: 1, name: "PVP mit Mia" }).waitFor();
  pruefe("Profil: umbenennen, Fokus zurück", (await fokus(s)) === "Umbenennen", await fokus(s));
  await s.keyboard.press("Enter");
  await s.keyboard.type("Quatsch");
  await s.keyboard.press("Escape");
  pruefe("Profil: Esc nimmt den Namen zurück", await s.getByRole("heading", { level: 1, name: "PVP mit Mia" }).isVisible());
  await s.getByRole("button", { name: "Gruppe", exact: true }).click();
  await s.getByRole("menuitem", { name: "Neue Gruppe" }).click();
  await s.keyboard.type("Turnier");
  await s.keyboard.press("Enter");
  await s.locator(".chip", { hasText: "Turnier" }).waitFor();
  pruefe("Profil: neue Gruppe", true);

  // Inhalte
  await s.getByRole("switch", { name: "Sodium eingeschaltet" }).click();
  await zeile("Sodium").and(s.locator("[data-aus]")).waitFor();
  pruefe("Mod ausschalten", true);
  await zeile("Entity Culling").getByRole("checkbox").click();
  await zeile("Lithium").getByRole("checkbox").click({ modifiers: ["Shift"] });
  pruefe("Mehrfachauswahl mit Umschalt", (await s.locator(".wahlleiste b").innerText()) === "4 ausgewählt", await s.locator(".wahlleiste b").innerText());
  await s.keyboard.press("Escape");
  pruefe("Auswahl: Esc hebt auf", (await s.locator(".wahlleiste").count()) === 0);
  await s.locator(".alle-neu").click();
  await weg(".alle-neu");
  pruefe("Alle aktualisieren", (await s.locator(".izeile-neu").count()) === 0);
  await zeile("Fabric API").locator(".versionsknopf").click();
  await s.locator(".versionsliste").focus();
  for (let i = 0; i < 3; i++) await s.keyboard.press("ArrowDown");
  const wahl = await s.locator(".versionsliste [aria-selected=true] b").innerText();
  await s.locator("dialog [data-stufe=haupt]").click();
  await weg("dialog[open]");
  await zeile("Fabric API").locator(".versionsknopf", { hasText: wahl }).waitFor();
  pruefe("Version wählen und einbauen", true, wahl);
  await zeile("Mod Menu").click({ button: "right" });
  await s.getByRole("menuitem", { name: "Update-Prüfung pausieren" }).click();
  await zeile("Mod Menu").locator(".izeile-pause").waitFor();
  pruefe("Update-Prüfung pausieren", true);
  await zeile("Mod Menu").click({ button: "right" });
  await s.getByRole("menuitem", { name: "Löschen" }).click();
  pruefe("Mod löschen: Fokus auf Abbrechen", (await fokus(s)) === "Abbrechen", await fokus(s));
  await s.locator("dialog [data-stufe=gefahr]").click();
  await weg('.izeile [title="Mod Menu"]');
  await s.locator(".meldung").getByRole("button", { name: "Rückgängig" }).click();
  await zeile("Mod Menu").waitFor();
  pruefe("Mod löschen und zurückholen", true);
  const api = zeile("Fabric API").getByRole("switch");
  await api.click();
  await s.locator("dialog[open]").getByText("Entity Culling").waitFor();
  await s.keyboard.press("Escape");
  await weg("dialog[open]");
  pruefe("Gebrauchte Mod: erst fragen, Fokus zurück am Schalter", (await api.getAttribute("aria-checked")) === "true" && (await fokus(s)).includes("Fabric API"), await fokus(s));
  await zeile("Mod Menu").click({ button: "right" });
  await s.getByRole("menuitem", { name: "Löschen" }).click();
  await s.locator("dialog [data-stufe=gefahr]").click();
  await weg('.izeile [title="Mod Menu"]');
  await s.getByRole("button", { name: "Hinzufügen" }).click();
  await s.getByRole("menuitem", { name: "Dateien vom Computer" }).click();
  await zeile("beispielmod-1.4.0.jar").waitFor();
  pruefe("Datei hinzufügen", true);

  // Reiter, Zurück
  await s.getByRole("tab", { name: /^Mods/ }).focus();
  await s.keyboard.press("ArrowRight");
  pruefe("Reiter: Pfeiltaste", await s.getByRole("tab", { name: /^Ressourcenpakete/, selected: true }).first().isVisible());
  await s.getByRole("tab", { name: "Welten" }).click();
  await s.keyboard.press("Alt+ArrowLeft");
  pruefe("Reiter: Zurück", await s.getByRole("tab", { name: /^Ressourcenpakete/, selected: true }).first().isVisible());

  // Version wechseln
  await s.getByRole("button", { name: "Minecraft-Version ändern" }).click();
  await s.locator(".versionswahl").getByRole("option", { name: "26.1", exact: true }).click();
  await s.getByRole("button", { name: "Weiter" }).click();
  await s.locator(".planliste").waitFor();
  await s.getByRole("button", { name: "Umstellen" }).click();
  await s.locator(".chip", { hasText: "Minecraft 26.1" }).waitFor();
  pruefe("Version wechseln: erst zeigen, dann umstellen", true);

  // Einstellungen
  await s.locator(".pkopf-knoepfe .knopf", { hasText: "Einstellungen" }).click();
  await s.locator("#einst-allgemein:focus").waitFor();
  await s.keyboard.press("ArrowDown");
  await s.keyboard.press("ArrowDown");
  await s.getByRole("switch", { name: /^Eigener Wert/ }).click();
  await s.getByRole("slider").focus();
  await s.keyboard.press("ArrowRight");
  pruefe("Arbeitsspeicher per Taste", (await s.locator(".regler b").innerText()) === "4,5 GB", await s.locator(".regler b").innerText());
  await s.getByRole("button", { name: "Java auf dem Computer suchen" }).click();
  await s.getByRole("button", { name: "Nehmen" }).nth(1).click();
  await s.locator(".gutzeile").waitFor();
  pruefe("Java übernehmen", (await s.locator(".gutzeile").innerText()).includes("21"));
  await s.keyboard.press("Escape");
  pruefe("Einstellungen: Esc", (await s.locator("dialog[open]").count()) === 0);

  // Löschen führt zur Liste
  await s.locator(".pkopf-knoepfe > .symbolknopf").click();
  await s.getByRole("menuitem", { name: "Löschen" }).click();
  await s.locator("dialog [data-stufe=gefahr]").click();
  await s.locator(".profilzeile").first().waitFor();
  pruefe("Profil löschen führt zur Liste", (await s.locator(".profilzeile", { hasText: "PVP mit Mia" }).count()) === 0);
  await s.locator(".profilzeile", { hasText: "Cozy Modpack" }).click();
  await s.getByRole("heading", { level: 1, name: "Cozy Modpack" }).waitFor();
  pruefe("Klick in der Liste öffnet das Profil", true);
});

await mit("seite=profil&reiter=welten", async (s) => {
  const zeile = (text) => s.locator(".wzeile", { hasText: text });
  await zeile("Wurstinsel").locator('.ping[data-stufe="3"]').waitFor();
  await zeile("Weit weg").locator('.ping[data-stufe="1"]').waitFor();
  pruefe("Server: Spieler und Ping-Stufen", (await zeile("Wurstinsel").innerText()).includes("1.843"), await zeile("Wurstinsel").innerText());
  await zeile("Unsere Insel").getByRole("button", { name: /^Mehr/ }).click();
  await s.getByRole("menuitem", { name: "Kopieren" }).click();
  await s.keyboard.type("Insel 2");
  await s.keyboard.press("Enter");
  await zeile("Insel 2").waitFor();
  pruefe("Welt kopieren", true);
  await zeile("Insel 2").click({ button: "right" });
  await s.getByRole("menuitem", { name: "Löschen" }).click();
  await s.locator("dialog [data-stufe=gefahr]").click();
  await zeile("Insel 2").waitFor({ state: "detached" });
  pruefe("Welt löschen", true);
  await s.getByRole("button", { name: "Hinzufügen" }).click();
  await s.getByRole("menuitem", { name: "Server eintragen" }).click();
  await s.keyboard.type("kein server");
  await s.keyboard.press("Enter");
  await s.locator("dialog .fehlerkasten").waitFor();
  await s.getByLabel("Adresse").fill("neu.beispiel.de");
  await s.keyboard.press("Enter");
  await zeile("neu.beispiel.de").waitFor();
  pruefe("Server eintragen, Fehler bleibt im Dialog", true);
  // Der versteckte Eintrag dazwischen darf die Reihenfolge nicht stören.
  await zeile("Wurstinsel").click({ button: "right" });
  await s.getByRole("menuitem", { name: "Nach oben" }).click();
  await s.waitForTimeout(200);
  const namen = await s.locator("section[aria-label=Server] .izeile-name b").allInnerTexts();
  pruefe("Server verschieben", namen[0] === "Wurstinsel" && namen[1] === "Schulserver", namen.join(", "));
  await zeile("Baustelle").getByRole("button", { name: /spielen$/ }).click();
  await s.locator('.startknopf[data-zustand="startet"]').waitFor();
  pruefe("Welt starten", true);
});

await mit("seite=profil&reiter=screenshots", async (s) => {
  const zaehler = () => s.locator(".bildschau-kopf [role=status]").innerText();
  await s.locator(".bildkachel > button").first().click();
  await s.keyboard.press("ArrowRight");
  await s.keyboard.press("ArrowRight");
  pruefe("Großansicht: Pfeiltasten", (await zaehler()) === "3 von 23", await zaehler());
  await s.keyboard.press("Space");
  pruefe("Großansicht: Leertaste", (await s.locator(".bildschau-mitte[data-nah]").count()) === 1);
  await s.keyboard.press("Space");
  await s.keyboard.press("Delete");
  await s.locator("dialog [data-stufe=gefahr]").click();
  await s.locator(".bildschau-kopf", { hasText: "von 22" }).waitFor();
  pruefe("Großansicht: löschen, weiter mit dem nächsten", (await zaehler()) === "3 von 22", await zaehler());
  await s.keyboard.press("Escape");
  pruefe("Großansicht: Esc schließt", (await s.locator(".bildschau").count()) === 0);
  await s.locator(".bildkachel").first().hover();
  await s.locator(".bildkachel .haken").first().click();
  await s.keyboard.press("Control+a");
  await s.locator(".wahlleiste [data-stufe=gefahr]").click();
  await s.locator("dialog [data-stufe=gefahr]").click();
  await s.getByRole("heading", { name: "Noch keine Screenshots" }).waitFor();
  pruefe("Alle Screenshots löschen", true);
});

await mit("seite=profil&inhalt=fehler", async (s) => {
  await s.getByRole("button", { name: "Noch einmal versuchen" }).click();
  await s.locator(".izeile").first().waitFor();
  pruefe("Inhalte: nach Fehler neuer Versuch", (await s.locator(".izeile").count()) > 0);
});

await mit("seite=profil&menge=1000", async (s) => {
  await s.locator(".izeile").first().waitFor();
  await s.waitForTimeout(1500);
  const m = await s.evaluate(async () => {
    const liste = document.querySelector(".profilliste");
    const bild = () => new Promise((r) => requestAnimationFrame(r));
    const zeiten = [];
    let vorher = performance.now();
    for (let i = 0; i < 300; i++) {
      liste.scrollTop += 180;
      await bild();
      const jetzt = performance.now();
      zeiten.push(jetzt - vorher);
      vorher = jetzt;
    }
    zeiten.sort((a, b) => a - b);
    return { mittel: zeiten[150], p95: zeiten[285], max: zeiten[299], zeilen: document.querySelectorAll(".izeile").length, gesamt: liste.scrollHeight };
  });
  pruefe("1.000 Mods: rollen", m.p95 < 40 && m.zeilen < 40 && m.gesamt > 60_000, JSON.stringify(m));
  await s.getByRole("searchbox").fill("mod 777");
  await s.locator('.izeile [title="Mod 777"]').waitFor();
  pruefe("1.000 Mods: suchen, auch nach Dateinamen", (await s.locator(".izeile").count()) === 2);
});

await mit("zustand=absturz&grund=mod", async (s) => {
  const dialog = s.locator("dialog[open]");
  await dialog.waitFor();
  await dialog.getByText("Vielleicht liegt es an").waitFor();
  pruefe("Absturz: Verdacht oben, Bericht zugeklappt", !(await dialog.locator("details").evaluate((d) => d.open)));
  await s.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await s.locator(".absturzhinweis").getByRole("button", { name: "Grund ansehen" }).click();
  await dialog.getByRole("button", { name: "Log ansehen" }).click();
  await s.locator(".logseite, .logzeilen").first().waitFor();
  await s.waitForTimeout(400);
  pruefe("Absturz: Log steht auf einem Fehler", (await s.locator(".logzeilen [data-stufe=fehler]").count()) > 0);
  await s.getByRole("button", { name: "Spielen", exact: true }).click();
  await s.getByRole("button", { name: "Hinweis ausblenden" }).click();
  pruefe("Absturzhinweis wegklicken", (await s.locator(".absturzhinweis").count()) === 0);
});

const umzug = (s, name) => s.locator("dialog[open]").getByRole("checkbox", { name });
await mit("seite=profile&ablauf=neu", async (s) => {
  const dialog = s.locator("dialog[open]");
  await s.getByRole("button", { name: "Erstellen" }).focus();
  await s.keyboard.press("Enter");
  await dialog.waitFor();
  pruefe("Neues Profil: Fokus auf „Eigenes Profil“", (await fokus(s)).startsWith("Eigenes Profil"), await fokus(s));
  await s.keyboard.press("Enter");
  await s.locator(".neuform").waitFor();
  pruefe("Eigenes Profil: Fokus im Namen", await s.evaluate(() => document.activeElement?.tagName === "INPUT"));
  await s.getByRole("option", { name: /^26\.4/ }).waitFor();
  await s.keyboard.press("Enter");
  await dialog.getByRole("alert").waitFor();
  pruefe("Eigenes Profil: ohne Namen geht es nicht weiter", (await dialog.count()) === 1);
  await s.keyboard.type("Mit allem");
  await s.getByRole("option", { name: "26.3", exact: true }).click();
  await dialog.getByRole("button", { name: "Mehr Einstellungen" }).click();
  await dialog.getByRole("button", { name: /^Loader-Version/ }).click();
  await s.getByRole("menu").getByText("0.18.3").click();
  await dialog.getByRole("radio", { name: "Vanilla" }).click();
  pruefe("Salami-Paket ohne Fabric gesperrt und erklärt", (await dialog.getByRole("switch", { name: "Salami-Paket" }).isDisabled()) && (await dialog.getByText("Gibt es nur mit dem Loader Fabric.").count()) === 1);
  await dialog.getByRole("radio", { name: "Fabric" }).click();
  pruefe("Gemeinsamer Ordner braucht eine Gruppe", await dialog.getByRole("switch", { name: "Gemeinsamer Ordner" }).isDisabled());
  await dialog.getByRole("button", { name: /^Gruppe/ }).click();
  await s.getByRole("menu").getByText("Neue Gruppe").click();
  await dialog.getByRole("textbox", { name: "Neue Gruppe" }).fill("Freunde");
  await dialog.getByRole("switch", { name: "Gemeinsamer Ordner" }).click();
  await dialog.getByRole("button", { name: "Bild als Symbol wählen" }).click();
  await dialog.getByText("Symbol: bild.png").waitFor();
  await dialog.getByRole("button", { name: "Profil erstellen" }).click();
  await s.locator(".profilband h1", { hasText: "Mit allem" }).waitFor();
  const p = await s.evaluate(async () => (await window.befehle.profile_liste()).profile.find((x) => x.name === "Mit allem"));
  pruefe("Eigenes Profil: Gruppe, Loader-Version und Bild kommen an", p.group === "Freunde" && p.loader_version === "0.18.3" && p.banner !== null, `${p.group} ${p.loader_version}`);

  await s.getByRole("button", { name: "Erstellen" }).click();
  await s.getByRole("button", { name: /^Aus einem Modpack/ }).click();
  await s.locator(".modsuche").waitFor();
  pruefe("Weg Modpack führt zur Suche nach Modpacks", (await s.getByRole("tab", { name: "Modpacks" }).getAttribute("aria-selected")) === "true" && (await dialog.count()) === 0);

  await s.getByRole("button", { name: "Profile", exact: true }).click();
  await s.getByRole("button", { name: "Erstellen" }).click();
  await s.getByRole("button", { name: /^Aus einer Datei/ }).click();
  await s.locator(".packkopf").waitFor();
  await s.evaluate(() => window.ablage("abgelegt", ["zweites.mrpack"]));
  await s.getByText("Es läuft schon ein Import.").waitFor();
  pruefe("Zweites Pack bekommt einen Hinweis", (await s.locator(".packkopf").count()) === 1);
  await s.keyboard.press("Escape");
  await s.locator(".packkopf").waitFor({ state: "detached" });
  pruefe("Esc schließt nur die Vorschau", (await s.locator(".wege").count()) === 1);
  await s.getByRole("button", { name: /^Aus einer Datei/ }).click();
  await s.getByRole("button", { name: "Profil anlegen" }).click();
  await s.locator("[data-name]", { hasText: "Frische Brise" }).first().waitFor();
  await dialog.first().waitFor({ state: "detached" });
  pruefe("Pack aus Datei angelegt, alles zu", true);
});

await mit("seite=profile&ablauf=umzug", async (s) => {
  const dialog = s.locator("dialog[open]");
  await s.getByRole("button", { name: "Erstellen" }).click();
  await s.getByRole("button", { name: /^Aus einem anderen Launcher/ }).click();
  await umzug(s, "Survival mit Freunden").focus();
  await s.keyboard.press("Space");
  for (const n of ["Magie und Drachen", "Cozy Garten", "Altes Pack"]) await umzug(s, n).click();
  await dialog.getByRole("button", { name: "4 Profile ansehen" }).click();
  await dialog.getByText("läuft gerade im anderen Launcher").waitFor();
  await dialog.getByText("Bei „Altes Pack“ fehlt").waitFor();
  pruefe("Umzug: ohne Version gesperrt", await dialog.getByRole("button", { name: "3 Profile übernehmen" }).isDisabled());
  await dialog.getByRole("button", { name: /^Minecraft-Version/ }).click();
  await s.getByRole("menu").getByText("1.21.11", { exact: true }).click();
  await dialog.getByRole("button", { name: /^Loader/ }).click();
  await s.getByRole("menu").getByText("Fabric", { exact: true }).click();
  await dialog.getByRole("button", { name: "Noch einmal prüfen" }).click();
  await dialog.getByRole("button", { name: "4 Profile übernehmen" }).click();
  await s.evaluate(() => window.ablage("abgelegt", ["zweites.mrpack"]));
  await s.getByText("Es läuft schon ein Import.").waitFor();
  pruefe("Umzug: währenddessen kein zweiter Import", true);
  await dialog.getByText("3 von 4 Profilen übernommen.").waitFor();
  pruefe("Umzug: ein Fehler hält die anderen nicht auf", (await dialog.innerText()).includes("kein Platz"));
  await dialog.getByRole("button", { name: "Fehlende noch einmal" }).click();
  await dialog.waitFor({ state: "detached" });
  const da = await s.locator("[data-name]").allInnerTexts();
  pruefe("Umzug: alle vier sind da", ["Survival mit Freunden", "Magie und Drachen", "Cozy Garten", "Altes Pack"].every((n) => da.some((x) => x.includes(n))));
  await s.getByRole("button", { name: "Erstellen" }).click();
  await s.getByRole("button", { name: /^Aus einem anderen Launcher/ }).click();
  await umzug(s, "Redstone Testwelt").click();
  await umzug(s, "Technik ohne Ende: die lange Fassung mit allen Addons").click();
  await dialog.getByRole("button", { name: "2 Profile ansehen" }).click();
  await dialog.getByRole("button", { name: "2 Profile übernehmen" }).click();
  await dialog.getByText("Dateien werden kopiert").waitFor();
  await dialog.getByRole("button", { name: "Abbrechen", exact: true }).click();
  await s.getByRole("button", { name: "Ja, abbrechen" }).click();
  await dialog.getByText("0 von 2 Profilen übernommen.").waitFor();
  pruefe("Umzug: Abbrechen stoppt auch die übrigen", (await dialog.getByText("nicht übernommen").count()) === 2);
});

await mit("seite=profile&ablauf=export", async (s) => {
  const dialog = s.locator("dialog[open]");
  await s.locator(".profilzeile").nth(1).click({ button: "right" });
  await s.getByRole("menuitem", { name: "Exportieren" }).click();
  await dialog.getByText("bis zu").waitFor();
  pruefe("Export: Welten sind erst aus", (await dialog.getByRole("checkbox", { name: "saves" }).getAttribute("aria-checked")) === "false");
  await dialog.getByRole("button", { name: "saves aufklappen" }).focus();
  await s.keyboard.press("Enter");
  await dialog.getByRole("checkbox", { name: "hardcore-3" }).focus();
  await s.keyboard.press("Space");
  pruefe("Export: Ordner halb gewählt, Warnung da", (await dialog.getByRole("checkbox", { name: "saves" }).getAttribute("aria-checked")) === "mixed" && (await dialog.getByText("Persönliches geht mit").count()) === 1);
  await dialog.getByRole("textbox", { name: "Name des Packs" }).fill("Umbenannt");
  await dialog.getByRole("button", { name: "Speichern unter" }).click();
  await s.getByText("Exportiert als Umbenannt.salamipack").waitFor();
  const raus = await s.evaluate(() => window.exportiert);
  pruefe("Export: genau die Auswahl", raus.includes("saves/hardcore-3") && !raus.includes("saves") && raus.includes("config") && !raus.includes("logs"), raus.join(" "));
});

await mit("seite=profil&ablauf=ablage", async (s) => {
  const ablage = (art, ...namen) => s.evaluate(([a, n]) => window.ablage(a, n), [art, namen]);
  await s.locator(".izeile").first().waitFor();
  await ablage("darueber", "neu.jar");
  pruefe("Ablegen: Überdeckung nennt, was geht", (await s.locator(".fall").innerText()).includes("Welten"));
  await ablage("weg");
  pruefe("Ablegen: weggezogen, Überdeckung weg", (await s.locator(".fall").count()) === 0);
  await ablage("abgelegt", "neu.jar", "Welt vom Server", "notiz.txt");
  await s.getByText("2 Dateien hinzugefügt.").waitFor();
  await s.locator(".izeile", { hasText: "neu.jar" }).waitFor();
  pruefe("Ablegen: Mod und Weltordner eingebaut, Fremdes gemeldet", (await s.getByText("Mit „notiz.txt“ kann der Launcher").count()) === 1);
  await s.getByRole("button", { name: "Profile", exact: true }).click();
  await s.locator(".profilzeile").first().waitFor();
  await ablage("abgelegt", "neu.jar");
  await s.getByText("Das gehört in ein Profil.").waitFor();
  pruefe("Ablegen: auf „Profile“ gibt es einen Hinweis", true);
  await ablage("abgelegt", "a.mrpack", "b.mrpack");
  await s.locator(".packkopf").waitFor();
  pruefe("Ablegen: erstes Pack offen, das zweite gemeldet", (await s.getByText("Nur ein Modpack auf einmal").count()) === 1);
  await ablage("abgelegt", "neu.jar");
  await s.getByText("Schließ zuerst das offene Fenster.").waitFor();
  pruefe("Ablegen: über einem Dialog nur Packs", true);
});

await mit("von=paket", async (s) => {
  await s.locator(".packkopf").waitFor();
  pruefe("Doppelklick auf .salamipack öffnet die Vorschau", (await s.locator(".packkopf").innerText()).includes("Frische Brise"));
});

await browser.close();
console.log(schlecht ? `${schlecht} schlecht` : "alles gut");
process.exitCode = schlecht ? 1 : 0;
