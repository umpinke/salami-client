import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Group, Points, Raycaster, RawShaderMaterial, Vector3, type BufferGeometry, type Mesh } from "three";
import { expect, test } from "vitest";
import type { Beugung, Emote, Guertel, Vektor } from "../../../bruecke/dienste";
import { teile } from "../../../skin3d/koerper";
import { beugewert, koerperwert, spurwert, uhr, weg } from "./bewegung";
import { Biegehaut } from "./biegehaut";
import { ohneGelenke } from "./flach";
import { beugen, beugevektor, dreh, mal, punkt, taille, winkel, type Glied, type Knick, type Lage, type Matrix, type Seitenstueck, type Wuerfel } from "./gelenk";
import { Puppe } from "./puppe";
import { netz, raster } from "./wuerfel";

test("Kurven beginnen bei 0 und enden bei 1; „hold“ springt erst am Ende", () => {
  for (const k of ["sine", "linear", "in", "out", "back", "bounce", "hold"] as const) {
    expect(weg(k, 0)).toBeCloseTo(0);
    expect(weg(k, 1)).toBeCloseTo(1);
  }
  expect(weg("hold", 0.99)).toBe(0);
});

test("Schlüsselbilder: ohne Takt hält das letzte, mit Takt geht es zum ersten zurück", () => {
  const keys = [
    { t: 0, rot: [0, 0, 0] as [number, number, number] },
    { t: 1, rot: [90, 0, 0] as [number, number, number] },
  ];
  expect(spurwert({ keys, ease: "linear" }, 0.5)[0]).toBeCloseTo(45);
  expect(spurwert({ keys, ease: "linear" }, 9)[0]).toBe(90);
  expect(spurwert({ keys, ease: "linear", cycle: 2 }, 1.5)[0]).toBeCloseTo(45);
  expect(spurwert({ keys, ease: "linear", cycle: 2 }, 2.5)[0]).toBeCloseTo(45);
  expect(koerperwert({ keys: [{ t: 0, pos: [0, 0, 0] }, { t: 1, pos: [0, -4, 0], curve: "linear" }] }, 1)).toEqual({ pos: [0, -4, 0], rot: [0, 0, 0] });
});

test("Ein Emote blendet ein und aus und macht dann eine Pause", () => {
  const e: Emote = { id: "e", names: { en_us: "e" }, duration: 2, tracks: {} };
  expect(uhr(e, 0).kraft).toBe(0);
  expect(uhr(e, 1)).toEqual({ t: 1, kraft: 1 });
  expect(uhr(e, 2.1).kraft).toBeCloseTo(0.5);
  expect(uhr(e, 2.5).kraft).toBe(0);
  expect(uhr({ ...e, duration: undefined, loop: true }, 99)).toEqual({ t: 99, kraft: 1 });
});

test("Gleiche Nachbarn werden zu einer Fläche, der letzte Bildpunkt endet am Rand", () => {
  const t = { palette: {}, rows: ["aab", "aab", "ccc"] };
  expect(raster(t, 2.5, 3)).toEqual({ us: [0, 2, 2.5], vs: [0, 2, 3], zeichen: [["a", "b"], ["c", "c"]] });
  expect(raster({ ...t, fit: true }, 6, 6)).toMatchObject({ us: [0, 4, 6], vs: [0, 4, 6] });
});

test("Würfel stehen in der Lage der Figur: y nach oben, Gesicht nach vorn; Löcher fallen weg", () => {
  const n = netz([{ color: "#ffffff", at: [0, -8, 0], boxes: [[-1, -2, -4, 2, 2, 1]] }], undefined);
  expect(n.stellen.length).toBe(6 * 4 * 3);
  const achse = (i: number) => n.stellen.filter((_, k) => k % 3 === i);
  expect([Math.min(...achse(1)), Math.max(...achse(1))].map((x) => Math.round(x))).toEqual([8, 10]);
  expect([Math.min(...achse(2)), Math.max(...achse(2))].map((x) => Math.round(x))).toEqual([3, 4]);
  const l = netz([{ color: "#ffffff", texture: { front: "t" }, boxes: [[0, 0, 0, 2, 1, 1]] }], { t: { palette: { a: "#ff0000" }, rows: ["a."] } });
  expect([l.loecher, l.stellen.length]).toEqual([true, 6 * 4 * 3]);
});

// ---------------------------------------------------------------- Gelenke

interface Prueffall {
  part: Glied;
  rot: Vektor;
  bend: Beugung;
  vector: number[];
  pose: number[];
  other: number[];
  mesh: { side: string; half: string; corners: Vektor[]; v: number[] }[];
}
const WERTE = JSON.parse(readFileSync(resolve(import.meta.dirname, "../../../../../../scripts/emotes/gelenk-pruefwerte.json"), "utf8")) as { limbs: Prueffall[]; waist: Prueffall[] };
const AM_KOERPER: Record<Glied, [ansatz: Vektor, wuerfel: Wuerfel]> = {
  right_arm: [[-5, 2, 0], [-3, -2, -2, 1, 10, 2]],
  left_arm: [[5, 2, 0], [-1, -2, -2, 3, 10, 2]],
  right_leg: [[-1.9, 12, 0], [-2, 0, -2, 2, 12, 2]],
  left_leg: [[1.9, 12, 0], [-2, 0, -2, 2, 12, 2]],
};
const nah = (ist: number[], soll: number[]) => {
  expect(ist.length).toBe(soll.length);
  ist.forEach((w, i) => expect(Math.abs(w - (soll[i] ?? NaN))).toBeLessThan(1e-4));
};
const flach = ({ r, p }: Lage) => [...r, ...p];
const netzPruefen = (k: Knick, w: Wuerfel, soll: Prueffall["mesh"]) => {
  const ist = k.netz(w);
  expect(ist.map((s) => [s.seite, s.haelfte])).toEqual(soll.map((s) => [s.side, s.half]));
  ist.forEach((s, i) => nah([...s.ecken.flat(), ...s.v], [...(soll[i]?.corners.flat() ?? []), ...(soll[i]?.v ?? [])]));
};

test("Ellbogen, Knie und Taille rechnen wie die Vorlage", () => {
  expect([WERTE.limbs.length, WERTE.waist.length]).toEqual([24, 7]);
  for (const f of WERTE.limbs) {
    const [an, w] = AM_KOERPER[f.part];
    const b = beugevektor(f.part, f.bend);
    const k = beugen(f.part, b, w);
    const r = winkel(f.rot);
    nah(b, f.vector);
    nah(flach({ r: mal(r, k.haupt.r), p: dreh(r, k.haupt.p).map((x, i) => x + (an[i] ?? 0)) as Vektor }), f.pose);
    nah(flach(k.neben), f.other);
    netzPruefen(k, w, f.mesh);
  }
  for (const f of WERTE.waist) {
    const k = taille(f.rot);
    nah(flach(k.haupt), f.pose);
    nah(flach(k.neben), f.other);
    netzPruefen(k, [-4, 0, -2, 4, 12, 2], f.mesh);
  }
});

test("Zwischen zwei Beugungen mischt sich der Vektor, nicht Grad und Richtung", () => {
  const rot: Vektor = [0, 0, 0];
  const s = { ease: "linear" as const, keys: [{ t: 0, rot, bend: [90, 90] as Beugung }, { t: 1, rot, bend: [90, -90] as Beugung }, { t: 2, rot }] };
  nah(beugewert("right_arm", s, 0.5) ?? [], [0, 0]);
  nah(beugewert("right_arm", s, 1.5) ?? [], [0, 45]);
  expect(beugewert("right_arm", { keys: [{ t: 0, rot }] }, 0)).toBeNull();
});

/** Mitte aller farbigen Flächen, wieder in der Lage des Katalogs */
const mitte = (p: Puppe): number[] => {
  const ecken = p.farbflaechen().flatMap((f) => f.ecken);
  return [ecken.reduce((s, e) => s + e.x, 0), -ecken.reduce((s, e) => s + e.y, 0), -ecken.reduce((s, e) => s + e.z, 0)].map((x) => x / ecken.length);
};
const klotz = ([x, y, z]: Vektor) => [{ color: "#ffffff", boxes: [[x - 0.5, y - 0.5, z - 0.5, 1, 1, 1] as [number, number, number, number, number, number]] }];
const emote = (mehr: Partial<Emote>): Emote => ({ id: "e", names: { en_us: "e" }, duration: 1, tracks: {}, ...mehr });

test("Requisiten hängen am Unterarm oder an der Brust, mit „half“ an der anderen Hälfte", () => {
  const hier = (e: Emote) => {
    const p = new Puppe({ ohneBild: true });
    p.spielen(e);
    p.bewegen(0, { t: 0, kraft: 1 });
    return mitte(p);
  };
  const lage = (w: number[]): Lage => ({ r: w.slice(0, 9) as Matrix, p: w.slice(9) as Vektor });
  const hand: Vektor = [-1, 9, 0];
  for (const f of WERTE.limbs.filter((f) => f.part === "right_arm")) {
    const tracks = { right_arm: { keys: [{ t: 0, rot: f.rot, bend: f.bend }] } };
    const am = (half?: "upper" | "lower") => hier(emote({ tracks, props: [{ on: "right_arm", half, parts: klotz(hand) }] }));
    nah(am(), punkt(lage(f.pose), hand));
    nah(am("lower"), punkt(lage(f.pose), hand));
    nah(am("upper"), punkt(lage(f.pose), punkt(lage(f.other), hand)));
  }
  for (const f of WERTE.waist) {
    const waist = { keys: [{ t: 0, rot: f.rot }] };
    nah(hier(emote({ waist, props: [{ on: "body", parts: klotz([0, 2, -3]) }] })), punkt(lage(f.pose), [0, 2, -3]));
    nah(hier(emote({ waist, props: [{ on: "body", half: "lower", parts: klotz([0, 11, -3]) }] })), [0, 11, -3]);
    nah(hier(emote({ waist, props: [{ on: "head", parts: klotz([0, -4, -4]) }] })), punkt(lage(f.pose), [0, -4, -4]));
    nah(hier(emote({ waist, props: [{ on: "left_leg", parts: klotz([0, 6, 0]) }] })), [2, 18, 0]);
  }
});

test("Partikel kommen aus der Hälfte, die „half“ nennt", () => {
  const e = emote({
    tracks: { right_arm: { keys: [{ t: 0, rot: [-40, 10, 30], bend: [90, 30] }] } },
    waist: { keys: [{ t: 0, rot: [60, 20, 10] }] },
  });
  const quelle = (on: "right_arm" | "body", at: Vektor, half?: "upper" | "lower") => {
    const p = new Puppe({ ohneBild: true });
    // ohne Streuung, und „portal“ steigt nicht: der erste Funke liegt genau in der Quelle
    p.spielen({ ...e, particles: [{ kind: "portal", on, at, half, spread: 0 }] });
    p.bewegen(0, { t: 0, kraft: 1 });
    const orte: number[][] = [];
    p["blick"].traverseVisible((o) => {
      if (!(o instanceof Points)) return;
      const [st, gr] = ["position", "groesse"].map((n) => (o.geometry as BufferGeometry).getAttribute(n));
      for (let i = 0; i < (st?.count ?? 0); i++) if (gr?.getX(i)) orte.push([st?.getX(i) ?? NaN, -(st?.getY(i) ?? NaN), -(st?.getZ(i) ?? NaN)]);
    });
    expect(orte.length).toBe(1);
    return orte[0] ?? [];
  };
  const brust = taille([60, 20, 10]);
  const arm = beugen("right_arm", beugevektor("right_arm", [90, 30]), AM_KOERPER.right_arm[1]);
  const amArm = (v: Vektor) => punkt(brust.haupt, dreh(winkel([-40, 10, 30]), v).map((x, i) => x + (AM_KOERPER.right_arm[0][i] ?? 0)) as Vektor);
  const [hand, schulter, bauch]: Vektor[] = [[-1, 9, 1], [-1, 0, 1], [1, 11, -3]] as const;
  if (!hand || !schulter || !bauch) throw new Error("Stelle fehlt");
  nah(quelle("right_arm", hand), amArm(punkt(arm.haupt, hand)));
  nah(quelle("right_arm", hand, "lower"), amArm(punkt(arm.haupt, hand)));
  nah(quelle("right_arm", schulter, "upper"), amArm(schulter));
  nah(quelle("body", bauch), punkt(brust.haupt, bauch));
  nah(quelle("body", bauch, "upper"), punkt(brust.haupt, bauch));
  nah(quelle("body", bauch, "lower"), bauch);
});

test("Ohne WebGL ist die Haut ein gerades Vorderbild: Angelegtes und Requisiten bleiben am geraden Körper", () => {
  const props: Emote["props"] = [{ on: "right_arm", parts: klotz([-1, 9, 0]) }, { on: "body", half: "lower", parts: klotz([0, 11, -3]) }];
  const gerade = emote({ tracks: { right_arm: { ease: "linear", keys: [{ t: 0, rot: [-40, 0, 10] }] } }, props });
  const krumm = emote({
    tracks: { right_arm: { ease: "linear", keys: [{ t: 0, rot: [-40, 0, 10], bend: 90 }] } },
    props,
    waist: { keys: [{ t: 0, rot: [80, 0, 0] }] },
  });
  const vorher = structuredClone(krumm);
  expect(ohneGelenke(krumm)).toEqual(gerade);
  expect(krumm).toEqual(vorher);
});

test("Beugt sich die Taille, bleibt ein Gürtel an der Hüfte; danach steht die Figur wieder gerade", () => {
  const guertel = (y: number, slot: Guertel["slot"]): Guertel => ({ id: "g", names: { en_us: "g" }, slot, parts: klotz([0, y, -3]) });
  const e = emote({ waist: { keys: [{ t: 0, rot: [80, 0, 0] }] } });
  for (const [y, slot, fest] of [[10, "hip", true], [4, "hip", false], [10, "back", false]] as const) {
    const p = new Puppe({ ohneBild: true });
    p.tragen([{ art: "belt", teil: guertel(y, slot) }]);
    p.spielen(e);
    p.bewegen(0, { t: 0, kraft: 1 });
    nah(mitte(p), fest ? [0, y, -3] : punkt(taille([80, 0, 0]).haupt, [0, y, -3]));
    p.bewegen(0, { t: 0, kraft: 0 });
    nah(mitte(p), [0, y, -3]);
  }
});

test("Kaum gebeugt sieht die Haut aus wie der einfache Quader: gleiche Ecken, gleiches Bild, gleiches Licht", () => {
  // je Bildpunkt der Skin-Datei: Ort und Licht, einmal vom Quader, einmal vom Knick
  const messen = (grad: number) => {
    const an = new Group();
    const [, , arm] = teile("slim");
    if (!arm) throw new Error("Arm fehlt");
    const haut = new Biegehaut(an, arm, [-0.5, -4, 0], new RawShaderMaterial(), new RawShaderMaterial());
    haut.beugen(beugen("right_arm", beugevektor("right_arm", grad), haut.koerper));
    if (!grad) haut.strecken();
    const [mesh] = an.children.filter((o) => o.visible) as Mesh<BufferGeometry>[];
    const strahl = new Raycaster();
    an.updateMatrixWorld(true);
    return [[0, -1, 9], [0.4, -8, 9], [-9, 0, 0.5], [9, -7, -0.5], [-1, -3, -9], [0.3, 9, 0.7], [-0.7, -30, 0.7]].map(([x = 0, y = 0, z = 0]) => {
      const nach = Math.abs(z) > 5 ? [0, 0, -z] : Math.abs(x) > 5 ? [-x, 0, 0] : [0, y > 0 ? -1 : 1, 0];
      strahl.set(new Vector3(x, y, z), new Vector3(...nach).normalize());
      const treffer = strahl.intersectObject(mesh as Mesh)[0];
      const farbe = mesh?.geometry.getAttribute("color").getX(treffer?.face?.a ?? 0) ?? 0;
      return [...(treffer?.point.toArray() ?? []), ...(treffer?.uv?.toArray() ?? []), farbe];
    });
  };
  const [gerade, krumm] = [messen(0), messen(0.02)];
  gerade.forEach((g, i) => {
    expect(g.length).toBe(6);
    g.forEach((w, k) => expect(krumm[i]?.[k]).toBeCloseTo(w, 2));
  });
});

test("Stark gebeugt zeigt die Haut überall nach außen und trägt an jeder Stelle dasselbe Bild wie der Quader", () => {
  const AUSSEN: Record<Seitenstueck["seite"], Vektor> = { front: [0, 0, -1], back: [0, 0, 1], left: [1, 0, 0], right: [-1, 0, 0] };
  const zwischen = (a: Vektor, b: Vektor, f: number) => a.map((x, i) => x + ((b[i] ?? 0) - x) * f) as Vektor;
  const minus = (a: Vektor, b: Vektor) => a.map((x, i) => x - (b[i] ?? 0)) as Vektor;
  const skalar = (a: Vektor, b: Vektor) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const [, rumpf, arm, , bein] = teile("classic");
  if (!rumpf || !arm || !bein) throw new Error("Körperteil fehlt");
  const faelle = [
    [arm, [-1, -4, 0], beugen("right_arm", beugevektor("right_arm", 90), AM_KOERPER.right_arm[1])],
    [arm, [-1, -4, 0], beugen("right_arm", beugevektor("right_arm", [90, 60]), AM_KOERPER.right_arm[1])],
    [bein, [0, -6, 0], beugen("right_leg", beugevektor("right_leg", [100, -30]), AM_KOERPER.right_leg[1])],
    [rumpf, [0, -6, 0], taille([60, 20, 10])],
  ] as const;
  let geprueft = 0;
  for (const [teil, mitte, k] of faelle) {
    const an = new Group();
    const haut = new Biegehaut(an, teil, [...mitte], new RawShaderMaterial(), new RawShaderMaterial());
    const strahl = new Raycaster();
    /** Bildpunkt an der Stelle `ort`, von knapp außen gesehen. Rückseiten trifft der Strahl nicht. */
    const sehen = (ort: Vektor, nach: Vektor, lage: 0 | 1) => {
      const mesh = an.children.filter((o) => o.visible)[lage] as Mesh<BufferGeometry>;
      const lang = Math.hypot(...nach);
      const [x, y, z] = nach.map((w) => w / lang) as Vektor;
      strahl.set(new Vector3(ort[0] + x * 0.1, -ort[1] - y * 0.1, -ort[2] - z * 0.1), new Vector3(-x, y, z));
      const t = strahl.intersectObject(mesh)[0];
      if (!t?.uv) throw new Error(`Loch oder gewendete Fläche bei ${ort.join()}`);
      expect(Math.abs(t.distance - 0.1)).toBeLessThan(0.05);
      return [t.uv.x, t.uv.y];
    };
    for (const lage of [0, 1] as const) {
      const ab = lage ? teil.abstand : 0;
      const w = haut.koerper.map((x, i) => x + (i < 3 ? -ab : ab)) as unknown as Wuerfel;
      const proben: { gerade: [Vektor, Vektor]; krumm: [Vektor, Vektor] }[] = [];
      for (const s of k.netz(w)) {
        const [a, b, c, d] = s.ecken;
        const eigen = (v: Vektor) => (s.haelfte === "main" ? v : dreh(k.neben.r, v));
        const breit = s.seite === "front" || s.seite === "back" ? w[3] - w[0] : w[5] - w[2];
        const zahl = Math.round(breit - 2 * ab);
        for (let i = 0; i < zahl; i++) {
          for (const tief of [0.15, 0.5, 0.85]) {
            const f = (i + 0.5) / zahl;
            const v = w[1] + s.v[0] + (s.v[1] - s.v[0]) * tief;
            const quer: Record<Seitenstueck["seite"], Vektor> = {
              front: [w[0] + breit * f, v, w[2]],
              back: [w[3] - breit * f, v, w[5]],
              left: [w[3], v, w[2] + breit * f],
              right: [w[0], v, w[5] - breit * f],
            };
            const [u, r] = [minus(b, a), minus(d, a)];
            let n: Vektor = [u[1] * r[2] - u[2] * r[1], u[2] * r[0] - u[0] * r[2], u[0] * r[1] - u[1] * r[0]];
            if (skalar(n, eigen(AUSSEN[s.seite])) < 0) n = n.map((x) => -x) as Vektor;
            proben.push({ gerade: [quer[s.seite], AUSSEN[s.seite]], krumm: [zwischen(zwischen(a, b, f), zwischen(d, c, f), tief), n] });
          }
        }
      }
      for (const [y, nach] of [[w[1], [0, -1, 0]], [w[4], [0, 1, 0]]] as [number, Vektor][]) {
        const starr = (y === w[1]) === (k.ende === "oben");
        for (const [x, z] of [[0.2, 0.3], [0.7, 0.6]] as const) {
          const ort: Vektor = [w[0] + (w[3] - w[0]) * x, y, w[2] + (w[5] - w[2]) * z];
          proben.push({ gerade: [ort, nach], krumm: starr ? [ort, nach] : [punkt(k.neben, ort), dreh(k.neben.r, nach)] });
        }
      }
      haut.strecken();
      an.updateMatrixWorld(true);
      const soll = proben.map((p) => sehen(...p.gerade, lage));
      haut.beugen(k);
      an.updateMatrixWorld(true);
      // Höchstens ein halber Bildpunkt: Ein schräger Streifen besteht aus zwei Dreiecken, das verschiebt das Bild in seiner Mitte ein wenig.
      proben.forEach((p, i) => sehen(...p.krumm, lage).forEach((x, j) => expect(Math.abs(x - (soll[i]?.[j] ?? NaN)) * 64).toBeLessThan(0.5)));
      geprueft += proben.length;
    }
  }
  expect(geprueft).toBeGreaterThan(1000);
});
