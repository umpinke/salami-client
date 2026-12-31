/** Die Figur des Shops: Gelenke, alles Angelegte, Emotes, Mini Me, Umhang oder Elytra. Zeichnet nur auf `zeichnen()`. */
import {
  Box3,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Points,
  Quaternion,
  RawShaderMaterial,
  Scene,
  Vector3,
  WebGLRenderer,
  type CanvasTexture,
  type Object3D,
} from "three";
import type { Bewegungsspur, Buddy, Buddyplatz, Emote, Fluegel, Guertel, Haelfte, Hut, Koerperteil, Modellteil, Vektor } from "../../../bruecke/dienste";
import type { Arme } from "../../../bruecke/typen";
import { quader, stoff, textur } from "../../../skin3d/figur";
import { CAPE, seiten, teile, type Teil } from "../../../skin3d/koerper";
import type { Leinwand } from "../../../skin3d/textur";
import { beugewert, koerperwert, spurwert } from "./bewegung";
import { Biegehaut } from "./biegehaut";
import { beugen, taille, type Beugevektor, type Glied, type Knick, type Lage, type Wuerfel } from "./gelenk";
import { figurdrehung, figurstelle, netz, type Netz, type Texturen } from "./wuerfel";

/** Etwas, das die Figur trägt */
export type Stueck =
  | { art: "hat"; teil: Hut }
  | { art: "belt"; teil: Guertel }
  | { art: "wings"; teil: Fluegel }
  | { art: "buddy"; teil: Buddy; platz: Buddyplatz };
export type Rueckenart = "umhang" | "elytra";

export const stueckname = (s: Stueck) => `${s.art}/${s.teil.id}${s.art === "buddy" ? `/${s.platz}` : ""}`;

const GRAD = Math.PI / 180;
/** Arme und Beine, solange noch kein Skin da ist */
const OHNE_HAUT: Record<Glied, Wuerfel> = {
  right_arm: [-3, -2, -2, 1, 10, 2],
  left_arm: [-1, -2, -2, 3, 10, 2],
  right_leg: [-2, 0, -2, 2, 12, 2],
  left_leg: [-2, 0, -2, 2, 12, 2],
};
/** Das Spiel rechnet 20-mal je Sekunde; Schweben und Schwingen folgen diesem Takt. */
const TAKT = 20;
/** Vom Hals, dem Nullpunkt der Figur, bis zum Boden */
const BODEN = -24;

// ---------------------------------------------------------------- Farbflächen

const farbstoff = () =>
  new RawShaderMaterial({
    vertexShader: `precision highp float;
      uniform mat4 projectionMatrix, modelViewMatrix;
      attribute vec3 position, color;
      varying vec3 farbe;
      void main() {
        farbe = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `precision mediump float;
      varying vec3 farbe;
      void main() { gl_FragColor = vec4(farbe, 1.0); }`,
    side: DoubleSide,
  });

/** Kleine Quadrate, die immer zur Kamera zeigen */
const funkenstoff = () =>
  new RawShaderMaterial({
    uniforms: { mass: { value: 1 } },
    vertexShader: `precision highp float;
      uniform mat4 projectionMatrix, modelViewMatrix;
      uniform float mass;
      attribute vec3 position, color;
      attribute float groesse;
      varying vec3 farbe;
      void main() {
        farbe = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = groesse * mass / gl_Position.w;
      }`,
    fragmentShader: `precision mediump float;
      varying vec3 farbe;
      void main() { gl_FragColor = vec4(farbe, 1.0); }`,
  });

function geometrie(n: Netz): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(n.stellen, 3));
  g.setAttribute("color", new Float32BufferAttribute(n.farben, 3));
  const folge: number[] = [];
  for (let i = 0; i < n.stellen.length / 3; i += 4) folge.push(i, i + 1, i + 2, i, i + 2, i + 3);
  g.setIndex(folge);
  return g;
}

// ---------------------------------------------------------------- Körper

type Gelenk = Teil["name"];
/**
 * An Armen und Beinen hängt alles am Unterarm und Unterschenkel, am Rumpf an der Brust; `neben` ist jeweils die andere Hälfte.
 * Gestreckt liegen beide aufeinander. `brust` trägt Rumpf, Kopf und Arme.
 */
type Leib = { wurzel: Group; brust: Group; neben: Record<Gelenk, Group>; haut: Partial<Record<Gelenk, Biegehaut>> } & Record<Gelenk, Group>;

const GELENKE: Record<Gelenk, Vektor> = {
  kopf: [0, 0, 0],
  rumpf: [0, 0, 0],
  armRechts: [-5, -2, 0],
  armLinks: [5, -2, 0],
  beinRechts: [-2, -12, 0],
  beinLinks: [2, -12, 0],
};
const ZU_GELENK: Record<Koerperteil, Gelenk> = {
  head: "kopf",
  body: "rumpf",
  right_arm: "armRechts",
  left_arm: "armLinks",
  right_leg: "beinRechts",
  left_leg: "beinLinks",
};

const NAMEN = Object.keys(GELENKE) as Gelenk[];

function leibLeer(): Leib {
  const [wurzel, brust] = [new Group(), new Group()];
  wurzel.add(brust);
  const gruppen = () => Object.fromEntries(NAMEN.map((name) => [name, new Group()])) as Record<Gelenk, Group>;
  const [alle, neben] = [gruppen(), gruppen()];
  for (const name of NAMEN) {
    alle[name].position.set(...GELENKE[name]);
    alle[name].add(neben[name]);
    (name.startsWith("bein") ? wurzel : brust).add(alle[name]);
  }
  return { wurzel, brust, neben, haut: {}, ...alle };
}

/** Die Hälfte des Körperteils, an der etwas hängt */
function traeger(l: Leib, on: Koerperteil, half?: Haelfte): Group {
  const ueblich = on === "body" ? "upper" : "lower";
  return (half && half !== ueblich ? l.neben : l)[ZU_GELENK[on]];
}

const DREH = new Matrix4();
const QUAT = new Quaternion();
/** Setzt eine Lage des Katalogs hinter die, die `o` schon hat. */
function dazulegen(o: Object3D, { r, p }: Lage) {
  o.position.add(new Vector3(...figurstelle(p)).applyQuaternion(o.quaternion));
  DREH.set(r[0], -r[1], -r[2], 0, -r[3], r[4], r[5], 0, -r[6], r[7], r[8], 0, 0, 0, 0, 1);
  o.quaternion.multiply(QUAT.setFromRotationMatrix(DREH));
}

function strecken(l: Leib) {
  for (const o of [l.brust, ...Object.values(l.neben)]) {
    o.position.set(0, 0, 0);
    o.quaternion.identity();
  }
  for (const name of NAMEN) l[name].position.set(...GELENKE[name]);
  for (const h of Object.values(l.haut)) h.strecken();
}

/** `an`: was sich mit der Haupthälfte bewegt */
function knicken(l: Leib, name: Gelenk, k: Knick, an: Object3D) {
  dazulegen(an, k.haupt);
  dazulegen(l.neben[name], k.neben);
  l.haut[name]?.beugen(k);
}

/** Hängt die Haut an die Gelenke; der Rückgabewert nimmt sie wieder ab. */
function haeuten(leib: Leib, arme: Arme, haut: RawShaderMaterial, darueber: RawShaderMaterial): () => void {
  for (const t of teile(arme)) {
    const [gx, gy, gz] = GELENKE[t.name];
    leib.haut[t.name] = new Biegehaut(leib[t.name], t, [t.mitte[0] - gx, t.mitte[1] + BODEN - gy, t.mitte[2] - gz], haut, darueber);
  }
  return () => {
    Object.values(leib.haut).forEach((h) => h.weg());
    leib.haut = {};
  };
}

/** Ruhig stehen, die Arme pendeln ein wenig. */
function stehen(l: Leib, takte: number) {
  strecken(l);
  for (const name of NAMEN) l[name].rotation.set(0, 0, 0);
  const ab = 0.05 + Math.cos(takte * 0.09) * 0.05;
  const vor = Math.sin(takte * 0.067) * 0.05;
  l.armRechts.rotation.set(vor, 0, -ab);
  l.armLinks.rotation.set(-vor, 0, ab);
}

// ---------------------------------------------------------------- Angehängtes

interface Anhaengsel {
  wurzel: Object3D;
  /** Teile, die an der Hüfte bleiben, wenn sich die Taille beugt */
  huefte?: Object3D;
  bewegen(takte: number): void;
  weg(): void;
}

const SCHULTER = 6.5;

/** Wellen beim Schwingen im Stehen */
const SCHWUNG = { belt: { anteil: 0.35, tempo: 0.07 }, wings: { anteil: 0.6, tempo: 0.09 } };

/** Ab hier (Bildpunkte unter dem Hals) sitzt ein Teil an der Hüfte. */
const HUEFTE = 8.5;

const oben = (o: Object3D) => new Box3().setFromObject(o).max.y;

export class Puppe {
  readonly flaeche: HTMLCanvasElement | null;
  /** Dauer des Zeichnens in ms: das schnellste der letzten vier Bilder. Einzelne langsame (Grafikprogramme übersetzen, neue Texturen) bremsen so nicht. */
  dauer = 0;
  private dauern = [0, 0, 0, 0];
  private zeichner: WebGLRenderer | null;
  private szene = new Scene();
  private kamera = new PerspectiveCamera(24, 1, 8, 600);
  /** dreht sich mit der Maus */
  private blick = new Group();
  /** bewegt sich bei Emotes als Ganzes; was am Boden bleibt, hängt an `blick` */
  private ganz = new Group();
  private leib = leibLeer();
  private farbe = farbstoff();
  private funke = funkenstoff();
  private haut: { textur: CanvasTexture; stoffe: RawShaderMaterial[]; arme: Arme; ab: () => void } | null = null;
  private angelegt = new Map<string, Anhaengsel>();
  private scheitel = 8;
  private ruecken: { textur: CanvasTexture; stoff: RawShaderMaterial; gruppe: Group; art: Rueckenart; netze: Mesh[] } | null = null;
  private emote: { was: Emote; teile: Emoteteile } | null = null;
  private mini: (Anhaengsel & { platz: Buddyplatz; haeuten(): void }) | null = null;
  private hoehe = 1;
  /** Ausschnitt: Mitte und Abstand der Kamera, `soll` gleitet nach `ist` */
  private ist = { x: 0, y: 0, z: 90 };
  private soll = { x: 0, y: 0, z: 90 };

  /** Wirft, wenn es kein WebGL gibt; `ohneBild` baut nur das Modell. */
  constructor({ standbild = false, ohneBild = false } = {}) {
    this.zeichner = ohneBild ? null : new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: standbild, powerPreference: "low-power" });
    if (this.zeichner) this.zeichner.debug.checkShaderErrors = false;
    this.flaeche = this.zeichner?.domElement ?? null;
    this.szene.add(this.blick);
    this.blick.add(this.ganz);
    this.ganz.add(this.leib.wurzel);
  }

  groesse(breite: number, hoehe: number, dichte = 1) {
    this.zeichner?.setPixelRatio(dichte);
    this.zeichner?.setSize(breite, hoehe, false);
    this.hoehe = hoehe * dichte;
    this.kamera.aspect = breite / hoehe;
    this.kamera.updateProjectionMatrix();
  }

  anziehen(skin: Leinwand, arme: Arme) {
    this.ausziehen();
    const t = textur(skin);
    const stoffe = [stoff(t), stoff(t, true)] as const;
    this.haut = { textur: t, stoffe: [...stoffe], arme, ab: haeuten(this.leib, arme, ...stoffe) };
    this.mini?.haeuten();
  }

  private ausziehen() {
    this.haut?.ab();
    this.haut?.stoffe.forEach((s) => s.dispose());
    this.haut?.textur.dispose();
    this.haut = null;
  }

  /** Nur was sich ändert, wird an- und abgelegt; der Rest bewegt sich ohne Sprung weiter. */
  tragen(stuecke: Stueck[]) {
    const huete = stuecke.flatMap((s) => (s.art === "hat" && s.teil.anchor !== "shoulder" ? [s.teil] : []));
    const kopf = Math.max(8, ...huete.map((h) => this.hutspitze(h)));
    const bleibt = new Map(stuecke.map((s) => [stueckname(s), s]));
    for (const [name, a] of this.angelegt) {
      const s = bleibt.get(name);
      const verschoben = s?.art === "buddy" && s.platz === "head" && kopf !== this.scheitel;
      if (s && !verschoben) continue;
      a.weg();
      this.angelegt.delete(name);
    }
    const neuerScheitel = kopf !== this.scheitel;
    this.scheitel = kopf;
    for (const [name, s] of bleibt) if (!this.angelegt.has(name)) this.angelegt.set(name, this.anhaengen(s));
    if (this.mini?.platz === "head" && neuerScheitel) this.miniMe("head", true);
  }

  private hutspitze(h: Hut): number {
    const { stellen } = netz(h.parts, h.textures, { mass: h.scale });
    let hoch = 8;
    for (let i = 1; i < stellen.length; i += 3) hoch = Math.max(hoch, stellen[i] ?? 0);
    return hoch;
  }

  private modell(parts: Modellteil[], texturen: Texturen, mass = 1, ohneLage = false): Mesh {
    return new Mesh(geometrie(netz(parts, texturen, { mass, ohneLage })), this.farbe);
  }

  private anhaengen(s: Stueck): Anhaengsel {
    const wurzel = new Group();
    const netze: Mesh[] = [];
    const dazu = (m: Mesh, an: Object3D = wurzel) => {
      netze.push(m);
      an.add(m);
      return m;
    };
    let bewegen: Anhaengsel["bewegen"] = () => {};
    let an: Object3D = this.leib.rumpf;
    let huefte: Object3D | undefined;

    if (s.art === "belt" || s.art === "wings") {
      const mass = s.teil.scale ?? 1;
      const unten = new Group();
      wurzel.add(unten);
      huefte = unten;
      // Was am Rücken oder Hals hängt, bleibt ganz an der Brust, auch wenn es weit hinunterreicht.
      const amGurt = s.art === "belt" && s.teil.slot !== "back" && s.teil.slot !== "neck";
      const halt = (t: Modellteil) => (amGurt && mitteUnten(t, s.teil.textures, mass) >= HUEFTE ? unten : wurzel);
      for (const an of [wurzel, unten]) {
        const steif = s.teil.parts.filter((t) => !t.swing && halt(t) === an);
        if (steif.length) dazu(this.modell(steif, s.teil.textures, mass), an);
      }
      const lose = s.teil.parts.flatMap((t) => {
        if (!t.swing) return [];
        const halter = new Group();
        halter.position.set(...figurstelle(t.at ?? [0, 0, 0])).multiplyScalar(mass);
        halter.rotation.copy(figurdrehung(t.rot ?? [0, 0, 0]));
        const m = dazu(this.modell([t], s.teil.textures, mass, true), halter);
        halt(t).add(halter);
        return [{ m, swing: t.swing }];
      });
      const { anteil, tempo } = SCHWUNG[s.art];
      bewegen = (takte) => {
        const w = anteil * Math.sin(takte * tempo);
        for (const { m, swing } of lose) m.rotation.copy(figurdrehung([swing[0] * w, swing[1] * w, swing[2] * w]));
      };
    } else {
      const { teil } = s;
      const platz = s.art === "buddy" ? s.platz : teil.id && s.teil.anchor === "shoulder" ? "shoulder" : null;
      const m = dazu(this.modell(teil.parts, teil.textures, (teil.scale ?? 1) * (platz === "follow" ? 1.6 : 1)));
      const pendeln = (takte: number) => {
        wurzel.position.y = (platz === "shoulder" ? 1 : 0) + Math.sin(takte * 0.1) * (teil.bob ?? 0);
        wurzel.rotation.y = -Math.sin(takte * 0.07) * (teil.sway ?? 0) * GRAD;
      };
      if (platz === null) {
        an = this.leib.kopf;
        bewegen = pendeln;
      } else if (platz === "shoulder") {
        wurzel.position.x = SCHULTER;
        bewegen = pendeln;
      } else if (platz === "head") {
        an = this.leib.kopf;
        wurzel.position.y = this.scheitel;
      } else if (platz === "hand") {
        an = this.leib.armLinks;
        m.position.y = -oben(m);
        wurzel.position.set(1, -10.3, 0);
        bewegen = (takte) => void (wurzel.rotation.z = -Math.sin(takte * 0.1) * 0.12);
      } else {
        an = this.blick;
        bewegen = (takte) => {
          wurzel.position.set(11, BODEN + Math.abs(Math.sin(takte * 0.5)) * 2.2, -4);
          wurzel.rotation.z = -Math.sin(takte * 0.5) * 0.14;
        };
      }
    }
    bewegen(0);
    an.add(wurzel);
    return {
      wurzel,
      huefte,
      bewegen,
      weg: () => {
        wurzel.removeFromParent();
        netze.forEach((m) => m.geometry.dispose());
      },
    };
  }

  /** Bild in der Aufteilung eines Capes, 64 × 32 Einheiten; `null`: nichts am Rücken */
  umhaengen(bild: Leinwand | null, art: Rueckenart = "umhang") {
    const r = this.ruecken;
    if (r && bild && r.art === art && r.textur.image === bild) {
      r.textur.needsUpdate = true;
      return;
    }
    if (r) {
      r.netze.forEach((n) => n.geometry.dispose());
      r.gruppe.removeFromParent();
      r.stoff.dispose();
      r.textur.dispose();
      this.ruecken = null;
    }
    if (!bild) return;
    const t = textur(bild);
    const s = stoff(t, true);
    const gruppe = new Group();
    const netze: Mesh[] = [];
    if (art === "umhang") {
      const n = new Mesh(quader(CAPE.masse, CAPE.flaechen, CAPE.breite, CAPE.hoehe), s);
      n.position.set(0, -8, 0.5);
      const halter = new Group();
      halter.add(n);
      halter.position.set(0, -0.1, -2.35);
      halter.rotation.set(0.17, Math.PI, 0);
      gruppe.add(halter);
      netze.push(n);
    } else {
      // der linke Flügel; der rechte ist sein Spiegelbild
      for (const seite of [1, -1]) {
        const n = new Mesh(quader([10, 20, 2], seiten(22, 0, 10, 20, 2), 64, 32, 1), s);
        n.position.set(-5, -10, -1);
        const halter = new Group();
        halter.add(n);
        halter.position.set(5, 0, -2);
        halter.rotation.copy(figurdrehung([15, 0, -15]));
        const spiegel = new Group();
        spiegel.scale.x = seite;
        spiegel.add(halter);
        gruppe.add(spiegel);
        netze.push(n);
      }
    }
    this.leib.rumpf.add(gruppe);
    this.ruecken = { textur: t, stoff: s, gruppe, art, netze };
    this.flugzeug();
  }

  /** Mit echter Elytra zeigt das Spiel keine Flügel. */
  private flugzeug() {
    for (const [name, a] of this.angelegt) if (name.startsWith("wings/")) a.wurzel.visible = this.ruecken?.art !== "elytra";
  }

  spielen(e: Emote | null) {
    if (this.emote?.was === e) return;
    this.emote?.teile.weg();
    this.emote = e && { was: e, teile: new Emoteteile(e, this.leib, this.ganz, this.blick, this.farbe, this.funke) };
    this.bewegen(0);
  }

  miniMe(platz: Buddyplatz | null, neu = false) {
    if (!neu && (this.mini?.platz ?? null) === platz) return;
    this.mini?.weg();
    this.mini = null;
    if (!platz) return;
    const klein = leibLeer();
    const M = 0.28;
    klein.wurzel.scale.setScalar(M);
    const [an, stelle]: [Object3D, Vektor] = {
      hand: [this.leib.armLinks, [1 + 6 * M, -(10.5 + 7.5 * M), 0]] as [Object3D, Vektor],
      shoulder: [this.leib.rumpf, [-6.8, 0.2 + 12 * M, 0]] as [Object3D, Vektor],
      head: [this.leib.kopf, [0, this.scheitel + 0.6 + 12 * M, 0]] as [Object3D, Vektor],
      follow: [this.blick, [10, BODEN + 24 * M, 3]] as [Object3D, Vektor],
    }[platz];
    klein.wurzel.position.set(...stelle);
    an.add(klein.wurzel);
    let ab: (() => void) | undefined;
    const haeutenKlein = () => {
      ab?.();
      const h = this.haut;
      if (h) ab = haeuten(klein, h.arme, ...(h.stoffe as [RawShaderMaterial, RawShaderMaterial]));
    };
    haeutenKlein();
    const bewegen = (takte: number) => {
      stehen(klein, takte);
      const { armRechts, armLinks, beinRechts, beinLinks } = klein;
      if (platz === "hand") {
        const baumeln = Math.sin(takte * 0.1) * 0.18;
        armRechts.rotation.x = Math.PI;
        armLinks.rotation.z = 0.25 + Math.sin(takte * 0.07) * 0.05;
        beinRechts.rotation.x = baumeln;
        beinLinks.rotation.x = -baumeln;
      } else if (platz === "follow") {
        const schritt = Math.sin(takte * 0.5) * 0.5;
        beinRechts.rotation.x = schritt * 1.4;
        beinLinks.rotation.x = -schritt * 1.4;
        armRechts.rotation.x = -schritt;
        armLinks.rotation.x = schritt;
      } else {
        beinRechts.rotation.set(-1.41 + Math.sin(takte * 0.12) * 0.12, -0.31, 0, "ZYX");
        beinLinks.rotation.set(-1.41 + Math.sin(takte * 0.12 + 1.6) * 0.12, 0.31, 0, "ZYX");
        armRechts.rotation.x = -0.63;
        armLinks.rotation.x = -0.63;
      }
    };
    bewegen(0);
    this.mini = {
      platz,
      wurzel: klein.wurzel,
      bewegen,
      haeuten: haeutenKlein,
      weg: () => {
        ab?.();
        klein.wurzel.removeFromParent();
      },
    };
  }

  /** Haltung nach `sekunden`; `emote`: wo es gerade ist und wie stark es gilt */
  bewegen(sekunden: number, emote?: { t: number; kraft: number }) {
    const takte = sekunden * TAKT;
    stehen(this.leib, takte);
    this.ganz.position.set(0, 0, 0);
    this.ganz.rotation.set(0, 0, 0);
    for (const a of this.angelegt.values()) a.bewegen(takte);
    this.mini?.bewegen(takte);
    if (this.ruecken?.art === "umhang") {
      const [halter] = this.ruecken.gruppe.children;
      if (halter) halter.rotation.x = 0.17 + Math.sin(takte * 0.06) * 0.025;
    }
    const e = this.emote;
    const { t, kraft } = emote ?? { t: 0, kraft: 0 };
    if (e && kraft > 0) this.stellen(e.was, t, kraft);
    const { rumpf } = this.leib.neben;
    for (const { huefte } of this.angelegt.values()) {
      huefte?.position.copy(rumpf.position);
      huefte?.quaternion.copy(rumpf.quaternion);
    }
    if (!e) return;
    e.teile.bewegen(t, kraft, this.hoehe / (2 * Math.tan((this.kamera.fov * Math.PI) / 360)));
  }

  private stellen(e: Emote, t: number, kraft: number) {
    for (const [name, spur] of Object.entries(e.tracks)) {
      if (!spur) continue;
      const r = this.leib[ZU_GELENK[name as Koerperteil]].rotation;
      const soll = spurwert(spur, t);
      const [x, y, z] = [soll[0], -soll[1], -soll[2]].map((w) => (w ?? 0) * GRAD) as Vektor;
      // `current` zählt auf die Haltung drauf; geradeaus geschaut ist `head` dasselbe wie `none`.
      if (spur.base === "current") r.set(r.x + x * kraft, r.y + y * kraft, r.z + z * kraft, "ZYX");
      else r.set(mischen(r.x, x, kraft), mischen(r.y, y, kraft), mischen(r.z, z, kraft), "ZYX");
      if (name !== "head") this.beugen(name as Glied, spur, t, kraft);
    }
    if (e.waist) {
      const rot = spurwert(e.waist, t).map((w) => w * kraft) as Vektor;
      if (rot.some((w) => Math.abs(w) > GERADE)) knicken(this.leib, "rumpf", taille(rot), this.leib.brust);
    }
    if (!e.body) return;
    const { pos, rot } = koerperwert(e.body, t);
    const dreh = figurdrehung(rot.map((w) => (mischen(0, w * GRAD, kraft) / GRAD)) as Vektor);
    const punkt = new Vector3(0, -(e.body.pivot ?? 12), 0);
    const [x, y, z] = figurstelle(pos);
    this.ganz.rotation.copy(dreh);
    this.ganz.position
      .set(x * kraft, y * kraft, z * kraft)
      .add(punkt)
      .sub(punkt.clone().applyEuler(dreh));
  }

  private beugen(teil: Glied, spur: Bewegungsspur, t: number, kraft: number) {
    const b = beugewert(teil, spur, t)?.map((w) => w * kraft) as Beugevektor | undefined;
    if (!b || Math.hypot(...b) <= GERADE) return;
    const name = ZU_GELENK[teil];
    knicken(this.leib, name, beugen(teil, b, this.leib.haut[name]?.koerper ?? OHNE_HAUT[teil]), this.leib[name]);
  }

  /** Alle farbigen Flächen in der jetzigen Lage, je vier Ecken; für das Bild ohne WebGL */
  farbflaechen(): { ecken: Vector3[]; farbe: Vektor }[] {
    this.szene.updateMatrixWorld(true);
    const raus: { ecken: Vector3[]; farbe: Vektor }[] = [];
    this.blick.traverseVisible((o) => {
      if (!(o instanceof Mesh) || o.material !== this.farbe) return;
      const g = o.geometry as BufferGeometry;
      const [stellen, farben] = [g.getAttribute("position"), g.getAttribute("color")];
      for (let i = 0; i < stellen.count; i += 4) {
        raus.push({
          ecken: [0, 1, 2, 3].map((k) => new Vector3().fromBufferAttribute(stellen, i + k).applyMatrix4(o.matrixWorld)),
          farbe: [farben.getX(i), farben.getY(i), farben.getZ(i)],
        });
      }
    });
    return raus;
  }

  drehen(quer: number, hoch: number) {
    this.blick.rotation.set(hoch, quer, 0);
  }

  /** Raum, den etwas Getragenes, das Mini Me, der Rücken oder alles gerade einnimmt, bei der jetzigen Drehung */
  raum(was: Stueck | "mini" | "ruecken" | "alles"): Box3 {
    this.szene.updateMatrixWorld(true);
    const von = was === "alles" ? this.blick : was === "mini" ? this.mini?.wurzel : was === "ruecken" ? this.ruecken?.gruppe : this.angelegt.get(stueckname(was))?.wurzel;
    const kasten = new Box3();
    const ecke = new Vector3();
    von?.traverseVisible((o) => {
      if (!(o instanceof Mesh)) return;
      const stellen = (o.geometry as BufferGeometry).getAttribute("position");
      for (let i = 0; i < stellen.count; i++) kasten.expandByPoint(ecke.fromBufferAttribute(stellen, i).applyMatrix4(o.matrixWorld));
    });
    return kasten;
  }

  /** Raum eines Stücks Körper zwischen zwei Höhen (Hals 0, Scheitel 8, Füße −24) */
  koerperraum(unten: number, bis: number, halb = 4): Box3 {
    this.blick.updateMatrixWorld(true);
    return new Box3(new Vector3(-halb, unten, -Math.min(halb, 4)), new Vector3(halb, bis, Math.min(halb, 4))).applyMatrix4(this.blick.matrixWorld);
  }

  /** Stellt die Kamera so, dass `kasten` ganz ins Bild passt; `mitte`: die Figur bleibt seitlich in der Mitte. */
  fassen(kasten: Box3, { luft = 1.08, mitte = true, sofort = true } = {}) {
    if (kasten.isEmpty()) return;
    const x = mitte ? 0 : (kasten.min.x + kasten.max.x) / 2;
    const y = (kasten.min.y + kasten.max.y) / 2;
    const halb = Math.tan((this.kamera.fov * Math.PI) / 360);
    const seitlich = Math.max(kasten.max.x - x, x - kasten.min.x);
    const hoch = (kasten.max.y - kasten.min.y) / 2;
    const vorn = Math.min(kasten.max.z, 8);
    this.soll = { x, y, z: Math.max(hoch / halb, seitlich / halb / this.kamera.aspect) * luft + vorn };
    if (sofort) this.ist = { ...this.soll };
  }

  /** Lässt den Ausschnitt weitergleiten; `false`: angekommen */
  gleiten(takt: number): boolean {
    const w = 1 - 0.86 ** takt;
    let offen = false;
    for (const k of ["x", "y", "z"] as const) {
      const fehlt = this.soll[k] - this.ist[k];
      if (Math.abs(fehlt) > 0.02) offen = true;
      this.ist[k] = Math.abs(fehlt) > 0.02 ? this.ist[k] + fehlt * w : this.soll[k];
    }
    return offen;
  }

  zeichnen() {
    this.kamera.position.set(this.ist.x, this.ist.y, this.ist.z);
    this.flugzeug();
    const an = performance.now();
    this.zeichner?.render(this.szene, this.kamera);
    this.dauern = [...this.dauern.slice(1), performance.now() - an];
    this.dauer = Math.min(...this.dauern);
  }

  weg() {
    this.umhaengen(null);
    this.spielen(null);
    this.miniMe(null);
    this.tragen([]);
    this.ausziehen();
    this.farbe.dispose();
    this.funke.dispose();
    this.zeichner?.dispose();
    this.zeichner?.forceContextLoss();
    this.flaeche?.remove();
  }
}

/** Weniger Grad sind nicht zu sehen: Dann bleibt der einfache Quader. */
const GERADE = 0.01;

/** Mitte eines Teils in Bildpunkten unter dem Hals */
function mitteUnten(t: Modellteil, texturen: Texturen, mass: number): number {
  const hoehen = netz([t], texturen, { mass }).stellen.filter((_, i) => i % 3 === 1);
  return -(hoehen.reduce((a, b) => Math.min(a, b), Infinity) + hoehen.reduce((a, b) => Math.max(a, b), -Infinity)) / 2;
}

const VOLL = 2 * Math.PI;
/** Auf dem kürzesten Weg; nach einem ganzen Salto dreht sich beim Ausblenden nichts zurück. */
const mischen = (von: number, nach: number, kraft: number) => {
  if (kraft >= 1) return nach;
  const w = nach - von;
  return von + (w - Math.round(w / VOLL) * VOLL) * kraft;
};

// ---------------------------------------------------------------- Was ein Emote mitbringt

interface Funkenart {
  farben: Vektor[];
  leben: number;
  groesse: number;
  /** Steigen in Bildpunkten je Sekunde */
  steigt: number;
  /** nach außen (> 0) oder nach innen (< 0), in Vielfachen der Streuung */
  hinaus: number;
}
const f = (farben: string, leben: number, groesse: number, steigt: number, hinaus: number): Funkenart => ({
  farben: farben.split(" ").map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Vektor),
  leben,
  groesse,
  steigt,
  hinaus,
});
/** Angelehnt an die Partikel von Minecraft */
const FUNKEN: Record<string, Funkenart> = {
  portal: f("b04cf0 7a22c9 d99bff", 1, 0.9, 0, -1.6),
  soul: f("7ff4f7 35c4cf d6ffff", 1.2, 1.2, 9, 0.2),
  enchant: f("e9d9ff b79cf2 ffffff", 1.1, 0.8, -6, -0.8),
  flame: f("ffb02e ff6a13 ffe27a", 0.7, 1.1, 8, 0),
  smoke: f("4a4a4a 6b6b6b 333333", 1.3, 1.5, 10, 0.5),
  heart: f("ff3b4e ff6b7a", 1, 1.6, 7, 0.2),
  note: f("59d64a 2fb6ff ffcf33 ff5fb0", 0.9, 1.4, 8, 0.2),
  snow: f("ffffff dcecff", 1.6, 0.8, -10, 0.3),
  spark: f("fff3b0 ffd34d ffffff", 0.5, 0.7, -4, 2),
};

/** 0 bis 1, für denselben Funken immer gleich */
const zufall = (nr: number, salz: number) => {
  const x = Math.sin(nr * 127.1 + salz * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

class Emoteteile {
  private netze: Mesh[] = [];
  private wurzeln: Object3D[] = [];
  private schritte: ((t: number, kraft: number, mass: number) => void)[] = [];

  constructor(
    e: Emote,
    private leib: Leib,
    ganz: Group,
    boden: Group,
    farbe: RawShaderMaterial,
    funke: RawShaderMaterial,
  ) {
    const modell = (parts: Modellteil[], ohneLage = false) => {
      const m = new Mesh(geometrie(netz(parts, e.textures, { ohneLage })), farbe);
      this.netze.push(m);
      return m;
    };

    for (const p of e.props ?? []) {
      const m = modell(p.parts);
      m.position.set(...figurstelle(p.at ?? [0, 0, 0]));
      m.rotation.copy(figurdrehung(p.rot ?? [0, 0, 0]));
      traeger(leib, p.on, p.half).add(m);
      this.wurzeln.push(m);
      this.schritte.push((t, kraft) => {
        m.visible = kraft > 0 && t >= (p.from ?? 0) && (p.to === undefined || t < p.to);
        m.scale.setScalar(Math.max(1e-4, (p.scale ?? 1) * kraft));
      });
    }

    for (const q of e.particles ?? []) {
      const art = FUNKEN[q.kind];
      if (!art) continue;
      const rate = q.rate ?? 8;
      const zahl = Math.ceil(rate * art.leben) + 1;
      const g = new BufferGeometry();
      const [stellen, farben, groessen] = [new Float32Array(zahl * 3), new Float32Array(zahl * 3), new Float32Array(zahl)];
      g.setAttribute("position", new Float32BufferAttribute(stellen, 3));
      g.setAttribute("color", new Float32BufferAttribute(farben, 3));
      g.setAttribute("groesse", new Float32BufferAttribute(groessen, 1));
      const punkte = new Points(g, funke);
      punkte.frustumCulled = false;
      boden.add(punkte);
      this.wurzeln.push(punkte);
      const quelle = traeger(leib, q.on ?? "body", q.half);
      const mitte = new Vector3();
      this.schritte.push((t, kraft, mass) => {
        punkte.visible = kraft > 0;
        if (!punkte.visible) return;
        funke.uniforms.mass = { value: mass };
        boden.updateMatrixWorld(true);
        boden.worldToLocal(quelle.localToWorld(mitte.set(...figurstelle(q.at ?? [0, 0, 0]))));
        const neuester = Math.floor((t - (q.from ?? 0)) * rate);
        const [st, fa, gr] = ["position", "color", "groesse"].map((n) => g.getAttribute(n)) as [Float32BufferAttribute, Float32BufferAttribute, Float32BufferAttribute];
        for (let i = 0; i < zahl; i++) {
          const nr = neuester - i;
          const geboren = (q.from ?? 0) + nr / rate;
          const alter = (t - geboren) / art.leben;
          if (nr < 0 || alter < 0 || alter >= 1 || geboren >= (q.to ?? Infinity)) {
            gr.setX(i, 0);
            continue;
          }
          const [winkel, hoch] = [zufall(nr, 1) * VOLL, zufall(nr, 2) * 2 - 1];
          const flach = Math.sqrt(1 - hoch * hoch);
          const weit = (q.spread ?? 4) * (Math.cbrt(zufall(nr, 3)) + (art.hinaus < 0 ? -art.hinaus * (1 - alter) : art.hinaus * alter));
          st.setXYZ(i, mitte.x + Math.cos(winkel) * flach * weit, mitte.y + hoch * weit + art.steigt * art.leben * alter, mitte.z + Math.sin(winkel) * flach * weit);
          gr.setX(i, art.groesse * 1.25 * (1 - alter * alter) * (0.7 + 0.6 * zufall(nr, 4)));
          fa.setXYZ(i, ...(art.farben[Math.floor(zufall(nr, 5) * art.farben.length)] ?? [1, 1, 1]));
        }
        st.needsUpdate = fa.needsUpdate = gr.needsUpdate = true;
      });
    }

    const k = e.costume;
    if (k) {
      // steht anstelle der Figur, wächst und schrumpft von den Füßen aus
      const fuesse = new Group();
      fuesse.position.y = BODEN;
      const gestalt = new Group();
      fuesse.add(gestalt);
      ganz.add(fuesse);
      this.wurzeln.push(fuesse);
      const steif = k.parts.filter((t) => !t.follow);
      if (steif.length) gestalt.add(modell(steif));
      const lose = k.parts.flatMap((t) => {
        if (!t.follow) return [];
        const gelenk = new Group();
        gelenk.position.set(...figurstelle(t.at ?? [0, 0, 0]));
        const m = modell([t], true);
        m.rotation.copy(figurdrehung(t.rot ?? [0, 0, 0]));
        gelenk.add(m);
        gestalt.add(gelenk);
        return [{ gelenk, spur: k.tracks?.[t.follow as Exclude<Koerperteil, "body">] }];
      });
      this.schritte.push((t, kraft) => {
        fuesse.visible = kraft > 0;
        leib.wurzel.visible = !fuesse.visible;
        fuesse.scale.setScalar((k.scale ?? 1) * (0.35 + 0.65 * kraft));
        gestalt.position.y = -BODEN + (k.hop ? Math.abs(Math.sin((Math.PI * t) / (k.hop_cycle ?? 0.5))) * k.hop * kraft : 0);
        for (const { gelenk, spur } of lose) {
          const [x, y, z] = spur ? spurwert(spur, t) : [0, 0, 0];
          gelenk.rotation.copy(figurdrehung([x * kraft, y * kraft, z * kraft]));
        }
      });
    }
  }

  bewegen(t: number, kraft: number, mass: number) {
    for (const s of this.schritte) s(t, kraft, mass);
  }

  weg() {
    this.leib.wurzel.visible = true;
    this.wurzeln.forEach((w) => {
      w.removeFromParent();
      if (w instanceof Points) (w.geometry as BufferGeometry).dispose();
    });
    this.netze.forEach((n) => n.geometry.dispose());
  }
}
