package dev.salamiclient.modules.hud;

import dev.salamiclient.module.TextHudModule;
import net.minecraft.client.resources.language.I18n;

import java.util.Locale;

/** Uptime: wie lange du schon auf diesem Server bzw. in dieser Welt bist. */
public final class UptimeModule extends TextHudModule {
	/**
	 * Die Leitung zum Server. Sie bleibt dieselbe, wenn ein Netzwerk dich hinter seinem Proxy auf einen
	 * anderen Unterserver schiebt – die Zeit läuft dann weiter.
	 */
	private static Object session;
	private static long sessionStart;

	public UptimeModule() {
		super("uptime", 0.20, 0.17);
	}

	/**
	 * Bei jedem Beitritt (siehe {@code SalamiClient}), auch wenn das Modul aus ist: wer es später
	 * einschaltet, sieht die ganze Zeit seit dem Verbinden und nicht 0:00:00.
	 */
	public static void onJoin(Object connection) {
		if (connection != session) {
			session = connection;
			sessionStart = System.currentTimeMillis();
		}
	}

	/** Für Tests: Sekunden seit dem Beitritt. */
	public static long seconds() {
		return session == null ? 0 : (System.currentTimeMillis() - sessionStart) / 1000;
	}

	@Override
	protected String label() {
		return I18n.get("salami.module.uptime.label");
	}

	@Override
	protected String value() {
		long seconds = seconds();
		return String.format(Locale.ROOT, "%d:%02d:%02d", seconds / 3600, (seconds / 60) % 60, seconds % 60);
	}
}
