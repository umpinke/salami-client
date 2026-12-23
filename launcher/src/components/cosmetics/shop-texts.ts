import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { bundlePhase, type Bundle } from "../../services/salami-bundle-service";
import { cosmeticName } from "../../services/salami-cosmetics-service";
import { rewardLocked } from "../../services/salami-quest-service";
import { bundleOf, useShopStore } from "../../store/shop-store";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import "../salami-capes/i18n";
import "../quests/i18n";

/** Minuten als „1:45“ (Stunden:Minuten), volle Stunden als „2“. */
export function hoursText(minutes: number): string {
  const m = Math.max(0, Math.floor(minutes));
  return m % 60 === 0 ? String(m / 60) : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

/** Die Uhrzeit, alle 30 s neu – für Restzeiten. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** Tage, Restzeiten und Namen der Bundles in der Sprache des Launchers. */
export function useBundleTexts() {
  const { t, i18n } = useTranslation();
  const name = (item: { id: string; names: Record<string, string> }) => cosmeticName(item, i18n.language);
  /** `at` ist der erste Augenblick des Tages (Beginn) oder danach (Ende, dann mit `last`). */
  const day = (at: number, last = false) =>
    new Date(last ? at - 1 : at).toLocaleDateString(i18n.language, { day: "numeric", month: "long", timeZone: "Europe/Berlin" });
  const left = (until: number, now: number) => {
    const minutes = Math.max(1, Math.ceil((until - now) / 60_000));
    if (minutes < 60) return t("salami.bundles.left.minutes", { count: minutes });
    const hours = Math.ceil(minutes / 60);
    return hours < 48 ? t("salami.bundles.left.hours", { count: hours }) : t("salami.bundles.left.days", { count: Math.ceil(hours / 24) });
  };
  const when = (bundle: Bundle, now: number) => {
    if (bundle.always) return t("salami.bundles.always");
    const phase = bundlePhase(bundle, now);
    if (phase === "soon") return t("salami.bundles.from", { date: day(bundle.startsAt) });
    if (phase === "running") return left(bundle.endsAt, now);
    return phase === "claim" ? t("salami.bundles.claim_until", { date: day(bundle.claimEndsAt, true) }) : t("salami.bundles.over");
  };
  return { t, name, day, left, when };
}

interface Rewarded {
  reward: string | null;
}

/** Was im Shop noch gesperrt ist, und woher man es bekommt. Lädt Bundles und Freischaltungen. */
export function useLocks() {
  const { t, name, day, left } = useBundleTexts();
  const now = useNow();
  const bundles = useShopStore((s) => s.bundles);
  const rewards = useShopStore((s) => s.rewards);
  const load = useShopStore((s) => s.load);
  const account = useMinecraftAuthStore((s) => s.activeAccount?.id);
  useEffect(() => void load(), [load, account]);

  const locked = useCallback((item: Rewarded) => rewardLocked(rewards, item.reward), [rewards]);
  /** Kurz, unter dem Namen: aus welchem Bundle es ist. */
  const note = (item: Rewarded) => {
    const from = bundleOf(bundles, item.reward);
    return from ? name(from.bundle) : item.reward === "xmas2026" ? t("salami.quests.locked") : t("salami.bundles.locked");
  };
  const hint = (item: Rewarded) => {
    const from = bundleOf(bundles, item.reward);
    if (!from) return item.reward === "xmas2026" ? t("salami.quests.locked_hint") : t("salami.bundles.locked_hint");
    const { bundle, item: step } = from;
    const values = {
      bundle: name(bundle), hours: hoursText(step.minutes), left: left(bundle.endsAt, now),
      from: day(bundle.startsAt), until: day(bundle.claimEndsAt, true),
    };
    return t(`salami.bundles.hint.${bundle.always ? "always" : bundlePhase(bundle, now)}`, values);
  };
  /** Bundle, zu dem ein Knopf führen kann (nicht, wenn es vorbei ist). */
  const bundleId = (item: Rewarded) => {
    const from = bundleOf(bundles, item.reward);
    return from && bundlePhase(from.bundle, now) !== "over" ? from.bundle.id : null;
  };
  return { ready: rewards !== null, locked, note, hint, bundleId };
}
