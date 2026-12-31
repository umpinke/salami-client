/** node --test scripts/emotes/gelenk.test.mjs      Prüfwerte neu schreiben: SCHREIBEN=1 davor */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import * as g from "./gelenk.mjs";

const nah = (a, b, wie = 1e-6, was = "") => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < wie, `${was} ${a} ≠ ${b}`));
const zahl = (() => { let s = 7; return (von, bis) => { s = (s * 16807) % 2147483647; return von + ((bis - von) * s) / 2147483647; }; })();
const GLIEDER = Object.keys(g.TEILE);

test("Winkel hin und zurück", () => {
  for (let i = 0; i < 200; i++) { const m = g.winkel([zahl(-180, 180), zahl(-90, 90), zahl(-180, 180)]); nah(g.winkel(g.winkelAus(m)), m, 1e-5); }
  for (const y of [90, -90]) { const m = g.winkel([30, y, 50]); nah(g.winkel(g.winkelAus(m)), m, 1e-5, "senkrecht"); }
});
test("Unterarm nach vorn, Unterschenkel nach hinten, +90 zur Mitte", () => {
  const ende = (teil, bend) => g.punkt(g.glied(teil, [0, 0, 0], g.biegung(teil, bend)).haupt, [g.knickpunkt(teil)[0], 10, 0]);
  assert.ok(ende("right_arm", 90)[2] < -5 && ende("left_arm", 90)[2] < -5);
  assert.ok(ende("right_leg", 90)[2] > 3 && ende("left_leg", 90)[2] > 3);
  assert.ok(ende("right_arm", [90, 90])[0] > -1 && ende("left_arm", [90, 90])[0] < 1);
});
test("Oberarm bleibt, wo er ohne Biegung wäre", () => {
  for (const teil of GLIEDER) for (let i = 0; i < 20; i++) {
    const rot = [zahl(-180, 180), zahl(-90, 90), zahl(-90, 90)], bieg = g.biegung(teil, [zahl(0, 130), zahl(-180, 180)]);
    const { haupt, neben } = g.glied(teil, rot, bieg), v = [1, 1, 1];
    nah(g.punkt(g.dann(haupt, neben), v), g.punkt(g.glied(teil, rot).haupt, v), 1e-9);
  }
});
test("Der Knick ist dicht: beide Hälften treffen sich auf jeder Kante", () => {
  for (const teil of GLIEDER) for (const w of [g.TEILE[teil].wuerfel, g.TEILE[teil].wuerfel.map((v, i) => v + (i < 3 ? -0.25 : 0.25))]) {
    const e = g.knickpunkt(teil), q = g.biegeDrehung(g.biegung(teil, [110, 35])), neben = g.umPunkt(g.um(q), e);
    for (const f of g.gliedNetz(w, e, q).filter((f) => f.haelfte === "other")) {
      // Kante der Nebenhälfte liegt auf der Geraden ihrer Würfelkante
      const [k, , , oben] = f.ecken, r = g.dreh(neben.r, [0, 1, 0]), d = k.map((v, i) => v - oben[i]), l = Math.hypot(...d);
      nah(d.map((v) => v / l), r, 1e-6, "Kante");
    }
  }
});
test("Rumpf: Ring an der Taille passt zur Hüfte", () => {
  const rot = [50, 35, 20], neben = g.taille(rot).neben, r = g.dreh(neben.r, [0, 1, 0]);
  for (const f of g.rumpfNetz(g.LEIB, rot).filter((f) => f.haelfte === "other")) {
    const d = f.ecken[3].map((v, i) => v - f.ecken[0][i]), l = Math.hypot(...d);
    nah(d.map((v) => v / l), r, 1e-6);
  }
  nah(g.rumpfNetz(g.LEIB, rot)[0].ecken[0], [-4, 0, -2], 1e-9, "oben fest");
});
test("Zerlegen: Kippen hat keine Drehung um die Hochachse mehr", () => {
  const { kipp, hoch } = g.zerlege(g.winkel([40, 30, -15]));
  assert.ok(Math.abs(g.zerlege(kipp).hoch) < 1e-6);
  nah(g.mal(kipp, g.achse([0, 1, 0], hoch)), g.winkel([40, 30, -15]), 1e-9);
});
test("Greifen trifft erreichbare Ziele, Gelenk zeigt in die gewünschte Richtung", () => {
  for (const teil of GLIEDER) for (let i = 0; i < 60; i++) {
    const rot = [zahl(-120, 60), zahl(-40, 40), zahl(-40, 40)], grad = zahl(12, 120), e = g.knickpunkt(teil);
    const l = g.glied(teil, rot, g.biegung(teil, grad)), ziel = g.punkt(l.haupt, [e[0], g.ENDE[teil], 0]);
    const s = g.punkt(l.haupt, e), mitte = g.punkt(g.glied(teil, rot).haupt, [e[0], 0, 0]);
    const da = g.greife(teil, ziel, s.map((v, j) => v - (ziel[j] + mitte[j]) / 2));
    assert.ok(da.daneben < 0.02, `${teil} ${da.daneben}`);
    assert.ok(Math.abs(da.grad - grad) < 0.5);
  }
});

const DATEI = new URL("./gelenk-pruefwerte.json", import.meta.url);
function werte() {
  const rund = (x) => (Array.isArray(x) ? x.map(rund) : Math.round(x * 1e5) / 1e5 + 0);
  const flach = (l) => rund([...l.r, ...l.p]);
  const glieder = [], rumpf = [];
  const faelle = [[[0, 0, 0], 0], [[0, 0, 0], 90], [[-90, 0, 0], 60], [[-120, 25, 10], [110, 90]], [[30, -20, 40], [45, -90]], [[15, 60, -70], [130, 35]]];
  for (const part of GLIEDER) for (const [rot, bend] of faelle) {
    const bieg = g.biegung(part, bend), l = g.glied(part, rot, bieg), e = g.knickpunkt(part);
    glieder.push({ part, rot, bend, vector: rund(bieg), pose: flach(l.haupt), other: flach(l.neben), mesh: g.gliedNetz(g.TEILE[part].wuerfel, e, g.biegeDrehung(bieg)).map((f) => ({ side: f.seite, half: f.haelfte, corners: rund(f.ecken), v: rund(f.v) })) });
  }
  for (const rot of [[0, 0, 0], [60, 0, 0], [-30, 0, 0], [0, 45, 0], [0, 0, 40], [50, 35, 20], [90, -20, -10]]) {
    const l = g.taille(rot);
    rumpf.push({ rot, pose: flach(l.haupt), other: flach(l.neben), mesh: g.rumpfNetz(g.LEIB, rot).map((f) => ({ side: f.seite, half: f.haelfte, corners: rund(f.ecken), v: rund(f.v) })) });
  }
  return { _comment: "Prüfwerte zu gelenk.mjs. pose/other: 3×3-Drehung zeilenweise, dann Verschiebung. Seiten und Reihenfolge der Ecken wie dort.", limbs: glieder, waist: rumpf };
}
test("Prüfwerte stimmen noch", () => {
  if (process.env.SCHREIBEN) writeFileSync(DATEI, JSON.stringify(werte()).replaceAll('{"part"', '\n{"part"').replaceAll('{"rot"', '\n{"rot"') + "\n");
  assert.deepEqual(JSON.parse(readFileSync(DATEI, "utf8")), JSON.parse(JSON.stringify(werte())));
});
