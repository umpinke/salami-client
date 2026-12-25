import { Knopf } from "../bausteine/Knopf";
import { Zustand } from "../bausteine/Zustand";
import { useKonto } from "../speicher/konto";
import { fragen } from "../speicher/start";
import { useT } from "../sprache";

export const anmelden = (abgelaufen: boolean, name?: string) => fragen(abgelaufen ? { art: "anmelden", grund: "abgelaufen", name } : { art: "anmelden", grund: "wunsch" });

/** Statt einer Seite, die ein gültiges Konto braucht */
export function Kontohinweis({ lage, text }: { lage: "abgemeldet" | "abgelaufen"; text: string }) {
  const t = useT().gemein.konto;
  const name = useKonto()?.name ?? "Minecraft";
  const alt = lage === "abgelaufen";
  return (
    <Zustand
      titel={alt ? t.abgelaufen : t.abgemeldet}
      text={alt ? t.abgelaufenText(name) : text}
      knoepfe={
        <Knopf stufe="haupt" onClick={() => anmelden(alt, name)}>
          {alt ? t.neuAnmelden : t.anmelden}
        </Knopf>
      }
    />
  );
}
