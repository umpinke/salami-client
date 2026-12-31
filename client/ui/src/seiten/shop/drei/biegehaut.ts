/** Haut eines Körperteils mit zweiter Lage. Gestreckt ist sie ein Quader; erst am Knick kommt ein eigenes Netz dazu. */
import { BufferGeometry, Float32BufferAttribute, Mesh, Sphere, Vector3, type Group, type RawShaderMaterial } from "three";
import type { Vektor } from "../../../bruecke/dienste";
import { LICHT, quader } from "../../../skin3d/figur";
import type { Feld, Seiten, Teil } from "../../../skin3d/koerper";
import { dreh, punkt, um, type Knick, type Lage, type Seitenstueck, type Wuerfel } from "./gelenk";
import { licht } from "./wuerfel";

const SKIN = 64;
const FLAECHE: Record<Seitenstueck["seite"], { feld: "vorn" | "hinten" | "links" | "rechts"; hell: number }> = {
  front: { feld: "vorn", hell: LICHT[4] },
  back: { feld: "hinten", hell: LICHT[5] },
  left: { feld: "links", hell: LICHT[0] },
  right: { feld: "rechts", hell: LICHT[1] },
};

/** Richtung, in die eine Fläche zeigt: oben links, oben rechts, unten links von außen gesehen */
function senkrecht(a: Vektor, b: Vektor, c: Vektor): Vektor {
  const [u, v] = [b, c].map((e) => [e[0] - a[0], e[1] - a[1], e[2] - a[2]]) as [Vektor, Vektor];
  const n: Vektor = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]];
  const lang = Math.hypot(...n) || 1;
  return n.map((x) => x / lang) as Vektor;
}

/**
 * Gebogener Würfel in Streifen von einem Bildpunkt Breite, sonst knickt das Bild an der Diagonale der schrägen Flächen.
 * Oberarm, Oberschenkel und Hüfte behalten ihr festes Licht; auf der bewegten Hälfte ändert es sich, sonst sieht man von vorn keinen Knick.
 */
class Krumm {
  readonly mesh: Mesh;
  private geometrie = new BufferGeometry();
  private stellen: Float32BufferAttribute;
  private farben: Float32BufferAttribute;

  constructor(
    private w: Wuerfel,
    private felder: Seiten,
    knick: Knick,
    haut: RawShaderMaterial,
  ) {
    const uv: number[] = [];
    const farben: number[] = [];
    const folge: number[] = [];
    // wie die Ecken: links und rechts am Anfang, rechts und links am Ende
    const viereck = (l: number, r: number, von: number, bis: number, hell: number, gewendet: boolean) => {
      const n = uv.length / 2;
      for (const [x, y] of [[l, von], [r, von], [r, bis], [l, bis]] as const) uv.push(x / SKIN, 1 - y / SKIN);
      for (let i = 0; i < 12; i++) farben.push(hell);
      folge.push(...(gewendet ? [n, n + 1, n + 2, n, n + 2, n + 3] : [n, n + 2, n + 1, n, n + 3, n + 2]));
    };
    for (const { seite, v } of knick.netz(w)) {
      const { feld, hell } = FLAECHE[seite];
      const [x, y, b, h] = felder[feld];
      const [von, bis] = v.map((k) => y + (k * h) / (w[4] - w[1])) as [number, number];
      for (let i = 0; i < b; i++) viereck(x + i, x + i + 1, von, bis, hell, von > bis);
    }
    const deckel = ([x, y, b, h]: Feld, hell: number, unten: boolean) => viereck(x, x + b, y, y + h, hell, unten);
    deckel(felder.oben, LICHT[2], false);
    deckel(felder.unten, LICHT[3], true);

    this.stellen = new Float32BufferAttribute((uv.length / 2) * 3, 3);
    this.geometrie.setAttribute("position", this.stellen);
    this.geometrie.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    this.farben = new Float32BufferAttribute(farben, 3);
    this.geometrie.setAttribute("color", this.farben);
    this.geometrie.setIndex(folge);
    // reicht für jede Beugung, muss also nicht mitgerechnet werden
    this.geometrie.boundingSphere = new Sphere(new Vector3(), 32);
    this.mesh = new Mesh(this.geometrie, haut);
  }

  anpassen(knick: Knick) {
    const { w, stellen, farben } = this;
    let n = 0;
    const zurueck = um(knick.neben.r);
    /** Licht der nächsten vier Ecken; `nach`: wohin die Fläche zeigt, von der bewegten Hälfte aus */
    const beleuchten = (nach: Vektor) => {
      const [x, y, z] = dreh(zurueck, nach);
      const hell = licht({ x, y: -y, z: -z });
      for (let i = n; i < n + 4; i++) farben.setXYZ(i, hell, hell, hell);
    };
    const ecke = ([x, y, z]: Vektor) => stellen.setXYZ(n++, x, -y, -z);
    const anteil = (a: Vektor, b: Vektor, f: number): Vektor => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    for (const { seite, haelfte, ecken: [a, b, c, d] } of knick.netz(w)) {
      const zahl = this.felder[FLAECHE[seite].feld][2];
      for (let i = 0; i < zahl; i++) {
        const [l, r] = [i / zahl, (i + 1) / zahl];
        if (haelfte === "main") beleuchten(senkrecht(a, b, d));
        ecke(anteil(a, b, l));
        ecke(anteil(a, b, r));
        ecke(anteil(d, c, r));
        ecke(anteil(d, c, l));
      }
    }
    const [x0, y0, z0, x1, y1, z1] = w;
    const deckel = (y: number, an: Lage | null) => {
      if (!an) beleuchten([0, y === y0 ? -1 : 1, 0]);
      for (const v of [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]] as Vektor[]) ecke(an ? punkt(an, v) : v);
    };
    deckel(y0, knick.ende === "oben" ? null : knick.neben);
    deckel(y1, knick.ende === "unten" ? null : knick.neben);
    stellen.needsUpdate = farben.needsUpdate = true;
  }

  weg() {
    this.mesh.removeFromParent();
    this.geometrie.dispose();
  }
}

export class Biegehaut {
  /** Würfel der Haut am Gelenk, in der Lage des Katalogs */
  readonly koerper: Wuerfel;
  private lagen: { gerade: Mesh; krumm: Krumm | null; w: Wuerfel; felder: Seiten; haut: RawShaderMaterial }[];

  /** `mitte`: Mitte des Würfels vom Gelenk aus */
  constructor(
    private an: Group,
    t: Teil,
    mitte: Vektor,
    haut: RawShaderMaterial,
    darueber: RawShaderMaterial,
  ) {
    const [x, y, z] = mitte;
    const [b, h, tief] = t.masse;
    const wuerfel = (ab: number): Wuerfel => [x - b / 2 - ab, -y - h / 2 - ab, -z - tief / 2 - ab, x + b / 2 + ab, -y + h / 2 + ab, -z + tief / 2 + ab];
    this.koerper = wuerfel(0);
    this.lagen = ([[t.haut, 0, haut], [t.darueber, t.abstand, darueber]] as const).map(([felder, abstand, stoff]) => {
      const gerade = new Mesh(quader(t.masse, felder, SKIN, SKIN, abstand), stoff);
      gerade.position.set(...mitte);
      an.add(gerade);
      return { gerade, krumm: null, w: wuerfel(abstand), felder, haut: stoff };
    });
  }

  strecken() {
    for (const l of this.lagen) {
      l.gerade.visible = true;
      if (l.krumm) l.krumm.mesh.visible = false;
    }
  }

  beugen(knick: Knick) {
    for (const l of this.lagen) {
      if (!l.krumm) {
        l.krumm = new Krumm(l.w, l.felder, knick, l.haut);
        this.an.add(l.krumm.mesh);
      }
      l.gerade.visible = false;
      l.krumm.mesh.visible = true;
      l.krumm.anpassen(knick);
    }
  }

  weg() {
    for (const l of this.lagen) {
      l.gerade.removeFromParent();
      l.gerade.geometry.dispose();
      l.krumm?.weg();
    }
  }
}
