// Spielt den Shop mit Maus und Tastatur durch. Vite muss laufen (Port 1440 oder `SALAMI_PORT`).
// Auswahl: `node werkzeug/durchspielen-shop.mjs galerie` nimmt nur Abläufe, deren Adresse das enthält.
import { oeffnen, ohneNeuladen, PORT } from "./browser.mjs";

const muster = process.argv[2] ?? "";
const browser = await oeffnen();
let schlecht = 0;
const pruefe = (name, gut, mehr = "") => {
  if (!gut) schlecht++;
  console.log(`${gut ? "gut     " : "SCHLECHT"} ${name} ${gut ? "" : mehr}`);
};
const fokus = (s) => s.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "");
async function mit(frage, tun, { ohneKonto = false, flach = false, bremse = 0 } = {}) {
  if (!frage.includes(muster)) return;
  const s = await browser.newPage({ viewport: { width: 1280, height: 760 }, locale: "de-DE", ...(frage.includes("ruhig") && { reducedMotion: "reduce" }) });
  s.setDefaultTimeout(45000);
  await ohneNeuladen(s);
  if (flach)
    await s.addInitScript(() => {
      const echt = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (art, ...rest) {
        return /webgl/.test(art) ? null : echt.call(this, art, ...rest);
      };
    });
  // Das erste Bild dauert lange, weil die Grafikkarte erst alles übersetzt; danach geht es schnell.
  if (bremse)
    await s.addInitScript((ms) => {
      const echt = WebGL2RenderingContext.prototype.linkProgram;
      WebGL2RenderingContext.prototype.linkProgram = function (...a) {
        for (const ende = performance.now() + ms; performance.now() < ende; );
        return echt.apply(this, a);
      };
    }, bremse);
  s.on("pageerror", (e) => pruefe(`${frage}: Seitenfehler`, false, e.message));
  s.on("console", (m) => m.type() === "error" && !(flach && /WebGL/.test(m.text())) && pruefe(`${frage}: Konsole`, false, m.text().slice(0, 300)));
  s.on("request", (r) => [`http://127.0.0.1:${PORT}/`, "data:", "blob:"].some((a) => r.url().startsWith(a)) || pruefe("nur eigener Rechner", false, r.url()));
  await s.goto(`http://127.0.0.1:${PORT}/?alle=1&seite=shop&${frage}`);
  try {
    if (ohneKonto) await s.getByRole("button", { name: "Ohne Konto" }).click();
    await s.locator(".shopseite").waitFor({ timeout: 60000 });
    await tun(s);
  } catch (e) {
    pruefe(`${frage}: Ablauf`, false, e.message.split("\n").slice(0, 4).join(" "));
  }
  await s.close();
}

const karte = (s, id) => s.locator(`.ware-knopf[data-id="${id}"]`);
const schild = (s) => s.locator(".schild");
const knopf = (wo, name) => wo.getByRole("button", { name, exact: true });
const meldung = (s, text) => s.getByText(text, { exact: false }).first().waitFor();
const da = async (name, ort) => {
  await ort.first().waitFor();
  pruefe(name, true);
};
const dialog = (s) => s.locator("dialog[open]").last();
const zu = (s) => s.locator("dialog[open]").waitFor({ state: "detached" });

await mit("bereich=hat", async (s) => {
  await karte(s, "snapback").click();
  await schild(s).getByRole("heading", { name: "Snapback" }).waitFor();
  await da("Hut: sagt, was dafür abgeht", schild(s).getByText("Dafür geht ab: Strickmütze."));
  await knopf(schild(s), "Ausrüsten").click();
  await meldung(s, "Snapback ausgerüstet.");
  await da("Hut ausrüsten", knopf(schild(s), "Ablegen"));
  await karte(s, "neon_ears").click();
  await knopf(schild(s), "Ausrüsten").click();
  await meldung(s, "Neon-Katzenohren ausgerüstet.");
  await knopf(schild(s), "Mein Outfit").click();
  await da("Outfit nennt beide Hüte", s.locator(".outfit li:has-text('Snapback') ~ li:has-text('Neon-Katzenohren'), .outfit li:has-text('Neon-Katzenohren') ~ li:has-text('Snapback')"));
  await s.getByRole("button", { name: "Snapback ablegen" }).click();
  await s.locator(".outfit li", { hasText: "Snapback" }).waitFor({ state: "detached" });
  pruefe("Aus dem Outfit ablegen", (await s.locator(".outfit li", { hasText: "Neon-Katzenohren" }).count()) === 1);

  await s.getByRole("radio", { name: "Meine" }).click();
  await karte(s, "santa_beanie").waitFor({ state: "detached" });
  pruefe("„Meine“ blendet Gesperrtes aus", (await karte(s, "snapback").count()) === 1);
  await s.getByRole("radio", { name: "Alle" }).click();
  await karte(s, "santa_beanie").click();
  pruefe("Gesperrt: kein Ausrüsten", (await knopf(schild(s), "Ausrüsten").count()) === 0);
  await knopf(schild(s), "Zum Bundle").click();
  await da("Gesperrt führt zum Bundle", s.getByRole("heading", { level: 1, name: "Weihnachts-Bundle" }));
});

await mit("bereich=hat&tastatur", async (s) => {
  await karte(s, "beanie").focus();
  await s.keyboard.press("ArrowRight");
  pruefe("Pfeil rechts: nächste Karte", (await s.evaluate(() => document.activeElement.dataset.id)) === "snapback", await fokus(s));
  await s.keyboard.press("ArrowDown");
  const unten = await s.evaluate(() => document.activeElement.getBoundingClientRect().top > document.querySelector('[data-id="snapback"]').getBoundingClientRect().top);
  pruefe("Pfeil runter: nächste Reihe", unten);
  await s.keyboard.press("Home");
  pruefe("Pos1: erste Karte", (await s.evaluate(() => document.activeElement.dataset.id)) === "beanie", await fokus(s));
  const rand = await s.evaluate(() => {
    const e = document.activeElement;
    return [e, e.closest(".ware")].map((x) => getComputedStyle(x)).some((c) => (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 0) || c.boxShadow !== "none");
  });
  pruefe("Fokus ist zu sehen", rand);
  await s.keyboard.press("ArrowRight");
  await s.keyboard.press("Enter");
  await schild(s).getByRole("heading", { name: "Snapback" }).waitFor();
  await knopf(schild(s), "Ausrüsten").focus();
  await s.keyboard.press("Enter");
  await meldung(s, "Snapback ausgerüstet.");
  pruefe("Mit Tasten ausgerüstet", true);
  await s.locator('.shopfigur[data-bereit]').waitFor();
  const buehne = s.locator(".shopfigur").first();
  const bild = () => s.locator(".anprobe").screenshot();
  const vor = await bild();
  await buehne.evaluate((e) => (e.matches("[tabindex]") ? e : e.querySelector("[tabindex]")).focus());
  for (let i = 0; i < 4; i++) await s.keyboard.press("ArrowLeft");
  let anders = false;
  for (let i = 0; i < 20 && !anders; i++) anders = !vor.equals(await bild());
  pruefe("Figur dreht mit Pfeiltasten", anders);
});

await mit("bereich=bundles", async (s) => {
  await s.getByRole("button", { name: "Weihnachtsmütze abholen" }).click();
  await meldung(s, "Weihnachtsmütze gehört jetzt dir!");
  await da("Abholen: danach zwei bereit", s.getByText("2 Teile sind für dich bereit"));
  await karte(s, "hat/santa_beanie").click();
  await knopf(schild(s), "Ausrüsten").click();
  await da("Abgeholtes ausrüsten", knopf(schild(s), "Ablegen"));
  await karte(s, "wings/frost_wings").click();
  await da("Noch nicht verdient: nennt die Spielzeit", schild(s).getByText("Bekommst du im Weihnachts-Bundle nach 6 Std. Spielzeit."));
});

await mit("bereich=bundles&quests=aus", async (s) => {
  await knopf(s, "Spielzeit zählen").click();
  await meldung(s, "Ab jetzt zählt deine Spielzeit.");
  await knopf(s, "Spielzeit zählen").waitFor({ state: "detached" });
  pruefe("Spielzeit einschalten", true);
});

await mit("bereich=buddy&shop=outfit", async (s) => {
  await da("Zähler", s.getByText("1 von 3 dabei"));
  await karte(s, "jelly_buddy").click();
  pruefe("Freier Platz wird vorgeschlagen", (await schild(s).getByRole("radio", { checked: true }).getAttribute("aria-label").catch(() => null)) !== "Schulter");
  await schild(s).getByRole("radio", { name: "Kopf" }).click();
  await knopf(schild(s), "Ausrüsten").click();
  await da("Zweiter Buddy", s.getByText("2 von 3 dabei"));
  await schild(s).getByRole("radio", { name: "Hand" }).click();
  await knopf(schild(s), "Hierhin setzen").click();
  await da("Umsetzen statt verdoppeln", knopf(schild(s), "Ablegen"));
  pruefe("Noch zwei", await s.getByText("2 von 3 dabei").isVisible());
});

await mit("bereich=buddy&shop=voll", async (s) => {
  await karte(s, "jelly_buddy").waitFor();
  await da("Drei von drei", s.getByText("3 von 3 dabei"));
});

await mit("bereich=emote", async (s) => {
  await karte(s, "wave").click();
  await da("Emote zeigt den Befehl", schild(s).getByText("/salami emote wave"));
  pruefe("Emote lässt sich nicht ausrüsten", (await knopf(schild(s), "Ausrüsten").count()) === 0);
  await knopf(schild(s), "Befehl kopieren").click();
  await meldung(s, "Befehl kopiert.");
  pruefe("Befehl kopieren", true);
});

await mit("bereich=mini", async (s) => {
  await da("Mini Me sagt, ab wann es gilt", schild(s).getByText("beim nächsten Spielstart", { exact: false }));
  await knopf(schild(s), "Einschalten").click();
  await meldung(s, "Mini Me ist an");
  await knopf(schild(s), "Ausschalten").click();
  await meldung(s, "Mini Me ist aus");
  pruefe("Mini Me an und aus", true);
});

await mit("bereich=capes", async (s) => {
  await karte(s, "builtin:prism").click();
  await schild(s).getByRole("radio", { name: "Elytra" }).click();
  await knopf(schild(s), "Cape anziehen").click();
  await meldung(s, "Prisma angezogen.");
  await knopf(schild(s), "Cape ausziehen").click();
  await meldung(s, "Cape ausgezogen.");
  pruefe("Cape an und aus", true);
  await s.getByRole("radio", { name: "Meine" }).click();
  await karte(s, "eigen:c3").click();
  await da("Abgelehnt nennt den Grund", schild(s).getByText("Grund: Das Logo gehört einer Firma."));
  await knopf(schild(s), "Einreichen").click();
  await dialog(s).getByText("Keine fremden Logos", { exact: false }).waitFor();
  await knopf(dialog(s), "Passt, einreichen").click();
  await zu(s);
  await da("Einreichen: wird geprüft", s.locator('.pruefstand[data-stand="wird_geprueft"]'));

  const mehr = async (punkt) => {
    await knopf(schild(s), "Mehr").click();
    await s.getByRole("menuitem", { name: punkt }).click();
    await dialog(s).waitFor();
  };
  await mehr("Umbenennen");
  await dialog(s).getByRole("textbox").fill("Ein richtig langer Name für mein Cape 123");
  await s.keyboard.press("Enter");
  await zu(s);
  await da("Umbenennen", schild(s).getByRole("heading", { name: "Ein richtig langer Name" }));
  await mehr("Löschen");
  pruefe("Löschen: Rückfrage steht auf Abbrechen", (await fokus(s)) === "Abbrechen", await fokus(s));
  await knopf(dialog(s), "Löschen").click();
  await zu(s);
  await karte(s, "eigen:c3").waitFor({ state: "detached" });
  pruefe("Löschen", true);
  await knopf(s, "Vorlage speichern").click();
  await meldung(s, "salami-cape-vorlage.png");
  await knopf(s, "Bild holen").click();
  await da("Bild holen", s.getByText("ist jetzt unter deinen Capes", { exact: false }));
  await knopf(s, "Cape-Regeln").click();
  await dialog(s).waitFor();
  await s.keyboard.press("Escape");
  await zu(s);
  pruefe("Regeln: Esc, Fokus zurück", (await fokus(s)) === "Cape-Regeln", await fokus(s));
});

await mit("bereich=capes&capes=galerie", async (s) => {
  await karte(s, "galerie:spieler2").click();
  await knopf(schild(s), "Zu meinen Capes").click();
  await meldung(s, "Liegt jetzt bei deinen Capes.");
  await da("Übernehmen nur einmal", s.locator(".schild button[disabled]", { hasText: "Liegt schon bei deinen Capes" }));
  await knopf(schild(s), "Melden").click();
  await dialog(s).getByRole("radio", { name: "Hass oder verbotene Zeichen" }).check({ force: true });
  await dialog(s).getByRole("textbox").fill("Bitte ansehen");
  await knopf(dialog(s), "Melden").click();
  await zu(s);
  await meldung(s, "Danke! Wir schauen uns das Cape an.");
  pruefe("Melden", true);
});

await mit("bereich=capes&capes=galerie&galerie=300", async (s) => {
  await karte(s, "galerie:spieler300").waitFor({ state: "attached" });
  const zeit = await s.evaluate(async () => {
    const l = document.querySelector(".shopliste");
    let laengste = 0;
    let vor = performance.now();
    for (let i = 0; i < 60; i++) {
      l.scrollTop = (l.scrollHeight * i) / 60;
      await new Promise(requestAnimationFrame);
      laengste = Math.max(laengste, performance.now() - vor);
      vor = performance.now();
    }
    return Math.round(laengste);
  });
  console.log(`        300 Capes rollen: längstes Bild ${zeit} ms (Rechner ohne Grafikkarte)`);
  await karte(s, "galerie:spieler300").click();
  await da("Letztes von 300 wählbar", schild(s).getByRole("button", { name: "Cape anziehen" }));
  pruefe("Höchstens zwei WebGL-Flächen", (await s.locator("canvas").count()) <= 2, String(await s.locator("canvas").count()));
});

await mit("bereich=capes&capes=eigene&editor", async (s) => {
  await knopf(s, "Cape malen").click();
  const d = dialog(s);
  await d.locator(".malflaeche").waitFor();
  const speichern = knopf(d, "Speichern");
  pruefe("Leeres Blatt lässt sich nicht speichern", await speichern.isDisabled());
  const farbe = (x, y) =>
    d.locator(".malflaeche").evaluate(
      (c, [x, y]) => {
        const p = c.getContext("2d").getImageData(c.width * x, c.height * y, 1, 1).data;
        return [...p].slice(0, 3).join();
      },
      [x, y],
    );
  const wird = async (x, y, gut) => {
    for (let i = 0; i < 100; i++) {
      if (gut(await farbe(x, y))) return true;
      await s.evaluate(() => new Promise(requestAnimationFrame));
    }
    return false;
  };
  const klick = async (x, y) => {
    const k = await d.locator(".malflaeche").boundingBox();
    await s.mouse.click(k.x + k.width * x, k.y + k.height * y);
  };
  pruefe("Flächen sind anfangs aus, die Namen stehen am Rand", (await knopf(d, "Flächen zeigen").getAttribute("aria-pressed")) === "false" && (await d.locator(".malnamen").innerText()).includes("Außen"));
  // mitten in einem Bildpunkt, das Raster zeigt 44 × 34
  const [aussen, drueben] = [
    [4.5 / 44, 18.5 / 34],
    [19.5 / 44, 18.5 / 34],
  ];
  const vorher = await farbe(...aussen);
  await d.locator(".malflaeche").focus();
  await s.keyboard.press("f");
  pruefe("Taste F: Füllen", (await knopf(d, "Fläche füllen").getAttribute("aria-pressed")) === "true");
  await knopf(d, "Farbe #2c56c8").click();
  await klick(...aussen);
  pruefe("Füllen", await wird(...aussen, (f) => f === "44,86,200"), await farbe(...aussen));
  await knopf(d, "Rückgängig").click();
  pruefe("Rückgängig", await wird(...aussen, (f) => f === vorher), await farbe(...aussen));
  pruefe("Nach Rückgängig wieder leer", await speichern.isDisabled());
  await s.keyboard.press("Control+y");
  pruefe("Wiederholen mit Strg+Y", await wird(...aussen, (f) => f === "44,86,200"));

  await s.keyboard.press("m");
  await s.keyboard.press("b");
  await knopf(d, "Farbe #f0c93a").click();
  await d.getByRole("radio", { name: "4 Punkte" }).click();
  await klick(...aussen);
  pruefe("Stift", await wird(...aussen, (f) => f === "240,201,58"), await farbe(...aussen));
  pruefe("Spiegeln malt auch gegenüber", await wird(...drueben, (f) => f === "240,201,58"), await farbe(...drueben));
  await s.keyboard.press("e");
  await klick(...aussen);
  pruefe("Radierer", await wird(...aussen, (f) => f === vorher), await farbe(...aussen));
  await s.keyboard.press("i");
  await klick(0.25, 0.9);
  pruefe("Pipette nimmt die Farbe und wechselt zum Stift", (await knopf(d, "Stift").getAttribute("aria-pressed")) === "true" && (await knopf(d, "Farbe #2c56c8").getAttribute("aria-pressed")) === "true");

  await d.locator(".malflaeche").focus();
  await s.keyboard.press("ArrowRight");
  await s.keyboard.press("Space");
  pruefe("Malen mit Tasten sagt die Stelle an", /Spalte \d+, Zeile \d+/.test(await d.locator(".malrahmen .nur-vorlesen").innerText()));

  await s.keyboard.press("Escape");
  await s.getByText("Wenn du jetzt gehst, ist dein Bild weg.").waitFor();
  pruefe("Schließen fragt nach", (await fokus(s)) === "Abbrechen", await fokus(s));
  await s.keyboard.press("Escape");
  await s.getByText("Wenn du jetzt gehst, ist dein Bild weg.").waitFor({ state: "detached" });
  pruefe("Esc bleibt im Editor", await d.locator(".malflaeche").isVisible());
  await d.getByRole("textbox", { name: "Name" }).fill("Blitz");
  pruefe("Buchstaben im Namen schalten kein Werkzeug", (await knopf(d, "Stift").getAttribute("aria-pressed")) === "true");
  await speichern.click();
  await zu(s);
  await schild(s).getByRole("heading", { name: "Blitz" }).waitFor();
  await da("Gespeichert und gleich angezogen", knopf(schild(s), "Cape ausziehen"));

  await knopf(schild(s), "Mehr").click();
  await s.getByRole("menuitem", { name: "Im Editor ändern" }).click();
  await dialog(s).locator(".malflaeche").waitFor();
  pruefe("Unverändert: Speichern aus", await knopf(dialog(s), "Speichern").isDisabled());
  await s.keyboard.press("Escape");
  await zu(s);
  pruefe("Ohne Änderung keine Rückfrage", true);
});

await mit("bereich=hat&shop=weg", async (s) => {
  await karte(s, "snapback").click();
  await knopf(schild(s), "Ausrüsten").click();
  await meldung(s, "Das ließ sich nicht speichern.");
  await da("Fehler beim Anlegen: Knopf bleibt", s.locator('.schild button:not([disabled]):has-text("Ausrüsten")'));
});

await mit("bereich=capes&capes=eigene&shop=abgelehnt", async (s) => {
  await knopf(s, "Bild holen").click();
  await meldung(s, "Das ist kein Cape-Bild.");
  pruefe("Falsches Bild wird erklärt", true);
});

await mit("shop=fehler", async (s) => {
  await knopf(s, "Noch einmal versuchen").click();
  await da("Fehler, dann geladen", s.getByRole("heading", { level: 1, name: "Weihnachts-Bundle" }));
});

await mit("bereich=capes&capes=galerie&galerie=weg", async (s) => {
  await knopf(s, "Noch einmal versuchen").click();
  await da("Galerie weg, dann da", karte(s, "galerie:spieler1"));
});

await mit("bereich=belt&shop=unbekannt", async (s) => {
  await da("Unbekannt heißt nicht „nichts“", s.locator(".outfit [data-unbekannt]"));
  await karte(s, "scarf").click();
  await knopf(schild(s), "Ausrüsten").click();
  await da("Anlegen geht trotzdem", knopf(schild(s), "Ablegen"));
});

await mit(
  "bereich=hat&zustand=abgemeldet",
  async (s) => {
    await karte(s, "snapback").click();
    pruefe("Abgemeldet: kein Ausrüsten", (await knopf(schild(s), "Ausrüsten").count()) === 0);
    await da("Abgemeldet: Anmelden", knopf(schild(s), "Anmelden"));
  },
  { ohneKonto: true },
);

await mit(
  "bereich=hat&ohnewebgl",
  async (s) => {
    await da("Ohne WebGL: flache Figur", s.locator(".shopfigur[data-flach]"));
    await karte(s, "snapback").click();
    await knopf(schild(s), "Ausrüsten").click();
    await da("Ohne WebGL ausrüsten", knopf(schild(s), "Ablegen"));
  },
  { flach: true },
);

/** Drei gleiche Bilder nacheinander */
const steht = async (s) => {
  const bild = () => s.locator(".shopfigur").screenshot();
  let [vor, gleich] = [await bild(), 0];
  for (let i = 0; i < 12 && gleich < 3; i++) {
    const jetzt = await bild();
    gleich = jetzt.equals(vor) ? gleich + 1 : 0;
    vor = jetzt;
  }
  return gleich >= 3;
};
await mit("bereich=emote&teil=dance&ruhig", async (s) => {
  await s.locator(".shopfigur[data-bereit]").waitFor();
  pruefe("Weniger Bewegung: Figur steht still", await steht(s));
});
await mit("bereich=emote&teil=dance&fokus", async (s) => {
  await s.locator(".shopfigur[data-bereit]").waitFor();
  pruefe("Emote läuft", !(await steht(s)));
  await s.evaluate(() => {
    document.hasFocus = () => false;
    window.dispatchEvent(new Event("blur"));
  });
  pruefe("Ohne Fensterfokus ruht die Figur", await steht(s));
  await s.evaluate(() => {
    delete document.hasFocus;
    window.dispatchEvent(new Event("focus"));
  });
  pruefe("Mit Fokus geht es weiter", !(await steht(s)));
});

await mit(
  "bereich=emote&teil=dance&langsam",
  async (s) => {
    await s.locator(".shopfigur[data-bereit]").waitFor();
    pruefe("Nach einem langsamen ersten Bild tanzt die Figur sofort", !(await steht(s)));
  },
  { bremse: 300 },
);

await mit("bereich=capes", async (s) => {
  const jetzt = () => s.locator(".shopnav [aria-current]").innerText();
  await s.locator(".shopnav button", { hasText: "Hüte" }).click();
  await s.locator(".shopnav button", { hasText: "Flügel" }).click();
  const weg = [await jetzt()];
  for (const k of ["Zurück", "Zurück", "Vor"]) {
    await knopf(s.locator(".leiste"), k).click();
    weg.push(await jetzt());
  }
  pruefe("Zurück und Vor gehen durch die Bereiche", weg.join() === "Flügel,Hüte,Capes,Hüte", weg.join());
});

await mit("bereich=hat&sprache=en", async (s) => {
  await da("Englisch", s.getByRole("heading", { level: 1, name: "Hats" }));
  const deutsch = await s.locator(".shopseite").innerText();
  pruefe("Kein deutscher Rest", !/[äöüß]|Kopf|Gesicht|Ausrüsten|Für alle/.test(deutsch), deutsch.match(/.*([äöüß]|Kopf|Gesicht).*/)?.[0]);
});

await browser.close();
console.log(schlecht ? `${schlecht} schlecht` : "alles gut");
process.exit(schlecht ? 1 : 0);
