import { Group, Mesh, PerspectiveCamera, Scene, WebGLRenderer, type BufferGeometry, type RawShaderMaterial, type Texture } from "three";
import type { Arme } from "../bruecke/typen";
import { quader, stoff, textur } from "../skin3d/figur";
import { teile, type Teil } from "../skin3d/koerper";
import type { Leinwand } from "../skin3d/textur";
import { gelenke, type Gelenke } from "./haltung";
import type { Haltung } from "./protokoll";

/** Drehpunkte; Höhe 0 liegt wie bei der Skinfigur in der Körpermitte (16 über den Füßen). */
const HUEFTE = -4;
const PUNKT: Record<Teil["name"], number> = { kopf: 8, rumpf: HUEFTE, armRechts: 6, armLinks: 6, beinRechts: HUEFTE, beinLinks: HUEFTE };
/** Bildausschnitt: vom Scheitel bis zu den Händen */
const HOCH = 25;
const MITTE = 4.6;

/** Die Spielfigur im Anruf: bewegt Kopf, Arme und Beine nach der Haltung, die über die Leitung kommt. */
export class Anruffigur {
  readonly flaeche: HTMLCanvasElement;
  private zeichner: WebGLRenderer;
  private szene = new Scene();
  private kamera = new PerspectiveCamera(24, 1, 10, 200);
  private ganz = new Group();
  private oben = new Group();
  private glieder = {} as Record<Teil["name"], Group>;
  private jetzt: Gelenke | null = null;

  /** Wirft, wenn es kein WebGL gibt. */
  constructor() {
    this.zeichner = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    this.zeichner.debug.checkShaderErrors = false;
    this.flaeche = this.zeichner.domElement;
    this.oben.position.y = HUEFTE;
    this.ganz.add(this.oben);
    this.szene.add(this.ganz);
  }

  groesse(breite: number, hoehe: number, dichte: number) {
    this.zeichner.setPixelRatio(dichte);
    this.zeichner.setSize(breite, hoehe, false);
    this.kamera.aspect = breite / hoehe;
    const halb = Math.tan((this.kamera.fov * Math.PI) / 360);
    this.kamera.position.set(0, MITTE, Math.max(HOCH / 2 / halb, 18 / 2 / halb / this.kamera.aspect));
    this.kamera.updateProjectionMatrix();
    this.jetzt = null;
  }

  anziehen(skin: Leinwand, arme: Arme) {
    this.ausziehen();
    const bild = textur(skin);
    const [haut, lage] = [stoff(bild), stoff(bild, true)];
    for (const t of teile(arme)) {
      const g = new Group();
      const punkt = PUNKT[t.name];
      const arm = t.name.startsWith("arm") ? Math.sign(t.mitte[0]) : 0;
      for (const netz of [new Mesh(quader(t.masse, t.haut, 64, 64), haut), new Mesh(quader(t.masse, t.darueber, 64, 64, t.abstand), lage)]) {
        netz.position.set(0, t.mitte[1] - 16 - punkt, t.mitte[2]);
        g.add(netz);
      }
      const amRumpf = !t.name.startsWith("bein");
      g.position.set(t.mitte[0] + arm * 0.35, amRumpf ? punkt - HUEFTE : punkt, 0);
      (amRumpf ? this.oben : this.ganz).add(g);
      this.glieder[t.name] = g;
    }
    this.jetzt = null;
  }

  /** Zeichnet nur, wenn sich etwas bewegt hat. `weich`: 0 sofort, sonst Anteil des Wegs je Bild */
  stellen(h: Haltung, zeit: number, weich: number) {
    if (!this.glieder.kopf) return;
    const ziel = gelenke(h, zeit);
    const vorher = this.jetzt;
    const neu = { ...ziel };
    let bewegt = !vorher;
    if (vorher) {
      for (const k of Object.keys(ziel) as (keyof Gelenke)[]) {
        neu[k] = weich ? vorher[k] + (ziel[k] - vorher[k]) * weich : ziel[k];
        if (Math.abs(neu[k] - vorher[k]) > 0.0005) bewegt = true;
      }
    }
    if (!bewegt) return;
    this.jetzt = neu;
    const g = this.glieder;
    this.ganz.position.y = neu.dropY;
    this.oben.rotation.x = neu.bodyX;
    g.kopf.rotation.set(neu.headX - neu.bodyX, neu.headY, 0, "YXZ");
    g.armRechts.rotation.set(neu.rightArmX, 0, -0.045 - neu.rightArmZ);
    g.armLinks.rotation.set(neu.leftArmX, 0, 0.045);
    g.beinRechts.rotation.x = neu.rightLegX;
    g.beinLinks.rotation.x = neu.leftLegX;
    this.zeichner.render(this.szene, this.kamera);
  }

  weg() {
    this.ausziehen();
    this.zeichner.dispose();
    this.zeichner.forceContextLoss();
    this.flaeche.remove();
  }

  private ausziehen() {
    for (const g of Object.values(this.glieder)) {
      for (const netz of g.children as Mesh<BufferGeometry, RawShaderMaterial>[]) {
        netz.geometry.dispose();
        (netz.material.uniforms.bild?.value as Texture | undefined)?.dispose();
        netz.material.dispose();
      }
      g.removeFromParent();
    }
    this.glieder = {} as Record<Teil["name"], Group>;
  }
}
