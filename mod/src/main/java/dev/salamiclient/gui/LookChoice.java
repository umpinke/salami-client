package dev.salamiclient.gui;

import dev.salamiclient.config.ConfigManager;
import dev.salamiclient.config.SettingsProfiles;
import dev.salamiclient.gui.skin.Skins;

/**
 * Der im Spiel gewählte Look der Salami-Menüs. Steht im freien {@code "gui"}-Teil der Config
 * ({@code config/salami/config.json}). Standard ist „Anschnitt“ ({@link Skins#DEFAULT}); ändern lässt er sich
 * unter Configs → „Design des Menüs“ ({@link LookChoiceScreen}).
 *
 * <p>Die Wahl gilt in allen Versionen und Launcher-Profilen: sie steht zusätzlich im gemeinsamen Ordner der
 * Einstellungs-Profile ({@link SettingsProfiles#sharedLook}), und eine Instanz ohne eigene Wahl übernimmt sie.
 */
public final class LookChoice {
	private static final String KEY = "look";
	private static final String GENERATION_KEY = "look_generation";
	/** 2 = „Anschnitt“ ist Standard (kompaktes Menü). */
	private static final int GENERATION = 2;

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
		// neue Spieler bekommen ohne Nachfrage den Standard „Anschnitt“; gefragt wird nur noch in Tests
		return chosen(config) == null && "ask".equals(System.getProperty("salami.lookchoice"));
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
		if (SettingsProfiles.sharedLookGeneration() < GENERATION) {
			SettingsProfiles.setSharedLookGeneration(GENERATION);
		}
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

	/**
	 * Einmalig auf den neuen Standard „Anschnitt“ umstellen: wer vorher (vor Generation 2) einen der älteren
	 * Looks gewählt hatte, sieht das neue Menü; danach gilt wieder, was er unter Configs wählt. Hat eine andere
	 * Version/ein anderes Profil schon umgestellt, zählt die dort seither getroffene Wahl.
	 */
	private static void migrate(ConfigManager config) {
		if (config.gui().has(GENERATION_KEY) && config.gui().get(GENERATION_KEY).isJsonPrimitive()
			&& config.gui().get(GENERATION_KEY).getAsInt() >= GENERATION) {
			return;
		}
		config.gui().addProperty(GENERATION_KEY, GENERATION);
		String shared = SettingsProfiles.sharedLook();
		if (SettingsProfiles.sharedLookGeneration() >= GENERATION && shared != null && Skins.exists(shared)) {
			config.gui().addProperty(KEY, shared);
		} else {
			config.gui().addProperty(KEY, Skins.DEFAULT);
			SettingsProfiles.setSharedLook(Skins.DEFAULT);
			SettingsProfiles.setSharedLookGeneration(GENERATION);
		}
		config.markDirty();
	}

	/** Beim Start: einen früher gewählten Look anwenden. */
	public static void applySaved(ConfigManager config) {
		if (!"skip".equals(System.getProperty("salami.lookchoice")) && System.getProperty("salami.testlook") == null) {
			migrate(config);
		}
		if (chosen(config) == null) {
			adoptShared(config);
		}
		String id = chosen(config);
		if (id != null) {
			Skins.use(id);
		}
	}
}
