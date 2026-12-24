const MASS = 1060;
const MITTE = MASS / 2;
type Punkt = readonly [number, number];

/** Geschlossene weiche Linie durch die Mitten zwischen den Punkten. */
export function weicheForm(punkte: Punkt[]): string {
  const an = (i: number) => punkte[i % punkte.length] as Punkt;
  const mitte = (i: number) => {
    const [a, b] = [an(i), an(i + 1)];
    return `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`;
  };
  const boegen = punkte.map((p, i) => `Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${mitte(i)}`);
  return `M${mitte(punkte.length - 1)}${boegen.join("")}Z`;
}

/** Berechnet, aber immer dieselbe Scheibe (fester Startwert). */
function schneiden() {
  let stand = 31;
  const zufall = () => (stand = (stand * 16807) % 2147483647) / 2147483647;
  const klecks = (x: number, y: number, radius: number, ecken: number, rau: number) =>
    weicheForm(
      Array.from({ length: ecken }, (_, i) => {
        const winkel = (i / ecken) * 6.283;
        const weit = radius * (1 - rau / 2 + zufall() * rau);
        return [x + Math.cos(winkel) * weit, y + Math.sin(winkel) * weit] as const;
      }),
    );
  const ort = (): Punkt => {
    const winkel = zufall() * 6.283;
    const weit = Math.sqrt(zufall()) * 440;
    return [winkel, weit];
  };
  const rinde = klecks(MITTE, MITTE, 505, 40, 0.012);
  const fleisch = klecks(MITTE, MITTE, 478, 40, 0.012);
  const belegt: [number, number, number][] = [];
  const frei = (x: number, y: number, abstand: number) =>
    belegt.every(([bx, by, br]) => Math.hypot(bx - x, by - y) >= br + abstand);

  const fett: { form: string; hell: boolean }[] = [];
  for (let i = 0; i < 900 && belegt.length < 120; i++) {
    const [winkel, weit] = ort();
    const radius = 7 + Math.pow(zufall(), 2.2) * 40;
    const [x, y] = [MITTE + Math.cos(winkel) * weit, MITTE + Math.sin(winkel) * weit];
    if (!frei(x, y, radius + 9)) continue;
    belegt.push([x, y, radius]);
    fett.push({ form: klecks(x, y, radius, 7, 0.6), hell: zufall() < 0.3 });
  }
  const pfeffer: [number, number, number][] = [];
  for (let i = 0; i < 60; i++) {
    const [winkel, weit] = ort();
    const [x, y] = [MITTE + Math.cos(winkel) * weit, MITTE + Math.sin(winkel) * weit];
    if (frei(x, y, 12)) pfeffer.push([x, y, 4 + zufall() * 4]);
  }
  return { rinde, fleisch, fett, pfeffer };
}

const SCHEIBE = schneiden();

/** Die große Salamischeibe. Lage und Größe bestimmt die Fläche, auf der sie liegt. */
export function Scheibe({ className = "" }: { className?: string }) {
  return (
    <svg className={`scheibe ${className}`} viewBox={`0 0 ${MASS} ${MASS}`} aria-hidden="true">
      <defs>
        <radialGradient id="scheibe-fleisch" cx=".4" cy=".35" r=".75">
          <stop offset="0" className="s-innen" />
          <stop offset="1" className="s-aussen" />
        </radialGradient>
      </defs>
      <path d={SCHEIBE.rinde} className="s-rinde" />
      <path d={SCHEIBE.fleisch} fill="url(#scheibe-fleisch)" />
      {SCHEIBE.fett.map((f) => (
        <path key={f.form} d={f.form} className={f.hell ? "s-fett-hell" : "s-fett"} />
      ))}
      {SCHEIBE.pfeffer.map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} className="s-rinde" />
      ))}
    </svg>
  );
}
