"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BRAND } from "../../config/salami";
import { Virtuoso, type VirtuosoHandle } from "react-virtuoso";
import type { Profile } from "../../types/profile";
import { useProfileStore } from "../../store/profile-store";
import { EmptyState } from "../ui/EmptyState";
import { Button } from "../ui/buttons/Button";

import { BandSlot, DiscSlot, HeadSlot, turnSlice } from "../../themes/looks/anschnitt/PageHead";
import { useWheelStep } from "../../themes/looks/anschnitt/useWheelStep";
import { ProfileIconV2 } from "../profiles/ProfileIconV2";
import { ProfileCardV2 } from "../profiles/ProfileCardV2";
import { toast } from "react-hot-toast";
import { SearchWithFilters } from "../ui/SearchWithFilters";
import { MultiVersionFilter } from "../ui/MultiVersionFilter";
import { GroupTabs, type GroupTab } from "../ui/GroupTabs";
import { useNavigate } from "react-router-dom";
import * as ProfileService from "../../services/profile-service";
import { useConfirmDialog } from "../../hooks/useConfirmDialog";
import { useProfileWizardStore } from "../../store/profile-wizard-store";
import { useThemeStore } from "../../store/useThemeStore";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { usePinnedProfilesStore } from "../../store/usePinnedProfilesStore";
import { setDiscordState } from "../../utils/discordRpc";
import { parseErrorMessage } from "../../utils/error-utils";

// Die drei Ansichten. Die gespeicherten Namen sind älter als ihr Aussehen: „grid“ sind die ruhigen Zeilen,
// „list“ die dichten Zeilen, „compact“ die Kacheln – die Beschriftung nennt, was man sieht.
// Die Zeichen bilden die Ansicht ab: zwei Zeilen mit Bild, viele schmale Zeilen, vier Kacheln.
const LAYOUT_OPTIONS: { mode: "list" | "grid" | "compact"; glyph: string; titleKey: string }[] = [
  { mode: "grid", glyph: "M4 4.5h5v5H4zM13 7h8M4 14.5h5v5H4zM13 17h8", titleKey: "profiles.layout.switchToList" },
  { mode: "list", glyph: "M3 4.5h18M3 9.5h18M3 14.5h18M3 19.5h18", titleKey: "profiles.layout.switchToCompact" },
  { mode: "compact", glyph: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z", titleKey: "profiles.layout.switchToGrid" },
];

/** Zuletzt gewähltes Profil: bleibt im Band, wenn man von der Profilseite zurückkommt. */
let rememberedPick: string | null = null;

// A vertical virtualizer row: a version-section divider header, or a row of up to N cards.
type VirtualRow =
  | { type: "cards"; profiles: Profile[] }
  | { type: "header"; version: string };

export function ProfilesTabV2() {
  const { t } = useTranslation();
  const {
    profiles,
    loading,
    error,
    fetchProfiles,
  } = useProfileStore();
  const navigate = useNavigate();
  const { confirm, confirmDialog } = useConfirmDialog();
  const { openModal: openWizard } = useProfileWizardStore();
  const { isPinned, pinnedProfileIds } = usePinnedProfilesStore();
  
  // Persistent filters from theme store
  const {
    profilesTabActiveGroup,
    profilesTabSortBy,
    profilesTabVersionFilters,
    profilesTabLayoutMode,
    setProfilesTabActiveGroup,
    setProfilesTabSortBy,
    setProfilesTabVersionFilters,
    toggleProfilesTabVersionFilter,
    setProfilesTabLayoutMode,
  } = useThemeStore();
  
  useEffect(() => { setDiscordState("Managing Profiles"); }, []);

  // Local non-persistent state
  const [searchQuery, setSearchQuery] = useState("");
  
  // Use persistent values instead of local state
  const activeGroup = profilesTabActiveGroup;
  const sortBy = profilesTabSortBy;
  const selectedVersions = profilesTabVersionFilters;
  const layoutMode = profilesTabLayoutMode;

  const handleCreate = () => {
    // Pass current group as default, but not if it's "all" or "server"
    openWizard(activeGroup === "all" || activeGroup === "server" ? null : activeGroup);
    navigate("/profiles");
  };

  // Get unique profile groups dynamically (normalized to lowercase)
  const getUniqueProfileGroups = () => {
    const uniqueGroups = new Set<string>();
    profiles.forEach(profile => {
      if (profile.group && profile.group.trim() !== "") {
        // Normalize to lowercase to avoid duplicates like "Custom" and "CUSTOM"
        uniqueGroups.add(profile.group.toLowerCase());
      }
    });
    return Array.from(uniqueGroups).sort();
  };

  // Helper function to check if a group belongs to NRC
  const isNrcGroup = (groupName: string | null): boolean => {
    if (!groupName) return false;
    const normalized = groupName.toLowerCase();
    return (
      normalized === "nrc" ||
      normalized === "noriskclient" ||
      normalized === "norisk client" ||
      normalized === "salami" ||
      normalized === "salami client"
    );
  };

  // Reduce a full game version to its major bucket, e.g. "1.21.10" -> "1.21", "26.1.2" -> "26.1"
  const toVersionMajor = (version?: string | null): string => {
    if (!version) return "?";
    const parts = version.split(".");
    return parts.length >= 2 ? `${parts[0]}.${parts[1]}` : parts[0];
  };

  // Whether a profile belongs to the currently active group tab.
  const profileMatchesActiveGroup = (profile: Profile): boolean =>
    activeGroup === "all" ||
    (activeGroup === "nrc" && isNrcGroup(profile.group)) ||
    (activeGroup === "server" && profile.group === "SERVER") ||
    (activeGroup === "modpacks" && profile.group === "MODPACKS") ||
    (!!profile.group && profile.group.toLowerCase() === activeGroup);

  // Major version buckets present in the active group, with counts, sorted newest-first.
  const getVersionFilterOptions = (): { value: string; count: number }[] => {
    const counts = new Map<string, number>();
    profiles.filter(profileMatchesActiveGroup).forEach((p) => {
      const major = toVersionMajor(p.game_version);
      counts.set(major, (counts.get(major) ?? 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[0].localeCompare(a[0], undefined, { numeric: true }))
      .map(([value, count]) => ({ value, count }));
  };

  // Calculate group counts based on current search/filter
  const getFilteredCountForGroup = (groupId: string) => {
    if (groupId === "all") return profiles.length;
    
    // Handle default groups
    if (groupId === "nrc") return profiles.filter(p => isNrcGroup(p.group)).length;
    if (groupId === "server") return profiles.filter(p => p.group === "SERVER").length;
    if (groupId === "modpacks") return profiles.filter(p => p.group === "MODPACKS").length;
    
    // Handle dynamic groups (groupId is normalized lowercase, compare with profile.group in lowercase)
    return profiles.filter(p => p.group && p.group.toLowerCase() === groupId).length;
  };

  // Create groups array with default groups + dynamic groups
  const createGroups = (): GroupTab[] => {
    const defaultGroups: GroupTab[] = [
      { id: "all", name: t('profiles.groups.all'), count: getFilteredCountForGroup("all") },
      { id: "nrc", name: BRAND.shortName, count: getFilteredCountForGroup("nrc") },
      { id: "server", name: t('profiles.groups.server'), count: getFilteredCountForGroup("server") },
      { id: "modpacks", name: t('profiles.groups.modpacks'), count: getFilteredCountForGroup("modpacks") },
    ].filter((group) => group.id === "all" || group.count > 0 || group.id === activeGroup); // no empty buttons

    // Get unique profile groups and convert to GroupTab format
    const uniqueGroups = getUniqueProfileGroups();
    const dynamicGroups: GroupTab[] = uniqueGroups
      .filter(group => 
        !["server", "modpacks"].includes(group) && // Exclude SERVER and MODPACKS (already normalized)
        !isNrcGroup(group) // Exclude all NRC variations
      )
      .map(group => ({
        id: group, // group is already lowercase from getUniqueProfileGroups
        // Show the group as the player typed it (the id stays lowercase for matching)
        name: profiles.find(p => p.group?.toLowerCase() === group)?.group?.trim() || group,
        count: getFilteredCountForGroup(group), // Use the updated function
      }));

    return [...defaultGroups, ...dynamicGroups];
  };

  const groups = createGroups();

  useEffect(() => {
    fetchProfiles();
  }, [fetchProfiles]);

  const handleDeleteProfile = async (
    profileId: string,
    profileName: string,
  ) => {
    console.log(
      "[ProfilesTabV2] handleDeleteProfile called for:",
      profileId,
      profileName,
    );
    
    // Find the profile to check if it's a standard version
    const profile = profiles.find(p => p.id === profileId);
    
    const confirmed = await confirm({
      title: t('profiles.deleteProfileTitle'),
      message: t('profiles.deleteConfirmMessageSimple', { name: profileName }),
      confirmText: t('profiles.deleteConfirm'),
      cancelText: t('profiles.cancelAction'),
      type: "danger",
      fullscreen: true,
    });

    if (confirmed) {
      const deletePromise = useProfileStore.getState().deleteProfile(profileId);
      toast.promise(deletePromise, {
        loading: t('profiles.deletingProfile', { name: profileName }),
        success: () => {
          fetchProfiles();
          return t('profiles.deleteSuccess', { name: profileName });
        },
        error: (err) =>
          t('profiles.deleteError', { error: parseErrorMessage(err) }),
      });
    }
  };

  const handleOpenFolder = async (profile: Profile) => {
    console.log("[ProfilesTabV2] handleOpenFolder called for:", profile.name);
    const openPromise = ProfileService.openProfileFolder(profile.id);
    toast.promise(openPromise, {
      loading: t('profiles.openingFolder', { name: profile.name }),
      success: t('profiles.openFolderSuccess', { name: profile.name }),
      error: (err) => {
        const message = parseErrorMessage(err);
        console.error(`Failed to open folder for ${profile.name}:`, err);
        return t('profiles.openFolderError', { error: message });
      },
    });
  };

  const handleMods = (profile: Profile) => {
    console.log("Managing mods for profile:", profile.name);
    // Navigate to the profile detail view V2 with mods tab focus
    navigate(`/profilesv2/${profile.id}`);
    // Note: The ProfileDetailViewV2 will show the mods tab by default
  };

  // Columns per layout mode (also used by the virtual grid).
  const columnCount = layoutMode === "compact" ? 3 : 1;

  const allSorted = useMemo(
    () =>
      [...profiles].sort((a, b) => {
        const aPinned = isPinned(a.id);
        const bPinned = isPinned(b.id);
        if (aPinned !== bPinned) return aPinned ? -1 : 1;

        switch (sortBy) {
          case "name":
            return a.name.localeCompare(b.name);
          case "last_played": {
            const at = a.last_played ? new Date(a.last_played).getTime() : 0;
            const bt = b.last_played ? new Date(b.last_played).getTime() : 0;
            if (bt !== at) return bt - at;
            const ac = new Date(a.created).getTime();
            const bc = new Date(b.created).getTime();
            if (bc !== ac) return bc - ac;
            return a.name.localeCompare(b.name);
          }
          case "date_created":
            return new Date(b.created).getTime() - new Date(a.created).getTime();
          case "version_newest":
            return (
              (b.game_version || "").localeCompare(a.game_version || "", undefined, { numeric: true }) ||
              a.name.localeCompare(b.name)
            );
          case "version_oldest":
            return (
              (a.game_version || "").localeCompare(b.game_version || "", undefined, { numeric: true }) ||
              a.name.localeCompare(b.name)
            );
          default:
            return a.name.localeCompare(b.name);
        }
      }),
    [profiles, sortBy, pinnedProfileIds],
  );

  const sortedProfiles = useMemo(
    () =>
      allSorted.filter((profile) => {
        const q = searchQuery.toLowerCase();
        const matchesSearch =
          searchQuery === "" ||
          profile.name.toLowerCase().includes(q) ||
          (!!profile.group && profile.group.toLowerCase().includes(q));
        const matchesVersion =
          selectedVersions.length === 0 ||
          selectedVersions.includes(toVersionMajor(profile.game_version));
        return matchesSearch && profileMatchesActiveGroup(profile) && matchesVersion;
      }),
    [allSorted, searchQuery, activeGroup, selectedVersions],
  );

  // Build vertical virtualizer rows: one row = a divider header OR a row of up to `columnCount`
  // cards. Plain Virtuoso measures each row, so scrolling is reliable for variable-height cards
  // (VirtuosoGrid's grid measurement was undercounting and blocking scroll).
  const virtualRows = useMemo<VirtualRow[]>(() => {
    const chunk = (list: Profile[]): VirtualRow[] => {
      const out: VirtualRow[] = [];
      for (let i = 0; i < list.length; i += columnCount) {
        out.push({ type: "cards", profiles: list.slice(i, i + columnCount) });
      }
      return out;
    };

    if (selectedVersions.length === 0) return chunk(sortedProfiles);

    const sections = new Map<string, Profile[]>();
    sortedProfiles.forEach((profile) => {
      const major = toVersionMajor(profile.game_version);
      if (!sections.has(major)) sections.set(major, []);
      sections.get(major)!.push(profile);
    });
    const ordered = Array.from(sections.entries()).sort((a, b) =>
      b[0].localeCompare(a[0], undefined, { numeric: true }),
    );
    const out: VirtualRow[] = [];
    ordered.forEach(([version, list]) => {
      out.push({ type: "header", version });
      out.push(...chunk(list));
    });
    return out;
  }, [sortedProfiles, selectedVersions, columnCount]);

  // Das gewählte Profil steht im Band. Suche und Filter ändern es nicht, nur Klick, Tastatur oder Mausrad.
  const [pickedId, setPickedId] = useState<string | null>(rememberedPick);
  const pick = (profile: Profile) => {
    rememberedPick = profile.id;
    setPickedId(profile.id);
  };
  const picked = allSorted.find((profile) => profile.id === pickedId) ?? allSorted[0] ?? null;
  // Reihenfolge wie auf dem Bildschirm (mit Versionsfilter sind die Zeilen nach Version gruppiert)
  const shownProfiles = useMemo(
    () => virtualRows.flatMap((row) => (row.type === "cards" ? row.profiles : [])),
    [virtualRows],
  );
  const pickedIndex = picked ? shownProfiles.indexOf(picked) : -1;
  // die Scheibe dreht sich beim Wechsel mit
  const turnIndex = picked ? allSorted.indexOf(picked) : 0;
  useEffect(() => {
    turnSlice(turnIndex * -38);
  }, [turnIndex]);

  // Ruhige Zeilen: das Mausrad wählt das nächste/vorige Profil und hält es in der Mitte der Liste
  const listRef = useRef<VirtuosoHandle>(null);
  const wheelArea = useWheelStep(layoutMode === "grid", (direction) => {
    const next = shownProfiles[pickedIndex + direction];
    if (!next) return;
    pick(next);
    const index = virtualRows.findIndex((row) => row.type === "cards" && row.profiles.includes(next));
    listRef.current?.scrollToIndex({ index, align: "center", behavior: "smooth" });
  });

  if (loading) {
    return <EmptyState icon="svg-spinners:ring-resize" message={t('profiles.loadingProfiles')} />;
  }

  if (error) {
    return (
      <EmptyState
        icon="solar:danger-triangle-linear"
        message={error || ""}
      />
    );
  }

  if (profiles.length === 0) {
    return (
      <EmptyState
        icon="solar:widget-linear"
        message={t('profiles.noProfilesFound')}
        action={
          <Button
            variant="3d"
            size="md"
            onClick={() => openWizard(null)}
            icon={<Icon icon="solar:add-circle-linear" className="w-5 h-5" />}
          >
            {t('profiles.createNewProfile')}
          </Button>
        }
      />
    );
  }

  const card = (profile: Profile, mode: "band" | typeof layoutMode) => (
    <ProfileCardV2
      key={profile.id}
      profile={profile}
      layoutMode={mode}
      selected={profile.id === picked?.id}
      onSelect={pick}
      onMods={handleMods}
      onDelete={handleDeleteProfile}
      onOpenFolder={handleOpenFolder}
    />
  );

  return (
    <div ref={wheelArea} className="schnitt-profile-liste">
      {picked && <BandSlot>{card(picked, "band")}</BandSlot>}
      {picked?.banner && (
        <DiscSlot>
          <div className="schnitt-cover">
            <ProfileIconV2 profile={picked} size="lg" className="h-full w-full" />
          </div>
        </DiscSlot>
      )}

      <HeadSlot>
        <SearchWithFilters
          className="schnitt-profile-suche"
          placeholder={t('profiles.searchProfiles')}
          searchValue={searchQuery}
          onSearchChange={setSearchQuery}
          sortOptions={[
            { value: "name", label: t('profiles.sort.name'), icon: "solar:text-linear" },
            { value: "last_played", label: t('profiles.sort.lastPlayed'), icon: "solar:clock-circle-linear" },
            { value: "date_created", label: t('profiles.sort.dateCreated'), icon: "solar:calendar-add-linear" },
            { value: "version_newest", label: t('profiles.sort.versionNewest'), icon: "solar:arrow-down-linear" },
            { value: "version_oldest", label: t('profiles.sort.versionOldest'), icon: "solar:arrow-up-linear" },
          ]}
          sortValue={sortBy}
          onSortChange={setProfilesTabSortBy}
          filterSlot={
            <MultiVersionFilter
              options={getVersionFilterOptions()}
              selected={selectedVersions}
              onToggle={toggleProfilesTabVersionFilter}
              onClear={() => setProfilesTabVersionFilters([])}
            />
          }
        />
        {groups.length > 1 && (
          <GroupTabs
            className="schnitt-profile-gruppen"
            groups={groups}
            activeGroup={activeGroup}
            onGroupChange={setProfilesTabActiveGroup}
            showAddButton={false}
          />
        )}
        <div className="schnitt-switch schnitt-profile-ansicht">
          {LAYOUT_OPTIONS.map((option) => (
            <button
              key={option.mode}
              type="button"
              onClick={() => setProfilesTabLayoutMode(option.mode)}
              aria-pressed={layoutMode === option.mode}
              aria-label={t(option.titleKey)}
              title={t(option.titleKey)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={option.glyph} />
              </svg>
            </button>
          ))}
        </div>
        <button type="button" onClick={handleCreate} title={t('profiles.createNewProfile')} className="schnitt-pill">
          <Icon icon="solar:add-circle-linear" />
          {t('profiles.create')}
        </button>
      </HeadSlot>

      {/* Virtualized profile list. Version-divider headers appear only while a version filter is active. */}
      {virtualRows.length === 0 ? (
        <EmptyState icon="solar:widget-linear" message={t('profiles.noProfilesFound')} />
      ) : (
        <Virtuoso
          ref={listRef}
          data={virtualRows}
          className="custom-scrollbar"
          style={{ height: "100%" }}
          itemContent={(_index, row) => {
            if (row.type === "header") return <h2 className="schnitt-profile-abschnitt">Minecraft {row.version}</h2>;
            if (columnCount === 1) return card(row.profiles[0], layoutMode);
            return <div className="schnitt-profile-kacheln">{row.profiles.map((profile) => card(profile, layoutMode))}</div>;
          }}
        />
      )}

      {confirmDialog}
    </div>
  );
}
