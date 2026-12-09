import i18n from "../../i18n/i18n";

/** Texte für Rust Beta (andere Sprachen fallen auf Englisch zurück). */
const STRINGS: Record<string, Record<string, string>> = {
  de: {
    "rust_beta.title": "Rust Beta",
    "rust_beta.badge": "BETA",
    "rust_beta.description":
      "Spiele Minecraft {{version}} als Neuschreibung in Rust (Horizon). Sie läuft ohne Java und schafft auf schwachen PCs oft ein Vielfaches an FPS.",
    "rust_beta.toggle": "Rust Beta einschalten",
    "rust_beta.toggle.description": "Zeigt auf der Startseite „In Rust spielen“. Dein normales Salami-Minecraft bleibt, wie es ist.",
    "rust_beta.catches.title": "Die Haken bei Rust",
    "rust_beta.catch.unofficial": "Inoffiziell: Horizon ist ein Fan-Projekt und gehört nicht zu Mojang oder Microsoft. Es kann jederzeit verschwinden.",
    "rust_beta.catch.version": "Nur Minecraft {{version}} – keine anderen Versionen.",
    "rust_beta.catch.mods": "Keine Mods: Salami Client, Capes, Cosmetics, Emotes, Sodium und alle anderen Java-Mods laufen dort nicht.",
    "rust_beta.catch.bugs": "Nightly-Builds: Es fehlen noch Dinge, Abstürze und Fehler sind normal.",
    "rust_beta.catch.servers": "Server: Viele Server lassen nur das echte Java-Minecraft rein oder werfen dich wegen Anti-Cheat raus. Gedacht für Einzelspieler und LAN.",
    "rust_beta.catch.worlds": "Welten: Eigener Spielordner. Mach eine Sicherung, bevor du eine Welt aus dem normalen Minecraft dort öffnest.",
    "rust_beta.catch.download": "Download: Beim ersten Start ca. 80 MB plus Minecraft {{version}}. Das Vorbereiten dauert ein paar Minuten.",
    "rust_beta.catch.gpu": "Grafikkarte: Braucht Vulkan (Windows auch DirectX 12). Sehr alte Grafikchips gehen nicht.",
    "rust_beta.unsupported": "Für dieses System gibt es Minecraft in Rust nicht.",
    "rust_beta.confirm.title": "Rust Beta einschalten?",
    "rust_beta.confirm.message":
      "Minecraft in Rust ist eine Beta von Fans und kein offizielles Minecraft. Mods, der Salami Client und viele Server funktionieren dort nicht, und es kann abstürzen. Trotzdem einschalten?",
    "rust_beta.confirm.button": "Einschalten",
    "rust_beta.installed": "Installiert: {{build}}",
    "rust_beta.not_installed": "Noch nicht installiert – passiert beim ersten Start.",
    "rust_beta.open_folder": "Welten-Ordner",
    "rust_beta.play": "In Rust spielen",
    "rust_beta.play.subtitle": "Minecraft {{version}} · ohne Java",
    "rust_beta.preparing": "Wird vorbereitet …",
    "rust_beta.running": "Läuft",
    "rust_beta.failed": "Minecraft in Rust: {{error}}",
    "rust_beta.credits.label": "Rust Beta beruht auf",
    "rust_beta.credits.name": "Horizon – Ludovic Marie und die Horizon-Mitwirkenden",
    "rust_beta.credits.detail": "Minecraft 26.3 in Rust · MIT, LGPL-3.0, GPL-3.0 · Salami-Build: github.com/leoluvus/salami-rust",
    "rust_beta.credits.short": "Credits: Horizon von Ludovic Marie und den Horizon-Mitwirkenden (MIT, LGPL-3.0, GPL-3.0). Gebaut als Salami Rust.",
    "rust_beta.credits.source": "Quellcode",
  },
  en: {
    "rust_beta.title": "Rust Beta",
    "rust_beta.badge": "BETA",
    "rust_beta.description":
      "Play Minecraft {{version}} rewritten in Rust (Horizon). It runs without Java and often reaches many times the FPS on weak PCs.",
    "rust_beta.toggle": "Turn on Rust Beta",
    "rust_beta.toggle.description": "Shows “Play in Rust” on the home page. Your normal Salami Minecraft stays as it is.",
    "rust_beta.catches.title": "The catches with Rust",
    "rust_beta.catch.unofficial": "Unofficial: Horizon is a fan project, not part of Mojang or Microsoft. It may disappear at any time.",
    "rust_beta.catch.version": "Only Minecraft {{version}} – no other versions.",
    "rust_beta.catch.mods": "No mods: Salami Client, capes, cosmetics, emotes, Sodium and all other Java mods don't run there.",
    "rust_beta.catch.bugs": "Nightly builds: things are still missing, crashes and bugs are normal.",
    "rust_beta.catch.servers": "Servers: many servers only let real Java Minecraft in or kick you through anti-cheat. Meant for singleplayer and LAN.",
    "rust_beta.catch.worlds": "Worlds: separate game folder. Back up a world before opening it there.",
    "rust_beta.catch.download": "Download: about 80 MB plus Minecraft {{version}} on first start. Preparing takes a few minutes.",
    "rust_beta.catch.gpu": "Graphics: needs Vulkan (or DirectX 12 on Windows). Very old graphics chips won't work.",
    "rust_beta.unsupported": "Minecraft in Rust isn't available for this system.",
    "rust_beta.confirm.title": "Turn on Rust Beta?",
    "rust_beta.confirm.message":
      "Minecraft in Rust is a beta made by fans, not official Minecraft. Mods, the Salami Client and many servers don't work there, and it may crash. Turn it on anyway?",
    "rust_beta.confirm.button": "Turn on",
    "rust_beta.installed": "Installed: {{build}}",
    "rust_beta.not_installed": "Not installed yet – happens on first start.",
    "rust_beta.open_folder": "Worlds folder",
    "rust_beta.play": "Play in Rust",
    "rust_beta.play.subtitle": "Minecraft {{version}} · no Java",
    "rust_beta.preparing": "Preparing …",
    "rust_beta.running": "Running",
    "rust_beta.failed": "Minecraft in Rust: {{error}}",
    "rust_beta.credits.label": "Rust Beta is built on",
    "rust_beta.credits.name": "Horizon – Ludovic Marie and the Horizon contributors",
    "rust_beta.credits.detail": "Minecraft 26.3 in Rust · MIT, LGPL-3.0, GPL-3.0 · Salami build: github.com/leoluvus/salami-rust",
    "rust_beta.credits.short": "Credits: Horizon by Ludovic Marie and the Horizon contributors (MIT, LGPL-3.0, GPL-3.0). Built as Salami Rust.",
    "rust_beta.credits.source": "Source code",
  },
};

let registered = false;

export function registerRustBetaStrings(): void {
  if (registered) return;
  for (const [lng, strings] of Object.entries(STRINGS)) {
    i18n.addResourceBundle(lng, "translation", strings, true, false);
  }
  registered = true;
}

registerRustBetaStrings();
