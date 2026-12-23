/**
 * Dialog-Vorschau: öffnet jeden Dialog mit Beispieldaten über der Design-Vorschau. Nur zum Gestalten – nicht im Build.
 * In der Konsole von /design-preview.html: `(await import("/src/dev/dialog-preview.tsx")).show("share")`.
 */
import type { ReactNode } from "react";
import ReactDOM from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { toast } from "react-hot-toast";
import { emit } from "@tauri-apps/api/event";
import i18n from "../i18n/i18n";
import { BrowserLoginModal } from "../components/account/BrowserLoginModal";
import { MinecraftAccountManager } from "../components/account/MinecraftAccountManager";
import { AddSkinModal } from "../components/modals/AddSkinModal";
import { ColorPickerModal } from "../components/modals/ColorPickerModal";
import { ConfirmDeleteDialog } from "../components/modals/ConfirmDeleteDialog";
import { CopyWorldDialog } from "../components/modals/CopyWorldDialog";
import { CreditsModal } from "../components/modals/CreditsModal";
import { GroupMigrationModal } from "../components/modals/GroupMigrationModal";
import { LoginRequiredModal } from "../components/modals/LoginRequiredModal";
import { ModpackVersionsModal } from "../components/modals/ModpackVersionsModal";
import { RouteErrorBoundary } from "../components/RouteErrorBoundary";
import { RedeemCodeModal } from "../features/shares/RedeemCodeModal";
import { ShareProfileModal } from "../features/shares/ShareProfileModal";
import { useCrashModalStore } from "../store/crash-modal-store";
import { useImportConfirmStore } from "../store/import-confirm-store";
import { useMinecraftAuthStore } from "../store/minecraft-auth-store";
import { useProfileDuplicateStore } from "../store/profile-duplicate-store";
import { useProfileStore } from "../store/profile-store";
import { useProfileWizardStore } from "../store/profile-wizard-store";
import { createMemoryRouter, RouterProvider } from "react-router-dom";

const LANG = "Mein Survival mit Freunden 2026";
const now = Date.now();
const day = (n: number) => new Date(now + n * 86_400_000).toISOString();

const security = {
  strippedJavaPath: "C:\\java.exe", strippedJvmArgs: null, strippedGameArgs: [], strippedQuickPlayPath: null, strippedLoaderVersion: null,
  rejectedMods: [{ displayName: "seltsame-mod.jar", reason: "path" }], thirdPartyDownloadHosts: ["dateien.example.org"], unverifiedModCount: 2, strippedProfileFlags: [],
};
const provenance = { verifiedCount: 48, unknown: [{ name: "eigene-mod-1.0.jar", reason: "bundled_file" }, { name: "Optik-Paket.zip", reason: "not_on_platform" }], incomplete: false };
const executableContent = { scripts: ["scripts/start.sh"], natives: [], scriptCount: 1, nativeCount: 0, truncated: false };
const noriskPack = { packId: "salami", preselected: true };
const instance = (name: string, extra = {}) => ({
  launcher: "prism_launcher", root: "C:/Prism", instanceDir: `C:/Prism/instances/${name}`, folderName: name, name, gameVersion: "1.21.11", loader: "fabric",
  loaderVersion: "0.19.5", lastPlayed: day(-3), modCount: 42, iconPath: null, unsupported: null, ...extra,
});
const people = [{ uuid: "1", name: "killall123" }, { uuid: "2", name: "KaeseBrot" }];
const shares = [
  { code: "K7QM-2XPA", name: LANG, access: "people", people, at: day(-2), expires: day(28), uses: 3 },
  { code: "9FDT-WL4C", name: "PVP", access: "everyone", people: [], at: day(-9), expires: day(21), uses: 0 },
];

const ANSWERS: Record<string, unknown> = {
  salami_share_contents: { modCount: 42, skipped: ["eigene-mod-1.0.jar"] },
  salami_share_list: { shares, max: 10 },
  salami_share_create: { ...shares[1], code: "M3RV-8ZKE" },
  scan_external_launchers: [
    { launcher: "prism_launcher", displayName: "Prism Launcher", root: "C:/Prism", instancesDir: "C:/Prism/instances", instanceCount: 3, autoDetected: true },
    { launcher: "modrinth_app", displayName: "Modrinth App", root: "D:/Modrinth", instancesDir: "D:/Modrinth/profiles", instanceCount: 1, autoDetected: false },
  ],
  list_external_instances: [instance("Cobblemon"), instance(LANG, { loader: "neoforge" }), instance("Kaputt", { unsupported: "unreadable" })],
  preview_external_instance: {
    ...instance("Cobblemon"), launcherDisplayName: "Prism Launcher", suggestedName: "Cobblemon", suggestedGroup: "Prism", disabledModCount: 0, totalBytes: 9e8, selectedBytes: 8e8,
    buckets: [
      { key: "mods", entryCount: 42, bytes: 21e7, defaultSelected: true }, { key: "config", entryCount: 88, bytes: 4e6, defaultSelected: true },
      { key: "saves", entryCount: 3, bytes: 6e8, defaultSelected: true }, { key: "screenshots", entryCount: 0, bytes: 0, defaultSelected: false },
    ],
    icon: null, security, provenance, executableContent, managedPack: null, noriskPack, warnings: [], alreadyImportedAt: day(-1),
  },
  preview_import_pack: {
    filePath: "C:/x.mrpack", fileName: "Cozy Modpack mit sehr langem Dateinamen 1.4.2.mrpack", fileSize: 8e6, packType: "mrpack", profileName: LANG, group: null,
    gameVersion: "26.3", loader: "fabric", loaderVersion: "0.19.5", modCount: 50, overrideFileCount: 9, security, provenance, noriskPack, executableContent,
  },
  get_fabric_loader_versions: ["0.19.5", "0.19.3"].map((version, i) => ({ loader: { version, stable: i === 0 }, separator: ".", build: 1, maven: "", stable: true })),
  get_system_ram_mb: 16384,
};
type Invoke = (cmd: string, args?: unknown, options?: unknown) => Promise<unknown>;
const internals = (window as unknown as { __TAURI_INTERNALS__: { invoke: Invoke } }).__TAURI_INTERNALS__;
const invoke = internals.invoke;
/** Befehle, die nie antworten (ladende Zustände): `hang.add("scan_external_launchers")`. */
export const hang = new Set<string>();
internals.invoke = (cmd, args, options) => {
  if (hang.has(cmd)) return new Promise(() => undefined);
  return cmd in ANSWERS ? Promise.resolve(ANSWERS[cmd]) : invoke(cmd, args, options);
};

const version = (n: string, i: number) => ({
  id: n, project_id: "p", source: "Modrinth", name: n, version_number: n, changelog: "## Neu\n- Mehr Käse\n- Weniger Abstürze", dependencies: [], game_versions: ["1.21.11", "1.21.10", "1.21.9"],
  loaders: ["fabric"], files: [], date_published: day(-i * 20), downloads: 12345 * (i + 1), release_type: "release", url: "",
});
const versions = { all_versions: ["2.4.0", "2.3.1", "2.3.0-beta.12+mc1.21.11-fabric-langer-name", "2.2.0", "2.1.0"].map(version), installed_version: version("2.3.1", 1), updates_available: true, latest_version: null };

const skin = { id: "s", name: "Steve im Anzug", base64_data: "", variant: "classic", description: null, added_at: day(-1) };

function Broken(): ReactNode {
  throw new Error("Cannot read properties of undefined (reading 'loader_version')");
}

const noop = () => undefined;
const DIALOGS: Record<string, () => ReactNode | void> = {
  delete: () => <ConfirmDeleteDialog isOpen itemName={LANG} onClose={noop} onConfirm={noop} isDeleting={false} />,
  deleting: () => <ConfirmDeleteDialog isOpen itemName="PVP" onClose={noop} onConfirm={noop} isDeleting />,
  copyworld: () => (
    <CopyWorldDialog isOpen sourceWorldName="Salami-Insel" sourceProfileId={profiles()[1].id} availableProfiles={profiles()} isLoadingProfiles={false} isCopying={false} onClose={noop} onConfirm={noop} initialError="Die Welt ist gerade geöffnet." />
  ),
  credits: () => <CreditsModal isOpen onClose={noop} />,
  migration: () => <GroupMigrationModal isOpen onClose={noop} onLaunch={noop} onMigrate={noop} />,
  login: () => {
    useMinecraftAuthStore.setState({ activeAccount: null });
    return <LoginRequiredModal onClose={noop} profileName={LANG} />;
  },
  browserlogin: () => <BrowserLoginModal onCancel={async () => undefined} />,
  accounts: () => <MinecraftAccountManager onClose={noop} />,
  accountsleer: () => {
    useMinecraftAuthStore.setState({ accounts: [], activeAccount: null });
    return <MinecraftAccountManager onClose={noop} />;
  },
  color: () => <ColorPickerModal onClose={noop} />,
  addskin: () => <AddSkinModal onSave={async () => undefined} onAdd={async () => undefined} isLoading={false} />,
  editskin: () => <AddSkinModal skin={skin as never} onSave={async () => undefined} onAdd={async () => undefined} isLoading={false} />,
  modpack: () => <ModpackVersionsModal isOpen onClose={noop} versions={versions as never} modpackName="Cozy Modpack" />,
  redeem: () => <RedeemCodeModal onClose={noop} onDone={noop} />,
  share: () => <ShareProfileModal profile={{ ...profiles()[1], name: LANG }} onClose={noop} />,
  error: () => (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, overflow: "auto" }}>
      <RouterProvider router={createMemoryRouter([{ path: "*", element: <Broken />, errorElement: <RouteErrorBoundary /> }])} />
    </div>
  ),
  // Diese hängen schon im Launcher; die Vorschau öffnet sie über ihren Store oder ihr Ereignis
  duplicate: () => useProfileDuplicateStore.getState().openModal(profiles()[1]),
  wizard: () => useProfileWizardStore.getState().openModal(),
  import: () => void useImportConfirmStore.getState().requestImport("C:/x.mrpack"),
  crash: () =>
    useCrashModalStore.getState().openCrashModal({ profile_id: profiles()[1].id, process_id: "p1", exit_code: -1, success: false, process_metadata: { profile_name: LANG } } as never),
  curseforge: () =>
    void emit("state_event", {
      event_type: "curseforge_manual_downloads", message: JSON.stringify({ files: [
        { name: "Optik-Mod mit einem ziemlich langen Namen", file_name: "optik-mod-fabric-1.21.11-4.2.0.jar", url: "https://a", folder: null, folder_path: null },
        { name: "Schöne Texturen", file_name: "schoene-texturen.zip", url: "https://b", folder: "resourcepacks", folder_path: "C:/x/resourcepacks" },
      ] }),
    }),
  child: () => void emit("state_event", { event_type: "error", error: "InsufficientPrivilegesException", message: "SalamiFan" }),
  toasts: () => {
    toast.success("Profil „PVP“ erstellt", { duration: 60000 });
    toast.error("Der Server antwortet nicht. Prüf deine Internetverbindung und versuch es gleich noch einmal.", { duration: 60000 });
    toast.loading("Sodium wird installiert…");
    toast("Code kopiert", { duration: 60000 });
  },
};
const profiles = () => useProfileStore.getState().profiles;

let root: ReactDOM.Root | null = null;
export function show(name: string) {
  const node = DIALOGS[name]();
  if (!node) return;
  root ??= ReactDOM.createRoot(document.body.appendChild(document.createElement("div")));
  root.render(
    <I18nextProvider i18n={i18n}>
      {name === "error" ? node : <MemoryRouter>{node}</MemoryRouter>}
    </I18nextProvider>,
  );
}
