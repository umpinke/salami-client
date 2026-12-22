import { clamp, lerp, E, pr, hit, h, T, at, words, para, rng, label, slice, flesh, cursorSvg } from "./lib.js";
import { THREE, cos, draw, Figure, skins, lights, loadCapes, capeNames, salamiFace, casing, hats, buddies, emotes } from "./three-kit.js";
import { buildWorld } from "./world.js";

const stage = document.getElementById("stage");
export const DURATION = 90;
const scenes = [];
/** trans: cut (schräger Anschnitt), iris (Scheibe wächst), drop (fällt wie ein Messer), none */
const scene = (start, cls, trans, build, ox = 960, oy = 540) => { const el = h("div", "sc " + cls, stage); scenes.push({ start, el, trans, ox, oy, up: build(el) }); };
const canvas = (p, w = 1920, hh = 1080, x = 0, y = 0) => { const c = h("canvas", "", p); c.width = w; c.height = hh; at(c, x, y); return c.getContext("2d"); };
const cam3 = (fov, x, y, z, tx = 0, ty = 0, tz = 0) => { const c = new THREE.PerspectiveCamera(fov, 16 / 9, 0.1, 2000); c.position.set(x, y, z); c.lookAt(tx, ty, tz); return c; };
const W = buildWorld();
const setWorld = (o) => { const u = W.U; u.uDay.value = o.day ?? 1; u.uBright.value = o.bright ?? 0; u.uFog.value = o.fog ?? 0.006; u.uSky.value = o.sky ?? 0; u.uFogC.value.set(o.fogC ?? 0xbcd6ea); u.uTint.value.set(o.tint ?? 0xffffff); u.uT.value = o.t ?? 0; };
const look = (p, q, fov) => { W.cam.position.set(...p); W.cam.lookAt(...q); W.cam.fov = fov ?? 70; W.U.uCam.value.copy(W.cam.position); W.sky.position.copy(W.cam.position); };
const handPose = (t, swing = 0, show = true) => { W.hand.visible = show; W.hand.position.set(0.62, -0.72 + Math.sin(t * 2.4) * 0.012 - swing * 0.1, -0.95 - swing * 0.15); W.hand.rotation.set(-0.55 - swing * 0.9, 0.2, 0.32 + swing * 0.5); W.hand.scale.setScalar(0.72); };

// ================================================================ 1 Anschnitt (0–6)
const CHOPS = [1, 1.5, 2, 2.5, 3, 3.25, 3.5, 3.75];
scene(0, "dark", "none", (el) => {
  const ctx = canvas(el), sc = new THREE.Scene(); lights(sc, 1.2);
  const face = salamiFace(1024), skin = casing(); skin.repeat.set(2, 2);
  const R = 5, TH = 1.15;
  const mFace = new THREE.MeshStandardMaterial({ map: face, roughness: 0.5 }), mSkin = new THREE.MeshStandardMaterial({ map: skin, roughness: 0.75 });
  const cyl = (len) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, len, 72), [mSkin, mFace, mFace]); m.rotation.z = Math.PI / 2; const g = new THREE.Group(); g.add(m); return g; };
  const log = cyl(34); sc.add(log);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 24, 0, 7, 0, Math.PI / 2), mSkin); cap.scale.y = 0.6; cap.rotation.z = Math.PI / 2; cap.position.x = -17; log.add(cap);
  const board = new THREE.Mesh(new THREE.BoxGeometry(90, 2, 34), new THREE.MeshStandardMaterial({ color: "#6b432c", roughness: 0.9 })); board.position.set(0, -R - 1, 0); sc.add(board);
  for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(90, 0.02, 0.12), new THREE.MeshBasicMaterial({ color: "#4c2d1d" })); s.position.set(0, -R + 0.02, -14 + i * 3.6); sc.add(s); }
  const parts = CHOPS.map(() => { const g = cyl(TH); sc.add(g); return g; });
  const knife = new THREE.Group(); sc.add(knife);
  const sh = new THREE.Shape(); sh.moveTo(-9, 0); sh.lineTo(9, 0); sh.lineTo(9, 5.6); sh.lineTo(-6, 5.6); sh.quadraticCurveTo(-9, 4, -9, 0);
  const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: "#e9e2da", metalness: 0.35, roughness: 0.3 })); blade.rotation.y = -Math.PI / 2; knife.add(blade);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2, 9), new THREE.MeshStandardMaterial({ color: "#2b1d1a" })); grip.position.set(0, 4.4, 13.4); knife.add(grip);
  const a = words(el, "hl", "Dein Minecraft."), b = words(el, "hl", "Frisch\naufgeschnitten.");
  for (const q of [a, b]) q.el.style.fontSize = "112px"; at(a.el, 1175, 110); at(b.el, 1175, 110);
  const X0 = 6;
  return (t) => {
    const n = CHOPS.filter((c) => t >= c).length;
    const cut = X0 - n * TH;                                  // Schnittstelle
    const push = pr(t, 0, 0.9, E.out);
    log.position.x = cut - 17 - (1 - push) * 40;
    parts.forEach((g, i) => {
      const c = CHOPS[i]; g.visible = t >= c; if (!g.visible) return;
      const p = pr(t, c, c + 0.5, E.out), e = X0 - i * TH;
      const px = e + 3.4 + p * 4.6 + (n - i) * 0.0, lie = 13.5 - i * 1.0;
      g.position.set(lerp(e - TH / 2, lie, p), -Math.sin(p * 1.25) * (R - 1.4) * 0.92 + p * i * 0.09, p * (3.6 + (i % 3) * 0.5));
      g.rotation.z = -1.18 * p - 0.02 * i; void px;
      if (i === CHOPS.length - 1) { const f = pr(t, 4.15, 5.15, E.in); g.position.set(lerp(g.position.x, 4.4, f), lerp(g.position.y, 5.5, f), lerp(g.position.z, 24, f)); }
    });
    const nxt = CHOPS.find((c) => c > t - 0.0001), prev = CHOPS[n - 1] ?? -1;
    let kh = 9; if (t < 0.6) kh = 30; else { const up = clamp((t - prev) / 0.16); const dn = nxt ? pr(t, nxt - 0.12, nxt, E.in) : 0; kh = lerp(0, 8, E.out(up)) * (1 - dn); if (n === 0) kh = lerp(26, 8, pr(t, 0.45, 0.85)) * (1 - dn); if (!nxt) kh = lerp(0, 34, pr(t, 3.8, 4.5, E.io)); }
    knife.position.set((nxt && t > prev + 0.1 ? X0 - n * TH - TH : cut) + 0.05, -R + kh, 0);
    const shk = CHOPS.reduce((q, c) => q + hit(t, c, 0.18), 0);
    const cx = lerp(15, 12.5, pr(t, 0, 5, E.io)); const c = cam3(38, cx, 8 + shk * 0.12, 27 - pr(t, 0, 4, E.io) * 1.5, 3.6, -0.4 + shk * 0.25, 0);
    draw(ctx, sc, c);
    a.show(t, 0.35, 2.9); b.show(t, 3.0, 4.75, 0.25);
    T(b.el, { x: 0, y: 0 });
  };
});

// ================================================================ 2 Logo (6–10)
scene(5.0, "red", "iris", (el) => {
  const f = flesh(el, 4, 60, 0.2);
  const logo = h("img", "", el); logo.src = "/launcher/logo.png"; at(logo, 150, 230, 620);
  const w = words(el, "hl xl", "Salami\nClient"); at(w.el, 850, 270);
  const p = para(el, "p", "Der Minecraft-Client mit eigenem Launcher."); at(p.el, 868, 742);
  const l = [label(el, "Minecraft 1.21.9 bis 26.3"), label(el, "Fabric", "d"), label(el, "Quilt", "d")]; at(l[0], 868, 850); at(l[1], 1290, 850); at(l[2], 1466, 850);
  return (t) => {
    f(t); const q = pr(t, 0.1, 0.9, E.back);
    T(logo, { s: 0.5 + q * 0.5 + hit(t, 1, 0.4) * 0.03, r: (1 - q) * -120, o: pr(t, 0.05, 0.2) });
    w.show(t, 0.75, 1e9, 0.25); p.show(t, 1.5);
    l.forEach((x, i) => { const s = pr(t, 2 + i * 0.25, 2.35 + i * 0.25, E.back); T(x, { s: Math.max(0.001, s), r: (1 - s) * -14, o: s > 0 ? 1 : 0 }); });
  };
}, 1240, 470);

// ================================================================ 3 Launcher (10–22)
const VERS = ["1.21.9", "1.21.10", "1.21.11", "26.1", "26.1.1", "26.1.2", "26.2", "26.3"];
scene(10, "fat", "cut", (el) => {
  const head1 = words(el, "hl", "Ein Launcher\nfür alles."), p1 = para(el, "p", "Profile, Mods, Skins, Capes und Clips liegen an einem Ort.");
  at(head1.el, 110, 330); at(p1.el, 118, 640);
  const head2 = words(el, "hl", "Mods in den\nKorb. Fertig."), p2 = para(el, "p", "Suche in <b>Modrinth</b> und <b>CurseForge</b>. Fehlende Abhängigkeiten kommen automatisch mit, in der richtigen Version.");
  at(head2.el, 110, 290); at(p2.el, 118, 600, 640);
  const head3 = words(el, "hl", "Version wählen.\nSpielen."), p3 = para(el, "p", "Jede Version bekommt ihre eigene, passende Salami-Mod.");
  at(head3.el, 110, 330); at(p3.el, 118, 640, 600);
  for (const q of [head1, head2, head3]) q.el.style.fontSize = "106px"; at(head1.el, 110, 370); at(p1.el, 116, 600, 620); at(head2.el, 110, 330); at(p2.el, 116, 560, 620); at(head3.el, 110, 370); at(p3.el, 116, 600, 600);
  const win = at(h("div", "win", el), 0, 0, 1180, 760); win.style.transformOrigin = "0 0";
  const hd = h("div", "head", win); hd.innerHTML = `<svg width="1180" height="66" style="position:absolute">${Array.from({ length: 34 }, (_, i) => `<ellipse cx="${(i * 137) % 1180}" cy="${(i * 53) % 66}" rx="${8 + ((i * 7) % 16)}" ry="${6 + ((i * 5) % 10)}" fill="#F3E3D3" opacity=".22"/>`).join("")}</svg><img src="/launcher/salami-logo-64.png" style="position:absolute;left:20px;top:11px;width:44px"><span class="mc" style="position:absolute;left:80px;top:21px;font-size:26px">Salami Client</span>`;
  const navs = ["Spielen", "Profile", "Mods", "Skins", "Capes", "Clips"].map((n, i) => at(h("div", "nav", win, n), 22, 92 + i * 76));
  // Seite Spielen
  const play = at(h("div", "", win), 250, 66, 930, 694);
  const fctx = canvas(play, 930, 694), fs = new THREE.Scene(); lights(fs); const fig = new Figure(skins.metzger); fig.hat("chef"); fs.add(fig.g);
  const st = h("div", "abs", play); at(st, 270, 452); st.innerHTML = [14, 7, 0].map((y, i) => `<div style="position:absolute;left:0;top:${y}px;width:390px;height:390px;transform:scaleY(.26);transform-origin:0 0;filter:brightness(${[0.45, 0.6, 1][i]})">${slice(390)}</div>`).join(""); play.insertBefore(st, play.firstChild);
  const pb = at(h("div", "btn abs", play, "Spielen"), 265, 578, 400, 84); pb.style.fontSize = "38px";
  const vb = at(h("div", "abs card", play), 652, 44, 238, 470); vb.style.overflow = "hidden"; const vl = VERS.map((v) => { const e = at(h("div", "abs mc", vb, v), 0, 0, 238); e.style.cssText += "text-align:center;font-size:32px"; return e; });
  const vsel = at(h("div", "abs", vb), 14, 200, 206, 66); vsel.style.cssText += "border:3px solid #B23A3A;border-radius:12px";
  // Seite Mods
  const mods = at(h("div", "", win), 250, 66, 930, 694);
  const sb = at(h("div", "abs card", mods), 28, 26, 600, 62); const st1 = h("span", "abs mc", sb); at(st1, 22, 19); st1.style.fontSize = "25px";
  const M = [["Sodium", "Modrinth"], ["Lithium", "Modrinth"], ["Iris", "Modrinth"], ["JEI", "CurseForge"], ["JourneyMap", "CurseForge"], ["Zoomify", "Modrinth"]];
  const cards = M.map(([n, s], i) => { const c = at(h("div", "abs card", mods), 28 + (i % 2) * 302, 112 + Math.floor(i / 2) * 186, 286, 170); c.innerHTML = `<div class="abs" style="left:18px;top:18px;width:62px;height:62px;border-radius:12px;background:${["#B23A3A", "#7A4A35", "#8a6a2f", "#5b6b3a", "#9a5a2c", "#6e3a4a"][i]};display:flex;align-items:center;justify-content:center;font:700 40px Corm">${n[0]}</div><span class="abs mc" style="left:96px;top:26px;font-size:25px">${n}</span><span class="abs" style="left:96px;top:56px;font-size:21px;color:#cbb6a6">${s}</span>`; const b = at(h("div", "btn abs", c, "+"), 200, 98, 66, 48); b.style.fontSize = "30px"; b.style.boxShadow = "0 4px 0 var(--redd)"; return { c, b }; });
  const cart = at(h("div", "abs card", mods), 652, 26, 250, 640); cart.innerHTML = `<span class="abs mc" style="left:22px;top:24px;font-size:26px">Warenkorb</span>`;
  const items = ["Sodium", "Iris", "JEI", "Fabric API"].map((n, i) => { const e = at(h("div", "abs", cart, `${n}${i === 3 ? '<br><span style="font:400 19px Fred;opacity:.85">kommt mit</span>' : ""}`), 18, 76 + i * 88, 214, i === 3 ? 84 : 72); e.className = "abs mc"; e.style.cssText += `background:${i === 3 ? "#F3E3D3" : "#3a2822"};color:${i === 3 ? "#2B1D1A" : "#F3E3D3"};border-radius:12px;font-size:24px;padding:${i === 3 ? 13 : 24}px 18px`; return e; });
  const inst = at(h("div", "btn abs", cart, "Installieren"), 18, 560, 214, 60); inst.style.fontSize = "24px";
  const cur = h("div", "", win, cursorSvg); cur.style.zIndex = 9;
  const CL = [[4.5, 0], [5.0, 2], [5.5, 3]];
  return (t) => {
    const up = pr(t, 0.1, 1.0), sw = pr(t, 3.7, 4.4, E.io), bk = pr(t, 7.7, 8.4, E.io), fin = pr(t, 11.2, 12.2, E.in);
    const sc = 0.87 + hit(t, 11, 0.3) * -0.01 + fin * 2.6;
    const bx = 838;
    T(win, { x: bx - fin * 1900, y: 190 + (1 - up) * 900 - Math.sin(t) * 5 - fin * 2050, s: sc, r: (1 - up) * 8 });
    head1.show(t, 0.5, 3.6); p1.show(t, 1.1, 3.6); head2.show(t, 3.8, 7.6); p2.show(t, 4.3, 7.6); head3.show(t, 8.0, 11.6); p3.show(t, 8.7, 11.4);
    const pg = t < 4.0 || t >= 8 ? 0 : 1;
    const hov = t < 3.8 ? Math.min(5, Math.floor(clamp((t - 1.5) / 0.25, 0, 5.99))) : 0;
    navs.forEach((n, i) => { const on = t > 1.5 && t < 3 ? i === hov : i === (pg ? 2 : 0); n.className = "nav" + (on ? " on" : ""); });
    play.style.display = pg ? "none" : "block"; mods.style.display = pg ? "block" : "none";
    if (!pg) {
      fig.emote(t < 4 ? "wave" : t > 10.9 ? "cheer" : null); fig.tick(t, t < 4 ? t - 1.4 : t - 11);
      fig.p.rotation.y = -0.35 + Math.sin(t * 0.8) * 0.15; const c = cam3(30, 0, 2, 100, 0, -3.8, 0); draw(fctx, fs, c); T(pb, { y: hit(t, 11, 0.25) * 7 });
      const showV = pr(t, 8.3, 8.7); vb.style.opacity = showV; const vi = lerp(0, 7, pr(t, 8.8, 10.4, E.io));
      vl.forEach((e, i) => { const d = i - vi; T(e, { y: 214 + d * 74, s: 1.1 - Math.min(0.4, Math.abs(d) * 0.13), o: 1 - Math.min(0.85, Math.abs(d) * 0.3) }); });
    } else {
      st1.textContent = "Mods suchen …";
      cards.forEach(({ c, b }, i) => { const p = pr(t, 3.75 + i * 0.07, 4.25 + i * 0.06, E.back); T(c, { y: (1 - p) * 90, s: 0.8 + 0.2 * p, o: p }); const cl = CL.find((q) => q[1] === i); const on = cl && t >= cl[0]; b.style.background = on ? "#F3E3D3" : ""; b.style.color = on ? "#2B1D1A" : ""; b.textContent = on ? "✓" : "+"; b.style.fontFamily = on ? "Fred" : ""; });
      items.forEach((e, i) => { const a = i < 3 ? CL[i][0] : 6; const p = pr(t, a, a + 0.4, E.back); T(e, { x: (1 - p) * -160, s: 0.7 + 0.3 * p, o: p * 1.4 }); });
      T(inst, { s: 1 + hit(t, 7, 0.3) * -0.08, y: hit(t, 7, 0.25) * 5 }); inst.textContent = t >= 7 ? "Fertig" : "Installieren";
    }
    // Zeiger fährt die Klickpunkte ab
    const pts = [[3.6, 700, 900], [4.5, 505, 296], [5.0, 505, 482], [5.5, 808, 482], [7.0, 1020, 660], [7.6, 1100, 860], [10.2, 900, 800], [11.0, 740, 692], [13, 740, 692]];
    let i = pts.findIndex((q) => q[0] > t); if (i < 0) i = pts.length - 1; const A = pts[Math.max(0, i - 1)], Bp = pts[i]; const q = pr(t, Math.max(A[0], Bp[0] - 0.42), Bp[0] - 0.04, E.io);
    T(cur, { x: lerp(A[1], Bp[1], q), y: lerp(A[2], Bp[2], q), s: 1 - 0.18 * [4.5, 5, 5.5, 7, 11].reduce((s, c) => s + hit(t, c, 0.2), 0), o: t > 3.6 ? 1 : 0 });
  };
});

// ================================================================ 4 Leistung (22–28)
const PERF = ["Sodium", "Lithium", "ImmediatelyFast", "EntityCulling", "FerriteCore", "More Culling", "BadOptimizations", "ScalableLux", "Dynamic FPS"];
scene(22, "dark", "drop", (el) => {
  const w = words(el, "hl", "Schon belegt."), p = para(el, "p", "<b>Neun Performance-Mods</b> sind ab Werk dabei. Sie holen mehr Leistung aus Minecraft und ändern nichts am Aussehen.");
  at(w.el, 110, 80); at(p.el, 118, 250, 500);
  const num = h("div", "hl", el, "0"); at(num, 110, 690); num.style.fontSize = "300px"; num.style.color = "#B23A3A";
  const cx = 1310, base = 850, dy = 72, sz = 460;
  const disc = (fill) => { const g = h("div", "", el); g.innerHTML = [26, 17, 9, 0].map((y, i) => `<div style="position:absolute;left:${-sz / 2}px;top:${y - sz * 0.13}px;width:${sz}px;height:${sz}px;transform:scaleY(.26);transform-origin:0 0;filter:brightness(${[0.42, 0.52, 0.62, 1][i]})">${fill}</div>`).join(""); return g; };
  const bread = `<svg width="${sz}" height="${sz}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="49" fill="#a8683a"/><circle cx="50" cy="50" r="44" fill="#e7c48f"/>${Array.from({ length: 26 }, (_, i) => `<circle cx="${50 + Math.cos(i * 2.4) * Math.sqrt(i) * 7.6}" cy="${50 + Math.sin(i * 2.4) * Math.sqrt(i) * 7.6}" r="${1 + (i % 3)}" fill="#cfa468"/>`).join("")}</svg>`;
  const bottom = disc(bread); const D = PERF.map(() => disc(slice(sz))); const top = disc(bread);
  const tags = PERF.map((n, i) => { const g = h("div", "", el); label(g, n, i % 2 ? "r" : ""); const ln = h("div", "abs", g); ln.style.cssText = `height:3px;width:${i % 2 ? 70 : 70}px;background:#F3E3D3;top:26px;${i % 2 ? "left:-78px" : "right:-78px"}`; return g; });
  const A = (i) => 1 + i * 0.375;
  return (t) => {
    w.show(t, 0.3); p.show(t, 0.9);
    const n = PERF.filter((_, i) => t >= A(i) + 0.2).length; num.textContent = n; T(num, { s: 1 + hit(t, A(n - 1) + 0.2, 0.2) * 0.12, o: n ? 1 : 0 }); num.style.transformOrigin = "0 60%";
    const sq = hit(t, 5, 0.4);
    T(bottom, { x: cx, y: base + (1 - pr(t, 0.2, 0.8, E.back)) * 500 });
    D.forEach((d, i) => { const p = pr(t, A(i), A(i) + 0.22, E.in); const sh = PERF.reduce((s, _, j) => s + (j > i ? hit(t, A(j) + 0.2, 0.2) : 0), 0); const y = base - 34 - i * dy * 0.86; T(d, { x: cx + Math.sin(i * 2.4) * 12, y: lerp(-300, y, p) + sh * 5 + sq * (i + 1) * 5, sx: 1 + hit(t, A(i) + 0.2, 0.25) * 0.05, sy: 1 - hit(t, A(i) + 0.2, 0.25) * 0.15, o: p > 0 ? 1 : 0 }); });
    const tp = pr(t, 4.72, 5, E.in); T(top, { x: cx, y: lerp(-320, base - 34 - 9 * dy * 0.86 + 6, tp) + sq * 46, o: tp > 0 ? 1 : 0 });
    tags.forEach((g, i) => { const p = pr(t, A(i) + 0.2, A(i) + 0.55, E.back); const y = base - 34 - i * dy * 0.86 - 4 + sq * (i + 1) * 5; const x = i % 2 ? cx + 306 : cx - 306 - g.firstChild.offsetWidth; T(g, { x: x + (i % 2 ? 60 : -60) * (1 - p), y, o: p }); });
  };
});

// ================================================================ 5 HUD (28–36)
const pix = (rows, pal, s = 4) => { const W0 = rows[0].length; return `<svg width="${W0 * s}" height="${rows.length * s}" viewBox="0 0 ${W0} ${rows.length}" shape-rendering="crispEdges">${rows.map((r, y) => [...r].map((c, x) => (pal[c] ? `<rect x="${x}" y="${y}" width="1" height="1" fill="${pal[c]}"/>` : "")).join("")).join("")}</svg>`; };
const DIA = { a: "#7be3d8", b: "#49b8ad", c: "#2a7f78" };
const ARMOR = [["..aaaaaa..", ".aabbbbaa.", ".abbbbbba.", ".ab....bc.", ".ab....bc.", ".cb....bc."], ["aa......bb", "aaa....bbb", "aabaaabbbc", ".aabbbbbc.", "..abbbbc..", "..abbbbc..", "..cbbbbc.."], [".aaaaaaab.", ".abbbbbbc.", ".abc..abc.", ".abc..abc.", ".abc..abc.", ".cbc..cbc."], ["..........", ".ab....ab.", ".ab....ab.", ".ab....ab.", "aab...aabc", "cbc...cbbc"]];
let hudWorld;
scene(28, "dark", "cut", (el) => {
  const ctx = canvas(el);
  const grid = h("div", "", el); at(grid, 0, 0, 1920, 1080); grid.style.backgroundImage = "linear-gradient(rgba(243,227,211,.16) 2px,transparent 2px),linear-gradient(90deg,rgba(243,227,211,.16) 2px,transparent 2px)"; grid.style.backgroundSize = "60px 60px"; grid.style.backgroundColor = "rgba(21,16,14,.45)";
  const cross = h("div", "", el, `<svg width="44" height="44" viewBox="0 0 11 11" shape-rendering="crispEdges"><path d="M5 0h1v4h-1zM5 7h1v4h-1zM0 5h4v1h-4zM7 5h4v1h-4z" fill="#F3E3D3"/><rect x="5" y="5" width="1" height="1" fill="#B23A3A"/></svg>`); at(cross, 938, 518);
  const info = at(h("div", "hud", el), 50, 50, 420, 196); info.innerHTML = ["FPS", "Ping", "Position", "Biom"].map((l, i) => `<span class="abs" style="left:22px;top:${20 + i * 42}px;color:#e58a80">${l}</span><span class="abs v" style="left:170px;top:${20 + i * 42}px;white-space:nowrap"></span>`).join(""); const iv = [...info.querySelectorAll(".v")];
  const arm = at(h("div", "hud", el), 50, 600, 190, 256); arm.innerHTML = ARMOR.map((a, i) => `<div class="abs" style="left:18px;top:${20 + i * 58}px">${pix(a, DIA, 4.4)}</div><span class="abs" style="left:84px;top:${26 + i * 58}px">${[96, 88, 91, 74][i]}%</span>`).join("");
  const eff = at(h("div", "hud", el), 1490, 50, 380, 130); eff.innerHTML = [["#8fd3ff", "Tempo II", 88], ["#d9534a", "Resistenz", 74]].map(([c, n], i) => `<div class="abs" style="left:20px;top:${20 + i * 50}px;width:36px;height:36px;border-radius:7px;background:${c}"></div><span class="abs" style="left:74px;top:${26 + i * 50}px">${n}</span><span class="abs v" style="right:20px;top:${26 + i * 50}px"></span>`).join(""); const ev = [...eff.querySelectorAll(".v")];
  const mus = at(h("div", "hud", el), 1430, 860, 440, 150); mus.innerHTML = `<div class="abs" style="left:18px;top:18px">${slice(84)}</div><span class="abs" style="left:122px;top:26px">Salami Song</span><span class="abs" style="left:122px;top:66px;font-size:22px;color:#cbb6a6">spielt gerade</span><div class="abs" style="left:18px;right:18px;top:120px;height:10px;border-radius:5px;background:#5a463d"><div class="b" style="height:10px;border-radius:5px;background:#B23A3A"></div></div>`; const mb = mus.querySelector(".b"), ms = mus.firstChild;
  const keys = at(h("div", "", el), 1540, 560, 330, 290); const K = {}; const mk = (n, x, y, w, hh, tx = n) => { const k = at(h("div", "k", keys, tx), x, y, w, hh); K[n] = k; };
  mk("W", 112, 0, 104, 74); mk("A", 0, 82, 104, 74); mk("S", 112, 82, 104, 74); mk("D", 224, 82, 104, 74); mk("L", 0, 164, 160, 66, "LMT"); mk("R", 168, 164, 160, 66, "RMT"); mk("_", 0, 238, 328, 44, "");
  const cps = at(h("div", "hud", el), 50, 270, 190, 64); const cv = h("span", "abs", cps); at(cv, 22, 17);
  const cur = h("div", "", el, cursorSvg);
  const tags = [["Rüstung mit Haltbarkeit", 270, 700, 2.0], ["Tasten und Klicks", 1130, 660, 1.5, 1], ["Effekte mit Restzeit", 1100, 85, 2.5, 1], ["Spotify, Deezer, eigene Dateien", 830, 905, 3.0, 1], ["FPS, Ping, Position", 500, 110, 1.0]].map(([x, X, Y, a]) => { const l = label(el, x, "r"); at(l, X === 1100 ? 1060 : X, Y); return { l, a }; });
  const box = at(h("div", "", el), 0, 0, 1920, 1080); const w1 = words(box, "hl", "Alles im Blick."), w2 = words(box, "hl", "Schieb es, wohin du willst."); for (const w of [w1, w2]) { w.el.style.position = "absolute"; w.el.style.filter = "drop-shadow(0 4px 8px rgba(21,16,14,.75)) drop-shadow(0 0 34px rgba(21,16,14,.8))"; } at(w1.el, 540, 290); at(w2.el, 330, 290); w2.el.style.fontSize = "124px";
  const ph = h("div", "", el, `<span class="p" style="text-shadow:0 3px 14px #15100e">Das Menü öffnet die</span> <span class="key" style="margin:0 6px 0 16px">Rechte Umschalttaste</span>`); at(ph, 478, 440); ph.style.whiteSpace = "nowrap";
  hudWorld = (t) => { setWorld({ t }); const p = t / 8; look([31 + p * 5, 14.6 + Math.sin(t * 7) * 0.09, 54 - p * 13], [35 + Math.sin(t * 0.7) * 2 + p * 3, 14.2 + Math.sin(t * 0.5) * 0.7, 26], 74); };
  const CK = [1.5, 1.75, 2.0, 2.25, 2.5, 2.75, 3.0, 3.25];
  return (t) => {
    const sw = CK.reduce((s, c) => s + hit(t, c, 0.22), 0);
    hudWorld(t); handPose(t, Math.min(1, sw)); draw(ctx, W.scene, W.cam);
    const pop = (e, a, dx, dy) => { const p = pr(t, a, a + 0.4, E.back); T(e, { x: dx * (1 - p), y: dy * (1 - p), o: p * 1.5 }); };
    const ed = pr(t, 3.8, 4.2) ; grid.style.opacity = ed * 0.95;
    pop(info, 1, -300, 0); pop(cps, 1.25, -300, 0); pop(arm, 2, -300, 0); pop(eff, 2.5, 300, 0); pop(mus, 3, 0, 260); pop(keys, 1.5, 300, 0);
    iv[0].textContent = 140 + Math.round(Math.sin(t * 3) * 4); iv[1].textContent = 18 + Math.round(Math.sin(t * 2.1) * 2) + " ms"; iv[2].textContent = `${Math.round(212 + t * 4)} 71 ${Math.round(-88 - t * 5)}`; iv[3].textContent = "Ebene";
    ev[0].textContent = `1:${String(28 - Math.floor(t)).padStart(2, "0")}`; ev[1].textContent = `0:${String(44 - Math.floor(t)).padStart(2, "0")}`;
    cv.textContent = `${t < 1.5 ? 0 : t < 3.6 ? 7 + Math.round(Math.sin(t * 9)) : 4} CPS`;
    ms.style.transform = `rotate(${t * 60}deg)`; mb.style.width = 20 + t * 5 + "%";
    const dn = { W: t < 3.8, A: t % 1.6 > 1.1 && t < 3.8, D: t % 2.2 < 0.4 && t < 3.8, L: sw > 0.25, _: t % 1 < 0.2 && t < 3.8 };
    for (const k in K) { K[k].style.background = dn[k] ? "#F3E3D3" : ""; K[k].style.color = dn[k] ? "#2B1D1A" : ""; }
    tags.forEach(({ l, a }) => { const p = pr(t, a + 0.15, a + 0.5, E.back), q = pr(t, 3.75, 3.95, E.in); T(l, { s: Math.max(0.001, p * (1 - q)) }); });
    w1.show(t, 0.3, 3.7); w2.show(t, 4.1, 7.5);
    ph.style.opacity = pr(t, 4.9, 5.3) - pr(t, 7.4, 7.6);
    // im HUD-Editor: zwei Elemente mit der Maus umsetzen
    const m1 = pr(t, 4.6, 5.5, E.io), m2 = pr(t, 6.1, 7.0, E.io);
    if (t > 3.9) { T(keys, { x: -640 * m1, y: 210 * m1, s: 1 + 0.06 * (pr(t, 4.4, 4.55) - pr(t, 5.5, 5.65)) }); T(info, { x: 700 * m2 + 32 * m2, y: 0, s: 1 + 0.06 * (pr(t, 5.95, 6.1) - pr(t, 7, 7.15)) }); }
    [info, cps, arm, eff, mus].forEach((e) => (e.style.outline = ed > 0.5 ? "3px dashed rgba(243,227,211,.75)" : "none")); keys.style.outline = ed > 0.5 ? "3px dashed rgba(243,227,211,.75)" : "none"; cross.style.opacity = 1 - ed;
    let x, y; if (t < 5.55) { const a = pr(t, 3.9, 4.4, E.io); x = lerp(1250, 1700, a) - 640 * m1; y = lerp(760, 690, a) + 210 * m1; } else { const a = pr(t, 5.55, 5.95, E.io); x = lerp(1060, 260, a) + 732 * m2; y = lerp(900, 150, a); }
    T(cur, { x, y, o: ed });
  };
});

// ================================================================ 6 Sicht (36–44)
scene(36, "dark", "cut", (el) => {
  const ctx = canvas(el);
  const V = [["fullbright", "Volle Helligkeit", "Höhlen und Nächte taghell."], ["no_fog", "Kein Nebel", "Freie Sicht bis an den Rand."], ["custom_sky", "Eigener Himmel", "Gemalt, ganz ohne Texturenpaket."], ["zoom", "Zoom", "Taste C halten, Mausrad für die Stärke."]].map(([i, n, d], k) => {
    const c = at(h("div", "", el), 90, 770, 900, 220); c.innerHTML = `<div style="position:absolute;inset:0;background:#F3E3D3;border-radius:14px 40px 40px 14px;box-shadow:0 12px 0 rgba(21,16,14,.45)"></div><div class="abs" style="left:30px;top:40px;width:140px;height:140px;border-radius:20px;background:#B23A3A;display:flex;align-items:center;justify-content:center"><img src="/icons/${i}.png" width="92"></div><div class="abs" style="left:204px;top:36px;font:700 80px/1 Corm;color:#2B1D1A;letter-spacing:-.02em;white-space:nowrap">${n}</div><div class="abs" style="left:208px;top:134px;font-size:33px;color:#5b3d31;white-space:nowrap">${d}</div>`;
    const tg = h("div", "toggle abs", c); at(tg, 768, 60); return { c, tg, k: tg.firstChild ?? h("i", "", tg) };
  });
  return (t) => {
    const i = Math.min(3, Math.floor(t / 2)), l = t - i * 2, on = pr(l, 0.8, 1.1, E.io);
    if (i === 0) { setWorld({ t, day: 0.12, bright: on, sky: 1, fogC: 0x0c0e1a, fog: 0.012 }); look([52 - t * 0.6, 19.6, 33], [46, 20.4, 16], 66); }
    if (i === 1) { setWorld({ t, fog: lerp(0.075, 0.004, on), fogC: 0xc3cdd2 }); look([20 + l, 17, 56], [36, 13, 24], 72); }
    if (i === 2) { setWorld({ t, sky: on < 0.02 ? 0 : 3 - on, fogC: on > 0.5 ? 0xc9836a : 0xbcd6ea, tint: on > 0.5 ? 0xffe0cc : 0xffffff, fog: 0.006 }); look([23 + l, 17, 52], [27, 21 + l, 16], 78); }
    if (i === 3) { setWorld({ t }); look([31, 21, 52], [46.6, lerp(18, 22, on), 17], lerp(76, 16, on)); }
    handPose(t, 0, i !== 3 || on < 0.05); draw(ctx, W.scene, W.cam);
    V.forEach((v, k) => { v.c.style.display = k === i ? "block" : "none"; if (k !== i) return; const p = pr(l, k ? 0.02 : 0.25, k ? 0.4 : 0.65, E.back); T(v.c, { x: (1 - p) * -1000 }); v.tg.style.background = on > 0.5 ? "#B23A3A" : "#a08a7c"; T(v.k, { x: on * 44 }); });
  };
});

// ================================================================ 7 Module (44–48)
const ICONS = "armor_hud arrow_trail auto_reconnect auto_text block_outline borderless_fullscreen buddy capes chat_tweaks clear_background clear_lava clear_water clock color_saturation combo_counter confirm_disconnect cps crosshair custom_sky day_counter emotes fov_changer free_look friends fullbright glint_colorizer gui_scale hats health_indicators hide_armor hit_color hitbox info_hud item_counter item_model item_physics jump_reset keystrokes kits light_level live_tracker logo_overlay low_fire minime motion_blur music nametags no_advancement no_fog no_hurt_cam old_animations overlay panic_disconnect particles popups potion_status reach_display resource_pack_display salami_theme scoreboard shield_status shiny_pots side_shield speedometer streamer_mode tab_tweaks time_changer titles tnt_timer toggle_sprint tps uptime watermark weather_changer zoom".split(" ");
scene(44, "red", "iris", (el) => {
  const f = flesh(el, 9, 40, 0.13);
  const tiles = ICONS.map((n, i) => { const e = h("div", "tile", el, `<img src="/icons/${n}.png" width="62">`); at(e, 90 + (i % 15) * 117, 440 + Math.floor(i / 15) * 117, 104, 104); return e; });
  const num = h("div", "hl", el, "75"); at(num, 84, 40); num.style.fontSize = "400px"; num.style.letterSpacing = "-.04em";
  const w = words(el, "hl", "Module im Spiel."), p = para(el, "p", "Jedes einzeln an- und ausschaltbar, mit eigenen Farben, Größen und Tasten."); at(w.el, 560, 110); at(p.el, 570, 280, 900);
  return (t) => {
    f(t); const c = pr(t, 0.2, 1.6, E.out); num.textContent = Math.round(75 * c); w.show(t, 0.5); p.show(t, 1.0);
    tiles.forEach((e, i) => { const x = i % 15, y = Math.floor(i / 15), a = 0.25 + (x + y * 1.6) * 0.055, p = pr(t, a, a + 0.45, E.back); const wv = Math.max(0, Math.sin((t - 2) * 5 - x * 0.45 - y * 0.3)) * (t > 2 ? 1 : 0) * clamp((t - 2) * 2); T(e, { y: (1 - p) * 120 - wv * 12, s: Math.max(0.001, p), r: (1 - p) * 40 }); e.style.background = wv > 0.72 ? "#7A4A35" : ""; });
  };
}, 960, 700);

// ================================================================ 8 Cosmetics (48–68)
const HATS = ["crown", "top_hat", "wizard_hat", "viking", "cat_ears", "headset", "cowboy", "halo"];
scene(48, "fat", "cut", (el) => {   // Hüte 48–52
  const ctx = canvas(el, 1100, 1080, 820, 0), sc = new THREE.Scene(); lights(sc); const fig = new Figure(skins.metzger); sc.add(fig.g);
  const w = words(el, "hl xl", "Hüte."), p = para(el, "p", "Setz dir auf, was du willst. <b>Andere Salami-Spieler sehen es auch.</b>"); at(w.el, 110, 290); at(p.el, 120, 560, 620);
  const disc = h("div", "", el, slice(980)); at(disc, 900, 120); el.insertBefore(disc, ctx.canvas); const nm = label(el, ""); at(nm, 118, 750); nm.className = "label d"; nm.style.fontSize = "36px";
  return (t) => { const i = clamp(Math.floor(t / 0.5), 0, 7); const id = HATS[i], l = t - i * 0.5; fig.hat(id); fig.tick(t); fig.p.skin.head.rotation.y = Math.sin(t * 2) * 0.12; const b = hit(l, 0, 0.25); fig.g.rotation.y = -0.42 + t * 0.2 - b * 0.35; fig.g.scale.set(1 + b * 0.05, 1 - b * 0.07, 1 + b * 0.05); if (fig.hatO) fig.hatO.root.position.y = b * 5; T(disc, { r: t * 14, s: 0.95 + pr(t, 0, 0.6, E.back) * 0.05 }); draw(ctx, sc, cam3(32, 0, 13, 50, 0, 11.5, 0)); w.show(t, 0.1); p.show(t, 0.6); nm.innerHTML = `<i></i>${hats[id].names.de_de}`; T(nm, { s: 1 + b * 0.08 }); nm.style.transformOrigin = "0 50%"; };
});
scene(52, "pep", "cut", (el) => {   // Capes 52–56
  const faces = canvas(el), ctx = canvas(el), sc = new THREE.Scene(); lights(sc, 0.9); const figs = [0, 1, 2, 3, 4].map((i) => { const f = new Figure([skins.metzger, skins.mia, skins.tom, skins.mia, skins.metzger][i]); f.g.position.x = (i - 2) * 18.5; sc.add(f.g); return f; }); void faces;
  const w = words(el, "hl", "Animierte Capes."), p = para(el, "p", "Fertige Designs oder dein eigenes Bild. Auch auf der Elytra."); at(w.el, 110, 80); at(p.el, 118, 238, 1300);
  const l = label(el, "Eigene Capes: Bild hochladen, freigeben lassen, tragen", "r"); at(l, 118, 950);
  return (t) => { figs.forEach((f, i) => { const p = pr(t, 0.1 + i * 0.1, 0.8 + i * 0.1, E.back); f.g.position.y = -5 - (1 - p) * 60; f.tick(t + i); f.walk(t + i * 0.13, 0.45, 6); const n = ["aurora", "magma", "salami", "galaxy", "sakura", "dragon", "neon", "storm"][(i + (t > 2 + i * 0.12 ? 5 : 0)) % 8]; f.cape(n, t + i); f.g.rotation.y = Math.PI + 0.3 - i * 0.12 + pr(t, 2 + i * 0.12, 2.5 + i * 0.12, E.io) * Math.PI * 2; }); draw(ctx, sc, cam3(30, 0, 4, 110 - t * 1.5, 0, 0, 0)); w.show(t, 0.2); p.show(t, 0.7); const q = pr(t, 1.2, 1.6, E.back); T(l, { x: (1 - q) * -900 }); };
});
scene(56, "red", "iris", (el) => {  // Buddys und Mini Me 56–62
  const f = flesh(el, 21, 34, 0.14), ctx = canvas(el), sc = new THREE.Scene(); lights(sc); const a = new Figure(skins.mia), b = new Figure(skins.metzger); sc.add(a.g, b.g); a.g.position.x = 5; b.g.position.x = 31;
  const w = words(el, "hl", "Buddys und\nMini Mes."), p = para(el, "p", "Dein Begleiter hängt an der Hand, schwebt an der Schulter, steht auf dem Kopf oder läuft dir hinterher."); at(w.el, 110, 270); at(p.el, 118, 580, 600);
  const l1 = label(el, ""), l2 = label(el, "Mini Me: nur Spielername eingeben"); at(l1, 890, 965); at(l2, 1310, 965);
  const BU = [["salami_buddy", "shoulder"], ["penguin_buddy", "follow"], ["snowman_buddy", "head"], ["reindeer_buddy", "follow"], ["gingerbread_buddy", "hand"], ["gift_buddy", "shoulder"]], PL = ["shoulder", "head", "follow", "hand"];
  return (t) => { f(t); const i = clamp(Math.floor(t), 0, 5), l = t - i; a.buddy(...BU[i]); a.tick(t); if (BU[i][1] === "follow") a.walk(t, 0.6, 10); const j = Math.floor(t / 1.5) % 4; b.mini(PL[j], skins.tom); b.tick(t); if (PL[j] === "follow") b.walk(t, 0.6, 10); const q1 = pr(t, 0.2, 0.8, E.back), q2 = pr(t, 0.6, 1.2, E.back); a.g.position.y = -3 - (1 - q1) * 60 + hit(l, 0, 0.25) * 2; b.g.position.y = -3 - (1 - q2) * 60 + hit(t - j * 1.5, 0, 0.25) * 2; a.g.rotation.y = -0.45 + Math.sin(t) * 0.12; b.g.rotation.y = (PL[j] === "shoulder" ? 0.4 : -0.4) + Math.sin(t * 0.9) * 0.1; draw(ctx, sc, cam3(30, 0, 4, 100, 0, 0, 0)); w.show(t, 0.2); p.show(t, 0.8); l1.innerHTML = `<i></i>${buddies[BU[i][0]].names.de_de}`; T(l1, { s: 1 + hit(l, 0, 0.25) * 0.08 }); T(l2, { s: Math.max(0.001, pr(t, 1.2, 1.6, E.back)) }); };
});
scene(62, "dark", "drop", (el) => { // Emotes 62–68
  const ctx = canvas(el), sc = new THREE.Scene(); lights(sc, 1.15); const L = ["cheer", "zombie", "dance", "jumping_jack", "headbang"], L2 = ["dance", "nutcracker", "reindeer", "dance", "jumping_jack"], sk = [skins.tom, skins.mia, skins.metzger, skins.tom, skins.mia], ht = ["headset", "flower_crown", "chef", "crown", "cat_ears"];
  const fl = new THREE.Mesh(new THREE.CylinderGeometry(62, 62, 3, 90), [new THREE.MeshStandardMaterial({ color: "#5a2a22" }), new THREE.MeshStandardMaterial({ map: salamiFace(1024) }), new THREE.MeshStandardMaterial({ color: "#333" })]); fl.position.y = -17.6; sc.add(fl);
  const F = L.map((_, i) => { const f = new Figure(sk[i]); f.hat(ht[i]); sc.add(f.g); return f; });
  const w = words(el, "hl", `${Object.keys(emotes).length} Emotes.`), p = para(el, "p", `<span class="key" style="font-size:34px;height:66px;min-width:66px;margin-right:14px">B</span> halten, Emote wählen, tanzen.`); at(w.el, 110, 70); at(p.el, 118, 236, 1000);
  const l = label(el, "Neue Cosmetics kommen ohne Update dazu", "r"); at(l, 118, 960);
  return (t) => { const sw = t > 3; F.forEach((f, i) => { const d = i - 2, p = pr(t, 0.15 + Math.abs(d) * 0.18, 0.7 + Math.abs(d) * 0.18, E.back); f.emote(sw ? L2[i] : L[i]); f.tick(t, sw ? t - 3 : t); f.g.position.set(d * 19, (1 - p) * 70 + Math.abs(Math.sin(t * Math.PI * 2 + (i % 2) * 1.57)) * 1.2, -Math.abs(d) * 6); f.g.rotation.y = -d * 0.16; }); fl.rotation.y = t * 0.15; const a = Math.sin(t * 0.5 - 0.6) * 0.3; draw(ctx, sc, cam3(30, Math.sin(a) * 122, 20 - t, Math.cos(a) * 122, 0, 11, 0)); w.show(t, 0.2); p.show(t, 0.7); const q = pr(t, 3, 3.4, E.back); T(l, { x: (1 - q) * -900 }); };
});

// ================================================================ 9 Freunde (68–74)
scene(68, "fat", "cut", (el) => {
  const w = words(el, "hl", "Freunde,\nChat, Anrufe."), p = para(el, "p", "Schreib und telefoniere im Spiel oder im Launcher. Die „Kamera“ zeigt deine Spielfigur, nie eine Webcam."); w.el.style.fontSize = "124px"; at(w.el, 110, 310); at(p.el, 118, 580, 620);
  const win = at(h("div", "win", el), 830, 110, 480, 830); win.innerHTML = `<div class="head"></div><span class="mc" style="left:26px;top:21px;font-size:27px">Mia</span><span style="right:26px;top:17px;font-size:25px">online</span>`;
  const MS = [["Heute Bedwars?", 0, 0.9], ["Klar, bin gleich da!", 1, 1.4], ["Neuer Hut? Stark!", 0, 1.9], ["Ist die Kochmütze", 1, 2.4]].map(([x, me, a], i) => { const m = h("div", "msg", win, x); m.style.cssText += `top:${100 + i * 98}px;${me ? "right:24px;background:#B23A3A" : "left:24px;background:#3a2822"};transform-origin:${me ? "100%" : "0"} 100%`; return { m, a }; });
  const call = at(h("div", "win", el), 1330, 220, 520, 700); const ctx = canvas(call, 520, 560); call.style.background = "#7A4A35"; const sc = new THREE.Scene(); lights(sc); const f = new Figure(skins.mia); f.hat("headset"); sc.add(f.g);
  const cb = at(h("div", "", call), 0, 540, 520, 160); cb.style.background = "#1c1512"; cb.innerHTML = `<span class="abs mc" style="left:28px;top:30px;font-size:30px">Mia</span><span class="abs v" style="left:28px;top:80px;font-size:28px;color:#cbb6a6"></span><div class="abs" style="right:28px;top:40px;width:84px;height:84px;border-radius:50%;background:#B23A3A;display:flex;align-items:center;justify-content:center;font:600 40px Fred">✕</div>`; const cv = cb.querySelector(".v");
  const bars = Array.from({ length: 14 }, (_, i) => { const b = h("div", "abs", cb); at(b, 190 + i * 13, 82, 7, 40); b.style.cssText += "background:#F3E3D3;border-radius:4px"; return b; });
  return (t) => { w.show(t, 0.3); p.show(t, 1); const q = pr(t, 0.2, 0.8); T(win, { y: (1 - q) * 1000, r: -2 }); MS.forEach(({ m, a }) => { const s = pr(t, a, a + 0.35, E.back); T(m, { s: Math.max(0.001, s) }); });
    const c = pr(t, 3, 3.5, E.back); const ring = t > 3 && t < 4 ? Math.sin(t * 50) * 2 : 0; T(call, { x: (1 - c) * 760, r: 3 + ring }); const con = t >= 4; cv.textContent = con ? `0:0${Math.floor(t - 3)}` : "ruft an …"; const talk = con ? Math.abs(Math.sin(t * 9) * Math.sin(t * 2.3)) : 0; bars.forEach((b, i) => { b.style.transform = `scaleY(${(0.12 + talk * Math.abs(Math.sin(i * 1.7 + t * 12))).toFixed(3)})`; });
    f.emote(t > 4.3 ? "wave" : null); f.tick(t, t - 4.4); f.p.skin.head.rotation.set(talk * 0.14, Math.sin(t * 1.6) * 0.25, 0); f.g.rotation.y = -0.2; draw(ctx, sc, cam3(30, 0, 9, 54, 0, 7, 0)); };
});

// ================================================================ 10 Clips (74–80)
scene(74, "dark", "cut", (el) => {
  const N = 26, FW = 300, shots = [];
  for (let i = 0; i < N; i++) { const c = document.createElement("canvas"); c.width = 480; c.height = 270; shots.push(c); }
  const w = words(el, "hl", "Clip it."), p = para(el, "p", `<span class="key" style="margin-right:16px;height:70px">F8</span> sichert, was gerade passiert ist: <b>die letzten 30 Sekunden.</b>`); at(w.el, 110, 80); at(p.el, 118, 245, 1300);
  const sw = at(h("div", "", el), 0, 0, 1920, 1080); sw.style.cssText += "transform:translateY(70px) scale(1.4);transform-origin:1245px 600px"; const strip = canvas(sw, 2800, 260, -440, 470); const br = at(h("div", "abs", sw), 900, 440, 690, 320); br.style.cssText += "border:8px solid #F3E3D3;border-radius:18px";
  const bl = label(sw, "30 Sekunden"); bl.style.position = "absolute"; at(bl, 1120, 400);
  const clip = h("div", "", el); at(clip, 0, 0, 960, 540); clip.style.cssText += "transform-origin:0 0;border:10px solid #F3E3D3;border-radius:20px;overflow:hidden;background:#000"; const cc = canvas(clip, 960, 540);
  const tl = label(el, "Hochformat für TikTok, Shorts und Reels", "r"); at(tl, 118, 500); const wl = label(el, "Für Windows und macOS"); at(wl, 118, 590);
  const p2 = para(el, "p", "Der Clip landet in deiner Galerie. Von dort machst du ihn mit einem Klick hochkant."); at(p2.el, 118, 270, 800);
  let ready = false;
  return (t) => {
    if (!ready) { ready = true; shots.forEach((c, i) => { setWorld(i % 5 === 2 ? { t: i, sky: 2, tint: 0xffe0cc, fogC: 0xc9836a } : { t: i }); const a = i / N; look([31 + Math.sin(i * 1.3) * 6, 17, 54 - a * 12], [36 + Math.sin(i * 2.1) * 16, 15 + Math.sin(i * 2) * 3, 20], 74); handPose(i, i % 3 === 0 ? 0.8 : 0); draw(c.getContext("2d"), W.scene, W.cam); }); }
    w.show(t, 0.2); p.show(t, 0.6, 3.1); const g = strip; g.setTransform(1, 0, 0, 1, 440, 0); g.fillStyle = "#2B1D1A"; g.fillRect(-440, 0, 2800, 260); const off = Math.min(t, 2) * 260;
    for (let i = -2; i < 9; i++) { const k = i + Math.floor(off / FW), x = i * FW - (off % FW); g.drawImage(shots[(k + N) % N], x + 6, 40, FW - 12, 180); for (let j = 0; j < 7; j++) { g.fillStyle = "#15100E"; g.fillRect(x + 8 + j * 43, 12, 22, 16); g.fillRect(x + 8 + j * 43, 232, 22, 16); } }
    const sn = pr(t, 2, 2.3, E.back), out = pr(t, 2.9, 3.3, E.in); T(br, { s: 1.5 - 0.5 * sn, o: sn * (1 - out) }); T(bl, { s: Math.max(0.001, sn * (1 - out)) }); g.canvas.style.opacity = 1 - out; if (sn > 0) { g.fillStyle = `rgba(21,16,14,${0.72 * sn})`; g.fillRect(-440, 0, 1340, 260); g.fillRect(1590, 0, 800, 260); }
    const c = pr(t, 2.9, 3.5, E.io), v = pr(t, 4.3, 4.9, E.io); const cw = lerp(960, 470, v), ch = lerp(540, 836, v); clip.style.width = cw + "px"; clip.style.height = ch + "px"; const sc = lerp(0.7, 1, c); T(clip, { x: lerp(lerp(900, 860, c), 1230, v), y: lerp(lerp(470, 300, c), 130, v), s: sc, o: c > 0 ? 1 : 0, r: v * 2 });
    if (c > 0) { if (cc.canvas.height !== 836) { cc.canvas.width = 960; cc.canvas.height = 836; } hudWorld(t - 1); handPose(t, hit((t * 2) % 1, 0, 0.5)); const tmp = cc.canvas; const o = { canvas: tmp, clearRect() {}, drawImage: (im) => cc.drawImage(im, 0, 0) }; draw(o, W.scene, W.cam); at(tmp, (cw - 960) / 2 - 10, -(836 - ch) / 2 - 10); }
    T(tl, { x: (1 - pr(t, 4.5, 4.9, E.back)) * -900 }); T(wl, { x: (1 - pr(t, 4.75, 5.15, E.back)) * -900 }); p2.show(t, 3.5);
  };
});

// ================================================================ 11 Fair (80–84)
scene(80, "fat", "drop", (el) => {
  const w = words(el, "hl", "Fair und offen."); at(w.el, 110, 90);
  const bar = at(h("div", "", el), 0, 330, 1920, 22); bar.style.background = "#7A4A35";
  const C = [["Keine Kampf-\nAutomatik", "Keine Makros, die für dich kämpfen, und nichts, das Anti-Cheat umgeht."], ["Quellcode\nliegt offen", "Freie Software unter GPL-3.0. Jeder kann nachsehen, was drinsteckt."], ["Updates von\nselbst", "Der Launcher hält sich und die Mod aktuell. Du musst nichts tun."]].map(([a, b], i) => { const g = at(h("div", "", el), 120 + i * 580, 340, 520, 580); g.style.transformOrigin = "260px 0"; g.innerHTML = `<div class="abs" style="left:256px;top:0;width:8px;height:90px;background:#7A4A35"></div><div class="abs" style="left:0;top:80px;width:520px;height:480px;border-radius:26px;background:${["#B23A3A", "#2B1D1A", "#7A4A35"][i]};color:#F3E3D3;box-shadow:0 14px 0 rgba(43,29,26,.25)"><div class="abs" style="left:242px;top:24px;width:36px;height:36px;border-radius:50%;background:#F3E3D3"></div><div class="abs" style="left:40px;top:100px;font:700 78px/.95 Corm;letter-spacing:-.02em;white-space:pre">${a}</div><div class="abs" style="left:42px;top:286px;width:440px;font-size:33px;line-height:1.36">${b}</div></div>`; return g; });
  return (t) => { w.show(t, 0.2); C.forEach((g, i) => { const a = 0.5 + i * 0.5, p = pr(t, a, a + 0.3, E.out), s = Math.max(0, t - a); T(g, { y: (1 - p) * -1000, r: Math.sin(s * 6) * 9 * Math.exp(-s * 1.9) }); }); };
});

// ================================================================ 12 Schluss (84–88…)
scene(84, "red", "iris", (el) => {
  const f = flesh(el, 4, 60, 0.2); const disc = h("div", "", el, slice(1240)); at(disc, 1130, -80); const logo = h("img", "", el); logo.src = "/launcher/logo.png"; at(logo, 1470, 260, 560); logo.style.display = "none";
  const ctx = canvas(el, 900, 1080, 1160, 0), sc = new THREE.Scene(); lights(sc); const g = new Figure(skins.metzger); g.hat("chef"); g.buddy("salami_buddy", "shoulder"); sc.add(g.g);
  const w = words(el, "hl", "Hol dir\ndeine Scheibe."); w.el.style.fontSize = "190px"; at(w.el, 100, 190);
  const p = para(el, "p", "<b>Kostenlos</b> für Windows, macOS und Linux."); at(p.el, 112, 580, 900); p.el.style.fontSize = "46px";
  const u = at(h("div", "", el, `<div class="btn" style="background:#F3E3D3;color:#2B1D1A;box-shadow:0 12px 0 #b89f8b;height:112px;font:600 46px Fred;border-radius:20px">github.com/umpinke/salami-client</div>`), 110, 700, 860);
  const d = para(el, "p", "Kein offizielles Minecraft-Produkt. Nicht von Mojang oder Microsoft genehmigt oder mit ihnen verbunden."); at(d.el, 112, 990, 1300); d.el.style.fontSize = "24px"; d.el.style.maxWidth = "none";
  return (t) => { f(t); T(disc, { r: t * 10, s: 0.6 + 0.4 * pr(t, 0, 0.8, E.back) }); g.emote("wave"); g.tick(t, t - 0.8); g.g.rotation.y = -0.3; const q = pr(t, 0.3, 0.9, E.back); g.g.position.y = -2 - (1 - q) * 60; draw(ctx, sc, cam3(30, 0, 6, 86, 0, 2.4, 0)); w.show(t, 0.3, 1e9, 0.12); p.show(t, 1); const s = pr(t, 1.5, 1.9, E.back); T(u, { s: Math.max(0.001, s) + hit(t, 2, 0.3) * 0.03 }); d.show(t, 2); };
}, 1500, 540);

// ================================================================ Übergänge
const band = h("div", "band", stage); band.innerHTML = [["0", 26, "#3C1614"], ["26px", 44, "#7A4A35"], ["70px", 60, "#F3E3D3"], ["130px", 80, "#B23A3A"]].map(([l, w, c]) => `<i style="left:${l};width:${w}px;background:${c}"></i>`).join("");
const ring = h("div", "", stage, slice(2600)); ring.style.cssText = "position:absolute;left:0;top:0;width:2600px;height:2600px;z-index:49;display:none";
const LEN = 0.5;
export function seek(time) {
  const t = clamp(time, 0, DURATION - 1e-4); band.style.display = ring.style.display = "none";
  let i = scenes.length - 1; while (i > 0 && t < scenes[i].start - LEN / 2) i--;
  const cur = scenes[i], inT = t - (cur.start - LEN / 2), busy = cur.trans !== "none" && inT < LEN;
  scenes.forEach((s, k) => { const on = k === i || (busy && k === i - 1); s.el.style.display = on ? "block" : "none"; s.el.style.zIndex = k === i ? 2 : 1; s.el.style.clipPath = "none"; s.el.style.transform = "none"; if (on) s.up(t - s.start); });
  if (busy) {
    const prev = scenes[i - 1].el, p = clamp(inT / LEN);
    if (cur.trans === "cut") { const q = E.io(p), x = lerp(-520, 2140, q), k = 420; cur.el.style.clipPath = `polygon(-10px -10px, ${x + k}px -10px, ${x}px 1090px, -10px 1090px)`; prev.style.transform = `translateX(${q * 160}px)`; band.style.display = "block"; band.style.transform = `translateX(${x + k / 2 - 105}px) rotate(${(Math.atan(k / 1080) * 180) / Math.PI}deg)`; }
    if (cur.trans === "iris") { const q = E.io(p), r = q * 1980; cur.el.style.clipPath = `circle(${(r * 0.8).toFixed(1)}px at ${cur.ox}px ${cur.oy}px)`; ring.style.display = "block"; const s = (r * 2) / (2600 * 0.96); ring.style.transform = `translate(${cur.ox - 1300}px,${cur.oy - 1300}px) scale(${Math.max(0.0001, s)})`; ring.style.zIndex = 1; cur.el.style.zIndex = 2; }
    if (cur.trans === "drop") { const q = E.in(clamp(p / 0.6)), b = p > 0.6 ? Math.sin(((p - 0.6) / 0.4) * Math.PI) * 26 : 0; cur.el.style.transform = `translateY(${(q - 1) * 1080 - b}px)`; prev.style.transform = `translateY(${q * 60}px)`; }
  }
}
window.seek = seek; window.DURATION = DURATION;
await loadCapes(); await Promise.all(["700 80px Corm", "400 30px Fred", "600 30px Fred", "30px MC"].map((f) => document.fonts.load(f))); await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
seek(0); window.READY = true;
if (new URLSearchParams(location.search).has("play")) { const s = performance.now(); (function f() { seek(((performance.now() - s) / 1000) % DURATION); requestAnimationFrame(f); })(); }
