// Spielt die Clips mit Maus und Tastatur durch. Vite muss laufen (Port 1440 oder `SALAMI_PORT`).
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
const muster = process.argv[2] ?? "";
async function mit(frage, tun) {
  if (!frage.includes(muster)) return;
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
const reiter = (s) => s.locator(".reiter button", { hasText: "Clips" });
const dialog = (s) => s.locator("dialog[open]").last();
const karten = (s) => s.locator(".clipkarte");
const einst = (s) => s.evaluate(() => window.befehle.clips_einstellungen());
const bereich = async (s) => {
  await knopf(s.locator(".leiste"), "Einstellungen").click();
  await s.locator("#e-clips").click();
};

await mit("seite=spielen", async (s) => {
  await knopf(s.locator(".leiste"), "Einstellungen").click();
  await s.locator("#e-allgemein").waitFor();
  pruefe("ohne Aufnahme kein Reiter und kein Bereich", (await reiter(s).count()) === 0 && (await s.locator("#e-clips").count()) === 0);
});

await mit("seite=spielen&clips=aus", async (s) => {
  await s.locator(".startknopf").first().waitFor();
  pruefe("ausgeschaltet kein Reiter", (await reiter(s).count()) === 0);
  await bereich(s);
  const schalter = s.getByRole("switch", { name: "Clips aufnehmen" });
  pruefe("ab Werk aus, Mikrofon aus", (await schalter.getAttribute("aria-checked")) === "false" && (await s.getByRole("switch", { name: "Mikrofon" }).getAttribute("aria-checked")) === "false");
  await schalter.click();
  await da("nach dem Einschalten erscheint der Reiter", reiter(s));
  await knopf(s, "Clips ansehen").click();
  await da("leere Seite nennt die Taste", s.getByText("drücke F8"));
});

await mit("seite=clips&clips=aus", async (s) => {
  await knopf(s, "Clips einschalten").click();
  await da("Einschalten auf der Seite", s.getByText("Aufnahmebereit"));
});

await mit("seite=clips&clips=an", async (s) => {
  await karten(s).first().waitFor();
  pruefe("sieben Clips, der neueste groß", (await karten(s).count()) === 7 && (await s.locator(".clipbuehne .clipkarte").count()) === 1);
  await s.getByRole("searchbox", { name: "Clip suchen …" }).fill("elytra");
  await s.waitForFunction(() => document.querySelectorAll(".clipkarte").length === 1);
  await s.getByRole("searchbox", { name: "Clip suchen …" }).fill("gibtesnicht");
  await da("keine Treffer", s.getByText("Kein Clip gefunden"));
  await knopf(s, "Alle zeigen").click();
  await knopf(s, "Nur Favoriten").click();
  await s.waitForFunction(() => document.querySelectorAll(".clipkarte").length === 1);
  pruefe("Favoriten", (await s.locator(".clipangaben b").textContent()) === "Clutch im Bedwars");
  await knopf(s, "Nur Favoriten").click();
  await s.getByRole("button", { name: /^Sortieren/ }).click();
  await s.getByRole("menuitemradio", { name: "Größte" }).click();
  pruefe("nach Größe", ["Galaxie-Base", "Clip vom Di., 08-16"].includes(await s.locator(".clipangaben b").first().textContent()));
  await s.getByRole("button", { name: /^Sortieren/ }).click();
  await s.getByRole("menuitemradio", { name: "Neueste" }).click();

  await karten(s).nth(1).click({ button: "right" });
  await s.getByRole("menuitem", { name: "Umbenennen" }).click();
  pruefe("Name ist gleich markiert", (await s.evaluate(() => getSelection().toString() || document.activeElement.value.slice(document.activeElement.selectionStart, document.activeElement.selectionEnd))) === "Elytra-Flug");
  await s.keyboard.type("a/b");
  await s.keyboard.press("Enter");
  await da("verbotene Zeichen werden erklärt", dialog(s).getByText("Dieser Name geht nicht."));
  await dialog(s).getByRole("textbox").fill("Langer Flug");
  await s.keyboard.press("Enter");
  await da("umbenannt", s.locator(".clipangaben b", { hasText: "Langer Flug" }));

  await s.locator(".clipknopf[data-seite=links]").nth(1).click();
  await s.waitForFunction(() => document.querySelectorAll('.clipknopf[aria-pressed="true"]').length === 2);
  pruefe("Stern gesetzt", true);

  await karten(s).nth(1).click({ button: "right" });
  await s.getByRole("menuitem", { name: "Löschen" }).click();
  await s.keyboard.press("Escape");
  pruefe("Esc löscht nicht", (await karten(s).count()) === 7);
  await karten(s).nth(1).click({ button: "right" });
  await s.getByRole("menuitem", { name: "Löschen" }).click();
  await knopf(dialog(s), "Löschen").click();
  await s.waitForFunction(() => document.querySelectorAll(".clipkarte").length === 6);
  pruefe("gelöscht", true);
  await da("Meldung nennt den Papierkorb", s.locator(".meldung", { hasText: "„Langer Flug“ ist im Papierkorb" }));
  await knopf(s, "Rückgängig").click();
  await s.waitForFunction(() => document.querySelectorAll(".clipkarte").length === 7);
  pruefe("Rückgängig holt ihn mit Namen zurück", (await s.locator(".clipangaben b", { hasText: "Langer Flug" }).count()) === 1);
});

await mit("seite=clips&clips=an", async (s) => {
  await s.locator(".clipbild").first().focus();
  await s.keyboard.press("Enter");
  await s.locator(".spieler video").waitFor();
  await s.waitForFunction(() => document.querySelector(".spieler video").currentTime > 0.1);
  pruefe("Clip öffnet mit der Tastatur und läuft", true);
  await knopf(dialog(s), "Schneiden").click();
  const [ab, bis] = [s.getByRole("slider", { name: "Anfang" }), s.getByRole("slider", { name: "Ende" })];
  await ab.waitFor();
  pruefe("ohne Änderung nichts zu speichern", await knopf(s, "Als neuen Clip speichern").isDisabled());
  await ab.focus();
  await s.keyboard.press("ArrowRight");
  await s.keyboard.press("ArrowRight");
  await bis.focus();
  await s.keyboard.press("ArrowLeft");
  pruefe("Pfeiltasten", (await ab.getAttribute("aria-valuenow")) === "2" && (await bis.getAttribute("aria-valuenow")) === "29.9", `${await ab.getAttribute("aria-valuenow")} ${await bis.getAttribute("aria-valuenow")}`);
  const r = await s.locator(".clipbahn").boundingBox();
  const g = await bis.boundingBox();
  await s.mouse.move(g.x + 5, g.y + 30);
  await s.mouse.down();
  await s.mouse.move(r.x + r.width / 2, r.y + 30, { steps: 5 });
  await s.mouse.up();
  const ende = Number(await bis.getAttribute("aria-valuenow"));
  pruefe("Ende mit der Maus", Math.abs(ende - 15) < 0.2, String(ende));
  await s.mouse.click(r.x + r.width * 0.45, r.y + 30);
  await knopf(dialog(s), "Abspielen").click();
  await s.waitForFunction(() => document.querySelector(".spieler video").paused && document.querySelector(".spieler video").currentTime >= 14.9);
  pruefe("Abspielen hält am Ende der Auswahl", true);
  await s.getByRole("radio", { name: "Ohne Ton" }).click();
  await knopf(s, "Als neuen Clip speichern").click();
  await da("neuer Clip ist offen", dialog(s).getByRole("heading", { name: "Clutch im Bedwars (2)" }));
  await s.keyboard.press("Escape");
  pruefe("Original bleibt", (await karten(s).count()) === 8);
});

await mit("seite=clips&clips=steht", async (s) => {
  await s.locator(".clipbild").first().click();
  await knopf(dialog(s), "Schneiden").click();
  await s.getByRole("slider", { name: "Anfang" }).press("ArrowRight");
  await knopf(s, "Als neuen Clip speichern").click();
  await s.locator(".clipfortschritt").waitFor();
  await knopf(dialog(s), "Abbrechen").click();
  await knopf(dialog(s), "Weitermachen").click();
  pruefe("Weitermachen lässt es laufen", await s.locator(".clipfortschritt").isVisible());
  await s.keyboard.press("Escape");
  await knopf(dialog(s), "Ja, abbrechen").click();
  await s.locator(".clipfortschritt").waitFor({ state: "detached" });
  pruefe("Schneiden abgebrochen, kein neuer Clip", (await s.evaluate(() => window.befehle.clips_liste())).clips.length === 7);
});

await mit("seite=spielen&clips=laeuft", async (s) => {
  await da("Aufnahme ist auf jeder Seite zu sehen", s.getByRole("img", { name: "Clips: Dein Spiel wird gerade aufgenommen" }));
  await reiter(s).click();
  await knopf(s, "Aufnahme pausieren").click();
  await da("pausiert", s.locator(".clipstand", { hasText: "Pausiert" }));
  await knopf(s, "Weiter aufnehmen").click();
  await knopf(s, "Clip speichern").click();
  await da("Meldung mit Knopf", knopf(s, "Ansehen"));
  await knopf(s, "Ansehen").click();
  await da("öffnet den neuen Clip", s.locator(".spieler video"));
});

await mit("seite=clips&clips=an", async (s) => {
  await bereich(s);
  const taste = s.getByRole("button", { name: /^Clip speichern:/ });
  await taste.click();
  await s.keyboard.press("k");
  await da("einzelner Buchstabe geht nicht", s.getByText("Nimm eine F-Taste"));
  await s.keyboard.press("Shift+F8");
  await da("doppelte Taste geht nicht", s.getByText("schon vergeben"));
  await s.keyboard.press("Escape");
  pruefe("Esc behält die alte, der Dialog bleibt offen", (await einst(s)).hotkey_save === "F8" && (await taste.isVisible()));
  await taste.click();
  await s.keyboard.press("Control+Alt+KeyJ");
  await s.waitForTimeout(100);
  pruefe("neue Taste", (await einst(s)).hotkey_save === "Ctrl+Alt+J" && (await taste.textContent()) === "Strg+Alt+J");
  await taste.click();
  await s.keyboard.press("Backspace");
  await s.waitForTimeout(100);
  pruefe("Rücktaste entfernt sie", (await einst(s)).hotkey_save === null);

  await s.getByRole("group", { name: "Länge" }).getByRole("button", { name: "Länger" }).click();
  await s.waitForTimeout(100);
  pruefe("Länge", (await einst(s)).pre_roll_seconds === 45);
  await s.getByRole("button", { name: /^Qualität/ }).click();
  await s.getByRole("menuitemradio", { name: "Hoch" }).click();
  await da("Werte der Stufe", s.getByText("1080p, 60 Bilder je Sekunde, 14 Mbit/s"));
  pruefe("Feinheiten nur bei „Eigene“", (await s.getByRole("group", { name: "Datenrate" }).count()) === 0);
  await s.getByRole("switch", { name: "Mikrofon" }).click();
  await s.getByRole("button", { name: /^Welches Mikrofon/ }).click();
  await s.getByRole("menuitemradio", { name: "Headset" }).click();
  await s.waitForTimeout(100);
  pruefe("Mikrofon gewählt", (await einst(s)).microphone_device_id === "a");
  const laut = s.getByRole("slider", { name: "Lautstärke des Spiels" });
  await laut.focus();
  await s.keyboard.press("ArrowLeft");
  await s.waitForTimeout(150);
  pruefe("Lautstärke", (await einst(s)).game_volume === 0.95);
  await knopf(s.getByRole("group", { name: "Ordner" }), "Ändern").click();
  await da("eigener Ordner", s.getByText("D:\\Videos\\Clips"));
  await knopf(s, "Zurücksetzen").click();
  await da("zurück zum eigenen", s.getByText("Im Ordner des Launchers"));
  await s.getByRole("searchbox", { name: /suchen/i }).last().fill("mikrofon");
  await da("Suche findet Clips-Zeilen", s.getByRole("switch", { name: "Mikrofon" }));
});

await mit("seite=clips&clips=laeuft", async (s) => {
  await karten(s).first().waitFor();
  pruefe("ohne Mikrofon kein Mikrofonzeichen", (await s.locator(".clipstand .lucide-mic").count()) === 0);
  await bereich(s);
  await s.getByRole("switch", { name: "Mikrofon" }).click();
  await da("„Sag anderen Bescheid“ steht offen am Schalter", s.getByText(/^Sag anderen Bescheid/));
  await s.keyboard.press("Escape");
  await da("Mikrofonzeichen auf der Seite", s.locator(".clipstand .lucide-mic"));
  await da("und im Reiter", reiter(s).locator(".lucide-mic"));
});

await mit("seite=clips&clips=voll", async (s) => {
  await da("fast voll: sagt, was passiert", s.locator(".clipvoll", { hasText: "löscht der Launcher die ältesten" }));
  await knopf(s, "Größte zuerst zeigen").click();
  await s.getByRole("button", { name: /^Sortieren.*Größte/ }).waitFor();
  await knopf(s, "Mehr Platz erlauben").click();
  await s.locator(".clipvoll").waitFor({ state: "detached" });
  pruefe("Mehr Platz erlauben", (await einst(s)).max_storage_gb === 50, JSON.stringify(await einst(s)));
});

await mit("seite=clips&clips=recht", async (s) => {
  await da("fehlendes Recht mit Knopf", knopf(s, "Systemeinstellungen öffnen"));
  await knopf(s, "Noch einmal").click();
  await da("danach nimmt es auf", s.locator(".clipstand", { hasText: "Nimmt auf" }));
});

await mit("seite=clips&clips=ladefehler", async (s) => {
  await da("Ladefehler", s.getByText("Deine Clips lassen sich nicht laden"));
  await knopf(s, "Noch einmal versuchen").click();
  await da("zweiter Versuch", karten(s));
});

await mit("seite=clips&clips=an", async (s) => {
  await karten(s).nth(0).click({ button: "right" });
  await s.getByRole("menuitem", { name: "An Freund senden" }).click();
  await dialog(s).getByRole("button", { name: /^An .* senden$/ }).first().click();
  await s.locator(".sendeschau video").waitFor();
  const titel = await dialog(s).getByRole("heading").first().innerText();
  pruefe("Vorschau nennt den Empfänger, noch ist nichts unterwegs", /^An \S+ senden\?$/.test(titel) && (await s.locator("#chat-eingabe").count()) === 0, titel);
  await knopf(dialog(s), "Senden").click();
  await da("Senden öffnet das Gespräch", s.locator("#chat-eingabe"));
  await da("Clip hängt am Gespräch", s.getByText("Clutch im Bedwars.mp4"));
  await knopf(s, "Bild oder Clip senden").click();
  await s.getByRole("menuitem", { name: "Clip aus dem Launcher" }).click();
  await s.locator(".clipwahl li").first().waitFor();
  pruefe("zu große sind gesperrt", (await s.locator(".clipwahl button:disabled").count()) === 2);
  pruefe("zu große haben den Knopf „Schneiden“", (await s.locator(".clipwahl").getByRole("button", { name: /schneiden$/i }).count()) >= 1);
  await s.getByRole("button", { name: "Elytra-Flug senden" }).click();
  await knopf(dialog(s), "Senden").click();
  await da("Clip aus dem Chat gewählt", s.getByText("Elytra-Flug.mp4"));
});

await mit("seite=freunde", async (s) => {
  await s.locator(".freund-wahl").first().click();
  await knopf(s, "Bild oder Clip senden").click();
  await s.getByRole("menuitem", { name: "Datei vom PC" }).waitFor();
  pruefe("ohne Clips keine Quelle „Clip“", (await s.getByRole("menuitem", { name: "Clip aus dem Launcher" }).count()) === 0);
});

await mit("seite=clips&clips=viele", async (s) => {
  await karten(s).first().waitFor();
  const t = await s.evaluate(async () => {
    const b = document.querySelector(".clipblatt");
    const ab = performance.now();
    for (let i = 0; i < 20; i++) {
      b.scrollTop += 800;
      await new Promise(requestAnimationFrame);
    }
    return performance.now() - ab;
  });
  const [da, soll] = [await karten(s).count(), (await s.evaluate(() => window.befehle.clips_liste())).clips.length];
  pruefe("über 400 Clips rollen flüssig genug", soll > 400 && da === soll && t < 8000, `${da} von ${soll}, ${t}`);
});

await browser.close();
console.log(schlecht ? `${schlecht} schlecht` : "alles gut");
process.exit(schlecht ? 1 : 0);
