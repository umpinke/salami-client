import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { useConfirmDialog } from "../../hooks/useConfirmDialog";
import { useGlobalModal } from "../../hooks/useGlobalModal";
import {
  REWARDS_CHANGED,
  claimQuest,
  enableQuests,
  type Quest,
  type QuestState,
} from "../../services/salami-quest-service";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import { useQuestStore } from "../../store/quest-store";
import { useThemeStore } from "../../store/useThemeStore";
import { PairPhoneModal } from "../salami-app/PairPhoneModal";
import { SalamiAppService, errorText } from "../salami-app/salami-app-service";
import { Button } from "../ui/buttons/Button";
import { EmptyState } from "../ui/EmptyState";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { SURFACE, hexAlpha, kopfband } from "../ui/design-system";
import "./i18n";

const REFRESH_MS = 2 * 60_000;
const PAIR_MODAL = "salami-quests-pair";
const CARD = { backgroundColor: SURFACE.base, borderColor: SURFACE.line, borderRadius: "var(--border-radius)" };

/** Literale, damit das Icon-Bundle sie findet. */
function questIcon(id: string): string {
  if (id.startsWith("x-")) return "solar:snowflake-bold";
  if (id.includes("shot")) return "solar:camera-bold";
  if (id.includes("clip")) return "solar:videocamera-record-bold";
  if (id.includes("cape")) return "solar:bookmark-bold";
  if (id.includes("days")) return "solar:calendar-bold";
  if (id.includes("streak")) return "solar:fire-bold";
  return "solar:clock-circle-bold";
}

const needsPhone = (quest: Quest) => /shot|clip/.test(quest.id);

/** Reiter „Quests“: dieselben Quests, Punkte und Stufen wie in der Salami-App. */
export function QuestsTab() {
  const { t } = useTranslation();
  const account = useMinecraftAuthStore((s) => s.activeAccount);
  const board = useQuestStore((s) => s.board);
  const error = useQuestStore((s) => s.error);
  const load = useQuestStore((s) => s.load);

  const accountId = account?.id;
  useEffect(() => {
    if (!accountId) return;
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [accountId, load]);

  if (!account) return <EmptyState icon="solar:user-cross-bold" message={t("salami.quests.sign_in")} />;
  if (!board) {
    if (!error) {
      return (
        <div className="flex h-full items-center justify-center">
          <LoadingSpinner />
        </div>
      );
    }
    return (
      <EmptyState
        icon="solar:cloud-cross-bold"
        message={t("salami.quests.load_error")}
        description={error}
        smallDescription
        action={<Button onClick={() => void load()}>{t("salami.quests.retry")}</Button>}
      />
    );
  }
  if (!board.available) return <EmptyState icon="solar:cup-star-bold" message={t("salami.quests.unavailable")} />;
  if (!board.enabled || !board.state) return <Intro syncOn={board.syncOn} />;
  return <Board state={board.state} paired={board.paired} />;
}

/** Erster Besuch ohne Handy: erklären, was gesendet wird und wer es sieht – erst dann einschalten. */
function Intro({ syncOn }: { syncOn: boolean }) {
  const { t } = useTranslation();
  const accent = useThemeStore((s) => s.accentColor.value);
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
    <div className="custom-scrollbar flex h-full items-center justify-center overflow-y-auto px-8 py-6">
      <div className="w-full max-w-xl overflow-hidden border" style={CARD}>
        <div className="salami-fat-spots flex h-20 items-end px-7 pb-3" style={kopfband(accent)}>
          <h1 className="font-minecraft text-4xl normal-case leading-none tracking-normal text-white">{t("salami.quests.intro.title")}</h1>
        </div>
        <div className="px-7 pb-7 pt-5">
          <p className="text-sm leading-relaxed text-white/75">{t("salami.quests.intro.text")}</p>
          <ul className="mt-5 space-y-2.5">
            {["sent", "public", "off"].map((key) => (
              <li key={key} className="flex items-start gap-2.5 text-xs leading-relaxed text-white/60">
                <Icon icon="solar:shield-check-bold" className="mt-0.5 h-4 w-4 shrink-0" style={{ color: accent }} />
                {t(`salami.quests.intro.${key}`)}
              </li>
            ))}
          </ul>
          <div className="mt-7">
            {syncOn ? (
              <Button variant="3d" disabled={busy} onClick={() => void enable()} icon={<Icon icon="solar:cup-star-bold" className="h-5 w-5" />}>
                {t("salami.quests.intro.enable")}
              </Button>
            ) : (
              <p className="text-sm text-amber-200">{t("salami.quests.intro.sync_off")}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Board({ state, paired }: { state: QuestState; paired: boolean }) {
  const { t, i18n } = useTranslation();
  const accent = useThemeStore((s) => s.accentColor.value);
  const setBoard = useQuestStore((s) => s.setBoard);
  const load = useQuestStore((s) => s.load);
  const { confirm, confirmDialog } = useConfirmDialog();
  const { showModal, hideModal } = useGlobalModal();
  const [busy, setBusy] = useState<string | null>(null);
  const number = (n: number) => n.toLocaleString(i18n.language);

  const claim = async (quest: Quest) => {
    setBusy(quest.id);
    try {
      const next = await claimQuest(quest.id);
      setBoard(next);
      const up = next.state && next.state.level > state.level;
      toast.success(
        up ? t("salami.quests.level_up", { level: next.state?.level }) : t("salami.quests.claimed_points", { points: quest.reward.points }),
      );
      if (quest.reward.cosmetics?.length) window.dispatchEvent(new Event(REWARDS_CHANGED));
    } catch (error) {
      toast.error(errorText(error));
      void load();
    } finally {
      setBusy(null);
    }
  };

  const turnOff = async () => {
    const ok = await confirm({
      title: t("salami.quests.turn_off"),
      message: t("salami.quests.turn_off_text"),
      confirmText: t("salami.quests.turn_off"),
      type: "danger",
    });
    if (!ok) return;
    try {
      setBoard(await enableQuests(false));
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const pair = async () => {
    try {
      const status = await SalamiAppService.status();
      showModal(
        PAIR_MODAL,
        <PairPhoneModal
          status={status}
          onClose={() => {
            hideModal(PAIR_MODAL);
            void load();
          }}
        />,
      );
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const of = (kind: string) => state.quests.filter((q) => q.kind === kind);
  // wie in der App: Abholbereites zuerst, dann nach Fortschritt, Abgeholtes ans Ende
  const rank = (q: Quest) => (q.done && !q.claimed ? 0 : q.claimed ? 2 : 1);
  const achievements = of("achievement").sort((a, b) => rank(a) - rank(b) || b.progress / b.goal - a.progress / a.goal);
  const resets = (iso?: string) => {
    if (!iso) return "";
    const hours = Math.max(1, Math.ceil((new Date(iso).getTime() - Date.now()) / 3_600_000));
    return hours < 48 ? t("salami.quests.resets_hours", { hours }) : t("salami.quests.resets_days", { days: Math.round(hours / 24) });
  };
  const span = Math.max(1, state.nextLevelPoints - state.levelPoints);
  const cards = (quests: Quest[]) =>
    quests.map((q) => <QuestCard key={q.id} quest={q} paired={paired} busy={busy === q.id} locked={busy !== null} onClaim={() => void claim(q)} />);

  return (
    <div className="custom-scrollbar h-full overflow-y-auto">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-7 px-8 py-7">
        <header className="overflow-hidden border" style={CARD}>
          <div className="salami-fat-spots flex items-end justify-between gap-4 px-6 pb-3 pt-6" style={kopfband(accent)}>
            <h1 className="font-minecraft text-4xl normal-case leading-none tracking-normal text-white">
              {t("salami.quests.level", { level: state.level })}
              <span className="ml-3 text-2xl text-white/85">{t(`salami.quests.rank.${state.title}`, { defaultValue: state.title })}</span>
            </h1>
            <span className="font-minecraft text-xl leading-none text-white">{t("salami.quests.points_total", { points: number(state.points) })}</span>
          </div>
          <div className="px-6 py-4">
            <Bar value={state.points - state.levelPoints} max={span} />
            <p className="mt-2 text-sm text-white/65">
              {t("salami.quests.to_next", { points: number(state.nextLevelPoints - state.points), level: state.level + 1 })}
            </p>
          </div>
        </header>

        {!paired && (
          <div className="flex items-center gap-4 border px-5 py-3.5" style={CARD}>
            <Icon icon="solar:smartphone-bold" className="h-6 w-6 shrink-0" style={{ color: accent }} />
            <p className="flex-1 text-sm leading-relaxed text-white/70">{t("salami.quests.pair_hint")}</p>
            <Button size="sm" variant="secondary" onClick={() => void pair()}>
              {t("salami.quests.pair")}
            </Button>
          </div>
        )}

        {of("event").length > 0 && <Section title={t("salami.quests.special")}>{cards(of("event"))}</Section>}
        <Section title={t("salami.quests.daily")} note={resets(of("daily")[0]?.resetsAt)}>{cards(of("daily"))}</Section>
        <Section title={t("salami.quests.weekly")} note={resets(of("weekly")[0]?.resetsAt)}>{cards(of("weekly"))}</Section>
        <Section title={t("salami.quests.achievement")} note={`${achievements.filter((q) => q.claimed).length} / ${achievements.length}`}>
          {cards(achievements)}
        </Section>

        {!paired && (
          <button type="button" onClick={() => void turnOff()} className="self-center text-sm text-white/50 underline-offset-4 hover:text-white hover:underline">
            {t("salami.quests.turn_off")}
          </button>
        )}
      </div>
      {confirmDialog}
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-minecraft text-2xl normal-case leading-none tracking-normal text-white">{title}</h2>
        {note && <span className="text-sm text-white/55">{note}</span>}
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">{children}</div>
    </section>
  );
}

function Bar({ value, max, done }: { value: number; max: number; done?: boolean }) {
  const accent = useThemeStore((s) => s.accentColor.value);
  const pct = Math.min(100, Math.max(0, Math.round((value / max) * 100)));
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full"
      style={{ backgroundColor: SURFACE.raised }}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="h-full rounded-full transition-[width] duration-200" style={{ width: `${pct}%`, backgroundColor: done ? "#4ade80" : accent }} />
    </div>
  );
}

function QuestCard({ quest, paired, busy, locked, onClaim }: { quest: Quest; paired: boolean; busy: boolean; locked: boolean; onClaim: () => void }) {
  const { t, i18n } = useTranslation();
  const accent = useThemeStore((s) => s.accentColor.value);
  const ready = quest.done && !quest.claimed;
  const blocked = !paired && !quest.done && needsPhone(quest);

  // Minuten als Stunden zeigen, wo das Ziel in Stunden gemeint ist (Woche, Special Quest)
  const inHours = quest.id === "w-play5h" || quest.kind === "event";
  const clock = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
  const unit = inHours || quest.id.includes("hours") ? ` ${t("salami.quests.h")}` : quest.id.startsWith("d-play") ? ` ${t("salami.quests.min")}` : "";
  const shown = Math.min(quest.progress, quest.goal);
  const progress = inHours
    ? `${clock(shown)} / ${quest.goal / 60}${unit}`
    : `${shown.toLocaleString(i18n.language)} / ${quest.goal.toLocaleString(i18n.language)}${unit}`;

  const extras = [
    quest.reward.title && t("salami.quests.reward_title", { title: t(`salami.quests.rank.${quest.reward.title}`, { defaultValue: quest.reward.title }) }),
    quest.reward.sticker && t("salami.quests.reward_sticker"),
    ...(quest.reward.cosmetics ?? []).map((c) => t(`salami.quests.cosmetic.${c.type}.${c.id}`, { defaultValue: c.id })),
  ].filter(Boolean);

  return (
    <article
      className="flex items-center gap-4 border px-4 py-3.5"
      style={{ ...CARD, borderColor: ready ? accent : SURFACE.line, opacity: quest.claimed || blocked ? 0.6 : 1 }}
    >
      <span
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: quest.claimed ? "rgba(74, 222, 128, 0.16)" : hexAlpha(accent, 0.18), color: quest.claimed ? "#4ade80" : "#fff" }}
      >
        <Icon icon={quest.claimed ? "solar:check-circle-bold" : questIcon(quest.id)} className="h-6 w-6" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="truncate font-minecraft text-lg normal-case leading-tight tracking-normal text-white">
            {t(`salami.quests.${quest.id}.title`, { defaultValue: quest.id })}
          </h3>
          <span className="shrink-0 font-minecraft text-sm text-white/80">+{quest.reward.points}</span>
        </div>
        <p className="mb-2 text-sm leading-snug text-white/65">{t(`salami.quests.${quest.id}.desc`, { defaultValue: "" })}</p>
        <Bar value={quest.progress} max={quest.goal} done={quest.claimed} />
        <p className="mt-1.5 text-xs text-white/55">{[blocked ? t("salami.quests.needs_phone") : progress, ...extras].join(" · ")}</p>
      </div>
      {ready && (
        <Button size="sm" variant="3d" disabled={locked} onClick={onClaim}>
          {busy ? t("salami.quests.claiming") : t("salami.quests.claim")}
        </Button>
      )}
      {quest.claimed && <span className="shrink-0 text-xs text-white/60">{t("salami.quests.claimed")}</span>}
    </article>
  );
}
