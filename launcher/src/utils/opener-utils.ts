import { invoke } from "@tauri-apps/api/core";

/** Zeigt eine Datei in ihrem Ordner (Explorer/Finder). Der Launcher prüft den Pfad. */
export async function revealItemInDir(path: string): Promise<void> {
  await invoke("reveal_path", { path });
}
