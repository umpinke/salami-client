"use client";

import type React from "react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { setDiscordState } from "../../utils/discordRpc";
import type { MinecraftProfile, TexturesData } from "../../types/minecraft";
import type { MinecraftSkin, SkinVariant } from "../../types/localSkin";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import { MinecraftSkinService } from "../../services/minecraft-skin-service";
import { Icon } from "@iconify/react";
import { StatusMessage } from "../ui/StatusMessage";
import { CosmeticsViewer } from "../../lib/skin3d/CosmeticsViewer";
import { HeadSlot } from "../../themes/looks/anschnitt/PageHead";
import { useConfirmDialog } from "../../hooks/useConfirmDialog";
import { SignedOutState } from "../account/SignedOutState";
import { SkinViewer } from "../launcher/SkinViewer";
import { useDebounce } from "../../hooks/useDebounce";
import { useSkinStore } from "../../store/useSkinStore";
import { toast } from "react-hot-toast";
import { SearchWithFilters } from "../ui/SearchWithFilters";
import { useGlobalModal } from "../../hooks/useGlobalModal";
import { AddSkinModal } from "../modals/AddSkinModal";
import { useSkinPreview } from "../../hooks/useSkinPreview";
import { parseErrorMessage } from "../../utils/error-utils";
import { LoadingSpinner } from "../ui/LoadingSpinner";

const THUMB_WIDTH = 112;
const THUMB_HEIGHT = 179;

/** Ein Skin in der Auswahl: Karte mit Figur und Namen. */
const SkinThumb = memo(function SkinThumb({
  skin,
  selected,
  applied,
  onPick,
  onWear,
}: {
  skin: MinecraftSkin;
  selected: boolean;
  applied: boolean;
  onPick: (skin: MinecraftSkin) => void;
  onWear: (skin: MinecraftSkin) => void;
}) {
  const { t } = useTranslation();
  const { url, loading } = useSkinPreview(true, {
    textureUrl: skinUrl(skin),
    variant: skin.variant,
    width: THUMB_WIDTH,
    height: THUMB_HEIGHT,
  });
  return (
    <button
      type="button"
      className="schnitt-skin-thumb"
      aria-pressed={selected}
      title={skin.name}
      onClick={() => onPick(skin)}
      onDoubleClick={() => onWear(skin)}
    >
      <span className="schnitt-skin-figure">
        {!loading && <SkinViewer skinUrl={url} width={THUMB_WIDTH} height={THUMB_HEIGHT} />}
        {applied && <Icon icon="solar:check-circle-bold" aria-label={t("schnitt.skins.worn")} />}
      </span>
      <span className="schnitt-skin-name">{skin.name}</span>
    </button>
  );
});

const skinUrl = (skin: MinecraftSkin) => (skin.base64_data ? `data:image/png;base64,${skin.base64_data}` : null);

export function SkinsTab() {
  const {
    activeAccount,
    isLoading: accountLoading,
    error: accountError,
    initializeAccounts,
  } = useMinecraftAuthStore();
  const { showModal, hideModal } = useGlobalModal();
  const { t } = useTranslation();
  const { selectedSkinId, setSelectedSkinId } = useSkinStore();

  useEffect(() => { setDiscordState("Browsing Skins"); }, []);
  const [skinData, setSkinData] = useState<MinecraftProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [localSkins, setLocalSkins] = useState<MinecraftSkin[]>([]);
  const [localSkinsLoading, setLocalSkinsLoading] = useState<boolean>(false);
  const [localSkinsError, setLocalSkinsError] = useState<string | null>(null);
  const [selectedLocalSkin, setSelectedLocalSkin] =
    useState<MinecraftSkin | null>(null);
  const [search, setSearch] = useState<string>("");
  const [currentSkinId, setCurrentSkinId] = useState<string | null>(null);

  const debouncedSearch = useDebounce(search, 250);
  const { confirm, confirmDialog } = useConfirmDialog();

  const filteredSkins = useMemo(() => {
    if (!debouncedSearch.trim()) return localSkins;
    return localSkins.filter((skin) =>
      skin.name.toLowerCase().includes(debouncedSearch.toLowerCase()),
    );
  }, [localSkins, debouncedSearch]);

  const loadSkinData = useCallback(async () => {
    if (!activeAccount) return;

    setLoading(true);

    try {
      const data = await MinecraftSkinService.getUserSkinData();
      setSkinData(data);

      if (data?.properties) {
        const texturesProp = data.properties.find(
          (prop: { name: string; value: string }) => prop.name === "textures",
        );

        if (texturesProp) {
          try {
            const decodedValue = atob(texturesProp.value);
            const texturesJson = JSON.parse(decodedValue) as TexturesData;
            const skinInfo = texturesJson.textures?.SKIN;

            if (skinInfo?.url) {
              const urlParts = skinInfo.url.split("/");
              const skinIdFromUrl = urlParts[urlParts.length - 1].split(".")[0];
              setCurrentSkinId(skinIdFromUrl);
            }
          } catch (e) {
            console.error("Error parsing skin textures:", e);
            toast.error(t('skins.failedToParseSkinDetails'));
          }
        }
      }
    } catch (err) {
      console.error("Error loading skin data:", err);
      toast.error(parseErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [activeAccount]);

  const loadLocalSkins = useCallback(async () => {
    setLocalSkinsLoading(true);
    setLocalSkinsError(null);

    try {
      const skins = await MinecraftSkinService.getAllSkins();

      setLocalSkins(skins);
      console.log(`Loaded ${skins.length} local skins`);

      if (selectedSkinId) {
        const selectedSkin = skins.find((skin) => skin.id === selectedSkinId);
        if (selectedSkin) {
          setSelectedLocalSkin(selectedSkin);
        }
      }
      setLocalSkinsLoading(false);
    } catch (err) {
      console.error("Error loading local skins:", err);
      setLocalSkinsError(parseErrorMessage(err));
      setLocalSkinsLoading(false);
    }
  }, [selectedSkinId]);

  // No account bootstrap here on purpose. This used to call initializeAccounts()
  // whenever there was no active account, with accountLoading in the dependency
  // list — so with nobody signed in it looped forever: fetch, flip loading,
  // re-run, fetch again. The tab sat on "Loading account..." and hammered the
  // backend. The account list is loaded once at startup (App and the header
  // bar), which is all this tab needs.
  useEffect(() => {
    if (activeAccount) {
      loadSkinData();
    }

    loadLocalSkins();
  }, [activeAccount, loadSkinData, loadLocalSkins]);

  const startEditSkin = (
    skin: MinecraftSkin | null,
    event?: React.MouseEvent<HTMLButtonElement>,
  ) => {
    event?.stopPropagation();
    showModal('add-skin-modal', (
      <AddSkinModal
        skin={skin}
        onSave={saveSkin}
        onSaveAndApply={saveAndApplySkin}
        onAdd={addSkin}
        isLoading={localSkinsLoading}
      />
    ));
  };

  const saveSkin = async (skin: MinecraftSkin) => {
    if (!skin) return;

    try {
      const updatedSkin = await MinecraftSkinService.updateSkinProperties(
        skin.id,
        skin.name,
        skin.variant,
      );

      if (updatedSkin) {
        setLocalSkins((prevSkins) =>
          prevSkins.map((s) => (s.id === updatedSkin.id ? updatedSkin : s)),
        );
        if (selectedLocalSkin?.id === updatedSkin.id) {
          setSelectedLocalSkin(updatedSkin);
        }
        hideModal('add-skin-modal');
      } else {
        toast.error(t('skins.skinNotFound'));
      }
    } catch (err) {
      console.error("Error updating skin properties:", err);
      toast.error(parseErrorMessage(err));
    }
  };

  const addSkin = async (
    skinInput: string,
    targetName: string,
    targetVariant: SkinVariant,
    description?: string | null,
  ) => {
    try {
      const newSkin = await MinecraftSkinService.addSkinLocally(
        skinInput,
        targetName,
        targetVariant,
        description,
      );
      setLocalSkins((prevSkins) =>
        [...prevSkins, newSkin].sort((a, b) => a.name.localeCompare(b.name)),
      );
      hideModal('add-skin-modal');
    } catch (err) {
      console.error("Error adding new skin:", err);
      const errorMessage =
        parseErrorMessage(err);
      toast.error(t('skins.failedToAddSkin', { error: errorMessage }));
    }
  };

  const handleDeleteSkin = async (skinId: string, skinName: string) => {
    const deletePromise = async () => {
      const removed = await MinecraftSkinService.removeSkin(skinId);
      if (!removed) {
        throw new Error(
          `Skin "${skinName}" could not be found or was already deleted.`,
        );
      }
      return removed;
    };

    toast.promise(
      deletePromise(),
      {
        loading: t('skins.deletingSkin', { name: skinName }),
        success: () => {
          setLocalSkins((prevSkins) =>
            prevSkins.filter((s) => s.id !== skinId),
          );
          if (selectedLocalSkin?.id === skinId) {
            setSelectedLocalSkin(null);
            setSelectedSkinId(null);
          }
          return t('skins.deletedSkinSuccess', { name: skinName });
        },
        error: (err) => {
          console.error("Error deleting skin:", err);
          return parseErrorMessage(err);
        },
      },
      {
        success: { duration: 4000 },
        error: { duration: 5000 },
      },
    );
  };

  const saveAndApplySkin = async (skin: MinecraftSkin) => {
    try {
      await saveSkin(skin);
      await applyLocalSkin(skin);
    } catch (err) {
      console.error("Save and apply failed:", err);
      toast.error(parseErrorMessage(err));
    }
  };

  const applyLocalSkin = async (skin: MinecraftSkin) => {
    if (!activeAccount) {
      toast.error(t('skins.mustBeLoggedIn'));
      return;
    }

    if (isSkinApplied(skin)) {
      toast.error(t('skins.skinAlreadyApplied', { name: skin.name }));
      return;
    }

    setLoading(true);
    setSelectedLocalSkin(skin);

    try {
      await MinecraftSkinService.applySkinFromBase64(
        skin.base64_data,
        skin.variant,
        skin.name,
      );

      toast.success(
        t('skins.appliedSkinSuccess', { name: skin.name, variant: skin.variant }),
      );
      await loadSkinData();
    } catch (err) {
      console.error("Error applying local skin:", err);
      toast.error(parseErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const isSkinApplied = (skin: MinecraftSkin): boolean => {
    if (!currentSkinId) return false;
    return skin.id === currentSkinId;
  };

  const chosen =
    filteredSkins.find((skin) => skin.id === selectedLocalSkin?.id) ??
    filteredSkins.find(isSkinApplied) ??
    filteredSkins[0] ??
    null;
  const chosenApplied = !!chosen && isSkinApplied(chosen);

  const askDelete = async (skin: MinecraftSkin) => {
    const confirmed = await confirm({
      title: t("skins.deleteSkin"),
      message: t("schnitt.skins.delete_confirm", { name: skin.name }),
      confirmText: t("skins.deleteSkin"),
      type: "danger",
    });
    if (confirmed) await handleDeleteSkin(skin.id, skin.name);
  };

  if (accountLoading || (activeAccount && localSkinsLoading && localSkins.length === 0)) {
    return (
      <div className="schnitt-wardrobe">
        <div className="schnitt-wardrobe-side schnitt-wardrobe-side--alone">
          <LoadingSpinner size="md" shadowDepth="none" message={t(accountLoading ? "skins.loadingAccount" : "skins.loadingSkins")} />
        </div>
      </div>
    );
  }

  // Abgemeldet geht vor: eine Fehlermeldung steht darüber, der Anmelde-Knopf bleibt erreichbar
  if (!activeAccount) {
    return (
      <div className="schnitt-wardrobe">
        <div className="schnitt-wardrobe-side schnitt-wardrobe-side--alone">
          {accountError && <StatusMessage type="error" message={t("skins.accountError", { error: accountError })} />}
          <SignedOutState
            icon="solar:emoji-funny-circle-bold"
            title={t("skins.signedOut.title")}
            description={t("skins.signedOut.description")}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="schnitt-wardrobe">
      <HeadSlot>
        <SearchWithFilters
          placeholder={t("skins.searchPlaceholder")}
          searchValue={search}
          onSearchChange={setSearch}
          onSearchEnter={() => {}}
        />
      </HeadSlot>

      {/* links: der gewählte Skin groß vor der Scheibe, mit der Maus drehbar */}
      <div className="schnitt-wardrobe-stage" title={t("schnitt.skins.turn")}>
        {chosen && (
          <CosmeticsViewer
            key={chosen.id}
            textureUrl={skinUrl(chosen)}
            variant={chosen.variant}
            className="h-full w-full"
            unsupportedFallback={<SkinViewer skinUrl="/skins/default_skin_full.png" width={220} height={440} />}
          />
        )}
      </div>

      <div className="schnitt-wardrobe-side">
        {accountError && <StatusMessage type="error" message={t("skins.accountError", { error: accountError })} />}
        {localSkinsError && <StatusMessage type="error" message={localSkinsError} />}
        {chosen ? (
          <div className="schnitt-wardrobe-info">
            <h2 title={chosen.name} data-long={chosen.name.length > 12 || undefined}>{chosen.name}</h2>
            <p>{t(chosen.variant === "slim" ? "skins.slimAlex" : "skins.classicSteve")}</p>
            <div className="schnitt-menu-actions">
              {chosenApplied ? (
                <span className="schnitt-worn">
                  <Icon icon="solar:check-circle-bold" />
                  {t("schnitt.skins.worn")}
                </span>
              ) : (
                <button type="button" className="schnitt-pill schnitt-pill--lg" disabled={loading} onClick={() => void applyLocalSkin(chosen)}>
                  {loading && <Icon icon="svg-spinners:ring-resize" />}
                  {t("schnitt.skins.wear")}
                </button>
              )}
              <span className="schnitt-tools">
                <button type="button" title={t("skins.editProperties")} aria-label={t("skins.editProperties")} onClick={() => startEditSkin(chosen)}>
                  <Icon icon="solar:pen-linear" />
                </button>
                <button type="button" title={t("skins.deleteSkin")} aria-label={t("skins.deleteSkin")} onClick={() => void askDelete(chosen)}>
                  <Icon icon="solar:trash-bin-trash-linear" />
                </button>
              </span>
            </div>
          </div>
        ) : (
          <p className="schnitt-wardrobe-empty">{t(localSkins.length > 0 ? "skins.noSkinsMatchSearch" : "skins.uploadOrImport")}</p>
        )}

        <div className="schnitt-skin-rack custom-scrollbar">
          {filteredSkins.map((skin) => (
            <SkinThumb
              key={skin.id}
              skin={skin}
              selected={skin.id === chosen?.id}
              applied={isSkinApplied(skin)}
              onPick={setSelectedLocalSkin}
              onWear={(target) => void applyLocalSkin(target)}
            />
          ))}
          <button type="button" className="schnitt-skin-thumb schnitt-skin-thumb--add" onClick={() => startEditSkin(null)} title={t("skins.uploadOrImport")}>
            <span className="schnitt-skin-figure">
              <Icon icon="solar:add-circle-linear" />
            </span>
            <span className="schnitt-skin-name">{t("skins.addSkin")}</span>
          </button>
        </div>
      </div>
      {confirmDialog}
    </div>
  );
}
