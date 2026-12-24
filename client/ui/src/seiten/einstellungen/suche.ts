const glatt = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("ß", "ss");

/** Jedes Wort der Suche muss irgendwo vorkommen, auch mitten im Wort. */
export function passt(suche: string, ...texte: (string | undefined)[]): boolean {
  const heu = glatt(texte.join(" "));
  return glatt(suche)
    .split(/\s+/)
    .every((wort) => heu.includes(wort));
}
