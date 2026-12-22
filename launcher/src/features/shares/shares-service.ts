/**
 * Profile per Code teilen: Aufrufe ins Launcher-Backend (`commands/salami_shares_command.rs`) und die
 * Formen der Server-Antworten (`server/capes/shares.mjs`, README „Profile teilen“).
 */
import { invoke } from "@tauri-apps/api/core";

/** Wer den Code einlösen darf. */
export type ShareAccess = "everyone" | "friends" | "people";

export interface Share {
  /** Mit Bindestrich: ABCD-EFGH */
  code: string;
  name: string;
  access: ShareAccess;
  people: { uuid: string; name: string }[];
  at: string;
  expires: string;
  /** So oft hat ihn schon jemand anderes benutzt. */
  uses: number;
}

export interface ShareContents {
  modCount: number;
  /** Mods, die nicht mitkommen (eigene Dateien). */
  skipped: string[];
}

export const SharesService = {
  contents: (profileId: string) => invoke<ShareContents>("salami_share_contents", { profileId }),
  create: (profileId: string, access: ShareAccess, people: string[]) =>
    invoke<Share>("salami_share_create", { profileId, access, people }),
  list: () => invoke<{ shares: Share[]; max: number }>("salami_share_list"),
  update: (code: string, access: ShareAccess, people: string[]) =>
    invoke<Share>("salami_share_update", { code, access, people }),
  remove: (code: string) => invoke<void>("salami_share_delete", { code }),
  /** Löst einen Code ein; `filePath` geht in die normale Import-Vorschau. */
  open: (code: string) => invoke<{ filePath: string; name: string; from: string }>("salami_share_open", { code }),
};

const CODE_LENGTH = 8;

/** Eingabe → „ABCD-EFGH“ (Großbuchstaben, Bindestrich von selbst, Überzähliges fällt weg). */
export function formatCodeInput(raw: string): string {
  const code = raw.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, CODE_LENGTH);
  return code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

export const isCompleteCode = (code: string) => code.replace("-", "").length === CODE_LENGTH;
