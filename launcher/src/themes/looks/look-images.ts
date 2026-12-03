import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { allowUserMedia, getImagePreview } from "../../services/tauri-service";
import type { Profile } from "../../types/profile";

/**
 * Echte Bilder aus dem Spiel für die Looks: das Titelbild-Panorama aus der Minecraft-Jar, die
 * eigenen Screenshots des Spielers und ein selbst gewähltes Hintergrundbild. Alles kommt vom
 * Rechner des Spielers – der Launcher liefert keine Minecraft-Bilder mit.
 */

interface ScreenshotInfo {
  filename: string;
  path: string;
  modified: string | null;
}

/** Die sechs Seiten des Minecraft-Panoramas als anzeigbare URLs (0 vorne … 4 oben, 5 unten). */
export function useMinecraftPanorama(minecraftVersion: string | null | undefined): string[] | null {
  const [faces, setFaces] = useState<string[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    invoke<string[] | null>("get_minecraft_panorama", { minecraftVersion: minecraftVersion ?? null })
      .then((paths) => {
        if (!cancelled) setFaces(paths && paths.length === 6 ? paths.map((p) => convertFileSrc(p)) : null);
      })
      .catch(() => !cancelled && setFaces(null));
    return () => {
      cancelled = true;
    };
  }, [minecraftVersion]);
  return faces;
}

/** Die neuesten eigenen Screenshots über alle Profile, als kleine Vorschaubilder (data-URLs). */
export function useRecentScreenshots(profiles: Profile[], count: number): string[] {
  const [images, setImages] = useState<string[]>([]);
  const ids = profiles.map((profile) => profile.id).join(",");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const lists = await Promise.all(
        profiles.map((profile) =>
          invoke<ScreenshotInfo[]>("list_profile_screenshots", { profileId: profile.id }).catch(() => [] as ScreenshotInfo[]),
        ),
      );
      const newest = lists
        .flat()
        .sort((a, b) => (b.modified ?? "").localeCompare(a.modified ?? ""))
        .slice(0, count);
      const previews = await Promise.all(
        newest.map((shot) =>
          getImagePreview({ path: shot.path, width: 640, height: 360, quality: 80 })
            .then((res) => `data:image/jpeg;base64,${res.base64_image}`)
            .catch(() => null),
        ),
      );
      if (!cancelled) setImages(previews.filter((url): url is string => !!url));
    })();
    return () => {
      cancelled = true;
    };
    // nur neu laden, wenn sich die Profile ändern
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, count]);

  return images;
}

/** Ein selbst gewähltes Bild (Pfad) anzeigbar machen; null, solange es nicht freigegeben ist. */
export function useUserImage(path: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    setUrl(null);
    if (!path) return;
    let cancelled = false;
    allowUserMedia([path], true)
      .catch(() => [])
      .finally(() => {
        if (!cancelled) setUrl(convertFileSrc(path));
      });
    return () => {
      cancelled = true;
    };
  }, [path]);
  return url;
}
