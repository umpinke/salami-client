import { useState, useEffect } from "react";
import { Icon } from "@iconify/react";
import { invoke } from "@tauri-apps/api/core";
import { toast } from "react-hot-toast";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n/i18n";
import { formatBytes, formatDecimal } from "../../utils/format-file-size";
import {
  listLauncherLogs,
  listCrashReports,
  listAllMcLogs,
  listProcessLogs,
  getLogFileContent,
  uploadLogToMclogs,
  type FileInfo,
} from "../../services/log-service";
import {
  listProfileBackups,
  restoreProfileBackup,
  type ProfileBackupInfo,
} from "../../services/profile-service";
import { useConfirmDialog } from "../../hooks/useConfirmDialog";
import { useProfileStore } from "../../store/profile-store";
import { useContentCacheStore } from "../../store/content-cache-store";
import { SettingsSection } from "../ui/settings/SettingsSection";
import { SettingRow } from "../ui/settings/SettingRow";
import { Select } from "../ui/Select";
import { useSettingsConfig } from "./settings/settings-context";
import { LOG_LEVELS, type LogLevel } from "../../types/launcherConfig";
import { logError } from '../../utils/logging-utils';
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { Button } from "../ui/buttons/Button";

export type DebugTab = "launcher" | "minecraft" | "process" | "crashes" | "testing";

export function getDebugTabs(t: (key: string) => string): { id: DebugTab; label: string }[] {
  return [
    { id: "launcher", label: t("debug.tabs.launcher") },
    { id: "minecraft", label: t("debug.tabs.minecraft") },
    { id: "process", label: t("debug.tabs.process") },
    { id: "crashes", label: t("debug.tabs.crashes") },
    { id: "testing", label: t("debug.tabs.testing") },
  ];
}

function getErrorMessage(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) {
    return (e as { message: string }).message;
  }
  return String(e);
}

const formatSize = (bytes: number) => (bytes === 0 ? "-" : formatBytes(bytes));

const formatDate = (timestamp: number) => {
  if (timestamp === 0) return "-";
  return new Date(timestamp * 1000).toLocaleString(i18n.language);
};

interface LogFileSectionProps {
  id: DebugTab;
  title: string;
  icon: string;
  crash?: boolean;
  loader: () => Promise<FileInfo[]>;
}

function LogFileSection({ id, title, icon, crash, loader }: LogFileSectionProps) {
  const { t } = useTranslation();
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadingFile, setUploadingFile] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const f = await loader();
        if (!cancelled) setFiles(f);
      } catch (e) {
        logError(`Failed to load files: ${e}`);
        if (!cancelled) setFiles([]);
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleUpload(file: FileInfo) {
    setUploadingFile(file.path);
    try {
      const content = await getLogFileContent(file.path);
      const url = await uploadLogToMclogs(content);
      await writeText(url);
      toast.success(t("debug.uploaded_copied"));
    } catch (e) {
      logError(`Failed to upload: ${e}`);
      toast.error(t("debug.upload_failed", { error: getErrorMessage(e) }));
    }
    setUploadingFile(null);
  }

  async function handleCopyContent(file: FileInfo) {
    try {
      const content = await getLogFileContent(file.path);
      await writeText(content);
      toast.success(t("debug.copied"));
    } catch (e) {
      logError(`Failed to copy: ${e}`);
      toast.error(t("debug.copy_failed", { error: getErrorMessage(e) }));
    }
  }

  return (
    <SettingsSection id={`settings-section-${id}`} title={title} icon={icon}>
      {loading ? (
        <LoadingSpinner size="sm" shadowDepth="none" message={t("common.loading")} className="py-6" />
      ) : files.length === 0 ? (
        <p className="look-set-hint look-set-none">{t("debug.no_files")}</p>
      ) : (
        <div className="look-set-files">
          {files.map((file) => (
            <div key={file.path} className="schnitt-row look-set-file">
              <Icon icon={crash ? "solar:danger-triangle-linear" : "solar:document-text-linear"} />
              <div className="look-set-file-name">
                <span title={file.name}>{file.name}</span>
                <small title={file.path}>{file.path}</small>
              </div>
              <small>{formatSize(file.size)}</small>
              <small className="look-set-file-date">{formatDate(file.modified)}</small>
              <div className="schnitt-tools schnitt-tools--sm">
                <button onClick={() => handleCopyContent(file)} title={t("debug.copy_content")} aria-label={t("debug.copy_content")}>
                  <Icon icon="solar:copy-linear" />
                </button>
                <button
                  onClick={() => handleUpload(file)}
                  disabled={uploadingFile === file.path}
                  title={t("debug.upload_mclogs")}
                  aria-label={t("debug.upload_mclogs")}
                >
                  <Icon icon={uploadingFile === file.path ? "svg-spinners:ring-resize" : "solar:upload-linear"} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </SettingsSection>
  );
}

export function DebugSection() {
  const { t } = useTranslation();
  const { tempConfig, setTempConfig, saving } = useSettingsConfig();

  return (
    <div className="space-y-6">
      <SettingsSection id="settings-section-log-level" title={t("debug.log_level.title")} icon="solar:tuning-2-linear">
        <SettingRow label={t("debug.log_level.label")} description={t("debug.log_level.tooltip")} disabled={saving}>
          <div className="w-40">
            <Select
              value={tempConfig?.log_level ?? "debug"}
              onChange={(value) => tempConfig && setTempConfig({ ...tempConfig, log_level: value as LogLevel })}
              options={LOG_LEVELS.map((level) => ({ value: level, label: t(`debug.log_level.${level}`) }))}
              size="sm"
              disabled={saving}
            />
          </div>
        </SettingRow>
      </SettingsSection>
      <LogFileSection id="launcher" title={t("debug.tabs.launcher")} icon="solar:document-text-linear" loader={listLauncherLogs} />
      <LogFileSection id="minecraft" title={t("debug.tabs.minecraft")} icon="solar:document-text-linear" loader={listAllMcLogs} />
      <LogFileSection id="process" title={t("debug.tabs.process")} icon="solar:document-text-linear" loader={listProcessLogs} />
      <LogFileSection id="crashes" title={t("debug.tabs.crashes")} icon="solar:danger-triangle-linear" crash loader={listCrashReports} />

      <SettingsSection id="settings-section-testing" title={t("debug.tabs.testing")} icon="solar:test-tube-linear">
        <TestingPanel />
      </SettingsSection>
    </div>
  );
}

interface ModCacheCleanupStats {
  scanned: number;
  deleted: string[];
  freed_bytes: number;
  failed: string[];
  skipped_empty_keepset: boolean;
}

interface CacheClearStats {
  rows_deleted: number;
  bytes_before: number;
  bytes_after: number;
}

function TestingPanel() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [filenames, setFilenames] = useState<string[] | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [cleanStats, setCleanStats] = useState<ModCacheCleanupStats | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [backups, setBackups] = useState<ProfileBackupInfo[] | null>(null);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [restoringPath, setRestoringPath] = useState<string | null>(null);
  const { confirm, confirmDialog } = useConfirmDialog();
  const fetchProfiles = useProfileStore((s) => s.fetchProfiles);

  async function loadBackups() {
    setLoadingBackups(true);
    try {
      const result = await listProfileBackups();
      setBackups(result);
    } catch (e) {
      logError(`Failed to list profile backups: ${e}`);
      toast.error(t("settings.backups.load_failed", { error: getErrorMessage(e) }));
    }
    setLoadingBackups(false);
  }

  async function handleRestore(backup: ProfileBackupInfo) {
    const date = new Date(backup.backup_time * 1000).toLocaleString(i18n.language);
    const ok = await confirm({
      title: t("settings.backups.restore_confirm_title"),
      message: t("settings.backups.restore_confirm_message", {
        date,
        count: backup.profile_count,
      }),
      confirmText: t("settings.backups.restore"),
      cancelText: t("common.cancel"),
      type: "warning",
      fullscreen: true,
    });
    if (!ok) return;
    setRestoringPath(backup.path);
    try {
      await restoreProfileBackup(backup.path);
      await fetchProfiles();
      await loadBackups();
      toast.success(t("settings.backups.restored", { count: backup.profile_count, date }));
    } catch (e) {
      logError(`Failed to restore profile backup: ${e}`);
      toast.error(t("settings.backups.restore_failed", { error: getErrorMessage(e) }));
    }
    setRestoringPath(null);
  }

  async function runExpectedCacheFilenames() {
    setLoading(true);
    try {
      const result = await invoke<string[]>("debug_list_expected_cache_filenames");
      setFilenames(result);
      toast.success(t("debug.testing.keepset_result", { count: result.length }));
    } catch (e) {
      logError(`Failed to list expected cache filenames: ${e}`);
      toast.error(t("debug.testing.failed", { error: getErrorMessage(e) }));
    }
    setLoading(false);
  }

  async function runCleanModCache() {
    setCleaning(true);
    try {
      const stats = await invoke<ModCacheCleanupStats>("clean_mod_cache_command");
      setCleanStats(stats);
      if (stats.skipped_empty_keepset) {
        toast.error(t("debug.testing.clean_skipped"));
      } else {
        const mb = formatDecimal(stats.freed_bytes / (1024 * 1024));
        toast.success(t("debug.testing.clean_result", { count: stats.deleted.length, mb }));
      }
    } catch (e) {
      logError(`Failed to clean mod_cache: ${e}`);
      toast.error(t("debug.testing.failed", { error: getErrorMessage(e) }));
    }
    setCleaning(false);
  }

  async function runClearContentCache() {
    const ok = await confirm({
      title: t("debug.testing.clear_cache_confirm_title"),
      message: t("debug.testing.clear_cache_confirm_message"),
      confirmText: t("debug.testing.clear_cache"),
      cancelText: t("common.cancel"),
      type: "warning",
      fullscreen: true,
    });
    if (!ok) return;

    setClearingCache(true);
    try {
      const stats = await invoke<CacheClearStats>("clear_content_cache_command");

      useContentCacheStore.setState({
        entries: {},
        modpackVersions: {},
        modrinthTags: null,
        diskSizes: {},
      });

      const mb = formatDecimal((stats.bytes_before - stats.bytes_after) / (1024 * 1024));
      toast.success(
        t("debug.testing.clear_cache_result", { count: stats.rows_deleted, mb }),
      );
    } catch (e) {
      logError(`Failed to clear the content cache: ${e}`);
      toast.error(t("debug.testing.failed", { error: getErrorMessage(e) }));
    }
    setClearingCache(false);
  }

  return (
    <div>
      {/* Salami: die Keep-Set-Liste ist ein Entwickler-Werkzeug – nur im Dev-Build */}
      {import.meta.env.DEV && (<>
      <SettingRow label={t("debug.testing.keepset_title")} description={t("debug.testing.keepset_desc")}>
        <Button
          size="sm"
          onClick={runExpectedCacheFilenames}
          disabled={loading}
          title="Run debug_list_expected_cache_filenames"
          icon={<Icon icon={loading ? "svg-spinners:ring-resize" : "solar:play-linear"} />}
        >
          {t("debug.testing.run")}
        </Button>
      </SettingRow>

      {filenames !== null && (
        <div className="look-set-results-list">
          <p className="look-set-hint">
            {t("debug.testing.filenames_count", { count: filenames.length })}
          </p>
          {filenames.length === 0 ? (
            <p className="look-set-hint">{t("debug.testing.empty")}</p>
          ) : (
            <div className="max-h-96 overflow-y-auto custom-scrollbar">
              {filenames.map((name) => (
                <div key={name} className="look-set-mono">
                  {name}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      </>)}

      <SettingRow label={t("debug.testing.clean_title")} description={t("debug.testing.clean_desc")}>
        <Button
          size="sm" variant="destructive"
          onClick={runCleanModCache}
          disabled={cleaning}
          title={t("debug.testing.clean_desc")}
          icon={<Icon icon={cleaning ? "svg-spinners:ring-resize" : "solar:trash-bin-trash-linear"} />}
        >
          {t("debug.testing.clean")}
        </Button>
      </SettingRow>

      <SettingRow label={t("debug.testing.clear_cache_title")} description={t("debug.testing.clear_cache_desc")}>
        <Button
          size="sm"
          onClick={runClearContentCache}
          disabled={clearingCache}
          title={t("debug.testing.clear_cache_desc")}
          icon={<Icon icon={clearingCache ? "svg-spinners:ring-resize" : "solar:refresh-linear"} />}
        >
          {t("debug.testing.clear_cache")}
        </Button>
      </SettingRow>

      {cleanStats !== null && (
        <div className="look-set-results-list">
          <p className="look-set-hint">
            {t("debug.testing.stats", {
              scanned: cleanStats.scanned,
              deleted: cleanStats.deleted.length,
              failed: cleanStats.failed.length,
              mb: formatDecimal(cleanStats.freed_bytes / (1024 * 1024)),
            })}
            {cleanStats.skipped_empty_keepset && t("debug.testing.stats_skipped")}
          </p>
          {cleanStats.deleted.length === 0 ? (
            <p className="look-set-hint">{t("debug.testing.no_orphans")}</p>
          ) : (
            <div className="max-h-96 overflow-y-auto custom-scrollbar">
              {cleanStats.deleted.map((name) => (
                <div key={name} className="look-set-mono">
                  {name}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <SettingRow label={t("settings.backups.title")} description={t("settings.backups.description")}>
        <Button
          size="sm"
          onClick={loadBackups}
          disabled={loadingBackups}
          title={t("settings.backups.description")}
          icon={<Icon icon={loadingBackups ? "svg-spinners:ring-resize" : "solar:list-linear"} />}
        >
          {t("settings.backups.load")}
        </Button>
      </SettingRow>

      {backups !== null && (
        <div className="look-set-results-list">
          <p className="look-set-hint">
            {t("settings.backups.count", { count: backups.length })}
          </p>
          {backups.length === 0 ? (
            <p className="look-set-hint">
              {t("settings.backups.empty")}
            </p>
          ) : (
            <div className="max-h-96 overflow-y-auto custom-scrollbar">
              {backups.map((b) => (
                <div key={b.path} className="schnitt-row look-set-file" data-kind="backup">
                  <Icon icon="solar:archive-linear" />
                  <div className="look-set-file-name">
                    <span>{new Date(b.backup_time * 1000).toLocaleString(i18n.language)}</span>
                    <small>
                      {t("settings.backups.meta", {
                        count: b.profile_count,
                        size: formatDecimal(b.file_size / 1024),
                      })}
                    </small>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => handleRestore(b)}
                    disabled={restoringPath !== null}
                    icon={<Icon icon={restoringPath === b.path ? "svg-spinners:ring-resize" : "solar:restart-linear"} />}
                  >
                    {t("settings.backups.restore")}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {confirmDialog}
    </div>
  );
}
