/**
 * Cosmetics an der 3D-Figur (skinview3d): Hüte, Gürtel, Flügel und Buddys aus ihren Katalogen, Emotes als Haltung –
 * samt dem, was sie mitbringen (Requisiten, Verwandlung) – und das Mini Me. Alles so wie im Spiel
 * (`HatLayer`, `BuddyLayer`, `BuddyFollowers`, `EmotePoses`, `EmotePropLayer`, `EmoteEffects`,
 * `MiniMeLayer` in salami-core), damit der Shop zeigt, was man dort bekommt.
 *
 * Das Spiel rechnet im Modellraum von Minecraft: y nach unten, das Gesicht bei −z. skinview3d hat y
 * nach oben und das Gesicht bei +z – eine halbe Drehung um x. Drehungen um x bleiben dabei gleich,
 * Drehungen um y und z kehren sich um.
 */
import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
  type Material,
  type Object3D,
} from "three";
import { SkinObject, type PlayerObject, type SkinViewer } from "skinview3d";
import {
  sampleBody,
  sampleTrack,
  type CatalogBelt,
  type CatalogBuddy,
  type CatalogEmote,
  type CatalogHat,
  type CatalogWings,
  type EmoteLimb,
  type EmoteParticles,
  type EmotePart,
  type EmoteTrack,
  type HatPart,
  type ParticleKind,
  type Vec3,
} from "../../services/salami-cosmetics-service";
import type { Piece } from "../../services/salami-outfit";
import { boxQuads } from "./box-quads";

const radians = (degrees: number) => (degrees * Math.PI) / 180;
/** Hüte, Gürtel, Flügel, Buddys und Mini Me bewegen sich im Takt des Spiels (20 Ticks pro Sekunde). */
const TICKS_PER_SECOND = 20;

// ------------------------------------------------------------------ Würfel

/**
 * Baut Teile aus einem Katalog: farbige oder texturierte Würfel in Spieler-Pixeln, Teile mit Drehpunkt und Drehung.
 * Was `build` liefert, steht im Modellraum von Minecraft – die Gruppe darüber dreht ihn in den der Figur
 * ({@link minecraftSpace}).
 */
class BoxBuilder {
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials = new Map<string, Material>();

  private materialOf(color: string): Material {
    let material = this.materials.get(color);
    if (!material) {
      // auch leuchtende Modelle (Heiligenschein): im Spiel sind sie nur im Dunkeln heller als andere, ihre
      // Flächen sind schattiert wie bei jedem Modell – ganz ohne Licht wäre ein dicker Ring ein flacher Fleck
      material = new MeshStandardMaterial({ color });
      this.materials.set(color, material);
    }
    return material;
  }

  /** Texturierte Teile: ein Netz für alle Würfel, die Farbe steht an den Ecken jeder Fläche. */
  private texturedMesh(part: HatPart): Mesh {
    const quads = boxQuads(part);
    const color = new Color();
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const index: number[] = [];
    quads.forEach((quad, i) => {
      color.set(quad.color);
      for (const corner of quad.corners) {
        positions.push(...corner);
        normals.push(...quad.normal);
        colors.push(color.r, color.g, color.b);
      }
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    geometry.setIndex(index);
    this.geometries.push(geometry);
    let material = this.materials.get("texture");
    if (!material) {
      // beidseitig wie im Spiel: durch durchsichtige Bildpunkte sieht man die Rückseite von innen
      material = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide });
      this.materials.set("texture", material);
    }
    return new Mesh(geometry, material);
  }

  /** `bare`: ohne das eigene `at` und `rot` des Teils – es liegt dann um seinen Drehpunkt. */
  build(part: HatPart, bare = false): Group {
    const group = new Group();
    if (part.at && !bare) group.position.set(...part.at);
    // wie ein Modellteil in Minecraft: erst zum Drehpunkt, dann um z, y, x drehen
    if (part.rot && !bare) group.rotation.set(radians(part.rot[0]), radians(part.rot[1]), radians(part.rot[2]), "ZYX");
    if (part.texture && part.boxes.length > 0) group.add(this.texturedMesh(part));
    else for (const [x, y, z, w, h, d] of part.boxes) {
      const geometry = new BoxGeometry(w, h, d);
      this.geometries.push(geometry);
      const mesh = new Mesh(geometry, this.materialOf(part.color ?? "#ffffff"));
      mesh.position.set(x + w / 2, y + h / 2, z + d / 2);
      group.add(mesh);
    }
    for (const child of part.parts) group.add(this.build(child));
    return group;
  }

  dispose(): void {
    this.geometries.forEach((geometry) => geometry.dispose());
    this.materials.forEach((material) => material.dispose());
  }
}

/** Gruppe, in der man im Modellraum von Minecraft rechnet (y nach unten, vorn bei −z). */
function minecraftSpace(): Group {
  const root = new Group();
  root.rotation.x = Math.PI;
  return root;
}

/** Gruppe an der Figur, die am Boden bleibt, wenn ein Emote die ganze Figur bewegt ({@link poseBody}). */
function groundSpace(player: PlayerObject): Group {
  const ground = new Group();
  ground.userData.ground = true;
  // Ursprung am Hals der stehenden Figur, wie bei allem, was an `skin` hängt
  ground.position.copy(player.skin.position);
  player.add(ground);
  return ground;
}

// ------------------------------------------------------------------ Hüte

/** Abstand von der Körpermitte: über der Außenkante der Schulter, frei vom Kopf. */
const SHOULDER_X = 6.5;
/** So weit schwebt ein Schulter-Hut über der Schulter. */
const SHOULDER_FLOAT = 1;

export interface HatObject {
  /** Hängt am Kopf oder (Schulter-Hüte) am Körper der Figur. */
  root: Group;
  /** Schweben und Pendeln zur Zeit `seconds`. */
  animate(seconds: number): void;
  dispose(): void;
}

/** Baut einen Hut aus dem Katalog: farbige Würfel in Spieler-Pixeln, Teile mit Drehpunkt und Drehung. */
export function buildHat(hat: CatalogHat): HatObject {
  const builder = new BoxBuilder();
  const root = minecraftSpace();
  const float = new Group();
  const model = new Group();
  model.scale.setScalar(hat.scale);
  for (const part of hat.parts) model.add(builder.build(part));
  float.add(model);
  root.add(float);

  const onShoulder = hat.anchor === "shoulder";
  const animate = (seconds: number) => {
    const ticks = seconds * TICKS_PER_SECOND;
    const bob = Math.sin(ticks * 0.1) * hat.bob;
    float.position.set(onShoulder ? SHOULDER_X : 0, (onShoulder ? -SHOULDER_FLOAT : 0) - bob, 0);
    float.rotation.y = Math.sin(ticks * 0.07) * radians(hat.sway);
  };
  animate(0);

  return {
    root,
    animate,
    dispose() {
      root.removeFromParent();
      builder.dispose();
    },
  };
}

/** Setzt der Figur den Hut auf (an den Kopf, Schulter-Hüte an den Körper). */
export function attachHat(player: PlayerObject, hat: CatalogHat, object: HatObject): void {
  (hat.anchor === "shoulder" ? player.skin : player.skin.head).add(object.root);
}

const hatTops = new WeakMap<CatalogHat, number>();

/** Höchster Punkt eines Hutes (y im Kopf, nach oben negativ). */
function topOf(hat: CatalogHat): number {
  let top = hatTops.get(hat);
  if (top === undefined) {
    const builder = new BoxBuilder();
    const model = new Group();
    model.scale.setScalar(hat.scale);
    for (const part of hat.parts) model.add(builder.build(part));
    top = new Box3().setFromObject(model).min.y;
    builder.dispose();
    hatTops.set(hat, top);
  }
  return top;
}

/** Scheitel, auf dem ein Buddy oder Mini Me steht: der Kopf oder der höchste Hut darauf (wie `BuddyLayer`). */
export const headTop = (pieces: Piece[]): number =>
  Math.min(-8, ...pieces.flatMap((piece) => (piece.type === "hat" && piece.item.anchor === "head" ? [topOf(piece.item)] : [])));

// ------------------------------------------------------------------ Gürtel und Flügel

/** Takt des Schwingens im Stehen; den Rest der Bewegung gibt es im Spiel nur beim Gehen. */
interface IdleSwing {
  share: number;
  /** Radiant je Tick. */
  speed: number;
}
const BELT_SWING: IdleSwing = { share: 0.35, speed: 0.07 };
const WINGS_SWING: IdleSwing = { share: 0.6, speed: 0.09 };

/** Etwas, das fest am Oberkörper sitzt: Gürtel oder Flügel. */
export interface BodyObject {
  /** Schwingen zur Zeit `seconds`. */
  animate(seconds: number): void;
  dispose(): void;
}

/** Legt der Figur einen Gürtel an: fest am Oberkörper, der Nullpunkt liegt mitten im Hals. */
export const attachBelt = (player: PlayerObject, belt: CatalogBelt): BodyObject => attachToBody(player, belt, BELT_SWING);

/** Setzt der Figur Flügel an den Rücken – derselbe Nullpunkt wie beim Gürtel, eigener Takt. */
export const attachWings = (player: PlayerObject, wings: CatalogWings): BodyObject => attachToBody(player, wings, WINGS_SWING);

function attachToBody(player: PlayerObject, item: CatalogBelt | CatalogWings, idle: IdleSwing): BodyObject {
  const builder = new BoxBuilder();
  const root = minecraftSpace();
  const model = new Group();
  model.scale.setScalar(item.scale);
  const swinging: { pivot: Group; swing: Vec3 }[] = [];
  for (const part of item.parts) {
    if (!part.swing) {
      model.add(builder.build(part));
      continue;
    }
    // schwingt im schon gedrehten Teil um dessen Drehpunkt: at, rot, dann die Bewegung
    const own = new Group();
    if (part.at) own.position.set(...part.at);
    if (part.rot) own.rotation.set(radians(part.rot[0]), radians(part.rot[1]), radians(part.rot[2]), "ZYX");
    const pivot = builder.build(part, true);
    own.add(pivot);
    model.add(own);
    swinging.push({ pivot, swing: part.swing });
  }
  root.add(model);
  // der Rumpf der Figur dreht sich nicht, sein Gelenk ist der Hals
  player.skin.add(root);

  const animate = (seconds: number) => {
    const wave = idle.share * Math.sin(seconds * TICKS_PER_SECOND * idle.speed);
    for (const { pivot, swing } of swinging) {
      pivot.rotation.set(radians(swing[0]) * wave, radians(swing[1]) * wave, radians(swing[2]) * wave, "ZYX");
    }
  };
  animate(0);

  return {
    animate,
    dispose() {
      root.removeFromParent();
      builder.dispose();
    },
  };
}

// ------------------------------------------------------------------ Buddys

export const BUDDY_PLACES = ["hand", "shoulder", "head", "follow"] as const;
/** Wo der Buddy ist – wie `BuddyModule.Place` im Spiel. */
export type BuddyPlace = (typeof BUDDY_PLACES)[number];

/** Am Boden ist ein Buddy so viel größer als über der Schulter (`BuddyFollowers.SCALE`). */
const BUDDY_FOLLOW_SCALE = 1.6;
/** So hoch hüpft ein hinterherlaufender Buddy bei jedem Schritt: 0,14 Blöcke. */
const BUDDY_HOP = 0.14 * 16;

export interface BuddyObject {
  animate(seconds: number): void;
  dispose(): void;
}

/**
 * Gibt der Figur einen Buddy mit: er hängt unter der linken Hand, schwebt über der linken Schulter,
 * steht auf dem Kopf (Scheitel bei `head`, siehe {@link headTop}) oder hüpft neben ihr her. Sein Nullpunkt liegt unten
 * in der Mitte.
 */
export function attachBuddy(player: PlayerObject, buddy: CatalogBuddy, place: BuddyPlace, head = -8): BuddyObject {
  const builder = new BoxBuilder();
  const root = minecraftSpace();
  const float = new Group();
  const model = new Group();
  model.scale.setScalar(buddy.scale * (place === "follow" ? BUDDY_FOLLOW_SCALE : 1));
  for (const part of buddy.parts) model.add(builder.build(part));
  // höchster Punkt des Modells (oben ist negativ) – gemessen, solange es noch nirgends hängt
  const top = new Box3().setFromObject(model).min.y;
  float.add(model);
  root.add(float);

  const skin = player.skin;
  let ground: Group | null = null;
  switch (place) {
    case "shoulder":
      skin.add(root);
      break;
    case "head":
      // steht oben auf dem Kopf und dreht sich mit ihm
      skin.head.add(root);
      float.position.set(0, head, 0);
      break;
    case "hand":
      // hängt an seinem Scheitel unter dem Handende (10 Pixel unter der Schulter)
      skin.leftArm.add(root);
      float.position.set(1, 10.3, 0);
      model.position.y = -top;
      break;
    case "follow":
      // läuft auf dem Boden, auch wenn die Figur springt
      ground = groundSpace(player);
      ground.add(root);
      break;
  }

  const animate = (seconds: number) => {
    const ticks = seconds * TICKS_PER_SECOND;
    if (place === "shoulder") {
      // sanftes Schweben wie ein Schulter-Hut
      const bob = Math.sin(ticks * 0.1) * buddy.bob;
      float.position.set(SHOULDER_X, -SHOULDER_FLOAT - bob, 0);
      float.rotation.y = Math.sin(ticks * 0.07) * radians(buddy.sway);
    } else if (place === "hand") {
      float.rotation.z = Math.sin(ticks * 0.1) * 0.12;
    } else if (place === "follow") {
      // hüpft schräg hinter der Figur her, die Füße auf dem Boden (im Modell bei y 24); jeder Schritt ein
      // Hüpfer, dazu ein leichtes Wackeln
      const step = ticks * 0.5;
      float.position.set(11, 24 - Math.abs(Math.sin(step)) * BUDDY_HOP, 4);
      float.rotation.z = Math.sin(step) * 0.14;
    }
  };
  animate(0);

  return {
    animate,
    dispose() {
      root.removeFromParent();
      ground?.removeFromParent();
      builder.dispose();
    },
  };
}

// ------------------------------------------------------------------ Emotes

const BLEND_IN_SECONDS = 0.2;
const BLEND_OUT_SECONDS = 0.2;
/** Pause in der Vorschau, bevor ein Emote von vorn beginnt. */
const REPEAT_PAUSE_SECONDS = 0.7;

const partOf = (skin: SkinObject, part: EmotePart): Object3D => {
  switch (part) {
    case "head":
      return skin.head;
    case "right_arm":
      return skin.rightArm;
    case "left_arm":
      return skin.leftArm;
    case "right_leg":
      return skin.rightLeg;
    case "left_leg":
      return skin.leftLeg;
  }
};

/** Ruhige Haltung mit leicht pendelnden Armen, wie ein stehender Spieler in Minecraft. */
export function poseIdle(skin: SkinObject, seconds: number): void {
  skin.resetJoints();
  resetBody(skin);
  const ticks = seconds * TICKS_PER_SECOND;
  const out = Math.cos(ticks * 0.09) * 0.05 + 0.05;
  const swing = Math.sin(ticks * 0.067) * 0.05;
  skin.rightArm.rotation.set(swing, 0, -out);
  skin.leftArm.rotation.set(-swing, 0, out);
}

/** Stellt die ganze Figur wieder gerade hin (nach einem Emote mit `body`). */
export function resetBody(skin: SkinObject): void {
  const player = skin.parent;
  if (!player?.userData.moved) return;
  player.userData.moved = false;
  player.position.set(0, 0, 0);
  player.rotation.set(0, 0, 0);
  for (const child of player.children) {
    if (!child.userData.ground) continue;
    child.position.copy(skin.position);
    child.quaternion.identity();
  }
}

/**
 * Bewegt die ganze Figur samt allem, was an ihr hängt: `pos` in Pixeln und `rot` um den Punkt (0, `pivot`, 0), beides
 * im Modellraum von Minecraft. Was am Boden bleibt ({@link groundSpace}), macht die Bewegung nicht mit.
 */
function poseBody(skin: SkinObject, pivot: number, pos: Vec3, rot: Vec3): void {
  const player = skin.parent;
  if (!player) return;
  player.userData.moved = true;
  // der Hals (y 0 im Modellraum) liegt bei der Figur auf der Höhe von `skin`
  const turn = new Vector3(0, skin.position.y - pivot, 0);
  player.rotation.set(rot[0], -rot[1], -rot[2], "ZYX");
  player.position.set(pos[0], -pos[1], -pos[2]).add(turn).sub(turn.clone().applyEuler(player.rotation));
  player.updateMatrix();
  skin.updateMatrix();
  const still = player.matrix.clone().invert().multiply(skin.matrix);
  for (const child of player.children) {
    if (child.userData.ground) still.decompose(child.position, child.quaternion, child.scale);
  }
}

const TURN = 2 * Math.PI;
/** Beim Überblenden auf dem kürzesten Weg: nach einer ganzen Umdrehung dreht sich nichts zurück. */
const blendAngle = (from: number, to: number, weight: number): number => {
  if (weight >= 1) return to;
  const way = to - from;
  return from + (way - Math.round(way / TURN) * TURN) * weight;
};

/**
 * Legt die Haltung eines Emotes über die aktuelle: `t` Sekunden seit Beginn, `weight` (0..1) blendet
 * weich über, damit Anfang und Ende nicht springen.
 */
export function poseEmote(skin: SkinObject, emote: CatalogEmote, t: number, weight: number): void {
  for (const track of emote.tracks) {
    const [x, y, z] = sampleTrack(track, t);
    const rotation = partOf(skin, track.part).rotation;
    rotation.set(
      blendAngle(rotation.x, x, weight),
      blendAngle(rotation.y, -y, weight),
      blendAngle(rotation.z, -z, weight),
      "ZYX",
    );
  }
  if (emote.body) {
    const { pos, rot } = sampleBody(emote.body, t);
    const blend = (values: Vec3, way: (value: number) => number) => values.map(way) as Vec3;
    poseBody(skin, emote.body.pivot, blend(pos, (v) => v * weight), blend(rot, (v) => blendAngle(0, v, weight)));
  }
}

/** Wo ein Emote in der Dauerschleife der Vorschau gerade ist: `t` Sekunden seit seinem Beginn, `weight` blendet ein und aus. */
export function emoteClock(emote: CatalogEmote, seconds: number): { t: number; weight: number } {
  if (emote.loop) return { t: seconds, weight: Math.min(1, seconds / BLEND_IN_SECONDS) };
  const t = seconds % (emote.duration + BLEND_OUT_SECONDS + REPEAT_PAUSE_SECONDS);
  const fadeIn = Math.min(1, t / BLEND_IN_SECONDS);
  const fadeOut = t <= emote.duration ? 1 : Math.max(0, 1 - (t - emote.duration) / BLEND_OUT_SECONDS);
  return { t, weight: Math.min(fadeIn, fadeOut) };
}

/** Spielt ein Emote in Dauerschleife: Haltung zur Zeit `seconds` seit dem Start der Vorschau. */
export function playEmote(skin: SkinObject, emote: CatalogEmote, seconds: number): void {
  const { t, weight } = emoteClock(emote, seconds);
  if (weight > 0) poseEmote(skin, emote, t, weight);
}

/** Was ein Emote außer der Haltung zeigt: Requisiten an Körperteilen und die Figur einer Verwandlung. */
export interface EmoteExtrasObject {
  /** `t` Sekunden seit Beginn des Emotes, `weight` wie bei {@link poseEmote}; 0 = das Emote läuft nicht. */
  update(t: number, weight: number): void;
  dispose(): void;
}

interface ParticleLook {
  colors: string[];
  /** Lebensdauer in Sekunden. */
  life: number;
  /** Kantenlänge in Pixeln. */
  size: number;
  /** Aufsteigen in Pixeln je Sekunde (negativ: fallen). */
  rise: number;
  /** So viel weiter außen beginnen (`< 0`) oder enden (`> 0`) sie, in Vielfachen der Streuung. */
  out: number;
}

/** Vereinfacht: im Spiel sind es die Partikel von Minecraft, hier farbige Punkte mit derselben Bewegung. */
const PARTICLE_LOOKS: Record<ParticleKind, ParticleLook> = {
  portal: { colors: ["#b04cf0", "#7a22c9", "#d99bff"], life: 1, size: 0.9, rise: 0, out: -1.6 },
  soul: { colors: ["#7ff4f7", "#35c4cf", "#d6ffff"], life: 1.2, size: 1.2, rise: 9, out: 0.2 },
  enchant: { colors: ["#e9d9ff", "#b79cf2", "#ffffff"], life: 1.1, size: 0.8, rise: -6, out: -0.8 },
  flame: { colors: ["#ffb02e", "#ff6a13", "#ffe27a"], life: 0.7, size: 1.1, rise: 8, out: 0 },
  smoke: { colors: ["#4a4a4a", "#6b6b6b", "#333333"], life: 1.3, size: 1.5, rise: 10, out: 0.5 },
  heart: { colors: ["#ff3b4e", "#ff6b7a"], life: 1, size: 1.6, rise: 7, out: 0.2 },
  note: { colors: ["#59d64a", "#2fb6ff", "#ffcf33", "#ff5fb0"], life: 0.9, size: 1.4, rise: 8, out: 0.2 },
  snow: { colors: ["#ffffff", "#dcecff"], life: 1.6, size: 0.8, rise: -10, out: 0.3 },
  spark: { colors: ["#fff3b0", "#ffd34d", "#ffffff"], life: 0.5, size: 0.7, rise: -4, out: 2 },
};

/** Zufallszahl 0..1, für dasselbe Partikel immer dieselbe – so ist jedes Bild einer Vorschau wiederholbar. */
const chance = (index: number, salt: number): number => {
  const x = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Zeichnet eine Partikelquelle: sie sitzt an ihrem Körperteil, die Partikel steigen und fallen aber senkrecht. */
function particleCloud(player: PlayerObject, source: EmoteParticles) {
  const look = PARTICLE_LOOKS[source.kind];
  const slots = Math.ceil(source.rate * look.life) + 1;
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), slots);
  mesh.frustumCulled = false;
  const ground = groundSpace(player);
  ground.add(mesh);
  const colors = look.colors.map((color) => new Color(color));
  const limb = limbOf(player.skin, source.on);
  const skin = player.skin;
  const matrix = new Matrix4();
  const center = new Vector3();
  return {
    update(t: number, weight: number) {
      mesh.visible = weight > 0;
      if (!mesh.visible) return;
      // Mitte der Quelle: vom Körperteil in den Raum am Boden (Ursprung am Hals der stehenden Figur)
      center.set(source.at[0], -source.at[1], -source.at[2]);
      if (limb !== skin) {
        limb.updateMatrix();
        center.applyMatrix4(limb.matrix);
      }
      player.updateMatrix();
      skin.updateMatrix();
      center.applyMatrix4(skin.matrix).applyMatrix4(player.matrix).sub(skin.position);
      const end = source.to ?? Infinity;
      const newest = Math.floor((t - source.from) * source.rate);
      for (let slot = 0; slot < slots; slot++) {
        const index = newest - slot;
        const born = source.from + index / source.rate;
        const age = (t - born) / look.life;
        const alive = index >= 0 && age >= 0 && age < 1 && born < end;
        if (!alive) {
          mesh.setMatrixAt(slot, matrix.makeScale(0, 0, 0));
          continue;
        }
        // gleichmäßig in einer Kugel um die Quelle, dazu der Weg nach außen oder innen
        const turn = chance(index, 1) * TURN;
        const up = chance(index, 2) * 2 - 1;
        const flat = Math.sqrt(1 - up * up);
        const reach = source.spread * (Math.cbrt(chance(index, 3)) + (look.out < 0 ? -look.out * (1 - age) : look.out * age));
        const size = look.size * (1 - age * age) * (0.7 + 0.6 * chance(index, 4));
        matrix.makeScale(size, size, size);
        matrix.setPosition(
          center.x + Math.cos(turn) * flat * reach,
          center.y + up * reach + look.rise * look.life * age,
          center.z + Math.sin(turn) * flat * reach,
        );
        mesh.setMatrixAt(slot, matrix);
        mesh.setColorAt(slot, colors[Math.floor(chance(index, 5) * colors.length)]);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    dispose() {
      ground.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as Material).dispose();
      mesh.dispose();
    },
  };
}

/** Körperteil, an dem eine Requisite hängt; der Rumpf dreht sich nicht, sein Gelenk ist der Hals. */
const limbOf = (skin: SkinObject, limb: EmoteLimb): Object3D => (limb === "body" ? skin : partOf(skin, limb));

/**
 * Hängt an die Figur, was das Emote mitbringt – oder liefert `null`, wenn es nichts mitbringt. Was
 * geworfen wird, liegt bis zum Wurf als Requisite in der Hand; den Flug zeigt nur das Spiel.
 */
export function attachEmoteExtras(player: PlayerObject, emote: CatalogEmote): EmoteExtrasObject | null {
  if (emote.props.length === 0 && emote.particles.length === 0 && !emote.costume) return null;
  const builder = new BoxBuilder();
  const roots: Group[] = [];
  const updates: ((t: number, weight: number) => void)[] = [];
  const skin = player.skin;
  const clouds = emote.particles.map((source) => particleCloud(player, source));
  updates.push((t, weight) => clouds.forEach((cloud) => cloud.update(t, weight)));

  for (const prop of emote.props) {
    const root = minecraftSpace();
    const holder = new Group();
    holder.position.set(...prop.at);
    holder.rotation.set(radians(prop.rot[0]), radians(prop.rot[1]), radians(prop.rot[2]), "ZYX");
    for (const part of prop.parts) holder.add(builder.build(part));
    root.add(holder);
    limbOf(skin, prop.on).add(root);
    roots.push(root);
    updates.push((t, weight) => {
      holder.visible = weight > 0 && t >= prop.from && (prop.to === null || t < prop.to);
      // die Requisite wächst mit dem Einblenden des Emotes
      holder.scale.setScalar(Math.max(prop.scale * weight, 1e-4));
    });
  }

  // Cape und Elytra hängen nicht an `skin`: bei einer Verwandlung verschwinden sie mit der Figur
  let hidden: PlayerObject["backEquipment"] = null;
  const hideBack = (hide: boolean) => {
    if (hide && player.backEquipment) {
      hidden = player.backEquipment;
      player.backEquipment = null;
    } else if (!hide && hidden) {
      player.backEquipment = hidden;
      hidden = null;
    }
  };

  const costume = emote.costume;
  if (costume) {
    // steht anstelle der Figur: der Nullpunkt des Modells ist ihr Hals, der Boden liegt bei y 24
    const root = minecraftSpace();
    root.position.copy(skin.position);
    const feet = new Group();
    feet.position.set(0, 24, 0);
    const figure = new Group();
    feet.add(figure);
    root.add(feet);
    const pieces: { pivot: Group; track: EmoteTrack | undefined }[] = [];
    for (const part of costume.parts) {
      if (!part.follow) {
        figure.add(builder.build(part));
        continue;
      }
      // dreht sich um sein `at` wie das Körperteil: erst die Bewegung, dann die eigene Grundhaltung
      const pivot = new Group();
      if (part.at) pivot.position.set(...part.at);
      const own = new Group();
      if (part.rot) own.rotation.set(radians(part.rot[0]), radians(part.rot[1]), radians(part.rot[2]), "ZYX");
      own.add(builder.build(part, true));
      pivot.add(own);
      figure.add(pivot);
      pieces.push({ pivot, track: costume.tracks.find((track) => track.part === part.follow) });
    }
    player.add(root);
    roots.push(root);
    updates.push((t, weight) => {
      const shown = weight > 0;
      hideBack(shown);
      root.visible = shown;
      skin.visible = !shown;
      // wächst beim Verwandeln und schrumpft am Ende wieder, wie im Spiel
      feet.scale.setScalar(costume.scale * (0.35 + 0.65 * weight));
      const hop = costume.hop > 0 ? Math.abs(Math.sin((Math.PI * t) / costume.hopCycle)) * costume.hop * weight : 0;
      figure.position.set(0, -24 - hop, 0);
      for (const { pivot, track } of pieces) {
        const [x, y, z] = track ? sampleTrack(track, t) : [0, 0, 0];
        pivot.rotation.set(x * weight, y * weight, z * weight, "ZYX");
      }
    });
  }

  const update = (t: number, weight: number) => updates.forEach((apply) => apply(t, weight));
  update(0, 0);
  return {
    update,
    dispose() {
      roots.forEach((root) => root.removeFromParent());
      clouds.forEach((cloud) => cloud.dispose());
      if (costume) {
        skin.visible = true;
        hideBack(false);
      }
      builder.dispose();
    },
  };
}

// ------------------------------------------------------------------ Mini Me

export const MINI_ME_PLACES = ["hand", "shoulder", "head", "follow"] as const;
/** Wo das Mini Me ist – wie `MiniMeModule.Place` im Spiel. */
export type MiniMePlace = (typeof MINI_ME_PLACES)[number];

const MINI_SCALE = 0.28;

export interface MiniMeObject {
  /** Übernimmt Skin und Armform der großen Figur (nach jedem Laden des Skins aufrufen). */
  syncSkin(player: PlayerObject): void;
  animate(seconds: number): void;
  dispose(): void;
}

/** Hängt ein kleines Abbild der Figur an sie: an die Hand, auf Schulter oder Kopf, oder es läuft nebenher. `head`: siehe {@link headTop}. */
export function attachMiniMe(player: PlayerObject, place: MiniMePlace, head = -8): MiniMeObject {
  const mini = new SkinObject();
  mini.scale.setScalar(MINI_SCALE);
  const skin = player.skin;
  let ground: Group | null = null;
  // Position des Halses der kleinen Figur; ihr Rumpf ist 12 Pixel hoch, die Beine noch einmal 12
  switch (place) {
    case "hand":
      // hängt mit erhobenem Arm an der linken Hand (10,5 Pixel unter der Schulter)
      skin.leftArm.add(mini);
      mini.position.set(1 + 6 * MINI_SCALE, -(10.5 + 7.5 * MINI_SCALE), 0);
      break;
    case "shoulder":
      // sitzt auf der rechten Schulter, die Hüfte auf Schulterhöhe
      skin.add(mini);
      mini.position.set(-6.8, 0.2 + 12 * MINI_SCALE, 0);
      break;
    case "head":
      skin.head.add(mini);
      mini.position.set(0, 0.6 - head + 12 * MINI_SCALE, 0);
      break;
    case "follow":
      // läuft neben der Figur her, die Füße auf dem Boden
      ground = groundSpace(player);
      ground.add(mini);
      mini.position.set(10, -24 + 24 * MINI_SCALE, 3);
      break;
  }

  const animate = (seconds: number) => {
    const ticks = seconds * TICKS_PER_SECOND;
    mini.resetJoints();
    if (place === "hand") {
      const dangle = Math.sin(ticks * 0.1) * 0.18;
      mini.rightArm.rotation.x = Math.PI;
      mini.leftArm.rotation.z = 0.25 + Math.sin(ticks * 0.07) * 0.05;
      mini.rightLeg.rotation.x = dangle;
      mini.leftLeg.rotation.x = -dangle;
    } else if (place === "follow") {
      const swing = Math.sin(ticks * 0.5) * 0.5;
      mini.rightLeg.rotation.x = swing * 1.4;
      mini.leftLeg.rotation.x = -swing * 1.4;
      mini.rightArm.rotation.x = -swing;
      mini.leftArm.rotation.x = swing;
    } else {
      // sitzt und baumelt mit den Beinen
      mini.rightLeg.rotation.set(-1.41 + Math.sin(ticks * 0.12) * 0.12, -0.31, 0, "ZYX");
      mini.leftLeg.rotation.set(-1.41 + Math.sin(ticks * 0.12 + 1.6) * 0.12, 0.31, 0, "ZYX");
      mini.rightArm.rotation.x = -0.63;
      mini.leftArm.rotation.x = -0.63;
    }
  };
  animate(0);

  return {
    syncSkin(source) {
      mini.modelType = source.skin.modelType;
      mini.map = source.skin.map;
    },
    animate,
    dispose() {
      mini.removeFromParent();
      ground?.removeFromParent();
      // Geometrie und Material gehören der kleinen Figur, das Skin-Bild der großen
      mini.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        (Array.isArray(object.material) ? object.material : [object.material]).forEach((material: Material) => material.dispose());
      });
    },
  };
}

// ------------------------------------------------------------------ Bildausschnitt

/** Wie die Figur im Bild steht. */
export interface CosmeticsView {
  /**
   * `body`: die ganze Figur. `head`: Kopf und Schultern, für Hüte. `top`: Kopf mit Platz darüber, für
   * das, was auf ihm steht. `wide`: mit Platz neben der Figur. `tall`: mit Platz über dem Kopf, für
   * Requisiten, die hoch über die Figur ragen (das Schild bei „Frohe Weihnachten“). `leap`: dasselbe
   * für Sprünge und Flüge bis fast eine Figur hoch. `hip`: Hüfte und Beine nah,
   * für Gürtel. `chest`: Kopf bis Hüfte, für Schal, Kette und Taschen. `back`: der Oberkörper mit Platz für Flügel. `set`: ganze Figur mit etwas Luft für hohe Hüte,
   * `winged`: dasselbe mit Platz für Flügel an den Seiten; `wings`: Flügel von hinten, im Hochformat weiter weg.
   */
  focus: "body" | "head" | "top" | "wide" | "tall" | "leap" | "hip" | "chest" | "back" | "set" | "winged" | "wings";
  /** Näher heran als üblich (Cape am Rücken). */
  close?: boolean;
  /** Drehung um die Hochachse (Radiant): positiv holt die rechte Seite der Figur nach vorn, negativ die linke. */
  rotation: number;
}

/** Leicht nach vorn geneigt, damit man die Figur räumlich sieht. */
const TILT = 0.1;

/** Hängt ein getragenes Teil an die Figur. `head`: siehe {@link headTop}. */
export function attachPiece(player: PlayerObject, piece: Piece, head: number): BodyObject {
  switch (piece.type) {
    case "hat": {
      const object = buildHat(piece.item);
      attachHat(player, piece.item, object);
      return object;
    }
    case "belt":
      return attachBelt(player, piece.item);
    case "wings":
      return attachWings(player, piece.item);
    case "buddy":
      return attachBuddy(player, piece.item, piece.place, head);
  }
}

/** Ausschnitt, in dem man das Gezeigte gut sieht (ohne Cosmetic: die ganze Figur). */
export function viewOf(shown: {
  pieces?: Piece[];
  emote?: CatalogEmote | null;
  miniMe?: MiniMePlace | null;
  /** Cape oder Elytra am Rücken. */
  back?: "cape" | "elytra" | null;
}): CosmeticsView {
  // Cape und Elytra sieht man von hinten: die Figur dreht den Rücken schräg zur Kamera
  if (shown.back) return { focus: shown.back === "elytra" ? "wide" : "body", rotation: Math.PI - 0.5, close: shown.back === "cape" };
  // auf einem Hut braucht das Mini Me mehr Platz nach oben
  if (shown.miniMe === "head" && shown.pieces?.some((piece) => piece.type === "hat")) return { focus: "tall", rotation: 0.45 };
  if (shown.miniMe) return { focus: "wide", rotation: shown.miniMe === "hand" || shown.miniMe === "follow" ? -0.4 : 0.45 };
  if (shown.emote) {
    // eine Verwandlung ist länger als die Figur breit: etwas mehr von der Seite
    if (shown.emote.costume) return { focus: "wide", rotation: 0.6 };
    // wer hoch springt oder fliegt, braucht den Platz darüber
    const rise = Math.max(0, ...(shown.emote.body?.keys ?? []).map((key) => -(key.pos?.[1] ?? 0)));
    if (rise > 12) return { focus: "leap", rotation: 0.3 };
    return reachesHigh(shown.emote) || rise > 6 ? { focus: "tall", rotation: 0.2 } : { focus: "body", rotation: 0.35 };
  }
  const pieces = shown.pieces ?? [];
  if (pieces.length === 0) return { focus: "body", rotation: 0.35 };
  if (pieces.length === 1) return pieceView(pieces[0]);
  // alles sitzt oben; was über der Schulter schwebt, ist links
  const above = (piece: Piece) => piece.type === "hat" || (piece.type === "buddy" && piece.place === "shoulder");
  if (pieces.every(above)) return { focus: "head", rotation: -0.35 };
  // ein ganzes Set: Kopf und Hüfte müssen zusammen ins Bild, Flügel ragen seitlich hervor
  if (pieces.some((piece) => piece.type === "wings")) return { focus: "winged", rotation: -0.3 };
  return { focus: pieces.some((piece) => piece.type === "buddy" && piece.place === "head") ? "tall" : "set", rotation: -0.45 };
}

/** Blick auf ein einzelnes Teil. */
function pieceView(piece: Piece): CosmeticsView {
  switch (piece.type) {
    case "hat":
      // Schulter-Hüte schweben links
      return { focus: "head", rotation: piece.item.anchor === "shoulder" ? -0.5 : -0.35 };
    case "belt":
      return beltView(piece.item);
    case "wings":
      // sitzen am Rücken: fast gerade von hinten, damit man beide sieht
      return { focus: "wings", rotation: Math.PI - 0.35 };
    case "buddy":
      // immer links: über der Schulter, unter der Hand oder schräg hinter der Figur
      if (piece.place === "shoulder") return { focus: "head", rotation: -0.5 };
      if (piece.place === "head") return { focus: "top", rotation: -0.35 };
      return piece.place === "hand" ? { focus: "body", rotation: -0.55 } : { focus: "wide", rotation: -0.4 };
  }
}

/**
 * Blick auf einen Gürtel: von der Seite, an der das meiste hängt (Schwert links, Schwanz hinten). Was den
 * Körper nur umschließt (Obi), zählt dafür nicht. Was am Hals sitzt, sieht man von vorn.
 */
function beltView(belt: CatalogBelt): CosmeticsView {
  if (belt.slot === "neck") return { focus: "chest", rotation: -0.35 };
  const weight = { left: 0, right: 0, back: 0, front: 0 };
  let reach = 0;
  let lowest = 0;
  const visit = (parts: HatPart[], parent: Matrix4) => {
    for (const part of parts) {
      const place = new Group();
      if (part.at) place.position.set(...part.at);
      if (part.rot) place.rotation.set(radians(part.rot[0]), radians(part.rot[1]), radians(part.rot[2]), "ZYX");
      place.updateMatrix();
      const matrix = parent.clone().multiply(place.matrix);
      for (const [x, y, z, w, h, d] of part.boxes) {
        const center = new Vector3(x + w / 2, y + h / 2, z + d / 2).applyMatrix4(matrix);
        const volume = w * h * d;
        // der Körper reicht von x −4 bis 4 und z −2 bis 2
        if (center.x > 4) weight.left += volume;
        else if (center.x < -4) weight.right += volume;
        else if (center.z > 2) weight.back += volume;
        else if (center.z < -2) weight.front += volume;
        for (const cornerX of [x, x + w]) {
          for (const cornerY of [y, y + h]) {
            for (const cornerZ of [z, z + d]) {
              const corner = new Vector3(cornerX, cornerY, cornerZ).applyMatrix4(matrix);
              lowest = Math.max(lowest, corner.y);
              reach = Math.max(reach, Math.hypot(corner.x, corner.z), Math.abs(corner.y - 12));
            }
          }
        }
      }
      visit(part.parts, matrix);
    }
  };
  visit(belt.parts, new Matrix4().makeScale(belt.scale, belt.scale, belt.scale));
  // was sehr weit absteht (langer Schwanz), braucht die ganze Figur im Bild
  // y läuft vom Hals (0) nach unten, die Hüfte liegt bei 12
  // was auf dem Rücken sitzt (Gitarre, Skateboard), hängt mit dem Ende unter die Hüfte, gehört aber zum Oberkörper
  const focus = reach > 15 ? "body" : belt.slot === "back" || lowest < 12 ? "chest" : "hip";
  if (weight.back > Math.max(weight.left, weight.right, weight.front)) return { focus, rotation: Math.PI - 0.7 };
  if (Math.max(weight.left, weight.right) > weight.front) return { focus, rotation: weight.right > weight.left ? 0.9 : -0.9 };
  return { focus, rotation: -0.35 };
}

/** Ragt eine Requisite am Körper oder Kopf weit über den Kopf hinaus (y unter −14 Pixel)? */
function reachesHigh(emote: CatalogEmote): boolean {
  const lowest = (parts: HatPart[], offset: number): number =>
    Math.min(
      Infinity,
      ...parts.map((part) => {
        const y = offset + (part.at?.[1] ?? 0);
        return Math.min(Infinity, ...part.boxes.map((box) => y + box[1]), lowest(part.parts, y));
      }),
    );
  return emote.props.some((prop) => (prop.on === "body" || prop.on === "head") && lowest(prop.parts, prop.at[1]) * prop.scale < -14);
}

/** Höhe der Figur (die Kamera schaut auf ihre Mitte – für den Kopf rückt sie nach unten) und Vergrößerung. */
const FRAMES: Record<CosmeticsView["focus"], { y: number; zoom: number; /** Höchstens so viel mal das Seitenverhältnis: im Hochformat weiter weg. */ byWidth?: number }> = {
  body: { y: 0, zoom: 0.8, byWidth: 1.2 },
  head: { y: -13.5, zoom: 1.35, byWidth: 1.6 },
  top: { y: -16, zoom: 1.1 },
  chest: { y: -5, zoom: 1.42 },
  hip: { y: 6.4, zoom: 1.65 },
  back: { y: -3, zoom: 0.72 },
  wide: { y: 0, zoom: 0.72 },
  tall: { y: -7, zoom: 0.6 },
  leap: { y: -12, zoom: 0.5 },
  set: { y: -3, zoom: 0.68 },
  winged: { y: -3, zoom: 0.7, byWidth: 0.78 },
  wings: { y: -3, zoom: 0.72, byWidth: 0.68 },
};

/** Stellt Abstand, Höhe und Drehung der Figur ein. */
export function frameFigure(viewer: SkinViewer, view: CosmeticsView): void {
  // Hochkant ist Platz für die ganze Figur
  if ((view.focus === "hip" || view.focus === "chest") && viewer.height > viewer.width) view = { ...view, focus: "body" };
  const { y, zoom, byWidth } = FRAMES[view.focus];
  viewer.playerWrapper.position.y = y;
  viewer.playerWrapper.rotation.set(TILT, view.rotation, 0);
  viewer.zoom = view.close ? 0.95 : byWidth ? Math.min(zoom, (viewer.width / viewer.height) * byWidth) : zoom;
}
