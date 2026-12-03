package dev.salamiclient.gui;

import dev.salamiclient.config.ConfigManager;
import dev.salamiclient.config.SettingsProfiles;
import dev.salamiclient.gui.skin.Skins;

/**
 * Der im Spiel gewählte Look der Salami-Menüs. Steht im freien {@code "gui"}-Teil der Config
 * ({@code config/salami/config.json}) und gilt dann vor dem Look aus dem Launcher ({@code -Dsalami.look}).
 * Fehlt er, zeigt das Salami-Menü beim ersten Öffnen die Auswahl ({@link LookChoiceScreen}).
 *
 * <p>Die Wahl gilt in allen Versionen und Launcher-Profilen: sie steht zusätzlich im gemeinsamen Ordner der
 * Einstellungs-Profile ({@link SettingsProfiles#sharedLook}), und eine Instanz ohne eigene Wahl übernimmt sie.
 */
public final class LookChoice {
	private static final String KEY = "look";

	private LookChoice() {}

	/** Der gewählte Look oder {@code null}, solange der Spieler noch nicht gewählt hat. */
	public static String chosen(ConfigManager config) {
		if (!config.gui().has(KEY) || !config.gui().get(KEY).isJsonPrimitive()) {
			return null;
		}
		String id = config.gui().get(KEY).getAsString();
		return Skins.exists(id) ? id : null;
	}

	/**
	 * Soll das Salami-Menü die Auswahl zeigen? Ja, solange nichts gewählt ist – außer mit
	 * {@code -Dsalami.lookchoice=skip} (Gametests).
	 */
	public static boolean shouldAsk(ConfigManager config) {
		if (chosen(config) == null) {
			adoptShared(config);
		}
		return chosen(config) == null && !"skip".equals(System.getProperty("salami.lookchoice"));
	}

	/** Look wählen: gilt sofort und wird gespeichert. */
	public static void choose(ConfigManager config, String id) {
		if (!Skins.exists(id)) {
			return;
		}
		config.gui().addProperty(KEY, id);
		config.markDirty();
		Skins.use(id);
		SettingsProfiles.setSharedLook(id);
	}

	/** Ohne eigene Wahl: den Look übernehmen, der in einer anderen Version/einem anderen Profil gewählt wurde. */
	private static void adoptShared(ConfigManager config) {
		String shared = SettingsProfiles.sharedLook();
		if (shared != null && Skins.exists(shared)) {
			config.gui().addProperty(KEY, shared);
			config.markDirty();
			Skins.use(shared);
		}
	}

	/** Beim Start: einen früher gewählten Look anwenden. */
	public static void applySaved(ConfigManager config) {
		if (chosen(config) == null) {
			adoptShared(config);
		}
		String id = chosen(config);
		if (id != null) {
			Skins.use(id);
		}
	}
}
