/** Bild ohne WebGL: Vorderansicht des Skins, darauf und dahinter die Flächen der Teile */
import type { Bewegungsspur, Emote, Spuren } from "../../../bruecke/dienste";
import type { Arme } from "../../../bruecke/typen";
import { bildLaden, flachesBild, leinwand, type Leinwand } from "../../../skin3d/textur";
import type { Blick } from "./ausschnitt";
import { standzeit } from "./bewegung";
import { Puppe, type Stueck } from "./puppe";

/** Dasselbe Emote ohne Ellbogen, Knie und Taille: Die Haut ist hier ein gerades Vorderbild, daran sollen Hut, Gürtel und Requisiten sitzen. */
export function ohneGelenke(e: Emote): Emote {
  const gestreckt = (s: Bewegungsspur): Bewegungsspur => ({ ...s, keys: s.keys.map((k) => ({ ...k, bend: undefined })) });
  const tracks: Spuren = Object.fromEntries(Object.entries(e.tracks).map(([teil, s]) => [teil, gestreckt(s)]));
  return { ...e, waist: undefined, tracks };
}

export async function flachMalen(skin: Leinwand, arme: Arme, stuecke: Stueck[], blick: Blick, breite = 300, hoehe = 268): Promise<string> {
  const p = new Puppe({ ohneBild: true });
  p.tragen(stuecke);
  p.bewegen(0);
  if (blick.art === "emote") {
    p.spielen(ohneGelenke(blick.emote));
    p.bewegen(0, { t: standzeit(blick.emote), kraft: 1 });
  }
  const flaechen = p.farbflaechen().map((f) => ({ ...f, z: f.ecken.reduce((s, e) => s + e.z, 0) / 4 }));
  flaechen.sort((a, b) => a.z - b.z);

  // Was gezeigt wird, soll ganz drauf; sonst Kopf bis Fuß.
  const nurKopf = blick.art === "stueck" && blick.stueck.art === "hat";
  let [links, rechts, unten, oben] = [-8, 8, nurKopf ? -5 : -24, 8];
  for (const { ecken } of flaechen) {
    for (const e of ecken) {
      links = Math.min(links, e.x);
      rechts = Math.max(rechts, e.x);
      unten = Math.min(unten, e.y);
      oben = Math.max(oben, e.y);
    }
  }
  const mass = Math.min(breite / (rechts - links + 2), hoehe / (oben - unten + 2));
  const [l, c] = leinwand(breite, hoehe);
  const x = (w: number) => breite / 2 + (w - (links + rechts) / 2) * mass;
  const y = (w: number) => hoehe / 2 - (w - (oben + unten) / 2) * mass;
  const malen = (vorn: boolean) => {
    for (const { ecken, farbe, z } of flaechen) {
      if (z > 0 !== vorn) continue;
      c.fillStyle = `rgb(${farbe.map((f) => Math.round(f * 255)).join(" ")})`;
      c.strokeStyle = c.fillStyle;
      c.lineWidth = 0.6;
      c.beginPath();
      ecken.forEach((e, i) => (i ? c.lineTo(x(e.x), y(e.y)) : c.moveTo(x(e.x), y(e.y))));
      c.closePath();
      c.fill();
      c.stroke();
    }
  };
  malen(false);
  const verwandelt = blick.art === "emote" && !!blick.emote.costume;
  if (!verwandelt) c.drawImage(await bildLaden(flachesBild(skin, arme)), x(-8), y(8), 16 * mass, 32 * mass);
  malen(true);
  p.weg();
  return l.toDataURL();
}
