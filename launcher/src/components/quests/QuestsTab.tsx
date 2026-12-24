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
  isAlways,
  type Quest,
  type QuestState,
} from "../../services/salami-quest-service";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import { useQuestStore } from "../../store/quest-store";
import { PairPhoneModal } from "../salami-app/PairPhoneModal";
import { SalamiAppService, errorText } from "../salami-app/salami-app-service";
import { Button } from "../ui/buttons/Button";
import { EmptyState } from "../ui/EmptyState";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { cosmeticName } from "../../services/salami-cosmetics-service";
import { MiniSlice, PointSlice } from "../../themes/looks/anschnitt/MiniSlice";
import { useBundleTexts } from "../cosmetics/shop-texts";
import { formatDuration } from "../../utils/format-relative-time";
import "./i18n";

const REFRESH_MS = 2 * 60_000;
const PAIR_MODAL = "salami-quests-pair";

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

  if (!account) return <EmptyState icon="solar:user-cross-linear" message={t("salami.quests.sign_in")} />;
  if (!board) {
    if (!error) return <LoadingSpinner className="h-full w-full" />;
    return (
      <EmptyState
        icon="solar:cloud-cross-linear"
        message={t("salami.quests.load_error")}
        description={error}
        action={<Button onClick={() => void load()}>{t("salami.quests.retry")}</Button>}
      />
    );
  }
  if (!board.available) return <EmptyState icon="solar:cup-star-linear" message={t("salami.quests.unavailable")} />;
  if (!board.enabled || !board.state) return <Intro syncOn={board.syncOn} />;
  return <Board state={board.state} paired={board.paired} />;
}

/** Erster Besuch ohne Handy: erklären, was gesendet wird und wer es sieht – erst dann einschalten. */
function Intro({ syncOn }: { syncOn: boolean }) {
  const { t } = useTranslation();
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
    <div className="schnitt-intro schnitt-intro--slice custom-scrollbar">
      <MiniSlice seed="stufe" />
      <div className="schnitt-intro-text">
        <p>{t("salami.quests.intro.text")}</p>
        <ul>
          {["sent", "public", "off"].map((key) => (
            <li key={key}>
              <Icon icon="solar:shield-check-linear" aria-hidden="true" />
              {t(`salami.quests.intro.${key}`)}
            </li>
          ))}
        </ul>
        {syncOn ? (
          <button type="button" className="schnitt-pill schnitt-pill--lg" disabled={busy} onClick={() => void enable()}>
            {t("salami.quests.intro.enable")}
          </button>
        ) : (
          <p className="schnitt-intro-note">{t("salami.quests.intro.sync_off")}</p>
        )}
      </div>
    </div>
  );
}

function Board({ state, paired }: { state: QuestState; paired: boolean }) {
  const { t, i18n } = useTranslation();
  const bundleTexts = useBundleTexts();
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
  /** Restzeit zum Spielen, danach bis wann man noch abholen kann. */
  const bundleNote = (quest: Quest) => {
    if (isAlways(quest)) return t("salami.bundles.always");
    const { endsAt, claimUntil } = quest;
    const end = new Date(endsAt ?? 0).getTime();
    if (Date.now() < end) return bundleTexts.left(end, Date.now());
    return claimUntil ? t("salami.bundles.claim_until", { date: bundleTexts.day(new Date(claimUntil).getTime(), true) }) : "";
  };
  const span = Math.max(1, state.nextLevelPoints - state.levelPoints);
  const cards = (quests: Quest[]) =>
    quests.map((q) => <QuestCard key={q.id} quest={q} paired={paired} busy={busy === q.id} locked={busy !== null} onClaim={() => void claim(q)} />);

  const levelPart = (state.points - state.levelPoints) / span;
  const achieved = t("salami.quests.progress", { done: achievements.filter((q) => q.claimed).length, goal: achievements.length });

  return (
    <div className="schnitt-quests">
      {/* links: die Stufe als Scheibe, die sich mit Punkten füllt */}
      <aside className="schnitt-level">
        <div
          className="schnitt-level-slice"
          role="progressbar"
          aria-label={t("salami.quests.level", { level: state.level })}
          aria-valuenow={Math.round(levelPart * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <MiniSlice seed="stufe" fill={levelPart} />
        </div>
        <h2>{t("salami.quests.level", { level: state.level })}</h2>
        <p className="schnitt-level-rank">{t(`salami.quests.rank.${state.title}`, { defaultValue: state.title })}</p>
        <p className="schnitt-level-part">
          {t("salami.quests.level_points", { points: number(state.points - state.levelPoints), goal: number(span) })}
        </p>
        <p>{t("salami.quests.to_next", { points: number(state.nextLevelPoints - state.points), level: state.level + 1 })}</p>
        <p className="schnitt-level-total">{t("salami.quests.points_total", { points: number(state.points) })}</p>
        {!paired && (
          <div className="schnitt-level-phone">
            <p>{t("salami.quests.pair_hint")}</p>
            <button type="button" className="schnitt-pill" onClick={() => void pair()}>
              {t("salami.quests.pair")}
            </button>
            <button type="button" className="schnitt-level-off" onClick={() => void turnOff()}>
              {t("salami.quests.turn_off")}
            </button>
          </div>
        )}
      </aside>

      <div className="schnitt-quest-lists custom-scrollbar">
        {of("event").length > 0 && <Section title={t("salami.quests.special")}>{cards(of("event"))}</Section>}
        {[...new Set(of("bundle").map((q) => q.bundle?.id))].map((id) => {
          const steps = of("bundle").filter((q) => q.bundle?.id === id);
          return (
            <Section key={id} title={cosmeticName({ id: id ?? "", names: steps[0].bundle?.names ?? {} }, i18n.language)} note={bundleNote(steps[0])}>
              {cards(steps)}
            </Section>
          );
        })}
        <Section title={t("salami.quests.daily")} note={resets(of("daily")[0]?.resetsAt)}>{cards(of("daily"))}</Section>
        <Section title={t("salami.quests.weekly")} note={resets(of("weekly")[0]?.resetsAt)}>{cards(of("weekly"))}</Section>
        <Section title={t("salami.quests.achievement")} note={achieved}>{cards(achievements)}</Section>
      </div>
      {confirmDialog}
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section>
      <div className="schnitt-quest-head">
        <h2>{title}</h2>
        {note && <span>{note}</span>}
      </div>
      {children}
    </section>
  );
}

/** „+75“ mit der Salamischeibe davor: so sehen Salami-Punkte auch in der App aus. */
function Points({ value }: { value: number }) {
  const { t } = useTranslation();
  const text = t("salami.quests.points", { points: value });
  return (
    <span className="schnitt-points" title={text}>
      <PointSlice />
      <span aria-hidden="true">+{value}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

/** Eine Quest als Zeile: links die Scheibe, die sich mit dem Fortschritt füllt. */
function QuestCard({ quest, paired, busy, locked, onClaim }: { quest: Quest; paired: boolean; busy: boolean; locked: boolean; onClaim: () => void }) {
  const { t, i18n } = useTranslation();
  const ready = quest.done && !quest.claimed;
  const blocked = !paired && !quest.done && needsPhone(quest);

  // Die Spielzeit-Quests zählen in Minuten, die Erfolge „hours…“ in Stunden, alles andere in Stück
  const inMinutes = quest.id === "w-play5h" || quest.id.startsWith("d-play") || quest.kind === "event" || quest.kind === "bundle";
  const amount = (n: number) =>
    inMinutes ? formatDuration(n) : quest.id.includes("hours") ? formatDuration(n * 60) : n.toLocaleString(i18n.language);
  const progress = t("salami.quests.progress", { done: amount(Math.min(quest.progress, quest.goal)), goal: amount(quest.goal) });

  const extras = [
    quest.reward.title && t("salami.quests.reward_title", { title: t(`salami.quests.rank.${quest.reward.title}`, { defaultValue: quest.reward.title }) }),
    quest.reward.sticker && t("salami.quests.reward_sticker"),
    ...(quest.names ? [] : quest.reward.cosmetics ?? []).map((c) => t(`salami.quests.cosmetic.${c.type}.${c.id}`, { defaultValue: c.id })),
  ].filter(Boolean);

  return (
    <article className="schnitt-quest" data-state={quest.claimed ? "claimed" : ready ? "ready" : blocked ? "blocked" : "open"}>
      <span className="schnitt-quest-slice">
        <MiniSlice seed={quest.id} fill={quest.progress / quest.goal} />
        {quest.claimed && <Icon icon="solar:check-read-linear" />}
      </span>
      <div className="schnitt-quest-text">
        <h3>{quest.names ? cosmeticName({ id: quest.id, names: quest.names }, i18n.language) : t(`salami.quests.${quest.id}.title`, { defaultValue: quest.id })}</h3>
        {!quest.names && <p>{t(`salami.quests.${quest.id}.desc`, { defaultValue: "" })}</p>}
        {extras.length > 0 && <p className="schnitt-quest-extra">{extras.join(", ")}</p>}
      </div>
      <span className="schnitt-quest-progress">{blocked ? t("salami.quests.needs_phone") : progress}</span>
      <span className="schnitt-quest-end">
        {ready ? (
          <button type="button" className="schnitt-pill" disabled={locked} onClick={onClaim}>
            {busy ? t("salami.quests.claiming") : <>{t("salami.quests.claim")} <Points value={quest.reward.points} /></>}
          </button>
        ) : quest.claimed ? (
          t("salami.quests.claimed")
        ) : (
          <b><Points value={quest.reward.points} /></b>
        )}
      </span>
    </article>
  );
}
