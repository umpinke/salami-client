"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@iconify/react";

import { Button } from "../ui/buttons/Button";
import { listOpenApps, type OpenApp } from "../../services/clip-service";
import type { OtherGame } from "../../types/launcherConfig";
import { cn } from "../../lib/utils";

interface Props {
  value: OtherGame | null;
  onChange: (game: OtherGame | null) => void;
  disabled: boolean;
  t: (key: string, options?: Record<string, unknown>) => string;
}

export function GamePicker({ value, onChange, disabled, t }: Props) {
  const [apps, setApps] = useState<OpenApp[] | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setApps(await listOpenApps());
    } catch (e) {
      console.error("Could not list the open programs", e);
      setApps([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const rows: OpenApp[] = apps ? [...apps] : [];
  const chosenIsOpen =
    value && rows.some((app) => app.executable === value.executable);
  if (value && !chosenIsOpen) {
    rows.unshift({ pid: 0, executable: value.executable, name: value.name });
  }

  return (
    <div
      className={cn("look-set-games", disabled && "opacity-50")}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="look-set-hint">{t("settings.clips.games.open")}</p>
        <Button
          variant="ghost"
          size="xs"
          onClick={() => void refresh()}
          disabled={disabled || loading}
          icon={
            <Icon
              icon={loading ? "svg-spinners:ring-resize" : "solar:refresh-linear"}
              className="w-4 h-4"
            />
          }
        >
          {t("settings.clips.games.refresh")}
        </Button>
      </div>

      <div className="-mx-2.5 max-h-64 overflow-y-auto px-2.5 custom-scrollbar">
        <Row
          icon="solar:close-circle-linear"
          name={t("settings.clips.games.none")}
          detail={t("settings.clips.games.none.description")}
          selected={value === null}
          disabled={disabled}
          onSelect={() => onChange(null)}
        />

        {rows.map((app) => (
          <Row
            key={app.executable}
            icon="solar:gamepad-linear"
            name={app.name}
            detail={
              app.pid === 0
                ? t("settings.clips.games.closed", { executable: app.executable })
                : app.executable
            }
            selected={value?.executable === app.executable}
            disabled={disabled}
            onSelect={() =>
              onChange({ executable: app.executable, name: app.name })
            }
          />
        ))}

        {apps !== null && apps.length === 0 && (
          <p className="look-set-hint py-3">
            {t("settings.clips.games.empty")}
          </p>
        )}
      </div>
    </div>
  );
}

function Row({
  icon,
  name,
  detail,
  selected,
  disabled,
  onSelect,
}: {
  icon: string;
  name: string;
  detail: string;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={selected}
      data-selected={selected || undefined}
      className="look-set-pick"
    >
      <span className="look-set-radio" />
      <Icon icon={icon} />
      <span className="look-set-pick-text">
        <span>{name}</span>
        <small>{detail}</small>
      </span>
    </button>
  );
}
