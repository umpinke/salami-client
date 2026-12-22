// Eigene kleine Würfelwelt für die Spielszenen – alle Texturen hier gemalt.
import { THREE } from "./three-kit.js";
import { rng, clamp } from "./lib.js";

const N = 72, SEA = 6;
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, z) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };

function tile(base, vary, extra) {
  const c = document.createElement("canvas"); c.width = c.height = 16; const g = c.getContext("2d"); const r = rng(base.length * 31 + vary.length * 7 + (extra ? 3 : 0) + base.charCodeAt(2));
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const q = r(); g.fillStyle = q < 0.55 ? base : vary[Math.floor(r() * vary.length)]; g.fillRect(x, y, 1, 1); }
  extra?.(g, r);
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; return t;
}
const TILES = {
  grass: () => tile("#6fa544", ["#7db350", "#63983b", "#86bd58"]),
  side: () => tile("#8a5f3f", ["#7b5336", "#976b48"], (g, r) => { for (let x = 0; x < 16; x++) { g.fillStyle = r() < 0.5 ? "#6fa544" : "#63983b"; g.fillRect(x, 0, 1, 3 + Math.floor(r() * 3)); } }),
  dirt: () => tile("#8a5f3f", ["#7b5336", "#976b48", "#6d4a30"]),
  stone: () => tile("#8f8a85", ["#827d78", "#9b9691", "#77726e"]),
  sand: () => tile("#e0cf9f", ["#d5c391", "#eadaad"]),
  log: () => tile("#6b4c2e", ["#5d4126"], (g, r) => { for (let x = 0; x < 16; x += 2) { g.fillStyle = r() < 0.5 ? "#5a3f25" : "#7a5835"; g.fillRect(x, 0, 1, 16); } }),
  leaves: () => tile("#4b7f35", ["#3f6e2c", "#5a9240", "#355f25"]),
  planks: () => tile("#b98a55", ["#ad7f4c", "#c39560"], (g) => { g.fillStyle = "#8b6338"; for (const y of [3, 7, 11, 15]) g.fillRect(0, y, 16, 1); g.fillRect(4, 0, 1, 3); g.fillRect(12, 4, 1, 3); g.fillRect(7, 8, 1, 3); g.fillRect(2, 12, 1, 3); }),
  roof: () => tile("#a83a35", ["#9a312e", "#b54640"], (g) => { g.fillStyle = "#7c2624"; for (const y of [3, 7, 11, 15]) g.fillRect(0, y, 16, 1); }),
  glass: () => tile("#ffd98a", ["#ffe2a3", "#ffcf73"], (g) => { g.fillStyle = "#6b4c2e"; g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16); g.fillRect(7, 0, 2, 16); g.fillRect(0, 7, 16, 2); }),
  water: () => tile("#3f76c9", ["#4a82d4", "#386cbd"]),
  flowerR: () => tile("#6fa544", ["#7db350", "#63983b"], (g) => { g.fillStyle = "#c8403c"; for (const [x, y] of [[3, 4], [10, 2], [6, 11], [13, 9]]) { g.fillRect(x, y, 2, 2); g.fillStyle = "#f3e3d3"; g.fillRect(x + 1, y, 1, 1); g.fillStyle = "#c8403c"; } }),
};

export function buildWorld() {
  const B = new Map(); const key = (x, y, z) => x + "," + y + "," + z;
  const set = (x, y, z, b) => B.set(key(x, y, z), b);
  const height = [];
  for (let x = 0; x < N; x++) { height[x] = []; for (let z = 0; z < N; z++) {
    const dx = x - N / 2, dz = z - N / 2;
    let hh = 5 + noise(x / 11, z / 11) * 7 + noise(x / 5, z / 5) * 2.2;
    const hill = Math.exp(-((x - 46) ** 2 + (z - 16) ** 2) / 90) * 9; hh += hill;           // Hügel mit Haus
    const pond = Math.exp(-((x - 26) ** 2 + (z - 32) ** 2) / 70) * 8; hh -= pond;             // Teich
    const rim = clamp((Math.hypot(dx, dz) - 24) / 12); hh += rim * rim * (5 + noise(x / 4 + 9, z / 4) * 9);  // Berge am Rand
    height[x][z] = Math.max(2, Math.floor(hh));
  } }
  for (let x = 43; x <= 50; x++) for (let z = 13; z <= 20; z++) height[x][z] = 18;
  const r = rng(99);
  for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) {
    const t = height[x][z];
    for (let y = Math.max(0, t - 5); y <= t; y++) set(x, y, z, t > 20 && y >= t - 3 ? "stone" : y === t ? (t <= SEA ? "sand" : r() < 0.04 ? "flower" : "grass") : y > t - 3 ? (t <= SEA ? "sand" : "dirt") : "stone");
    for (let y = t + 1; y <= SEA; y++) set(x, y, z, "water");
  }
  const tree = (x, z, s = 0) => { const y = height[x][z]; if (y <= SEA) return; const hh = 4 + s; for (let i = 1; i <= hh; i++) set(x, y + i, z, "log"); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = 0; c < 4; c++) { const w = c < 2 ? 2 : 1; if (Math.abs(a) > w || Math.abs(b) > w || (Math.abs(a) === w && Math.abs(b) === w && (c === 3 || r() < 0.5))) continue; const k = key(x + a, y + hh - 1 + c, z + b); if (!B.has(k)) B.set(k, "leaves"); } };
  for (let i = 0; i < 62; i++) { const x = 4 + Math.floor(r() * (N - 8)), z = 4 + Math.floor(r() * (N - 8)); if (Math.hypot(x - 26, z - 32) < 7 || (x > 38 && x < 54 && z > 9 && z < 25)) continue; if (x > 24 && x < 42 && z > 24 && z < 60 && r() < 0.8) continue; tree(x, z, Math.floor(r() * 2)); }
  // Haus
  for (let x = 44; x <= 49; x++) for (let z = 14; z <= 19; z++) for (let y = 19; y <= 22; y++) { const w = x === 44 || x === 49 || z === 14 || z === 19; if (!w) continue; const corner = (x === 44 || x === 49) && (z === 14 || z === 19); set(x, y, z, corner ? "log" : y === 21 && (x + z) % 2 === 0 ? "glass" : "planks"); }
  for (let i = 0; i < 4; i++) for (let x = 43 + i; x <= 50 - i; x++) for (let z = 13; z <= 20; z++) set(x, 23 + i, z, "roof");
  set(48, 27, 15, "stone"); set(48, 26, 15, "stone"); set(48, 28, 15, "stone");

  const geo = {}; const push = (m) => (geo[m] ??= { p: [], u: [], c: [], i: [] });
  const solid = (x, y, z) => { const b = B.get(key(x, y, z)); return b && b !== "water"; };
  const F = [[[0,1,0],[[0,1,1],[1,1,1],[1,1,0],[0,1,0]],1],[[0,-1,0],[[0,0,0],[1,0,0],[1,0,1],[0,0,1]],.5],[[0,0,1],[[0,0,1],[1,0,1],[1,1,1],[0,1,1]],.84],[[0,0,-1],[[1,0,0],[0,0,0],[0,1,0],[1,1,0]],.72],[[1,0,0],[[1,0,1],[1,0,0],[1,1,0],[1,1,1]],.66],[[-1,0,0],[[0,0,0],[0,0,1],[0,1,1],[0,1,0]],.78]];
  for (const [k, b] of B) {
    const [x, y, z] = k.split(",").map(Number);
    F.forEach(([n, vs, sh], fi) => {
      if (b === "water" ? fi !== 0 || B.has(key(x, y + 1, z)) : solid(x + n[0], y + n[1], z + n[2])) return;
      if (y === 0 && fi === 1) return;
      const m = b === "grass" || b === "flower" ? (fi === 0 ? (b === "flower" ? "flowerR" : "grass") : fi === 1 ? "dirt" : "side") : b;
      const g = push(m), s = g.p.length / 3;
      vs.forEach((v, vi) => {
        g.p.push(x + v[0], y + v[1] - (b === "water" ? 0.15 : 0), z + v[2]); g.u.push([0, 1, 1, 0][vi], [0, 0, 1, 1][vi]);
        // weiche Ecken-Schatten: Nachbarn auf der Außenseite der Fläche zählen
        let occ = 0; const e = v.map((q) => (q ? 1 : -1)); const ax = n.findIndex((q) => q !== 0); const o = [0, 1, 2].filter((q) => q !== ax);
        const P = (a, c) => { const d = [x + n[0], y + n[1], z + n[2]]; if (a) d[o[0]] += e[o[0]]; if (c) d[o[1]] += e[o[1]]; return solid(...d) ? 1 : 0; };
        occ = P(1, 0) + P(0, 1) + P(1, 1); const l = sh * (1 - occ * 0.17); g.c.push(l, l, l);
      });
      g.i.push(s, s + 1, s + 2, s, s + 2, s + 3);
    });
  }
  const U = { uDay: { value: 1 }, uBright: { value: 0 }, uFog: { value: 0.006 }, uFogC: { value: new THREE.Color(0xbcd6ea) }, uTint: { value: new THREE.Color(1, 1, 1) }, uCam: { value: new THREE.Vector3() }, uT: { value: 0 }, uSky: { value: 0 } };
  const scene = new THREE.Scene();
  for (const [m, g] of Object.entries(geo)) {
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.Float32BufferAttribute(g.p, 3)); bg.setAttribute("uv", new THREE.Float32BufferAttribute(g.u, 2)); bg.setAttribute("col", new THREE.Float32BufferAttribute(g.c, 3)); bg.setIndex(g.i);
    const mat = new THREE.ShaderMaterial({ transparent: m === "water", uniforms: { ...U, map: { value: TILES[m]() }, uGlow: { value: m === "glass" ? 1 : 0 }, uA: { value: m === "water" ? 0.8 : 1 } },
      vertexShader: "attribute vec3 col; varying vec2 vU; varying vec3 vC; varying vec3 vW; void main(){ vU=uv; vC=col; vW=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: "uniform sampler2D map; uniform float uDay,uBright,uFog,uGlow,uA; uniform vec3 uFogC,uTint,uCam; varying vec2 vU; varying vec3 vC,vW; void main(){ vec3 c=texture2D(map,vU).rgb; vec3 lit=c*vC*mix(vec3(.10,.12,.22),uTint,uDay); lit=mix(lit,c*mix(vec3(1.),vC,.45),uBright); lit=mix(lit,c,uGlow); float d=distance(vW,uCam); float f=1.-exp(-pow(d*uFog,1.6)); gl_FragColor=vec4(mix(lit,uFogC,f),uA); }" });
    const mesh = new THREE.Mesh(bg, mat); mesh.renderOrder = m === "water" ? 2 : 1; scene.add(mesh);
  }
  // Himmel: 0 = Tag, 1 = Nacht, 2 = gemalter Abendhimmel
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: U,
    vertexShader: "varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: `uniform float uSky,uT,uFog; uniform vec3 uFogC; varying vec3 vD;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fb(vec2 p){return n(p)*.5+n(p*2.1)*.27+n(p*4.3)*.15+n(p*8.7)*.08;}
      void main(){ vec3 d=normalize(vD); float y=max(d.y,0.);
        vec3 day=mix(vec3(.74,.84,.92),vec3(.36,.60,.90),pow(y,.55)); vec2 q=d.xz/(y+.12); vec2 cl=floor(q*5.+uT*.12)/5.; day=mix(day,vec3(1.),step(.62,n(cl*1.3))*smoothstep(.06,.25,y)*.85);
        vec3 ni=mix(vec3(.07,.08,.15),vec3(.02,.02,.06),y); vec2 sp=floor(d.xz/(y+.35)*90.); ni+=step(.996,h(sp))*smoothstep(.05,.3,y);
        vec3 p1=vec3(.98,.72,.42),p2=vec3(.86,.33,.27),p3=vec3(.33,.12,.24),p4=vec3(.10,.05,.13); vec3 pa=mix(p1,p2,smoothstep(0.,.18,y)); pa=mix(pa,p3,smoothstep(.15,.45,y)); pa=mix(pa,p4,smoothstep(.4,.85,y));
        float c=fb(vec2(atan(d.x,d.z)*4.+uT*.03,y*9.)); pa=mix(pa,mix(vec3(1.,.86,.70),vec3(.75,.24,.26),smoothstep(.05,.4,y)),smoothstep(.48,.72,c)*.75*(1.-smoothstep(.35,.7,y))); pa+=step(.996,h(sp))*smoothstep(.35,.6,y)*.9;
        vec3 col=uSky<1.?mix(day,ni,uSky):mix(ni,pa,uSky-1.); if(uSky>2.) col=mix(pa,day,uSky-2.);
        col=mix(col,uFogC,clamp((uFog-.012)*30.,0.,1.)*(1.-smoothstep(.1,.7,y))); gl_FragColor=vec4(col,1.); }` }));
  scene.add(sky);
  const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 900); scene.add(cam);

  // Salami in der Hand
  const hand = new THREE.Group(); cam.add(hand);
  const box = (w, hh, d, col, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), new THREE.MeshBasicMaterial({ color: col })); m.position.set(x, y, z); hand.add(m); return m; };
  const tones = ["#a03530", "#8c2b2b", "#7a2424"];
  for (let i = 0; i < 9; i++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { if (a !== 1 && b !== 1) continue; const fat = (i * 7 + a * 3 + b * 5) % 6 === 0; box(0.1, 0.1, 0.1, fat ? "#e9d3c0" : tones[(i + a + b) % 3], (a - 1) * 0.1, i * 0.1, (b - 1) * 0.1); }
  box(0.14, 0.06, 0.14, "#e6d6a8", 0, 0.88, 0); box(0.06, 0.1, 0.06, "#e6d6a8", 0, 0.95, 0);
  hand.traverse((m) => { if (m.material) { m.renderOrder = 9; } });
  return { scene, cam, U, sky, hand, height };
}
