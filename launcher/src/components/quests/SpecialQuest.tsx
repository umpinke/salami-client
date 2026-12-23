"use client";

// Special Quest auf der Startseite: Karte in der Fußleiste, ein Klick öffnet
// das Fenster mit Fortschritt, Belohnungen und „Abholen“. Ohne gekoppeltes Handy fragt „Abholen“
// erst, ob die Spielzeit hochgeladen werden darf.
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/buttons/Button";
import { CapeFace } from "../salami-capes/CapeFace";
import { MiniSlice } from "../../themes/looks/anschnitt/MiniSlice";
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

/** Karte in der Fußleiste der Startseite (`spielen.css`); unsichtbar ohne laufende Special Quest. */
export function SpecialQuestBadge() {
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
  const percent = Math.min(100, Math.round((quest.progress / quest.goal) * 100));

  return (
    <>
      <span className="schnitt-foot-label">{title(quest)}</span>
      <button type="button" onClick={() => setOpen(true)} className="schnitt-foot-card schnitt-foot-quest" data-ready={ready || undefined} aria-label={title(quest)}>
        <CapeFace src={builtinCapeImage("winter")} width={34} className="flex-shrink-0" />
        <span className="schnitt-foot-quest-text">
          <b>
            {quest.claimed ? t("salami.quests.claimed") : t("salami.quests.progress", { done: hoursText(quest.progress), goal: quest.goal / 60 })}
            {ready && <span className="schnitt-count">{t("salami.quests.ready")}</span>}
          </b>
          <span className="schnitt-bar" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${percent}%` }} />
          </span>
          {!quest.claimed && <span>{when(quest)}</span>}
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

  const percent = Math.min(100, Math.round((quest.progress / quest.goal) * 100));
  const footer = asking ? (
    <div className="schnitt-special-foot">
      <Button variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
        {t("salami.quests.cancel")}
      </Button>
      <Button variant="3d" disabled={busy} onClick={() => void claim(true)}>
        {busy ? t("salami.quests.claiming") : t("salami.quests.upload_confirm")}
      </Button>
    </div>
  ) : (
    <div className="schnitt-special-foot">
      <Button variant="3d" disabled={busy} onClick={() => (overview.needsUpload ? setAsking(true) : void claim(false))}>
        {busy ? t("salami.quests.claiming") : t("salami.quests.claim")}
      </Button>
    </div>
  );

  const note = quest.claimed
    ? t("salami.quests.claimed_text")
    : !running && !quest.done
      ? t("salami.quests.missed_text")
      : !overview.paired && !overview.fromServer
        ? t("salami.quests.local_text")
        : t("salami.quests.running_text");

  return (
    <Modal title={title(quest)} onClose={onClose} width="lg" footer={ready ? footer : undefined}>
      <div className="schnitt-special">
        <div className="schnitt-special-cape">
          <CapeFace src={builtinCapeImage("winter")} width={120} />
        </div>
        <div className="schnitt-special-text">
          <p>{t(`salami.quests.${quest.id}.desc`)}</p>
          <div className="schnitt-special-progress">
            <span role="progressbar" aria-label={title(quest)} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
              <MiniSlice seed={quest.id} fill={quest.progress / quest.goal} />
            </span>
            <div>
              <b>{t("salami.quests.progress", { done: hoursText(quest.progress), goal: quest.goal / 60 })}</b>
              <span>{when(quest)}</span>
            </div>
          </div>
          <h3>{t("salami.quests.rewards")}</h3>
          <ul>
            {quest.reward.cosmetics.map((c) => (
              <li key={`${c.type}:${c.id}`}>{t(`salami.quests.cosmetic.${c.type}.${c.id}`, { defaultValue: c.id })}</li>
            ))}
            <li>{t("salami.quests.points", { points: quest.reward.points })}</li>
          </ul>
          {ready && asking ? (
            <>
              <h3>{t("salami.quests.upload_title")}</h3>
              <p>{t("salami.quests.upload_text")}</p>
            </>
          ) : (
            <p>{note}</p>
          )}
        </div>
      </div>
    </Modal>
  );
}
