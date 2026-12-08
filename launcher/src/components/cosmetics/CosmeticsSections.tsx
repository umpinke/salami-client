import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { cn } from "../../lib/utils";
import { useActiveSkinTexture } from "../../hooks/useActiveSkinTexture";
import { useThemeStore } from "../../store/useThemeStore";
import { CosmeticsViewer, type CosmeticsViewerProps } from "../../lib/skin3d/CosmeticsViewer";
import { useCosmeticSnapshot, type CosmeticSnapshotRequest } from "../../lib/skin3d/cosmetic-snapshot";
import { BUDDY_PLACES, MINI_ME_PLACES, type BuddyPlace, type MiniMePlace } from "../../lib/skin3d/cosmetics";
import {
  cosmeticName,
  getBuddyCatalog,
  getEmoteCatalog,
  getHatCatalog,
  type CatalogBuddy,
  type CatalogEmote,
  type CatalogHat,
  type CosmeticsCatalog,
} from "../../services/salami-cosmetics-service";
import "../salami-capes/i18n";
import "../quests/i18n";
import { REWARDS_CHANGED, emoteLocked, getRewards, type Rewards } from "../../services/salami-quest-service";
import { KANTE_SOFT, SURFACE, kante } from "../ui/design-system";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { SHOP_CARD_CLASS, SHOP_WELL, ShopPreviewCard, shopCardStyle } from "../salami-capes/shop-style";
import { toast } from "react-hot-toast";
import { DeliLabel } from "../../themes/salami/SalamiStage";
import { errorText } from "../../utils/error-text";
import { NOTHING_WORN, getWorn, setWorn, type Worn } from "../../services/salami-worn-service";
import { CosmeticDetail } from "./CosmeticDetail";

/** Vorschaubilder werden doppelt so groß gerendert, wie sie auf der Karte stehen. */
const THUMB_PIXELS = 192;

/** Heller Fleck hinter der Figur: so heben sich auch schwarze Hüte vom dunklen Launcher ab. */
const SPOTLIGHT = {
  background: "radial-gradient(ellipse at 50% 35%, rgba(255,255,255,0.22), rgba(255,255,255,0.05) 90%), rgba(0,0,0,0.3)",
} as const;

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
  const accent = useThemeStore((s) => s.accentColor);
  const image = useCosmeticSnapshot(snapshot);
  return (
    <button
      type="button"
      onClick={onPick}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onFocus={() => onHover(true)}
      onBlur={() => onHover(false)}
      aria-pressed={active}
      className={cn("relative flex flex-col items-center gap-2 p-3 text-center focus:outline-none", SHOP_CARD_CLASS)}
      style={shopCardStyle(accent.value, active || equipped)}
    >
      {equipped && <span className="pointer-events-none absolute right-1.5 top-1.5 z-10">{equippedBadge(t("salami.detail.equipped"))}</span>}
      <div className="flex h-[104px] w-full items-center justify-center" style={{ borderRadius: SHOP_WELL.borderRadius, ...SPOTLIGHT }}>
        {image ? (
          <img src={image} alt="" className="h-24 w-24" draggable={false} />
        ) : (
          <Icon icon={icon} className="h-8 w-8 text-white/40" />
        )}
      </div>
      <span className="max-w-full truncate font-minecraft text-sm text-white">{label}</span>
      {note && <span className="-mt-1 max-w-full truncate text-xs text-white/50">{note}</span>}
    </button>
  );
}

interface LayoutProps {
  viewer: Pick<CosmeticsViewerProps, "hat" | "buddy" | "buddyPlace" | "emote" | "miniMe">;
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

/** Links die Figur mit dem gezeigten Cosmetic, rechts alle zur Auswahl – wie auf der Cape-Seite. */
function Layout({ viewer, title, details, subtitle, above, offline = false, loading = false, icon, children }: LayoutProps) {
  const { t } = useTranslation();
  const skin = useActiveSkinTexture();
  return (
    <div className="flex h-full gap-6 overflow-hidden p-6">
      <aside className="custom-scrollbar flex w-[280px] shrink-0 flex-col gap-3 overflow-y-auto">
        <ShopPreviewCard
          viewerStyle={SPOTLIGHT}
          viewer={
            <CosmeticsViewer
              textureUrl={skin.textureUrl}
              variant={skin.variant}
              className="h-full w-full"
              unsupportedFallback={
                <div className="flex h-full items-center justify-center text-white/40">
                  <Icon icon={icon} className="h-12 w-12" />
                </div>
              }
              {...viewer}
            />
          }
        >
          <div className="font-minecraft text-xl leading-tight text-white">{title}</div>
          {details}
          <p className="mt-2 text-xs leading-relaxed text-white/55">{t("salami.cosmetics.preview_hint")}</p>
        </ShopPreviewCard>
      </aside>

      <section className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
        <p className="text-sm text-white/70">{subtitle}</p>
        {offline && (
          <p
            className="mt-3 flex items-start gap-2 border px-3 py-2 text-xs leading-relaxed text-white/65"
            style={{ backgroundColor: SURFACE.base, borderColor: SURFACE.line, borderRadius: "var(--border-radius)" }}
          >
            <Icon icon="solar:cloud-cross-bold" className="mt-0.5 h-4 w-4 shrink-0" />
            {t("salami.cosmetics.offline")}
          </p>
        )}
        {!loading && above}
        {loading ? (
          <LoadingSpinner size="md" shadowDepth="none" message={t("salami.cosmetics.loading")} className="mt-10" />
        ) : (
          <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">{children}</div>
        )}
      </section>
    </div>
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

/**
 * Shop → Buddys: alle Buddys aus dem Buddy-Katalog. Die Knöpfe über den Karten wählen, an welchem Platz
 * die Vorschau den Buddy zeigt – mitnehmen und den Platz festlegen kann man nur im Spiel.
 */
export function BuddiesSection() {
  const { t, i18n } = useTranslation();
  const accent = useThemeStore((s) => s.accentColor);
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
    <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label={t("salami.cosmetics.buddies.places")}>
      {BUDDY_PLACES.map((item) => {
        const active = item === place;
        return (
          <button
            key={item}
            type="button"
            aria-pressed={active}
            onClick={() => setPlace(item)}
            className={cn(
              "h-8 px-3 font-minecraft text-xs transition-[filter,color] duration-150 focus:outline-none active:translate-y-px",
              active ? "text-white hover:brightness-110" : "text-white/75 hover:text-white",
            )}
            style={{
              backgroundColor: active ? accent.value : SURFACE.hover,
              boxShadow: active ? kante(accent.value, 2) : KANTE_SOFT,
            }}
          >
            {t(`salami.cosmetics.buddies.place.${item}`)}
          </button>
        );
      })}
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
