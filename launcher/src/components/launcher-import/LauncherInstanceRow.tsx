"use client";

import { useTranslation } from "react-i18next";
import { convertFileSrc } from "@tauri-apps/api/core";

import { CheckboxV2 } from "../ui/CheckboxV2";
import { Tooltip } from "../ui/Tooltip";
import { Button } from "../ui/buttons/Button";
import { loaderIconSrc, loaderLabel } from "../../lib/loader-icons";
import { formatRelativeTime } from "../../utils/format-relative-time";
import type { ExternalInstanceRef } from "../../types/launcherImport";

export interface LauncherInstanceRowProps {
  instance: ExternalInstanceRef;
  selected: boolean;
  importedProfileId?: string;
  onToggle: () => void;
  onOpenProfile: (profileId: string) => void;
}

export function LauncherInstanceRow({
  instance,
  selected,
  importedProfileId,
  onToggle,
  onOpenProfile,
}: LauncherInstanceRowProps) {
  const { t } = useTranslation();

  const unsupported = instance.unsupported
    ? t(`profiles.launcherImport.card.unsupported_${instance.unsupported}`)
    : null;
  const disabled = Boolean(unsupported) || Boolean(importedProfileId);

  const version = instance.gameVersion ?? t("profiles.launcherImport.card.unknown_version");
  const subtitle = [
    instance.name.trim() !== version ? version : null,
    loaderLabel(instance.loader),
    instance.modCount != null
      ? t("profiles.launcherImport.card.mod_count", { count: instance.modCount })
      : null,
    instance.lastPlayed
      ? t("profiles.launcherImport.card.last_played", {
          time: formatRelativeTime(instance.lastPlayed),
        })
      : t("profiles.launcherImport.card.never_played"),
  ]
    .filter(Boolean)
    .join("  ·  ");

  const row = (
    <div
      onClick={disabled ? undefined : onToggle}
      className={`schnitt-dlg-check ${disabled ? "opacity-50" : "cursor-pointer"}`}
    >
      <div onClick={(event) => event.stopPropagation()} className="flex-shrink-0">
        <CheckboxV2 size="sm" checked={selected} disabled={disabled} onChange={onToggle} />
      </div>

      <div className="relative h-9 w-9 flex-shrink-0">
        <div className="schnitt-dlg-media h-full w-full">
          <img
            src={instance.iconPath ? convertFileSrc(instance.iconPath) : loaderIconSrc(instance.loader)}
            alt=""
            className="h-full w-full object-cover"
            onError={(event) => {
              event.currentTarget.src = loaderIconSrc(instance.loader);
            }}
          />
        </div>
        {instance.iconPath && (
          <img
            src={loaderIconSrc(instance.loader)}
            alt=""
            className="absolute -bottom-1 -right-1 h-4 w-4 rounded-sm bg-black/80 p-px ring-1 ring-black/60"
          />
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <span
          className={`schnitt-dlg-name truncate ${
            unsupported ? "line-through" : ""
          }`}
          title={instance.name}
        >
          {instance.name}
        </span>
        <span className="schnitt-dlg-hint truncate">{subtitle}</span>
      </div>

      {importedProfileId && (
        <Button
          variant="ghost"
          size="sm"
          onClick={(event) => {
            event.stopPropagation();
            onOpenProfile(importedProfileId);
          }}
        >
          {t("profiles.launcherImport.card.open_profile")}
        </Button>
      )}
    </div>
  );

  if (unsupported) {
    return (
      <Tooltip content={unsupported} position="top" wrapperClassName="w-full">
        {row}
      </Tooltip>
    );
  }

  return row;
}
