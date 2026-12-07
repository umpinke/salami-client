"use client";

import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@iconify/react";
import { Button } from ".././ui/buttons/Button";
import type { LauncherConfig } from "../../types/launcherConfig";
import * as ConfigService from "../../services/launcher-config-service";
import { useThemeStore } from "../../store/useThemeStore";
import { useSettingsModalStore } from "../../store/settings-modal-store";
import { cn } from "../../lib/utils";
import { toast } from "react-hot-toast";
import { ActionButton } from ".././ui/ActionButton";
import { Modal } from ".././ui/Modal";
import { SearchWithFilters } from ".././ui/SearchWithFilters";
import { SettingsSearchContext } from ".././ui/settings/SettingsSearchContext";
import { openLauncherDirectory } from "../../services/tauri-service";
import { DebugSection, getDebugTabs } from "./DebugSection";
import { GeneralTab } from "./settings/GeneralTab";
import { AppearanceTab } from "./settings/AppearanceTab";
import { AdvancedTab } from "./settings/AdvancedTab";
import { ClipsTab } from "./settings/ClipsTab";
import { OverviewTab } from "./settings/OverviewTab";
import { SettingsHelpProvider, ShowAllHelpToggle } from "../ui/settings/SettingsHelp";
import { SettingsConfigProvider } from "./settings/settings-context";
import { useTranslation } from "react-i18next";
import { setDiscordState } from "../../utils/discordRpc";
import { parseErrorMessage } from "../../utils/error-utils";
import { useClipSettingsSync } from "../../hooks/useClipSettingsSync";
import { isMacOS, supportsClips } from "../../utils/platform";
import { SURFACE, kante, readableOn } from "../ui/design-system";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { EmptyState } from "../ui/EmptyState";

type SettingsTabId = "overview" | "general" | "appearance" | "clips" | "advanced" | "debug";

const SETTINGS_TAB_IDS: SettingsTabId[] = [
  "overview",
  "general",
  "appearance",
  "clips",
  "advanced",
  "debug",
];

interface SettingsTabProps {
  onClose: () => void;
}

export function SettingsTab({ onClose }: SettingsTabProps) {
  const { t } = useTranslation();
  const [config, setConfig] = useState<LauncherConfig | null>(null);
  const [tempConfig, setTempConfig] = useState<LauncherConfig | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  useClipSettingsSync(config, saving);
  const requested = useSettingsModalStore.getState().tab;
  const [activeTab, setActiveTab] = useState<SettingsTabId>(() =>
    SETTINGS_TAB_IDS.includes(requested as SettingsTabId)
      ? (requested as SettingsTabId)
      : "overview",
  );

  const onlyTab = useSettingsModalStore.getState().only
    ? (SETTINGS_TAB_IDS.includes(requested as SettingsTabId)
        ? (requested as SettingsTabId)
        : null)
    : null;

  const [activeSection, setActiveSection] = useState<string | null>(null);
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(sidebarSearch), 150);
    return () => clearTimeout(id);
  }, [sidebarSearch]);
  const sidebarQuery = debouncedSearch.trim().toLowerCase();

  useEffect(() => { setDiscordState("Configuring Settings"); }, []);

  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [activeTab, sidebarQuery]);


  const sectionDefs: Record<SettingsTabId, { id: string; label: string }[]> = {
    overview: [],
    general: [
      { id: "language", label: t("settings.language") },
      { id: "accent", label: t("settings.accent_color.title") },
      { id: "behaviour", label: t("settings.sections.behaviour") },
      { id: "salami-app", label: t("salami.app.title") },
      { id: "interface", label: t("settings.sections.interface") },
      { id: "size", label: t("settings.sections.size") },
    ],
    appearance: [
      { id: "look", label: t("salami.look.settings_title") },
      { id: "theme", label: t("settings.theme.title") },
      { id: "font", label: t("settings.font.title") },
      { id: "background", label: t("settings.background.title") },
      { id: "custom-background", label: t("settings.custom_background.title") },
    ],
    clips: supportsClips()
      ? [
          ...(isMacOS() ? [{ id: "clips-permissions", label: t("settings.clips.permissions.title") }] : []),
          { id: "clips-general", label: t("settings.clips.title") },
          { id: "clips-hotkeys", label: t("settings.clips.hotkeys.title") },
          { id: "clips-buffer", label: t("settings.clips.buffer.title") },
          { id: "clips-quality", label: t("settings.clips.quality.title") },
          { id: "clips-audio", label: t("settings.clips.audio.title") },
          { id: "clips-storage", label: t("settings.clips.storage.title") },
        ]
      : [],
    advanced: [
      { id: "login_cache", label: t("settings.sections.login_cache") },
      { id: "gamedir", label: t("settings.game_data_dir.title") },
      { id: "portable", label: t("portable.title") },
      { id: "hooks", label: t("settings.hooks.title") },
      { id: "about", label: t("settings.about.title") },
    ],
    debug: getDebugTabs(t),
  };

  const allTabs: {
    id: SettingsTabId;
    label: string;
    icon: string;
    children?: { id: string; label: string }[];
  }[] = [
    { id: "overview", label: t("settings.tabs.overview"), icon: "solar:widget-bold" },
    { id: "general", label: t("settings.tabs.general"), icon: "solar:settings-bold", children: sectionDefs.general },
    { id: "appearance", label: t("settings.tabs.appearance"), icon: "solar:palette-bold", children: sectionDefs.appearance },
    ...(supportsClips()
      ? [{ id: "clips" as const, label: t("settings.tabs.clips"), icon: "solar:videocamera-record-bold", children: sectionDefs.clips }]
      : []),
    { id: "advanced", label: t("settings.tabs.advanced"), icon: "solar:tuning-bold", children: sectionDefs.advanced },
    { id: "debug", label: t("settings.tabs.debug"), icon: "solar:bug-bold", children: sectionDefs.debug },
  ];

  const tabConfig = onlyTab ? allTabs.filter((tab) => tab.id === onlyTab) : allTabs;

  const selectTab = (id: SettingsTabId) => {
    setSidebarSearch("");
    setActiveTab(id);
  };
  // Von der Übersicht direkt zu einem Abschnitt springen (erst nach dem Umschalten vorhanden).
  const openFromOverview = (areaId: string, sectionId?: string) => {
    selectTab(areaId as SettingsTabId);
    if (sectionId) setTimeout(() => scrollToSection(sectionId), 80);
  };
  const contentRef = useRef<HTMLDivElement>(null);
  const sidebarListRef = useRef<HTMLDivElement>(null);
  const autoSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!activeSection) return;
    const el = sidebarListRef.current?.querySelector(`[data-section-id="${activeSection}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [activeSection]);

  const spySuppressRef = useRef(false);
  const spyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(`settings-section-${id}`);
    if (!el) return;
    spySuppressRef.current = true;
    setActiveSection(id);
    if (spyTimeoutRef.current) clearTimeout(spyTimeoutRef.current);
    spyTimeoutRef.current = setTimeout(() => {
      spySuppressRef.current = false;
    }, 500);
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    if (sidebarQuery) return;
    const root = contentRef.current;
    const defs = sectionDefs[activeTab];
    if (!root || !defs?.length) {
      setActiveSection(null);
      return;
    }
    const onScroll = () => {
      if (spySuppressRef.current) return;
      const rootTop = root.getBoundingClientRect().top;
      const line = 80;
      let current = defs[0].id;
      for (const d of defs) {
        const el = document.getElementById(`settings-section-${d.id}`);
        if (!el) continue;
        if (el.getBoundingClientRect().top - rootTop <= line) current = d.id;
      }
      setActiveSection(current);
    };
    onScroll();
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => root.removeEventListener("scroll", onScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, sidebarQuery, config, tempConfig]);

  const isResettingRef = useRef<boolean>(false);
  const { accentColor } = useThemeStore();

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null); try {
      const loadedConfig = await ConfigService.getLauncherConfig();
      const configWithHooks = {
        ...loadedConfig,
        hooks: loadedConfig.hooks || {
          pre_launch: null,
          wrapper: null,
          post_exit: null,
        },
      };
      setConfig(configWithHooks);
      setTempConfig({ ...configWithHooks });
    } catch (err) {
      console.error("Failed to load launcher config:", err);
      setError(parseErrorMessage(err));
      setConfig(null);
      setTempConfig(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const autoSaveConfig = useCallback(async (configToSave: LauncherConfig) => {
    if (isResettingRef.current) {
      return;
    }

    if (autoSaveTimeoutRef.current) {
      clearTimeout(autoSaveTimeoutRef.current);
    }

    autoSaveTimeoutRef.current = setTimeout(async () => {
      setSaving(true);
      try {
        // Der Look wird außerhalb des Formulars gewählt (LookSync) – nie mit einem älteren Stand überschreiben
        const look = useThemeStore.getState().look;
        const updatedConfig = await ConfigService.setLauncherConfig(
          look ? { ...configToSave, salami_look: look } : configToSave,
        );
        setConfig(updatedConfig);
        // Salami: Start-Befehle/JVM-Optionen übernimmt das Backend nur nach nativer
        // Bestätigung – bei „Abbrechen“ die gespeicherten Werte zurück ins Formular.
        setTempConfig((prev) =>
          prev
            ? {
                ...prev,
                hooks: updatedConfig.hooks,
                global_custom_jvm_args: updatedConfig.global_custom_jvm_args,
              }
            : prev,
        );
        toast.success(t("settings.toast.auto_saved"), {
          duration: 2000,
          position: "bottom-right",
        });
      } catch (err) {
        console.error("Failed to auto-save configuration:", err);
        const errorMessage = parseErrorMessage(err);
        toast.error(t("settings.toast.auto_save_failed", { error: errorMessage }));
      } finally {
        setSaving(false);
      }
    }, 500);
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (
      tempConfig &&
      config &&
      JSON.stringify(config) !== JSON.stringify(tempConfig)
    ) {
      autoSaveConfig(tempConfig);
    }
  }, [tempConfig, config, autoSaveConfig]);

  const renderTabContent = () => {
    if (loading) {
      return (
        <div className="flex items-center justify-center h-64">
          <LoadingSpinner size="md" shadowDepth="none" message={t("settings.loading")} />
        </div>
      );
    }

    if (error) {
      return (
        <div className="bg-red-900/30 border-2 border-red-700/50 rounded-lg p-6 my-4">
          <div className="flex items-start gap-3">
            <Icon
              icon="solar:danger-triangle-bold"
              className="w-8 h-8 text-red-400 flex-shrink-0 mt-1"
            />
            <div>
              <h3 className="text-base text-red-300 font-smallcaps mb-2">
                {t("settings.error.title")}
              </h3>
              <p className="text-sm text-red-200/80 font-smallcaps mb-4">
                {error}
              </p>
              <Button
                onClick={loadConfig}
                variant="secondary"
                size="sm"
                icon={<Icon icon="solar:refresh-bold" className="w-5 h-5" />}
              >
                {t("common.try_again")}
              </Button>
            </div>
          </div>
        </div>
      );
    }

    if (!config || !tempConfig) {
      return <EmptyState icon="solar:settings-bold" message={t("settings.error.no_config")} compact fullHeight={false} />;
    }

    const bodyOf: Partial<Record<SettingsTabId, ReactNode>> = {
      overview: (
        <OverviewTab
          areas={allTabs.filter((tab) => tab.id !== "overview")}
          onOpen={openFromOverview}
        />
      ),
      general: <GeneralTab />,
      appearance: <AppearanceTab />,
      clips: <ClipsTab />,
      advanced: <AdvancedTab />,
    };

    if (sidebarQuery && !onlyTab) {
      const order: SettingsTabId[] = ["general", "appearance", "advanced"];
      const ordered = [activeTab, ...order.filter((id) => id !== activeTab)].filter(
        (id) => id !== "overview",
      ).filter(
        (id) => bodyOf[id],
      ) as SettingsTabId[];
      return (
        <div className="space-y-6">
          {ordered.map((id) => (
            <Fragment key={id}>{bodyOf[id]}</Fragment>
          ))}
        </div>
      );
    }

    if (activeTab === "debug") return <DebugSection />;
    return bodyOf[activeTab] ?? null;
  };

  return (
    <SettingsHelpProvider>
    <Modal
      title={onlyTab ? tabConfig[0]?.label ?? t("nav.settings") : t("nav.settings")}
      titleIcon={
        <Icon
          icon={onlyTab ? tabConfig[0]?.icon ?? "solar:settings-bold" : "solar:settings-bold"}
          className="w-8 h-8"
        />
      }
      onClose={onClose}
      width="xl"
      className="!max-w-6xl h-[85vh] min-h-[600px] flex flex-col"
      headerActions={
        <div className="flex items-center gap-2">
        <ShowAllHelpToggle />
        <ActionButton
          id="open-directory"
          label={t("settings.open_directory")}
          icon="solar:folder-bold"
          variant="highlight"
          tooltip={t("settings.open_directory.tooltip")}
          size="sm"
          onClick={async () => {
            try {
              await openLauncherDirectory();
            } catch (err) {
              console.error("Failed to open launcher directory:", err);
              toast.error(t("settings.open_directory.error", { error: parseErrorMessage(err) }));
            }
          }}
        />
        </div>
      }
    >
      <div className="look-settings flex h-full p-4 gap-2">
        <div className="look-settings-side w-64 flex flex-col flex-shrink-0">
          <div className="look-settings-search px-1 pb-3">
            <SearchWithFilters
              placeholder={t("common.search")}
              searchValue={sidebarSearch}
              onSearchChange={setSidebarSearch}
              showSort={false}
              showFilter={false}
              compact
              className="w-full"
            />
          </div>
          <div ref={sidebarListRef} className="look-settings-list space-y-0 flex-1 overflow-y-auto custom-scrollbar">
            {tabConfig.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <div key={tab.id} className="look-settings-entry">
                  {/* Salami-Feinkost: aktiver Bereich voll im Akzent mit harter Unterkante statt grauer Pille */}
                  <button
                    data-active={isActive || undefined}
                    className={cn(
                      "look-settings-tab w-full text-left px-3 py-2.5 transition-[background-color,color] duration-150 border-0 outline-none flex items-center gap-3",
                      isActive
                        ? "text-white"
                        : "bg-transparent text-white/60 hover:text-white/90",
                      !isActive && "hover:bg-[rgba(255,255,255,0.08)]",
                    )}
                    style={
                      isActive
                        ? { backgroundColor: accentColor.value, boxShadow: kante(accentColor.value), color: readableOn(accentColor.value) }
                        : undefined
                    }
                    onClick={() => selectTab(tab.id)}
                  >
                    <Icon icon={tab.icon} className="w-6 h-6 flex-shrink-0" />
                    <span className="font-minecraft text-base">{tab.label}</span>
                  </button>

                  {isActive && !sidebarQuery && tab.children && (
                    <div className="look-settings-sub flex flex-col mt-2 mb-1 ml-5 border-l" style={{ borderColor: SURFACE.line }}>
                      {tab.children.map((child) => {
                        const childActive = activeSection === child.id;
                        return (
                          <button
                            key={child.id}
                            data-section-id={child.id}
                            className={cn(
                              "w-full text-left pl-4 pr-2 py-1.5 -ml-px border-l-2 outline-none font-smallcaps text-base transition-[color,border-color] duration-150",
                              childActive
                                ? "text-white"
                                : "border-transparent text-white/40 hover:text-white/75",
                            )}
                            style={childActive ? { borderColor: accentColor.value } : undefined}
                            onClick={() => scrollToSection(child.id)}
                          >
                            {child.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="look-settings-divider flex items-center">
          <div className="border-l mx-4 my-3 h-[85%]" style={{ borderColor: SURFACE.line }}></div>
        </div>

        <div className="look-settings-paper flex-1 flex flex-col min-w-0 overflow-hidden">
          <div
            ref={contentRef}
            className="flex-1 py-2 px-5 overflow-y-auto overflow-x-hidden custom-scrollbar min-w-0"
          >
            <SettingsConfigProvider value={{ config, tempConfig, setTempConfig, saving }}>
              <SettingsSearchContext.Provider value={sidebarQuery}>
                {renderTabContent()}
              </SettingsSearchContext.Provider>
            </SettingsConfigProvider>
          </div>
        </div>
      </div>
    </Modal>
    </SettingsHelpProvider>
  );
}