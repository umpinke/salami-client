"use client";

import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";

import { CheckboxV2 } from "../ui/CheckboxV2";
import { Tooltip } from "../ui/Tooltip";
import { LauncherLogo } from "./LauncherLogo";
import { LauncherInstanceRow } from "./LauncherInstanceRow";
import { isSelectable } from "../../types/launcherImport";
import type { DetectedLauncher, ExternalInstanceRef } from "../../types/launcherImport";

export interface LauncherGroupSectionProps {
  launcher: DetectedLauncher;
  instances: ExternalInstanceRef[];
  visibleInstances: ExternalInstanceRef[];
  collapsed: boolean;
  phase: "idle" | "loading" | "ready" | "error";
  error: string | null;
  selected: string[];
  importedThisSession: Record<string, string>;
  onToggleCollapsed: () => void;
  onToggleLauncher: () => void;
  onToggleInstance: (instanceDir: string) => void;
  onOpenProfile: (profileId: string) => void;
  onRemove?: () => void;
  onRetry: () => void;
}

export function LauncherGroupSection({
  launcher,
  instances,
  visibleInstances,
  collapsed,
  phase,
  error,
  selected,
  importedThisSession,
  onToggleCollapsed,
  onToggleLauncher,
  onToggleInstance,
  onOpenProfile,
  onRemove,
  onRetry,
}: LauncherGroupSectionProps) {
  const { t } = useTranslation();

  const selectable = visibleInstances.filter((instance) =>
    isSelectable(instance, importedThisSession),
  );
  const selectedHere = selectable.filter((instance) =>
    selected.includes(instance.instanceDir),
  ).length;
  const allSelected = selectable.length > 0 && selectedHere === selectable.length;

  return (
    <div className="schnitt-dlg-group">
      <div onClick={onToggleCollapsed} className="group/head schnitt-dlg-group-head">
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-label={launcher.displayName}
          className="schnitt-dlg-group-arrow"
          onClick={(event) => {
            event.stopPropagation();
            onToggleCollapsed();
          }}
        >
          <Icon icon="solar:alt-arrow-right-linear" />
        </button>

        <div onClick={(event) => event.stopPropagation()} className="flex-shrink-0">
          <CheckboxV2
            size="sm"
            checked={allSelected}
            indeterminate={selectedHere > 0 && !allSelected}
            onChange={onToggleLauncher}
            disabled={phase === "error" || selectable.length === 0}
          />
        </div>

        <Tooltip content={launcher.instancesDir} position="top" wrapperClassName="flex-shrink-0">
          <LauncherLogo launcher={launcher.launcher} size="sm" />
        </Tooltip>

        <div className="min-w-0 flex-1">
          <span className="schnitt-dlg-name">
            {launcher.displayName}
          </span>
          {!launcher.autoDetected && (
            <span className="schnitt-dlg-hint ml-2">
              {t("profiles.launcherImport.added_by_you")}
            </span>
          )}
        </div>

        <span className="schnitt-dlg-hint flex-shrink-0">
          {t("profiles.launcherImport.instance_count", { count: launcher.instanceCount })}
        </span>

        {onRemove && (
          <Tooltip
            content={t("profiles.launcherImport.manual.remove")}
            position="top"
            wrapperClassName="flex-shrink-0"
          >
            <button
              onClick={(event) => {
                event.stopPropagation();
                onRemove();
              }}
              className="schnitt-icon-btn opacity-0 focus-visible:opacity-100 group-hover/head:opacity-100"
              aria-label={t("profiles.launcherImport.manual.remove")}
            >
              <Icon icon="lucide:x" />
            </button>
          </Tooltip>
        )}
      </div>

      {!collapsed && (
        <div className="schnitt-dlg-group-body">
          {phase === "loading" && (
            <div className="schnitt-dlg-hint flex items-center gap-2 px-3 py-3">
              <Icon icon="svg-spinners:ring-resize" className="h-3.5 w-3.5" />
              {t("profiles.launcherImport.loading_instances")}
            </div>
          )}

          {phase === "error" && (
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="schnitt-dlg-warn min-w-0 flex-1 truncate">
                {t("profiles.launcherImport.instances_failed", {
                  launcher: launcher.displayName,
                  error: error ?? "",
                })}
              </span>
              <button
                onClick={onRetry}
                className="schnitt-dlg-link"
              >
                {t("profiles.launcherImport.retry")}
              </button>
            </div>
          )}

          {phase === "ready" && visibleInstances.length === 0 && (
            <div className="schnitt-dlg-hint px-3 py-3">
              {instances.length === 0
                ? t("profiles.launcherImport.launcher_empty")
                : t("profiles.launcherImport.no_match_in_launcher")}
            </div>
          )}

          {visibleInstances.length > 0 && (
            <div>
              {visibleInstances.map((instance) => (
                <LauncherInstanceRow
                  key={instance.instanceDir}
                  instance={instance}
                  selected={selected.includes(instance.instanceDir)}
                  importedProfileId={importedThisSession[instance.instanceDir]}
                  onToggle={() => onToggleInstance(instance.instanceDir)}
                  onOpenProfile={onOpenProfile}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
