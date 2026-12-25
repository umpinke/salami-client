/** „4:07“, ab einer Stunde „1:04:07“ */
export function gespraechsdauer(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const zwei = (n: number) => String(n).padStart(2, "0");
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return h ? `${h}:${zwei(m)}:${zwei(s % 60)}` : `${m}:${zwei(s % 60)}`;
}
