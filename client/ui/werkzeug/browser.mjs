import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { chromium } from "playwright-core";

export const PORT = process.env.SALAMI_PORT ?? 1440;

/** Vorhandenes Chromium aus dem Nutzerverzeichnis, nichts wird nachgeladen */
export async function oeffnen(args = []) {
  const lager = `${homedir()}/.cache/ms-playwright`;
  const ordner = (await readdir(lager)).filter((n) => n.startsWith("chromium_headless_shell")).sort().at(-1);
  return chromium.launch({ executablePath: `${lager}/${ordner}/chrome-headless-shell-linux64/chrome-headless-shell`, args });
}

/** Vite lädt sonst mitten im Ablauf neu, wenn jemand nebenan eine Datei speichert. */
export const ohneNeuladen = (seite) => seite.routeWebSocket(/./, () => {});
