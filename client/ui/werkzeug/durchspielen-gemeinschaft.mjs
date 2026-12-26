// Spielt Freunde, Chat, Anruf, Quests, Teilen, Handy und Update durch. Vite muss laufen (Port 1440 oder `SALAMI_PORT`).
// Auswahl: `node werkzeug/durchspielen-gemeinschaft.mjs anruf` nimmt nur Abläufe, deren Name das enthält.
import { oeffnen, PORT } from "./browser.mjs";
import { gegenpart } from "./gegenpart.mjs";

const muster = process.argv[2] ?? "";
const browser = await oeffnen(["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"]);
let schlecht = 0;
const pruefe = (name, gut, mehr = "") => {
  if (!gut) schlecht++;
  console.log(`${gut ? "gut     " : "SCHLECHT"} ${name} ${mehr}`);
};
const fokus = (s) => s.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "");
/** Wartet auf einen Zustand außerhalb der Seite. */
async function bis(name, wahr, frist = 20000) {
  const ende = Date.now() + frist;
  while (!wahr()) {
    if (Date.now() > ende) return pruefe(name, false, "kam nicht");
    await new Promise((r) => setTimeout(r, 40));
  }
  pruefe(name, true);
}

async function mit(name, frage, tun, { groesse = [1280, 760], stumm = null, rechte = ["microphone"] } = {}) {
  if (!name.includes(muster)) return;
  const kontext = await browser.newContext({ viewport: { width: groesse[0], height: groesse[1] }, locale: "de-DE" });
  await kontext.grantPermissions(rechte, { origin: `http://127.0.0.1:${PORT}` });
  const s = await kontext.newPage();
  s.setDefaultTimeout(45000);
  // Vite soll nicht mitten im Ablauf neu laden; Anrufe gehen an den Gegenpart durch.
  await s.routeWebSocket(new RegExp(`:${PORT}/`), () => {});
  s.on("pageerror", (e) => pruefe(`${name}: Seitenfehler`, false, e.message));
  s.on("console", (m) => m.type() === "error" && !stumm?.test(m.text()) && pruefe(`${name}: Konsole`, false, m.text().slice(0, 200)));
  s.on("request", (r) => [`http://127.0.0.1:${PORT}/`, "data:", "blob:"].some((a) => r.url().startsWith(a)) || pruefe("nur eigener Rechner", false, r.url()));
  await s.goto(`http://127.0.0.1:${PORT}/?${frage}`);
  await s.locator(".startknopf, .zustand h2, .einschalten, .freunde, .quests, .shopnav").first().waitFor({ timeout: 90000 });
  try {
    await tun(s);
  } catch (e) {
    pruefe(`${name}: Ablauf`, false, e.message.split("\n").slice(0, 4).join(" "));
    if (process.env.SALAMI_FEHLERBILD) await s.screenshot({ path: `${process.env.SALAMI_FEHLERBILD}/${name.replace(/\W+/g, "-")}.png` }).catch(() => {});
  }
  await kontext.close();
}
const knopf = (s, name, genau = true) => s.getByRole("button", { name, exact: genau });
const meldung = (s, text) => s.locator(".meldung", { hasText: text }).first().waitFor();
const dialogZu = (s) => s.locator("dialog[open]").waitFor({ state: "detached" });
const fertigGeladen = (s) => s.locator(".chatverlauf").waitFor();

await mit("freunde einschalten", "seite=freunde&freunde=aus", async (s) => {
  await s.locator(".einschalten").waitFor();
  pruefe("Vorher steht da: 30 Tage, nicht verschlüsselt", await s.getByText("30 Tage gespeichert, nicht verschlüsselt").isVisible());
  await knopf(s, "Freunde einschalten").click();
  await s.locator(".freund").first().waitFor();
  pruefe("Freunde einschalten", true);
  await s.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Minecraft-Name");
  pruefe("Danach steht der Fokus im ersten Feld", true);
  await s.locator(".verbindung").click();
  await s.locator(".klappe").getByRole("switch", { name: "Anrufe annehmen" }).click();
  await s.locator(".verbindung", { hasText: "Anrufe aus" }).waitFor();
  pruefe("Anrufe ausschalten steht im Band", true);
  await s.locator(".klappe .menuepunkt").click();
  await s.locator("dialog[open] .knopf[data-stufe=haupt]").click();
  await s.locator(".einschalten").waitFor();
  pruefe("Freunde ausschalten", true);
});

await mit("chat", "seite=freunde", async (s) => {
  await s.locator(".reiter .zahl").first().waitFor();
  await s.locator(".freund-wahl").first().focus();
  await s.keyboard.press("ArrowDown");
  await s.keyboard.press("ArrowDown");
  pruefe("Pfeile gehen durch die Freunde", (await fokus(s)).includes("Pepper_99"), await fokus(s));
  await s.keyboard.press("Enter");
  await fertigGeladen(s);
  await s.locator(".freund", { hasText: "Pepper_99" }).locator(".zahl").waitFor({ state: "detached" });
  pruefe("Öffnen gilt als gelesen", true);
  await s.waitForFunction(() => document.activeElement?.id === "chat-eingabe");
  await s.keyboard.type("Entwurf für Pepper");
  await s.locator(".freund-wahl", { hasText: "Wurstwasser" }).click();
  await fertigGeladen(s);
  const feld = s.locator("#chat-eingabe");
  pruefe("Anderes Gespräch, leeres Feld", (await feld.inputValue()) === "");
  await feld.fill("Hallo <b>du</b> https://minecraft.net@boese.example/x");
  await s.keyboard.press("Enter");
  const letzte = s.locator(".blase").last();
  await letzte.getByText("Hallo <b>du</b>").waitFor();
  await s.locator(".blase[data-wartet]").waitFor({ state: "detached" });
  pruefe("Text bleibt Text, Täuschadresse ist kein Link", (await letzte.locator("b, .chatlink").count()) === 0);
  pruefe("Gesendet steht genau einmal da", (await s.locator(".blase", { hasText: "Hallo <b>du</b>" }).count()) === 1);
  pruefe("Feld ist wieder leer", (await feld.inputValue()) === "");
  await s.locator(".freund-wahl", { hasText: "Pepper_99" }).click();
  pruefe("Entwurf bleibt je Gespräch", (await feld.inputValue()) === "Entwurf für Pepper");
  await knopf(s, "Skins").click();
  await s.locator(".reiter button", { hasText: "Freunde" }).click();
  await fertigGeladen(s);
  pruefe("Entwurf übersteht den Seitenwechsel", (await feld.inputValue()) === "Entwurf für Pepper");

  await s.locator(".freund-wahl", { hasText: "Wurstwasser" }).click();
  await s.locator(".chatlink").first().click();
  await s.locator("dialog[open] .linkziel").waitFor();
  pruefe("Link fragt erst und nennt das Ziel", (await s.locator(".linkziel").innerText()).startsWith("https://example.com/"));
  await s.keyboard.press("Escape");
  await dialogZu(s);
  await s.locator(".datei-bild").first().click();
  await s.locator("dialog.grossansicht").waitFor();
  await s.keyboard.press("Escape");
  await dialogZu(s);
  pruefe("Bild groß und mit Esc wieder zu", true);
  await s.evaluate(() => window.freundeVorschau.schreibt("Wurstwasser", "Neu von mir"));
  await s.locator(".blase", { hasText: "Neu von mir" }).waitFor();
  await s.locator(".freund", { hasText: "Wurstwasser" }).locator(".zahl").waitFor({ state: "detached" });
  pruefe("Ankommendes im offenen Gespräch gilt als gelesen", true);
  await s.evaluate(() => window.freundeVorschau.schreibt("Brotzeit", "Huhu"));
  await s.locator(".freund", { hasText: "Brotzeit" }).locator(".zahl").waitFor();
  pruefe("Ankommendes woanders zählt", true);

  await knopf(s, "Bild oder Clip senden").click();
  await s.getByRole("menuitem", { name: "Screenshot aus einem Profil" }).click();
  const erster = s.locator(".screenshotwahl li button").first();
  await erster.waitFor();
  const vorher = await s.locator(".blase").count();
  await erster.click();
  await s.locator(".sendeschau").waitFor();
  pruefe("Vorschau nennt den Empfänger", (await s.locator("dialog[open]").last().innerText()).includes("An Wurstwasser senden?"));
  await s.keyboard.press("Escape");
  await dialogZu(s);
  pruefe("Esc in der Vorschau schickt nichts", (await s.locator(".blase").count()) === vorher);
  await knopf(s, "Bild oder Clip senden").click();
  await s.getByRole("menuitem", { name: "Screenshot aus einem Profil" }).click();
  await erster.click();
  await s.locator(".sendeschau").waitFor();
  await s.locator("dialog[open]").last().getByRole("button", { name: "Senden", exact: true }).click();
  await s.waitForFunction((n) => document.querySelectorAll(".blase:not([data-wartet])").length > n, vorher);
  pruefe("Screenshot schicken", true);
  await s.evaluate(() => window.ablage("darueber", ["bild.png"]));
  await s.locator(".chatablage").waitFor();
  await s.evaluate(() => window.ablage("weg", []));
  await s.locator(".chatablage").waitFor({ state: "detached" });
  pruefe("Ablegen zeigt, was passiert", true);
  const davor = await s.locator(".blase").count();
  await s.evaluate(() => window.ablage("abgelegt", ["bild.png"]));
  await s.locator(".sendeschau").waitFor();
  await s.keyboard.press("Escape");
  await dialogZu(s);
  await s.evaluate(() => ((window.kopiert = "ja"), document.getElementById("chat-eingabe").dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: new DataTransfer() }))));
  await s.locator(".sendeschau").waitFor();
  await s.keyboard.press("Escape");
  await dialogZu(s);
  pruefe("Hineinziehen und Einfügen zeigen erst die Vorschau", (await s.locator(".blase").count()) === davor);

  const namensfeld = s.getByRole("textbox", { name: "Minecraft-Name" });
  await namensfeld.fill("Nicht gültig");
  await s.keyboard.press("Enter");
  await s.locator(".freund-neu .feld-fehler").waitFor();
  await namensfeld.fill("nixda");
  await s.keyboard.press("Enter");
  await s.locator(".freund-neu .feld-fehler").waitFor();
  await namensfeld.fill("Neuer_Freund");
  await s.keyboard.press("Enter");
  await s.locator(".anfrage", { hasText: "Neuer_Freund" }).waitFor();
  pruefe("Anfrage stellen, Fehler am Feld", true);
  await knopf(s, "KaeseKoenig annehmen").click();
  await s.locator(".freund", { hasText: "KaeseKoenig" }).waitFor();
  await knopf(s, "Anfrage an Schinken_LP zurückziehen").click();
  await s.locator(".anfrage", { hasText: "Schinken_LP" }).waitFor({ state: "detached" });
  pruefe("Annehmen und zurückziehen", true);
  await s.locator(".freund-wahl", { hasText: "Brotzeit" }).click();
  await knopf(s, "Brotzeit entfernen").click();
  pruefe("Entfernen sagt: für beide weg, neue Anfrage möglich", /beide.*wieder.*anfrage|beide[^]*Anfrage/i.test(await s.locator("dialog[open]").innerText()), await s.locator("dialog[open]").innerText());
  await s.locator("dialog[open] .knopf[data-stufe=gefahr]").click();
  await s.locator(".freund", { hasText: "Brotzeit" }).waitFor({ state: "detached" });
  pruefe("Freund entfernen", true);
});

await mit("chat fehler", "seite=freunde&chat=sendefehler", async (s) => {
  await s.locator(".freund-wahl").first().click();
  await fertigGeladen(s);
  await s.locator("#chat-eingabe").fill("Kommt das an?");
  await s.keyboard.press("Enter");
  await s.locator(".blase[data-wartet=fehler]").waitFor();
  pruefe("Nicht gesendet bleibt stehen", await s.getByText("Nicht gesendet").isVisible());
  await s.locator(".nichtgesendet").getByRole("button", { name: "Noch einmal", exact: true }).click();
  await s.locator(".blase:not([data-wartet])", { hasText: "Kommt das an?" }).waitFor();
  pruefe("Noch einmal versuchen schickt es genau einmal", (await s.locator(".blase", { hasText: "Kommt das an?" }).count()) === 1);
});

await mit("chat lang", "seite=freunde&freunde=viele&chat=lang", async (s) => {
  await s.locator(".freund-wahl", { hasText: "Wurstwasser" }).click();
  await fertigGeladen(s);
  const ganzUnten = () => s.waitForFunction(() => ((r) => r && r.scrollHeight - r.scrollTop - r.clientHeight < 4)(document.querySelector(".chatverlauf")));
  await ganzUnten();
  pruefe("Langes Gespräch beginnt unten", (await s.locator(".blase").count()) >= 100);
  await s.locator(".chatverlauf").hover();
  await s.mouse.wheel(0, -1500);
  await s.locator(".nachunten").waitFor();
  // Das Rad rollt weich aus; erst danach zählt die Stelle.
  await s.evaluate(async () => {
    const r = document.querySelector(".chatverlauf");
    for (let alt = -1, ruhig = 0; ruhig < 10; alt = r.scrollTop) {
      await new Promise((f) => requestAnimationFrame(f));
      ruhig = r.scrollTop === alt ? ruhig + 1 : 0;
    }
  });
  const oben = await s.locator(".chatverlauf").evaluate((r) => r.scrollTop);
  const name = await s.locator(".chatkopf h2").innerText();
  await s.evaluate((n) => window.freundeVorschau.schreibt(n, "Und noch eins"), name);
  await s.locator(".nachunten", { hasText: "1 neue Nachricht" }).waitFor();
  const danach = await s.locator(".chatverlauf").evaluate((r) => r.scrollTop);
  pruefe("Wer Älteres liest, bleibt dort", Math.abs(danach - oben) < 120, `${oben} → ${danach}`);
  await s.locator(".nachunten").click();
  await ganzUnten();
  pruefe("Zum Neuesten", true);
  const zeit = await s.evaluate(async () => {
    const r = document.querySelector(".chatverlauf");
    const zeiten = [];
    for (let i = 0; i < 30; i++) {
      const t = performance.now();
      r.scrollTop -= 120;
      await new Promise((f) => requestAnimationFrame(f));
      zeiten.push(performance.now() - t);
    }
    return zeiten.sort((a, b) => a - b)[15];
  });
  pruefe("Rollen im langen Gespräch", zeit < 60, `Mitte ${Math.round(zeit)} ms je Bild`);
});

await mit("freunde getrennt", "seite=freunde&freunde=getrennt", async (s) => {
  await s.locator(".getrennt").waitFor();
  await s.locator(".freund-wahl").first().click();
  await s.locator("#chat-eingabe").fill("Bleibt stehen");
  await s.keyboard.press("Enter");
  pruefe("Getrennt: Text bleibt, nichts geht hinaus", (await s.locator("#chat-eingabe").inputValue()) === "Bleibt stehen" && (await s.locator(".blase[data-wartet]").count()) === 0);
  await knopf(s, "Jetzt verbinden").click();
  await s.locator(".verbindung", { hasText: "Verbunden" }).waitFor();
  await fertigGeladen(s);
  pruefe("Nach dem Verbinden kommt das Gespräch von selbst", (await s.locator("#chat-eingabe").inputValue()) === "Bleibt stehen");
});

for (const [name, frage, text] of [
  ["freunde abgemeldet", "seite=freunde&zustand=abgemeldet&ohnekonto=1", null],
  ["freunde abgelaufen", "seite=freunde&konto=abgelaufen", "Deine Anmeldung ist abgelaufen"],
  ["quests abgelaufen", "seite=quests&konto=abgelaufen", "Deine Anmeldung ist abgelaufen"],
  ["quests weg", "seite=quests&quests=weg", "Deine Quests lassen sich gerade nicht laden"],
  ["quests leer", "seite=quests&quests=leer", "Gerade gibt es keine Quests"],
  ["freunde leer", "seite=freunde&freunde=leer", "Noch keine Freunde"],
]) {
  if (text) await mit(name, frage, async (s) => (await s.getByText(text).first().waitFor(), pruefe(name, true)));
}

const partner = await gegenpart();
const ziel = `anrufziel=${encodeURIComponent(partner.adresse)}`;
const recht = (s) => s.evaluate(() => (window.mikrofonrecht ?? []).map((x) => (x ? "auf" : "zu")).join(","));
const rufeAn = async (s) => {
  partner.stand.texte.length = 0;
  partner.stand.ton = 0;
  await s.locator(".freund-wahl", { hasText: "Wurstwasser" }).click();
  await s.locator(".chatkopf").getByRole("button", { name: "Wurstwasser anrufen" }).click();
  await bis("Launcher ruft an", () => partner.letzte("call"));
  return { uuid: partner.letzte("call").to, name: "Wurstwasser" };
};
const CALL = "00112233445566aa";

await mit("anruf ausgehend", `seite=freunde&${ziel}`, async (s) => {
  const peer = await rufeAn(s);
  pruefe("Ticket geht als Erstes hinaus", partner.stand.texte[0].type === "auth" && partner.stand.ticket === "vorschau");
  partner.senden({ type: "state", state: "ringing", callId: CALL, peer });
  await s.locator(".anruf", { hasText: "Klingelt" }).waitFor();
  pruefe("Beim Klingeln ist das Mikrofon zu", (await recht(s)) === "");
  partner.senden({ type: "state", state: "connected", callId: CALL, peer });
  await s.locator(".anruf-knoepfe").waitFor();
  const [band, feld] = await Promise.all([s.locator(".anruffenster").boundingBox(), s.locator("#chat-eingabe").boundingBox()]);
  pruefe("Der Anruf liegt als Leiste über dem Gespräch", band.y + band.height <= feld.y && (await s.locator(".chatkopf").boundingBox()).y >= band.y + band.height - 1, JSON.stringify([band, feld]));
  await knopf(s, "Figuren einblenden").click();
  await s.locator(".anrufbuehne canvas, .anrufgesicht").first().waitFor();
  await bis("Ton geht hinaus", () => partner.stand.ton > 20);
  pruefe("Mikrofon erst nach dem Verbinden erlaubt", (await recht(s)) === "auf", await recht(s));
  // Der künstliche Ton piept nur kurz je Sekunde; `waitFor` schaut alle 500 ms hin und kann ihn immer verpassen.
  await s.waitForFunction(() => document.querySelector(".anrufbuehne[data-spricht]"));
  pruefe("Zurückgeschickter Ton kommt an: Sprechring leuchtet", true);
  partner.senden({ type: "cam", on: true });
  await s.locator(".anrufbuehne > .lebendfigur canvas").waitFor();
  partner.senden({ type: "pose", yaw: 40, pitch: 10, body: 0, swing: 0, sneak: false, walk: 0, level: 0.5, emote: null });
  pruefe("Figur des anderen", true);
  await knopf(s, "Deine Figur zeigen").click();
  await s.locator(".anrufich canvas").waitFor();
  await s.mouse.move(300, 300);
  await bis("Eigene Haltung geht hinaus", () => partner.letzte("cam")?.on === true && Math.abs(partner.letzte("pose")?.yaw ?? 0) > 5);
  if (process.env.SALAMI_BILDER) {
    for (const [b, h] of [[1000, 700], [1600, 900], [1280, 760]]) {
      await s.setViewportSize({ width: b, height: h });
      await s.evaluate(() => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))));
      await s.screenshot({ path: `${process.env.SALAMI_BILDER}/g-anruf-${b}.png` });
    }
  }

  await knopf(s, "Stumm schalten").click();
  await bis("Stumm geht hinaus", () => partner.letzte("mute")?.on === true);
  await knopf(s, "Mikrofon wieder an").click();
  partner.senden({ type: "mute", on: true });
  await s.locator(".anruf-stumm").waitFor();
  pruefe("Der andere ist stumm", true);
  await knopf(s, "Ton und Geräte").click();
  await s.getByRole("slider", { name: /Lautstärke/ }).fill("0.5");
  await s.locator(".anruf-feld", { hasText: "50" }).waitFor();
  pruefe("Lautstärke", true);

  const verbindungen = partner.stand.verbindungen;
  await knopf(s, "Skins").click();
  await s.locator(".skinseite").waitFor();
  await knopf(s, "Einstellungen").click();
  await s.locator("dialog[open]").waitFor();
  await s.locator("dialog[open] .anruffenster .anruf").waitFor();
  const vorher = partner.stand.ton;
  await bis("Ton läuft bei Seitenwechsel und Dialog weiter", () => partner.stand.ton > vorher + 20);
  pruefe("Dieselbe Verbindung", partner.stand.verbindungen === verbindungen && partner.stand.offen === 1);
  if (!(await s.locator(".anruf[data-klein]").count())) await knopf(s, "Figuren ausblenden").click();
  await s.locator(".anruf[data-klein]").waitFor();
  pruefe("Im Dialog bedienbar", true);
  await s.keyboard.press("Escape");
  await dialogZu(s);
  await s.locator(".anruffenster .anruf[data-klein]").waitFor();
  await s.locator(".kontoknopf").focus();
  await s.keyboard.press("F6");
  pruefe("F6 springt in den Anruf", (await s.evaluate(() => !!document.activeElement?.closest(".anruffenster"))) === true);
  await s.keyboard.press("F6");
  pruefe("F6 springt zurück", (await fokus(s)).includes("SalamiFan"), await fokus(s));
  await knopf(s, "Auflegen").click();
  await s.locator(".anruf-ende", { hasText: "Du hast aufgelegt." }).waitFor();
  await bis("Auflegen geht hinaus, Verbindung zu", () => partner.letzte("hangup") && partner.stand.offen === 0);
  await s.waitForFunction(() => window.mikrofonrecht?.at(-1) === null);
  pruefe("Mikrofonrecht zurückgegeben", (await recht(s)) === "auf,zu", await recht(s));
});

await mit("anruf eingehend", `freunde=klingelt&${ziel}`, async (s) => {
  partner.stand.texte.length = 0;
  await s.locator(".anruf-klingelt").waitFor();
  pruefe("Klingeln: Mikrofon zu, noch keine Verbindung", (await recht(s)) === "" && partner.stand.offen === 0);
  await s.keyboard.press("F6");
  pruefe("F6 steht auf Annehmen", (await fokus(s)) === "Annehmen", await fokus(s));
  await s.keyboard.press("Enter");
  await bis("Annehmen geht hinaus", () => partner.letzte("answer")?.callId === CALL);
  partner.senden({ type: "state", state: "connected", callId: CALL, peer: { uuid: "00000000-0000-4000-9000-000000000001", name: "Wurstwasser" } });
  await bis("Ton geht hinaus", () => partner.stand.ton > 5);
  partner.abreissen();
  await s.locator(".anruf-ende").waitFor();
  await s.waitForFunction(() => window.mikrofonrecht?.at(-1) === null);
  pruefe("Abriss: Grund steht da, Mikrofon zu", (await s.locator(".anruf-ende").innerText()).includes("Verbindung"), (await recht(s)) + " " + (await s.locator(".anruf-ende span").first().innerText()));
});

await mit("anruf ablehnen", `freunde=klingelt&${ziel}`, async (s) => {
  await s.locator(".anruf-klingelt").waitFor();
  await knopf(s, "Ablehnen").click();
  await s.locator(".anruf-klingelt").waitFor({ state: "detached" });
  pruefe("Ablehnen ohne Verbindung und ohne Mikrofon", partner.stand.offen === 0 && (await recht(s)).replace("zu", "") === "");
});

await mit("anruf verpasst", `freunde=klingelt&${ziel}`, async (s) => {
  await s.locator(".anruf-klingelt").waitFor();
  await s.evaluate(() => window.freundeVorschau.vorbei("timeout"));
  await s.locator(".anruf-ende[data-verpasst]").waitFor();
  pruefe("Verpasst mit Zurückrufen", await knopf(s, "Zurückrufen").isVisible());
  await s.locator(".anruf-ende").getByRole("button", { name: "Schließen" }).click();
  await s.locator(".anruf").waitFor({ state: "detached" });
});

await mit("anruf gruende", `seite=freunde&${ziel}`, async (s) => {
  for (const [grund, text] of [["busy", "Wurstwasser telefoniert gerade."], ["declined", "Wurstwasser hat abgelehnt."], ["timeout", "Wurstwasser ist nicht drangegangen."], ["neuer_grund", "Der Server hat den Anruf beendet."]]) {
    await rufeAn(s);
    partner.senden({ type: "state", state: "ended", reason: grund });
    await s.locator(".anruf-ende", { hasText: text }).waitFor();
    pruefe(`Grund ${grund}`, true);
    await s.locator(".anruf-ende").getByRole("button", { name: "Schließen" }).click();
  }
  await rufeAn(s);
  await s.locator(".verbindung").click();
  await s.locator(".klappe .menuepunkt").click();
  await s.locator("dialog[open]", { hasText: "Dein Anruf" }).locator(".knopf[data-stufe=haupt]").click();
  await s.locator(".anruf-ende", { hasText: "Freunde sind jetzt aus." }).waitFor();
  await bis("Ausschalten beendet den Anruf", () => partner.stand.offen === 0);
});

await mit("anruf ohne server", "seite=freunde&anrufziel=ws%3A%2F%2F127.0.0.1%3A9", async (s) => {
  await s.locator(".freund-wahl", { hasText: "Wurstwasser" }).click();
  await s.locator(".chatkopf").getByRole("button", { name: "Wurstwasser anrufen" }).click();
  await s.locator(".anruf-ende", { hasText: "Keine Verbindung zum Server." }).waitFor();
  pruefe("Kein Server: Grund steht da", (await recht(s)).replace("zu", "") === "");
}, { stumm: /WebSocket/ });

await mit("anruf ohne mikrofon", `seite=freunde&${ziel}`, async (s) => {
  await s.evaluate(() => (navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("nein", "NotAllowedError"))));
  const peer = await rufeAn(s);
  partner.senden({ type: "state", state: "connected", callId: CALL, peer });
  await s.locator(".anruf-hinweis", { hasText: "nicht erlaubt" }).waitFor();
  pruefe("Mikrofon verboten: Zuhören geht weiter", (await s.locator(".anruf-knoepfe").count()) === 1 && partner.stand.offen === 1);
  partner.senden({ type: "state", state: "ended", reason: "hangup" });
  await s.locator(".anruf-ende", { hasText: "hat aufgelegt" }).waitFor();
});
partner.zu();

await mit("quests", "seite=quests", async (s) => {
  const zahl = async () => Number(await s.locator(".reiter [aria-current] .zahl").innerText());
  const vorher = await zahl();
  await s.locator(".quest[data-stand=bereit] .knopf").first().click();
  await s.waitForFunction((n) => Number(document.querySelector(".reiter [aria-current] .zahl")?.textContent) === n - 1, vorher);
  await s.locator(".quest[data-stand=abgeholt]").first().waitFor();
  pruefe("Abholen: Zahl sinkt, Quest ist erledigt", true, `${vorher} → ${await zahl()}`);
  pruefe("Neben „Abholen“ steht kein Fortschritt", !(await s.locator(".quest[data-stand=bereit]").allInnerTexts()).some((x) => / von /.test(x)));
  await s.locator(".meldung", { hasText: "gehört jetzt dir" }).getByRole("button", { name: "Ausrüsten" }).click();
  await s.locator(".meldung", { hasText: /ausgerüstet/ }).waitFor();
  pruefe("Belohnung gleich ausrüsten", true);
  await knopf(s, "Quests ausschalten").click();
  await s.locator("dialog[open]").waitFor();
  await s.locator("dialog[open] .knopf[data-stufe=haupt]").click();
  await s.locator(".einschalten", { hasText: "Spielzeit" }).waitFor();
  await knopf(s, "Quests einschalten").click();
  await s.locator(".quests").waitFor();
  pruefe("Quests aus und wieder an", true);
});

await mit("leiste ohne alle", "", async (s) => {
  const reiter = await s.locator(".reiter button").evaluateAll((l) => l.map((b) => b.firstChild.textContent));
  pruefe("Shop, Freunde und Quests stehen in der Leiste", ["Shop", "Freunde", "Quests"].every((r) => reiter.includes(r)), reiter.join(" "));
  for (const r of ["Shop", "Freunde", "Quests"]) {
    await s.locator(".reiter button", { hasText: r }).click();
    await s.locator(".reiter [aria-current=page]", { hasText: r }).waitFor();
    await s.locator(".shopseite, .freunde, .quests").waitFor();
  }
});

await mit("quest zum bundle", "seite=quests", async (s) => {
  const kopf = s.locator(".questkopf", { hasText: "Bundle" }).nth(1);
  const name = await kopf.locator("h2").innerText();
  await kopf.getByRole("button", { name: `${name} im Shop ansehen` }).focus();
  await s.keyboard.press("Enter");
  await s.locator(".shopband h1", { hasText: name }).waitFor();
  pruefe("Quest springt zum passenden Bundle", true, name);
  await s.locator(".shopnav button", { hasText: "Capes" }).click();
  await s.locator(".reiter button", { hasText: "Freunde" }).click();
  await s.locator(".freunde").waitFor();
  await knopf(s, "Zurück").click();
  await s.locator(".shopnav [aria-current]", { hasText: "Capes" }).waitFor();
  pruefe("Zurückblättern lässt den Shop, wie er war", true);
});

await mit("cape ablegen", "seite=shop", async (s) => {
  await s.locator(".shopnav").waitFor();
  await s.evaluate(() => window.ablage("darueber", ["mein-cape.png"]));
  await s.locator(".fall:not([data-falsch])", { hasText: "Loslassen für ein neues Cape" }).waitFor();
  for (const datei of ["mein-cape.png", "skin-alt.png"]) {
    await s.evaluate((d) => window.ablage("abgelegt", [d]), datei);
    await meldung(s, "Mein Cape");
    await s.locator(".shopnav [aria-current]", { hasText: "Capes" }).waitFor();
    await s.waitForFunction(() => !document.querySelector(".fall"));
    pruefe(`Auf den Shop gezogen: ${datei} wird ein Cape`, (await s.locator(".meldung", { hasText: "Skins liegen" }).count()) === 0);
    await s.locator(".meldung button").first().click();
    await s.locator(".meldung").waitFor({ state: "detached" });
  }
  await s.evaluate(() => window.ablage("abgelegt", ["mod.jar"]));
  await meldung(s, "Das gehört in ein Profil");
  pruefe("Anderes wird weiter erklärt", true);
});
await mit("cape abgelehnt", "seite=shop&shop=abgelehnt", async (s) => {
  await s.locator(".shopnav").waitFor();
  await s.evaluate(() => window.ablage("abgelegt", ["urlaub.png"]));
  await meldung(s, "Das ist kein Cape-Bild.");
  pruefe("Kein Cape: der Grund steht da", true);
});

await mit("startseite", "", async (s) => {
  await s.locator(".startquest").click();
  await s.locator("dialog[open] .sonderquest").waitFor();
  await knopf(s, "Zu den Quests").click();
  await s.locator(".quests").waitFor();
  pruefe("Sonderquest von der Startseite zu den Quests", (await s.locator("dialog[open]").count()) === 0);
});
await mit("startseite ohne zahl", "online=weg&quests=aus", async (s) => {
  await s.locator(".fuss").waitFor();
  pruefe("Ohne Zahl und Quest bleibt die Ecke weg", (await s.locator(".startecke").count()) === 0);
});

await mit("teilen", "seite=profile", async (s) => {
  await s.locator(".profilzeile").nth(2).click({ button: "right" });
  await s.getByRole("menuitem", { name: "Per Code teilen" }).click();
  await s.locator(".teilumfang span").waitFor();
  await s.getByRole("radio", { name: /Nur bestimmte Spieler/ }).check();
  pruefe("Das Feld hat den Fokus, der Grund steht am Knopf", (await s.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "")).includes("Minecraft-Name") && (await s.getByText("Nimm mindestens einen Spieler dazu.").isVisible()));
  pruefe("Ohne Spieler kein Code", await knopf(s, "Code erstellen").isDisabled());
  await s.getByRole("textbox", { name: "Minecraft-Name dazunehmen" }).fill("Zwiebelmett_2010");
  await s.keyboard.press("Enter");
  await s.locator(".chips li", { hasText: "Zwiebelmett_2010" }).waitFor();
  await knopf(s, "Code erstellen").click();
  await s.locator(".teilfertig b").waitFor();
  const code = await s.locator(".teilfertig b").innerText();
  pruefe("Code erstellen", /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code), code);
  await knopf(s, "Code kopieren").click();
  await meldung(s, "Code kopiert");
  const zeile = s.locator(".codeliste li", { hasText: code });
  await zeile.waitFor();
  await zeile.getByRole("button", { name: /^Ändern/ }).click();
  await s.locator("dialog[open]").last().getByRole("radio", { name: /Alle mit dem Code/ }).check();
  await knopf(s, "Speichern").click();
  await zeile.getByText("Alle", { exact: true }).waitFor();
  await zeile.getByRole("button", { name: /löschen$/ }).click();
  await s.locator("dialog[open] .knopf[data-stufe=gefahr]").click();
  await zeile.waitFor({ state: "detached" });
  pruefe("Code ändern und löschen", true);
});

await mit("mit code", "seite=profile&neu=wege", async (s) => {
  await s.getByRole("button", { name: /^Mit Code/ }).click();
  const feld = s.getByRole("textbox", { name: "Code" });
  await s.waitForFunction(() => document.activeElement?.tagName === "INPUT");
  await feld.fill("xxxx xxxx");
  pruefe("Schreibweise wird geordnet", (await feld.inputValue()) === "XXXX-XXXX");
  await s.keyboard.press("Enter");
  await s.locator("dialog[open] .fehlerkasten").waitFor();
  pruefe("Unbekannter Code: Fehler im Dialog", true);
  await feld.fill("salami");
  await s.getByText("Der Code hat 8 Zeichen. Bei dir sind es 6.").waitFor();
  pruefe("Code zu kurz: Hinweis mit Anzahl", true);
  await feld.fill("salami42");
  await s.keyboard.press("Enter");
  await s.locator("dialog[open]").nth(1).waitFor();
  pruefe("Danach die Vorschau, mit Namen und Warnung", /teilt:[^]*Leuten, die du kennst/.test(await s.locator(".packvon").innerText()));
});

await mit("handy", "seite=quests&koppeln=2500", async (s) => {
  await knopf(s, "Handy koppeln").click();
  await s.locator(".koppelwahl").waitFor();
  const wahl = await s.locator(".koppelwahl [role=switch]").evaluateAll((l) => l.map((x) => x.ariaChecked).join());
  pruefe("Vor dem Code zwei Schalter, Clips aus", wahl === "true,false" && (await s.locator(".qr").count()) === 0, wahl);
  await knopf(s, "Code zeigen").click();
  await s.locator(".qr path").waitFor();
  await s.locator("dialog[open]", { hasText: "ist gekoppelt" }).waitFor();
  await knopf(s, "Fertig").click();
  await dialogZu(s);
  await s.getByText("Handy ist gekoppelt").waitFor();
  pruefe("Koppeln bis zum Handy", true);
  await knopf(s, "Einstellungen").click();
  await s.locator("#e-dienste").click();
  await s.locator(".egeraet").first().waitFor();
  const wie = await s.locator(".egeraet").count();
  await s.locator(".egeraet .symbolknopf").first().click();
  await s.locator("dialog[open] .knopf[data-stufe=gefahr]").click();
  await s.waitForFunction((n) => document.querySelectorAll(".egeraet").length === n - 1, wie);
  pruefe("Handy trennen", true);
});

await mit("handy löschen unklar", "seite=quests&app=weg", async (s) => {
  await knopf(s, "Einstellungen").click();
  await s.locator("#e-dienste").click();
  await knopf(s, "Alles löschen").click();
  await s.locator("dialog[open] .knopf[data-stufe=gefahr]").click();
  await s.locator(".ezeile-warnung", { hasText: "noch nicht bestätigt" }).waitFor();
  pruefe("Löschen ohne Antwort: es steht da, und Quests sind aus", (await s.evaluate(() => window.befehle.quests_lesen({ neu: false }))).lage !== "an");
});

await mit("update", "update=bereit&beta=1", async (s) => {
  await s.locator(".updateknopf").click();
  await knopf(s, "Jetzt aktualisieren").click();
  await s.locator(".updateknopf[data-art=laedt], .updateknopf[data-art=installiert]").waitFor();
  pruefe("Update lädt, die Leiste zeigt es", true);
});
await mit("update haengt", "update=spiel", async (s) => {
  await s.locator(".updateknopf").click();
  await s.locator(".updatehalt", { hasText: "Ein Spiel läuft noch" }).waitFor();
  pruefe("Laufendes Spiel hält es auf und das steht da", await knopf(s, "Neu starten und aktualisieren").isDisabled());
});
await mit("update wartet", "update=geladen", async (s) => {
  await s.locator(".updateknopf").waitFor();
  for (const [grund, text] of [["cape", "Dein Cape ist noch nicht gespeichert"], ["anruf", "Du telefonierst gerade"]]) {
    await s.evaluate((g) => window.befehle.beschaeftigt_melden({ grund: g }), grund);
    await s.locator(".updateknopf").click();
    await s.locator(".updatehalt", { hasText: text }).waitFor();
    pruefe(`Update wartet (${grund})`, await knopf(s, "Neu starten und aktualisieren").isDisabled());
    await s.keyboard.press("Escape");
    await dialogZu(s);
  }
  await s.evaluate(() => window.befehle.beschaeftigt_melden({ grund: null }));
  await s.locator(".updateknopf").click();
  await s.locator(".updatehalt").waitFor({ state: "detached" });
  pruefe("Danach geht es", await knopf(s, "Neu starten und aktualisieren").isEnabled());
});
await mit("update keins", "", async (s) => {
  await s.locator(".startquest").waitFor();
  pruefe("Ohne Update kein Knopf", (await s.locator(".updateknopf").count()) === 0);
  await knopf(s, "Einstellungen").click();
  await s.locator("#e-updates").click();
  await s.getByText("Updates automatisch suchen").waitFor();
  pruefe("Beta-Schalter nur mit Freigabe", (await s.getByText("Beta-Versionen bekommen").count()) === 0);
});
await mit("update neuigkeiten", "neuigkeiten=1", async (s) => {
  await s.locator(".meldung", { hasText: "3.0.0" }).getByRole("button").first().click();
  await s.locator("dialog[open]", { hasText: "Restzeit" }).waitFor();
  await s.keyboard.press("Escape");
  await dialogZu(s);
  await s.reload();
  await s.locator(".startquest").waitFor();
  await s.waitForFunction(() => document.querySelector(".reiter .zahl"));
  pruefe("Neuigkeiten kommen genau einmal", (await s.locator(".meldung").count()) === 0);
});

/** Text mit zu wenig Kontrast (4,5:1, große Schrift 3:1). Flächen mit Bild und Ausgeschaltetes bleiben außen vor. */
const kontrast = () => {
  const leinwand = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const farbe = (c) => {
    leinwand.clearRect(0, 0, 1, 1);
    leinwand.fillStyle = c;
    leinwand.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = leinwand.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const ueber = (o, u) => [0, 1, 2].map((i) => o[i] * o[3] + u[i] * (1 - o[3]));
  const hell = (c) => [0.2126, 0.7152, 0.0722].reduce((n, f, i) => n + f * ((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))(c[i] / 255), 0);
  const schlecht = new Set();
  const lauf = document.createTreeWalker(document.querySelector("dialog[open]") ?? document.body, NodeFilter.SHOW_TEXT);
  let gemessen = 0;
  while (lauf.nextNode()) {
    const e = lauf.currentNode.parentElement;
    if (!lauf.currentNode.data.trim() || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest(".nur-vorlesen, :disabled, [aria-disabled=true], option, svg")) continue;
    const flaechen = [];
    let deckt = 1;
    let bild = false;
    for (let x = e; x; x = x.parentElement) {
      const st = getComputedStyle(x);
      if (st.backgroundImage !== "none") bild = true;
      flaechen.push(farbe(st.backgroundColor));
      if (flaechen.at(-1)[3] === 1) break;
      deckt *= Number(st.opacity);
    }
    if (bild) continue;
    const grund = flaechen.reduceRight((u, o) => ueber(o, u), [21, 15, 14]);
    const st = getComputedStyle(e);
    const c = farbe(st.color);
    c[3] *= deckt;
    const [l, d] = [hell(ueber(c, grund)), hell(grund)].sort((a, b) => b - a);
    const wert = (l + 0.05) / (d + 0.05);
    const gross = parseFloat(st.fontSize) >= 24 || (parseFloat(st.fontSize) >= 18.66 && Number(st.fontWeight) >= 700);
    gemessen++;
    if (wert < (gross ? 3 : 4.5)) schlecht.add(`${lauf.currentNode.data.trim().slice(0, 24)} ${wert.toFixed(1)}`);
  }
  return { gemessen, schlecht: [...schlecht] };
};
for (const [name, frage, tun] of [
  ["freunde aus", "seite=freunde&freunde=aus"],
  ["chat", "seite=freunde", async (s) => (await s.locator(".freund-wahl", { hasText: "Wurstwasser" }).click(), await fertigGeladen(s))],
  ["chat getrennt", "seite=freunde&freunde=getrennt", (s) => s.locator(".freund").nth(3).waitFor()],
  ["quests", "seite=quests", (s) => s.locator(".quest").nth(5).waitFor()],
  ["quests aus", "seite=quests&quests=aus"],
  ["koppeln", "seite=quests", async (s) => (await knopf(s, "Handy koppeln").click(), await knopf(s, "Code zeigen").click(), await s.locator(".qr path").waitFor())],
  ["koppeln davor", "seite=quests", async (s) => (await knopf(s, "Handy koppeln").click(), await s.locator(".koppelwahl").waitFor())],
  ["update", "update=spiel", async (s) => (await s.locator(".updateknopf").click(), await s.locator(".updatehalt").waitFor())],
  ["startseite", "", (s) => s.locator(".startquest").waitFor()],
  ["dienste", "app=gekoppelt", async (s) => (await knopf(s, "Einstellungen").click(), await s.locator("#e-dienste").click())],
]) {
  await mit(`kontrast ${name}`, frage, async (s) => {
    await tun?.(s);
    // Übergänge zu Ende laufen lassen, sonst misst man halbe Farben.
    await s.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
    const { gemessen, schlecht: zuwenig } = await s.evaluate(kontrast);
    pruefe(`Kontrast ${name}`, gemessen > 5 && !zuwenig.length, `${gemessen} Texte ${zuwenig.join(" | ")}`);
  });
}

/** Bedienbares, das unter einer Meldung liegt */
const verdeckt = () => {
  const felder = [...document.querySelectorAll(".meldung")].map((m) => m.getBoundingClientRect());
  const ebene = [...document.querySelectorAll("dialog[open]")].at(-1) ?? document.body;
  return [...ebene.querySelectorAll("input, textarea, .knopf[data-stufe=haupt], .startknopf")]
    .filter((e) => {
      if (e.closest(".meldungen") || !e.checkVisibility()) return false;
      const r = e.getBoundingClientRect();
      const mitte = [r.left + r.width / 2, r.top + r.height / 2];
      // Aus dem Rollbereich Herausgelaufenes zählt nicht.
      for (let v = e.parentElement; v && v !== ebene; v = v.parentElement) {
        const q = v.getBoundingClientRect();
        if (getComputedStyle(v).overflow !== "visible" && (mitte[1] < q.top || mitte[1] > q.bottom)) return false;
      }
      return felder.some((m) => r.left < m.right && r.right > m.left && r.top < m.bottom && r.bottom > m.top);
    })
    .map((e) => (e.ariaLabel || e.textContent || e.placeholder).slice(0, 20));
};
await mit("meldung verdeckt nichts", "", async (s) => {
  for (const seite of ["Spielen", "Profile", "Mods", "Skins", "Shop", "Freunde", "Quests"]) {
    await s.locator(".reiter button", { hasText: seite }).click();
    if (seite === "Freunde") await s.locator(".freund-wahl", { hasText: "Wurstwasser" }).click();
    const weg = [];
    for (const [b, h] of [[1000, 700], [1080, 690], [1280, 760], [1600, 900]]) {
      await s.setViewportSize({ width: b, height: h });
      await s.evaluate(async () => {
        const m = await import("/src/speicher/meldungen.ts");
        m.useMeldungen.setState({ liste: [] });
        m.melden("fehler", "Das hat nicht geklappt. Versuche es gleich noch einmal.", "Der Server antwortet nicht.", { text: "Noch einmal", tun() {} });
      });
      await s.locator(".meldung").waitFor();
      await s.waitForTimeout(400);
      weg.push(...(await s.evaluate(verdeckt)).map((x) => `${b}: ${x}`));
    }
    pruefe(`Meldung verdeckt nichts: ${seite}`, !weg.length, weg.join(" | "));
  }
});

for (const [b, h] of [[1000, 700], [1280, 760], [1600, 900]]) {
  for (const seite of ["freunde", "quests", "spielen"]) {
    await mit(`breite ${b} ${seite}`, `seite=${seite}&update=bereit&lang=1`, async (s) => {
      if (seite === "freunde") await s.locator(".freund-wahl", { hasText: "Zwiebelmett_2010" }).click();
      const schief = await s.evaluate(() => {
        const l = document.querySelector(".leiste");
        const r = [...l.querySelectorAll("button")].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect());
        const ueber = r.some((x, i) => r.some((y, j) => j > i && x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom && y.top < x.bottom));
        return [document.documentElement.scrollWidth > innerWidth && "zu breit", ueber && "Leiste überlappt", r.at(-1).right > innerWidth + 1 && "Leiste zu lang"].filter(Boolean).join(", ");
      });
      pruefe(`${b} breit, ${seite}`, !schief, schief);
    }, { groesse: [b, h] });
  }
}

await browser.close();
console.log(schlecht ? `${schlecht} schlecht` : "alles gut");
process.exit(schlecht ? 1 : 0);
