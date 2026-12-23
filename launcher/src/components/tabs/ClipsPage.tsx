"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { toast } from "react-hot-toast";

import { Button } from "../ui/buttons/Button";
import { EmptyState } from "../ui/EmptyState";
import { SearchWithFilters } from "../ui/SearchWithFilters";
import { Tooltip } from "../ui/Tooltip";
import { formatShortcut } from "../ui/HotkeyInput";
import { ClipGallery, type ClipSort } from "../clips/ClipGallery";
import { getCaptureStatus, openClipFolder, runtimeDownloadPercent } from "../../services/clip-service";
import { getLauncherConfig } from "../../services/launcher-config-service";
import type { CaptureStatus } from "../../types/launcherConfig";
import { BetaNotice } from "../ui/BetaNotice";
import { StatusMessage } from "../ui/StatusMessage";
import { useSettingsModalStore } from "../../store/settings-modal-store";
import { allCapturePermissionsGranted, useCapturePermissionsStore } from "../../store/capture-permissions-store";
import { isMacOS, supportsClips } from "../../utils/platform";
import { useClipsStore } from "../../store/clips-store";
import { setDiscordState } from "../../utils/discordRpc";
import { parseErrorMessage } from "../../utils/error-utils";
import { HeadSlot } from "../../themes/looks/anschnitt/PageHead";

const STATUS_POLL_MS = 2000;
const ALL_GAMES = "__all__";
const FEEDBACK_URL = "https://github.com/umpinke/salami-client/issues";

type Tone = "live" | "waiting" | "warn" | "off";

interface Health {
  tone: Tone;
  label: string;
  detail: string | null;
}

function health(
  status: CaptureStatus | null,
  enabled: boolean,
  t: (key: string, options?: Record<string, unknown>) => string,
): Health {
  if (!enabled) {
    return { tone: "off", label: t("clips.page.status.disabled"), detail: null };
  }
  if (status?.runtime.state === "downloading") {
    return {
      tone: "waiting",
      label: t("clips.page.status.runtime_downloading", {
        percent: runtimeDownloadPercent(status.runtime),
      }),
      detail: null,
    };
  }
  if (status?.runtime.state === "failed") {
    return { tone: "warn", label: t("clips.page.status.runtime_failed"), detail: status.runtime.message };
  }
  if (!status?.running) {
    return { tone: "off", label: t("clips.page.status.starting"), detail: null };
  }

  switch (status.state) {
    case "buffering":
      return { tone: "live", label: t("clips.page.status.ready"), detail: null };
    case "attaching":
      return { tone: "waiting", label: t("clips.page.status.attaching"), detail: null };
    case "blocked_fullscreen_exclusive":
      return {
        tone: "warn",
        label: t("clips.page.status.blocked"),
        detail: t("clips.page.status.blocked_hint"),
      };
    case "failed":
      return {
        tone: "warn",
        label: t("clips.page.status.failed"),
        detail: t("clips.page.status.failed_hint"),
      };
    case "paused":
      return { tone: "waiting", label: t("clips.page.status.paused"), detail: null };
    default:
      return { tone: "waiting", label: t("clips.page.status.idle"), detail: null };
  }
}

export function ClipsPage() {
  const { t } = useTranslation();
  const { permissions, error: permissionError } = useCapturePermissionsStore();
  const permissionsBlocked = isMacOS() && supportsClips() && !allCapturePermissionsGranted(permissions);
  const enabled = useClipsStore((state) => state.enabled);
  const refreshEnabled = useClipsStore((state) => state.refresh);
  const openSettings = useSettingsModalStore((state) => state.open);

  const [status, setStatus] = useState<CaptureStatus | null>(null);
  const [hotkey, setHotkey] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<ClipSort>("newest");
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const [games, setGames] = useState<string[]>([]);
  const [game, setGame] = useState<string | null>(null);

  useEffect(() => {
    if (game && !games.includes(game)) setGame(null);
  }, [games, game]);

  useEffect(() => {
    setDiscordState("Browsing Clips");
  }, []);

  useEffect(() => {
    void refreshEnabled();
  }, [refreshEnabled]);

  useEffect(() => {
    let cancelled = false;
    const read = async () => {
      try {
        const next = await getCaptureStatus();
        if (!cancelled) setStatus(next);
      } catch {
        if (!cancelled) setStatus(null);
      }
    };
    void read();
    const timer = setInterval(read, STATUS_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getLauncherConfig()
      .then((config) => {
        if (!cancelled) setHotkey(config.clips?.hotkey_save ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const state: Health = permissionsBlocked ? {
    tone: "warn",
    label: t(permissionError ? "clips.page.status.permissions_error" : permissions ? "clips.page.status.permissions_required" : "settings.clips.permissions.checking"),
    detail: permissionError ?? t("clips.page.status.permissions_hint"),
  } : health(status, enabled, t);

  const sortOptions = useMemo(
    () => [
      { value: "newest", label: t("clips.page.sort.newest"), icon: "solar:sort-by-time-linear" },
      { value: "oldest", label: t("clips.page.sort.oldest"), icon: "solar:history-linear" },
      { value: "largest", label: t("clips.page.sort.largest"), icon: "solar:database-linear" },
    ],
    [t],
  );

  const gameOptions = useMemo(
    () =>
      games.length > 1
        ? [
            { value: ALL_GAMES, label: t("clips.page.all_games"), icon: "solar:gamepad-linear" },
            ...games.map((name) => ({ value: name, label: name })),
          ]
        : [],
    [games, t],
  );

  const toClipSettings = useCallback(
    () => openSettings("clips", { only: true }),
    [openSettings],
  );

  if (!enabled) {
    return (
      <div className="schnitt-clips">
        <EmptyState
          icon="solar:videocamera-record-linear"
          message={permissionsBlocked ? state.label : t("clips.page.off.title")}
          description={permissionsBlocked ? state.detail : t("clips.page.off.hint")}
          action={
            <Button
              variant="3d"
              icon={<Icon icon="solar:settings-linear" />}
              onClick={toClipSettings}
            >
              {t(permissionsBlocked ? "settings.clips.permissions.setup" : "clips.page.off.action")}
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="schnitt-clips">
      <HeadSlot>
        <SearchWithFilters
          placeholder={t("clips.page.search")}
          searchValue={search}
          onSearchChange={setSearch}
          sortOptions={sortOptions}
          sortValue={sort}
          onSortChange={(value) => setSort(value as ClipSort)}
          filterOptions={gameOptions}
          filterValue={game ?? ALL_GAMES}
          onFilterChange={(value) => setGame(value === ALL_GAMES ? null : value)}
          dropdownSize="sm"
        />

        <CaptureStatusLine state={state} hotkey={state.tone === "live" ? hotkey : null} t={t} />

        <div className="schnitt-tools">
          <Tooltip content={t("clips.page.favourites_only")} position="bottom">
            <button
              type="button"
              aria-pressed={favouritesOnly}
              aria-label={t("clips.page.favourites_only")}
              onClick={() => setFavouritesOnly((current) => !current)}
            >
              <Icon icon={favouritesOnly ? "solar:star-bold" : "solar:star-linear"} />
            </button>
          </Tooltip>
          <Tooltip content={t("clips.page.folder")} position="bottom">
            <button
              type="button"
              aria-label={t("clips.page.folder")}
              onClick={() => void openClipFolder().catch((e) => toast.error(parseErrorMessage(e)))}
            >
              <Icon icon="solar:folder-open-linear" />
            </button>
          </Tooltip>
          <Tooltip content={t("clips.page.settings")} position="bottom">
            <button type="button" aria-label={t("clips.page.settings")} onClick={toClipSettings}>
              <Icon icon="solar:settings-linear" />
            </button>
          </Tooltip>
        </div>
      </HeadSlot>

      {permissionsBlocked && (
        <div className="schnitt-clips-warnung">
          <StatusMessage type="warning" message={state.detail} className="mb-0 min-w-[16rem] flex-1" />
          <Button size="sm" variant="secondary" onClick={toClipSettings}>
            {t("settings.clips.permissions.setup")}
          </Button>
        </div>
      )}

      <div className="schnitt-clips-liste custom-scrollbar">
        <BetaNotice
          tag={t("clips.page.beta_tag")}
          hint={t("clips.page.beta_hint")}
          feedbackLabel={t("clips.page.feedback")}
          feedbackUrl={FEEDBACK_URL}
        />
        <ClipGallery
          search={search}
          sort={sort}
          favouritesOnly={favouritesOnly}
          game={game}
          onGamesChange={setGames}
        />
      </div>
    </div>
  );
}

function CaptureStatusLine({
  state,
  hotkey,
  t,
}: {
  state: Health;
  hotkey: string | null;
  t: (key: string, options?: Record<string, unknown>) => string;
}) {
  const line = (
    <div className="schnitt-clips-status" data-tone={state.tone}>
      <span>{state.label}</span>
      {hotkey && (
        <small>
          {t("clips.page.status.hotkey_hint")} <kbd>{formatShortcut(hotkey)}</kbd>
        </small>
      )}
    </div>
  );

  if (!state.detail) return line;

  return (
    <Tooltip content={state.detail} position="bottom">
      {line}
    </Tooltip>
  );
}
