"use client";

import { useEffect, useState, type InputHTMLAttributes } from "react";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { Button } from "../../ui/buttons/Button";
import { SettingsSection } from "../../ui/settings/SettingsSection";
import { IconButton } from "../../ui/buttons/IconButton";
import { SettingsNote } from "../../ui/settings/SettingsNote";
import { SettingRow } from "../../ui/settings/SettingRow";
import { ToggleSwitch } from "../../ui/ToggleSwitch";
import { useConfirmDialog } from "../../../hooks/useConfirmDialog";
import { openExternalUrl } from "../../../services/tauri-service";
import { getAppVersion } from "../../../services/launcher-config-service";
import { BRAND } from "../../../config/salami";
import { useSettingsConfig, useSettingsKeywords } from "./settings-context";
import { PortableSection } from "../../portable/PortableSection";

export function AdvancedTab() {
  const { t } = useTranslation();
  const kw = useSettingsKeywords();
  const { tempConfig, setTempConfig, saving } = useSettingsConfig();
  const { confirm, confirmDialog } = useConfirmDialog();

  const [isHooksExpanded, setIsHooksExpanded] = useState(false);
  const [isPreLaunchEditEnabled, setIsPreLaunchEditEnabled] = useState(false);
  const [isWrapperEditEnabled, setIsWrapperEditEnabled] = useState(false);
  const [isPostExitEditEnabled, setIsPostExitEditEnabled] = useState(false);
  const [appVersion, setAppVersion] = useState<string | null>(null);

  useEffect(() => {
    getAppVersion().then(setAppVersion).catch(() => setAppVersion(null));
  }, []);

  // Salami: Start-Befehle werden erst beim Verlassen des Feldes gespeichert – das Backend
  // fragt dann einmal per nativem Dialog nach (nicht bei jedem Tastendruck).
  const commitHook = (hook: "pre_launch" | "wrapper" | "post_exit", value: string) => {
    if (!tempConfig) return;
    const next = value.trim() ? value : null;
    if ((tempConfig.hooks?.[hook] ?? null) === next) return;
    setTempConfig({ ...tempConfig, hooks: { ...tempConfig.hooks, [hook]: next } });
  };

  return (
    <div className="space-y-6">
      <SettingsSection id="settings-section-login_cache" help={t("settings.help.section.login_cache")} title={t("settings.sections.login_cache")} icon="solar:login-3-linear" keywords={kw("settings.sections.login_cache", "login", "cache", "anmeldung")}>
        <SettingRow
          label={t("settings.browser_login")}
          help={t("settings.help.settings.browser_login")}
          description={t("settings.browser_login.tooltip")}
          searchKeywords={kw("settings.browser_login", "browser", "login", "anmeldung", "auth", "microsoft")}
          disabled={saving}
        >
          <ToggleSwitch
            checked={tempConfig?.use_browser_based_login || false}
            onChange={(checked) => tempConfig && setTempConfig({ ...tempConfig, use_browser_based_login: checked })}
            disabled={saving}
            size="md"
          />
        </SettingRow>
        <SettingRow
          label={t("settings.cache_natives")}
          help={t("settings.help.settings.cache_natives")}
          description={t("settings.cache_natives.tooltip")}
          searchKeywords={kw("settings.cache_natives", "cache", "natives", "extraction", "performance")}
          disabled={saving}
        >
          <ToggleSwitch
            checked={tempConfig?.cache_natives_extraction ?? true}
            onChange={(checked) => tempConfig && setTempConfig({ ...tempConfig, cache_natives_extraction: checked })}
            disabled={saving}
            size="md"
          />
        </SettingRow>
        <SettingRow
          label={t("settings.prefer_gpu")}
          help={t("settings.help.settings.prefer_gpu")}
          description={t("settings.prefer_gpu.tooltip")}
          searchKeywords={kw("settings.prefer_gpu", "gpu", "grafikkarte", "graphics", "fps", "laptop", "nvidia", "amd", "performance", "leistung")}
          disabled={saving}
        >
          <ToggleSwitch
            checked={tempConfig?.prefer_high_performance_gpu ?? true}
            onChange={(checked) => tempConfig && setTempConfig({ ...tempConfig, prefer_high_performance_gpu: checked })}
            disabled={saving}
            size="md"
          />
        </SettingRow>
      </SettingsSection>

      <SettingsSection
        id="settings-section-gamedir"
        help={t("settings.help.section.gamedir")}
        title={t("settings.game_data_dir.title")}
        icon="solar:folder-linear"
        keywords={kw("settings.game_data_dir.title", "game", "data", "directory", "ordner", "verzeichnis", "pfad", "path", "folder")}
        description={t("settings.game_data_dir.description")}
      >
        <div className="look-set-field">
          <input
            type="text"
            value={tempConfig?.custom_game_directory || ""}
            placeholder={t("settings.game_data_dir.placeholder")}
            className="look-input look-set-input flex-1"
            disabled={saving}
            readOnly
          />
          {tempConfig?.custom_game_directory && (
            <IconButton
              size="md"
              disabled={saving}
              onClick={() => {
                if (tempConfig) {
                  setTempConfig({
                    ...tempConfig,
                    custom_game_directory: null,
                  });
                }
              }}
              title={t("settings.game_data_dir.reset_tooltip")}
            aria-label={t("settings.game_data_dir.reset_tooltip")}
            icon={<Icon icon="solar:close-circle-linear" />}
            />
          )}
          <IconButton
            size="md"
            disabled={saving}
            onClick={async () => {
              try {
                const { open } = await import('@tauri-apps/plugin-dialog');
                const directory = await open({
                  multiple: false,
                  directory: true,
                });

                if (directory && tempConfig) {
                  setTempConfig({
                    ...tempConfig,
                    custom_game_directory: directory,
                  });
                }
              } catch (error) {
                console.error('Fehler beim Ordner-Dialog:', error);
              }
            }}
            title={t("settings.game_data_dir.select_tooltip")}
          aria-label={t("settings.game_data_dir.select_tooltip")}
          icon={<Icon icon="solar:folder-open-linear" />}
          />
        </div>
      </SettingsSection>

      <PortableSection keywords={kw("portable.title", "usb", "stick", "portable", "mitnehmen", "schule", "export")} />

      <SettingsSection
        id="settings-section-hooks"
        help={t("settings.help.section.hooks")}
        title={t("settings.hooks.title")}
        icon="solar:code-linear"
        keywords={kw("settings.hooks.title", "hook", "hooks", "script", "skript", "command", "befehl", "wrapper")}
        description={t("settings.hooks.description")}
        headerActions={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsHooksExpanded((v) => !v)}
            icon={
              <Icon
                icon={isHooksExpanded ? "solar:alt-arrow-up-linear" : "solar:alt-arrow-down-linear"}
                className="w-5 h-5"
              />
            }
          >
            {isHooksExpanded ? t("settings.hooks.hide") : t("settings.hooks.show")}
          </Button>
        }
      >
        {isHooksExpanded && (
          <div className="look-set-hooks">
            <div className="look-set-row">
              <div className="look-set-hook-head">
                <h5 className="look-set-label">{t("settings.hooks.pre_launch.title")}</h5>
                <Button
                  variant={isPreLaunchEditEnabled ? "secondary" : "ghost"}
                  size="sm"
                  onClick={async () => {
                    if (isPreLaunchEditEnabled) {
                      setIsPreLaunchEditEnabled(false);
                      return;
                    }
                    const confirmed = await confirm({
                      title: t("settings.hooks.pre_launch.confirm_title"),
                      message:
                        t("settings.hooks.pre_launch.confirm_message"),
                      confirmText: t("common.enable"),
                      cancelText: t("common.cancel"),
                      type: "warning",
                      fullscreen: true,
                    });
                    if (confirmed) {
                      setIsPreLaunchEditEnabled(true);
                      toast.success(t("settings.hooks.pre_launch.enabled"));
                    }
                  }}
                  icon={
                    <Icon
                      icon={isPreLaunchEditEnabled ? "solar:lock-unlocked-linear" : "solar:lock-keyhole-linear"}
                      className="w-4 h-4"
                    />
                  }
                >
                  {isPreLaunchEditEnabled ? t("settings.hooks.disable_editing") : t("settings.hooks.enable_editing")}
                </Button>
              </div>
              <p className="look-set-hint">
                {t("settings.hooks.pre_launch.description")}
              </p>
              <HookInput
                value={tempConfig?.hooks?.pre_launch || ""}
                onCommit={(value) => commitHook("pre_launch", value)}
                placeholder={t("settings.hooks.pre_launch.placeholder")}
                className="look-input look-set-input"
                disabled={saving || !isPreLaunchEditEnabled}
                title={!isPreLaunchEditEnabled ? t("settings.hooks.pre_launch.disabled_tooltip") : undefined}
              />
            </div>

            <div className="look-set-row">
              <div className="look-set-hook-head">
                <h5 className="look-set-label">{t("settings.hooks.wrapper.title")}</h5>
                <Button
                  variant={isWrapperEditEnabled ? "secondary" : "ghost"}
                  size="sm"
                  onClick={async () => {
                    if (isWrapperEditEnabled) {
                      setIsWrapperEditEnabled(false);
                      return;
                    }
                    const confirmed = await confirm({
                      title: t("settings.hooks.wrapper.confirm_title"),
                      message:
                        t("settings.hooks.wrapper.confirm_message"),
                      confirmText: t("common.enable"),
                      cancelText: t("common.cancel"),
                      type: "warning",
                      fullscreen: true,
                    });
                    if (confirmed) {
                      setIsWrapperEditEnabled(true);
                      toast.success(t("settings.hooks.wrapper.enabled"));
                    }
                  }}
                  icon={
                    <Icon
                      icon={isWrapperEditEnabled ? "solar:lock-unlocked-linear" : "solar:lock-keyhole-linear"}
                      className="w-4 h-4"
                    />
                  }
                >
                  {isWrapperEditEnabled ? t("settings.hooks.disable_editing") : t("settings.hooks.enable_editing")}
                </Button>
              </div>
              <p className="look-set-hint">
                {t("settings.hooks.wrapper.description")}
              </p>
              <HookInput
                value={tempConfig?.hooks?.wrapper || ""}
                onCommit={(value) => commitHook("wrapper", value)}
                placeholder={t("settings.hooks.wrapper.placeholder")}
                className="look-input look-set-input"
                disabled={saving || !isWrapperEditEnabled}
                title={!isWrapperEditEnabled ? t("settings.hooks.wrapper.disabled_tooltip") : undefined}
              />
            </div>

            <div className="look-set-row">
              <div className="look-set-hook-head">
                <h5 className="look-set-label">{t("settings.hooks.post_exit.title")}</h5>
                <Button
                  variant={isPostExitEditEnabled ? "secondary" : "ghost"}
                  size="sm"
                  onClick={async () => {
                    if (isPostExitEditEnabled) {
                      setIsPostExitEditEnabled(false);
                      return;
                    }
                    const confirmed = await confirm({
                      title: t("settings.hooks.post_exit.confirm_title"),
                      message:
                        t("settings.hooks.post_exit.confirm_message"),
                      confirmText: t("common.enable"),
                      cancelText: t("common.cancel"),
                      type: "warning",
                      fullscreen: true,
                    });
                    if (confirmed) {
                      setIsPostExitEditEnabled(true);
                      toast.success(t("settings.hooks.post_exit.enabled"));
                    }
                  }}
                  icon={
                    <Icon
                      icon={isPostExitEditEnabled ? "solar:lock-unlocked-linear" : "solar:lock-keyhole-linear"}
                      className="w-4 h-4"
                    />
                  }
                >
                  {isPostExitEditEnabled ? t("settings.hooks.disable_editing") : t("settings.hooks.enable_editing")}
                </Button>
              </div>
              <p className="look-set-hint">
                {t("settings.hooks.post_exit.description")}
              </p>
              <HookInput
                value={tempConfig?.hooks?.post_exit || ""}
                onCommit={(value) => commitHook("post_exit", value)}
                placeholder={t("settings.hooks.post_exit.placeholder")}
                className="look-input look-set-input"
                disabled={saving || !isPostExitEditEnabled}
                title={!isPostExitEditEnabled ? t("settings.hooks.post_exit.disabled_tooltip") : undefined}
              />
            </div>

            <SettingsNote tone="warning" title={t("settings.hooks.warning.title")}>
              {t("settings.hooks.warning.description")}
            </SettingsNote>

            <SettingsNote title={t("settings.hooks.examples.title")}>
              <p>Pre-Launch: <code>echo "Starting game..."</code></p>
              <p>Wrapper: <code>firejail</code> or <code>gamemoderun</code></p>
              <p>Post-Exit: <code>notify-send "Game finished"</code></p>
            </SettingsNote>
          </div>
        )}
      </SettingsSection>

      <SettingsSection
        id="settings-section-about"
        help={t("settings.help.section.about")}
        title={t("settings.about.title")}
        icon="solar:info-circle-linear"
        keywords={kw("settings.about.title", "about", "info", "version", "license", "licenses", "lizenz", "lizenzen", "gpl", "source", "quellcode", "credits")}
      >
        <div className="look-set-form">
          <p className="look-set-label">
            {BRAND.name} {appVersion ? `v${appVersion}` : ""}
          </p>
          <p className="look-set-hint">{t("about.attribution")}</p>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void openExternalUrl(BRAND.sourceUrl)}
              icon={<Icon icon="solar:code-linear" className="w-5 h-5" />}
            >
              {t("about.source_code")}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void openExternalUrl(`${BRAND.sourceUrl}/blob/main/launcher/LICENSE`)}
              icon={<Icon icon="solar:document-text-linear" className="w-5 h-5" />}
            >
              {t("settings.licenses.view")}
            </Button>
          </div>
        </div>
      </SettingsSection>

      {confirmDialog}
    </div>
  );
}

/** Textfeld, das erst beim Verlassen (oder mit Enter) übernimmt. */
function HookInput({
  value,
  onCommit,
  ...rest
}: { value: string; onCommit: (value: string) => void } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange"
>) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <input
      type="text"
      {...rest}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => onCommit(draft)}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
  );
}
