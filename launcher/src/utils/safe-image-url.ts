/**
 * Bildadressen aus fremden Texten (Mod-Beschreibungen, Änderungslisten): nur echte Internet-Adressen
 * über https. Alles andere fällt weg – vor allem `asset.localhost`/`asset:`/`file:`, hinter denen
 * lokale Dateien oder (unter Windows) Netzwerkpfade stehen, dazu `data:` und Adressen ohne Rechnernamen.
 */
export function isSafeImageUrl(url: unknown): url is string {
  if (typeof url !== "string" || !/^\s*https:\/\//i.test(url)) return false;
  try {
    const { protocol, hostname, username, password } = new URL(url);
    const host = hostname.replace(/\.+$/, "").toLowerCase();
    return protocol === "https:" && !username && !password && host.includes(".") && !host.endsWith(".localhost");
  } catch {
    return false;
  }
}

/** `srcset`: jede Adresse darin muss passen, sonst zählt das ganze Attribut nicht. */
export function isSafeSrcSet(value: unknown): boolean {
  const text = Array.isArray(value) ? value.join(", ") : value;
  if (typeof text !== "string") return false;
  const parts = text.split(/[\s,]+/).filter((part) => part && !/^\d+(?:\.\d+)?[wxh]$/i.test(part));
  return parts.length > 0 && parts.every(isSafeImageUrl);
}

/** Attribute, über die ein Element ohne Klick etwas lädt (`href` nur bei SVG-Bildern, die es hier nicht gibt). */
const LOADING_ATTRIBUTES = new Set(["src", "poster", "background", "lowsrc", "dynsrc", "data"]);

/** Darf dieses Attribut so stehen bleiben? Für alles, was nichts nachlädt: ja. */
export function isSafeLoadingAttribute(name: string, value: unknown): boolean {
  const key = name.toLowerCase();
  if (key === "srcset" || key === "imagesrcset") return isSafeSrcSet(value);
  return !LOADING_ATTRIBUTES.has(key) || isSafeImageUrl(value);
}
