// Bilder der Vorschau: `node werkzeug/bilder.mjs <zielordner> [muster]`. Vite muss laufen (Port 1440 oder `SALAMI_PORT`).
import { mkdir } from "node:fs/promises";
import { oeffnen, ohneNeuladen, PORT } from "./browser.mjs";

const [ziel, muster = ""] = process.argv.slice(2);
if (!ziel) throw new Error("Zielordner fehlt");
await mkdir(ziel, { recursive: true });

const klick = (...namen) => async (s) => {
  for (const n of namen) await s.locator(n).first().click();
};
const ausMenue = (punkt, zeile = 2) => async (s) => {
  await s.locator(".profilzeile").nth(zeile).click({ button: "right" });
  await s.getByRole("menuitem", { name: punkt }).click();
  await s.locator("dialog").waitFor();
};
const ziehen = (...namen) => (s) => s.evaluate((n) => window.ablage("darueber", n), namen);
const umzugAnsehen = async (s) => {
  await s.getByRole("checkbox", { name: "Technik ohne Ende", exact: false }).click();
  await s.getByRole("checkbox", { name: "Magie und Drachen" }).click();
  await s.getByRole("checkbox", { name: "Altes Pack" }).click();
  await s.getByRole("button", { name: /ansehen$/ }).click();
  await s.getByText("Wähle die Minecraft-Version").waitFor();
};
const M = { 1000: 700, 1280: 760, 1600: 900 };
/** Name, Adresse, Breiten, Handlungen vor dem Bild */
const LISTE = [
  ["spielen", "", [1000, 1280, 1600]],
  // Freunde, Quests, Teilen, Handy, Update
  ["g-freunde-aus", "seite=freunde&freunde=aus", [1000, 1280, 1600]],
  ["g-freunde-chat", "seite=freunde", [1000, 1280, 1600], klick(".freund-wahl")],
  ["g-freunde-getrennt", "seite=freunde&freunde=getrennt", [1280], klick(".freund-wahl")],
  ["g-freunde-leer", "seite=freunde&freunde=leer", [1280]],
  ["g-freunde-englisch", "seite=freunde&sprache=en", [1000], klick(".freund-wahl")],
  ["g-klingelt", "freunde=klingelt", [1280], (s) => s.locator(".anruf-klingelt").waitFor()],
  ["g-quests", "seite=quests", [1000, 1280, 1600]],
  ["g-quests-aus", "seite=quests&quests=aus", [1280]],
  ["g-quests-englisch", "seite=quests&sprache=en", [1000]],
  ["g-teilen", "seite=profile", [1000, 1280, 1600], ausMenue("Per Code teilen")],
  ["g-mit-code", "seite=profile&neu=wege", [1280], async (s) => {
    await s.getByRole("button", { name: /^Mit Code/ }).click();
    await s.getByRole("textbox", { name: "Code" }).fill("salami42");
  }],
  ["g-koppeln", "seite=quests", [1000, 1280, 1600], async (s) => {
    await s.getByRole("button", { name: "Handy koppeln" }).click();
    await s.locator(".qr").waitFor();
  }],
  ["g-start", "", [1000, 1280, 1600], (s) => s.locator(".startquest").waitFor()],
  ["g-start-quest", "", [1280], klick(".startquest")],
  ["g-leiste-update", "update=bereit", [1000, 1280, 1600], (s) => s.locator(".updateknopf").waitFor()],
  ["g-update", "update=bereit", [1280], klick(".updateknopf")],
  ["g-update-spiel", "update=spiel", [1280], klick(".updateknopf")],
  ["g-einstellungen-updates", "update=bereit&beta=1", [1000, 1280, 1600], klick("button[aria-label=Einstellungen]", "#e-updates")],
  ["g-einstellungen-handy", "app=laeuft&discord=verbunden", [1280], klick("button[aria-label=Einstellungen]", "#e-dienste")],
  ["spielen-blau", "farbe=blau", [1280]],
  ["spielen-gruen", "farbe=gruen", [1280]],
  ["spielen-englisch", "sprache=en", [1000, 1280]],
  ["spielen-langer-name", "lang=1", [1000, 1280]],
  ["spielen-leer", "zustand=leer", [1280]],
  ["spielen-fehler", "zustand=fehler", [1280]],
  ["spielen-alle-reiter", "alle=1", [1000, 1280]],
  ["start-laeuft", "zustand=start", [1000, 1280]],
  ["spiel-laeuft", "zustand=laeuft", [1280], klick("button[aria-label='2 Spiele laufen']")],
  ["absturz", "zustand=absturz", [1000, 1280]],
  ["start-ordner-fehlt", "zustand=ordner", [1280]],
  ["start-handladung", "zustand=hand", [1280]],
  ["start-kinderkonto", "zustand=kind", [1280]],
  ["start-abgelaufen", "zustand=abgelaufen", [1280]],
  ["start-fehler", "zustand=startfehler", [1280]],
  ["spielen-hintergrund", "hintergrund=1", [1000, 1280, 1600]],
  ["profile", "seite=profile", [1000, 1280, 1600]],
  ["profile-blau", "seite=profile&farbe=blau", [1280]],
  ["profile-englisch", "seite=profile&sprache=en", [1000]],
  ["profile-langer-name", "seite=profile&lang=1", [1000, 1280]],
  ["profile-1200", "seite=profile&zustand=viele", [1000, 1280]],
  ["profile-startet", "seite=profile&zustand=start", [1280]],
  ["profile-laeuft", "seite=profile&zustand=laeuft", [1280]],
  ["profile-leer", "seite=profile&zustand=leer", [1280]],
  ["profile-fehler", "seite=profile&zustand=fehler", [1280]],
  ["profile-laedt", "seite=profile&zustand=laedt", [1280]],
  ["profile-kompakt", "seite=profile&zustand=viele", [1280], klick("[role=radio][aria-label=Kompakt]")],
  ["profile-menue", "seite=profile", [1280], (s) => s.locator(".profilzeile").nth(2).click({ button: "right", position: { x: 400, y: 30 } })],
  ["profile-loeschen", "seite=profile", [1280], async (s) => {
    await s.locator(".profilzeile").nth(2).click({ button: "right" });
    await s.getByRole("menuitem", { name: "Löschen" }).click();
  }],
  ["neu-wege", "seite=profile", [1000, 1280], klick("text=Erstellen")],
  ["neu-wege-englisch", "seite=profile&sprache=en&neu=wege", [1000]],
  ["neu-eigen", "seite=profile&neu=eigen", [1000, 1280, 1600]],
  ["neu-eigen-blau", "seite=profile&neu=eigen&farbe=blau", [1280]],
  ["neu-eigen-englisch", "seite=profile&neu=eigen&sprache=en", [1000]],
  ["neu-eigen-voll", "seite=profile&neu=eigen", [1000, 1280], async (s) => {
    await s.getByRole("textbox", { name: "Name", exact: true }).fill("Ein sehr langer Profilname, der so gerade eben noch erlaubt ist");
    await s.getByRole("button", { name: "Bild als Symbol wählen" }).click();
    await s.getByRole("switch", { name: "Auch Vorabversionen zeigen" }).click();
    await s.getByRole("option", { name: "26.4", exact: true }).or(s.getByRole("option").first()).first().click();
    await s.getByRole("button", { name: "Mehr Einstellungen" }).click();
    await s.getByRole("button", { name: "Gruppe: Keine Gruppe" }).click();
    await s.getByRole("menuitemradio", { name: "Neue Gruppe" }).or(s.getByRole("menuitem", { name: "Neue Gruppe" })).click();
    await s.getByRole("textbox", { name: "Neue Gruppe" }).fill("Freunde");
    await s.getByRole("switch", { name: "Gemeinsamer Ordner" }).click();
    await s.getByRole("switch", { name: "Eigener Arbeitsspeicher" }).click();
  }],
  ["neu-launcher", "seite=profile&neu=launcher", [1000, 1280], (s) => s.getByRole("checkbox", { name: /^Alle aus Prism/ }).click()],
  ["neu-launcher-laedt", "seite=profile&neu=launcher&umzug=laedt", [1280]],
  ["neu-launcher-leer", "seite=profile&neu=launcher&umzug=leer", [1280], (s) => s.getByText("Nichts gefunden").waitFor()],
  ["neu-launcher-fehler", "seite=profile&neu=launcher&umzug=fehler", [1280], (s) => s.locator(".fehlerkasten").waitFor()],
  ["neu-launcher-viele", "seite=profile&neu=launcher&umzug=viele", [1280], (s) => s.getByRole("checkbox", { name: /^Alle aus Prism/ }).waitFor()],
  ["neu-launcher-keine-treffer", "seite=profile&neu=launcher&umzug=viele", [1280], (s) => s.locator("dialog").getByRole("searchbox").fill("gibt es nicht")],
  ["neu-launcher-vorschau", "seite=profile&neu=launcher", [1000, 1280], umzugAnsehen],
  ["neu-launcher-vorschau-unten", "seite=profile&neu=launcher", [1280], async (s) => {
    await umzugAnsehen(s);
    await s.locator("dialog .dialog-inhalt").evaluate((e) => e.scrollTo(0, 9999));
  }],
  ["neu-launcher-laeuft", "seite=profile&neu=launcher&steht=1", [1280], async (s) => {
    await s.getByRole("checkbox", { name: /^Alle aus Prism/ }).click();
    await s.getByRole("button", { name: /ansehen$/ }).click();
    await s.getByRole("button", { name: "3 Profile übernehmen" }).click();
    await s.waitForTimeout(800);
  }],
  ["neu-pack", "seite=profile&neu=pack", [1000, 1280], (s) => s.locator(".packkopf").waitFor()],
  ["neu-pack-heikel", "seite=profile&neu=heikel", [1280], (s) => s.locator(".packkopf").waitFor()],
  ["neu-pack-liest", "seite=profile&neu=packliest", [1280], (s) => s.locator("dialog").waitFor()],
  ["neu-pack-fehler", "seite=profile&neu=packfehler", [1280], (s) => s.locator("dialog .fehlerkasten").waitFor()],
  ["neu-pack-von-aussen", "von=paket", [1280], (s) => s.locator(".packkopf").waitFor()],
  ["neu-duplizieren", "seite=profile", [1000, 1280], ausMenue("Duplizieren")],
  ["neu-duplizieren-laeuft", "seite=profile&zustand=laeuft&steht=1", [1280], async (s) => {
    await ausMenue("Duplizieren", 1)(s);
    await s.locator("dialog").getByRole("button", { name: "Duplizieren" }).click();
  }],
  ["neu-export", "seite=profile", [1000, 1280], ausMenue("Exportieren")],
  ["neu-export-welt", "seite=profile&lang=1", [1000, 1280], async (s) => {
    await ausMenue("Exportieren", 1)(s);
    await s.getByRole("button", { name: "saves aufklappen" }).click();
    await s.getByRole("checkbox", { name: "Baustelle mit Papa" }).click();
  }],
  ["neu-export-laeuft", "seite=profile&steht=1", [1280], async (s) => {
    await ausMenue("Exportieren")(s);
    await s.getByRole("button", { name: "Speichern unter" }).click();
    await s.locator(".packstand").scrollIntoViewIfNeeded();
  }],
  ["neu-export-englisch", "seite=profile&sprache=en", [1000], ausMenue("Export")],
  ["ablage-profil", "seite=profil", [1000, 1280], ziehen("neue-mod.jar", "Welt vom Server")],
  ["ablage-pack", "", [1280], ziehen("frische-brise.salamipack")],
  ["ablage-falsch", "seite=profile", [1280], ziehen("neue-mod.jar")],
  ["ablage-skins", "seite=skins", [1280], ziehen("skin.png")],
  ["ablage-im-dialog", "seite=profile&neu=eigen", [1280], async (s) => {
    await s.locator(".neuform").waitFor();
    await ziehen("neue-mod.jar")(s);
  }],
  ["ablage-laeuft", "seite=profil&steht=1", [1280], (s) => s.evaluate(() => window.ablage("abgelegt", ["neue-mod.jar"]))],
  ["ablage-hinweise", "seite=profile", [1280], (s) => s.evaluate(() => window.ablage("abgelegt", ["neue-mod.jar", "skin.png", "notiz.txt"]))],
  ["profile-filter", "seite=profile&zustand=viele", [1280], async (s) => {
    await s.getByRole("button", { name: /^Versionen/ }).click();
    await s.getByRole("menuitemcheckbox", { name: /^26\.3/ }).click();
    await s.getByRole("menuitemcheckbox", { name: /^1\.21/ }).click();
  }],
  ["profile-keine-treffer", "seite=profile", [1280], (s) => s.getByRole("searchbox").fill("gibt es nicht")],
  ["profil-mods", "seite=profil", [1000, 1280, 1600]],
  ["profil-blau", "seite=profil&profil=4&farbe=blau", [1280]],
  ["profil-englisch", "seite=profil&profil=4&sprache=en", [1000, 1280]],
  ["profil-langer-name", "seite=profil&lang=1", [1000, 1280]],
  ["profil-auswahl", "seite=profil", [1000, 1280], klick(".izeile .haken >> nth=1", ".izeile .haken >> nth=3")],
  ["profil-menue", "seite=profil", [1280], (s) => s.locator(".izeile").nth(2).click({ button: "right" })],
  ["profil-kopfmenue", "seite=profil&profil=4", [1280], klick(".pkopf-knoepfe > .symbolknopf")],
  ["profil-tausend", "seite=profil&menge=1000", [1280]],
  ["profil-keine-treffer", "seite=profil", [1280], (s) => s.getByRole("searchbox").fill("gibt es nicht")],
  ["profil-inhalt-leer", "seite=profil&inhalt=leer", [1000, 1280]],
  ["profil-inhalt-laedt", "seite=profil&inhalt=laedt", [1280]],
  ["profil-inhalt-fehler", "seite=profil&inhalt=fehler", [1280]],
  ["profil-laeuft", "seite=profil&zustand=laeuft", [1280]],
  ["profil-version", "seite=profil", [1280], klick(".versionsknopf >> nth=1", ".versionsliste [role=option] >> nth=2")],
  ["profil-loeschen", "seite=profil", [1280], klick("[aria-label='Alle auswählen'], .izeile .haken >> nth=0", "[aria-label='Alle auswählen']", ".wahlleiste [data-stufe=gefahr]")],
  ["profil-shader", "seite=profil&art=shader", [1280]],
  ["profil-salami", "seite=profil&art=salami", [1000, 1280]],
  ["profil-salami-forge", "seite=profil&profil=6&art=salami", [1280]],
  ["profil-durchsuchen", "seite=profil&reiter=durchsuchen", [1000, 1280]],
  ["profil-welten", "seite=profil&reiter=welten", [1000, 1280]],
  ["profil-welten-leer", "seite=profil&reiter=welten&inhalt=leer", [1280]],
  ["profil-welten-fehler", "seite=profil&reiter=welten&inhalt=fehler", [1280]],
  ["profil-server-neu", "seite=profil&reiter=welten", [1280], klick(".werkzeug-ende .knopf", "[role=menuitem] >> nth=0")],
  ["profil-welt-kopieren", "seite=profil&reiter=welten", [1280], klick(".wzeile .symbolknopf >> nth=0", "[role=menuitem] >> nth=0")],
  ["profil-screenshots", "seite=profil&reiter=screenshots", [1000, 1280, 1600]],
  ["profil-screenshots-auswahl", "seite=profil&reiter=screenshots&farbe=blau", [1280], async (s) => {
    await s.locator(".bildkachel").nth(1).hover();
    await s.locator(".bildkachel .haken").nth(1).click();
    await s.locator(".bildkachel .haken").nth(2).click();
  }],
  ["profil-screenshots-leer", "seite=profil&reiter=screenshots&inhalt=leer", [1280]],
  ["profil-bild-gross", "seite=profil&reiter=screenshots", [1000, 1280], klick(".bildkachel > button >> nth=4")],
  ["profil-logs", "seite=profil&reiter=logs", [1000, 1280]],
  ["profil-einst-allgemein", "seite=profil&profil=3", [1000, 1280], klick("text=Einstellungen >> nth=-1")],
  ["profil-einst-installation", "seite=profil&profil=4", [1280], klick(".pkopf-knoepfe .knopf >> nth=0", "#einst-installation")],
  ["profil-einst-java", "seite=profil", [1000, 1280], async (s) => {
    await klick(".pkopf-knoepfe .knopf >> nth=0", "#einst-java", ".einst .schalter", "text=Java auf dem Computer suchen")(s);
    await s.locator(".javaliste").waitFor();
  }],
  ["profil-einst-fenster", "seite=profil", [1280], klick(".pkopf-knoepfe .knopf >> nth=0", "#einst-fenster", ".einst .schalter >> nth=1")],
  ["profil-einst-salami", "seite=profil", [1280], klick(".pkopf-knoepfe .knopf >> nth=0", "#einst-salami")],
  ["profil-wechseln", "seite=profil", [1000, 1280], klick(".chip >> nth=0")],
  ["profil-wechseln-pruefen", "seite=profil", [1280], async (s) => {
    await klick(".chip >> nth=0", ".versionswahl [role=option] >> nth=1", "text=Weiter")(s);
    await s.locator(".planliste").waitFor();
  }],
  ["profil-modpack", "seite=profil&profil=4", [1280], klick(".chip >> nth=2")],
  ["profil-exportieren", "seite=profil", [1280], klick(".pkopf-knoepfe > .symbolknopf", "text=Exportieren")],
  ["konten", "", [1280], klick(".kontoknopf")],
  ["skins", "seite=skins", [1000, 1280, 1600]],
  ["skins-anderer", "seite=skins&farbe=blau", [1280], klick(".skinkarte >> nth=2")],
  ["skins-englisch", "seite=skins&sprache=en&lang=1&skins=60", [1000]],
  ["skins-langer-name", "seite=skins&lang=1", [1280]],
  ["skins-capes", "seite=skins", [1000, 1280], klick("[role=radio] >> nth=1", ".skinkarte >> nth=1")],
  ["skins-capes-leer", "seite=skins&skins=ohnecapes", [1280], klick("[role=radio] >> nth=1")],
  ["skins-bremst", "seite=skins&skins=bremst", [1000], async (s) => {
    await s.locator(".skinkarte").nth(2).click();
    await s.getByRole("button", { name: "Tragen", exact: true }).click();
    await s.waitForSelector(".fehlerkasten");
  }],
  ["skins-fremd", "seite=skins&skins=fremd", [1280]],
  ["skins-leer", "seite=skins&skins=leer", [1280]],
  ["skins-laedt", "seite=skins&skins=laedt", [1280]],
  ["skins-fehler", "seite=skins&skins=fehler", [1280]],
  ["skins-keine-treffer", "seite=skins", [1280], (s) => s.getByRole("searchbox").fill("gibt es nicht")],
  ["skins-abgemeldet", "seite=skins&zustand=abgemeldet", [1280], klick("text=Ohne Konto umsehen", "[role=radio] >> nth=1")],
  ["skins-neu", "seite=skins", [1280], klick("[data-neu]")],
  ["skins-aendern", "seite=skins", [1280], klick("[aria-label^='Metzger umbenennen']")],
  ["skins-loeschen", "seite=skins", [1280], klick("[aria-label='Metzger löschen']")],
  ["logs", "seite=logs&zustand=laeuft", [1000, 1280, 1600]],
  ["logs-suche", "seite=logs&zustand=laeuft&zeilen=5000", [1280], async (s) => {
    await s.getByRole("searchbox").fill("overloaded");
    await s.keyboard.press("Enter");
    await s.getByRole("button", { name: "Thread zeigen" }).click();
  }],
  ["logs-umbruch", "seite=logs&zustand=laeuft&zeilen=300&farbe=blau", [1000], klick("[aria-label='Lange Zeilen umbrechen']", ".logstufen button >> nth=0")],
  ["logs-englisch", "seite=logs&zustand=laeuft&sprache=en&lang=1", [1000]],
  ["logs-absturz", "seite=logs&zustand=absturz", [1280], async (s) => {
    await s.locator("dialog[open]").waitFor();
    await s.keyboard.press("Escape");
  }],
  ["logs-keine-treffer", "seite=logs&zustand=laeuft", [1280], (s) => s.getByRole("searchbox").fill("gibt es nicht")],
  ["logs-geleert", "seite=logs&zustand=laeuft", [1280], klick("[aria-label='Anzeige leeren']")],
  ["logs-hochladen", "seite=logs&zustand=laeuft", [1280], klick("text=Hochladen")],
  ["logs-leer", "seite=logs", [1280]],
  ["logs-fehler", "seite=logs&zustand=laeuft&logfehler=1", [1280]],
  ["mods", "seite=mods", [1000, 1280, 1600]],
  ["mods-blau", "seite=mods&farbe=blau&gemerkt=1", [1280], klick(".modmerk")],
  ["mods-englisch", "seite=mods&sprache=en", [1000]],
  ["mods-packs", "seite=mods", [1280], klick("[role=tab] >> nth=0")],
  ["mods-shader-filter", "seite=mods", [1280], async (s) => {
    await s.getByRole("tab", { name: "Shader" }).click();
    await s.getByRole("checkbox", { name: "26.3", exact: true }).click();
    await s.getByRole("button", { name: "Merkmale" }).click();
  }],
  ["mods-weit-unten", "seite=mods", [1280], async (s) => {
    await s.locator("[data-name]").first().waitFor();
    for (let i = 0; i < 12; i++) {
      // Ohne angefordertes Bild kommt das Rollen im Testbrowser nicht an.
      await s.locator(".modliste").evaluate((l) => (l.scrollTo(0, l.scrollHeight), new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
      await s.waitForTimeout(200);
    }
  }],
  ["mods-keine-treffer", "seite=mods", [1280], async (s) => {
    await s.getByRole("checkbox", { name: "26.3", exact: true }).click();
    await s.getByRole("searchbox").first().fill("gibt es nicht");
    await s.waitForSelector(".zustand");
  }],
  ["mods-laedt", "seite=mods&mods=laedt", [1280]],
  ["mods-fehler", "seite=mods&mods=fehler", [1280]],
  ["mods-offline", "seite=mods&mods=offline", [1280], async (s) => {
    await s.waitForSelector(".zustand");
    await s.context().setOffline(true);
  }],
  ["mods-ohne-schluessel", "seite=mods&mods=schluessel", [1280], klick("[role=radio]:has-text('CurseForge')")],
  ["mods-nachladen-fehler", "seite=mods&mods=mehrfehler", [1280], (s) => s.locator(".modliste").evaluate((l) => l.scrollTo(0, 99999))],
  ["mods-im-profil", "seite=mods&ziel=1", [1000, 1280]],
  ["mods-laden", "seite=mods&ziel=1&steht=1", [1280], async (s) => {
    await s.getByRole("button", { name: "Simple Voice Chat installieren" }).click();
    await s.waitForSelector("dialog[open]");
    await s.locator("dialog [data-stufe=haupt]").click();
    await s.waitForTimeout(1200);
  }],
  ["mod-ziel", "seite=mods", [1000, 1280], klick("[aria-label='Sodium installieren']")],
  ["mod-ziel-neu", "seite=mods", [1280], klick("[aria-label='Sodium installieren']", "text=Neues Profil")],
  ["mod-plan", "seite=mods&ziel=1&projekt=minikarte", [1280], klick(".modkoerper-knoepfe .knopf")],
  ["mod-shaderplan", "seite=mods&ziel=1&projekt=morgentau", [1280], klick(".modkoerper-knoepfe .knopf")],
  ["mod-pack", "seite=mods&projekt=frische-brise", [1280], async (s) => {
    await s.locator(".modkoerper-knoepfe .knopf").click();
    await s.waitForSelector(".packkopf");
  }],
  ["mod-pack-unsicher", "seite=mods&projekt=dunkelwald", [1280], async (s) => {
    await s.locator(".modkoerper-knoepfe .knopf").click();
    await s.waitForSelector(".packkopf");
  }],
  ["mod-detail", "seite=mods&projekt=sodium", [1000, 1280, 1600]],
  ["mod-detail-englisch", "seite=mods&projekt=brotzeit&sprache=en&lang=1&farbe=blau", [1000]],
  ["mod-detail-unten", "seite=mods&projekt=sodium", [1280], (s) => s.locator(".modrolle").evaluate((l) => l.scrollTo(0, 99999))],
  ["mod-versionen", "seite=mods&projekt=sodium&versionen=1", [1000, 1280], klick(".modversion-auf >> nth=1")],
  ["mod-galerie", "seite=mods&projekt=sodium", [1280], klick(".modgalerie li button >> nth=1")],
  ["mod-detail-fehler", "seite=mods&projekt=sodium&mods=detailfehler", [1280]],
  ["mod-detail-fehlt", "seite=mods&projekt=weg", [1280]],
  ["einstellungen", "", [1000, 1280, 1600], klick("[aria-label=Einstellungen]")],
  ["einstellungen-erklaert", "farbe=blau", [1280], klick("[aria-label=Einstellungen]", ".ealle")],
  ["einstellungen-spiel", "", [1280], klick("[aria-label=Einstellungen]", "#e-spiel")],
  ["einstellungen-gemeinsam", "", [1280], klick("[aria-label=Einstellungen]", "#e-gemeinsam")],
  ["einstellungen-satz", "zustand=viele", [1280], klick("[aria-label=Einstellungen]", "#e-gemeinsam", "[aria-label='Meine Tasten ändern']")],
  ["einstellungen-konten", "", [1280], klick("[aria-label=Einstellungen]", "#e-konten")],
  ["einstellungen-daten", "", [1000, 1280], klick("[aria-label=Einstellungen]", "#e-daten")],
  ["einstellungen-daten-unten", "", [1280], async (s) => {
    await klick("[aria-label=Einstellungen]", "#e-daten")(s);
    await s.getByText("Vorschaubilder").first().scrollIntoViewIfNeeded();
    await s.locator(".eblatt").evaluate((e) => e.scrollTo(0, 9999));
  }],
  ["einstellungen-daten-leer", "daten=leer", [1280], klick("[aria-label=Einstellungen]", "#e-daten")],
  ["einstellungen-daten-fehler", "daten=fehler", [1280], klick("[aria-label=Einstellungen]", "#e-daten")],
  ["einstellungen-daten-laedt", "daten=laedt", [1280], klick("[aria-label=Einstellungen]", "#e-daten")],
  ["einstellungen-erweitert", "", [1280], klick("[aria-label=Einstellungen]", "#e-erweitert")],
  ["einstellungen-ueber", "", [1280], klick("[aria-label=Einstellungen]", "#e-ueber")],
  ["einstellungen-suche", "", [1280], async (s) => {
    await klick("[aria-label=Einstellungen]")(s);
    await s.locator(".eseite input").fill("speicher");
  }],
  ["einstellungen-keine-treffer", "", [1280], async (s) => {
    await klick("[aria-label=Einstellungen]")(s);
    await s.locator(".eseite input").fill("gibt es nicht");
  }],
  ["einstellungen-englisch", "sprache=en", [1000], klick("[aria-label=Settings]", "#e-daten", ".ealle")],
  ["willkommen", "zustand=abgemeldet", [1000, 1280, 1600]],
  ["willkommen-englisch", "zustand=abgemeldet&sprache=en", [1000]],
  ["willkommen-wartet", "zustand=abgemeldet&steht=1", [1280], async (s) => {
    await s.locator(".willkommen-anmelden").click();
    await s.waitForTimeout(350);
  }],
  ["willkommen-fehler", "zustand=abgemeldet&anmeldefehler=1", [1280], async (s) => {
    await s.locator(".willkommen-anmelden").click();
    await s.waitForSelector(".fehlerkasten");
  }],
  ["willkommen-kinderkonto", "zustand=abgemeldet&anmeldefehler=kinderkonto", [1000, 1280], async (s) => {
    await s.locator(".willkommen-anmelden").click();
    await s.waitForSelector(".schritte");
  }],
  ["datenfehler", "zustand=datenfehler", [1280]],
  // Runde 3: neue und veränderte Dialoge
  ["r3-absturz-mod", "zustand=absturz&grund=mod", [1280]],
  ["r3-absturz-zwei-englisch", "zustand=absturz&grund=zwei&sprache=en", [1000]],
  ["r3-absturz-unklar", "zustand=absturz&grund=unklar", [1280]],
  ["r3-absturz-hinweis", "zustand=absturz&grund=mod", [1280], async (s) => {
    await s.locator("dialog[open]").waitFor();
    await s.keyboard.press("Escape");
  }],
  ["r3-stoppen", "zustand=laeuft", [1280], klick(".startknopf")],
  ["r3-startknopf", "", [1280]],
  ["r3-spielen-laedt", "zustand=laedt", [1280]],
  ["r3-mod-gebraucht", "seite=profil", [1280], async (s) => {
    await s.locator(".izeile", { hasText: "Fabric API" }).getByRole("switch").click();
    await s.locator("dialog[open]").waitFor();
  }],
  ["r3-mod-geloescht", "seite=profil", [1280], async (s) => {
    await s.locator(".izeile", { hasText: "Iris" }).getByRole("button", { name: /^Mehr/ }).click();
    await s.getByRole("menuitem", { name: "Löschen" }).click();
    await s.locator("dialog .knopf").last().click();
    await s.locator(".meldung").waitFor();
  }],
  ["r3-welt-reparieren", "seite=profil&reiter=welten", [1280], (s) => s.getByRole("button", { name: /eparier/ }).first().click()],
  ["r3-sicherungen", "", [1280], async (s) => {
    await klick("[aria-label=Einstellungen]", "#e-daten")(s);
    await s.getByRole("button", { name: /^Sicherung vom/ }).first().click();
    await s.locator(".meldung").waitFor();
  }],
  ["r3-eigenes-profil", "seite=profile&neu=eigen", [1280]],
  ["r3-eigenes-profil-mehr", "seite=profile&neu=eigen", [1280], (s) => s.getByRole("button", { name: "Mehr Einstellungen" }).click()],
  ["r3-capes", "seite=skins", [1280], klick("[role=radio] >> nth=1")],
  ["r3-dialogfarbe", "seite=profile&farbe=lila", [1280], ausMenue("Löschen")],
  ["r3-ziel", "seite=mods", [1280], klick("[aria-label='Sodium installieren']")],
];

const browser = await oeffnen();
for (const [name, frage, breiten, vorher] of LISTE) {
  if (!name.includes(muster)) continue;
  for (const b of breiten) {
    const seite = await browser.newPage({ viewport: { width: b, height: M[b] }, locale: "de-DE" });
    await ohneNeuladen(seite);
    seite.on("pageerror", (e) => console.log(`${name}-${b}: ${e.message}`));
    seite.on("console", (m) => ["error", "warning"].includes(m.type()) && console.log(`${name}-${b}: ${m.text().slice(0, 300)}`));
    await seite.goto(`http://127.0.0.1:${PORT}/?${frage}`);
    await seite.waitForSelector(".startknopf, .zustand, .willkommen, .logansicht, .skinseite, .modsuche, .moddetail, .einschalten, .freunde, .quests", { timeout: 90000 });
    await seite.evaluate(() => document.fonts.ready);
    if (vorher) await vorher(seite);
    await seite.waitForTimeout(frage.includes("zustand") ? 1700 : 500);
    const breiter = await seite.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (breiter) console.log(`${name}-${b}: Seite ist breiter als das Fenster`);
    await seite.screenshot({ path: `${ziel}/${name}-${b}.png` });
    await seite.close();
  }
}
await browser.close();
