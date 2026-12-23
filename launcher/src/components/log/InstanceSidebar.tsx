import { useState, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen, emitTo, type UnlistenFn } from "@tauri-apps/api/event";
import { useProcessStore, getProcessStatus, ProcessMetrics } from "../../store/useProcessStore";
import { useLaunchStateStore, LaunchState } from "../../store/launch-state-store";
import { ProcessMetadata, ProcessState } from "../../types/processState";
import { EventType } from "../../types/events";
import * as ProcessService from "../../services/process-service";
import { usePlayerAvatar } from "../../hooks/usePlayerAvatar";
import { requireMinecraftAccount } from "../../lib/require-account";
import { handleIconImgLoad } from "../profiles/IconPicker";

type InstanceStatus = "running" | "idle" | "crashed" | "starting" | "stopping";

interface InstanceData {
  id: string;
  profileId: string;
  name: string;
  version: string;
  loader: string;
  loaderVersion?: string;
  status: InstanceStatus;
  modCount: number;
  startTime: number;
  endTime?: number; // For stopped instances - when the process ended
  memoryUsage: number;
  memoryMax: number;
  cpuUsage: number;
  profileImageUrl?: string;
  accountUuid?: string;
  accountName?: string;
}

// Format memory
const formatMemory = (bytes: number): string => {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(1)}GB`;
  }
  return `${Math.round(mb)}MB`;
};

// Convert file path to asset URL if needed
const toAssetUrl = (pathOrUrl: string | undefined): string | undefined => {
  if (!pathOrUrl) return undefined;
  // URLs and data URIs don't need conversion
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://") ||
      pathOrUrl.startsWith("data:") || pathOrUrl.startsWith("asset://")) {
    return pathOrUrl;
  }
  // File paths need to be converted
  return convertFileSrc(pathOrUrl);
};

// Format elapsed time
const formatElapsedTime = (startTime: number, currentTime: number): string => {
  const elapsed = Math.floor((currentTime - startTime) / 1000);
  if (elapsed < 0) return "0:00";

  const hours = Math.floor(elapsed / 3600);
  const minutes = Math.floor((elapsed % 3600) / 60);
  const seconds = elapsed % 60;

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
};

// Convert ProcessMetadata to InstanceData
function processToInstance(process: ProcessMetadata, metrics?: ProcessMetrics, endTime?: number): InstanceData {
  const startTimeMs = new Date(process.start_time).getTime();
  // Convert memory_max_mb (MB) to bytes for consistency with memoryUsage
  const memoryMaxBytes = (process.memory_max_mb || 4096) * 1024 * 1024;

  return {
    id: process.id,
    profileId: process.profile_id,
    name: process.profile_name || "Unknown Profile",
    version: process.minecraft_version || "Unknown",
    loader: process.modloader?.toLowerCase() || "vanilla",
    loaderVersion: process.modloader_version || undefined,
    status: getProcessStatus(process.state),
    modCount: 0, // Will be fetched from profile if needed
    startTime: startTimeMs,
    endTime: endTime,
    memoryUsage: metrics?.memoryBytes || 0,
    memoryMax: memoryMaxBytes,
    cpuUsage: metrics?.cpuPercent || 0,
    profileImageUrl: process.profile_image_url || undefined,
    accountUuid: process.account_uuid || undefined,
    accountName: process.account_name || undefined,
  };
}


/** Farbe des Zustands: grün läuft, gelb startet oder stoppt, rot abgestürzt. */
const getStatusColor = (status: InstanceStatus): string => {
  switch (status) {
    case "running": return "var(--schnitt-online)";
    case "starting":
    case "stopping": return "var(--schnitt-warnung)";
    case "crashed": return "var(--schnitt-fehler)";
    default: return "var(--schnitt-matt)";
  }
};

// Instance Item Component - allows using hooks for each instance
interface InstanceItemProps {
  instance: InstanceData;
  isSelected: boolean;
  currentTime: number;
  onSelect: () => void;
  onOpenProfile: () => void;
}

function InstanceItem({
  instance,
  isSelected,
  currentTime,
  onSelect,
  onOpenProfile,
}: InstanceItemProps) {
  const { t } = useTranslation();
  const statusColor = getStatusColor(instance.status);

  // Get avatar for the account
  const avatarUrl = usePlayerAvatar({
    uuid: instance.accountUuid,
    size: 16,
    overlay: true,
  });

  return (
    <div data-active={isSelected || undefined} className="look-log-instance">
      <button type="button" className="look-log-instance-pick" aria-pressed={isSelected} onClick={onSelect}>
        <span className="schnitt-dlg-media">
          {instance.profileImageUrl ? (
            <img src={toAssetUrl(instance.profileImageUrl)} alt="" onLoad={handleIconImgLoad} />
          ) : (
            <Icon icon="mdi:minecraft" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="schnitt-dlg-name block truncate" title={instance.name}>{instance.name}</span>
          <span className="schnitt-dlg-hint flex items-center gap-1.5">
            {avatarUrl && <img src={avatarUrl} alt="" className="h-3.5 w-3.5 rounded-sm" style={{ imageRendering: "pixelated" }} />}
            {instance.accountName && <span className="truncate">{instance.accountName}</span>}
            <span className="flex flex-none items-center gap-1.5 tabular-nums" style={{ color: statusColor }}>
              {instance.status === "starting" ? (
                <Icon icon="svg-spinners:ring-resize" className="h-3.5 w-3.5" />
              ) : instance.status === "crashed" ? (
                <Icon icon="solar:danger-triangle-linear" className="h-3.5 w-3.5" />
              ) : (
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
              )}
              {formatElapsedTime(instance.startTime, instance.endTime || currentTime)}
            </span>
          </span>
        </span>
      </button>
      <span className="schnitt-tools schnitt-tools--sm">
        <button type="button" onClick={onOpenProfile} title={t('logs.open_profile')} aria-label={t('logs.open_profile')}>
          <Icon icon="solar:settings-linear" />
        </button>
      </span>
    </div>
  );
}

interface InstanceSidebarProps {
  selectedInstanceId?: string;
  onSelectInstance?: (id: string) => void;
}

export function InstanceSidebar({
  selectedInstanceId,
  onSelectInstance,
}: InstanceSidebarProps) {
  const { t } = useTranslation();
  const [currentTime, setCurrentTime] = useState(Date.now());
  // Track processes user has requested to stop - show START immediately
  const [stoppingProcessIds, setStoppingProcessIds] = useState<Set<string>>(new Set());

  // Get processes from store
  const { processes, stoppedProcesses, processEndTimes, metrics, fetchProcesses, stopProcess, isLoading } = useProcessStore();

  // Get launch state store for launch feedback
  const { getProfileState, initiateButtonLaunch, finalizeButtonLaunch } = useLaunchStateStore();

  // Get launcher log functions
  const { addLauncherLog, clearLauncherLogs, clearLogs } = useProcessStore();

  // Fetch processes on mount
  useEffect(() => {
    fetchProcesses();

    // Refresh processes periodically
    const interval = setInterval(() => {
      fetchProcesses();
    }, 5000);

    return () => clearInterval(interval);
  }, [fetchProcesses]);

  // Update timer every second
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Listen for launch status events to update button UI (launcher logs are handled in useProcessEvents)
  const eventListenerRef = useRef<UnlistenFn | null>(null);
  useEffect(() => {
    let isSubscribed = true;

    const setupListener = async () => {
      eventListenerRef.current = await listen<{
        event_type: string;
        target_id: string | null;
        message: string;
      }>("state_event", (event) => {
        if (!isSubscribed) return;

        const payload = event.payload;
        const profileId = payload.target_id;

        if (!profileId) return;

        // Handle launch status events for button UI only
        if (payload.event_type === EventType.LaunchSuccessful) {
          finalizeButtonLaunch(profileId);
        } else if (payload.event_type === EventType.Error) {
          finalizeButtonLaunch(profileId, payload.message || "Error");
        }
      });
    };

    setupListener();

    return () => {
      isSubscribed = false;
      if (eventListenerRef.current) {
        eventListenerRef.current();
      }
    };
  }, [finalizeButtonLaunch]);

  // Convert processes to instance data (merge running + stopped)
  const instances = useMemo(() => {
    // Running processes from backend
    const runningInstances = processes
      .filter((p) => {
        const status = getProcessStatus(p.state);
        return status === "running" || status === "starting" || status === "stopping";
      })
      .map((p) => processToInstance(p, metrics.get(p.id)));

    // Stopped processes (frontend-only retention) - include endTime for timer
    const stoppedInstances = Array.from(stoppedProcesses.values())
      .filter((p) => !processes.find((running) => running.id === p.id)) // Don't duplicate
      .map((p) => processToInstance(p, undefined, processEndTimes.get(p.id)));

    // Merge and sort by profileId to keep stable position
    return [...runningInstances, ...stoppedInstances].sort((a, b) =>
      a.profileId.localeCompare(b.profileId)
    );
  }, [processes, stoppedProcesses, processEndTimes, metrics]);

  // Clean up stoppingProcessIds when process is no longer running
  useEffect(() => {
    if (stoppingProcessIds.size > 0) {
      const runningIds = new Set(processes.map(p => p.id));
      const stillStopping = new Set(
        [...stoppingProcessIds].filter(id => runningIds.has(id))
      );
      if (stillStopping.size !== stoppingProcessIds.size) {
        setStoppingProcessIds(stillStopping);
      }
    }
  }, [processes, stoppingProcessIds]);

  // Auto-select first instance if none selected
  useEffect(() => {
    if (!selectedInstanceId && instances.length > 0) {
      onSelectInstance?.(instances[0].id);
    }
  }, [instances, selectedInstanceId, onSelectInstance]);

  // Get selected instance
  const selectedInstance = instances.find((i) => i.id === selectedInstanceId);

  const handleStopProcess = (processId: string) => {
    // Mark as stopping immediately - UI will show START button right away
    setStoppingProcessIds(prev => new Set(prev).add(processId));

    // Fire and forget - don't wait for process to stop
    stopProcess(processId).catch((error) => {
      console.error("Failed to stop process:", error);
    });
  };

  const handleOpenFolder = async (profileId: string) => {
    try {
      await invoke("open_profile_folder", { profileId });
    } catch (error) {
      console.error("Failed to open folder:", error);
    }
  };

  const handleLaunchProfile = async (profileId: string) => {
    // Check if already launching
    const profileState = getProfileState(profileId);
    if (profileState.isButtonLaunching) {
      return;
    }

    // No account means the backend would reject this with NoCredentialsError —
    // prompt for sign-in instead and resume once it is done.
    const signedIn = requireMinecraftAccount({
      profileName: instances.find((i) => i.profileId === profileId)?.name,
      onAuthenticated: () => handleLaunchProfile(profileId),
    });
    if (!signedIn) return;

    // Note: We allow multiple instances of the same profile to run simultaneously
    // Each will have its own process ID and can be stopped independently

    // Clear old logs before starting new launch
    clearLauncherLogs(profileId);
    // Also clear old MC logs from stopped processes with same profile
    for (const [processId, stoppedProcess] of stoppedProcesses) {
      if (stoppedProcess.profile_id === profileId) {
        clearLogs(processId);
      }
    }

    // Start launch with visual feedback
    initiateButtonLaunch(profileId);

    try {
      await ProcessService.launch(profileId);
      // Launch initiated successfully - status updates will come from events
    } catch (error) {
      console.error("Failed to launch profile:", error);
      const errorMsg = typeof error === "string" ? error : (error as Error).message || t('launch.error.unknown');
      finalizeButtonLaunch(profileId, errorMsg);
    }
  };

  return (
    <div className="look-log-sidebar h-full flex flex-col">
      {/* Header */}
      <h2 className="look-log-side-title">{t('instances.title')}</h2>

      {/* Instance List */}
      <div className="flex-1 overflow-y-auto custom-scrollbar">
        {isLoading && instances.length === 0 ? (
          <div className="schnitt-dlg-wait">
            <Icon icon="svg-spinners:ring-resize" />
            <span>{t('instances.loading')}</span>
          </div>
        ) : instances.length === 0 ? (
          <p className="schnitt-dlg-hint px-4 py-3">{t('instances.no_active')}</p>
        ) : (
          instances.map((instance) => (
            <InstanceItem
              key={instance.id}
              instance={instance}
              isSelected={selectedInstanceId === instance.id}
              currentTime={currentTime}
              onSelect={() => onSelectInstance?.(instance.id)}
              onOpenProfile={async () => {
                try {
                  // Emit event to main window for navigation
                  await emitTo("main", "navigate-to-profile", { profileId: instance.profileId });
                  // Focus the main window
                  await invoke("focus_main_window");
                } catch (error) {
                  console.error("Failed to open profile in main window:", error);
                }
              }}
            />
          ))
        )}
      </div>

      {/* Actions Footer - for selected instance */}
      {selectedInstance && (
        <div className="look-log-side-foot">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <span className="schnitt-dlg-name truncate" title={selectedInstance.name}>{selectedInstance.name}</span>
            <span className="schnitt-dlg-hint tabular-nums" style={{ color: getStatusColor(selectedInstance.status) }}>
              {formatElapsedTime(selectedInstance.startTime, selectedInstance.endTime || currentTime)}
            </span>
          </div>

          {/* Resource Bars - only for running instances with metrics */}
          {selectedInstance.status === "running" && selectedInstance.memoryUsage > 0 && (
            <div className="mb-4 flex gap-4">
              <UsageBar
                label="RAM"
                value={formatMemory(selectedInstance.memoryUsage)}
                percent={(selectedInstance.memoryUsage / selectedInstance.memoryMax) * 100}
              />
              <UsageBar label="CPU" value={`${Math.round(selectedInstance.cpuUsage)}%`} percent={selectedInstance.cpuUsage} />
            </div>
          )}

          <div className="flex items-center gap-1.5">
            {/* Stop/Restart Toggle */}
            {(selectedInstance.status === "running" || selectedInstance.status === "starting") &&
             !stoppingProcessIds.has(selectedInstance.id) ? (
              <button
                onClick={() => handleStopProcess(selectedInstance.id)}
                className="look-btn look-btn--destructive h-9 flex-1 px-3.5 text-sm"
              >
                <Icon icon="solar:stop-bold" className="h-4 w-4" />
                {t('instances.stop')}
              </button>
            ) : (selectedInstance.status === "crashed" || selectedInstance.status === "idle" || stoppingProcessIds.has(selectedInstance.id)) && (() => {
              const launchState = getProfileState(selectedInstance.profileId);
              const isLaunching = launchState.isButtonLaunching;

              return isLaunching ? (
                <button
                  onClick={async () => {
                    try {
                      await ProcessService.abort(selectedInstance.profileId);
                      finalizeButtonLaunch(selectedInstance.profileId, "Aborted");
                      addLauncherLog(selectedInstance.profileId, "✗ Launch aborted by user");
                    } catch (error) {
                      console.error("Failed to abort launch:", error);
                    }
                  }}
                  className="look-btn look-btn--destructive h-9 flex-1 px-3.5 text-sm"
                >
                  <Icon icon="solar:stop-bold" className="h-4 w-4" />
                  {t('instances.stop')}
                </button>
              ) : (
                <button
                  onClick={() => handleLaunchProfile(selectedInstance.profileId)}
                  className="look-btn look-btn--secondary h-9 flex-1 px-3.5 text-sm"
                >
                  <Icon icon="solar:play-bold" className="h-4 w-4" />
                  {t('instances.start')}
                </button>
              );
            })()}

            {/* Open Folder Button */}
            <button
              onClick={() => handleOpenFolder(selectedInstance.profileId)}
              className="schnitt-icon-btn"
              title={t('logs.open_folder')}
              aria-label={t('logs.open_folder')}
            >
              <Icon icon="solar:folder-open-linear" />
            </button>

            {/* Popout Log Window Button */}
            <button
              onClick={async () => {
                await invoke("open_single_log_window", {
                  instanceId: selectedInstance.id,
                  instanceName: selectedInstance.name,
                  profileId: selectedInstance.profileId,
                  accountName: selectedInstance.accountName,
                  startTime: selectedInstance.startTime
                });
              }}
              className="schnitt-icon-btn"
              title={t('logs.pop_out')}
              aria-label={t('logs.pop_out')}
            >
              <Icon icon="lucide:external-link" />
            </button>
          </div>
        </div>
      )}

      {/* Status Footer */}
      <div className="look-log-side-count">
        {instances.filter((i) => i.status === "running").length} {t('instances.running')}
      </div>
    </div>
  );
}

/** Balken für Speicher und Prozessor; ab 80 % rot. */
function UsageBar({ label, value, percent }: { label: string; value: string; percent: number }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="schnitt-dlg-hint mb-1.5 flex justify-between tabular-nums">
        <span>{label}</span>
        <span>{value}</span>
      </div>
      <span className="schnitt-bar">
        <span style={{ width: `${Math.min(percent, 100)}%`, background: percent > 80 ? "var(--schnitt-fehler)" : undefined }} />
      </span>
    </div>
  );
}
