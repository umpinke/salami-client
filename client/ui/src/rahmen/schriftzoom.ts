/**
 * WebKit rechnet den Seitenzoom bei Schriftgrößen in vw, vh und cq doppelt ein: Bei 150 % wäre die Schrift 1,5-mal zu groß.
 * Gemessen statt nach dem Browser gefragt, damit es auch nach einer Korrektur dort stimmt.
 */
export function schriftzoomAusgleichen() {
  const probe = document.createElement("div");
  Object.assign(probe.style, { position: "fixed", visibility: "hidden", width: "50vw", fontSize: "50vw" });
  document.body.append(probe);
  const maß = getComputedStyle(probe);
  const faktor = parseFloat(maß.width) / parseFloat(maß.fontSize);
  probe.remove();
  document.documentElement.style.setProperty("--schrift-vw", Number.isFinite(faktor) && faktor > 0 ? faktor.toFixed(4) : "1");
}
