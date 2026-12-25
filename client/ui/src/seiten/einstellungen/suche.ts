const glatt = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("ß", "ss");

/** Jedes Wort der Suche muss am Anfang eines Wortes stehen; für zusammengesetzte gibt es Stichwörter (`auch`). */
export function passt(suche: string, ...texte: (string | undefined)[]): boolean {
  const worte = glatt(texte.join(" ")).split(/[^\p{L}\p{N}]+/u);
  return glatt(suche)
    .split(/[^\p{L}\p{N}]+/u)
    .every((gesucht) => worte.some((w) => w.startsWith(gesucht)));
}
