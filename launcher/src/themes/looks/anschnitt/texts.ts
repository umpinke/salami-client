import i18n from "../../../i18n/i18n";

/** Texte des Looks „Anschnitt“ (andere Sprachen fallen auf Englisch zurück). */
const STRINGS: Record<string, Record<string, string>> = {
  de: {
    "schnitt.play.welcome": "Hallo, {{name}}",
    "schnitt.play.welcome_anon": "Willkommen",
    "schnitt.play.mods_one": "{{count}} Mod",
    "schnitt.play.mods_other": "{{count}} Mods",
    "schnitt.play.last": "zuletzt {{when}} gespielt",
    "schnitt.play.cut": "Anschneiden",
    "schnitt.play.version": "Minecraft {{version}} mit {{loader}}",
    "schnitt.play.never": "Noch nie gespielt",
    "schnitt.play.others": "Andere Profile",
    "schnitt.profile.last_played": "Zuletzt gespielt",
    "schnitt.profile.playtime": "Spielzeit",
    "schnitt.profile.size": "Größe",
    "schnitt.profile.settings": "Profileinstellungen",
    "schnitt.profile.folder": "Ordner öffnen",
    "schnitt.profile.export": "Exportieren",
    "schnitt.profile.duplicate": "Duplizieren",
    "schnitt.profiles.open": "Mods und Inhalte",
    "schnitt.skins.wear": "Anziehen",
    "schnitt.skins.worn": "Trägst du gerade",
    "schnitt.skins.turn": "Zieh an der Figur, um sie zu drehen",
    "schnitt.skins.delete_confirm": "„{{name}}“ wirklich löschen?",
    "schnitt.item.enable": "Einschalten",
    "schnitt.item.disable": "Ausschalten",
  },
  en: {
    "schnitt.play.welcome": "Hi, {{name}}",
    "schnitt.play.welcome_anon": "Welcome",
    "schnitt.play.mods_one": "{{count}} mod",
    "schnitt.play.mods_other": "{{count}} mods",
    "schnitt.play.last": "last played {{when}}",
    "schnitt.play.cut": "Slice",
    "schnitt.play.version": "Minecraft {{version}} with {{loader}}",
    "schnitt.play.never": "Never played",
    "schnitt.play.others": "Other profiles",
    "schnitt.profile.last_played": "Last played",
    "schnitt.profile.playtime": "Playtime",
    "schnitt.profile.size": "Size",
    "schnitt.profile.settings": "Profile settings",
    "schnitt.profile.folder": "Open folder",
    "schnitt.profile.export": "Export",
    "schnitt.profile.duplicate": "Duplicate",
    "schnitt.profiles.open": "Mods and content",
    "schnitt.skins.wear": "Wear it",
    "schnitt.skins.worn": "You are wearing this",
    "schnitt.skins.turn": "Drag the figure to turn it",
    "schnitt.skins.delete_confirm": "Really delete “{{name}}”?",
    "schnitt.item.enable": "Enable",
    "schnitt.item.disable": "Disable",
  },
};

for (const [language, strings] of Object.entries(STRINGS)) {
  i18n.addResourceBundle(language, "translation", strings, true, false);
}
