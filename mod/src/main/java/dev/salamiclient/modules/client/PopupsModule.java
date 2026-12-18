package dev.salamiclient.modules.client;

import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.setting.NumberSetting;

/**
 * Meldungen als Popup: An = Meldungen der Mod erscheinen als Karten oben rechts ({@code gui.Popups}),
 * Aus = wie früher im Chat. Nachrichten von Freunden stehen immer im Chat.
 */
public final class PopupsModule extends Module {
	private static PopupsModule instance;

	private final NumberSetting duration = add(new NumberSetting("duration", 5, 2, 15, 0.5).unit("s"));

	public PopupsModule() {
		super("popups", Category.CLIENT, true);
		instance = this;
	}

	public static boolean on() {
		return instance != null && instance.isEnabled();
	}

	/** Wie lange eine Karte stehen bleibt (ms). */
	public static long durationMs() {
		return instance == null ? 5000L : Math.round(instance.duration.get() * 1000.0);
	}
}
