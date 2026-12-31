import { BoxGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, FrontSide, Group, Mesh, RawShaderMaterial, NearestFilter, PerspectiveCamera, Scene, WebGLRenderer, type Texture } from "three";
import type { Arme } from "../bruecke/typen";
import { CAPE, teile, type Feld, type Seiten } from "./koerper";
import type { Leinwand } from "./textur";

/** Wie hell jede Seite ist (+x, −x, +y, −y, +z, −z). Fest eingerechnet statt beleuchtet: Das geht auch ohne schnelle Grafikkarte. */
export const LICHT = [0.8, 0.87, 1, 0.7, 0.99, 0.94] as const;

/** Quader mit Minecraft-Aufteilung; `breite`×`hoehe` ist das Raster der Datei. */
export function quader(masse: readonly [number, number, number], s: Seiten, breite: number, hoehe: number, abstand = 0): BoxGeometry {
  const g = new BoxGeometry(...(masse.map((m) => m + 2 * abstand) as [number, number, number]));
  const uv = g.getAttribute("uv");
  // Reihenfolge von three: +x, −x, +y, −y, +z, −z. Die Figur schaut nach +z, ihre linke Seite ist +x.
  const reihe: [Feld, boolean][] = [[s.links, false], [s.rechts, false], [s.oben, false], [s.unten, true], [s.vorn, false], [s.hinten, false]];
  const farben: number[] = [];
  reihe.forEach(([[x, y, b, h], kopfueber], i) => {
    const [l, r] = [x / breite, (x + b) / breite];
    const [o, u] = [1 - y / hoehe, 1 - (y + h) / hoehe];
    const [erste, zweite] = kopfueber ? [u, o] : [o, u];
    uv.setXY(i * 4, l, erste);
    uv.setXY(i * 4 + 1, r, erste);
    uv.setXY(i * 4 + 2, l, zweite);
    uv.setXY(i * 4 + 3, r, zweite);
    const hell = LICHT[i] ?? 1;
    for (let e = 0; e < 4; e++) farben.push(hell, hell, hell);
  });
  g.setAttribute("color", new Float32BufferAttribute(farben, 3));
  return g;
}

export function textur(l: Leinwand): CanvasTexture {
  const t = new CanvasTexture(l);
  t.magFilter = NearestFilter;
  t.minFilter = NearestFilter;
  t.generateMipmaps = false;
  return t;
}

/**
 * Kleinste Farbberechnung, die reicht: Bildpunkt mal Helligkeit der Seite. Die üblichen Materialien von three übersetzt
 * ein Rechner ohne Grafikkarte sekundenlang und hält dabei die Oberfläche an.
 */
export function stoff(bild: Texture, durchsichtig = false) {
  return new RawShaderMaterial({
    uniforms: { bild: { value: bild } },
    vertexShader: `precision highp float;
      uniform mat4 projectionMatrix, modelViewMatrix;
      attribute vec3 position, color;
      attribute vec2 uv;
      varying vec2 stelle;
      varying float hell;
      void main() {
        stelle = uv;
        hell = color.r;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `precision mediump float;
      uniform sampler2D bild;
      varying vec2 stelle;
      varying float hell;
      void main() {
        vec4 punkt = texture2D(bild, stelle);
        if (punkt.a < 0.02) discard;
        gl_FragColor = vec4(punkt.rgb * hell, punkt.a);
      }`,
    transparent: durchsichtig,
    side: durchsichtig ? DoubleSide : FrontSide,
  });
}

/** Figur mit Kamera auf einer eigenen Zeichenfläche. Zeichnet nur auf `zeichnen()`. */
export class Figur {
  readonly flaeche: HTMLCanvasElement;
  private zeichner: WebGLRenderer;
  private szene = new Scene();
  private kamera = new PerspectiveCamera(24, 1, 10, 400);
  private koerper = new Group();
  private skin: Mesh[] = [];
  private cape: Group | null = null;

  /** Wirft, wenn es kein WebGL gibt. */
  constructor(standbild = false) {
    this.zeichner = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: standbild, powerPreference: "low-power" });
    // Die Prüfung wartet auf die Übersetzung; mit festen, geprüften Texten bringt sie nichts.
    this.zeichner.debug.checkShaderErrors = false;
    this.flaeche = this.zeichner.domElement;
    this.szene.add(this.koerper);
  }

  groesse(breite: number, hoehe: number, dichte = 1) {
    this.zeichner.setPixelRatio(dichte);
    this.zeichner.setSize(breite, hoehe, false);
    this.kamera.aspect = breite / hoehe;
    // Platz für 37 Bildpunkte Höhe und 25 Breite, damit beim Drehen nichts anstößt
    const halb = Math.tan((this.kamera.fov * Math.PI) / 360);
    this.kamera.position.set(0, 0, Math.max(37 / 2 / halb, 25 / 2 / halb / this.kamera.aspect));
    this.kamera.updateProjectionMatrix();
  }

  anziehen(skin: Leinwand, arme: Arme) {
    this.ausziehen(this.skin);
    const t = textur(skin);
    const haut = stoff(t);
    const lage = stoff(t, true);
    this.skin = teile(arme).flatMap((teil) => {
      const netze = [
        new Mesh(quader(teil.masse, teil.haut, 64, 64), haut),
        new Mesh(quader(teil.masse, teil.darueber, 64, 64, teil.abstand), lage),
      ];
      for (const n of netze) {
        n.position.set(teil.mitte[0], teil.mitte[1] - 16, teil.mitte[2]);
        // Arme stehen eine Spur ab, sonst flackern sie am Rumpf.
        if (teil.name.startsWith("arm")) {
          const seite = Math.sign(teil.mitte[0]);
          n.position.x += seite * 0.35;
          n.rotation.z = seite * 0.045;
        }
      }
      return netze;
    });
    this.koerper.add(...this.skin);
  }

  umhaengen(bild: Leinwand | null) {
    if (this.cape) {
      this.ausziehen(this.cape.children as Mesh[]);
      this.cape.removeFromParent();
      this.cape = null;
    }
    if (!bild) return;
    const netz = new Mesh(quader(CAPE.masse, CAPE.flaechen, CAPE.breite, CAPE.hoehe), stoff(textur(bild)));
    netz.position.set(0, -8, 0.5);
    this.cape = new Group();
    this.cape.add(netz);
    // hängt an den Schultern, die Vorderseite zeigt nach hinten
    this.cape.position.set(0, 7.9, -2.3);
    this.cape.rotation.set(0.17, Math.PI, 0);
    this.koerper.add(this.cape);
  }

  drehen(quer: number, hoch: number) {
    this.koerper.rotation.set(hoch, quer, 0);
  }

  zeichnen() {
    this.zeichner.render(this.szene, this.kamera);
  }

  weg() {
    this.umhaengen(null);
    this.ausziehen(this.skin);
    this.zeichner.dispose();
    this.zeichner.forceContextLoss();
    this.flaeche.remove();
  }

  private ausziehen(netze: Mesh[]) {
    const stoffe = new Set<RawShaderMaterial>();
    const bilder = new Set<Texture>();
    for (const n of [...netze]) {
      n.removeFromParent();
      n.geometry.dispose();
      const m = n.material as RawShaderMaterial;
      stoffe.add(m);
      bilder.add(m.uniforms.bild?.value as Texture);
    }
    stoffe.forEach((m) => m.dispose());
    bilder.forEach((b) => b.dispose());
  }
}
