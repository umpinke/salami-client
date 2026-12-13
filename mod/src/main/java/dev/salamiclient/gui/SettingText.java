package dev.salamiclient.gui;

import dev.salamiclient.setting.ColorSetting;
import dev.salamiclient.setting.ModeSetting;
import dev.salamiclient.setting.Setting;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.locale.Language;

import java.util.Locale;

/** Anzeigetexte für Einstellungen – gemeinsam für ClickGUI und Mods-Menü. */
public final class SettingText {
	private SettingText() {}

	/** Text ohne Platzhalter: {@code I18n.get} hielte ein „(%)“ für einen und lieferte „Format error“. */
	private static String raw(String key) {
		return Language.getInstance().getOrDefault(key).replace("%%", "%");
	}

	/** Modulspezifischer Name, sonst generischer ("salami.setting.keybind"), sonst die ID. */
	public static String label(Setting<?> setting) {
		String specific = setting.translationKey();
		if (Language.getInstance().has(specific)) {
			return raw(specific);
		}
		String generic = "salami.setting." + setting.id();
		return Language.getInstance().has(generic) ? raw(generic) : setting.id();
	}

	/** Anzeigename des gewählten Modus: modulspezifisch, sonst generisch, sonst Enum-Name. */
	public static String modeLabel(ModeSetting<?> mode) {
		String specific = mode.valueTranslationKey();
		if (Language.getInstance().has(specific)) {
			return I18n.get(specific);
		}
		String generic = "salami.setting." + mode.id() + "." + mode.get().name().toLowerCase(Locale.ROOT);
		return Language.getInstance().has(generic) ? I18n.get(generic) : mode.get().name();
	}

	/** Anzeigename eines beliebigen Werts einer Auswahl (z. B. des Standards). */
	public static String modeLabel(ModeSetting<?> mode, Enum<?> value) {
		String name = value.name().toLowerCase(Locale.ROOT);
		String specific = mode.translationKey() + "." + name;
		if (Language.getInstance().has(specific)) {
			return I18n.get(specific);
		}
		String generic = "salami.setting." + mode.id() + "." + name;
		return Language.getInstance().has(generic) ? I18n.get(generic) : value.name();
	}

	/** Anzeigename eines Geräts; leer = Standardgerät. */
	public static String deviceLabel(String device) {
		return device.isEmpty() ? I18n.get("salami.setting.device.default") : device;
	}

	/** Standardwert als kurzer Text für den Tooltip oder {@code null}, wenn er sich nicht gut zeigen lässt. */
	public static String defaultValue(Setting<?> setting) {
		if (setting instanceof dev.salamiclient.setting.BoolSetting bool) {
			return I18n.get(bool.defaultValue() ? "salami.on" : "salami.off");
		}
		if (setting instanceof dev.salamiclient.setting.NumberSetting number) {
			return number.display(number.defaultValue());
		}
		if (setting instanceof ModeSetting<?> mode) {
			return modeLabel(mode, mode.defaultValue());
		}
		if (setting instanceof dev.salamiclient.setting.DeviceSetting device) {
			return deviceLabel(device.defaultValue());
		}
		if (setting instanceof ColorSetting color) {
			return ColorSetting.toHex(color.defaultValue());
		}
		if (setting instanceof dev.salamiclient.setting.TextSetting text) {
			return text.defaultValue().isEmpty() ? "–" : "„" + text.defaultValue() + "“";
		}
		return null;
	}

	/** Überschrift eines Abschnitts: modulspezifisch ({@code salami.module.<modul>.group.<id>}), sonst {@code salami.group.<id>}. */
	public static String group(dev.salamiclient.module.Module module, String id) {
		String specific = module.translationKey() + ".group." + id;
		if (Language.getInstance().has(specific)) {
			return I18n.get(specific);
		}
		String generic = "salami.group." + id;
		return Language.getInstance().has(generic) ? I18n.get(generic) : id;
	}

	/** Beschreibung einer Einstellung oder {@code null}. */
	public static String description(Setting<?> setting) {
		String key = setting.translationKey() + ".desc";
		if (Language.getInstance().has(key)) {
			return raw(key);
		}
		String generic = "salami.setting." + setting.id() + ".desc";
		if (Language.getInstance().has(generic)) {
			return raw(generic);
		}
		return setting instanceof ColorSetting ? I18n.get("salami.colorpicker.hint") : null;
	}
}
