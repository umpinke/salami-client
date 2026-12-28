import { invoke } from "@tauri-apps/api/core";

/** Stand der Kopplung mit der Salami-App (siehe `integrations::salami_app::AppStatus`). */
export interface SalamiAppStatus {
  available: boolean;
  enabled: boolean;
  linked: boolean;
  /** Mit dem aktiven Konto ist ein Handy gekoppelt – erst dann lädt der Launcher etwas hoch. */
  paired?: boolean;
  accountName: string | null;
  pendingSessions: number;
  storageFull: boolean;
  /** Clip-Speicher voll: bis zum nächsten Launcher-Start werden keine Clips hochgeladen. */
  clipsStorageFull: boolean;
  downloadUrl: string;
  privacyUrl: string;
}

/** Kopplungscode: 6 Ziffern, 10 min gültig; `qrSvg` enthält genau `url`. */
export interface SalamiPairCode {
  code: string;
  expiresAt: string;
  url: string;
  qrSvg: string;
}

export interface SalamiDevice {
  id: string;
  name: string;
  pairedAt: string | null;
  lastSeen: string | null;
}

/** Ein PC, auf dem dieses Konto mit dem Salami-Server verbunden ist. */
export interface SalamiSignedInLauncher {
  id: string;
  signedInAt: string | null;
  lastSeen: string | null;
  thisLauncher: boolean;
}

export interface SalamiDeviceList {
  devices: SalamiDevice[];
  launchers: SalamiSignedInLauncher[];
}

export const SalamiAppService = {
  status: () => invoke<SalamiAppStatus>("salami_app_status"),
  pairCode: () => invoke<SalamiPairCode>("salami_app_pair_code"),
  devices: () => invoke<SalamiDeviceList>("salami_app_devices"),
  removeDevice: (id: string) => invoke<void>("salami_app_remove_device", { id }),
  signOutEverywhere: () => invoke<void>("salami_app_sign_out_everywhere"),
  deleteData: () => invoke<number>("salami_app_delete_data"),
};

/** Fehlertext aus einem Tauri-Befehl (CommandError kommt als Objekt mit `message`). */
export { errorText } from "../../utils/error-text";
