import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { useActiveSkinTexture } from "../../hooks/useActiveSkinTexture";
import { useCosmeticSnapshot, type CosmeticSnapshotRequest } from "../../lib/skin3d/cosmetic-snapshot";
import { BUDDY_PLACES, MINI_ME_PLACES, type BuddyPlace, type MiniMePlace } from "../../lib/skin3d/cosmetics";
import {
  cosmeticName,
  getBeltCatalog,
  getBuddyCatalog,
  getEmoteCatalog,
  getHatCatalog,
  getWingsCatalog,
  type CatalogBelt,
  type CatalogBuddy,
  type CatalogEmote,
  type CatalogHat,
  type CatalogWings,
  type CosmeticsCatalog,
} from "../../services/salami-cosmetics-service";
import "../salami-capes/i18n";
import "../quests/i18n";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { ShopCard, ShopGrid, ShopRoom, type ShopAction } from "../salami-capes/shop-style";
import { toast } from "react-hot-toast";
import { DeliLabel } from "../../themes/salami/SalamiStage";
import { errorText } from "../../utils/error-text";
import { NOTHING_WORN, getWorn, setWorn, type Worn } from "../../services/salami-worn-service";
import { useLocks } from "./shop-texts";

/** Vorschaubilder werden doppelt so groß gerendert, wie sie auf der Karte stehen. */
const THUMB_PIXELS = 192;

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

/** Der angeklickte Eintrag, am Anfang der erste. */
function usePicked<T>(items: T[] | undefined) {
  const [picked, setPicked] = useState<T | null>(null);
  return [picked && items?.includes(picked) ? picked : (items?.[0] ?? null), setPicked] as const;
}

/**
 * Was der Spieler gerade trägt, und Ausrüsten. Das Spiel kann es auch ändern (Cosmetics-Menü),
 * deshalb wird neu gelesen, wenn der Launcher wieder nach vorn kommt.
 */
export function useWorn() {
  const { t } = useTranslation();
  const [worn, setWornState] = useState<Worn>(NOTHING_WORN);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const load = () => void getWorn().then(setWornState);
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, []);
  const equip = async (change: Partial<Worn>, message: string) => {
    setBusy(true);
    try {
      setWornState(await setWorn(change));
      toast.success(message);
    } catch (error) {
      toast.error(t("salami.detail.error", { error: errorText(error) }));
    } finally {
      setBusy(false);
    }
  };
  return { worn, equip, busy };
}

export const equippedBadge = (label: string) => (
  <DeliLabel size="sm" tone="red">
    {label}
  </DeliLabel>
);

interface CardProps {
  label: string;
  /** Kleine Zeile unter dem Namen. */
  note?: string;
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

/**
 * Shop → Hüte: alle Hüte aus dem Hut-Katalog, an der eigenen Figur. Buddys stehen für ältere
 * Spielversionen auch noch als Schulter-Hut im Hut-Katalog – hier gehören sie in den Bereich Buddys.
 */
export function HatsSection({ onBundle }: SectionProps) {
  const { t, i18n } = useTranslation();
  const catalog = useCatalog<CatalogHat>(getHatCatalog);
  const buddies = useCatalog<CatalogBuddy>(getBuddyCatalog);
  const all = useMemo(() => {
    if (!catalog || !buddies) return undefined;
    const isBuddy = new Set(buddies.items.map((buddy) => buddy.id));
    return catalog.items.filter((hat) => !isBuddy.has(hat.id));
  }, [catalog, buddies]);
  const { items: hats, filter, locked, note, hint, lockedActions } = useOwned(all, onBundle);
  const [picked, pick] = usePicked(hats);
  const { worn, equip, busy } = useWorn();
  const skin = useSnapshotSkin();
  const name = (hat: CatalogHat) => cosmeticName(hat, i18n.language);
  const wears = (hat: CatalogHat) => worn.hat === hat.id && !locked(hat);
  const actions = (hat: CatalogHat): ShopAction[] =>
    locked(hat)
      ? lockedActions(hat)
      : wears(hat)
        ? [{ label: t("salami.detail.unequip"), disabled: busy, onClick: () => void equip({ hat: "" }, t("salami.detail.removed", { name: name(hat) })) }]
        : [{ label: t("salami.detail.equip"), primary: true, disabled: busy, onClick: () => void equip({ hat: hat.id }, t("salami.detail.done", { name: name(hat) })) }];
  return (
    <Layout
      heading={t("salami.cosmetics.tab.hats")}
      tools={filter}
      viewer={{ hat: picked }}
      title={picked ? name(picked) : ""}
      details={
        picked && (
          <>
            {locked(picked) && line(hint(picked))}
            {picked.anchor === "shoulder" && line(t("salami.cosmetics.hats.on_shoulder"))}
            {picked.glow && line(t("salami.cosmetics.hats.glows"))}
          </>
        )
      }
      actions={picked ? actions(picked) : []}
      offline={catalog?.live === false}
      loading={!hats}
      icon="solar:crown-bold"
    >
      {hats?.map((hat) => (
        <Card
          key={hat.id}
          label={name(hat)}
          note={note(hat)}
          active={picked === hat}
          icon="solar:crown-bold"
          snapshot={skin && { ...skin, hat }}
          worn={wears(hat)}
          locked={locked(hat)}
          onPick={() => pick(hat)}
        />
      ))}
    </Layout>
  );
}

interface BodySectionProps extends SectionProps {
  /** Platz, an dem es getragen wird. */
  slot: "belt" | "wings";
  load: () => Promise<CosmeticsCatalog<CatalogBelt | CatalogWings>>;
  heading: string;
  /** Wozu man es tragen kann. */
  withOthers: string;
  icon: string;
}

/** Bereich für Cosmetics, die fest am Oberkörper sitzen: Gürtel und Flügel, an der eigenen Figur. */
function BodySection({ slot, load, heading, withOthers, icon, onBundle }: BodySectionProps) {
  const { t, i18n } = useTranslation();
  const catalog = useCatalog(load);
  const { items, filter, locked, note, hint, lockedActions } = useOwned(catalog?.items, onBundle);
  const [picked, pick] = usePicked(items);
  const { worn, equip, busy } = useWorn();
  const skin = useSnapshotSkin();
  const name = (item: CatalogWings) => cosmeticName(item, i18n.language);
  const wears = (item: CatalogWings) => worn[slot] === item.id && !locked(item);
  const actions = (item: CatalogWings): ShopAction[] =>
    locked(item)
      ? lockedActions(item)
      : wears(item)
        ? [{ label: t("salami.detail.unequip"), disabled: busy, onClick: () => void equip({ [slot]: "" }, t("salami.detail.removed", { name: name(item) })) }]
        : [{ label: t("salami.detail.equip"), primary: true, disabled: busy, onClick: () => void equip({ [slot]: item.id }, t("salami.detail.done", { name: name(item) })) }];
  return (
    <Layout
      heading={heading}
      tools={filter}
      viewer={{ [slot]: picked }}
      title={picked ? name(picked) : ""}
      details={
        picked && (
          <>
            {line(locked(picked) ? hint(picked) : withOthers)}
            {picked.glow && line(t("salami.cosmetics.hats.glows"))}
          </>
        )
      }
      actions={picked ? actions(picked) : []}
      offline={catalog?.live === false}
      loading={!items}
      icon={icon}
    >
      {items?.map((item) => (
        <Card
          key={item.id}
          label={name(item)}
          note={note(item)}
          active={picked === item}
          icon={icon}
          snapshot={skin && { ...skin, [slot]: item }}
          worn={wears(item)}
          locked={locked(item)}
          onPick={() => pick(item)}
        />
      ))}
    </Layout>
  );
}

/** Shop → Körper: alles aus dem Gürtel-Katalog (Schwert, Schal, Tasche, Rucksack …). */
export function BeltsSection({ onBundle }: SectionProps) {
  const { t } = useTranslation();
  return (
    <BodySection
      slot="belt"
      load={getBeltCatalog}
      heading={t("salami.cosmetics.tab.belts")}
      withOthers={t("salami.cosmetics.belts.with_others")}
      icon="solar:t-shirt-bold"
      onBundle={onBundle}
    />
  );
}

/** Shop → Flügel: alle Flügel aus ihrem Katalog, die Figur zeigt den Rücken. */
export function WingsSection({ onBundle }: SectionProps) {
  const { t } = useTranslation();
  return (
    <BodySection
      slot="wings"
      load={getWingsCatalog}
      heading={t("salami.cosmetics.tab.wings")}
      withOthers={t("salami.cosmetics.wings.with_others")}
      icon="mdi:feather"
      onBundle={onBundle}
    />
  );
}

/** Shop → Buddys: alle Buddys aus dem Buddy-Katalog; unter dem Namen wählt man den Platz. */
export function BuddiesSection({ onBundle }: SectionProps) {
  const { t, i18n } = useTranslation();
  const catalog = useCatalog<CatalogBuddy>(getBuddyCatalog);
  const { items: buddies, filter, locked, note, hint, lockedActions } = useOwned(catalog?.items, onBundle);
  const [picked, pick] = usePicked(buddies);
  const [place, setPlace] = useState<BuddyPlace>("shoulder");
  const { worn, equip, busy } = useWorn();
  // die Vorschau beginnt an dem Platz, an dem der Buddy im Spiel ist
  useEffect(() => {
    if (worn.buddy) setPlace(worn.place);
  }, [worn.buddy, worn.place]);
  const skin = useSnapshotSkin();
  const name = (buddy: CatalogBuddy) => cosmeticName(buddy, i18n.language);
  const wears = (buddy: CatalogBuddy) => worn.buddy === buddy.id && !locked(buddy);
  const actions = (buddy: CatalogBuddy): ShopAction[] => {
    if (locked(buddy)) return lockedActions(buddy);
    const off = { label: t("salami.detail.unequip"), disabled: busy, onClick: () => void equip({ buddy: "" }, t("salami.detail.removed", { name: name(buddy) })) };
    const on = { label: t("salami.detail.equip"), primary: true, disabled: busy, onClick: () => void equip({ buddy: buddy.id, place }, t("salami.detail.done", { name: name(buddy) })) };
    // getragen, aber ein anderer Platz gewählt: beides anbieten
    return wears(buddy) ? (worn.place === place ? [off] : [on, off]) : [on];
  };
  return (
    <Layout
      heading={t("salami.cosmetics.tab.buddies")}
      tools={filter}
      viewer={{ buddy: picked, buddyPlace: place }}
      title={picked ? name(picked) : ""}
      details={
        picked && (
          <>
            {line(locked(picked) ? hint(picked) : t(`salami.cosmetics.buddies.place.${place}_hint`))}
            {picked.glow && line(t("salami.cosmetics.hats.glows"))}
          </>
        )
      }
      switcher={
        <div className="schnitt-switch schnitt-switch--wrap" role="group" aria-label={t("salami.cosmetics.buddies.places")}>
          {BUDDY_PLACES.map((item) => (
            <button key={item} type="button" aria-pressed={item === place} onClick={() => setPlace(item)}>
              {t(`salami.cosmetics.buddies.place.${item}`)}
            </button>
          ))}
        </div>
      }
      actions={picked ? actions(picked) : []}
      offline={catalog?.live === false}
      loading={!buddies}
      icon="solar:cat-bold"
    >
      {buddies?.map((buddy) => (
        <Card
          key={buddy.id}
          label={name(buddy)}
          note={note(buddy)}
          active={picked === buddy}
          icon="solar:cat-bold"
          snapshot={skin && { ...skin, buddy, buddyPlace: "shoulder" }}
          worn={wears(buddy)}
          locked={locked(buddy)}
          onPick={() => pick(buddy)}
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
      viewer={{ emote: picked }}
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
  const skin = useSnapshotSkin();
  return (
    <Layout
      heading={t("salami.cosmetics.tab.minime")}
      viewer={{ miniMe: place }}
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
