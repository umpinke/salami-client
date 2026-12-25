import type { Absturzdeutung, Einstellungen, Konto, Lader, Laufansicht, Profil, Programmstart, Versionsliste } from "../typen";

const MINUTE = 60_000;
const STUNDE = 60 * MINUTE;
const TAG = 24 * STUNDE;

export const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

export function profil(n: number, name: string, version: string, loader: Lader, rest: Partial<Profil> = {}): Profil {
  return {
    id: uuid(n),
    name,
    path: `profil-${n}`,
    game_folder: { type: "eigener" },
    game_version: version,
    loader,
    loader_version: null,
    created: Date.now() - n * TAG,
    last_played: null,
    playtime_seconds: 0,
    group: null,
    pinned: false,
    description: null,
    preferred_account_id: null,
    is_standard_version: false,
    client_pack: loader === "fabric",
    disabled_pack_mods: [],
    banner: null,
    background: null,
    modpack_info: null,
    settings: {
      memory: null,
      java_path: null,
      use_custom_java_path: false,
      resolution: null,
      fullscreen: false,
      extra_game_args: [],
      custom_jvm_args: null,
      quick_play_path: null,
    },
    ...rest,
  };
}

const vor = (ms: number) => Date.now() - ms;

export const einige = (): Profil[] => [
  profil(1, "PVP", "1.21.11", "fabric", { last_played: vor(MINUTE), playtime_seconds: 210_000, group: "Freunde" }),
  profil(2, "Salami Client 1.21.11", "1.21.11", "fabric", { last_played: vor(3 * STUNDE), is_standard_version: true, pinned: true, group: "Salami" }),
  profil(3, "Survival", "26.3", "fabric", { last_played: vor(TAG), group: "Freunde" }),
  profil(4, "Cozy Modpack", "26.3", "fabric", { last_played: vor(3 * TAG) }),
  profil(5, "Bauwelt mit Papa", "26.4", "vanilla", { last_played: vor(15 * TAG) }),
  profil(6, "Create Werkstatt", "1.20.1", "forge", { last_played: vor(40 * TAG) }),
  profil(7, "Redstone-Labor", "1.21.8", "neoforge", {}),
];

export const LANGER_NAME = "Survival mit Freunden und Papa";

/** 1.200 Profile mit gemischten Namen, Versionen und Gruppen, jedes Mal dieselben */
export function viele(anzahl = 1200): Profil[] {
  const orte = ["Survival", "Skyblock", "Bedwars", "Creative", "Hardcore", "Modded", "Redstone", "Bauwelt", "Abenteuer", "Speedrun"];
  const versionen = ["26.4", "26.3", "26.1.2", "1.21.11", "1.21.8", "1.20.1", "1.19.2", "1.16.5", "1.12.2", "1.8.9"];
  const lader: Lader[] = ["fabric", "forge", "neoforge", "quilt", "vanilla"];
  const gruppen = [null, null, "Freunde", "Schule", "Archiv", "Server"];
  const aus = <T,>(liste: T[], i: number) => liste[i % liste.length] as T;
  const mehr = Array.from({ length: anzahl - 7 }, (_, i) =>
    profil(i + 100, `${aus(orte, i * 7)} ${i + 1}`, aus(versionen, i * 3 + (i >> 3)), aus(lader, i * 11 + (i >> 4)), {
      last_played: i % 9 ? vor((i + 1) * 5 * STUNDE) : null,
      group: aus(gruppen, i * 5 + (i >> 2)),
    }),
  );
  return [...einige(), ...mehr];
}

export const konten = (): Konto[] => [
  { id: uuid(901), name: "SalamiFan", aktiv: true, ablauf: Math.floor(Date.now() / 1000) + 80_000, neuanmeldung_noetig: false },
  { id: uuid(902), name: "Krustenkoenig", aktiv: false, ablauf: 0, neuanmeldung_noetig: true },
];

export const lauf = (p: Profil, rest: Partial<Laufansicht> = {}): Laufansicht => ({
  id: `lauf-${p.id.slice(-4)}-${Date.now()}`,
  profil: p.id,
  minecraft: p.game_version,
  lader: p.loader === "vanilla" ? null : { art: p.loader, version: "0.18.4" },
  spielordner: `/spiele/${p.path}`,
  begonnen: vor(23 * MINUTE),
  spiel: null,
  begleiter: null,
  ende: null,
  laeuft: true,
  speicher: 2_900_000_000,
  ...rest,
});

export const absturz = { dauer_sekunden: 754, code: -1, signal: null, grund: { art: "absturz" as const, bericht: "crash-2026-12-24_18.02.11-client.txt" } };

export function deutung(grund: string): Absturzdeutung {
  const mod = (n: number, name: string) => ({ name, ort: "inhalt" as const, id: uuid(n) });
  const leer: Absturzdeutung = { art: null, mods: [], verlangt: [], stelle: "java.lang.IllegalStateException: Beispiel" };
  if (grund === "mod") return { ...leer, mods: [mod(20_011, "Rezeptbuch Pro")] };
  if (grund === "zwei") return { ...leer, mods: [mod(20_011, "Rezeptbuch Pro"), mod(20_009, "Minikarte Plus")] };
  if (grund === "unklar") return leer;
  const art = grund as NonNullable<Absturzdeutung["art"]>;
  return art === "fehlt" || art === "fassung" ? { ...leer, art, mods: [mod(20_011, "Rezeptbuch Pro")], verlangt: [{ mod_name: "Rezeptbuch Pro", braucht: "Papierkern" }] } : { ...leer, art };
}

export const BERICHT = `---- Minecraft Crash Report ----
// Ich hab den Schinken nicht angefasst.

Time: 2026-12-24 18:02:11
Description: Rendering overlay

java.lang.NullPointerException: Cannot invoke "Beispiel.breite()" because "bild" is null
	at beispielmod.Anzeige.zeichnen(Anzeige.java:118)
	at beispielmod.Anzeige.bild(Anzeige.java:42)

Mod: beispielmod 1.4.0`;

export const einstellungen = (): Einstellungen => ({
  version: 1,
  is_experimental: false,
  auto_check_updates: true,
  check_beta_channel: false,
  concurrent_downloads: 5,
  concurrent_io_limit: 10,
  enable_discord_presence: true,
  profile_grouping_criterion: "none",
  open_logs_after_starting: false,
  hide_on_process_start: false,
  last_played_profile: null,
  hooks: { pre_launch: null, wrapper: null, post_exit: null },
  global_memory_settings: { min: 1024, max: 4096 },
  global_custom_jvm_args: null,
  custom_game_directory: null,
  use_browser_based_login: true,
  log_level: "info",
  salami_look: null,
  salami_app_sync: false,
  salami_app_clips: false,
  prefer_high_performance_gpu: true,
});

export const programm = (): Programmstart => ({
  version: "3.0.0",
  system: "linux",
  entwicklung: true,
  sprache: "de",
  arbeitsspeicher: 16_384,
  curseforge: true,
  anmeldung_moeglich: true,
  uebernahme: { herkunft: "nichts", profile: [], inhalte: 0, gemeinsame: 0, uebersprungen: [], hinweise: [], vermisst: [], vollstaendig: true },
  neue_konten: 0,
  fehler: [],
  kaputte_einstellungen: null,
  kaputte_konten: [],
});

const FEST = "26.4 26.3 26.2 26.1.2 26.1.1 26.1 1.21.11 1.21.10 1.21.8 1.21.5 1.21.4 1.21.1 1.20.6 1.20.4 1.20.1 1.19.4 1.19.2 1.18.2 1.17.1 1.16.5 1.15.2 1.14.4 1.12.2 1.8.9 1.7.10";
export const versionen = (): Versionsliste => ({
  latest: { release: "26.4", snapshot: "26.5-snapshot-2" },
  versions: [
    ...["26.5-snapshot-2", "26.5-snapshot-1"].map((id) => ({ id, type: "snapshot" as const, releaseTime: "2026-12-15T12:00:00Z" })),
    ...FEST.split(" ").map((id) => ({ id, type: "release" as const, releaseTime: "2026-01-01T12:00:00Z" })),
  ],
});
