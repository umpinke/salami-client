import type { Nachricht } from "../../bruecke/dienste";
import type { Id } from "../../bruecke/typen";
import type { Sprache } from "../../sprache";
import type { Texte } from "../../sprache/de";

export type Stueck = { text: string; link?: undefined } | { text: string; link: string };

/** Fremder Text bleibt Text. Nur ganze https-Adressen werden anklickbar; ein Satzzeichen am Ende gehört nicht dazu. */
export function stuecke(text: string): Stueck[] {
  const raus: Stueck[] = [];
  let ab = 0;
  for (const fund of text.matchAll(/https:\/\/[^\s<>"'`]+/gi)) {
    let roh = fund[0].replace(/[.,;:!?…]+$/, "");
    // „(siehe https://…)“: Die Klammer zu gehört zum Satz, außer die Adresse hat selbst eine.
    if (roh.endsWith(")") && !roh.includes("(")) roh = roh.slice(0, -1);
    let link: string;
    try {
      const u = new URL(roh);
      // Name und Passwort in der Adresse sollen nur täuschen: „https://minecraft.net@böse.example“
      if (u.protocol !== "https:" || u.username || u.password || !u.hostname.includes(".")) continue;
      link = u.href;
    } catch {
      continue;
    }
    if (fund.index > ab) raus.push({ text: text.slice(ab, fund.index) });
    raus.push({ text: roh, link });
    ab = fund.index + roh.length;
  }
  if (ab < text.length) raus.push({ text: text.slice(ab) });
  return raus;
}

export type Zeile = { art: "tag"; tag: string; id: string } | { art: "nachricht"; nachricht: Nachricht; eigene: boolean; neuerBlock: boolean };

const mitternacht = (zeit: number) => new Date(zeit).setHours(0, 0, 0, 0);

export function tagesname(zeit: number, t: Texte, sprache: Sprache, jetzt = Date.now()): string {
  const tage = Math.round((mitternacht(jetzt) - mitternacht(zeit)) / 86_400_000);
  if (tage <= 0) return t.gemein.chat.heute;
  if (tage === 1) return t.gemein.chat.gestern;
  return new Intl.DateTimeFormat(sprache, tage < 7 ? { weekday: "long" } : { weekday: "short", day: "numeric", month: "long" }).format(zeit);
}

/** Nachrichten mit einer Zeile je Tag dazwischen */
export function zeilen(liste: Nachricht[], ich: Id, t: Texte, sprache: Sprache): Zeile[] {
  const raus: Zeile[] = [];
  let tag = 0;
  let von: Id | null = null;
  for (const nachricht of liste) {
    const heute = mitternacht(nachricht.zeit);
    if (heute !== tag) {
      raus.push({ art: "tag", tag: tagesname(nachricht.zeit, t, sprache), id: `tag-${heute}` });
      von = null;
    }
    raus.push({ art: "nachricht", nachricht, eigene: nachricht.von === ich, neuerBlock: von !== null && von !== nachricht.von });
    tag = heute;
    von = nachricht.von;
  }
  return raus;
}
