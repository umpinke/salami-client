"use client";

// Special Quest auf der Startseite: kleines verschneites Abzeichen unten rechts, ein Klick öffnet
// das Fenster mit Fortschritt, Belohnungen und „Abholen“. Ohne gekoppeltes Handy fragt „Abholen“
// erst, ob die Spielzeit hochgeladen werden darf.
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/buttons/Button";
import { CapeFace } from "../salami-capes/CapeFace";
import { builtinCapeImage } from "../../services/salami-cape-service";
import {
  REWARDS_CHANGED,
  claimSpecialQuest,
  getSpecialQuests,
  type QuestOverview,
  type SpecialQuest,
} from "../../services/salami-quest-service";
import "./i18n";

/** So oft den Fortschritt neu holen, solange die Startseite offen ist. */
const REFRESH_MS = 5 * 60_000;

const NIGHT = "linear-gradient(170deg, #0b1533 0%, #18305e 55%, #2b4c80 100%)";
const CANDY = "repeating-linear-gradient(-45deg, #c8202a 0 8px, #f4f8ff 8px 16px)";
const RED = "#c8202a";
const GREEN = "#1f7a3a";
const GOLD = "#ffd84a";

const SNOW_CSS = `
@keyframes salami-snowfall { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(8px, 60px, 0); } }
.salami-snow { position: absolute; inset: 0; overflow: hidden; pointer-events: none; border-radius: inherit; }
.salami-snow i { position: absolute; inset: -60px 0 0 0;
  background-image: radial-gradient(circle, #fff 1.2px, transparent 1.6px), radial-gradient(circle, rgba(255,255,255,.8) 1px, transparent 1.4px);
  background-size: 46px 46px, 31px 31px; background-position: 0 0, 15px 20px; opacity: .55; animation: salami-snowfall 9s linear infinite; }
.salami-snow i:nth-child(2) { background-size: 67px 67px, 53px 53px; background-position: 20px 10px, 40px 33px; opacity: .4; animation-duration: 14s; }
.salami-snow i:nth-child(3) { background-image: radial-gradient(circle, #fff 1.8px, transparent 2.3px); background-size: 89px 89px; background-position: 50px 0; opacity: .7; animation-duration: 6.5s; }
@keyframes salami-quest-glow { 50% { box-shadow: 0 0 0 2px ${GOLD}, 0 0 26px rgba(255, 216, 74, .55); } }
@media (prefers-reduced-motion: reduce) { .salami-snow i, .salami-quest-ready { animation: none !important; } }
`;

function Snow() {
  return (
    <>
      <style>{SNOW_CSS}</style>
      <div className="salami-snow" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
    </>
  );
}

/** Minuten als „3:25“ (Stunden:Minuten). */
function hoursText(minutes: number): string {
  const m = Math.max(0, Math.floor(minutes));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

function useQuestTexts() {
  const { t, i18n } = useTranslation();
  const title = (q: SpecialQuest) => t(`salami.quests.${q.id}.title`, { defaultValue: t("salami.quests.special") });
  const when = (q: SpecialQuest) => {
    const now = Date.now();
    if (q.claimed) return t("salami.quests.claimed");
    const end = new Date(q.endsAt).getTime();
    if (now < end) {
      const hours = Math.max(1, Math.ceil((end - now) / 3_600_000));
      return hours < 48 ? t("salami.quests.hours_left", { count: hours }) : t("salami.quests.days_left", { count: Math.ceil(hours / 24) });
    }
    if (q.done) {
      const last = new Date(new Date(q.claimUntil).getTime() - 1);
      return t("salami.quests.claim_until", { date: last.toLocaleDateString(i18n.language, { day: "numeric", month: "long" }) });
    }
    return t("salami.quests.over");
  };
  return { t, title, when };
}

function ProgressBar({ quest, height = 10 }: { quest: SpecialQuest; height?: number }) {
  const pct = Math.min(100, Math.round((quest.progress / quest.goal) * 100));
  return (
    <div
      className="w-full overflow-hidden rounded-full"
      style={{ height, background: "rgba(5, 10, 30, 0.55)", border: "1px solid rgba(190, 215, 255, 0.3)" }}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(pct, 3)}%`, background: quest.claimed ? GREEN : CANDY }} />
    </div>
  );
}

/** Abzeichen auf der Startseite; unsichtbar ohne laufende Special Quest. */
export function SpecialQuestBadge({ className, style }: { className?: string; style?: CSSProperties }) {
  const { t, title, when } = useQuestTexts();
  const [overview, setOverview] = useState<QuestOverview | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    getSpecialQuests()
      .then(setOverview)
      .catch((error) => console.warn("[quests] nicht geladen:", error));
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const quest = overview?.quests[0];
  if (!quest) return null;
  const ready = quest.done && !quest.claimed;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`relative flex w-[260px] items-center gap-3 overflow-hidden rounded-lg px-3 py-2.5 text-left text-white outline-none transition-transform duration-150 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-white/60 ${ready ? "salami-quest-ready" : ""} ${className ?? ""}`}
        style={{
          background: NIGHT,
          border: `1px solid ${ready ? GOLD : "rgba(190, 215, 255, 0.35)"}`,
          borderBottom: `3px solid ${RED}`,
          boxShadow: "0 6px 22px rgba(10, 20, 50, 0.45)",
          animation: ready ? "salami-quest-glow 1.6s ease-in-out infinite" : undefined,
          ...style,
        }}
      >
        <Snow />
        <CapeFace src={builtinCapeImage("winter")} width={34} className="relative flex-shrink-0 rounded-sm" />
        <span className="relative flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate font-minecraft text-base leading-none">{title(quest)}</span>
            {ready && (
              <span className="rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: RED }}>
                {t("salami.quests.ready")}
              </span>
            )}
          </span>
          <ProgressBar quest={quest} height={7} />
          <span className="text-xs text-white/75">
            {quest.claimed
              ? t("salami.quests.claimed")
              : `${t("salami.quests.progress", { done: hoursText(quest.progress), goal: quest.goal / 60 })} · ${when(quest)}`}
          </span>
        </span>
      </button>
      {open && overview && (
        <SpecialQuestModal
          overview={overview}
          quest={quest}
          onChange={setOverview}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function SpecialQuestModal({
  overview,
  quest,
  onChange,
  onClose,
}: {
  overview: QuestOverview;
  quest: SpecialQuest;
  onChange: (overview: QuestOverview) => void;
  onClose: () => void;
}) {
  const { t, title, when } = useQuestTexts();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = Date.now() < new Date(quest.endsAt).getTime();
  const ready = quest.done && !quest.claimed;

  const claim = async (upload: boolean) => {
    setBusy(true);
    try {
      const next = await claimSpecialQuest(quest.id, upload);
      onChange(next);
      setAsking(false);
      window.dispatchEvent(new Event(REWARDS_CHANGED));
      toast.success(t("salami.quests.done_toast"));
    } catch (error) {
      toast.error(String(error));
    } finally {
      setBusy(false);
    }
  };

  const note = quest.claimed
    ? t("salami.quests.claimed_text")
    : !running && !quest.done
      ? t("salami.quests.missed_text")
      : !overview.paired && !overview.fromServer
        ? t("salami.quests.local_text")
        : t("salami.quests.running_text");

  return (
    <Modal title={title(quest)} titleIcon={<Icon icon="solar:snowflake-bold" className="h-6 w-6" />} onClose={onClose} width="lg">
      <div className="relative overflow-hidden rounded-lg p-5 text-white" style={{ background: NIGHT, border: "1px solid rgba(190, 215, 255, 0.35)", borderBottom: `3px solid ${RED}` }}>
        <Snow />
        <div className="relative flex gap-6">
          <div className="flex-shrink-0 self-start rounded-md p-1" style={{ background: "#0b1533", boxShadow: "0 0 0 2px rgba(232, 242, 255, 0.7), 0 6px 18px rgba(0, 0, 0, 0.45)" }}>
            <CapeFace src={builtinCapeImage("winter")} width={120} />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full px-3 py-1 text-sm font-semibold" style={{ background: quest.claimed ? GREEN : RED }}>
                {when(quest)}
              </span>
            </div>
            <p className="text-base leading-relaxed text-white/85">{t(`salami.quests.${quest.id}.desc`)}</p>
            <ProgressBar quest={quest} height={12} />
            <p className="font-minecraft text-lg">{t("salami.quests.progress", { done: hoursText(quest.progress), goal: quest.goal / 60 })}</p>
            <div>
              <p className="mb-1.5 text-xs uppercase tracking-wide text-white/60">{t("salami.quests.rewards")}</p>
              <div className="flex flex-wrap gap-2">
                {quest.reward.cosmetics.map((c) => (
                  <span
                    key={`${c.type}:${c.id}`}
                    className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-semibold"
                    style={{ background: "rgba(31, 122, 58, 0.35)", border: "1px solid rgba(120, 220, 150, 0.55)", color: "#d7ffe2" }}
                  >
                    <Icon icon={c.type === "emote" ? "solar:signpost-2-bold" : "solar:bookmark-bold"} className="h-4 w-4" />
                    {t(`salami.quests.cosmetic.${c.type}.${c.id}`, { defaultValue: c.id })}
                  </span>
                ))}
                <span
                  className="inline-flex items-center rounded-md px-2.5 py-1 text-sm font-semibold"
                  style={{ background: "rgba(245, 158, 11, 0.2)", border: "1px solid rgba(255, 216, 74, 0.55)", color: "#ffe7a3" }}
                >
                  {t("salami.quests.points", { points: quest.reward.points })}
                </span>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-white/75">{note}</p>
            {ready && !asking && (
              <div>
                <Button size="md" disabled={busy} onClick={() => (overview.needsUpload ? setAsking(true) : void claim(false))}>
                  <Icon icon="solar:gift-bold" className="mr-2 h-5 w-5" />
                  {busy ? t("salami.quests.claiming") : t("salami.quests.claim")}
                </Button>
              </div>
            )}
            {ready && asking && (
              <div className="rounded-md p-3" style={{ background: "rgba(5, 10, 30, 0.6)", border: "1px solid rgba(190, 215, 255, 0.35)" }}>
                <p className="font-minecraft text-base">{t("salami.quests.upload_title")}</p>
                <p className="mt-1 text-sm leading-relaxed text-white/80">{t("salami.quests.upload_text")}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" disabled={busy} onClick={() => void claim(true)}>
                    {busy ? t("salami.quests.claiming") : t("salami.quests.upload_confirm")}
                  </Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
                    {t("salami.quests.cancel")}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
