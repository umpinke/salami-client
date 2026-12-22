import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { useActiveSkinTexture } from "../../hooks/useActiveSkinTexture";
import type { CosmeticsViewerProps } from "../../lib/skin3d/CosmeticsViewer";
import { useCosmeticSnapshot, type CosmeticSnapshotRequest } from "../../lib/skin3d/cosmetic-snapshot";
import { BUDDY_PLACES, MINI_ME_PLACES, type BuddyPlace, type MiniMePlace } from "../../lib/skin3d/cosmetics";
import {
  cosmeticName,
  getBeltCatalog,
  getBuddyCatalog,
  getEmoteCatalog,
  getHatCatalog,
  type CatalogBelt,
  type CatalogBuddy,
  type CatalogEmote,
  type CatalogHat,
  type CosmeticsCatalog,
} from "../../services/salami-cosmetics-service";
import "../salami-capes/i18n";
import "../quests/i18n";
import { REWARDS_CHANGED, emoteLocked, getRewards, type Rewards } from "../../services/salami-quest-service";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { HangingItem, ShopRail, ShopRoom } from "../salami-capes/shop-style";
import { toast } from "react-hot-toast";
import { DeliLabel } from "../../themes/salami/SalamiStage";
import { errorText } from "../../utils/error-text";
import { NOTHING_WORN, getWorn, setWorn, type Worn } from "../../services/salami-worn-service";
import { CosmeticDetail } from "./CosmeticDetail";

/** Vorschaubilder werden doppelt so groß gerendert, wie sie auf der Karte stehen. */
const THUMB_PIXELS = 192;

/** Katalog laden; `null`, solange er unterwegs ist. Ohne Server kommt die Liste aus dem Launcher. */
function useCatalog<T>(load: () => Promise<CosmeticsCatalog<T>>): CosmeticsCatalog<T> | null {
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

/** Eintrag, den die große Vorschau zeigt: der unter der Maus, sonst der zuletzt angeklickte. */
function useShown<T>(items: T[] | undefined) {
  const [hovered, setHovered] = useState<T | null>(null);
  const [picked, setPicked] = useState<T | null>(null);
  const [detail, setDetail] = useState<T | null>(null);
  const shown = hovered ?? picked ?? items?.[0] ?? null;
  /** Klick auf eine Karte: links zeigen und die große Ansicht öffnen. */
  const open = (item: T) => {
    setPicked(item);
    setDetail(item);
  };
  return { shown, picked: picked ?? items?.[0] ?? null, setHovered, open, detail, closeDetail: () => setDetail(null) };
}

/**
 * Was der Spieler gerade trägt, und Ausrüsten. Das Spiel kann es auch ändern (Cosmetics-Menü),
 * deshalb wird neu gelesen, wenn der Launcher wieder nach vorn kommt.
 */
function useWorn() {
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

const equippedBadge = (label: string) => (
  <DeliLabel size="sm" tone="red">
    {label}
  </DeliLabel>
);

interface CardProps {
  label: string;
  /** Kleine Zeile unter dem Namen. */
  note?: string;
  /** Diese Karte ist für die große Vorschau angeklickt. */
  active: boolean;
  icon: string;
  snapshot: CosmeticSnapshotRequest | null;
  /** Der Spieler trägt es gerade. */
  equipped?: boolean;
  onHover: (inside: boolean) => void;
  onPick: () => void;
}

function Card({ label, note, active, icon, snapshot, equipped = false, onHover, onPick }: CardProps) {
  const { t } = useTranslation();
  const image = useCosmeticSnapshot(snapshot);
  return (
    <HangingItem
      shape="disc"
      label={label}
      note={note}
      active={active}
      worn={equipped}
      badge={equipped ? equippedBadge(t("salami.detail.equipped")) : undefined}
      onHover={onHover}
      onPick={onPick}
    >
      {image ? <img src={image} alt="" draggable={false} /> : <Icon icon={icon} />}
    </HangingItem>
  );
}

interface LayoutProps {
  viewer: Pick<CosmeticsViewerProps, "hat" | "belt" | "buddy" | "buddyPlace" | "emote" | "miniMe">;
  /** Name und Hinweise zum gezeigten Eintrag. */
  title: string;
  details?: ReactNode;
  subtitle: string;
  /** Steht zwischen dem Text und den Karten (die Plätze eines Buddys). */
  above?: ReactNode;
  /** Liste aus dem Launcher statt vom Server. */
  offline?: boolean;
  loading?: boolean;
  icon: string;
  children: ReactNode;
}

/** Links die Stangen mit der Ware, rechts die Figur mit dem gezeigten Cosmetic – wie auf der Cape-Seite. */
function Layout({ viewer, title, details, subtitle, above, offline = false, loading = false, icon, children }: LayoutProps) {
  const { t } = useTranslation();
  return (
    <ShopRoom viewer={viewer} title={title} details={details} icon={icon}>
      <p className="schnitt-shop-note">{subtitle}</p>
      {offline && (
        <p className="schnitt-shop-note schnitt-shop-note--offline">
          <Icon icon="solar:cloud-cross-bold" />
          {t("salami.cosmetics.offline")}
        </p>
      )}
      {!loading && above}
      {loading ? (
        <LoadingSpinner size="md" shadowDepth="none" message={t("salami.cosmetics.loading")} className="mt-10" />
      ) : (
        <ShopRail row={214}>{children}</ShopRail>
      )}
    </ShopRoom>
  );
}

const line = (text: string) => <p className="mt-2 text-xs leading-relaxed text-white/70">{text}</p>;

/** Skin für die Vorschaubilder; `null`, solange er lädt (sonst würde erst Steve gerendert, dann alles noch einmal). */
function useSnapshotSkin(): Pick<CosmeticSnapshotRequest, "textureUrl" | "variant" | "size"> | null {
  const skin = useActiveSkinTexture();
  if (skin.loading && !skin.textureUrl) return null;
  return { textureUrl: skin.textureUrl, variant: skin.variant, size: THUMB_PIXELS };
}

/**
 * Shop → Hüte: alle Hüte aus dem Hut-Katalog, an der eigenen Figur. Buddys stehen für ältere
 * Spielversionen auch noch als Schulter-Hut im Hut-Katalog – hier gehören sie in den Reiter Buddys.
 */
export function HatsSection() {
  const { t, i18n } = useTranslation();
  const catalog = useCatalog<CatalogHat>(getHatCatalog);
  const buddies = useCatalog<CatalogBuddy>(getBuddyCatalog);
  const hats = useMemo(() => {
    if (!catalog || !buddies) return undefined;
    const isBuddy = new Set(buddies.items.map((buddy) => buddy.id));
    return catalog.items.filter((hat) => !isBuddy.has(hat.id));
  }, [catalog, buddies]);
  const { shown, picked, setHovered, open, detail, closeDetail } = useShown(hats);
  const { worn, equip, busy } = useWorn();
  const skin = useSnapshotSkin();
  const name = (hat: CatalogHat) => cosmeticName(hat, i18n.language);
  return (
    <>
    <Layout
      viewer={{ hat: shown }}
      title={shown ? name(shown) : ""}
      details={
        shown && (
          <>
            {shown.anchor === "shoulder" && line(t("salami.cosmetics.hats.on_shoulder"))}
            {shown.glow && line(t("salami.cosmetics.hats.glows"))}
          </>
        )
      }
      subtitle={t("salami.cosmetics.hats.subtitle")}
      offline={catalog?.live === false}
      loading={!hats}
      icon="solar:crown-bold"
    >
      {hats?.map((hat) => (
        <Card
          key={hat.id}
          label={name(hat)}
          active={picked === hat}
          icon="solar:crown-bold"
          snapshot={skin && { ...skin, hat }}
          equipped={worn.hat === hat.id}
          onHover={(inside) => setHovered(inside ? hat : null)}
          onPick={() => open(hat)}
        />
      ))}
    </Layout>
    {detail && (
      <CosmeticDetail
        title={name(detail)}
        badge={worn.hat === detail.id && equippedBadge(t("salami.detail.equipped"))}
        viewer={{ hat: detail }}
        onClose={closeDetail}
        actions={[
          worn.hat === detail.id
            ? { label: t("salami.detail.unequip"), icon: "solar:close-circle-bold", busy, onClick: () => void equip({ hat: "" }, t("salami.detail.removed", { name: name(detail) })) }
            : { label: t("salami.detail.equip"), icon: "solar:check-circle-bold", primary: true, busy, onClick: () => void equip({ hat: detail.id }, t("salami.detail.done", { name: name(detail) })) },
          { label: t("salami.detail.close"), icon: "solar:arrow-left-bold", onClick: closeDetail },
        ]}
      >
        {detail.anchor === "shoulder" && line(t("salami.cosmetics.hats.on_shoulder"))}
        {detail.glow && line(t("salami.cosmetics.hats.glows"))}
        {line(t("salami.detail.live_hint"))}
      </CosmeticDetail>
    )}
    </>
  );
}

/** Shop → Gürtel: alle Gürtel aus dem Gürtel-Katalog, an der eigenen Figur. */
export function BeltsSection() {
  const { t, i18n } = useTranslation();
  const catalog = useCatalog<CatalogBelt>(getBeltCatalog);
  const { shown, picked, setHovered, open, detail, closeDetail } = useShown(catalog?.items);
  const { worn, equip, busy } = useWorn();
  const skin = useSnapshotSkin();
  const name = (belt: CatalogBelt) => cosmeticName(belt, i18n.language);
  return (
    <>
    <Layout
      viewer={{ belt: shown }}
      title={shown ? name(shown) : ""}
      details={shown?.glow && line(t("salami.cosmetics.hats.glows"))}
      subtitle={t("salami.cosmetics.belts.subtitle")}
      offline={catalog?.live === false}
      loading={!catalog}
      icon="solar:hanger-2-bold"
    >
      {catalog?.items.map((belt) => (
        <Card
          key={belt.id}
          label={name(belt)}
          active={picked === belt}
          icon="solar:hanger-2-bold"
          snapshot={skin && { ...skin, belt }}
          equipped={worn.belt === belt.id}
          onHover={(inside) => setHovered(inside ? belt : null)}
          onPick={() => open(belt)}
        />
      ))}
    </Layout>
    {detail && (
      <CosmeticDetail
        title={name(detail)}
        badge={worn.belt === detail.id && equippedBadge(t("salami.detail.equipped"))}
        viewer={{ belt: detail }}
        onClose={closeDetail}
        actions={[
          worn.belt === detail.id
            ? { label: t("salami.detail.unequip"), icon: "solar:close-circle-bold", busy, onClick: () => void equip({ belt: "" }, t("salami.detail.removed", { name: name(detail) })) }
            : { label: t("salami.detail.equip"), icon: "solar:check-circle-bold", primary: true, busy, onClick: () => void equip({ belt: detail.id }, t("salami.detail.done", { name: name(detail) })) },
          { label: t("salami.detail.close"), icon: "solar:arrow-left-bold", onClick: closeDetail },
        ]}
      >
        {line(t("salami.cosmetics.belts.with_others"))}
        {detail.glow && line(t("salami.cosmetics.hats.glows"))}
        {line(t("salami.detail.live_hint"))}
      </CosmeticDetail>
    )}
    </>
  );
}

/**
 * Shop → Buddys: alle Buddys aus dem Buddy-Katalog. Die Knöpfe über den Karten wählen, an welchem Platz
 * die Vorschau den Buddy zeigt – mitnehmen und den Platz festlegen kann man nur im Spiel.
 */
export function BuddiesSection() {
  const { t, i18n } = useTranslation();
  const catalog = useCatalog<CatalogBuddy>(getBuddyCatalog);
  const { shown, picked, setHovered, open, detail, closeDetail } = useShown(catalog?.items);
  const [place, setPlace] = useState<BuddyPlace>("shoulder");
  const { worn, equip, busy } = useWorn();
  // die Vorschau beginnt an dem Platz, an dem der Buddy im Spiel ist
  useEffect(() => {
    if (worn.buddy) setPlace(worn.place);
  }, [worn.buddy, worn.place]);
  const skin = useSnapshotSkin();
  const name = (buddy: CatalogBuddy) => cosmeticName(buddy, i18n.language);
  const places = (
    <div className="schnitt-switch schnitt-switch--wrap" role="group" aria-label={t("salami.cosmetics.buddies.places")}>
      {BUDDY_PLACES.map((item) => (
        <button key={item} type="button" aria-pressed={item === place} onClick={() => setPlace(item)}>
          {t(`salami.cosmetics.buddies.place.${item}`)}
        </button>
      ))}
    </div>
  );
  const wornHere = (buddy: CatalogBuddy) => worn.buddy === buddy.id && worn.place === place;
  return (
    <>
    <Layout
      viewer={{ buddy: shown, buddyPlace: place }}
      title={shown ? name(shown) : ""}
      details={
        shown && (
          <>
            {line(t(`salami.cosmetics.buddies.place.${place}_hint`))}
            {shown.glow && line(t("salami.cosmetics.hats.glows"))}
          </>
        )
      }
      subtitle={t("salami.cosmetics.buddies.subtitle")}
      above={places}
      offline={catalog?.live === false}
      loading={!catalog}
      icon="solar:cat-bold"
    >
      {catalog?.items.map((buddy) => (
        <Card
          key={buddy.id}
          label={name(buddy)}
          active={picked === buddy}
          icon="solar:cat-bold"
          snapshot={skin && { ...skin, buddy, buddyPlace: place }}
          equipped={worn.buddy === buddy.id}
          onHover={(inside) => setHovered(inside ? buddy : null)}
          onPick={() => open(buddy)}
        />
      ))}
    </Layout>
    {detail && (
      <CosmeticDetail
        title={name(detail)}
        badge={worn.buddy === detail.id && equippedBadge(t("salami.detail.equipped"))}
        viewer={{ buddy: detail, buddyPlace: place }}
        onClose={closeDetail}
        actions={[
          ...(wornHere(detail)
            ? []
            : [{ label: t("salami.detail.equip"), icon: "solar:check-circle-bold", primary: true, busy, onClick: () => void equip({ buddy: detail.id, place }, t("salami.detail.done", { name: name(detail) })) }]),
          ...(worn.buddy === detail.id
            ? [{ label: t("salami.detail.unequip"), icon: "solar:close-circle-bold", busy, onClick: () => void equip({ buddy: "" }, t("salami.detail.removed", { name: name(detail) })) }]
            : []),
          { label: t("salami.detail.close"), icon: "solar:arrow-left-bold", onClick: closeDetail },
        ]}
      >
        {line(t(`salami.cosmetics.buddies.place.${place}_hint`))}
        {places}
        {detail.glow && line(t("salami.cosmetics.hats.glows"))}
        {line(t("salami.detail.live_hint"))}
      </CosmeticDetail>
    )}
    </>
  );
}

/** Shop → Emotes: alle Emotes aus dem Emote-Katalog, die Figur spielt das gezeigte ab. */
export function EmotesSection() {
  const { t, i18n } = useTranslation();
  const catalog = useCatalog<CatalogEmote>(getEmoteCatalog);
  const { shown, picked, setHovered, open, detail, closeDetail } = useShown(catalog?.items);
  const skin = useSnapshotSkin();
  // Emotes aus Special Quests: Vorschau ja, im Spiel erst nach dem Abholen
  const [rewards, setRewards] = useState<Rewards | null>(null);
  useEffect(() => {
    const load = () => void getRewards().then(setRewards);
    load();
    window.addEventListener(REWARDS_CHANGED, load);
    return () => window.removeEventListener(REWARDS_CHANGED, load);
  }, []);
  const locked = (emote: CatalogEmote) => emoteLocked(rewards, emote.reward);
  const name = (emote: CatalogEmote) => cosmeticName(emote, i18n.language);
  const length = (emote: CatalogEmote) =>
    emote.loop
      ? t("salami.cosmetics.emotes.endless")
      : t("salami.cosmetics.emotes.seconds", {
          seconds: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(emote.duration),
        });
  return (
    <>
    <Layout
      viewer={{ emote: shown }}
      title={shown ? name(shown) : ""}
      details={
        shown && (
          <>
            {line(shown.loop ? t("salami.cosmetics.emotes.endless_hint") : length(shown))}
            {shown.thrown && line(t("salami.cosmetics.emotes.throws"))}
            {shown.costume && line(t("salami.cosmetics.emotes.transforms"))}
            {locked(shown) && line(t("salami.quests.locked_hint"))}
            <p className="mt-2 text-xs leading-relaxed text-white/70">
              {t("salami.cosmetics.emotes.command")}{" "}
              <code className="rounded bg-black/40 px-1.5 py-0.5 text-white/85">/salami emote {shown.id}</code>
            </p>
          </>
        )
      }
      subtitle={t("salami.cosmetics.emotes.subtitle")}
      offline={catalog?.live === false}
      loading={!catalog}
      icon="solar:hand-shake-bold"
    >
      {catalog?.items.map((emote) => (
        <Card
          key={emote.id}
          label={name(emote)}
          note={locked(emote) ? `🔒 ${t("salami.quests.locked")}` : length(emote)}
          active={picked === emote}
          icon="solar:hand-shake-bold"
          snapshot={skin && { ...skin, emote }}
          onHover={(inside) => setHovered(inside ? emote : null)}
          onPick={() => open(emote)}
        />
      ))}
    </Layout>
    {detail && (
      <CosmeticDetail
        title={name(detail)}
        badge={locked(detail) && equippedBadge(`🔒 ${t("salami.quests.locked")}`)}
        viewer={{ emote: detail }}
        onClose={closeDetail}
        actions={[{ label: t("salami.detail.close"), icon: "solar:arrow-left-bold", onClick: closeDetail }]}
      >
        {line(detail.loop ? t("salami.cosmetics.emotes.endless_hint") : length(detail))}
        {detail.thrown && line(t("salami.cosmetics.emotes.throws"))}
        {detail.costume && line(t("salami.cosmetics.emotes.transforms"))}
        {locked(detail) && line(t("salami.quests.locked_hint"))}
        {line(t("salami.detail.emote_hint"))}
        <p className="mt-2 text-xs leading-relaxed text-white/70">
          {t("salami.cosmetics.emotes.command")}{" "}
          <code className="rounded bg-black/40 px-1.5 py-0.5 text-white/85">/salami emote {detail.id}</code>
        </p>
      </CosmeticDetail>
    )}
    </>
  );
}

/** Shop → Mini Me: die vier Plätze, an denen das kleine Abbild sein kann. */
export function MiniMeSection() {
  const { t } = useTranslation();
  const { shown, picked, setHovered, open, detail, closeDetail } = useShown<MiniMePlace>([...MINI_ME_PLACES]);
  const skin = useSnapshotSkin();
  const place = shown ?? "shoulder";
  return (
    <>
    <Layout
      viewer={{ miniMe: place }}
      title={t(`salami.cosmetics.minime.place.${place}`)}
      details={line(t(`salami.cosmetics.minime.place.${place}_hint`))}
      subtitle={t("salami.cosmetics.minime.subtitle")}
      icon="solar:users-group-rounded-bold"
    >
      {MINI_ME_PLACES.map((item) => (
        <Card
          key={item}
          label={t(`salami.cosmetics.minime.place.${item}`)}
          active={picked === item}
          icon="solar:users-group-rounded-bold"
          snapshot={skin && { ...skin, miniMe: item }}
          onHover={(inside) => setHovered(inside ? item : null)}
          onPick={() => open(item)}
        />
      ))}
    </Layout>
    {detail && (
      <CosmeticDetail
        title={t(`salami.cosmetics.minime.place.${detail}`)}
        viewer={{ miniMe: detail }}
        onClose={closeDetail}
        actions={[{ label: t("salami.detail.close"), icon: "solar:arrow-left-bold", onClick: closeDetail }]}
      >
        {line(t(`salami.cosmetics.minime.place.${detail}_hint`))}
        {line(t("salami.detail.minime_hint"))}
      </CosmeticDetail>
    )}
    </>
  );
}
