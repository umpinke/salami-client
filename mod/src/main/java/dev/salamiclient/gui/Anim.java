package dev.salamiclient.gui;

import dev.salamiclient.modules.client.GuiScaleModule;

/**
 * Kurze, ruhige Übergänge der Menüs (wie im Launcher: 150–200 ms). Abschaltbar im Modul „Oberfläche“
 * ({@link GuiScaleModule#animations()}) – dann springt alles sofort ans Ziel.
 *
 * <p>Ein Bildschirm hält ein {@code Anim}, ruft pro Bild einmal {@link #frame()} auf und bewegt seine Werte
 * mit {@link #toward} bzw. {@link #smooth}.
 */
public final class Anim {
	/** Dauer eines Übergangs von 0 nach 1 in Millisekunden. */
	public static final float DURATION_MS = 170F;

	private long last = -1;
	private float delta;

	/** Zu Beginn jedes Bildes: Zeit seit dem letzten Bild (höchstens 100 ms, damit nach Rucklern nichts springt). */
	public float frame() {
		long now = System.nanoTime();
		delta = last < 0 ? 0F : Math.min(100F, (now - last) / 1_000_000F);
		last = now;
		return delta;
	}

	/** Millisekunden seit dem vorigen Bild. */
	public float delta() {
		return delta;
	}

	public static boolean enabled() {
		return GuiScaleModule.animations();
	}

	/** Bewegt {@code current} gleichmäßig auf {@code target} zu (volle Strecke 0..1 in {@link #DURATION_MS}). */
	public float toward(float current, float target) {
		if (!enabled()) {
			return target;
		}
		float step = delta / DURATION_MS;
		return current < target ? Math.min(target, current + step) : Math.max(target, current - step);
	}

	/** Weiches Nachziehen (Scrollen): legt in etwa {@link #DURATION_MS} den größten Teil des Wegs zurück. */
	public double smooth(double current, double target) {
		if (!enabled() || Math.abs(target - current) < 0.5) {
			return target;
		}
		double factor = 1 - Math.exp(-delta / (DURATION_MS / 3.5));
		return current + (target - current) * factor;
	}

	/** Langsam raus (für Einblenden, Aufklappen). */
	public static float easeOut(float t) {
		float u = 1F - Math.clamp(t, 0F, 1F);
		return 1F - u * u * u;
	}
}
