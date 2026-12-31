package dev.salamiclient.gui.skin.anschnitt;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;

import java.util.ArrayList;
import java.util.List;

/**
 * Die Hausschrift Archivo (Launcher, App) im Spiel, erzeugt von {@code mod/tools/skin-textures/archivo.py}. Minecraft
 * verkleinert TTF-Glyphen ohne Zwischenstufen; darum liegt jeder Schnitt in festen <b>Bildschirmpixel</b>-Größen vor.
 * Hier wird die nächste gewählt, 1:1 gezeichnet und auf ganze Bildschirmpixel gerückt – so ist sie bei jeder GUI- und
 * Menügröße scharf. Texte mit Zeichen außerhalb von Latin-1 erscheinen in Minecrafts Schrift.
 */
public final class Archivo {
	private static final int[] SMALL = {7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 27, 30, 33, 36, 40};
	private static final int[] BIG = {9, 11, 13, 15, 17, 19, 21, 24, 26, 28, 30, 34, 39, 45, 51, 60, 68};
	/** Versalhöhe als Anteil der Schriftgröße. */
	private static final float CAP = 0.686F;
	private static final float MIN_FIT = 0.78F;

	public enum Face {
		/** Breit und sehr fett: Titel, „Mods“. */
		WIDE("wide", BIG),
		/** Halbfett: Namen, Knöpfe, Gewähltes. */
		BOLD("bold", SMALL),
		/** Fließtext der eigenen Aufbauten. */
		TEXT("text", SMALL);

		private final int[] sizes;
		private final Style[] styles;

		Face(String file, int[] sizes) {
			this.sizes = sizes;
			styles = new Style[sizes.length];
			for (int i = 0; i < sizes.length; i++) {
				Identifier id = Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "archivo/" + file + "_" + sizes[i]);
				styles[i] = Style.EMPTY.withFont(new FontDescription.Resource(id));
			}
		}

		private int nearest(float px) {
			int best = 0;
			for (int i = 1; i < sizes.length; i++) {
				if (Math.abs(sizes[i] - px) < Math.abs(sizes[best] - px)) {
					best = i;
				}
			}
			return best;
		}
	}

	private Archivo() {}

	private static int guiScale() {
		return Math.max(1, (int) Minecraft.getInstance().getWindow().getGuiScale());
	}

	/** „→“ gibt es in der Schrift nicht; das einzelne Zeichen soll nicht die ganze Zeile in Pixelschrift setzen. */
	private static String arrows(String text) {
		return text.indexOf('→') < 0 ? text : text.replace('→', '›');
	}

	private static boolean covered(String text) {
		for (int i = 0; i < text.length(); i++) {
			char c = text.charAt(i);
			if ((c < 0x20 || c > 0x7E) && (c < 0xA0 || c > 0xFF) && "–—‘’‚“”„•…‹›€−".indexOf(c) < 0) {
				return false;
			}
		}
		return true;
	}

	/** Minecrafts Schrift als Ersatz: gleiche Versalhöhe. */
	private static float fallbackScale(float size) {
		return size * CAP / 7F;
	}

	private static Component fallback(Face face, String text) {
		return face == Face.TEXT ? Component.literal(text) : Component.literal(text).withStyle(net.minecraft.ChatFormatting.BOLD);
	}

	/** Breite in UI-Pixeln bei Schriftgröße {@code size} (UI-Pixel). */
	public static float width(Font font, Face face, String text, float size) {
		return width(font, face, text, size, guiScale() * dev.salamiclient.modules.client.GuiScaleModule.clickGuiScale());
	}

	/** Breite so, wie {@code g} gerade zeichnen würde: in kleinen Fenstern sind die Glyphen verhältnismäßig breiter. */
	public static float width(GuiGraphics g, Font font, Face face, String text, float size) {
		return width(font, face, text, size, guiScale() * Math.max(0.01F, Math.abs(g.pose().m00())));
	}

	/** Glyphen haben ganze Pixelbreiten: mit dem Maßstab messen, in dem gezeichnet wird. */
	private static float width(Font font, Face face, String text, float size, float ratio) {
		if (text == null || text.isEmpty()) {
			return 0F;
		}
		text = arrows(text);
		if (!covered(text)) {
			return font.width(fallback(face, text)) * fallbackScale(size);
		}
		int i = face.nearest(size * ratio);
		float unit = Math.abs(face.sizes[i] - size * ratio) <= size * ratio * 0.08F ? 1F / ratio : size / face.sizes[i];
		return font.getSplitter().stringWidth(Component.literal(text).withStyle(face.styles[i])) * unit;
	}

	/** Zeichnet mit der Grundlinie bei {@code baseline}; liefert die Breite in UI-Pixeln. */
	public static float draw(GuiGraphics g, Font font, Face face, String text, float x, float baseline, float size, int color) {
		return draw(g, font, face, text, x, baseline, size, color, 0F);
	}

	/** {@code anchor}: 0 = ab x, 0,5 = mittig um x, 1 = rechtsbündig an x. */
	private static float draw(GuiGraphics g, Font font, Face face, String text, float x, float baseline, float size, int color, float anchor) {
		if (text == null || text.isEmpty()) {
			return 0F;
		}
		text = arrows(text);
		int gui = guiScale();
		float ratio = gui * Math.max(0.01F, Math.abs(g.pose().m00()));
		Component shown;
		float unit;
		if (covered(text)) {
			int i = face.nearest(size * ratio);
			shown = Component.literal(text).withStyle(face.styles[i]);
			unit = Math.abs(face.sizes[i] - size * ratio) <= size * ratio * 0.08F ? 1F / ratio : size / face.sizes[i];
		} else {
			shown = fallback(face, text);
			unit = fallbackScale(size);
		}
		float width = font.getSplitter().stringWidth(shown) * unit;
		float left = snap(x - width * anchor, ratio, gui * g.pose().m20());
		float base = snap(baseline, ratio, gui * g.pose().m21());
		g.pose().pushMatrix();
		g.pose().translate(left, base);
		g.pose().scale(unit, unit);
		// Minecraft setzt die Grundlinie 7 Einheiten unter die Oberkante
		GuiDraw.text(g, font, shown, 0, -7, color, false);
		g.pose().popMatrix();
		return width;
	}

	private static float snap(float v, float ratio, float offset) {
		return (Math.round(v * ratio + offset) - offset) / ratio;
	}

	/** Grundlinie, bei der Versalien der Größe {@code size} mittig um {@code centerY} stehen. */
	public static float middle(float centerY, float size) {
		return centerY + size * CAP / 2F;
	}

	/** Text und Größe, die in {@code maxWidth} passen: erst kleiner, dann „…“. */
	private record Fit(String text, float size) {}

	private static Fit fit(GuiGraphics g, Font font, Face face, String text, float size, float maxWidth) {
		float ratio = guiScale() * Math.max(0.01F, Math.abs(g.pose().m00()));
		float w = width(font, face, text, size, ratio);
		if (w <= maxWidth || maxWidth <= 0) {
			return new Fit(text, size);
		}
		float small = Math.max(size * MIN_FIT, size * maxWidth / w * 0.98F);
		if (width(font, face, text, small, ratio) <= maxWidth + 0.5F) {
			return new Fit(text, small);
		}
		int end = text.length();
		while (end > 1 && width(font, face, text.substring(0, end).stripTrailing() + "…", small, ratio) > maxWidth) {
			end--;
		}
		return new Fit(text.substring(0, end).stripTrailing() + "…", small);
	}

	public static float fitted(GuiGraphics g, Font font, Face face, String text, float x, float centerY, float size, float maxWidth, int color) {
		Fit f = fit(g, font, face, text, size, maxWidth);
		return draw(g, font, face, f.text(), x, middle(centerY, f.size()), f.size(), color, 0F);
	}

	/** Fließtext auf fester Grundlinie; {@code maxWidth} 0 = ohne Grenze. */
	public static float line(GuiGraphics g, Font font, String text, float x, float baseline, float size, float maxWidth, int color, float anchor) {
		Fit f = fit(g, font, Face.TEXT, text, size, maxWidth);
		return draw(g, font, Face.TEXT, f.text(), x, baseline, f.size(), color, anchor);
	}

	public static void centered(GuiGraphics g, Font font, Face face, String text, float centerX, float centerY, float size, float maxWidth, int color) {
		Fit f = fit(g, font, face, text, size, maxWidth);
		draw(g, font, face, f.text(), centerX, middle(centerY, f.size()), f.size(), color, 0.5F);
	}

	public static float right(GuiGraphics g, Font font, Face face, String text, float right, float centerY, float size, float maxWidth, int color) {
		Fit f = fit(g, font, face, text, size, maxWidth);
		return draw(g, font, face, f.text(), right, middle(centerY, f.size()), f.size(), color, 1F);
	}

	/** Höchstens zwei Zeilen, Umbruch an Leerzeichen und nach Bindestrichen; der Rest bleibt in der zweiten Zeile. */
	public static List<String> twoLines(Font font, Face face, String text, float size, float maxWidth) {
		if (width(font, face, text, size) <= maxWidth) {
			return List.of(text);
		}
		int cut = -1;
		for (int i = 1; i < text.length(); i++) {
			boolean space = text.charAt(i) == ' ';
			boolean hyphen = text.charAt(i - 1) == '-';
			if ((space || hyphen) && (cut < 0 || width(font, face, text.substring(0, i), size) <= maxWidth)) {
				cut = i;
			}
		}
		List<String> lines = new ArrayList<>();
		if (cut < 0) {
			lines.add(text);
		} else {
			lines.add(text.substring(0, cut).trim());
			lines.add(text.substring(cut).trim());
		}
		return lines;
	}
}
