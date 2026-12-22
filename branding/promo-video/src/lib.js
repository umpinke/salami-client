// Zeit-Helfer: alles im Video ist eine reine Funktion der Zeit, damit jedes Bild einzeln gerendert werden kann.
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, p) => a + (b - a) * p;
export const E = {
  lin: (p) => p,
  out: (p) => 1 - Math.pow(1 - p, 4),
  in: (p) => p * p * p,
  io: (p) => (p < 0.5 ? 8 * p ** 4 : 1 - Math.pow(-2 * p + 2, 4) / 2),
  back: (p) => 1 + 2.4 * Math.pow(p - 1, 3) + 1.4 * Math.pow(p - 1, 2),
};
/** Fortschritt 0..1 zwischen den Sekunden a und b. */
export const pr = (t, a, b, e = E.out) => e(clamp((t - a) / (b - a)));
/** Schlag: springt bei `at` auf 1 und klingt in `len` Sekunden ab. */
export const hit = (t, at, len = 0.35) => (t < at ? 0 : Math.pow(1 - clamp((t - at) / len), 2));

export function h(tag, cls, parent, html) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (html !== undefined) el.innerHTML = html;
  parent?.appendChild(el);
  return el;
}
export function T(el, { x = 0, y = 0, s = 1, sx, sy, r = 0, o } = {}) {
  el.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) rotate(${r.toFixed(3)}deg) scale(${(sx ?? s).toFixed(4)},${(sy ?? s).toFixed(4)})`;
  if (o !== undefined) el.style.opacity = clamp(o).toFixed(3);
}
export const at = (el, x, y, w, hh) => {
  el.style.left = x + "px"; el.style.top = y + "px";
  if (w !== undefined) { el.style.width = w + "px"; el.style.maxWidth = "none"; }
  if (hh !== undefined) el.style.height = hh + "px";
  return el;
};
/** Überschrift, deren Wörter nacheinander aus einer Maske steigen. */
export function words(parent, cls, text) {
  const el = h("div", cls, parent);
  const list = [];
  text.split("\n").forEach((line) => {
    const row = h("div", "row", el);
    line.split(" ").forEach((w) => list.push(h("span", "w", h("span", "m", row), w)));
  });
  return {
    el,
    show(t, start, out = 1e9, step = 0.07) {
      list.forEach((w, i) => {
        const a = start + i * step;
        const p = pr(t, a, a + 0.55);
        const q = pr(t, out + i * 0.02, out + 0.3 + i * 0.02, E.in);
        w.style.transform = `translateY(${((1 - p) * 112 - q * 112).toFixed(2)}%) rotate(${((1 - p) * 5).toFixed(2)}deg)`;
      });
    },
  };
}
/** Erklärsatz: schiebt sich weich ein. */
export function para(parent, cls, html) {
  const el = h("div", cls, parent, html);
  return { el, show: (t, a, out = 1e9) => T(el, { y: (1 - pr(t, a, a + 0.6)) * 26, o: pr(t, a, a + 0.45) - pr(t, out, out + 0.25) }) };
}
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
export const label = (parent, text, tone = "") => h("span", "label " + tone, parent, `<i></i>${text}`);

const FAT = [[32,30,6,5],[58,24,5,4],[70,44,6,5],[44,50,7,5],[26,58,5,4],[56,66,6,5],[38,76,5,4],[72,70,4,4],[50,38,3,3],[64,56,3,3]];
const PEP = [[40,36],[62,34],[34,46],[52,58],[66,62],[46,70]];
/** Dieselbe Scheibe wie `SalamiSlice` im Launcher. */
export const slice = (size, extra = "") => `<svg width="${size}" height="${size}" viewBox="0 0 100 100" ${extra}><circle cx="50" cy="50" r="48" fill="#3C1614"/><circle cx="50" cy="50" r="45" fill="#7A4A35"/><circle cx="50" cy="50" r="40" fill="#B23A3A"/>${FAT.map(([x,y,a,b])=>`<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="#F3E3D3"/>`).join("")}${PEP.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="1.6" fill="#2B1D1A"/>`).join("")}<ellipse cx="38" cy="32" rx="20" ry="12" fill="#fff" opacity=".08"/></svg>`;

/** Rotes Fleisch mit Fettaugen als Hintergrund. */
export function flesh(parent, seed = 1, n = 46, op = 0.16) {
  const r = rng(seed);
  let s = "";
  for (let i = 0; i < n; i++) {
    const x = r() * 2300 - 190, y = r() * 1400 - 160, a = 18 + r() * r() * 95, b = a * (0.65 + r() * 0.35);
    s += `<ellipse cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="${a.toFixed(0)}" ry="${b.toFixed(0)}" transform="rotate(${(r() * 180).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)})" fill="#F3E3D3" opacity="${(op * (0.5 + r() * 0.5)).toFixed(2)}"/>`;
    if (i % 2) s += `<circle cx="${(r() * 1920).toFixed(0)}" cy="${(r() * 1080).toFixed(0)}" r="${(4 + r() * 6).toFixed(0)}" fill="#2B1D1A" opacity=".4"/>`;
  }
  const el = h("div", "flesh", parent, `<svg viewBox="0 0 1920 1080" width="1920" height="1080" style="overflow:visible">${s}</svg>`);
  return (t) => T(el, { x: -t * 9, y: -t * 4, s: 1.06 });
}
export const cursorSvg = `<svg width="44" height="60" viewBox="0 0 11 15" shape-rendering="crispEdges"><path d="M0 0h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h-4v2h1v2h1v2h-2v-2h-1v-2h-1v1h-1v1h-1z" fill="#2B1D1A"/><path d="M1 2h1v1h1v1h1v1h1v1h1v1h1v1h-3v2h-1v-1h-1v1h-1z" fill="#F3E3D3"/></svg>`;
