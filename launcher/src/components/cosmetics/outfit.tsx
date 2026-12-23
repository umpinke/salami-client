import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import {
  cosmeticName,
  getBeltCatalog,
  getBuddyCatalog,
  getHatCatalog,
  getWingsCatalog,
  type CosmeticsCatalog,
} from "../../services/salami-cosmetics-service";
import { outfitOf, putOn, samePiece, wornChange, type Piece, type Wardrobe } from "../../services/salami-outfit";
import { getWorn, setWorn, type Worn } from "../../services/salami-worn-service";
import { errorText } from "../../utils/error-text";
import { useLocks } from "./shop-texts";
import "../salami-capes/i18n";

/** Katalog laden; `null`, solange er unterwegs ist. Ohne Server kommt die Liste aus dem Launcher. */
export function useCatalog<T>(load: () => Promise<CosmeticsCatalog<T>>): CosmeticsCatalog<T> | null {
  const [catalog, setCatalog] = useState<CosmeticsCatalog<T> | null>(null);
  useEffect(() => {
    let cancelled = false;
    load()
      // kann nur scheitern, wenn auch die Liste aus dem Launcher unlesbar ist
      .catch((error: unknown): CosmeticsCatalog<T> => {
        console.warn("[cosmetics] Katalog nicht lesbar:", error);
        return { items: [], live: false };
      })
      .then((loaded) => {
        if (!cancelled) setCatalog(loaded);
      });
    return () => {
      cancelled = true;
    };
  }, [load]);
  return catalog;
}

interface OutfitState {
  /** Alles, was sich tragen lässt; `null`, solange etwas davon lädt. */
  wardrobe: Wardrobe | null;
  /** Kataloge, die aus dem Launcher statt vom Server sind. */
  offline: Record<keyof Wardrobe, boolean>;
  /** Was der Spieler gerade trägt. */
  outfit: Piece[];
  busy: boolean;
  /** Legt ein Teil an und ersetzt nur, was denselben Platz braucht. `true`, wenn es geklappt hat. */
  wear: (piece: Piece) => Promise<boolean>;
  /** Legt genau dieses Teil ab. */
  takeOff: (piece: Piece) => Promise<boolean>;
  takeOffAll: () => Promise<boolean>;
}

const OutfitContext = createContext<OutfitState | null>(null);

export function useOutfit(): OutfitState {
  const state = useContext(OutfitContext);
  if (!state) throw new Error("useOutfit braucht einen OutfitProvider");
  return state;
}

/**
 * Was der Spieler trägt, für alle Bereiche des Shops. Das Spiel kann es auch ändern (Cosmetics-Menü), deshalb wird
 * neu gelesen, wenn der Launcher wieder nach vorn kommt, und vor jeder Änderung.
 */
export function OutfitProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const hats = useCatalog(getHatCatalog);
  const belts = useCatalog(getBeltCatalog);
  const wings = useCatalog(getWingsCatalog);
  const buddies = useCatalog(getBuddyCatalog);
  const { locked } = useLocks();
  const [worn, setWornState] = useState<Worn | null>(null);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);

  useEffect(() => {
    const load = () => void getWorn().then(setWornState);
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, []);

  const wardrobe = useMemo<Wardrobe | null>(
    () => (hats && belts && wings && buddies && worn ? { hats: hats.items, belts: belts.items, wings: wings.items, buddies: buddies.items } : null),
    [hats, belts, wings, buddies, worn !== null],
  );
  // was noch nicht verdient ist, zieht einem auch das Spiel nicht an
  const outfit = useMemo(() => (wardrobe && worn ? outfitOf(worn, wardrobe).filter((piece) => !locked(piece.item)) : []), [wardrobe, worn, locked]);

  // ohne Meldung: Haken, Liste und Figur zeigen es, und sie läge genau über dem Knopf fürs nächste Teil
  const change = async (next: (now: Worn) => Partial<Worn>): Promise<boolean> => {
    if (working.current) return false;
    working.current = true;
    setBusy(true);
    try {
      setWornState(await setWorn(next(await getWorn())));
      return true;
    } catch (error) {
      toast.error(t("salami.detail.error", { error: errorText(error) }));
      return false;
    } finally {
      working.current = false;
      setBusy(false);
    }
  };
  /** Ändert nur die Art von `piece`, der Rest bleibt, wie er ist. */
  const changePiece = (piece: Piece, next: (before: Piece[]) => Piece[]) =>
    change((now) => {
      const before = wardrobe ? outfitOf(now, wardrobe) : [];
      return wornChange(piece.type, now, before, next(before));
    });

  const state: OutfitState = {
    wardrobe,
    offline: { hats: hats?.live === false, belts: belts?.live === false, wings: wings?.live === false, buddies: buddies?.live === false },
    outfit,
    busy,
    wear: (piece) => changePiece(piece, (before) => putOn(before, piece)),
    takeOff: (piece) => changePiece(piece, (before) => before.filter((other) => !samePiece(other, piece))),
    takeOffAll: () => change(() => ({ hats: [], belts: [], wings: "", buddies: [] })),
  };
  return <OutfitContext.Provider value={state}>{children}</OutfitContext.Provider>;
}

/** Platz eines Teils in Worten; ein Hut kann mehrere ausfüllen („Kopf + Gesicht“). */
export function useSlotName() {
  const { t } = useTranslation();
  return (piece: Piece): string => {
    if (piece.type === "wings") return t("salami.cosmetics.tab.wings");
    const slots: string[] =
      piece.type === "buddy" ? [piece.place]
      : piece.type === "belt" ? [piece.item.slot]
      : piece.item.anchor === "shoulder" ? ["shoulder"]
      : [piece.item.slot, ...piece.item.covers];
    return slots.map((slot) => t(`salami.outfit.slot.${slot}`)).join(" + ");
  };
}

/** „Alles ablegen“ neben der Überschrift – nicht dort, wo eben noch „Ausrüsten“ war, sonst räumt ein Doppelklick alles ab. */
export function RemoveAll() {
  const { t } = useTranslation();
  const { outfit, takeOffAll, busy } = useOutfit();
  if (outfit.length === 0) return null;
  return (
    <button type="button" className="schnitt-outfit-clear" disabled={busy} onClick={() => void takeOffAll()}>
      {t("salami.outfit.remove_all")}
    </button>
  );
}

/** Alles, was der Spieler trägt, mit einem Kreuz zum Ablegen. */
export function OutfitList({ hint, onShow }: { hint?: string; onShow?: (piece: Piece) => (() => void) | undefined }) {
  const { t, i18n } = useTranslation();
  const { outfit, takeOff, busy } = useOutfit();
  const slotName = useSlotName();
  return (
    <>
      {outfit.length === 0 && <p>{t("salami.outfit.empty")}</p>}
      {hint && <p>{hint}</p>}
      {outfit.length > 0 && (
        <ul className="schnitt-outfit custom-scrollbar">
          {outfit.map((piece) => {
            const name = cosmeticName(piece.item, i18n.language);
            const show = onShow?.(piece);
            const remove = t("salami.outfit.remove", { name });
            return (
              <li key={`${piece.type}:${piece.item.id}`}>
                {show ? (
                  <button type="button" className="schnitt-outfit-name" onClick={show}>
                    {name}
                  </button>
                ) : (
                  <span className="schnitt-outfit-name">{name}</span>
                )}
                <span className="schnitt-outfit-slot">{slotName(piece)}</span>
                <button type="button" className="schnitt-outfit-remove" title={remove} aria-label={remove} disabled={busy} onClick={() => void takeOff(piece)}>
                  <Icon icon="mdi:close" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
