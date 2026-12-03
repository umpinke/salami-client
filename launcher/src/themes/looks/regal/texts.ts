import i18n from "../../../i18n/i18n";

/** Texte des Looks „Regal“ (andere Sprachen fallen auf Englisch zurück). */
const STRINGS: Record<string, Record<string, string>> = {
  de: {
    "regal.nav.create": "Neues Profil",
    "regal.play.selected": "Ausgewähltes Profil",
    "regal.play.welcome": "Willkommen, {{name}}",
    "regal.play.welcome_anon": "Willkommen",
    "regal.play.mods_one": "{{count}} Mod",
    "regal.play.mods_other": "{{count}} Mods",
    "regal.play.jump_in": "Weiterspielen",
    "regal.play.library": "Bibliothek",
    "regal.play.all_profiles": "Alle Profile",
    "regal.play.played": "Gespielt {{time}}",
    "regal.play.never": "Noch nie gespielt",
    "regal.profile.last_played": "Zuletzt gespielt",
    "regal.profile.playtime": "Spielzeit",
    "regal.profile.size": "Größe",
    "regal.profile.settings": "Profileinstellungen",
    "regal.profile.folder": "Ordner öffnen",
    "regal.profile.export": "Exportieren",
    "regal.profile.duplicate": "Duplizieren",
    "regal.item.enable": "Einschalten",
    "regal.item.disable": "Ausschalten",
  },
  en: {
    "regal.nav.create": "New profile",
    "regal.play.selected": "Selected profile",
    "regal.play.welcome": "Welcome, {{name}}",
    "regal.play.welcome_anon": "Welcome",
    "regal.play.mods_one": "{{count}} mod",
    "regal.play.mods_other": "{{count}} mods",
    "regal.play.jump_in": "Jump back in",
    "regal.play.library": "Library",
    "regal.play.all_profiles": "All profiles",
    "regal.play.played": "Played {{time}}",
    "regal.play.never": "Never played",
    "regal.profile.last_played": "Last played",
    "regal.profile.playtime": "Playtime",
    "regal.profile.size": "Size",
    "regal.profile.settings": "Profile settings",
    "regal.profile.folder": "Open folder",
    "regal.profile.export": "Export",
    "regal.profile.duplicate": "Duplicate",
    "regal.item.enable": "Enable",
    "regal.item.disable": "Disable",
  },
};

for (const [language, strings] of Object.entries(STRINGS)) {
  i18n.addResourceBundle(language, "translation", strings, true, false);
}
