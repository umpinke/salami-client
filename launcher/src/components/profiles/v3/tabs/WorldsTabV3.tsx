"use client";

/**
 * WorldsTabV3 — funktionale Version (worlds only).
 *
 * Servers bekommen spaeter einen eigenen Left-Rail-Entry + ServersTabV3.
 * Props-Shape gleich wie V2 WorldsTab damit der Parent (ProfileDetailViewV3)
 * 1:1 switchen kann.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { toast } from "react-hot-toast";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "../../../../utils/opener-utils";

import type { Profile } from "../../../../types/profile";
import type { WorldInfo, ServerInfo, ServerPingInfo } from "../../../../types/minecraft";
import * as WorldService from "../../../../services/world-service";
import { parseMotdToHtml } from "../../../../utils/motd-utils";
import { useThemeStore } from "../../../../store/useThemeStore";
import { useAppDragDropStore } from "../../../../store/appStore";
import { useProfileStore } from "../../../../store/profile-store";
import { useGlobalModal } from "../../../../hooks/useGlobalModal";
import { useProfileLaunch } from "../../../../hooks/useProfileLaunch.tsx";
import { useDelayedTrue } from "../../../../hooks/useDelayedTrue";
import { formatRelativeTime } from "../../../../utils/format-relative-time";
import { CheckboxV2 } from "../../../ui/CheckboxV2";
import { Tooltip } from "../../../ui/Tooltip";
import { ConfirmDeleteDialog } from "../../../modals/ConfirmDeleteDialog";
import { CopyWorldDialog } from "../../../modals/CopyWorldDialog";
import { ThemedDropdown, ThemedDropdownItem } from "../shared/ThemedDropdown";
import { EmptyStateV3 } from "../shared/EmptyStateV3";
import { FloatingActionBar, type FABActionConfig } from "../shared/FloatingActionBar";
import { FK_INPUT_CLASS } from "../shared/feinkost";
import { LoadingSpinner } from "../../../ui/LoadingSpinner";
import { parseErrorMessage } from "../../../../utils/error-utils";

interface WorldsTabV3Props {
  profile: Profile;
  isActive?: boolean;
  onRefresh?: () => void;
  onLaunchRequest?: (params: {
    profileId: string;
    quickPlaySingleplayer?: string;
    quickPlayMultiplayer?: string;
  }) => void;
}

type SortKey = "lastPlayed" | "name";

const SORT_OPTIONS: { value: SortKey; labelKey: string; icon: string }[] = [
  { value: "lastPlayed", labelKey: "worlds.sort.last_played", icon: "solar:clock-circle-bold" },
  { value: "name",       labelKey: "worlds.sort.name",        icon: "solar:sort-from-top-to-bottom-bold" },
];

export function WorldsTabV3({ profile, isActive = true, onRefresh, onLaunchRequest }: WorldsTabV3Props) {
  const { t } = useTranslation();
  const accentColor = useThemeStore((s) => s.accentColor);
  const { setActiveDropContext, registerWorldsRefreshCallback, unregisterWorldsRefreshCallback } = useAppDragDropStore();
  const { showModal, hideModal } = useGlobalModal();
  const { profiles: allProfiles, loading: isLoadingProfiles } = useProfileStore();

  // useProfileLaunch teilt den State ueber den Zustand-Store pro profileId
  // → `isLaunching` hier ist identisch zu dem im Parent (Hero-Play-Button).
  const { isLaunching, handleQuickPlayLaunch } = useProfileLaunch({
    profileId: profile.id,
    onLaunchSuccess: () => { /* noop */ },
    onLaunchError: (err) => console.error("[V3 Worlds] Launch error:", err),
  });

  // ── Data ──────────────────────────────────────────────────────────────────
  const [worlds, setWorlds] = useState<WorldInfo[]>([]);
  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [serverPings, setServerPings] = useState<Record<string, ServerPingInfo | "pending" | "error">>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── UI state ──────────────────────────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("lastPlayed");
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [hoverMenuId, setHoverMenuId] = useState<string | null>(null);
  const [isBatchDeleting, setIsBatchDeleting] = useState(false);

  // `mounted` ref verhindert setState auf einem unmounted Component nachdem
  // async Pings zurueckkommen. Wird bei unmount/Profile-Wechsel zu false gesetzt.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // ── Load worlds + servers ─────────────────────────────────────────────────
  const loadData = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);
    setError(null);
    try {
      const [ws, svs] = await Promise.all([
        WorldService.getWorldsForProfile(profile.id),
        WorldService.getServersForProfile(profile.id),
      ]);
      if (!mountedRef.current) return;
      setWorlds(ws);
      setServers(svs);

      // Ping-Status initial auf "pending" setzen und alle parallel pingen.
      // Ergebnisse kommen asynchron rein — UI zeigt Spinner bis dahin.
      // mountedRef-Check bei allen Responses damit kein setState nach unmount.
      const initial: Record<string, "pending"> = {};
      for (const s of svs) if (s.address) initial[s.address] = "pending";
      setServerPings(initial);
      for (const s of svs) {
        if (!s.address) continue;
        const addr = s.address;
        WorldService.pingMinecraftServer(addr)
          .then((info) => {
            if (mountedRef.current) setServerPings(prev => ({ ...prev, [addr]: info }));
          })
          .catch(() => {
            if (mountedRef.current) setServerPings(prev => ({ ...prev, [addr]: "error" }));
          });
      }
    } catch (err) {
      console.error("[V3 Worlds] Failed to load worlds/servers:", err);
      if (mountedRef.current) setError(parseErrorMessage(err));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [profile.id]);

  useEffect(() => {
    if (isActive) void loadData();
  }, [isActive, loadData]);

  // Drag-drop context + Worlds-Refresh-Callback registrieren.
  // Ref-Pattern damit `loadData`-Identitaet nicht den Effect neu feuert.
  const loadDataRef = useRef(loadData);
  loadDataRef.current = loadData;
  useEffect(() => {
    if (!isActive || !profile?.id) return;
    setActiveDropContext(profile.id, null);
    registerWorldsRefreshCallback(() => loadDataRef.current());
    return () => {
      setActiveDropContext(null, null);
      unregisterWorldsRefreshCallback();
    };
  }, [isActive, profile?.id, setActiveDropContext, registerWorldsRefreshCallback, unregisterWorldsRefreshCallback]);

  // ── Sort + Filter ─────────────────────────────────────────────────────────
  const visibleWorlds = useMemo(() => {
    let list = worlds;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(w => (w.display_name ?? w.folder_name).toLowerCase().includes(q));
    }
    const sorted = [...list];
    if (sortBy === "lastPlayed") {
      sorted.sort((a, b) => (b.last_played ?? 0) - (a.last_played ?? 0));
    } else if (sortBy === "name") {
      sorted.sort((a, b) => (a.display_name ?? a.folder_name).localeCompare(b.display_name ?? b.folder_name));
    }
    return sorted;
  }, [worlds, searchQuery, sortBy]);

  const visibleServers = useMemo(() => {
    if (!searchQuery.trim()) return servers;
    const q = searchQuery.toLowerCase();
    return servers.filter(s => (s.name ?? "").toLowerCase().includes(q) || (s.address ?? "").toLowerCase().includes(q));
  }, [servers, searchQuery]);

  const activeSortLabel = t(SORT_OPTIONS.find(o => o.value === sortBy)?.labelKey ?? "worlds.sort.last_played");

  // ── Actions ───────────────────────────────────────────────────────────────
  const handleJoin = useCallback((server: ServerInfo) => {
    if (!server.address) return;
    if (onLaunchRequest) {
      onLaunchRequest({ profileId: profile.id, quickPlayMultiplayer: server.address });
    } else {
      toast.success(t("profiles.toast.joining_server", { name: server.name ?? server.address }));
      handleQuickPlayLaunch(undefined, server.address);
    }
  }, [profile.id, onLaunchRequest, handleQuickPlayLaunch, t]);

  const handleRepingServer = useCallback((address: string) => {
    setServerPings(prev => ({ ...prev, [address]: "pending" }));
    WorldService.pingMinecraftServer(address)
      .then(info => { if (mountedRef.current) setServerPings(prev => ({ ...prev, [address]: info })); })
      .catch(() => { if (mountedRef.current) setServerPings(prev => ({ ...prev, [address]: "error" })); });
  }, []);

  const handlePlay = useCallback((world: WorldInfo) => {
    // Toast wird vom Parent (handleLaunchRequest) gefeuert wenn onLaunchRequest
    // uebergeben ist; wir toasten nur wenn wir den Fallback-Pfad nehmen.
    if (onLaunchRequest) {
      onLaunchRequest({ profileId: profile.id, quickPlaySingleplayer: world.folder_name });
    } else {
      toast.success(t("profiles.toast.launching_world", { name: world.display_name ?? world.folder_name }));
      handleQuickPlayLaunch(world.folder_name, undefined);
    }
  }, [profile.id, onLaunchRequest, handleQuickPlayLaunch, t]);

  const handleOpenFolder = useCallback(async (world: WorldInfo) => {
    if (!world.icon_path) {
      toast.error(t("worlds.path_not_available"));
      return;
    }
    try {
      await revealItemInDir(world.icon_path);
    } catch (err) {
      toast.error(t("worlds.open_folder_failed", { error: parseErrorMessage(err) }));
    }
  }, [t]);

  const handleDelete = useCallback((world: WorldInfo) => {
    const modalId = `delete-world-${world.folder_name}`;
    const displayName = world.display_name ?? world.folder_name;
    const doDelete = async () => {
      try {
        await toast.promise(
          WorldService.deleteWorld(profile.id, world.folder_name),
          {
            loading: t("worlds.deleting", { name: displayName }),
            success: t("worlds.delete_success", { name: displayName }),
            error: (err) => t("worlds.delete_failed", { error: parseErrorMessage(err) }),
          },
        );
        await loadData();
      } finally {
        hideModal(modalId);
      }
    };
    showModal(modalId, (
      <ConfirmDeleteDialog
        isOpen={true}
        itemName={displayName}
        onClose={() => hideModal(modalId)}
        onConfirm={doDelete}
        isDeleting={false}
        title={t("worlds.delete_title")}
        message={<p className="text-white/80 font-minecraft">{t("worlds.delete_confirm", { name: displayName })}</p>}
      />
    ));
  }, [profile.id, showModal, hideModal, loadData, t]);

  const handleCopy = useCallback((world: WorldInfo) => {
    const modalId = `copy-world-${world.folder_name}`;
    const displayName = world.display_name ?? world.folder_name;
    const doCopy = async (params: { targetProfileId: string; targetWorldName: string }) => {
      try {
        await toast.promise(
          WorldService.copyWorld({
            source_profile_id: profile.id,
            source_world_folder: world.folder_name,
            target_profile_id: params.targetProfileId,
            target_world_name: params.targetWorldName,
          }),
          {
            loading: t("worlds.copying", { name: displayName }),
            success: t("worlds.copy_success", { source: displayName, target: params.targetWorldName }),
            error: (err) => t("worlds.copy_failed", { error: parseErrorMessage(err) }),
          },
        );
        hideModal(modalId);
        if (params.targetProfileId === profile.id) await loadData();
      } catch (err) {
        console.error("[V3 Worlds] Copy failed:", err);
      }
    };
    showModal(modalId, (
      <CopyWorldDialog
        isOpen={true}
        sourceWorldName={displayName}
        sourceProfileId={profile.id}
        availableProfiles={allProfiles}
        isLoadingProfiles={isLoadingProfiles}
        isCopying={false}
        onClose={() => hideModal(modalId)}
        onConfirm={doCopy}
      />
    ));
  }, [profile.id, showModal, hideModal, allProfiles, isLoadingProfiles, loadData, t]);

  const handleImport = useCallback(async () => {
    try {
      const selectedPath = await openDialog({
        directory: true,
        multiple: false,
        title: t("worlds.import_title"),
      });
      if (!selectedPath) return;
      const worldPath = typeof selectedPath === "string" ? selectedPath : selectedPath[0];
      if (!worldPath) return;

      const folderName = worldPath.split(/[/\\]/).pop() || "Imported World";
      await toast.promise(
        WorldService.importWorld(profile.id, worldPath, folderName),
        {
          loading: t("worlds.importing", { name: folderName }),
          success: t("worlds.import_success", { name: folderName }),
          error: (err) => t("worlds.import_failed", { error: parseErrorMessage(err) }),
        },
      );
      await loadData();
    } catch (err) {
      console.error("[V3 Worlds] Import failed:", err);
    }
  }, [profile.id, loadData, t]);

  const handleBatchDelete = useCallback(async () => {
    if (selectedIds.size === 0) return;
    const targets = worlds.filter(w => selectedIds.has(w.folder_name));
    const modalId = "batch-delete-worlds";
    const doBatchDelete = async () => {
      setIsBatchDeleting(true);
      try {
        const failed: string[] = [];
        for (const w of targets) {
          try { await WorldService.deleteWorld(profile.id, w.folder_name); }
          catch (err) {
            console.error("[V3 Worlds] Delete failed for", w.folder_name, err);
            failed.push(w.display_name ?? w.folder_name);
          }
        }
        // Salami: nur melden, was wirklich gelöscht wurde
        if (failed.length === 0) {
          toast.success(t("worlds.batch_delete_success", { count: targets.length }));
        } else {
          toast.error(t("salami.worlds.batch_delete_partial", {
            deleted: targets.length - failed.length,
            count: targets.length,
            failed: failed.join(", "),
          }));
        }
        setSelectedIds(new Set());
        await loadData();
      } finally {
        setIsBatchDeleting(false);
        hideModal(modalId);
      }
    };
    showModal(modalId, (
      <ConfirmDeleteDialog
        isOpen={true}
        itemName={t("worlds.batch_delete_item_name", { count: targets.length })}
        onClose={() => hideModal(modalId)}
        onConfirm={doBatchDelete}
        isDeleting={isBatchDeleting}
        title={t("worlds.batch_delete_title")}
        message={<p className="text-white/80 font-minecraft">{t("worlds.batch_delete_confirm", { count: targets.length })}</p>}
      />
    ));
  }, [selectedIds, worlds, profile.id, showModal, hideModal, loadData, isBatchDeleting, t]);

  const handleManualRefresh = useCallback(async () => {
    await loadData();
    onRefresh?.();
  }, [loadData, onRefresh]);

  const toggleSelection = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  // Esc clears selection
  const clearSelectionRef = useRef(() => setSelectedIds(new Set()));
  clearSelectionRef.current = () => setSelectedIds(new Set());
  const hasSelection = selectedIds.size > 0;
  useEffect(() => {
    if (!hasSelection) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") clearSelectionRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hasSelection]);

  const shouldShowLoading = useDelayedTrue(loading && worlds.length === 0, 500);

  const fabActions: FABActionConfig[] = [
    {
      icon: "solar:trash-bin-trash-bold",
      label: isBatchDeleting ? "…" : t("profiles.v3.fab.delete"),
      tone: "danger",
      onClick: handleBatchDelete,
      disabled: isBatchDeleting,
    },
  ];

  return (
    <div className="flex flex-col min-h-0 flex-1 relative">
      {/* ── Sticky Toolbar ─────────────────────────────────────────────── */}
      <div className="look-content-toolbar flex items-center gap-2 px-5 flex-shrink-0 sticky top-0 z-10">
        <div className="relative w-64 min-w-[140px] flex-shrink">
          <Icon icon="solar:magnifer-linear" className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("worlds.search_placeholder")}
            className={`w-full h-9 pl-8 pr-3 text-sm ${FK_INPUT_CLASS}`}
          />
        </div>

        <div className="relative">
          <button
            onClick={() => setSortMenuOpen(v => !v)}
            className="schnitt-pill"
          >
            <Icon icon="solar:sort-vertical-linear" className="w-3.5 h-3.5" />
            {activeSortLabel}
            <Icon icon="solar:alt-arrow-down-linear" className="w-3 h-3 opacity-60" />
          </button>
          <ThemedDropdown open={sortMenuOpen} onClose={() => setSortMenuOpen(false)} width="w-48">
            {SORT_OPTIONS.map(opt => (
              <ThemedDropdownItem
                key={opt.value}
                icon={opt.icon}
                selected={sortBy === opt.value}
                onClick={() => { setSortBy(opt.value); setSortMenuOpen(false); }}
              >
                {t(opt.labelKey)}
              </ThemedDropdownItem>
            ))}
          </ThemedDropdown>
        </div>

        <div className="flex-1" />

        <button
          onClick={handleManualRefresh}
          disabled={loading}
          className="schnitt-icon-btn"
          title={t("profiles.v3.toolbar.refresh")}
          aria-label={t("profiles.v3.toolbar.refresh")}
        >
          <Icon icon="solar:refresh-linear" className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>

        <button
          onClick={handleImport}
          className="schnitt-pill"
        >
          <Icon icon="solar:import-linear" className="w-4 h-4" />
          {t("worlds.import_world")}
        </button>
      </div>

      {/* ── Content area ───────────────────────────────────────────────── */}
      <div className={`look-content-scroll flex-1 min-h-0 overflow-y-auto p-5 ${selectedIds.size > 0 ? "pb-24" : ""}`}>
        {error && (
          <div className="look-alert mb-4 flex items-start gap-3 p-3 rounded-lg border border-rose-400/30 bg-rose-500/10">
            <Icon icon="solar:danger-triangle-bold" className="w-5 h-5 text-rose-300 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0 text-xs font-minecraft text-rose-100 break-words">{error}</div>
            <button
              onClick={() => loadData()}
              className="flex-shrink-0 h-7 px-2 rounded-md text-xs font-minecraft text-rose-100 hover:bg-rose-500/20 transition-colors"
            >
              {t("profiles.v3.content.retry")}
            </button>
          </div>
        )}

        {loading && worlds.length === 0 && servers.length === 0 ? (
          shouldShowLoading ? (
            <div className="flex items-center justify-center h-40 animate-in fade-in duration-300">
              <LoadingSpinner size="md" shadowDepth="none" message={t("profiles.v3.content.loading")} />
            </div>
          ) : (
            <div className="h-40" />
          )
        ) : visibleWorlds.length === 0 && visibleServers.length === 0 ? (
          <EmptyStateV3
            icon="solar:planet-bold-duotone"
            title={searchQuery ? t("worlds.no_match_search", { query: searchQuery }) : t("worlds.none_found")}
            hint={searchQuery ? undefined : t("worlds.create_in_minecraft")}
          />
        ) : (
          // Eine gemischte Liste: Worlds zuerst (sortiert), Servers danach
          // in servers.dat-Reihenfolge. Keine expliziten Section-Header —
          // Planet- vs Server-Icon differenzieren visuell schon.
          <div className="schnitt-table">
            {visibleWorlds.map((world) => (
              <WorldTile
                key={`world:${world.folder_name}`}
                world={world}
                isSelected={selectedIds.has(world.folder_name)}
                isLaunching={isLaunching}
                onToggleSelection={() => toggleSelection(world.folder_name)}
                onPlay={() => handlePlay(world)}
                onCopy={() => handleCopy(world)}
                onOpenFolder={() => handleOpenFolder(world)}
                onDelete={() => handleDelete(world)}
                menuOpen={hoverMenuId === world.folder_name}
                onMenuToggle={(open) => setHoverMenuId(open ? world.folder_name : null)}
              />
            ))}
            {visibleServers.map((server) => {
              const address = server.address ?? "";
              const pingState = address ? serverPings[address] : undefined;
              return (
                <ServerTile
                  key={`server:${address || server.name || ""}`}
                  server={server}
                  pingState={pingState}
                  isLaunching={isLaunching}
                  menuOpen={hoverMenuId === `server:${address}`}
                  onMenuToggle={(open) => setHoverMenuId(open ? `server:${address}` : null)}
                  onJoin={() => handleJoin(server)}
                  onReping={() => address && handleRepingServer(address)}
                />
              );
            })}
          </div>
        )}
      </div>

      <FloatingActionBar
        visible={selectedIds.size > 0}
        count={selectedIds.size}
        totalCount={visibleWorlds.length}
        accent={accentColor.value}
        allSelected={selectedIds.size === visibleWorlds.length && visibleWorlds.length > 0}
        onSelectAll={() => setSelectedIds(new Set(visibleWorlds.map(w => w.folder_name)))}
        onClear={() => setSelectedIds(new Set())}
        actions={fabActions}
        batchProgress={null}
      />
    </div>
  );
}

// ─── World Tile ─────────────────────────────────────────────────────────────
interface WorldTileProps {
  world: WorldInfo;
  isSelected: boolean;
  isLaunching: boolean;
  onToggleSelection: () => void;
  onPlay: () => void;
  onCopy: () => void;
  onOpenFolder: () => void;
  onDelete: () => void;
  menuOpen: boolean;
  onMenuToggle: (open: boolean) => void;
}

const WorldTile: React.FC<WorldTileProps> = ({
  world, isSelected, isLaunching, onToggleSelection,
  onPlay, onCopy, onOpenFolder, onDelete, menuOpen, onMenuToggle,
}) => {
  const { t } = useTranslation();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const displayName = world.display_name ?? world.folder_name;
  const lastPlayedIso = world.last_played ? new Date(world.last_played).toISOString() : null;
  const gameMode = world.game_mode ?? 0;
  const gameModeLabel = WorldService.getGameModeString(gameMode);
  const difficultyLabel = WorldService.getDifficultyString(world.difficulty ?? 0);
  const iconUrl = world.icon_path ? convertFileSrc(world.icon_path) : null;

  return (
    <div className="schnitt-row schnitt-welt" data-selected={isSelected || undefined}>
      <span className="schnitt-row-check">
        <CheckboxV2
          size="sm"
          checked={isSelected}
          onChange={() => onToggleSelection()}
          tooltip={isSelected ? t("profiles.v3.tile.deselect") : t("profiles.v3.tile.select")}
        />
      </span>

      <div className="schnitt-row-main">
        <span className="schnitt-row-icon">
          {iconUrl ? (
            <img src={iconUrl} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} />
          ) : (
            <Icon icon="solar:planet-linear" />
          )}
        </span>
        <div className="schnitt-row-name">
          <span className="schnitt-row-title" title={displayName}>{displayName}</span>
          <span className="schnitt-row-sub">
            <span>{gameModeLabel}</span>
            <span>{difficultyLabel}</span>
            {world.difficulty_locked && (
              <Tooltip content={t("worlds.difficulty_locked")}>
                <Icon icon="solar:lock-linear" className="schnitt-row-mark" />
              </Tooltip>
            )}
            {world.is_hardcore && (
              <span className="schnitt-welt-hardcore">
                <Icon icon="solar:heart-broken-linear" className="schnitt-row-mark" />
                Hardcore
              </span>
            )}
          </span>
        </div>
      </div>

      <div className="schnitt-row-version">
        <span className="schnitt-row-version-btn">{world.version_name || "—"}</span>
        <span className="schnitt-row-file">{formatRelativeTime(lastPlayedIso)}</span>
      </div>

      <div className="schnitt-row-actions">
        <button type="button" onClick={onPlay} disabled={isLaunching} className="schnitt-pill schnitt-pill--lg">
          {isLaunching && <Icon icon="svg-spinners:ring-resize" />}
          {t("profiles.play")}
        </button>
        <button
          ref={menuButtonRef}
          type="button"
          onClick={(e) => { e.stopPropagation(); onMenuToggle(!menuOpen); }}
          className="schnitt-row-menu"
          aria-label={t("profiles.moreOptions")}
          title={t("profiles.moreOptions")}
        >
          <Icon icon="solar:menu-dots-bold" />
        </button>
        <ThemedDropdown open={menuOpen} onClose={() => onMenuToggle(false)} width="w-52" triggerRef={menuButtonRef}>
          <ThemedDropdownItem icon="solar:copy-linear" onClick={() => { onCopy(); onMenuToggle(false); }}>
            {t("worlds.copy")}
          </ThemedDropdownItem>
          <ThemedDropdownItem icon="solar:folder-linear" onClick={() => { onOpenFolder(); onMenuToggle(false); }}>
            {t("profiles.v3.tile.openFolder")}
          </ThemedDropdownItem>
          <ThemedDropdownItem icon="solar:trash-bin-trash-linear" tone="danger" onClick={() => { onDelete(); onMenuToggle(false); }}>
            {t("profiles.v3.tile.delete")}
          </ThemedDropdownItem>
        </ThemedDropdown>
      </div>
    </div>
  );
};

// ─── Server Tile ────────────────────────────────────────────────────────────
interface ServerTileProps {
  server: ServerInfo;
  pingState: ServerPingInfo | "pending" | "error" | undefined;
  isLaunching: boolean;
  menuOpen: boolean;
  onMenuToggle: (open: boolean) => void;
  onJoin: () => void;
  onReping: () => void;
}

const latencyDotColor = (ms: number): string => {
  if (ms < 80)  return "bg-emerald-400";
  if (ms < 150) return "bg-white/50";
  if (ms < 250) return "bg-amber-400";
  return "bg-rose-400";
};
const latencyTextColor = (ms: number): string => {
  if (ms < 80)  return "text-emerald-400";
  if (ms < 150) return "text-white/60";
  if (ms < 250) return "text-amber-400";
  return "text-rose-400";
};

const ServerTile: React.FC<ServerTileProps> = ({ server, pingState, isLaunching, menuOpen, onMenuToggle, onJoin, onReping }) => {
  const { t } = useTranslation();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const name = server.name ?? server.address ?? "—";
  const address = server.address ?? "";
  const isPending = pingState === "pending";
  const isError = pingState === "error" || (pingState && typeof pingState === "object" && pingState.error);
  const ping = (pingState && typeof pingState === "object" && !pingState.error) ? pingState : null;

  // Favicon: ping liefert aktuelles (base64), fallback auf server.icon_base64 (aus servers.dat).
  const iconBase64 = ping?.favicon_base64 ?? server.icon_base64 ?? null;
  // MOTD: description_json hat Priority (enthaelt Chat-Component mit Farben),
  // description ist der plain-string-Fallback (oft ohne §-Codes).
  const motdInput = ping?.description_json ?? ping?.description ?? "";

  return (
    <div className="schnitt-row schnitt-welt" data-off={isError || undefined}>
      <span />
      <div className="schnitt-row-main">
        <span className="schnitt-row-icon">
          {iconBase64 ? <img src={`data:image/png;base64,${iconBase64}`} alt="" /> : <Icon icon="solar:server-linear" />}
        </span>
        <div className="schnitt-row-name">
          <span className="schnitt-row-title" title={name}>{name}</span>
          {isError ? (
            <span className="schnitt-row-sub">{t("profiles.v3.servers.offline")}</span>
          ) : isPending ? (
            <span className="schnitt-row-sub">
              <Icon icon="svg-spinners:ring-resize" />
              {t("profiles.v3.servers.pinging")}
            </span>
          ) : motdInput ? (
            <span
              className="schnitt-welt-motd line-clamp-2 whitespace-pre-line"
              dangerouslySetInnerHTML={{ __html: parseMotdToHtml(motdInput) }}
            />
          ) : null}
        </div>
      </div>

      <div className="schnitt-row-version">
        <span className="schnitt-row-version-btn">
          <span>{address || "—"}</span>
        </span>
        {ping && !isError && (
          <span className="schnitt-row-sub">
            {ping.players_online != null && ping.players_max != null && (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Icon icon="solar:users-group-rounded-linear" />
                {ping.players_online}/{ping.players_max}
              </span>
            )}
            {ping.latency_ms != null && (
              <span className={`inline-flex items-center gap-1 tabular-nums ${latencyTextColor(ping.latency_ms)}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${latencyDotColor(ping.latency_ms)}`} />
                {ping.latency_ms}ms
              </span>
            )}
            {ping.version_name && <span className="truncate">{ping.version_name}</span>}
          </span>
        )}
      </div>

      <div className="schnitt-row-actions">
        <button
          type="button"
          onClick={onJoin}
          disabled={!!isError || isLaunching || !address}
          className="schnitt-pill schnitt-pill--lg"
        >
          {isLaunching && <Icon icon="svg-spinners:ring-resize" />}
          {t("profiles.v3.servers.joinShort")}
        </button>
        <button
          ref={menuButtonRef}
          type="button"
          onClick={(e) => { e.stopPropagation(); onMenuToggle(!menuOpen); }}
          className="schnitt-row-menu"
          aria-label={t("profiles.moreOptions")}
          title={t("profiles.moreOptions")}
        >
          <Icon icon="solar:menu-dots-bold" />
        </button>
        <ThemedDropdown open={menuOpen} onClose={() => onMenuToggle(false)} width="w-52" triggerRef={menuButtonRef}>
          <ThemedDropdownItem icon="solar:refresh-linear" onClick={() => { onReping(); onMenuToggle(false); }}>
            {t("profiles.v3.servers.reping")}
          </ThemedDropdownItem>
          <ThemedDropdownItem
            icon="solar:clipboard-linear"
            onClick={() => { if (address) navigator.clipboard.writeText(address); onMenuToggle(false); }}
          >
            {t("profiles.v3.servers.copyAddress")}
          </ThemedDropdownItem>
        </ThemedDropdown>
      </div>
    </div>
  );
};
