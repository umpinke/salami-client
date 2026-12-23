package dev.salamiclient.gui.skin.anschnitt;

import dev.salamiclient.gui.skin.ModIcons;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.gui.GuiGraphics;

/**
 * Farben und Formen des Looks „Anschnitt“ im Spiel: warmes, durchscheinendes Fast-Schwarz, Fett-Creme als Schrift und für
 * die eine Hauptaktion, Salami-Rot nur als Zeichen (an, gewählt, wartet auf dich). Kein Gold, kein Verlauf. Flächen haben
 * kleine Rundungen. Nur der Fenstergrund lässt die Welt durchscheinen; Kacheln, Karten und Knöpfe sind fast deckend, sonst
 * liefe der Horizont durch die Beschriftungen und Kacheln einer Reihe sähen verschieden aus.
 *
 * <p>Was allein über der Welt steht oder über anderem Text aufklappt (Popups, Schilder), nimmt {@link #SOLID}.
 */
public final class Schnitt {
	/** Fenstergrund, etwa 85 % deckend. Der rötliche Ton gleicht das Himmelsblau aus, sonst wird das Fenster blaugrau. */
	public static final int PELLE = 0xD826150E;
	/** Fast deckend: Popups und Schilder. */
	public static final int SOLID = 0xF41E1614;
	/** Köpfe der Panels, die einzeln über der Welt stehen. */
	public static final int PANEL_HEAD = 0xF02B201D;
	/** Flächen im Fenster (warmes Braungrau, fast deckend), von ruhig nach hell. */
	public static final int S1 = 0xEB3F3531;
	public static final int S2 = 0xEB473C38;
	public static final int S3 = 0xF05A4D48;
	public static final int S4 = 0xF46C5E58;
	public static final int INPUT = 0xD0130D0B;
	/** Salami-Rot: an, gewählt, Zähler. */
	public static final int MEAT = 0xFFD0362F;
	public static final int MEAT_HI = 0xFFDB443C;
	/** Rot als Schriftfarbe auf dunklem Grund (heller, damit es lesbar bleibt). */
	public static final int MEAT_TEXT = 0xFFFFACA2;
	/** Titel, Namen, Hauptaktion. */
	public static final int CREAM = 0xFFF8EBDC;
	public static final int CREAM_HI = 0xFFFFF8EE;
	/** Schrift auf Creme. */
	public static final int ON_CREAM = 0xFF1C1412;
	public static final int TEXT = 0xFFECE4DC;
	public static final int MUTED = 0xFFD8CEC5;
	/** Nur für Platzhalter und Abgeschaltetes. */
	public static final int FAINT = 0xFFB9AEA5;
	public static final int WHITE = 0xFFFFFFFF;
	public static final int LINE = 0x1CF8EBDC;
	public static final int LINE_STRONG = 0x58F8EBDC;
	public static final int WARNING = 0xFFFFBE94;
	/** Eckenradien: Fenster, Kacheln und Karten, Knöpfe und Felder. */
	public static final int R_WINDOW = 6;
	public static final int R_CARD = 5;
	public static final int R_FIELD = 4;

	private Schnitt() {}

	public static int alpha(int argb, int alpha) {
		return (argb & 0x00FFFFFF) | (Math.max(0, Math.min(255, alpha)) << 24);
	}

	/** Mischt {@code b} zu {@code t} (0..1) in {@code a}, samt Deckkraft. */
	public static int mix(int a, int b, float t) {
		t = Math.max(0F, Math.min(1F, t));
		int out = 0;
		for (int shift = 0; shift <= 24; shift += 8) {
			int from = (a >>> shift) & 0xFF;
			out |= Math.round(from + (((b >>> shift) & 0xFF) - from) * t) << shift;
		}
		return out;
	}

	/** Fläche mit Rundung und feinem Rand (0 = keiner). */
	public static void box(GuiGraphics g, int x, int y, int w, int h, int radius, int fill, int border) {
		GuiDraw.rounded(g, x, y, w, h, radius, fill);
		if (border != 0) {
			GuiDraw.roundedOutline(g, x, y, w, h, radius, border);
		}
	}

	/** Die Salamischeibe als glattes Bild, {@code size × size}. */
	public static void slice(GuiGraphics g, int x, int y, int size) {
		ModIcons.draw(g, "menu_slice", x, y, size, WHITE);
	}

	/** Schalter: an = rot mit weißem Griff rechts, aus = Umriss mit gedämpftem Griff links. */
	public static void toggle(GuiGraphics g, int x, int y, int w, int h, boolean on, boolean hover) {
		int knob = h - 2;
		if (on) {
			GuiDraw.rounded(g, x, y, w, h, h / 2, hover ? MEAT_HI : MEAT);
			GuiDraw.rounded(g, x + w - 1 - knob, y + 1, knob, knob, knob / 2, WHITE);
		} else {
			box(g, x, y, w, h, h / 2, hover ? S4 : S3, hover ? CREAM : LINE_STRONG);
			GuiDraw.rounded(g, x + 1, y + 1, knob, knob, knob / 2, hover ? CREAM : FAINT);
		}
	}
}
