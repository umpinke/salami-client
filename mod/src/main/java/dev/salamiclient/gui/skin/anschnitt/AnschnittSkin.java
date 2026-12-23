package dev.salamiclient.gui.skin.anschnitt;

import dev.salamiclient.gui.skin.Icons;
import dev.salamiclient.gui.skin.MenuView;
import dev.salamiclient.gui.skin.ModsView;
import dev.salamiclient.gui.skin.Skin;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;

/**
 * Look „Anschnitt“ – der Standard, passend zu Launcher und App: durchscheinendes warmes Fast-Schwarz mit kleinen
 * Rundungen, Creme gefüllt nur für die Hauptaktion, Salami-Rot als Zeichen (an, gewählt, Zähler), kein Gold. Farben und
 * Formen in {@link Schnitt}, Schrift in {@link Archivo}; Startmenü und Mod-Liste in {@link AnschnittMenuView} und
 * {@link AnschnittModsView}.
 */
public final class AnschnittSkin implements Skin {
	private static final Ink INK = new Ink(Schnitt.TEXT, Schnitt.MUTED, Schnitt.MEAT_TEXT, Schnitt.ON_CREAM, Schnitt.LINE, Schnitt.WARNING);
	private static final float LABEL = 9F;
	private static final float BODY = 8.7F;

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

	/** Startmenü und Mod-Liste zeichnen ihr Fenster selbst – ohne zusätzlichen Schleier darunter. */
	@Override
	public boolean ownWindow() {
		return true;
	}

	@Override
	public int backdropTop() {
		return 0;
	}

	@Override
	public boolean lineIcons() {
		return true;
	}

	@Override
	public boolean titleLeft() {
		return true;
	}

	/** Fenster: durchscheinender Grund, kaum sichtbarer heller Rand (hält es nachts von der Welt ab). */
	static void window(GuiGraphics g, int x, int y, int w, int h) {
		Schnitt.box(g, x, y, w, h, Schnitt.R_WINDOW, Schnitt.PELLE, Schnitt.LINE);
	}

	/** Kopfzeile der Fenster: kein Band, nur eine feine Linie. */
	@Override
	public boolean windowHeader(GuiGraphics g, int x, int y, int width, int height) {
		g.fill(x + 10, y + height, x + width - 10, y + height + 1, Schnitt.LINE);
		return true;
	}

	@Override
	public void surface(GuiGraphics g, Surface kind, int x, int y, int width, int height) {
		switch (kind) {
			case WINDOW -> window(g, x, y, width, height);
			case SIDE -> {
				if (height <= 26) {
					// Kopf eines Panels: steht allein über der Welt, darum kräftiger
					GuiDraw.rounded(g, x, y, width, height, Schnitt.R_FIELD, Schnitt.PANEL_HEAD);
				} else {
					GuiDraw.rounded(g, x, y, width, height, Schnitt.R_CARD, Schnitt.S1);
				}
			}
			case CARD -> GuiDraw.rounded(g, x, y, width, height, Schnitt.R_CARD, Schnitt.S1);
			case POPUP -> Schnitt.box(g, x, y, width, height, Schnitt.R_CARD, Schnitt.SOLID, Schnitt.LINE_STRONG);
			case INPUT -> Schnitt.box(g, x, y, width, height, Schnitt.R_FIELD, Schnitt.INPUT, Schnitt.LINE);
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
		float centerY = y + height / 2F + (state == UiState.PRESSED ? 1 : 0);
		Archivo.centered(g, font, Archivo.Face.BOLD, label, x + width / 2F, centerY, LABEL, width - 6, buttonInk(kind, state));
	}

	@Override
	public void iconButton(GuiGraphics g, int x, int y, int size, ButtonKind kind, UiState state) {
		plate(g, x, y, size, size, kind, state);
	}

	private static void plate(GuiGraphics g, int x, int y, int w, int h, ButtonKind kind, UiState state) {
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		int r = Math.min(Schnitt.R_CARD, h / 3);
		if (state == UiState.DISABLED) {
			if (kind != ButtonKind.GHOST) {
				GuiDraw.rounded(g, x, y, w, h, r, Schnitt.S1);
			}
			return;
		}
		switch (kind) {
			case PRIMARY -> GuiDraw.rounded(g, x, y, w, h, r, hover ? Schnitt.CREAM_HI : Schnitt.CREAM);
			case SELECTED -> GuiDraw.rounded(g, x, y, w, h, r, hover ? Schnitt.MEAT_HI : Schnitt.MEAT);
			case SECONDARY -> Schnitt.box(g, x, y, w, h, r, hover ? Schnitt.S4 : Schnitt.S3, hover ? Schnitt.LINE_STRONG : 0);
			case DANGER -> Schnitt.box(g, x, y, w, h, r, hover ? Schnitt.MEAT : Schnitt.S1, hover ? 0 : Schnitt.MEAT_TEXT);
			case GHOST -> {
				if (hover) {
					GuiDraw.rounded(g, x, y, w, h, r, Schnitt.S3);
				}
			}
		}
	}

	@Override
	public int buttonInk(ButtonKind kind, UiState state) {
		if (state == UiState.DISABLED) {
			return Schnitt.alpha(Schnitt.FAINT, 0xB0);
		}
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		return switch (kind) {
			case PRIMARY -> Schnitt.ON_CREAM;
			case SELECTED -> Schnitt.WHITE;
			case SECONDARY, GHOST -> hover ? Schnitt.CREAM_HI : Schnitt.CREAM;
			case DANGER -> hover ? Schnitt.WHITE : Schnitt.MEAT_TEXT;
		};
	}

	@Override
	public int[] toggleSize() {
		return new int[] {18, 9};
	}

	@Override
	public void toggle(GuiGraphics g, int x, int y, boolean on, UiState state) {
		if (state == UiState.DISABLED) {
			GuiDraw.rounded(g, x, y, 18, 9, 4, Schnitt.S2);
			GuiDraw.rounded(g, on ? x + 10 : x + 1, y + 1, 7, 7, 3, Schnitt.alpha(Schnitt.FAINT, 0x80));
			return;
		}
		Schnitt.toggle(g, x, y, 18, 9, on, state == UiState.HOVER || state == UiState.PRESSED);
	}

	@Override
	public void checkbox(GuiGraphics g, int x, int y, int size, boolean checked, UiState state) {
		boolean hover = state == UiState.HOVER;
		boolean disabled = state == UiState.DISABLED;
		if (checked) {
			GuiDraw.rounded(g, x, y, size, size, 2, disabled ? Schnitt.S4 : hover ? Schnitt.MEAT_HI : Schnitt.MEAT);
			if (size >= 7) {
				Icons.check(g, x + (size - 7) / 2, y + (size - 5) / 2, disabled ? Schnitt.FAINT : Schnitt.WHITE);
			} else {
				g.fill(x + 2, y + 2, x + size - 2, y + size - 2, disabled ? Schnitt.FAINT : Schnitt.WHITE);
			}
		} else {
			Schnitt.box(g, x, y, size, size, 2, Schnitt.INPUT, disabled ? Schnitt.LINE : hover ? Schnitt.CREAM : Schnitt.LINE_STRONG);
		}
	}

	@Override
	public void tab(GuiGraphics g, Font font, int x, int y, int width, int height, String label, String count, boolean active,
		boolean vertical, UiState state) {
		boolean hover = state == UiState.HOVER;
		int textColor = active ? Schnitt.WHITE : hover ? Schnitt.CREAM : Schnitt.MUTED;
		float centerY = y + height / 2F;
		if (active || hover) {
			GuiDraw.rounded(g, x, y, width, height, Schnitt.R_FIELD, active ? Schnitt.MEAT : Schnitt.S3);
		}
		Archivo.Face face = active ? Archivo.Face.BOLD : Archivo.Face.TEXT;
		if (vertical) {
			float countW = count == null ? 0 : Archivo.right(g, font, Archivo.Face.TEXT, count, x + width - 6, centerY, 8F, width / 2F, textColor) + 4;
			Archivo.fitted(g, font, face, label, x + 7, centerY, LABEL, width - 13 - countW, textColor);
			return;
		}
		Archivo.centered(g, font, face, count == null ? label : label + " " + count, x + width / 2F, centerY, LABEL, width - 6, textColor);
	}

	@Override
	public void row(GuiGraphics g, int x, int y, int width, int height, boolean selected, UiState state) {
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		boolean card = height > 24;
		int r = card ? Schnitt.R_CARD : 3;
		if (selected) {
			if (card) {
				GuiDraw.rounded(g, x, y, width, height, r, Schnitt.S1);
			}
			Schnitt.box(g, x, y, width, height, r, Schnitt.alpha(Schnitt.MEAT, hover ? 0x4C : 0x38), card ? Schnitt.MEAT_HI : 0);
			if (!card) {
				GuiDraw.rounded(g, x, y + 2, 2, height - 4, 1, Schnitt.MEAT_HI);
			}
		} else if (hover) {
			GuiDraw.rounded(g, x, y, width, height, r, card ? Schnitt.S3 : Schnitt.S2);
		} else if (card) {
			GuiDraw.rounded(g, x, y, width, height, r, state == UiState.DISABLED ? Schnitt.alpha(Schnitt.S1, 0x80) : Schnitt.S1);
		}
	}

	@Override
	public void input(GuiGraphics g, int x, int y, int width, int height, boolean focused) {
		Schnitt.box(g, x, y, width, height, Math.min(Schnitt.R_FIELD, height / 3), Schnitt.INPUT, focused ? Schnitt.CREAM : Schnitt.LINE_STRONG);
	}

	@Override
	public void slider(GuiGraphics g, int x, int y, int width, int height, float value, UiState state) {
		float v = Math.max(0, Math.min(1, value));
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		boolean disabled = state == UiState.DISABLED;
		int track = height >= 8 ? 4 : 2;
		int trackY = y + (height - track) / 2;
		int left = x + 2;
		int right = x + width - 2;
		GuiDraw.rounded(g, left, trackY, right - left, track, track / 2, Schnitt.S4);
		int kx = left + Math.round((right - left) * v);
		if (kx > left) {
			GuiDraw.rounded(g, left, trackY, kx - left, track, track / 2, disabled ? Schnitt.S4 : Schnitt.MEAT);
		}
		int knob = height >= 8 ? 8 : Math.max(4, height);
		GuiDraw.rounded(g, kx - knob / 2, y + (height - knob) / 2, knob, knob, knob / 2,
			disabled ? Schnitt.FAINT : hover ? Schnitt.WHITE : Schnitt.CREAM);
	}

	@Override
	public void scrollbar(GuiGraphics g, int x, int y, int width, int height, int thumbY, int thumbHeight, UiState state) {
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		int w = Math.min(width, 2);
		GuiDraw.rounded(g, x + (width - w) / 2, y + thumbY, w, thumbHeight, 1, hover ? Schnitt.CREAM : Schnitt.alpha(Schnitt.CREAM, 0x70));
	}

	@Override
	public void badge(GuiGraphics g, Font font, int x, int y, String text) {
		int w = Math.max(11, (int) Math.ceil(Archivo.width(font, Archivo.Face.BOLD, text, 7.5F)) + 6);
		GuiDraw.rounded(g, x - w, y, w, 11, 5, Schnitt.MEAT);
		Archivo.centered(g, font, Archivo.Face.BOLD, text, x - w / 2F, y + 5.5F, 7.5F, w, Schnitt.WHITE);
	}

	@Override
	public void tag(GuiGraphics g, Font font, int x, int y, String text) {
		int w = tagWidth(font, text);
		GuiDraw.rounded(g, x, y, w, tagHeight(), Schnitt.R_FIELD, Schnitt.SOLID);
		Archivo.centered(g, font, Archivo.Face.TEXT, text, x + w / 2F, y + tagHeight() / 2F, 8F, w - 6, Schnitt.TEXT);
	}

	@Override
	public int tagWidth(Font font, String text) {
		return (int) Math.ceil(Archivo.width(font, Archivo.Face.TEXT, text, 8F)) + 12;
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

	/** Titel breit und fett, Zwischenüberschriften und Namen halbfett; Grundlinie wie bei Minecrafts Schrift. */
	@Override
	public void heading(GuiGraphics g, Font font, String text, int x, int y, int color, float scale) {
		Archivo.draw(g, font, headingFace(scale), text, x, y + 7F * scale - (scale > 1F ? 1F : 0F), headingSize(scale), color);
	}

	@Override
	public int headingWidth(Font font, String text, float scale) {
		return (int) Math.ceil(Archivo.width(font, headingFace(scale), text, headingSize(scale)));
	}

	@Override
	public float ownText(GuiGraphics g, Font font, String text, float x, float y, float maxWidth, int color, float anchor) {
		return Archivo.line(g, font, text, x, y + 7F, BODY, maxWidth, color, anchor);
	}

	@Override
	public float ownTextWidth(Font font, String text) {
		return Archivo.width(font, Archivo.Face.TEXT, text, BODY);
	}

	private static Archivo.Face headingFace(float scale) {
		return scale > 1F ? Archivo.Face.WIDE : Archivo.Face.BOLD;
	}

	private static float headingSize(float scale) {
		return scale > 1F ? 8.7F * scale : 9.5F;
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
