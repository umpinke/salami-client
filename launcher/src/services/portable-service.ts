// USB-Stick-Modus (Backend: commands/portable_command.rs, portable.rs)
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export interface PortableStatus {
  portable: boolean;
  data_dir: string | null;
  accounts: { locked: boolean; has_password: boolean };
}

export interface PortableExportResult {
  folder: string;
  exe: string;
  files: number;
  bytes: number;
  with_account: boolean;
}

export interface PortableExportProgress {
  copied_bytes: number;
  total_bytes: number;
  file: string;
}

export const getPortableStatus = () => invoke<PortableStatus>("portable_status");

export const unlockPortable = (password: string) => invoke<void>("portable_unlock", { password });

export const setPortablePassword = (password: string) =>
  invoke<void>("portable_set_password", { password });

export const exportToStick = (targetDir: string, password: string | null) =>
  invoke<PortableExportResult>("portable_export", { targetDir, password });

export const onExportProgress = (cb: (p: PortableExportProgress) => void): Promise<UnlistenFn> =>
  listen<PortableExportProgress>("portable-export-progress", (e) => cb(e.payload));

/** Fehlertext aus einem CommandError oder Error. */
export function portableError(err: unknown): string {
  if (typeof err === "string") return err;
  if (err && typeof err === "object" && "message" in err) return String((err as { message: unknown }).message);
  return String(err);
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1).replace(".", ",")} GB`;
  return `${Math.round(bytes / 1e6)} MB`;
}
