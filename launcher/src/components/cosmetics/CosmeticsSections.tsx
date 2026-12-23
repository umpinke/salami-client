import { useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { useActiveSkinTexture } from "../../hooks/useActiveSkinTexture";
import { useCosmeticSnapshot, type CosmeticSnapshotRequest } from "../../lib/skin3d/cosmetic-snapshot";
import { BUDDY_PLACES, MINI_ME_PLACES, type BuddyPlace, type MiniMePlace } from "../../lib/skin3d/cosmetics";
import { cosmeticName, getEmoteCatalog, type CatalogEmote, type CatalogHat } from "../../services/salami-cosmetics-service";
import { placeFor, putOn, replacedBy, samePiece, type Piece, type PieceType, type Wardrobe } from "../../services/salami-outfit";
import "../salami-capes/i18n";
import "../quests/i18n";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { ShopCard, ShopGrid, ShopRoom, type ShopAction } from "../salami-capes/shop-style";
import { OutfitList, RemoveAll, useCatalog, useOutfit, useSlotName } from "./outfit";
import { useLocks } from "./shop-texts";

/** Vorschaubilder werden doppelt so groß gerendert, wie sie auf der Karte stehen. */
const THUMB_PIXELS = 192;

/** Der angeklickte Eintrag, am Anfang der erste. */
function usePicked<T>(items: T[] | undefined) {
  const [picked, setPicked] = useState<T | null>(null);
  return [picked && items?.includes(picked) ? picked : (items?.[0] ?? null), setPicked] as const;
}

interface CardProps {
  label: string;
  /** Kleine Zeile unter dem Namen. */
  note?: string;
  slot?: string;
  active: boolean;
  icon: string;
  snapshot: CosmeticSnapshotRequest | null;
  /** Der Spieler trägt es gerade. */
  worn?: boolean;
  /** Noch nicht verdient. */
  locked?: boolean;
  onPick: () => void;
}

function Card({ icon, snapshot, ...card }: CardProps) {
  const image = useCosmeticSnapshot(snapshot);
  return <ShopCard {...card}>{image ? <img src={image} alt="" draggable={false} /> : <Icon icon={icon} />}</ShopCard>;
}

interface LayoutProps extends Omit<ComponentProps<typeof ShopRoom>, "children"> {
  /** Liste aus dem Launcher statt vom Server. */
  offline?: boolean;
  loading?: boolean;
  children: ReactNode;
}

function Layout({ offline = false, loading = false, children, ...room }: LayoutProps) {
  const { t } = useTranslation();
  return (
    <ShopRoom {...room}>
      {offline && (
        <p className="schnitt-shop-note schnitt-shop-note--offline">
          <Icon icon="solar:cloud-cross-bold" />
          {t("salami.cosmetics.offline")}
        </p>
      )}
      {loading ? <LoadingSpinner size="md" shadowDepth="none" message={t("salami.cosmetics.loading")} className="mt-10" /> : <ShopGrid>{children}</ShopGrid>}
    </ShopRoom>
  );
}

interface SectionProps {
  /** Zum Bundle springen, in dem es das gesperrte Teil gibt. */
  onBundle: (id: string) => void;
}

/**
 * Schalter „Alle / Meine“ oben rechts und die Reihenfolge: erst, was der Spieler tragen darf, dann das
 * noch Gesperrte. Ohne Gesperrtes gibt es keinen Schalter.
 */
function useOwned<T extends { reward: string | null }>(items: T[] | undefined, onBundle: SectionProps["onBundle"]) {
  const { t } = useTranslation();
  const locks = useLocks();
  const [mine, setMine] = useState(false);
  const { locked, ready } = locks;
  const sorted = useMemo(() => {
    // erst mit den Freischaltungen zeigen, sonst springen die Karten kurz darauf um
    if (!items || !ready) return undefined;
    const own = items.filter((item) => !locked(item));
    return mine ? own : [...own, ...items.filter(locked)];
  }, [items, locked, ready, mine]);
  const filter = items?.some(locked) && (
    <div className="schnitt-switch" role="group" aria-label={t("salami.bundles.filter.label")}>
      {[false, true].map((only) => (
        <button key={String(only)} type="button" aria-pressed={mine === only} onClick={() => setMine(only)}>
          {t(only ? "salami.bundles.filter.mine" : "salami.bundles.filter.all")}
        </button>
      ))}
    </div>
  );
  /** Statt „Ausrüsten“ beim gesperrten Teil: der Weg zu seinem Bundle. */
  const lockedActions = (item: T): ShopAction[] => {
    const bundle = locks.bundleId(item);
    return bundle ? [{ label: t("salami.bundles.go"), primary: true, onClick: () => onBundle(bundle) }] : [];
  };
  /** Zeile unter dem Namen: aus welchem Bundle, schon verdient oder ohnehin für alle. */
  const note = (item: T) => (locked(item) ? locks.note(item) : t(item.reward ? "salami.bundles.owned" : "salami.bundles.free"));
  return { ...locks, note, items: sorted, filter, lockedActions };
}

export const line = (text: string) => <p>{text}</p>;

/** Skin für die Vorschaubilder; `null`, solange er lädt (sonst würde erst Steve gerendert, dann alles noch einmal). */
export function useSnapshotSkin(): Pick<CosmeticSnapshotRequest, "textureUrl" | "variant" | "size"> | null {
  const skin = useActiveSkinTexture();
  if (skin.loading && !skin.textureUrl) return null;
  return { textureUrl: skin.textureUrl, variant: skin.variant, size: THUMB_PIXELS };
}

type WearItem = Piece["item"];

const WEAR: Record<PieceType, { list: keyof Wardrobe; icon: string }> = {
  hat: { list: "hats", icon: "solar:crown-bold" },
  belt: { list: "belts", icon: "solar:t-shirt-bold" },
  wings: { list: "wings", icon: "mdi:feather" },
  buddy: { list: "buddies", icon: "solar:cat-bold" },
};

/**
 * Shop → Hüte, Körper, Flügel, Buddys: alles aus einem Katalog, an der eigenen Figur. Ein Klick auf eine Karte zeigt
 * das Teil zusätzlich zu dem, was man trägt; ein Klick auf ein getragenes legt es ab. Ist nichts gewählt, steht
 * rechts, was man gerade trägt.
 */
export function WearSection({ type, onBundle }: SectionProps & { type: PieceType }) {
  const { t, i18n } = useTranslation();
  const { list, icon } = WEAR[type];
  const { wardrobe, offline, outfit, busy, wear, takeOff } = useOutfit();
  const all = useMemo<WearItem[] | undefined>(() => {
    if (type !== "hat") return wardrobe?.[list];
    // Buddys stehen für ältere Spielversionen auch noch als Schulter-Hut im Hut-Katalog
    const buddies = new Set(wardrobe?.buddies.map((buddy) => buddy.id));
    return wardrobe?.hats.filter((hat) => !buddies.has(hat.id));
  }, [type, list, wardrobe]);
  const { items, filter, locked, note, hint, lockedActions } = useOwned(all, onBundle);
  const [picked, setPicked] = useState<WearItem | null>(null);
  const [place, setPlace] = useState<BuddyPlace>("shoulder");
  const skin = useSnapshotSkin();
  const slotName = useSlotName();

  const name = (item: WearItem) => cosmeticName(item, i18n.language);
  const pieceOf = (item: WearItem, at = place) => ({ type, item, ...(type === "buddy" && { place: at }) }) as Piece;
  const wornAs = (item: WearItem) => outfit.find((piece) => samePiece(piece, pieceOf(item)));

  const shown = picked && items?.includes(picked) ? picked : null;
  const piece = useMemo(() => shown && pieceOf(shown), [shown, type, place]);
  const pieces = useMemo(() => (piece ? putOn(outfit, piece) : outfit), [outfit, piece]);
  const replaced = piece ? replacedBy(outfit, piece) : [];

  const pick = (item: WearItem) => {
    if (type === "buddy") setPlace(placeFor(outfit, item.id));
    setPicked(item);
  };
  const clickCard = (item: WearItem) => {
    const on = wornAs(item);
    if (on) {
      setPicked(null);
      void takeOff(on);
    } else if (shown === item) setPicked(null);
    else pick(item);
  };

  const actions = (): ShopAction[] => {
    if (!shown || !piece) return [];
    if (locked(shown)) return lockedActions(shown);
    const done = (ok: boolean) => ok && setPicked(null);
    const on = wornAs(shown);
    const off: ShopAction = { label: t("salami.detail.unequip"), disabled: busy, onClick: () => void takeOff(piece).then(done) };
    const wearIt: ShopAction = { label: t("salami.detail.equip"), primary: true, disabled: busy, onClick: () => void wear(piece).then(done) };
    if (!on) return [wearIt];
    // getragen, aber ein anderer Platz gewählt: beides anbieten
    return on.type === "buddy" && on.place !== place ? [{ ...wearIt, label: t("salami.outfit.move_here") }, off] : [off];
  };

  /** Klein im Bild der Karte: der Platz, bei Buddys nur, wo ein getragener gerade ist. */
  const cardSlot = (item: WearItem) => {
    if ("slot" in item && type !== "buddy") return t(`salami.outfit.slot.${item.slot}`);
    const on = wornAs(item);
    return on?.type === "buddy" ? slotName(on) : undefined;
  };

  return (
    <Layout
      heading={t(`salami.cosmetics.tab.${list}`)}
      tools={filter}
      viewer={{ pieces, focus: piece }}
      title={shown ? name(shown) : t("salami.outfit.title")}
      badge={shown ? undefined : <RemoveAll />}
      details={
        piece && shown ? (
          <>
            {locked(shown) && line(hint(shown))}
            {type === "buddy" ? !locked(shown) && line(t(`salami.cosmetics.buddies.place.${place}_hint`)) : type === "wings" ? line(t("salami.cosmetics.wings.with_others")) : line(t("salami.outfit.slot", { slot: slotName(piece) }))}
            {replaced.length > 0 && !locked(shown) && line(t("salami.outfit.replaces", { names: replaced.map((other) => name(other.item)).join(", ") }))}
            {type === "hat" && (shown as CatalogHat).anchor === "shoulder" && line(t("salami.cosmetics.hats.on_shoulder"))}
            {shown.glow && line(t("salami.cosmetics.hats.glows"))}
          </>
        ) : (
          <OutfitList
            hint={type === "wings" ? undefined : t(`salami.outfit.hint.${list}`)}
            onShow={(worn) => (worn.type === type && items?.includes(worn.item) ? () => pick(worn.item) : undefined)}
          />
        )
      }
      switcher={
        type === "buddy" && shown ? (
          <div className="schnitt-switch schnitt-switch--wrap" role="group" aria-label={t("salami.cosmetics.buddies.places")}>
            {BUDDY_PLACES.map((item) => (
              <button key={item} type="button" aria-pressed={item === place} onClick={() => setPlace(item)}>
                {t(`salami.cosmetics.buddies.place.${item}`)}
              </button>
            ))}
          </div>
        ) : undefined
      }
      actions={actions()}
      offline={offline[list]}
      loading={!items}
      icon={icon}
    >
      {items?.map((item) => (
        <Card
          key={item.id}
          label={name(item)}
          note={note(item)}
          slot={cardSlot(item)}
          active={shown === item}
          icon={icon}
          snapshot={skin && { ...skin, pieces: [pieceOf(item, "shoulder")] }}
          worn={Boolean(wornAs(item))}
          locked={locked(item)}
          onPick={() => clickCard(item)}
        />
      ))}
    </Layout>
  );
}

/** Shop → Emotes: alle Emotes aus dem Emote-Katalog, die Figur spielt das gewählte ab. */
export function EmotesSection({ onBundle }: SectionProps) {
  const { t, i18n } = useTranslation();
  const catalog = useCatalog<CatalogEmote>(getEmoteCatalog);
  // Emotes aus Special Quests und Bundles: Vorschau ja, im Spiel erst nach dem Abholen
  const { items: emotes, filter, locked, note, hint, lockedActions } = useOwned(catalog?.items, onBundle);
  const [picked, pick] = usePicked(emotes);
  const { outfit } = useOutfit();
  const skin = useSnapshotSkin();
  const name = (emote: CatalogEmote) => cosmeticName(emote, i18n.language);
  const length = (emote: CatalogEmote) =>
    emote.loop
      ? t("salami.cosmetics.emotes.endless")
      : t("salami.cosmetics.emotes.seconds", {
          seconds: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(emote.duration),
        });
  return (
    <Layout
      heading={t("salami.cosmetics.tab.emotes")}
      tools={filter}
      viewer={{ pieces: outfit, emote: picked }}
      title={picked ? name(picked) : ""}
      details={
        picked && (
          <>
            {line(locked(picked) ? hint(picked) : t("salami.detail.emote_hint"))}
            {picked.loop && line(t("salami.cosmetics.emotes.endless_hint"))}
            {picked.thrown && line(t("salami.cosmetics.emotes.throws"))}
            {picked.costume && line(t("salami.cosmetics.emotes.transforms"))}
            <p>
              {t("salami.cosmetics.emotes.command")} <code>/salami emote {picked.id}</code>
            </p>
          </>
        )
      }
      actions={picked && locked(picked) ? lockedActions(picked) : []}
      offline={catalog?.live === false}
      loading={!emotes}
      icon="solar:hand-shake-bold"
    >
      {emotes?.map((emote) => (
        <Card
          key={emote.id}
          label={name(emote)}
          note={locked(emote) ? note(emote) : length(emote)}
          active={picked === emote}
          icon="solar:hand-shake-bold"
          snapshot={skin && { ...skin, emote }}
          locked={locked(emote)}
          onPick={() => pick(emote)}
        />
      ))}
    </Layout>
  );
}

/** Shop → Mini Me: die vier Plätze, an denen das kleine Abbild sein kann. */
export function MiniMeSection() {
  const { t } = useTranslation();
  const [place, setPlace] = useState<MiniMePlace>(MINI_ME_PLACES[0]);
  const { outfit } = useOutfit();
  const skin = useSnapshotSkin();
  return (
    <Layout
      heading={t("salami.cosmetics.tab.minime")}
      viewer={{ pieces: outfit, miniMe: place }}
      title={t(`salami.cosmetics.minime.place.${place}`)}
      details={
        <>
          {line(t(`salami.cosmetics.minime.place.${place}_hint`))}
          {line(t("salami.detail.minime_hint"))}
        </>
      }
      icon="solar:users-group-rounded-bold"
    >
      {MINI_ME_PLACES.map((item) => (
        <Card
          key={item}
          label={t(`salami.cosmetics.minime.place.${item}`)}
          active={place === item}
          icon="solar:users-group-rounded-bold"
          snapshot={skin && { ...skin, miniMe: item }}
          onPick={() => setPlace(item)}
        />
      ))}
    </Layout>
  );
}
