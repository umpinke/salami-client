package dev.salamiclient.gui;

import dev.salamiclient.config.ConfigManager;
import dev.salamiclient.gui.skin.Skins;

/**
 * Der im Spiel gewählte Look der Salami-Menüs. Steht im freien {@code "gui"}-Teil der Config
 * ({@code config/salami/config.json}) und gilt dann vor dem Look aus dem Launcher ({@code -Dsalami.look}).
 * Fehlt er, zeigt das Salami-Menü beim ersten Öffnen die Auswahl ({@link LookChoiceScreen}).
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
	}

	/** Beim Start: einen früher gewählten Look anwenden. */
	public static void applySaved(ConfigManager config) {
		String id = chosen(config);
		if (id != null) {
			Skins.use(id);
		}
	}
}
