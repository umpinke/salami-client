package dev.salamiclient.gui.wardrobe;

import dev.salamiclient.gui.SalamiWindow;
import dev.salamiclient.gui.skin.ModIcons;
import dev.salamiclient.gui.skin.anschnitt.Archivo;
import dev.salamiclient.gui.skin.anschnitt.Schnitt;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;

import java.util.List;

/**
 * Farben und kleine Bausteine von Garderobe, Outfits und Emote-Menü. Alle Maße in UI-Pixeln des Fensters; bei Text ist y
 * die Oberkante seiner Zeile (Zeilenhöhe = Schriftgröße + 1, aufgerundet), wie in den Entwürfen gemessen.
 */
public final class Kit {
	public static final int RED_DEEP = 0xFF6B1717;
	public static final int RED_DEEP_HI = 0xFF7F1F1F;
	public static final int ON_RED = 0xFFF3C9B8;
	public static final int CARD = 0xFF3B2724;
	public static final int CARD_HI = 0xFF4A332F;
	public static final int WORN = 0xFFB52B27;
	public static final int WORN_HI = 0xFFC2322D;
	/** Leiser Text auf {@link #WORN}. */
	public static final int ON_WORN = 0xFFF9DCCF;
	public static final int ACCENT = 0xFFD2352F;
	public static final int QUIET = 0xFFCDB3A4;
	public static final int CALM = 0xFFE2CBBD;
	public static final int FIELD = 0xFF140B0A;
	public static final int BUTTON = 0xFF45302C;
	public static final int HEART = 0xFFFF6B5F;
	public static final int CREAM = Schnitt.CREAM;
	public static final int ON_CREAM = Schnitt.ON_CREAM;
	public static final int WARNING = Schnitt.WARNING;
	public static final int WHITE = Schnitt.WHITE;

	private Kit() {}

	/** Mitte der Versalien einer Textzeile mit Oberkante {@code y}. */
	private static float center(float y, float size) {
		return y + (float) Math.ceil(size + 1F) / 2F - 0.2F * size;
	}

	/** Liefert die gezeichnete Breite; zu langer Text wird kleiner und endet dann mit „…“. */
	public static float text(GuiGraphics g, Font font, Archivo.Face face, String text, float x, float y, float size, float max, int color) {
		return Archivo.fitted(g, font, face, text, x, center(y, size), size, max, color);
	}

	public static float right(GuiGraphics g, Font font, Archivo.Face face, String text, float right, float y, float size, float max, int color) {
		return Archivo.right(g, font, face, text, right, center(y, size), size, max, color);
	}

	public static void centered(GuiGraphics g, Font font, Archivo.Face face, String text, float x, float y, float size, float max, int color) {
		Archivo.centered(g, font, face, text, x, center(y, size), size, max, color);
	}

	/** Passt der Name nicht, wird die Schrift stufenlos bis {@code small} kleiner, erst danach kommt „…“. */
	public static void shrinking(GuiGraphics g, Font font, Archivo.Face face, String text, float x, float y, float size, float small, float max, int color) {
		float width = Archivo.width(font, face, text, size);
		float shown = width <= max ? size : Math.max(small, size * max / width * 0.985F);
		String cut = text;
		while (cut.length() > 1 && Archivo.width(font, face, cut.equals(text) ? cut : cut + "…", shown) > max) {
			cut = cut.substring(0, cut.length() - 1).stripTrailing();
		}
		Archivo.draw(g, font, face, cut.equals(text) ? cut : cut + "…", x, Archivo.middle(center(y, size), shown), shown, color);
	}

	/** Symbol an beliebiger Stelle, auch zwischen ganzen Pixeln. */
	public static void icon(GuiGraphics g, String id, float x, float y, float size, int color) {
		g.pose().pushMatrix();
		g.pose().translate(x, y);
		g.pose().scale(size / 64F, size / 64F);
		ModIcons.draw(g, id, 0, 0, 64, color);
		g.pose().popMatrix();
	}

	public static void box(GuiGraphics g, int[] r, int radius, int color) {
		GuiDraw.rounded(g, r[0], r[1], r[2] - r[0], r[3] - r[1], radius, color);
	}

	public static void outline(GuiGraphics g, int[] r, int radius, int color) {
		GuiDraw.roundedOutline(g, r[0], r[1], r[2] - r[0], r[3] - r[1], radius, color);
	}

	public static int[] rect(int x, int y, int w, int h) {
		return new int[] {x, y, x + w, y + h};
	}

	/** Runde Marke mit einer Zahl. */
	public static void counter(GuiGraphics g, Font font, float x, float y, int number, int fill, int color) {
		dot(g, x, y, 9F, fill);
		Archivo.centered(g, font, Archivo.Face.BOLD, String.valueOf(number), x + 4.5F, y + 4.5F, 5.7F, 8F, color);
	}

	/** Gefüllter Kreis. */
	public static void dot(GuiGraphics g, float x, float y, float size, int color) {
		g.pose().pushMatrix();
		g.pose().translate(x, y);
		g.pose().scale(size / 12F, size / 12F);
		GuiDraw.rounded(g, 0, 0, 12, 12, 6, color);
		g.pose().popMatrix();
	}

	/** Cremefarbener Kreis mit Haken: angelegt. */
	public static void check(GuiGraphics g, float x, float y, float size) {
		dot(g, x, y, size, CREAM);
		float icon = size * 0.72F;
		icon(g, "menu_check", x + (size - icon) / 2F, y + (size - icon) / 2F, icon, WORN);
	}

	/** Kleine Fläche mit einem Symbol in der Ecke eines Bildes: gesperrt, wird geprüft, ausgeblendet. */
	public static void plate(GuiGraphics g, int x, int y, String icon, float size, int fill, int color) {
		GuiDraw.rounded(g, x, y, 11, 11, Schnitt.R_FIELD, fill);
		icon(g, icon, x + (11F - size) / 2F, y + (11F - size) / 2F, size, color);
	}

	/** Breite eines Knopfs aus Symbol (oder {@code null}) und Text. */
	public static int buttonWidth(Font font, String icon, String label, float size, float air) {
		return Math.round(Archivo.width(font, Archivo.Face.BOLD, label, size) + (icon == null ? 0F : 10F) + 2F * air);
	}

	/** Knopf mit Symbol (7) und fettem Text, beides zusammen mittig. */
	public static void button(GuiGraphics g, Font font, int[] r, String icon, String label, float size, int radius, int fill, int color) {
		box(g, r, radius, fill);
		float iconW = icon == null ? 0F : 10F;
		float w = Math.min(Archivo.width(g, font, Archivo.Face.BOLD, label, size), r[2] - r[0] - iconW - 5F);
		float x = (r[0] + r[2] - w - iconW) / 2F;
		float middle = (r[1] + r[3]) / 2F;
		if (icon != null) {
			icon(g, icon, x, middle - 3.5F, 7F, color);
		}
		Archivo.fitted(g, font, Archivo.Face.BOLD, label, x + iconW, middle, size, w + 0.5F, color);
	}

	/** Filterknopf mit runden Enden. */
	public static void chip(GuiGraphics g, Font font, int[] r, String icon, String label, boolean active, boolean hover) {
		box(g, r, 6, active ? CREAM : hover ? CARD_HI : CARD);
		int color = active ? ON_CREAM : hover ? CREAM : CALM;
		float iconW = icon == null ? 0F : icon.equals("heart") ? 8F : 9F;
		float size = icon == null || icon.equals("heart") ? 6F : 7F;
		Archivo.Face face = active ? Archivo.Face.BOLD : Archivo.Face.TEXT;
		float w = Math.min(Archivo.width(g, font, face, label, 6.2F), r[2] - r[0] - iconW - 6F);
		float x = (r[0] + r[2] - w - iconW) / 2F;
		float middle = (r[1] + r[3]) / 2F;
		if (icon != null) {
			icon(g, icon, x, middle - size / 2F, size, color);
		}
		Archivo.fitted(g, font, face, label, x + iconW, middle, 6.2F, w + 0.5F, color);
	}

	/** Umrandete Taste („B“, „1 bis 8“); liefert ihre Breite. */
	public static float key(GuiGraphics g, Font font, String label, float x, float y, int color, int text) {
		int w = (int) Math.ceil(Archivo.width(g, font, Archivo.Face.BOLD, label, 5.7F)) + 6;
		GuiDraw.roundedOutline(g, Math.round(x), Math.round(y), w, 10, 3, color);
		Archivo.centered(g, font, Archivo.Face.BOLD, label, Math.round(x) + w / 2F, y + 5F, 5.7F, w, text);
		return w;
	}

	/** Rollbahn mit Griff; {@code track} = {x, y, Breite, Höhe}. */
	public static void scrollbar(GuiGraphics g, int[] track, int[] thumb, boolean hover) {
		if (thumb == null) {
			return;
		}
		GuiDraw.rounded(g, track[0], track[1], track[2], track[3], 1, FIELD);
		GuiDraw.rounded(g, track[0], thumb[0], track[2], thumb[1], 1, hover ? CREAM : QUIET);
	}

	/** Mittig in einem leeren Raster: Symbol, fette Zeile, leise Zeile; der Block beginnt bei {@code y}. */
	public static void empty(GuiGraphics g, Font font, float centerX, float y, float max, String icon, String title, String text) {
		icon(g, icon, centerX - 8F, y, 16F, QUIET);
		centered(g, font, Archivo.Face.BOLD, title, centerX, y + 21F, 7.5F, max, CREAM);
		List<String> lines = Archivo.twoLines(font, Archivo.Face.TEXT, text, 6.2F, max);
		for (int i = 0; i < lines.size(); i++) {
			centered(g, font, Archivo.Face.TEXT, lines.get(i), centerX, y + 35F + i * 8F, 6.2F, max, QUIET);
		}
	}

	/** {@code tint} mit halber Deckkraft und so weiter: Weiß mit {@code alpha} von 0 bis 1. */
	public static int faded(float alpha) {
		return Math.round(alpha * 255F) << 24 | 0xFFFFFF;
	}

	public static boolean inside(int[] r, double x, double y) {
		return SalamiWindow.inside(r, x, y);
	}
}
