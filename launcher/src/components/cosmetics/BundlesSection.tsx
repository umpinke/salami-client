import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { cn } from "../../lib/utils";
import { errorText } from "../../utils/error-text";
import { useCosmeticSnapshot, type CosmeticSnapshotRequest } from "../../lib/skin3d/cosmetic-snapshot";
import type { CosmeticsViewerProps } from "../../lib/skin3d/CosmeticsViewer";
import { bundlePhase, type Bundle, type BundleItem } from "../../services/salami-bundle-service";
import {
  getBeltCatalog,
  getBuddyCatalog,
  getEmoteCatalog,
  getHatCatalog,
  type CatalogBelt,
  type CatalogBuddy,
  type CatalogEmote,
  type CatalogHat,
} from "../../services/salami-cosmetics-service";
import { REWARDS_CHANGED, claimQuest, enableQuests } from "../../services/salami-quest-service";
import type { Worn } from "../../services/salami-worn-service";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import { useQuestStore } from "../../store/quest-store";
import { useShopStore } from "../../store/shop-store";
import { EmptyState } from "../ui/EmptyState";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { ShopHeading, ShopRoom } from "../salami-capes/shop-style";
import { equippedBadge, line, useCatalog, useSnapshotSkin, useWorn } from "./CosmeticsSections";
import { hoursText, useBundleTexts, useLocks, useNow } from "./shop-texts";

/** So oft den Fortschritt neu holen, solange die Seite offen ist. */
const REFRESH_MS = 2 * 60_000;

type Dress = Pick<CosmeticsViewerProps, "hat" | "belt" | "buddy" | "buddyPlace" | "emote">;

/** Modelle aus den Katalogen, um Teile eines Bundles an der Figur zu zeigen. */
function useModels() {
  const hats = useCatalog<CatalogHat>(getHatCatalog)?.items;
  const belts = useCatalog<CatalogBelt>(getBeltCatalog)?.items;
  const buddies = useCatalog<CatalogBuddy>(getBuddyCatalog)?.items;
  const emotes = useCatalog<CatalogEmote>(getEmoteCatalog)?.items;
  return useMemo(() => {
    const dress = ({ type, id }: BundleItem): Dress => {
      const find = <T extends { id: string }>(items: T[] | undefined) => items?.find((item) => item.id === id);
      if (type === "hat") return { hat: find(hats) };
      if (type === "belt") return { belt: find(belts) };
      if (type === "buddy") return { buddy: find(buddies), buddyPlace: "shoulder" };
      return { emote: find(emotes) };
    };
    return { ready: Boolean(hats && belts && buddies && emotes), dress };
  }, [hats, belts, buddies, emotes]);
}

type Models = ReturnType<typeof useModels>;

/** Das ganze Set auf einmal: je Platz das Teil der letzten Etappe. */
const wholeSet = (bundle: Bundle, models: Models): Dress =>
  bundle.items.filter((item) => item.type !== "emote").reduce<Dress>((all, item) => ({ ...all, ...models.dress(item) }), {});

function Picture({ dress, icon }: { dress: Dress; icon: string }) {
  const skin = useSnapshotSkin();
  const filled = dress.hat || dress.belt || dress.buddy || dress.emote;
  const request = skin && filled ? ({ ...skin, ...dress } as CosmeticSnapshotRequest) : null;
  const image = useCosmeticSnapshot(request);
  return image ? <img src={image} alt="" draggable={false} /> : <Icon icon={icon} />;
}

/**
 * Wie weit die goldene Leiste gefüllt ist (0–1): Die Teile hängen in gleichen Abständen, egal wie viele Stunden
 * dazwischen liegen – jedes Stück der Leiste füllt sich deshalb für sich.
 */
function railFill(minutes: number, steps: BundleItem[]): number {
  let from = 0;
  for (let i = 0; i < steps.length; i++) {
    const to = steps[i].minutes;
    if (minutes < to) {
      const start = i === 0 ? 0 : (i - 0.5) / steps.length;
      const end = (i + 0.5) / steps.length;
      return start + ((minutes - from) / Math.max(1, to - from)) * (end - start);
    }
    from = to;
  }
  return 1;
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
  /** Welches Bundle groß zu sehen ist; ohne Wahl das laufende, sonst das nächste. */
  selected: string | null;
  onSelect: (id: string) => void;
}

/** Shop → Bundles: das laufende Set mit Restzeit und Etappen zum Abholen, darunter, was danach kommt. */
export function BundlesSection({ selected, onSelect }: BundlesSectionProps) {
  const { t, name, day, when } = useBundleTexts();
  const now = useNow();
  const { locked, ready: rewardsReady } = useLocks();
  const all = useShopStore((s) => s.bundles);
  const offline = useShopStore((s) => s.offline);
  const loadShop = useShopStore((s) => s.load);
  const models = useModels();
  const account = useMinecraftAuthStore((s) => s.activeAccount?.id);
  const board = useQuestStore((s) => s.board);
  const loadBoard = useQuestStore((s) => s.load);
  const setBoard = useQuestStore((s) => s.setBoard);
  const { worn, equip, busy: equipping } = useWorn();
  const [hovered, setHovered] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    void loadBoard();
    const timer = window.setInterval(() => void loadBoard(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [account, loadBoard]);

  if (!all || !rewardsReady || !models.ready) return <LoadingSpinner size="md" shadowDepth="none" message={t("salami.cosmetics.loading")} className="mt-10" />;
  const bundles = all.filter((bundle) => bundlePhase(bundle, now) !== "over");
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

  const shownId = hovered ?? picked;
  const shown = bundle.items.find((item) => item.quest === shownId) ?? null;
  const slot = shown && shown.type !== "emote" ? shown.type : null;
  const wears = (item: BundleItem) => item.type !== "emote" && worn[item.type] === item.id;

  const claim = async (item: BundleItem) => {
    setClaiming(item.quest);
    try {
      setBoard(await claimQuest(item.quest));
      window.dispatchEvent(new Event(REWARDS_CHANGED));
      setPicked(item.quest);
      setFresh(item.quest);
      toast.success(t("salami.bundles.claimed_toast", { name: name(item) }));
    } catch (error) {
      toast.error(errorText(error));
      void loadBoard();
    } finally {
      setClaiming(null);
    }
  };

  const stateText = (item: BundleItem) => {
    if (owns(item)) return t("salami.bundles.owned");
    if (phase === "claim") return t("salami.bundles.missed");
    if (minutes > 0 && item === next) return t("salami.bundles.step_progress", { done: hoursText(minutes), goal: hoursText(item.minutes) });
    return t("salami.bundles.step", { hours: hoursText(item.minutes) });
  };

  const status = () => {
    if (phase === "soon") return t("salami.bundles.status.soon", { date: day(bundle.startsAt) });
    if (owned === bundle.items.length) return t("salami.bundles.status.complete");
    if (bundle.items.some(claimable)) return t("salami.bundles.status.ready");
    if (phase === "claim") return t("salami.bundles.status.claim");
    return next ? t("salami.bundles.status.next", { left: hoursText(next.minutes - minutes), name: name(next) }) : "";
  };

  return (
    <ShopRoom
      viewer={shown ? models.dress(shown) : wholeSet(bundle, models)}
      title={shown ? name(shown) : t("salami.bundles.whole_set")}
      badge={shown && owns(shown) && wears(shown) && equippedBadge(t("salami.detail.equipped"))}
      icon="solar:gift-bold"
      details={
        <>
          {line(shown ? t(`salami.bundles.type.${shown.type}`) : t("salami.bundles.keep"))}
          {picked && (
            <div className="schnitt-bundle-actions">
              {shown && slot && owns(shown) && (
                <button
                  type="button"
                  className="schnitt-pill"
                  disabled={equipping}
                  onClick={() => {
                    const off = wears(shown);
                    const change: Partial<Worn> = { [slot]: off ? "" : shown.id };
                    if (slot === "buddy" && !off) change.place = "shoulder";
                    void equip(change, t(off ? "salami.detail.removed" : "salami.detail.done", { name: name(shown) }));
                  }}
                >
                  {t(wears(shown) ? "salami.detail.unequip" : "salami.detail.equip")}
                </button>
              )}
              <button type="button" className="schnitt-bundle-link" onClick={() => setPicked(null)}>
                {t("salami.bundles.show_set")}
              </button>
            </div>
          )}
        </>
      }
    >
      <article className="schnitt-bundle" style={{ "--bundle": bundle.colors[0], "--bundle-accent": bundle.colors[1] } as CSSProperties}>
        <header>
          <h2>{name(bundle)}</h2>
          <span className="schnitt-bundle-time" data-phase={phase}>
            <Icon icon="solar:clock-circle-bold" />
            {when(bundle, now)}
          </span>
          <p>{name({ id: "", names: bundle.texts })}</p>
        </header>

        <ol
          className="schnitt-bundle-steps"
          style={{ "--steps": bundle.items.length, "--fill": railFill(minutes, bundle.items) } as CSSProperties}
        >
          {bundle.items.map((item) => (
            <li
              key={item.quest}
              data-state={owns(item) ? "owned" : claimable(item) ? "ready" : "open"}
              className={cn(fresh === item.quest && "is-fresh")}
              onMouseEnter={() => setHovered(item.quest)}
              onMouseLeave={() => setHovered(null)}
            >
              <button type="button" className="schnitt-bundle-piece" aria-pressed={picked === item.quest} onClick={() => setPicked(item.quest)}>
                <span className="schnitt-bundle-disc">
                  <Picture dress={models.dress(item)} icon="solar:gift-bold" />
                </span>
                {owns(item) && <Icon icon="solar:check-circle-bold" className="schnitt-bundle-check" />}
                <span className="schnitt-bundle-name">{name(item)}</span>
              </button>
              {claimable(item) ? (
                <button type="button" className="schnitt-pill schnitt-bundle-claim" disabled={claiming !== null} onClick={() => void claim(item)}>
                  {t(claiming === item.quest ? "salami.quests.claiming" : "salami.quests.claim")}
                </button>
              ) : (
                <span className="schnitt-bundle-state">{stateText(item)}</span>
              )}
            </li>
          ))}
        </ol>

        {!account ? (
          <p className="schnitt-bundle-status">{t("salami.bundles.sign_in")}</p>
        ) : phase !== "claim" && board?.available && !board.enabled ? (
          <TurnOn syncOn={board.syncOn} />
        ) : (
          <p className="schnitt-bundle-status">{status()}</p>
        )}
      </article>

      {bundles.length > 1 && (
        <>
          <ShopHeading>{t("salami.bundles.more")}</ShopHeading>
          <div className="schnitt-bundle-more">
            {bundles
              .filter((entry) => entry !== bundle)
              .map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  style={{ "--bundle": entry.colors[0], "--bundle-accent": entry.colors[1] } as CSSProperties}
                  onClick={() => {
                    setPicked(null);
                    onSelect(entry.id);
                  }}
                >
                  <span className="schnitt-bundle-mini">
                    <Picture dress={{ ...wholeSet(entry, models), belt: undefined }} icon="solar:gift-bold" />
                  </span>
                  <span>
                    <b>{name(entry)}</b>
                    {when(entry, now)}
                  </span>
                </button>
              ))}
          </div>
        </>
      )}
    </ShopRoom>
  );
}
