"use client";

import { useEffect, useState } from "react";
import { Icon } from "@iconify/react";
import type { ModLoader } from "../../../types/profile";
import { invoke } from "@tauri-apps/api/core";
import { Modal } from "../../ui/Modal";
import { Button } from "../../ui/buttons/Button";
import { StatusMessage } from "../../ui/StatusMessage";
import { Select } from "../../ui/Select";
import { Tooltip } from "../../ui/Tooltip";
import type { NrcCompatibilityData } from "../../../utils/nrc-compatibility";
import { useTranslation } from "react-i18next";
import { parseErrorMessage } from "../../../utils/error-utils";

function NrcLoaderCompatibleTooltipContent() {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <div className="text-sm text-white">{t('profiles.wizard.nrcLoaderCompatible')}</div>
      <div className="flex items-start gap-2">
        <Icon icon="solar:lightbulb-bold" className="schnitt-dlg-warn text-base flex-shrink-0" />
        <div className="text-white/70 text-xs italic">
          {t('profiles.wizard.nrcLoaderFeatures')}
        </div>
      </div>
    </div>
  );
}

interface LoaderVersionInfo {
  loader: {
    version: string;
    stable?: boolean;
  };
}

interface ProfileWizardV2Step2Props {
  onClose: () => void;
  onNext: (selectedLoader: ModLoader, selectedLoaderVersion: string | null) => void;
  onBack: () => void;
  selectedMinecraftVersion: string;
  nrcCompatibility: NrcCompatibilityData | null;
}

export function ProfileWizardV2Step2({
  onClose,
  onNext,
  onBack,
  selectedMinecraftVersion,
  nrcCompatibility
}: ProfileWizardV2Step2Props) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedLoader, setSelectedLoader] = useState<ModLoader>("fabric");
  const [selectedLoaderVersion, setSelectedLoaderVersion] = useState<string | null>(null);
  const [loaderVersions, setLoaderVersions] = useState<string[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [showLoadingIndicator, setShowLoadingIndicator] = useState(false);
  const [showNoVersionsFound, setShowNoVersionsFound] = useState(false);
  const [unavailableLoaders, setUnavailableLoaders] = useState<Set<ModLoader>>(new Set());

  const modLoaders: { key: ModLoader; label: string; icon: string; backgroundImage: string }[] = [
    { key: "vanilla", label: "Vanilla", icon: "solar:gamepad-bold", backgroundImage: "/icons/minecraft.png" },
    { key: "fabric", label: "Fabric", icon: "solar:box-bold", backgroundImage: "/icons/fabric.png" },
    { key: "forge", label: "Forge", icon: "solar:sledgehammer-bold", backgroundImage: "/icons/forge.png" },
    { key: "neoforge", label: "NeoForge", icon: "solar:shield-bold", backgroundImage: "/icons/neoforge.png" },
    { key: "quilt", label: "Quilt", icon: "solar:widget-bold", backgroundImage: "/icons/quilt.png" },
  ];

  // Check all mod loaders availability when Minecraft version changes
  useEffect(() => {
    const checkAllLoaders = async () => {
      setUnavailableLoaders(new Set());
      
      // Check all mod loaders in parallel
      const modLoaderKeys: Exclude<ModLoader, "vanilla">[] = ["fabric", "forge", "neoforge", "quilt"];
      
      const checkPromises = modLoaderKeys.map(async (loaderKey) => {
        try {
          let versions: string[] = [];
          
          switch (loaderKey) {
            case "fabric":
              const fabricVersions = await invoke<LoaderVersionInfo[]>(
                "get_fabric_loader_versions",
                { minecraftVersion: selectedMinecraftVersion }
              );
              versions = fabricVersions.map(v => 
                `${v.loader.version}${v.loader.stable ? " (stable)" : ""}`
              );
              break;
              
            case "forge":
              versions = await invoke<string[]>("get_forge_versions", {
                minecraftVersion: selectedMinecraftVersion,
              });
              break;
              
            case "neoforge":
              versions = await invoke<string[]>("get_neoforge_versions", {
                minecraftVersion: selectedMinecraftVersion,
              });
              break;
              
            case "quilt":
              const quiltVersions = await invoke<LoaderVersionInfo[]>(
                "get_quilt_loader_versions",
                { minecraftVersion: selectedMinecraftVersion }
              );
              versions = quiltVersions.map(v => 
                `${v.loader.version}${v.loader.stable ? " (stable)" : ""}`
              );
              break;
          }
          
          // If no versions available, mark as unavailable
          if (versions.length === 0) {
            return loaderKey;
          }
          return null;
        } catch (err) {
          // Check if error is a 400/404 (no versions available) vs real error
          const errorMessage = err instanceof Error 
            ? err.message 
            : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as any).message)
            : parseErrorMessage(err);
          const errorKind = typeof err === 'object' && err !== null && 'kind' in err
            ? String((err as any).kind)
            : '';
          const isNoVersionsError = 
            errorMessage.includes("Status 400") || 
            errorMessage.includes("Status 404") ||
            errorKind.includes("Status 400") ||
            errorKind.includes("Status 404");
          
          if (isNoVersionsError) {
            return loaderKey;
          }
          // Real error - don't mark as unavailable, let user see the error
          return null;
        }
      });
      
      const unavailableResults = await Promise.all(checkPromises);
      const unavailable = unavailableResults.filter((loader): loader is Exclude<ModLoader, "vanilla"> => loader !== null);
      
      if (unavailable.length > 0) {
        setUnavailableLoaders(new Set(unavailable));
        
        // If currently selected loader becomes unavailable, switch to vanilla
        if (unavailable.includes(selectedLoader as Exclude<ModLoader, "vanilla">)) {
          setSelectedLoader("vanilla");
        }
      }
    };
    
    checkAllLoaders();
  }, [selectedMinecraftVersion]);

  // Fetch versions when loader changes
  useEffect(() => {
    const fetchVersions = async () => {
      if (selectedLoader === "vanilla") {
        setLoaderVersions([]);
        setSelectedLoaderVersion(null);
        setShowLoadingIndicator(false);
        setShowNoVersionsFound(false);
        return;
      }

      setLoadingVersions(true);
      setShowLoadingIndicator(false);
      setShowNoVersionsFound(false);
      setError(null);

      // Show loading indicator only after 800ms delay
      const loadingTimeout = setTimeout(() => {
        if (loadingVersions) {
          setShowLoadingIndicator(true);
        }
      }, 800);

      // Show "no versions found" only after 800ms delay
      const noVersionsTimeout = setTimeout(() => {
        if (!loadingVersions && loaderVersions.length === 0 && !error) {
          setShowNoVersionsFound(true);
        }
      }, 800);

      try {
        let versions: string[] = [];

        switch (selectedLoader) {
          case "fabric":
            const fabricVersions = await invoke<LoaderVersionInfo[]>(
              "get_fabric_loader_versions",
              { minecraftVersion: selectedMinecraftVersion }
            );
            versions = fabricVersions.map(v => 
              `${v.loader.version}${v.loader.stable ? " (stable)" : ""}`
            );
            break;

          case "forge":
            versions = await invoke<string[]>("get_forge_versions", {
              minecraftVersion: selectedMinecraftVersion,
            });
            break;

          case "neoforge":
            versions = await invoke<string[]>("get_neoforge_versions", {
              minecraftVersion: selectedMinecraftVersion,
            });
            break;

          case "quilt":
            const quiltVersions = await invoke<LoaderVersionInfo[]>(
              "get_quilt_loader_versions",
              { minecraftVersion: selectedMinecraftVersion }
            );
            versions = quiltVersions.map(v => 
              `${v.loader.version}${v.loader.stable ? " (stable)" : ""}`
            );
            break;
        }

        setLoaderVersions(versions);
        // Auto-select latest (first) version
        if (versions.length > 0) {
          setSelectedLoaderVersion(versions[0]);
          setShowNoVersionsFound(false);
        } else {
          // No versions available - mark loader as unavailable
          if (selectedLoader === "fabric" || selectedLoader === "forge" || selectedLoader === "neoforge" || selectedLoader === "quilt") {
            setUnavailableLoaders(prev => new Set(prev).add(selectedLoader));
            setSelectedLoader("vanilla");
          }
          setSelectedLoaderVersion(null);
          setShowNoVersionsFound(false);
        }
      } catch (err) {
        console.error(`Failed to fetch ${selectedLoader} versions:`, err);
        
        // Check if error is a 400/404 (no versions available) vs real error
        const errorMessage = err instanceof Error 
          ? err.message 
          : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as any).message)
          : parseErrorMessage(err);
        const errorKind = typeof err === 'object' && err !== null && 'kind' in err
          ? String((err as any).kind)
          : '';
        const isNoVersionsError = 
          errorMessage.includes("Status 400") || 
          errorMessage.includes("Status 404") ||
          errorKind.includes("Status 400") ||
          errorKind.includes("Status 404");
        
        if (isNoVersionsError) {
          // No versions available - mark loader as unavailable, don't show error
          // Only mark mod loaders as unavailable (not vanilla)
          if (selectedLoader === "fabric" || selectedLoader === "forge" || selectedLoader === "neoforge" || selectedLoader === "quilt") {
            setUnavailableLoaders(prev => new Set(prev).add(selectedLoader));
            setSelectedLoader("vanilla");
          }
          setLoaderVersions([]);
          setSelectedLoaderVersion(null);
          setShowNoVersionsFound(false);
          setError(null);
        } else {
          // Real error - show error message
          setError(t('profiles.wizard.loadLoaderVersionsError', { loader: selectedLoader }));
          setLoaderVersions([]);
          setSelectedLoaderVersion(null);
          setShowNoVersionsFound(false);
        }
      } finally {
        clearTimeout(loadingTimeout);
        clearTimeout(noVersionsTimeout);
        setLoadingVersions(false);
        setShowLoadingIndicator(false);
      }
    };

    fetchVersions();
  }, [selectedLoader, selectedMinecraftVersion]);

  const handleNext = () => {
    onNext(selectedLoader, selectedLoaderVersion);
  };

  const renderContent = () => {
    if (loading) {
      return (
        <div className="schnitt-dlg-wait">
          <Icon icon="svg-spinners:ring-resize" />
          <span>{t('profiles.wizard.loading')}</span>
        </div>
      );
    }

    if (error) {
      return <StatusMessage type="error" message={error} />;
    }

    return (
      <>
        {/* Mod Loader Selection */}
        <div className="grid flex-shrink-0 grid-cols-2 gap-3">
          {modLoaders.map(loader => {
            const isUnavailable = unavailableLoaders.has(loader.key);
            const isDisabled = isUnavailable && loader.key !== "vanilla";
            const isNrcCompatible = nrcCompatibility
              ?.compatibleLoadersByVersion
              .get(selectedMinecraftVersion)
              ?.has(loader.key) ?? false;

            return (
              <button
                key={loader.key}
                type="button"
                aria-pressed={selectedLoader === loader.key && !isDisabled}
                data-selected={(selectedLoader === loader.key && !isDisabled) || undefined}
                aria-disabled={isDisabled || undefined}
                disabled={isDisabled}
                className="look-option look-option--image schnitt-dlg-loader"
                style={{ backgroundImage: `url('${loader.backgroundImage}')` }}
                onClick={() => setSelectedLoader(loader.key)}
              >
                <span className="schnitt-dlg-loader-text">
                  <span className="schnitt-dlg-title">{loader.label}</span>
                  {isDisabled && <span className="schnitt-dlg-hint">{t('profiles.wizard.notAvailable')}</span>}
                </span>
                {isNrcCompatible && !isDisabled && (
                  <span className="schnitt-dlg-tile-mark">
                    <Tooltip content={<NrcLoaderCompatibleTooltipContent />}>
                      <Icon icon="solar:star-bold" />
                    </Tooltip>
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Version Selection */}
        {selectedLoader === "vanilla" ? (
          <p className="schnitt-dlg-hint">{t('profiles.wizard.noAdditionalVersion')}</p>
        ) : showLoadingIndicator ? (
          <div className="schnitt-dlg-wait">
            <Icon icon="svg-spinners:ring-resize" />
            <span>{t('profiles.wizard.loadingVersions')}</span>
          </div>
        ) : loaderVersions.length > 0 ? (
          <Select
            value={selectedLoaderVersion || ""}
            onChange={setSelectedLoaderVersion}
            options={loaderVersions.map(version => ({
              value: version,
              label: version
            }))}
            placeholder={t('profiles.wizard.selectLoaderVersion', { loader: modLoaders.find(l => l.key === selectedLoader)?.label })}
            size="md"
            className="w-full"
          />
        ) : showNoVersionsFound ? (
          <p className="schnitt-dlg-error">
            <Icon icon="solar:danger-triangle-linear" />
            {t('profiles.wizard.noLoaderVersions', { loader: selectedLoader, version: selectedMinecraftVersion })}
          </p>
        ) : null}
      </>
    );
  };

  const renderFooter = () => (
    <div className="flex justify-between items-center">
      <Button
        variant="secondary"
        onClick={onBack}
        disabled={loading || loadingVersions}
        size="md"
        icon={<Icon icon="solar:alt-arrow-left-linear" className="w-5 h-5" />}
        iconPosition="left"
      >
        {t('profiles.wizard.back')}
      </Button>

      <Button
        variant="3d"
        onClick={handleNext}
        disabled={loading || loadingVersions || (selectedLoader !== "vanilla" && !selectedLoaderVersion)}
        size="md"
        className="min-w-[120px]"
        icon={<Icon icon="solar:arrow-right-linear" className="w-5 h-5" />}
        iconPosition="right"
      >
        {t('profiles.wizard.next')}
      </Button>
    </div>
  );

  return (
    <Modal
      title={t('profiles.wizard.step3Title')}
      onClose={onClose}
      width="lg"
      footer={renderFooter()}
    >
      <div className="schnitt-dlg-step p-6">
        {renderContent()}
      </div>
    </Modal>
  );
} 