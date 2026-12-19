package dev.salamiclient.gui.skin.anschnitt;

import dev.salamiclient.gui.skin.Icons;
import dev.salamiclient.gui.skin.MenuView;
import dev.salamiclient.gui.skin.ModsView;
import dev.salamiclient.gui.skin.Skin;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;

/**
 * Look „Anschnitt“ – der Standard, in der Formsprache des gleichnamigen Looks von Launcher und App: neutral
 * dunkler Grund, kantige Flächen mit angeschnittener Ecke, allein Salami-Rot als Akzent (Hauptaktion, „an“,
 * gewählt), kein Gold. Farben und
 * Formen in {@link Schnitt}; Startmenü und Mod-Liste in {@link AnschnittMenuView} und {@link AnschnittModsView}.
 */
public final class AnschnittSkin implements Skin {
	private static final Ink INK = new Ink(Schnitt.CREAM, Schnitt.MUTED, Schnitt.MEAT_TEXT, Schnitt.WHITE, Schnitt.LINE, Schnitt.WARNING);
	/** Ecke von Fenstern. */
	static final int CUT = 7;

	private final AnschnittMenuView menuView = new AnschnittMenuView();
	private final AnschnittModsView modsView = new AnschnittModsView(this);

	@Override
	public String id() {
		return "anschnitt";
	}

	// ------------------------------------------------------------------ Flächen

	@Override
	public void backdrop(GuiGraphics g, int width, int height) {
		// nur für Vorschauen (Auswahl des Designs): ein leichter Schleier, die Fenster bringen ihre Fläche mit
		g.fill(0, 0, width, height, 0x30000000);
	}

	@Override
	public int backdropTop() {
		return 0;
	}

	/** Fenster: Schatten, Pelle, dunkler Rand. */
	static void window(GuiGraphics g, int x, int y, int w, int h) {
		Schnitt.cut(g, x + 2, y + 3, w, h, CUT, 0x50000000);
		Schnitt.box(g, x, y, w, h, CUT, Schnitt.PELLE, Schnitt.RIND);
		Schnitt.cutOutline(g, x + 1, y + 1, w - 2, h - 2, CUT - 1, 0x16FFFFFF);
	}

	/** Kopfband oben im Fenster (innerhalb des Rands): etwas heller als der Grund, darunter die rote Linie. */
	static void band(GuiGraphics g, int x, int y, int w, int h) {
		Schnitt.cut(g, x + 1, y + 1, w - 2, h - 1, CUT - 1, Schnitt.BAND);
		g.fill(x + 1, y + h - 2, x + w - 1, y + h, Schnitt.MEAT);
		g.fill(x + 1, y + h, x + w - 1, y + h + 2, 0x40000000);
	}

	@Override
	public boolean windowHeader(GuiGraphics g, int x, int y, int width, int height) {
		band(g, x, y, width, height);
		return true;
	}

	@Override
	public void surface(GuiGraphics g, Surface kind, int x, int y, int width, int height) {
		switch (kind) {
			case WINDOW -> window(g, x, y, width, height);
			case SIDE -> {
				if (height <= 26) {
					// Kopf eines Panels: dunkles Band mit roter Kante
					Schnitt.box(g, x, y, width, height, 5, Schnitt.S2, Schnitt.RIND);
					g.fill(x + 1, y + 1, x + 4, y + height - 1, Schnitt.MEAT);
				} else {
					Schnitt.box(g, x, y, width, height, 5, Schnitt.S1, Schnitt.LINE);
					g.fill(x, y, x + 2, y + height, Schnitt.MEAT);
				}
			}
			case CARD -> Schnitt.box(g, x, y, width, height, 4, Schnitt.S1, Schnitt.LINE);
			case POPUP -> {
				Schnitt.cut(g, x + 2, y + 3, width, height, 5, 0x50000000);
				Schnitt.box(g, x, y, width, height, 5, Schnitt.alpha(Schnitt.PELLE, 0xFC), Schnitt.LINE_STRONG);
				g.fill(x + 1, y + 1, x + width - 6, y + 3, Schnitt.MEAT);
			}
			case INPUT -> Schnitt.box(g, x, y, width, height, 0, Schnitt.INPUT, Schnitt.LINE);
		}
	}

	@Override
	public Ink ink(Surface kind) {
		return INK;
	}

	// ------------------------------------------------------------------ Bedienelemente

	@Override
	public void button(GuiGraphics g, Font font, int x, int y, int width, int height, String label, ButtonKind kind, UiState state) {
		plate(g, x, y, width, height, kind, state);
		if (label == null || label.isEmpty()) {
			return;
		}
		int textY = y + (height - 8) / 2 + (state == UiState.PRESSED ? 1 : 0);
		TextFit.drawCentered(g, font, label, x + width / 2, textY, width - 8, buttonInk(kind, state));
	}

	@Override
	public void iconButton(GuiGraphics g, int x, int y, int size, ButtonKind kind, UiState state) {
		plate(g, x, y, size, size, kind, state);
	}

	private static void plate(GuiGraphics g, int x, int y, int w, int h, ButtonKind kind, UiState state) {
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		int c = Math.min(3, h / 4);
		if (state == UiState.DISABLED) {
			if (kind != ButtonKind.GHOST) {
				Schnitt.box(g, x, y, w, h, c, Schnitt.alpha(Schnitt.S2, 0x90), 0);
			}
			return;
		}
		switch (kind) {
			case PRIMARY -> {
				Schnitt.cut(g, x, y, w, h, c, hover ? Schnitt.MEAT_HI : Schnitt.MEAT);
				g.fill(x, y + h - 1, x + w, y + h, 0x50000000);
				if (hover) {
					Schnitt.cutOutline(g, x, y, w, h, c, Schnitt.WHITE);
				}
			}
			case SECONDARY -> Schnitt.box(g, x, y, w, h, c, hover ? Schnitt.S4 : Schnitt.S3, hover ? Schnitt.CREAM : Schnitt.LINE);
			case DANGER -> Schnitt.box(g, x, y, w, h, c, hover ? Schnitt.MEAT_DARK : 0, hover ? Schnitt.MEAT_HI : Schnitt.MEAT);
			case GHOST -> {
				if (hover) {
					Schnitt.box(g, x, y, w, h, c, 0x38000000, Schnitt.LINE_STRONG);
				}
			}
		}
	}

	@Override
	public int buttonInk(ButtonKind kind, UiState state) {
		if (state == UiState.DISABLED) {
			return Schnitt.alpha(Schnitt.FAINT, 0xA0);
		}
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		return switch (kind) {
			case PRIMARY -> Schnitt.WHITE;
			case SECONDARY -> Schnitt.CREAM;
			case DANGER -> hover ? 0xFFFFFFFF : Schnitt.MEAT_TEXT;
			case GHOST -> hover ? 0xFFFFFFFF : Schnitt.CREAM;
		};
	}

	@Override
	public int[] toggleSize() {
		return new int[] {18, 9};
	}

	@Override
	public void toggle(GuiGraphics g, int x, int y, boolean on, UiState state) {
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		if (on) {
			g.fill(x, y, x + 18, y + 9, hover ? Schnitt.MEAT_HI : Schnitt.MEAT);
			g.fill(x + 10, y + 1, x + 17, y + 8, Schnitt.WHITE);
		} else {
			g.fill(x, y, x + 18, y + 9, Schnitt.INPUT);
			GuiDraw.outline(g, x, y, 18, 9, hover ? Schnitt.LINE_STRONG : Schnitt.LINE);
			g.fill(x + 1, y + 1, x + 8, y + 8, hover ? Schnitt.MUTED : Schnitt.FAINT);
		}
		if (hover) {
			GuiDraw.outline(g, x - 1, y - 1, 20, 11, Schnitt.alpha(Schnitt.CREAM, 0x90));
		}
		if (state == UiState.DISABLED) {
			g.fill(x, y, x + 18, y + 9, Schnitt.alpha(Schnitt.PELLE, 0xA0));
		}
	}

	@Override
	public void checkbox(GuiGraphics g, int x, int y, int size, boolean checked, UiState state) {
		boolean hover = state == UiState.HOVER;
		if (checked) {
			g.fill(x, y, x + size, y + size, hover ? Schnitt.MEAT_HI : Schnitt.MEAT);
			if (size >= 7) {
				Icons.check(g, x + (size - 7) / 2, y + (size - 5) / 2, Schnitt.CREAM);
			} else {
				g.fill(x + 2, y + 2, x + size - 2, y + size - 2, Schnitt.CREAM);
			}
		} else {
			g.fill(x, y, x + size, y + size, Schnitt.INPUT);
			GuiDraw.outline(g, x, y, size, size, hover ? Schnitt.CREAM : Schnitt.LINE_STRONG);
		}
		if (state == UiState.DISABLED) {
			g.fill(x, y, x + size, y + size, Schnitt.alpha(Schnitt.PELLE, 0xA0));
		}
	}

	@Override
	public void tab(GuiGraphics g, Font font, int x, int y, int width, int height, String label, String count, boolean active,
		boolean vertical, UiState state) {
		boolean hover = state == UiState.HOVER;
		int textY = y + (height - 8) / 2;
		int textColor = active ? 0xFFFFFFFF : hover ? Schnitt.CREAM : Schnitt.MUTED;
		if (vertical) {
			if (active) {
				Schnitt.cut(g, x, y, width, height, 3, Schnitt.MEAT);
				g.fill(x, y, x + 2, y + height, Schnitt.WHITE);
			} else if (hover) {
				Schnitt.cut(g, x, y, width, height, 3, Schnitt.S3);
			}
			int countW = count == null ? 0 : font.width(count) + 4;
			if (count != null) {
				GuiDraw.text(g, font, count, x + width - 5 - font.width(count), textY, active ? Schnitt.FAT : Schnitt.FAINT, false);
			}
			TextFit.draw(g, font, label, x + 7, textY, width - 12 - countW, textColor);
			return;
		}
		if (active) {
			Schnitt.cut(g, x, y, width, height, 3, Schnitt.MEAT);
		} else {
			Schnitt.box(g, x, y, width, height, 3, hover ? Schnitt.S3 : Schnitt.S1, hover ? Schnitt.LINE_STRONG : 0);
		}
		String text = count == null ? label : label + " " + count;
		TextFit.drawCentered(g, font, text, x + width / 2, textY, width - 6, textColor);
	}

	@Override
	public void row(GuiGraphics g, int x, int y, int width, int height, boolean selected, UiState state) {
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		if (height > 24) {
			int fill = selected ? Schnitt.mix(Schnitt.S1, Schnitt.MEAT, 0.14F) : hover ? Schnitt.S3 : Schnitt.S1;
			Schnitt.box(g, x, y, width, height, 5, fill, selected ? Schnitt.MEAT_HI : hover ? Schnitt.LINE_STRONG : Schnitt.LINE);
			g.fill(x + 1, y + 1, x + 3, y + height - 1, selected || hover ? Schnitt.MEAT_HI : Schnitt.S4);
			if (state == UiState.DISABLED) {
				Schnitt.cut(g, x, y, width, height, 5, Schnitt.alpha(Schnitt.PELLE, 0x90));
			}
			return;
		}
		if (selected) {
			g.fill(x, y, x + width, y + height, Schnitt.alpha(Schnitt.MEAT, 0x50));
			g.fill(x, y, x + 2, y + height, Schnitt.MEAT_HI);
		} else if (hover) {
			g.fill(x, y, x + width, y + height, 0x18FFFFFF);
			g.fill(x, y, x + 2, y + height, Schnitt.MEAT_HI);
		}
	}

	@Override
	public void input(GuiGraphics g, int x, int y, int width, int height, boolean focused) {
		g.fill(x, y, x + width, y + height, Schnitt.INPUT);
		GuiDraw.outline(g, x, y, width, height, focused ? Schnitt.MEAT_HI : Schnitt.LINE_STRONG);
	}

	@Override
	public void slider(GuiGraphics g, int x, int y, int width, int height, float value, UiState state) {
		float v = Math.max(0, Math.min(1, value));
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		int trackY = y + (height - 4) / 2;
		int left = x + 2;
		int right = x + width - 2;
		g.fill(left, trackY, right, trackY + 4, Schnitt.INPUT);
		GuiDraw.outline(g, left, trackY, right - left, 4, Schnitt.LINE);
		int kx = left + Math.round((right - left) * v);
		if (kx > left) {
			g.fill(left, trackY, kx, trackY + 4, state == UiState.DISABLED ? Schnitt.S4 : Schnitt.MEAT);
		}
		int knobH = Math.min(height, 10);
		int ky = y + (height - knobH) / 2;
		g.fill(kx - 2, ky, kx + 2, ky + knobH, state == UiState.DISABLED ? Schnitt.FAINT : hover ? 0xFFFFFFFF : Schnitt.CREAM);
		if (hover) {
			GuiDraw.outline(g, kx - 3, ky - 1, 6, knobH + 2, Schnitt.MEAT_HI);
		}
	}

	@Override
	public void scrollbar(GuiGraphics g, int x, int y, int width, int height, int thumbY, int thumbHeight, UiState state) {
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		int w = Math.min(width, 3);
		int cx = x + (width - w) / 2;
		g.fill(cx, y, cx + w, y + height, 0x30000000);
		g.fill(cx, y + thumbY, cx + w, y + thumbY + thumbHeight, hover ? Schnitt.CREAM : Schnitt.FAINT);
	}

	@Override
	public void badge(GuiGraphics g, Font font, int x, int y, String text) {
		int w = Math.max(11, font.width(text) + 6);
		g.fill(x - w, y, x, y + 11, Schnitt.MEAT);
		GuiDraw.text(g, font, text, x - w + (w - font.width(text) + 1) / 2, y + 2, Schnitt.WHITE, false);
	}

	@Override
	public void tag(GuiGraphics g, Font font, int x, int y, String text) {
		int w = tagWidth(font, text);
		Schnitt.box(g, x, y, w, tagHeight(), 3, 0xE6131315, Schnitt.LINE_STRONG);
		GuiDraw.text(g, font, text, x + 5, y + 3, Schnitt.CREAM, false);
	}

	@Override
	public int tagWidth(Font font, String text) {
		return font.width(text) + 10;
	}

	@Override
	public int tagHeight() {
		return 14;
	}

	@Override
	public void divider(GuiGraphics g, int x, int y, int width, Surface on) {
		g.fill(x, y, x + width, y + 1, Schnitt.LINE);
	}

	// ------------------------------------------------------------------ Schrift

	@Override
	public void heading(GuiGraphics g, Font font, String text, int x, int y, int color, float scale) {
		Schnitt.bold(g, font, text, x, y, color, scale);
	}

	@Override
	public int headingWidth(Font font, String text, float scale) {
		return Schnitt.boldWidth(font, text, scale);
	}

	// ------------------------------------------------------------------ Bildschirme mit eigenem Aufbau

	@Override
	public MenuView menuView() {
		return menuView;
	}

	@Override
	public ModsView modsView() {
		return modsView;
	}
}
