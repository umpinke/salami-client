package dev.salamiclient.gui.skin.anschnitt;

import dev.salamiclient.render.GuiDraw;
import net.minecraft.ChatFormatting;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.network.chat.Component;

/**
 * Farben und Formen des Looks „Anschnitt“ (Formsprache wie {@code launcher/src/themes/looks/anschnitt}): neutral
 * dunkler Grund (Anthrazit), klares warmes Weiß als Schrift und <b>allein Salami-Rot als Akzent</b> – für die
 * Hauptaktion, „an“ und Gewähltes. Kein Gold: Ränder sind dezent hell, beim Hover weiß bzw. rot. Alle Flächen
 * sind kantig und oben rechts „angeschnitten“ ({@link #cut}); die Scheibe ({@link #slice}) ist das Motiv.
 *
 * <p>Der Grund ist durchscheinend: Fenster und die Flächen darin lassen das Spiel etwas durch (die Flächen
 * liegen auf dem Fenstergrund, zusammen decken sie stärker). Was allein über der Welt steht oder über anderem
 * Text aufklappt (Panels, Popups), nimmt {@link #SOLID}. Rot bleibt deckend.
 */
public final class Schnitt {
	/** Fenstergrund: Anthrazit, durchscheinend. */
	public static final int PELLE = 0xB8131315;
	/** Deckender Grund für alles, was nicht durchscheinen darf (Popups, Panels über der Welt). */
	public static final int SOLID = 0xF4131315;
	public static final int RIND = 0xC0060607;
	/** Kopfband der Fenster (liegt auf dem Fenstergrund). */
	public static final int BAND = 0x5C26262A;
	/** Flächen im Fenster, von dunkel nach hell (liegen auf dem Fenstergrund). */
	public static final int S1 = 0x66303035;
	public static final int S2 = 0x7A3A3B40;
	public static final int S3 = 0x9E46474D;
	public static final int S4 = 0xB85A5B62;
	public static final int INPUT = 0xA60B0B0D;
	/** Salami-Rot: Hauptaktion, an, gewählt. */
	public static final int MEAT = 0xFFD0362F;
	public static final int MEAT_HI = 0xFFEA4A3F;
	public static final int MEAT_DARK = 0xFF8F1F1F;
	/** Rot als Schriftfarbe auf dunklem Grund (heller, damit es lesbar bleibt). */
	public static final int MEAT_TEXT = 0xFFFF6B5E;
	/** Fettaugen der Scheibe; helle Schrift auf Rot. */
	public static final int FAT = 0xFFF4E4DC;
	public static final int CREAM = 0xFFF5F2EF;
	public static final int MUTED = 0xFFB7B3B0;
	public static final int FAINT = 0xFF807C7A;
	public static final int WHITE = 0xFFFFFFFF;
	public static final int LINE = 0x22FFFFFF;
	public static final int LINE_STRONG = 0x55FFFFFF;
	public static final int WARNING = 0xFFFF8F4A;

	private Schnitt() {}

	public static int alpha(int argb, int alpha) {
		return (argb & 0x00FFFFFF) | (Math.max(0, Math.min(255, alpha)) << 24);
	}

	/** Mischt {@code b} zu {@code t} (0..1) in {@code a}; Deckkraft von {@code a}. */
	public static int mix(int a, int b, float t) {
		t = Math.max(0F, Math.min(1F, t));
		int ar = (a >> 16) & 0xFF, ag = (a >> 8) & 0xFF, ab = a & 0xFF;
		int br = (b >> 16) & 0xFF, bg = (b >> 8) & 0xFF, bb = b & 0xFF;
		return (a & 0xFF000000) | (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
	}

	/** Rechteck mit schräg abgeschnittener Ecke oben rechts ({@code c} Pixel); {@code c = 0}: einfaches Rechteck. */
	public static void cut(GuiGraphics g, int x, int y, int w, int h, int c, int color) {
		c = Math.max(0, Math.min(c, Math.min(w, h) - 1));
		for (int i = 0; i < c; i++) {
			g.fill(x, y + i, x + w - (c - i), y + i + 1, color);
		}
		g.fill(x, y + c, x + w, y + h, color);
	}

	/** Rand (1 Pixel) zu {@link #cut}. */
	public static void cutOutline(GuiGraphics g, int x, int y, int w, int h, int c, int color) {
		c = Math.max(0, Math.min(c, Math.min(w, h) - 1));
		g.fill(x, y, x + w - c, y + 1, color);
		for (int i = 0; i < c; i++) {
			g.fill(x + w - c + i, y + i, x + w - c + i + 1, y + i + 1, color);
		}
		g.fill(x + w - 1, y + c, x + w, y + h, color);
		g.fill(x, y + h - 1, x + w - 1, y + h, color);
		g.fill(x, y + 1, x + 1, y + h - 1, color);
	}

	/** Fläche mit Rand. */
	public static void box(GuiGraphics g, int x, int y, int w, int h, int c, int fill, int border) {
		cut(g, x, y, w, h, c, fill);
		if (border != 0) {
			cutOutline(g, x, y, w, h, c, border);
		}
	}

	/** Verlauf von links nach rechts (in Streifen). */
	public static void gradientH(GuiGraphics g, int x, int y, int w, int h, int from, int to) {
		int steps = Math.max(1, Math.min(24, w / 6));
		for (int i = 0; i < steps; i++) {
			int x0 = x + w * i / steps;
			int x1 = x + w * (i + 1) / steps;
			g.fill(x0, y, x1, y + h, mix(from, to, (i + 0.5F) / steps));
		}
	}

	private static void disc(GuiGraphics g, float cx, float cy, float r, int color) {
		int top = (int) Math.floor(cy - r);
		int bottom = (int) Math.ceil(cy + r);
		for (int yy = top; yy < bottom; yy++) {
			float dy = yy + 0.5F - cy;
			float half = r * r - dy * dy;
			if (half <= 0) {
				continue;
			}
			half = (float) Math.sqrt(half);
			g.fill(Math.round(cx - half), yy, Math.round(cx + half), yy + 1, color);
		}
	}

	/** Wo die Fettaugen der Scheibe sitzen: {x, y, radius} in Anteilen des Radius. */
	private static final float[][] FAT_SPOTS = {
		{-0.42F, -0.38F, 0.17F}, {0.28F, -0.5F, 0.12F}, {0.5F, 0.05F, 0.16F}, {-0.08F, 0.08F, 0.13F},
		{-0.55F, 0.22F, 0.11F}, {0.12F, 0.52F, 0.17F}, {-0.3F, 0.58F, 0.09F}, {0.02F, -0.3F, 0.07F}, {0.6F, -0.3F, 0.07F},
	};

	/**
	 * Die Salamischeibe: Pelle, Fleisch, Fettaugen. Mittelpunkt (cx, cy), Radius {@code r} in UI-Pixeln; gezeichnet
	 * in dreifacher Auflösung, damit der Rand rund bleibt.
	 */
	public static void slice(GuiGraphics g, float cx, float cy, float r) {
		g.pose().pushMatrix();
		g.pose().translate(cx, cy);
		g.pose().scale(1 / 3F, 1 / 3F);
		float R = r * 3F;
		disc(g, 0, 0, R, 0xFF5E1215);
		disc(g, 0, 0, R * 0.9F, MEAT);
		disc(g, -R * 0.06F, -R * 0.06F, R * 0.8F, 0xFFCB423A);
		for (float[] spot : FAT_SPOTS) {
			disc(g, spot[0] * R * 0.82F, spot[1] * R * 0.82F, spot[2] * R, FAT);
		}
		g.pose().popMatrix();
	}

	/** Überschrift in Fett, wahlweise vergrößert. */
	public static void bold(GuiGraphics g, Font font, String text, int x, int y, int color, float scale) {
		Component c = Component.literal(text).withStyle(ChatFormatting.BOLD);
		if (scale == 1F) {
			GuiDraw.text(g, font, c, x, y, color, false);
			return;
		}
		g.pose().pushMatrix();
		g.pose().translate(x, y);
		g.pose().scale(scale, scale);
		GuiDraw.text(g, font, c, 0, 0, color, false);
		g.pose().popMatrix();
	}

	public static int boldWidth(Font font, String text, float scale) {
		return Math.round(font.width(Component.literal(text).withStyle(ChatFormatting.BOLD)) * scale);
	}
}
