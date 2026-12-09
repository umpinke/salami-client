"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { SettingsSection } from "../ui/settings/SettingsSection";
import { SettingRow } from "../ui/settings/SettingRow";
import { ToggleSwitch } from "../ui/ToggleSwitch";
import { Button } from "../ui/buttons/Button";
import { useConfirmDialog } from "../../hooks/useConfirmDialog";
import { useSettingsConfig, useSettingsKeywords } from "../tabs/settings/settings-context";
import { DeliLabel } from "../../themes/salami/SalamiStage";
import { openExternalUrl } from "../../services/tauri-service";
import {
  HORIZON_URL,
  RUST_BETA_MC_VERSION,
  SALAMI_RUST_URL,
  RustBetaService,
  errorText,
  useRustBetaStore,
  type RustBetaStatus,
} from "./rust-beta-service";
import "./i18n";

const CATCHES = ["unofficial", "version", "mods", "bugs", "servers", "worlds", "download", "gpu"] as const;

/** „Rust BETA“-Etikett neben dem Namen. */
export function RustBetaTitle({ title }: { title: string }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-2">
      {title}
      <DeliLabel tone="red" size="sm">
        {t("rust_beta.badge")}
      </DeliLabel>
    </span>
  );
}

/** Einstellungen → Allgemein: Rust Beta einschalten, mit den Haken daneben. */
export function RustBetaSettings() {
  const { t } = useTranslation();
  const kw = useSettingsKeywords();
  const { tempConfig, setTempConfig, saving } = useSettingsConfig();
  const { confirm, confirmDialog } = useConfirmDialog();
  const setEnabled = useRustBetaStore((s) => s.setEnabled);
  const [status, setStatus] = useState<RustBetaStatus | null>(null);
  const version = { version: RUST_BETA_MC_VERSION };
  const enabled = tempConfig?.rust_beta ?? false;

  const refresh = useCallback(async () => {
    try {
      setStatus(await RustBetaService.status());
    } catch {
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, enabled]);

  const toggle = async (checked: boolean) => {
    if (!tempConfig) return;
    if (checked) {
      const ok = await confirm({
        title: t("rust_beta.confirm.title"),
        message: t("rust_beta.confirm.message"),
        confirmText: t("rust_beta.confirm.button"),
        cancelText: t("common.cancel"),
        type: "warning",
      });
      if (!ok) return;
    }
    setTempConfig({ ...tempConfig, rust_beta: checked });
    setEnabled(checked);
  };

  const supported = status?.supported ?? true;

  return (
    <SettingsSection
      id="settings-section-rust-beta"
      title={t("rust_beta.title")}
      icon="solar:rocket-2-bold"
      keywords={kw("rust_beta.title", "rust", "beta", "horizon", "fps", "performance", "schnell", "fast", "vulkan")}
      description={t("rust_beta.description", version)}
    >
      <SettingRow
        label={<RustBetaTitle title={t("rust_beta.toggle")} />}
        description={supported ? t("rust_beta.toggle.description") : t("rust_beta.unsupported")}
        searchKeywords={kw("rust_beta.toggle", "rust", "beta", "horizon")}
        disabled={saving || !supported}
      >
        <ToggleSwitch
          checked={enabled && supported}
          onChange={(checked) => void toggle(checked)}
          disabled={saving || !supported}
          size="md"
        />
      </SettingRow>

      <div className="my-2 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 font-minecraft text-xs text-amber-100">
        <div className="mb-2 flex items-center gap-2 text-sm text-amber-50">
          <Icon icon="solar:danger-triangle-bold" className="h-4 w-4 flex-shrink-0" />
          <span>{t("rust_beta.catches.title")}</span>
        </div>
        <ul className="space-y-1.5">
          {CATCHES.map((key) => (
            <li key={key} className="flex gap-2">
              <span aria-hidden className="mt-[0.35em] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-amber-200/70" />
              <span>{t(`rust_beta.catch.${key}`, version)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 font-minecraft text-xs text-white/60">
        <span>{t("rust_beta.credits.short")}</span>
        <button type="button" className="underline underline-offset-2 hover:text-white" onClick={() => void openExternalUrl(HORIZON_URL)}>
          playhorizon.dev
        </button>
        <button type="button" className="underline underline-offset-2 hover:text-white" onClick={() => void openExternalUrl(SALAMI_RUST_URL)}>
          {t("rust_beta.credits.source")}
        </button>
      </div>

      {enabled && supported && (
        <div className="flex items-center justify-between gap-3 py-2 font-minecraft text-xs text-white/70">
          <span>
            {status?.installed ? t("rust_beta.installed", { build: status.installed }) : t("rust_beta.not_installed")}
          </span>
          <Button
            variant="ghost"
            size="sm"
            icon={<Icon icon="solar:folder-open-bold" className="h-4 w-4" />}
            onClick={() =>
              RustBetaService.openFolder().catch((e) => toast.error(t("rust_beta.failed", { error: errorText(e) })))
            }
          >
            {t("rust_beta.open_folder")}
          </Button>
        </div>
      )}
      {confirmDialog}
    </SettingsSection>
  );
}
