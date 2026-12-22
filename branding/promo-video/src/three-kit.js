import * as THREE from "three";
import { PlayerObject } from "skinview3d";
import * as cos from "../../../launcher/src/lib/skin3d/cosmetics.ts";
import { parseHatCatalog, parseBuddyCatalog, parseEmoteCatalog } from "../../../launcher/src/services/salami-cosmetics-service.ts";
import hatsJson from "../../../server/capes/hats.json";
import buddiesJson from "../../../server/capes/buddies.json";
import emotesJson from "../../../server/capes/emotes.json";
import capeInfo from "../../../launcher/src/components/salami-capes/animated-capes.json";

export { THREE, cos };
const byId = (l) => Object.fromEntries(l.map((x) => [x.id, x]));
export const hats = byId(parseHatCatalog(hatsJson));
export const buddies = byId(parseBuddyCatalog(buddiesJson));
export const emotes = byId(parseEmoteCatalog(emotesJson));

export const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
/** Rendert mit dem gemeinsamen Renderer in ein 2D-Canvas einer Szene. */
export function draw(ctx, scene, cam) {
  const { width: w, height: hh } = ctx.canvas;
  const s = renderer.getSize(new THREE.Vector2());
  if (s.x !== w || s.y !== hh) renderer.setSize(w, hh, false);
  if (cam.aspect !== w / hh) cam.aspect = w / hh;
  cam.updateProjectionMatrix();
  renderer.render(scene, cam);
  ctx.clearRect(0, 0, w, hh);
  ctx.drawImage(renderer.domElement, 0, 0);
}

// ------------------------------------------------ eigene Skins (keine Mojang-Texturen)
const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const c = (v) => Math.max(0, Math.min(255, Math.round(v * f))); return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`; };
export function makeSkin(o) {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d");
  let k = o.seed ?? 7; const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647);
  const px = (x, y, w, hh, col, n = 0.07) => { for (let i = 0; i < w; i++) for (let j = 0; j < hh; j++) { g.fillStyle = shade(col, 1 - n + rnd() * 2 * n); g.fillRect(x + i, y + j, 1, 1); } };
  // Kopf: oben, unten, rechts, vorn, links, hinten
  px(8, 0, 8, 8, o.hair); px(16, 0, 8, 8, o.skin);
  for (const x of [0, 8, 16, 24]) { px(x, 8, 8, 8, o.skin, 0.03); px(x, 8, 8, x === 8 ? 2 : x === 24 ? 6 : 4, o.hair); }
  px(8, 10, 1, 1, o.hair); px(15, 10, 1, 1, o.hair);
  g.fillStyle = "#fff"; g.fillRect(9, 12, 1, 1); g.fillRect(14, 12, 1, 1);
  g.fillStyle = o.eyes; g.fillRect(10, 12, 1, 1); g.fillRect(13, 12, 1, 1);
  px(9, 11, 2, 1, o.hair); px(13, 11, 2, 1, o.hair);
  if (o.beard) { px(9, 14, 6, 1, o.hair); px(9, 15, 1, 1, o.hair); px(14, 15, 1, 1, o.hair); } else { g.fillStyle = shade(o.skin, 0.68); g.fillRect(11, 14, 2, 1); }
  // Rumpf
  px(20, 16, 16, 4, o.shirt); px(16, 20, 24, 12, o.shirt);
  if (o.stripes) for (let y = 20; y < 32; y += 4) px(16, y, 24, 2, o.stripes);
  if (o.apron) { px(21, 22, 6, 10, o.apron, 0.03); px(21, 20, 1, 2, o.apron); px(26, 20, 1, 2, o.apron); px(20, 26, 8, 1, shade2(o.apron)); px(22, 28, 4, 3, "#B23A3A", 0.05); g.fillStyle = "#F3E3D3"; g.fillRect(23, 29, 1, 1); g.fillRect(24, 28, 1, 1); px(32, 26, 8, 1, o.apron); px(16, 26, 4, 1, o.apron); px(28, 26, 4, 1, o.apron); }
  if (o.hood) { px(20, 20, 8, 2, o.hood); px(23, 22, 1, 4, "#F3E3D3", 0); px(25, 22, 1, 3, "#F3E3D3", 0); px(32, 20, 8, 4, o.hood); }
  // Arme und Beine (rechts / links)
  for (const [ax, ay] of [[40, 16], [32, 48]]) { px(ax + 4, ay, 4, 4, o.shirt); px(ax + 8, ay, 4, 4, o.skin); px(ax, ay + 4, 16, 12, o.skin, 0.03); px(ax, ay + 4, 16, o.sleeve ?? 8, o.shirt); if (o.stripes) for (let y = 0; y < (o.sleeve ?? 8); y += 4) px(ax, ay + 4 + y, 16, 2, o.stripes); }
  for (const [lx, ly] of [[0, 16], [16, 48]]) { px(lx + 4, ly, 4, 4, o.pants); px(lx + 8, ly, 4, 4, o.shoes); px(lx, ly + 4, 16, 12, o.pants); px(lx, ly + 13, 16, 3, o.shoes); if (o.apron) px(lx + 4, ly + 4, 4, 3, o.apron, 0.03); }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const shade2 = () => "#c9b7a4";
export const skins = {
  metzger: makeSkin({ skin: "#d9a07a", hair: "#4a2b1c", eyes: "#3a5a3a", beard: true, shirt: "#f1e6da", stripes: "#a83434", apron: "#f3e3d3", pants: "#3a2a26", shoes: "#1f1512", seed: 11 }),
  mia: makeSkin({ skin: "#e8b995", hair: "#b5502a", eyes: "#2f6b57", shirt: "#3f6b4d", hood: "#2f5239", sleeve: 10, pants: "#3b3f55", shoes: "#e9ded0", seed: 23 }),
  tom: makeSkin({ skin: "#8d5a3c", hair: "#1c1310", eyes: "#2b1d1a", shirt: "#d79a2b", hood: "#b67c1c", sleeve: 10, pants: "#2d3a4a", shoes: "#5a2020", seed: 41 }),
};

export function lights(scene, warm = 1) {
  scene.add(new THREE.HemisphereLight(0xfff1e2, 0x6b4a3c, 1.9));
  const k = new THREE.DirectionalLight(0xfff4e6, 2.3 * warm); k.position.set(-14, 26, 34); scene.add(k);
  const r = new THREE.DirectionalLight(0xffb18a, 1.5); r.position.set(24, 10, -26); scene.add(r);
}

const loadImg = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src; });
export const capeNames = ["salami", "aurora", "magma", "galaxy", "sakura", "dragon", "neon", "storm"];
const sheets = {};
export async function loadCapes() {
  await Promise.all(capeNames.map(async (n) => { sheets[n] = await loadImg(`/launcher/capes/${n}.frames.webp`); }));
}

/** Spielfigur mit allem, was der Shop auch zeigt. */
export class Figure {
  constructor(skin, slim = false) {
    this.p = new PlayerObject();
    this.p.skin.modelType = slim ? "slim" : "default";
    this.p.skin.map = skin;
    this.p.backEquipment = null;
    this.g = new THREE.Group(); this.g.add(this.p);
    this.on = {};
  }
  hat(id) { if (this.on.hat === id) return; this.on.hat = id; this.hatO?.dispose(); this.hatO = null; if (id) { this.hatO = cos.buildHat(hats[id]); cos.attachHat(this.p, hats[id], this.hatO); } }
  buddy(id, place) { const k = id && id + place; if (this.on.buddy === k) return; this.on.buddy = k; this.budO?.dispose(); this.budO = id ? cos.attachBuddy(this.p, buddies[id], place) : null; }
  mini(place, skin) { if (this.on.mini === place) return; this.on.mini = place; this.minO?.dispose(); this.minO = null; if (place) { this.minO = cos.attachMiniMe(this.p, place); this.minO.syncSkin(this.p); if (skin) this.p.traverse((o) => { if (o !== this.p.skin && o.constructor === this.p.skin.constructor) o.map = skin; }); } }
  emote(id) { if (this.on.emote === id) return; this.on.emote = id; this.ext?.dispose(); this.ext = id ? cos.attachEmoteExtras(this.p, emotes[id]) : null; }
  cape(name, t) {
    if (!name) { this.p.backEquipment = null; return; }
    const a = capeInfo.capes[name], sc = a.sheetScale ?? capeInfo.sheet.scale, col = capeInfo.sheet.columns;
    if (!this.cc) { this.cc = document.createElement("canvas"); this.cc.width = 64 * 12; this.cc.height = 32 * 12; this.ct = new THREE.CanvasTexture(this.cc); this.ct.colorSpace = THREE.SRGBColorSpace; this.ct.minFilter = THREE.LinearFilter; this.ct.generateMipmaps = false; }
    const f = Math.floor((t * 1000) / a.frameMs) % a.frames, w = 46 * sc, hh = 22 * sc;
    const g = this.cc.getContext("2d"); g.clearRect(0, 0, 768, 384);
    g.drawImage(sheets[name], (f % col) * w, Math.floor(f / col) * hh, w, hh, 0, 0, 46 * 12, 22 * 12);
    this.ct.needsUpdate = true; this.p.cape.map = this.ct; this.p.backEquipment = "cape";
    this.p.cape.rotation.x = 0.2 + Math.sin(t * 2.6) * 0.07;
  }
  tick(t, emoteT) {
    cos.poseIdle(this.p.skin, t);
    if (this.on.emote) { const { t: et, weight } = cos.emoteClock(emotes[this.on.emote], Math.max(0, emoteT ?? t)); if (weight > 0) cos.poseEmote(this.p.skin, emotes[this.on.emote], et, weight); this.ext?.update(et, weight); }
    this.hatO?.animate(t); this.budO?.animate(t); this.minO?.animate(t);
  }
  walk(t, amp = 0.75, sp = 9) { const s = this.p.skin, a = Math.sin(t * sp) * amp; s.rightLeg.rotation.x = a; s.leftLeg.rotation.x = -a; s.rightArm.rotation.x = -a * 0.8; s.leftArm.rotation.x = a * 0.8; }
}

// ------------------------------------------------ Salami am Stück (Eröffnung)
export function salamiFace(size = 512) {
  const c = document.createElement("canvas"); c.width = c.height = size; const g = c.getContext("2d"); const m = size / 2;
  g.fillStyle = "#6d3f2c"; g.fillRect(0, 0, size, size);
  g.fillStyle = "#a83232"; g.beginPath(); g.arc(m, m, m * 0.93, 0, 7); g.fill();
  let k = 77; const r = () => ((k = (k * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) { const a = r() * 7, d = Math.sqrt(r()) * m * 0.9; g.fillStyle = i % 2 ? "rgba(120,24,28,.35)" : "rgba(210,90,80,.28)"; g.beginPath(); g.arc(m + Math.cos(a) * d, m + Math.sin(a) * d, 2 + r() * 9, 0, 7); g.fill(); }
  for (let i = 0; i < 95; i++) { const a = r() * 7, d = Math.sqrt(r()) * m * 0.84, s = (5 + r() * r() * 26) * size / 512; g.fillStyle = i % 5 ? "#f3e3d3" : "#e9cdbb"; g.beginPath(); g.ellipse(m + Math.cos(a) * d, m + Math.sin(a) * d, s, s * (0.6 + r() * 0.4), r() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 26; i++) { const a = r() * 7, d = Math.sqrt(r()) * m * 0.85; g.fillStyle = "#2b1d1a"; g.beginPath(); g.arc(m + Math.cos(a) * d, m + Math.sin(a) * d, (3 + r() * 3) * size / 512, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function casing() {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 512; const g = c.getContext("2d");
  g.fillStyle = "#83402f"; g.fillRect(0, 0, 1024, 512);
  let k = 5; const r = () => ((k = (k * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 2600; i++) { g.fillStyle = ["rgba(240,220,205,.16)", "rgba(60,20,16,.22)", "rgba(178,58,58,.25)"][i % 3]; g.beginPath(); g.ellipse(r() * 1024, r() * 512, 2 + r() * 16, 2 + r() * 7, 0, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
