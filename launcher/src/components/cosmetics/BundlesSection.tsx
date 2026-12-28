import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { errorText } from "../../utils/error-text";
import { useCosmeticSnapshot, type CosmeticSnapshotRequest } from "../../lib/skin3d/cosmetic-snapshot";
import { bundleOrder, bundlePhase, type Bundle, type BundleItem } from "../../services/salami-bundle-service";
import { getGalleryCapeImage } from "../../services/salami-cape-service";
import { getEmoteCatalog, type CatalogEmote } from "../../services/salami-cosmetics-service";
import { placeFor, putOn, samePiece, type Piece } from "../../services/salami-outfit";
import { REWARDS_CHANGED, claimQuest, enableQuests } from "../../services/salami-quest-service";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import { useQuestStore } from "../../store/quest-store";
import { useShopStore } from "../../store/shop-store";
import { EmptyState } from "../ui/EmptyState";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { ShopCard, ShopHeading, ShopRoom, type ShopAction } from "../salami-capes/shop-style";
import { line, useSnapshotSkin } from "./CosmeticsSections";
import { useCatalog, useOutfit } from "./outfit";
import { hoursText, useBundleTexts, useLocks, useNow } from "./shop-texts";

/** So oft den Fortschritt neu holen, solange die Seite offen ist. */
const REFRESH_MS = 2 * 60_000;

/** Was von einem Bundle an der Figur zu sehen ist. */
type Dress = Pick<CosmeticSnapshotRequest, "pieces" | "emote">;

/** Modelle aus den Katalogen, um Teile eines Bundles an der Figur zu zeigen. */
function useModels() {
  const { wardrobe } = useOutfit();
  const emotes = useCatalog<CatalogEmote>(getEmoteCatalog)?.items;
  return useMemo(() => {
    /** Das Teil zum Tragen; `null` bei Emotes und bei allem, was nicht im Katalog steht. */
    const pieceOf = ({ type, id }: BundleItem): Piece | null => {
      const find = <T extends { id: string }>(items: T[] | undefined) => items?.find((item) => item.id === id);
      if (type === "emote" || type === "cape") return null;
      if (type === "hat") return wrap(find(wardrobe?.hats), (item) => ({ type, item }));
      if (type === "belt") return wrap(find(wardrobe?.belts), (item) => ({ type, item }));
      if (type === "wings") return wrap(find(wardrobe?.wings), (item) => ({ type, item }));
      return wrap(find(wardrobe?.buddies), (item) => ({ type, item, place: "shoulder" }));
    };
    const emoteOf = (item: BundleItem) => (item.type === "emote" ? emotes?.find((emote) => emote.id === item.id) : undefined);
    const dress = (item: BundleItem): Dress => {
      const piece = pieceOf(item);
      return { pieces: piece ? [piece] : [], emote: emoteOf(item) };
    };
    return { ready: Boolean(wardrobe && emotes), pieceOf, emoteOf, dress };
  }, [wardrobe, emotes]);
}

/** Bilder der Capes in den Bundles (Bild-ID → data-URL), vom Cape-Server geholt und zwischengespeichert. */
function useCapeImages(bundles: Bundle[] | null) {
  const [images, setImages] = useState<Record<string, string>>({});
  const ids = useMemo(() => [...new Set((bundles ?? []).flatMap((b) => b.items.flatMap((i) => (i.cape ? [i.cape] : []))))], [bundles]);
  useEffect(() => {
    let alive = true;
    for (const id of ids) {
      if (images[id]) continue;
      getGalleryCapeImage(id)
        .then((url) => alive && setImages((all) => ({ ...all, [id]: url })))
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);
  return images;
}

/** Außenseite eines Capes (64×32-Layout: Einheiten 1–11 × 1–17) als Bild für die Karte. */
function CapeFront({ image }: { image?: string }) {
  if (!image) return <Icon icon="solar:gift-bold" />;
  return (
    <span
      aria-hidden
      style={{
        display: "block", height: "88%", aspectRatio: "10 / 16", imageRendering: "pixelated",
        backgroundImage: `url(${image})`, backgroundSize: "640% 200%", backgroundPosition: "1.852% 6.25%",
        borderRadius: 4, boxShadow: "0 6px 16px rgba(0,0,0,.35)",
      }}
    />
  );
}

const wrap = <T,>(item: T | undefined, piece: (item: T) => Piece): Piece | null => (item ? piece(item) : null);

type Models = ReturnType<typeof useModels>;

/** Das ganze Set auf einmal: je Platz das Teil der letzten Etappe. */
const wholeSet = (bundle: Bundle, models: Models): Piece[] =>
  bundle.items.reduce<Piece[]>((all, item) => {
    const piece = models.pieceOf(item);
    return piece ? putOn(all, piece) : all;
  }, []);

function Picture({ dress, icon }: { dress: Dress; icon: string }) {
  const skin = useSnapshotSkin();
  const filled = dress.pieces?.length || dress.emote;
  const image = useCosmeticSnapshot(skin && filled ? { ...skin, ...dress } : null);
  return image ? <img src={image} alt="" draggable={false} /> : <Icon icon={icon} />;
}

/** Was fehlt, damit Spielzeit zählt: Konto, oder die Quests einschalten – vorher steht da, was gesendet wird. */
function TurnOn({ syncOn }: { syncOn: boolean }) {
  const { t } = useBundleTexts();
  const setBoard = useQuestStore((s) => s.setBoard);
  const [busy, setBusy] = useState(false);
  const enable = async () => {
    setBusy(true);
    try {
      setBoard(await enableQuests(true));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="schnitt-bundle-on">
      <h4>{t("salami.bundles.turn_on.title")}</h4>
      <ul>
        {["sent", "public", "off"].map((key) => (
          <li key={key}>{t(`salami.quests.intro.${key}`)}</li>
        ))}
      </ul>
      {syncOn ? (
        <button type="button" className="schnitt-pill schnitt-bundle-claim" disabled={busy} onClick={() => void enable()}>
          {t("salami.bundles.turn_on.button")}
        </button>
      ) : (
        <p>{t("salami.quests.intro.sync_off")}</p>
      )}
    </div>
  );
}

interface BundlesSectionProps {
  /** Welches Bundle groß zu sehen ist; ohne Wahl das laufende – ein zeitlich begrenztes vor denen, die es immer gibt. */
  selected: string | null;
  onSelect: (id: string) => void;
}

/** Shop → Bundles: das laufende Set mit Restzeit und Etappen zum Abholen, darunter die Dauer-Bundles und was danach kommt. */
export function BundlesSection({ selected, onSelect }: BundlesSectionProps) {
  const { t, name, day, when } = useBundleTexts();
  const now = useNow();
  const { locked, ready: rewardsReady } = useLocks();
  const all = useShopStore((s) => s.bundles);
  const offline = useShopStore((s) => s.offline);
  const loadShop = useShopStore((s) => s.load);
  const models = useModels();
  const capeImages = useCapeImages(all);
  const account = useMinecraftAuthStore((s) => s.activeAccount?.id);
  const board = useQuestStore((s) => s.board);
  const loadBoard = useQuestStore((s) => s.load);
  const setBoard = useQuestStore((s) => s.setBoard);
  const { outfit, wear, takeOff, busy: equipping } = useOutfit();
  const [picked, setPicked] = useState<string | null>(null);
  const [claiming, setClaiming] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    void loadBoard();
    const timer = window.setInterval(() => void loadBoard(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [account, loadBoard]);

  if (!all || !rewardsReady || !models.ready) return <LoadingSpinner size="md" shadowDepth="none" message={t("salami.cosmetics.loading")} className="mt-10" />;
  const bundles = bundleOrder(all, now).filter((bundle) => bundlePhase(bundle, now) !== "over");
  const phaseOf = (wanted: string) => bundles.find((bundle) => bundlePhase(bundle, now) === wanted);
  const bundle = bundles.find((entry) => entry.id === selected) ?? phaseOf("running") ?? bundles[0];
  if (!bundle) {
    return (
      <EmptyState
        icon={offline ? "solar:cloud-cross-bold" : "solar:gift-bold"}
        message={t(offline ? "salami.bundles.offline" : "salami.bundles.none")}
        action={offline ? <button type="button" className="schnitt-pill" onClick={() => void loadShop()}>{t("salami.quests.retry")}</button> : undefined}
      />
    );
  }

  const phase = bundlePhase(bundle, now);
  const quests = new Map(board?.state?.quests.map((quest) => [quest.id, quest]));
  const owns = (item: BundleItem) => !locked(item) || Boolean(quests.get(item.quest)?.claimed);
  const minutes = Math.max(0, ...bundle.items.map((item) => quests.get(item.quest)?.progress ?? 0));
  const claimable = (item: BundleItem) => !owns(item) && Boolean(quests.get(item.quest)?.done);
  const next = bundle.items.find((item) => !owns(item) && !claimable(item));
  const owned = bundle.items.filter(owns).length;
  const ready = bundle.items.filter(claimable).length;

  const shown = bundle.items.find((item) => item.quest === picked) ?? null;
  const model = shown && models.pieceOf(shown);
  const piece: Piece | null = model?.type === "buddy" ? { ...model, place: placeFor(outfit, model.item.id) } : model;
  const wears = (item: Piece | null) => item !== null && outfit.some((other) => samePiece(other, item));
  const shownCape = shown?.cape ? capeImages[shown.cape] : undefined;
  const viewer = shown
    ? shownCape
      ? { pieces: outfit, cape: shownCape, back: "cape" as const }
      : { pieces: piece ? putOn(outfit, piece) : outfit, focus: piece, emote: models.emoteOf(shown) }
    : { pieces: wholeSet(bundle, models) };

  const claim = async (item: BundleItem) => {
    setClaiming(item.quest);
    try {
      setBoard(await claimQuest(item.quest));
      window.dispatchEvent(new Event(REWARDS_CHANGED));
      setPicked(item.quest);
      toast.success(t("salami.bundles.claimed_toast", { name: name(item) }));
    } catch (error) {
      toast.error(errorText(error));
      void loadBoard();
    } finally {
      setClaiming(null);
    }
  };

  const stateText = (item: BundleItem) => {
    if (owns(item)) return t(wears(models.pieceOf(item)) ? "salami.outfit.worn" : "salami.bundles.owned");
    if (phase === "claim") return t("salami.bundles.missed");
    if (minutes > 0) return t("salami.bundles.step_progress", { done: hoursText(minutes), goal: hoursText(item.minutes) });
    return t("salami.bundles.step", { hours: hoursText(item.minutes) });
  };

  const status = () => {
    if (phase === "soon") return t("salami.bundles.status.soon", { date: day(bundle.startsAt) });
    if (owned === bundle.items.length) return t("salami.bundles.status.complete");
    if (ready) return t("salami.bundles.status.ready", { count: ready });
    if (phase === "claim") return t("salami.bundles.status.claim");
    return next ? t("salami.bundles.status.next", { left: hoursText(next.minutes - minutes), name: name(next) }) : "";
  };

  const actions: ShopAction[] = [];
  if (shown && claimable(shown)) {
    actions.push({
      label: t(claiming === shown.quest ? "salami.quests.claiming" : "salami.quests.claim"),
      primary: true, disabled: claiming !== null, onClick: () => void claim(shown),
    });
  } else if (shown && piece && owns(shown)) {
    const on = wears(piece);
    actions.push({
      label: t(on ? "salami.detail.unequip" : "salami.detail.equip"),
      primary: !on, disabled: equipping, onClick: () => void (on ? takeOff(piece) : wear(piece)),
    });
  }
  if (shown) actions.push({ label: t("salami.bundles.show_set"), onClick: () => setPicked(null) });

  const colors = (entry: Bundle) => ({ "--bundle": entry.colors[0], "--bundle-accent": entry.colors[1] }) as CSSProperties;

  return (
    <ShopRoom
      heading={name(bundle)}
      tools={
        <span className="schnitt-bundle-time">
          <Icon icon={bundle.always ? "solar:infinity-bold" : "solar:clock-circle-bold"} />
          {when(bundle, now)}
        </span>
      }
      viewer={viewer}
      title={shown ? name(shown) : t("salami.bundles.whole_set")}
      details={
        shown ? (
          line(t(`salami.bundles.type.${shown.type}`))
        ) : (
          <>
            {account && phase !== "soon" && line(t("salami.bundles.owned_count", { owned, total: bundle.items.length }))}
            {line(t("salami.bundles.keep"))}
          </>
        )
      }
      actions={actions}
      icon="solar:gift-bold"
    >
      {account && phase !== "claim" && board?.available && !board.enabled ? (
        <TurnOn syncOn={board.syncOn} />
      ) : (
        <p className="schnitt-bundle-status">{account ? status() : t("salami.bundles.sign_in")}</p>
      )}
      <div className="schnitt-shop-grid schnitt-shop-grid--steps" style={colors(bundle)}>
        {bundle.items.map((item) => (
          <ShopCard
            key={item.quest}
            label={name(item)}
            active={picked === item.quest}
            worn={owns(item) && wears(models.pieceOf(item))}
            owned={owns(item)}
            onPick={() => setPicked(item.quest)}
            extra={
              claimable(item) ? (
                <button type="button" className="schnitt-pill schnitt-bundle-claim" disabled={claiming !== null} onClick={() => void claim(item)}>
                  {t(claiming === item.quest ? "salami.quests.claiming" : "salami.quests.claim")}
                </button>
              ) : (
                <>
                  {!owns(item) && phase === "running" && (
                    <span className="schnitt-bundle-bar">
                      <span style={{ width: `${Math.min(100, (minutes / item.minutes) * 100)}%` }} />
                    </span>
                  )}
                  <span className="schnitt-ware-note">{stateText(item)}</span>
                </>
              )
            }
          >
            {item.type === "cape" ? <CapeFront image={item.cape && capeImages[item.cape]} /> : <Picture dress={models.dress(item)} icon="solar:gift-bold" />}
          </ShopCard>
        ))}
      </div>

      {bundles.length > 1 && (
        <>
          <ShopHeading>{t("salami.bundles.more")}</ShopHeading>
          <div className="schnitt-shop-grid schnitt-shop-grid--steps">
            {bundles
              .filter((entry) => entry !== bundle)
              .map((entry) => (
                <div key={entry.id} style={colors(entry)}>
                  <ShopCard
                    label={name(entry)}
                    note={when(entry, now)}
                    onPick={() => {
                      setPicked(null);
                      onSelect(entry.id);
                    }}
                  >
                    <Picture dress={{ pieces: wholeSet(entry, models).filter((item) => item.type === "hat" || item.type === "buddy") }} icon="solar:gift-bold" />
                  </ShopCard>
                </div>
              ))}
          </div>
        </>
      )}
    </ShopRoom>
  );
}
