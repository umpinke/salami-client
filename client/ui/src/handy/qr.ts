/**
 * QR-Code nach ISO/IEC 18004, selbst gerechnet: Bytes, Fehlerstufe M, Fassungen 1 bis 10. Das reicht für 213 Zeichen,
 * also für jede Adresse zum Koppeln. Heraus kommt ein Quadrat aus dunklen (`true`) und hellen Feldern ohne Rand.
 */

/** Je Fassung: Prüfbytes je Block, dann die Datenbytes der Blöcke */
const BLOECKE: [pruef: number, daten: number[]][] = [
  [10, [16]],
  [16, [28]],
  [26, [44]],
  [18, [32, 32]],
  [24, [43, 43]],
  [16, [27, 27, 27, 27]],
  [18, [31, 31, 31, 31]],
  [22, [38, 38, 39, 39]],
  [22, [36, 36, 36, 37, 37]],
  [26, [43, 43, 43, 43, 44]],
];
const AUSRICHTUNG = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const HOCH = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  HOCH[i] = HOCH[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 128 ? 0x11d : 0);
}
const an = (feld: ArrayLike<number>, i: number) => feld[i] ?? 0;
const mal = (a: number, b: number) => (a && b ? an(HOCH, an(LOG, a) + an(LOG, b)) : 0);

/** Rest der Teilung durch das Prüfpolynom (Reed-Solomon) */
function pruefbytes(daten: number[], zahl: number): number[] {
  let teiler = [1];
  for (let i = 0; i < zahl; i++) teiler = [...teiler, 0].map((w, j) => w ^ mal(an(teiler, j - 1), an(HOCH, i)));
  const rest = [...daten, ...Array<number>(zahl).fill(0)];
  for (let i = 0; i < daten.length; i++) {
    const f = an(rest, i);
    if (f) teiler.forEach((w, j) => (rest[i + j] = an(rest, i + j) ^ mal(w, f)));
  }
  return rest.slice(daten.length);
}

function bitfolge(bytes: Uint8Array, fassung: number): number[] {
  const [pruef, laengen] = BLOECKE[fassung - 1] ?? [0, []];
  const platz = laengen.reduce((a, b) => a + b, 0);
  const bits: number[] = [];
  const dazu = (wert: number, breite: number) => {
    for (let i = breite - 1; i >= 0; i--) bits.push((wert >> i) & 1);
  };
  dazu(4, 4);
  dazu(bytes.length, fassung > 9 ? 16 : 8);
  bytes.forEach((b) => dazu(b, 8));
  dazu(0, Math.min(4, platz * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const worte: number[] = [];
  for (let i = 0; i < bits.length; i += 8) worte.push(bits.slice(i, i + 8).reduce((a, b) => a * 2 + b, 0));
  for (let i = 0; worte.length < platz; i++) worte.push(i % 2 ? 0x11 : 0xec);

  let ab = 0;
  const bloecke = laengen.map((l) => worte.slice(ab, (ab += l)));
  const pruefungen = bloecke.map((b) => pruefbytes(b, pruef));
  const verschraenkt = (liste: number[][]) => Array.from({ length: Math.max(...liste.map((l) => l.length)) }, (_, i) => liste.flatMap((l) => l.slice(i, i + 1))).flat();
  return [...verschraenkt(bloecke), ...verschraenkt(pruefungen)].flatMap((w) => Array.from({ length: 8 }, (_, i) => (w >> (7 - i)) & 1));
}

const MASKEN: ((z: number, s: number) => boolean)[] = [
  (z, s) => (z + s) % 2 === 0,
  (z) => z % 2 === 0,
  (_, s) => s % 3 === 0,
  (z, s) => (z + s) % 3 === 0,
  (z, s) => (Math.floor(z / 2) + Math.floor(s / 3)) % 2 === 0,
  (z, s) => ((z * s) % 2) + ((z * s) % 3) === 0,
  (z, s) => (((z * s) % 2) + ((z * s) % 3)) % 2 === 0,
  (z, s) => (((z + s) % 2) + ((z * s) % 3)) % 2 === 0,
];

/** Wie unruhig das Muster ist; das ruhigste liest eine Kamera am besten. */
function strafe(f: boolean[][]): number {
  const n = f.length;
  const spalten = f.map((_, s) => f.map((z) => z[s] ?? false));
  let punkte = 0;
  for (const reihe of [...f, ...spalten]) {
    const text = reihe.map((d) => (d ? "1" : "0")).join("");
    for (const lauf of text.match(/0{5,}|1{5,}/g) ?? []) punkte += lauf.length - 2;
    for (const falle of ["10111010000", "00001011101"]) for (let i = text.indexOf(falle); i >= 0; i = text.indexOf(falle, i + 1)) punkte += 40;
  }
  let dunkel = 0;
  f.forEach((reihe, z) =>
    reihe.forEach((d, s) => {
      if (d) dunkel++;
      if (z && s && d === reihe[s - 1] && d === f[z - 1]?.[s] && d === f[z - 1]?.[s - 1]) punkte += 3;
    }),
  );
  return punkte + 10 * Math.floor(Math.abs((dunkel * 20) / (n * n) - 10));
}

const bch = (wert: number, teiler: number, breite: number) => {
  let r = wert << breite;
  for (let i = 31 - Math.clz32(r); i >= breite; i = 31 - Math.clz32(r)) r ^= teiler << (i - breite);
  return (wert << breite) | r;
};

/** `null`: zu lang */
export function qrcode(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const fassung = BLOECKE.findIndex(([, d], i) => d.reduce((a, b) => a + b, 0) >= bytes.length + (i > 8 ? 3 : 2)) + 1;
  if (!fassung) return null;
  const n = 17 + 4 * fassung;
  const feld = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const fest = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const setzen = (z: number, s: number, dunkel: boolean) => {
    const [a, b] = [feld[z], fest[z]];
    if (!a || !b || s < 0 || s >= n) return;
    a[s] = dunkel;
    b[s] = true;
  };

  for (let i = 0; i < n; i++) {
    setzen(6, i, i % 2 === 0);
    setzen(i, 6, i % 2 === 0);
  }
  for (const [z, s] of [[3, 3], [3, n - 4], [n - 4, 3]] as const) {
    for (let y = -4; y <= 4; y++) {
      for (let x = -4; x <= 4; x++) {
        const weit = Math.max(Math.abs(x), Math.abs(y));
        setzen(z + y, s + x, weit !== 2 && weit !== 4);
      }
    }
  }
  const mitten = AUSRICHTUNG[fassung - 1] ?? [];
  const letzte = mitten.at(-1);
  for (const z of mitten) {
    for (const s of mitten) {
      if ((z === 6 && s === 6) || (z === 6 && s === letzte) || (z === letzte && s === 6)) continue;
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) setzen(z + y, s + x, Math.max(Math.abs(x), Math.abs(y)) !== 1);
    }
  }
  if (fassung >= 7) {
    const v = bch(fassung, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const [a, b] = [Math.floor(i / 3), n - 11 + (i % 3)];
      setzen(a, b, ((v >> i) & 1) === 1);
      setzen(b, a, ((v >> i) & 1) === 1);
    }
  }
  const angaben = (maske: number) => {
    // Fehlerstufe M hat die Kennung 00.
    const v = bch(maske, 0x537, 10) ^ 0x5412;
    const bit = (i: number) => ((v >> i) & 1) === 1;
    for (let i = 0; i < 6; i++) setzen(i, 8, bit(i));
    setzen(7, 8, bit(6));
    setzen(8, 8, bit(7));
    setzen(8, 7, bit(8));
    for (let i = 9; i < 15; i++) setzen(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) setzen(8, n - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) setzen(n - 15 + i, 8, bit(i));
    setzen(n - 8, 8, true);
  };
  angaben(0);

  const bits = bitfolge(bytes, fassung);
  let stelle = 0;
  const weg: [number, number][] = [];
  for (let rechts = n - 1; rechts > 0; rechts -= 2) {
    if (rechts === 6) rechts = 5;
    const hoch = ((rechts + 1) & 2) === 0;
    for (let i = 0; i < n; i++) {
      const z = hoch ? n - 1 - i : i;
      for (const s of [rechts, rechts - 1]) {
        if (fest[z]?.[s]) continue;
        weg.push([z, s]);
        const reihe = feld[z];
        if (reihe) reihe[s] = bits[stelle++] === 1;
      }
    }
  }

  let bestes: boolean[][] = feld;
  let wenigste = Infinity;
  MASKEN.forEach((maske, nr) => {
    const kippen = () => weg.forEach(([z, s]) => maske(z, s) && feld[z] && (feld[z][s] = !feld[z][s]));
    kippen();
    angaben(nr);
    const p = strafe(feld);
    if (p < wenigste) [wenigste, bestes] = [p, feld.map((r) => [...r])];
    kippen();
  });
  return bestes;
}

/** Alle dunklen Felder als ein Pfad, mit vier Feldern Rand ringsum */
export function qrpfad(code: boolean[][]): { pfad: string; breite: number } {
  const pfad = code.flatMap((reihe, z) => reihe.flatMap((dunkel, s) => (dunkel ? [`M${s + 4} ${z + 4}h1v1h-1z`] : []))).join("");
  return { pfad, breite: code.length + 8 };
}
