const N = 1060;
const MID = N / 2;

/** Die Scheibe ist berechnet, aber immer dieselbe (fester Startwert). */
function buildSlice() {
  let state = 31;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const blob = (cx: number, cy: number, radius: number, count: number, rough: number) => {
    const points: [number, number][] = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * 6.283;
      const dist = radius * (1 - rough / 2 + rand() * rough);
      points.push([cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist]);
    }
    const mid = (a: [number, number], b: [number, number]) => `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`;
    let d = `M${mid(points[count - 1], points[0])}`;
    points.forEach((p, i) => {
      d += `Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${mid(p, points[(i + 1) % count])}`;
    });
    return `${d}Z`;
  };

  const rim = [505, 499, 478].map((radius) => blob(MID, MID, radius, 40, 0.012));
  const placed: [number, number, number][] = [];
  const fat: { d: string; light: boolean }[] = [];
  for (let i = 0; i < 900 && placed.length < 120; i++) {
    const angle = rand() * 6.283;
    const dist = Math.sqrt(rand()) * 440;
    const radius = 7 + Math.pow(rand(), 2.2) * 40;
    const x = MID + Math.cos(angle) * dist;
    const y = MID + Math.sin(angle) * dist;
    if (placed.some(([px, py, pr]) => Math.hypot(px - x, py - y) < pr + radius + 9)) continue;
    placed.push([x, y, radius]);
    const d = blob(x, y, radius, 7, 0.6);
    fat.push({ d, light: rand() < 0.3 });
  }
  const pepper: [number, number, number][] = [];
  for (let i = 0; i < 60; i++) {
    const angle = rand() * 6.283;
    const dist = Math.sqrt(rand()) * 440;
    const x = MID + Math.cos(angle) * dist;
    const y = MID + Math.sin(angle) * dist;
    if (placed.some(([px, py, pr]) => Math.hypot(px - x, py - y) < pr + 12)) continue;
    pepper.push([x, y, 4 + rand() * 4]);
  }
  return { rim, fat, pepper };
}

const SLICE = buildSlice();

/** Die große Salamischeibe der Startseite; `corner` = kleiner, oben rechts in der Ecke. Farben kommen aus `look.css` (`schnitt-s-*`). */
export function Slice({ corner = false }: { corner?: boolean }) {
  return (
    <svg className={corner ? "schnitt-slice schnitt-slice--corner" : "schnitt-slice"} viewBox={`0 0 ${N} ${N}`} aria-hidden="true">
      <defs>
        <radialGradient id="schnitt-meat" cx=".4" cy=".35" r=".75">
          <stop offset="0" className="schnitt-s-meat-in" />
          <stop offset="1" className="schnitt-s-meat-out" />
        </radialGradient>
      </defs>
      <path d={SLICE.rim[0]} className="schnitt-s-gold" />
      <path d={SLICE.rim[1]} className="schnitt-s-rind" />
      <path d={SLICE.rim[2]} fill="url(#schnitt-meat)" />
      {SLICE.fat.map((piece, i) => (
        <path key={i} d={piece.d} className={piece.light ? "schnitt-s-fat-2" : "schnitt-s-fat"} />
      ))}
      {SLICE.pepper.map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r} className="schnitt-s-pepper" />
      ))}
    </svg>
  );
}
