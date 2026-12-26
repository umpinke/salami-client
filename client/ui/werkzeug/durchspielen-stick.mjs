// Spielt den USB-Stick mit Maus und Tastatur durch. Vite muss laufen (Port 1440 oder `SALAMI_PORT`).
import { oeffnen, ohneNeuladen, PORT } from "./browser.mjs";

const browser = await oeffnen();
let schlecht = 0;
const pruefe = (name, gut, mehr = "") => {
  if (!gut) schlecht++;
  console.log(`${gut ? "gut     " : "SCHLECHT"} ${name} ${gut ? "" : mehr}`);
};
const da = async (name, ort) => {
  await ort.first().waitFor();
  pruefe(name, true);
};
async function mit(frage, tun) {
  const s = await browser.newPage({ viewport: { width: 1280, height: 760 }, locale: "de-DE" });
  s.setDefaultTimeout(30_000);
  await ohneNeuladen(s);
  s.on("pageerror", (e) => pruefe(`${frage}: Seitenfehler`, false, e.message));
  s.on("console", (m) => m.type() === "error" && pruefe(`${frage}: Konsole`, false, m.text().slice(0, 300)));
  try {
    await s.goto(`http://127.0.0.1:${PORT}/?${frage}`);
    await tun(s);
  } catch (e) {
    pruefe(`${frage}: Ablauf`, false, e.message.split("\n").slice(0, 4).join(" "));
  }
  await s.close();
}
const knopf = (wo, name) => wo.getByRole("button", { name, exact: true });
const dialog = (s) => s.locator("dialog[open]").last();
const einstellungen = async (s) => {
  await knopf(s.locator(".leiste"), "Einstellungen").click();
  await s.locator("#e-erweitert").click();
};
const einrichten = async (s) => {
  await einstellungen(s);
  await knopf(s, "Stick einrichten").click();
  await s.locator(".sticksumme").waitFor();
};
const rufe = (s) => s.evaluate(() => window.stickrufe);

await mit("stick=gesperrt", async (s) => {
  const feld = s.getByLabel("Passwort", { exact: true });
  await feld.waitFor();
  pruefe("Gesperrt: Feld hat den Fokus", await feld.evaluate((f) => f === document.activeElement));
  pruefe("Gesperrt: keine Leiste, keine Seiten", (await s.getByText("Quests").count()) === 0);
  await s.keyboard.type("falsches!");
  await s.keyboard.press("Enter");
  await da("Falsches Passwort wird gesagt", s.getByText("Das Passwort stimmt nicht. Versuche es noch einmal."));
  await s.keyboard.type("salami123");
  pruefe("Weitertippen ersetzt das falsche", (await feld.inputValue()) === "salami123", await feld.inputValue());
  await s.keyboard.press("Enter");
  await da("Entsperrt: Startseite", s.locator(".leiste").getByText("Quests"));
  await einstellungen(s);
  await da("Vom Stick: Einstellungen nennen den Ordner", s.getByText("E:\\Salami Client"));
  pruefe("Vom Stick: kein Einrichten", (await knopf(s, "Stick einrichten").count()) === 0);
});

await mit("stick=gesperrt&vergessen", async (s) => {
  await knopf(s, "Passwort vergessen?").click();
  await knopf(s, "Ohne Konten weitermachen").click();
  await da("Vergessen: geht ohne Konten weiter", s.locator(".leiste").getByText("Quests"));
});

await mit("stick=ohne&zustand=abgemeldet", async (s) => {
  await knopf(s, "Mit Microsoft anmelden").click();
  await da("Anmelden ohne Stick-Passwort fragt erst danach", dialog(s).getByRole("heading", { name: "Passwort festlegen" }));
  pruefe("Erstes Feld hat den Fokus", await dialog(s).getByLabel("Neues Passwort", { exact: true }).evaluate((f) => f === document.activeElement));
  await s.keyboard.type("kurz");
  await s.keyboard.press("Enter");
  await da("Zu kurz", dialog(s).locator(".feld-fehler", { hasText: "Das ist noch zu kurz." }));
  pruefe("„Mindestens 8 Zeichen“ steht einmal da", (await dialog(s).getByText(/Mindestens 8 Zeichen/).count()) === 1);
  await dialog(s).getByLabel("Neues Passwort", { exact: true }).fill("geheim1234");
  await dialog(s).getByLabel("Neues Passwort wiederholen").fill("geheim12345");
  await s.keyboard.press("Enter");
  await da("Ungleich", dialog(s).getByText("Die beiden Passwörter sind verschieden."));
  await dialog(s).getByLabel("Neues Passwort wiederholen").fill("geheim1234");
  await s.keyboard.press("Enter");
  await s.locator("dialog[open]").waitFor({ state: "detached" });
  await da("Danach läuft die Anmeldung von selbst weiter", s.locator(".schritte, .anmeldestand, .leiste :text('Quests')"));
});

await mit("stick=offen", async (s) => {
  await einstellungen(s);
  await knopf(s, "Passwort ändern").click();
  const d = dialog(s);
  await d.getByLabel("Bisheriges Passwort").fill("falsch123");
  await d.getByLabel("Neues Passwort", { exact: true }).fill("nochbesser1");
  await d.getByLabel("Neues Passwort wiederholen").fill("nochbesser1");
  await s.keyboard.press("Enter");
  await da("Ändern: bisheriges falsch", d.getByText("Das Passwort stimmt nicht."));
  await d.getByLabel("Bisheriges Passwort").fill("salami123");
  await s.keyboard.press("Enter");
  await da("Ändern klappt", s.getByText("Das neue Passwort gilt."));
  await knopf(s, "Sicher beenden").click();
  await knopf(dialog(s), "Abbrechen").click();
  pruefe("Beenden abgelehnt: nichts passiert", (await rufe(s)).length === 0);
  await knopf(s, "Sicher beenden").click();
  await knopf(dialog(s), "Beenden").click();
  await s.waitForFunction(() => window.stickrufe.length === 1);
  pruefe("Sicher beenden", true);
});

await mit("erstellen", async (s) => {
  await einrichten(s);
  const d = dialog(s);
  const wahl = d.getByRole("radio", { checked: true });
  pruefe("Erster beschreibbarer Stick ist gewählt", /INTENSO/.test(await wahl.textContent()));
  pruefe("Schreibgeschützter nicht wählbar", await d.getByRole("radio", { name: /KAMERA/ }).isDisabled());
  await wahl.focus();
  await s.keyboard.press("ArrowDown");
  pruefe("Pfeil wählt den nächsten", /SALAMI/.test(await wahl.textContent()));
  pruefe("Vorhandener: Knopf heißt anders", await knopf(d, "Stick aktualisieren").isVisible());
  pruefe("Vorhandener: seine Profile stehen fest", (await d.getByText("schon auf dem Stick").count()) === 2);
  await s.keyboard.press("ArrowDown");
  pruefe("Pfeil überspringt den gesperrten", /INTENSO/.test(await wahl.textContent()));

  pruefe("Zusammenfassung nennt fehlende Konten", /Kein Konto/.test(await d.locator(".dialog-fuss .stickfehlt").innerText()));
  await knopf(d, "Keine").first().click();
  await d.getByRole("checkbox", { name: "PVP" }).focus();
  await s.keyboard.press("Space");
  await d.getByRole("checkbox", { name: "SalamiFan" }).click();
  pruefe("Mit Konto verschwindet der Hinweis dazu", (await d.locator(".dialog-fuss", { hasText: "Kein Konto" }).count()) === 0);
  await knopf(d, "Stick erstellen").click();
  await da("Konto ohne Passwort geht nicht", d.getByText("Das ist noch zu kurz.", { exact: true }));
  await s.waitForTimeout(100);
  pruefe("und das Feld hat den Fokus", await d.getByLabel("Passwort für den Stick").evaluate((f) => f === document.activeElement));
  pruefe("und nichts wurde gerufen", (await rufe(s)).length === 0);
  await s.keyboard.type("geheim1234");
  await d.getByLabel("Passwort wiederholen").fill("geheim1234");
  await d.getByRole("switch", { name: /Minecraft, Java/ }).click();
  await knopf(d, "Stick erstellen").click();
  await da("Fortschritt: kopiert", d.getByText("Kopiert auf den Stick"));
  await da("Fortschritt: prüft", d.getByText("Prüft, ob alles angekommen ist"));
  await da("Fertig", d.getByRole("heading", { name: "Dein Stick ist fertig" }));
  const w = (await rufe(s))[0];
  pruefe("Wunsch stimmt", w.laufwerk === "/media/INTENSO" && w.profile.length === 1 && w.konten.length === 1 && w.passwort === "geheim1234" && w.spieldateien === false, JSON.stringify(w));
  await s.keyboard.press("Enter");
  await d.getByRole("heading", { name: "Dein Stick ist fertig" }).waitFor({ state: "detached" });
  pruefe("Enter schließt", true);
});

await mit("fertig ohne konto", async (s) => {
  await einrichten(s);
  await knopf(dialog(s), "Stick erstellen").click();
  await s.locator(".stickfertig").waitFor();
  pruefe("Fertig-Seite nennt dasselbe noch einmal", /Kein Konto/.test(await dialog(s).locator(".stickfehlt").innerText()));
});

await mit("vorhanden", async (s) => {
  await einrichten(s);
  const d = dialog(s);
  await d.getByRole("radio", { name: /SALAMI/ }).click();
  await d.getByRole("checkbox", { name: "SalamiFan" }).click();
  await d.getByLabel("Passwort dieses Sticks").fill("falsch123");
  await knopf(d, "Stick aktualisieren").click();
  await da("Vorhandener: falsches Passwort", d.getByText("Das Passwort stimmt nicht."));
  await d.getByLabel("Passwort dieses Sticks").fill("salami123");
  await knopf(d, "Stick aktualisieren").click();
  await da("Vorhandener ist aktuell", d.getByRole("heading", { name: "Dein Stick ist aktuell" }));
  const w = (await rufe(s))[1].profile;
  pruefe("Schon vorhandene Profile fehlen im Wunsch", w.length === 5, w.length);
});

await mit("stick=steht", async (s) => {
  await einrichten(s);
  await knopf(dialog(s), "Stick erstellen").click();
  await dialog(s).getByText("Kopiert auf den Stick").waitFor();
  await s.keyboard.press("Escape");
  await da("Esc fragt erst nach", dialog(s).getByRole("heading", { name: "Wirklich abbrechen?" }));
  await knopf(dialog(s), "Weitermachen").click();
  await da("Weitermachen: Kopieren läuft weiter", dialog(s).getByText("Kopiert auf den Stick"));
  await s.keyboard.press("Escape");
  await knopf(dialog(s), "Ja, abbrechen").click();
  await da("Ja bricht ab", s.getByText("Abgebrochen. Am Stick hat sich nichts geändert."));
  await da("und führt zurück zur Auswahl", knopf(dialog(s), "Stick erstellen"));
});

for (const [art, text] of [["weg", "Der Stick ist nicht mehr da."], ["defekt", "Der Stick hat nicht richtig gespeichert."]]) {
  await mit(`stick=${art}`, async (s) => {
    await einrichten(s);
    await knopf(dialog(s), "Stick erstellen").click();
    const f = dialog(s).getByText(text);
    await f.waitFor();
    await s.waitForTimeout(200);
    const r = await f.boundingBox();
    pruefe(`${art}: Fehler ist im Bild`, r.y > 60 && r.y < 640, JSON.stringify(r));
  });
}
await mit("stick=voll", async (s) => {
  await einrichten(s);
  pruefe("Voll: Knopf gesperrt", await knopf(dialog(s), "Stick erstellen").isDisabled());
});
await mit("stick=kein", async (s) => {
  await einrichten(s);
  await da("Kein Stick", dialog(s).getByText("Kein Stick gefunden"));
});
await mit("stick=flatpak", async (s) => {
  await einstellungen(s);
  await da("Flatpak: sagt, warum nicht", s.getByText(/Aus der Flatpak-Fassung heraus/));
});
await mit("stick=verloren", async (s) => {
  await da("Abgezogen: Fehlerseite", s.getByText("Der Stick ist nicht mehr da."));
  await knopf(s, "Noch einmal versuchen").click();
  await s.getByText("Der Stick ist nicht mehr da.").waitFor({ state: "detached" });
  pruefe("Wieder eingesteckt: geht weiter", true);
});
await mit("stick=schutz", (s) => da("Schreibschutz: Fehlerseite", s.getByText("Der Stick ist schreibgeschützt.")));

await browser.close();
console.log(schlecht ? `${schlecht} schlecht` : "alles gut");
process.exit(schlecht ? 1 : 0);
