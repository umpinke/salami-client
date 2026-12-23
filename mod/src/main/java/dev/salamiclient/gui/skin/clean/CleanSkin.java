package dev.salamiclient.gui.skin.clean;

import dev.salamiclient.gui.skin.Icons;
import dev.salamiclient.gui.skin.MenuView;
import dev.salamiclient.gui.skin.ModsView;
import dev.salamiclient.gui.skin.Skin;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.ChatFormatting;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.network.chat.Component;

/**
 * Gemeinsame Bausteine der „cleanen“ Looks (Klar, Regal, Panorama, Klassik): flache Flächen mit weich
 * gerundeten Ecken ({@link GuiDraw#rounded}), feine Ränder, Schalter als Pille, nur der Akzent ist
 * Farbe. Jeder Look gibt seine {@link Palette} mit; Startmenü und Mod-Liste kommen aus
 * {@link CleanMenuView} und {@link CleanModsView}. Siehe {@code gui/skin/SKINS.md}.
 */
public abstract class CleanSkin implements Skin {
	protected final Palette p;
	private final String id;
	private final Ink windowInk;
	private final Ink sideInk;
	private final Ink inputInk;
	private final CleanMenuView menuView;
	private final CleanModsView modsView;

	protected CleanSkin(String id, Palette palette) {
		this.id = id;
		this.p = palette;
		this.windowInk = new Ink(p.text(), p.dim(), p.accent(), p.onAccent(), p.line(), p.warning());
		this.sideInk = windowInk;
		this.inputInk = new Ink(p.text(), p.dim(), p.accent(), p.onAccent(), p.line(), p.warning());
		this.menuView = new CleanMenuView(this);
		this.modsView = new CleanModsView(this);
	}

	public Palette palette() {
		return p;
	}

	@Override
	public String id() {
		return id;
	}

	// ------------------------------------------------------------------ Goldschein

	/**
	 * Farbe der feinen Lichtkanten. Früher Gold (wie {@code themes/looks/gold.css}); das wirkte über den dunklen
	 * Flächen gelblich-matschig – jetzt neutrales Weiß, deutlich zurückgenommen.
	 */
	public static final int GOLD = 0xFFFFFFFF;
	private static final int GOLD_LIGHT = 0xFFFFFFFF;
	/** Ränder: fein und neutral. */
	private static final int GOLD_LINE = alpha(GOLD, 0x22);

	/**
	 * Licht von oben: eine feine goldene Kante auf der Oberseite, in der Mitte am hellsten und zu den
	 * Ecken auslaufend; mit {@code wash} &gt; 0 darunter ein weicher Schimmer dieser Höhe.
	 */
	public void goldLight(GuiGraphics g, int x, int y, int w, int h, int strength, int wash) {
		int inset = Math.max(p.radius() - 2, 2);
		int span = w - inset * 2;
		if (span <= 0 || h < 6) {
			return;
		}
		strength = strength * 2 / 5; // neutral statt Gold: dezenter
		int step = Math.max(2, span / 48);
		int depth = 0; // kein Schimmer mehr über der Fläche (gab Farbstich und Streifen)
		for (int i = 0; i < span; i += step) {
			int end = Math.min(i + step, span);
			float t = (i + end) * 0.5F / span * 2F - 1F;
			float light = 1F - t * t;
			int left = x + inset + i;
			int right = x + inset + end;
			g.fill(left, y, right, y + 1, alpha(GOLD_LIGHT, Math.round(strength * light)));
			if (depth > 0) {
				g.fillGradient(left, y + 1, right, y + 1 + depth, alpha(GOLD, Math.round(strength * 0.2F * light)), alpha(GOLD, 0));
			}
		}
	}

	/** Überschriften: die Schriftfarbe, leicht ins Goldene. */
	public int titleColor() {
		return p.text();
	}

	// ------------------------------------------------------------------ Hilfen

	/** Mischt {@code b} zu {@code t} (0..1) in {@code a}; Deckkraft von {@code a}. */
	public static int mix(int a, int b, float t) {
		int ar = (a >> 16) & 0xFF, ag = (a >> 8) & 0xFF, ab = a & 0xFF;
		int br = (b >> 16) & 0xFF, bg = (b >> 8) & 0xFF, bb = b & 0xFF;
		int r = Math.round(ar + (br - ar) * t);
		int gr = Math.round(ag + (bg - ag) * t);
		int bl = Math.round(ab + (bb - ab) * t);
		return (a & 0xFF000000) | (r << 16) | (gr << 8) | bl;
	}

	/** Farbe mit fester Deckkraft (0..255). */
	public static int alpha(int argb, int alpha) {
		return (argb & 0x00FFFFFF) | (Math.max(0, Math.min(255, alpha)) << 24);
	}

	/** Fläche mit Rand: gefüllt, darüber ein feiner Ring. */
	public void box(GuiGraphics g, int x, int y, int w, int h, int radius, int fill, int border) {
		GuiDraw.rounded(g, x, y, w, h, radius, fill);
		if (border != 0) {
			GuiDraw.roundedOutline(g, x, y, w, h, radius, border);
		}
	}

	/** Akzentfläche – bei Klassik als Verlauf von links nach rechts (in Streifen, damit die Ecken rund bleiben). */
	public void accentFill(GuiGraphics g, int x, int y, int w, int h, int radius, boolean hover) {
		int from = hover ? p.accentHover() : p.accent();
		if (p.accent2() == p.accent() || w < 8) {
			GuiDraw.rounded(g, x, y, w, h, radius, from);
			return;
		}
		int to = mix(p.accent2(), 0xFFFFFFFF, hover ? 0.1F : 0F);
		GuiDraw.rounded(g, x, y, w, h, radius, from);
		int inner = Math.max(radius, 2);
		int span = w - inner * 2;
		for (int i = 0; i < span; i += 2) {
			float t = i / (float) span;
			int color = mix(from, to, t * 0.75F);
			g.fill(x + inner + i, y, x + inner + Math.min(i + 2, span), y + h, color);
		}
		GuiDraw.rounded(g, x + w - inner * 2, y, inner * 2, h, radius, mix(from, to, 0.75F));
	}

	/** Weicher Schatten unter schwebenden Flächen. */
	public void shadow(GuiGraphics g, int x, int y, int w, int h, int radius) {
		GuiDraw.rounded(g, x - 1, y + 1, w + 2, h + 3, radius + 1, 0x30000000);
		GuiDraw.rounded(g, x, y + 2, w, h + 2, radius, 0x30000000);
	}

	/** Überschrift in Fett, wahlweise vergrößert. */
	public void bold(GuiGraphics g, Font font, String text, int x, int y, int color, float scale) {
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

	public int boldWidth(Font font, String text, float scale) {
		return Math.round(font.width(Component.literal(text).withStyle(ChatFormatting.BOLD)) * scale);
	}

	// ------------------------------------------------------------------ Flächen

	@Override
	public void backdrop(GuiGraphics g, int width, int height) {
		g.fillGradient(0, 0, width, height, p.veilTop(), p.veilBottom());
	}

	@Override
	public boolean ownWindow() {
		return true;
	}

	@Override
	public int backdropTop() {
		return 0;
	}

	@Override
	public void surface(GuiGraphics g, Surface kind, int x, int y, int width, int height) {
		switch (kind) {
			case WINDOW -> {
				shadow(g, x, y, width, height, p.radius());
				box(g, x, y, width, height, p.radius(), p.window(), GOLD_LINE);
				goldLight(g, x, y, width, height, 0xA0, 34);
			}
			case SIDE -> {
				box(g, x, y, width, height, p.radius(), p.side(), GOLD_LINE);
				goldLight(g, x, y, width, height, 0x80, 28);
			}
			case CARD -> {
				box(g, x, y, width, height, p.radius(), p.card(), 0);
				goldLight(g, x, y, width, height, 0x40, 0);
			}
			case POPUP -> {
				shadow(g, x, y, width, height, p.radius());
				box(g, x, y, width, height, p.radius(), alpha(p.card(), 0xFA), GOLD_LINE);
				goldLight(g, x, y, width, height, 0x90, 20);
			}
			case INPUT -> box(g, x, y, width, height, p.controlRadius(), p.input(), p.line());
		}
	}

	@Override
	public Ink ink(Surface kind) {
		return switch (kind) {
			case SIDE -> sideInk;
			case INPUT -> inputInk;
			default -> windowInk;
		};
	}

	// ------------------------------------------------------------------ Bedienelemente

	@Override
	public void button(GuiGraphics g, Font font, int x, int y, int width, int height, String label, ButtonKind kind, UiState state) {
		iconButton(g, x, y, width, height, kind, state);
		if (label == null || label.isEmpty()) {
			return;
		}
		int textY = y + (height - 8) / 2 + (state == UiState.PRESSED ? 1 : 0);
		TextFit.drawCentered(g, font, label, x + width / 2, textY, width - 8, buttonInk(kind, state));
	}

	@Override
	public void iconButton(GuiGraphics g, int x, int y, int size, ButtonKind kind, UiState state) {
		iconButton(g, x, y, size, size, kind, state);
	}

	/** Rand und Glanz einer Akzentfläche (Haupt-Knopf). */
	public void goldRim(GuiGraphics g, int x, int y, int w, int h, int radius, boolean hover) {
		GuiDraw.roundedOutline(g, x, y, w, h, radius, alpha(GOLD, hover ? 0x90 : 0x30));
		goldLight(g, x, y, w, h, hover ? 0xD0 : 0x90, h / 2);
	}

	private void iconButton(GuiGraphics g, int x, int y, int w, int h, ButtonKind kind, UiState state) {
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		int r = Math.min(p.controlRadius(), h / 2);
		if (state == UiState.DISABLED) {
			if (kind != ButtonKind.GHOST) {
				box(g, x, y, w, h, r, alpha(p.raised(), 0x80), 0);
			}
			return;
		}
		switch (kind) {
			case PRIMARY, SELECTED -> {
				accentFill(g, x, y, w, h, r, hover);
				goldRim(g, x, y, w, h, r, hover);
			}
			case SECONDARY -> box(g, x, y, w, h, r, hover ? mix(p.raised(), 0xFFFFFFFF, 0.08F) : p.raised(), 0);
			case DANGER -> {
				if (hover) {
					box(g, x, y, w, h, r, 0xFFC43C3C, 0);
				} else {
					box(g, x, y, w, h, r, 0x22C43C3C, 0x80C43C3C);
				}
			}
			case GHOST -> {
				if (hover) {
					box(g, x, y, w, h, r, alpha(p.text(), 0x18), 0);
				}
			}
		}
	}

	@Override
	public int buttonInk(ButtonKind kind, UiState state) {
		if (state == UiState.DISABLED) {
			return alpha(p.dim(), 0x90);
		}
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		return switch (kind) {
			case PRIMARY, SELECTED -> p.onAccent();
			case SECONDARY -> p.text();
			case DANGER -> hover ? 0xFFFFFFFF : 0xFFF07A72;
			case GHOST -> hover ? p.text() : p.dim();
		};
	}

	@Override
	public int[] toggleSize() {
		return new int[] {17, 9};
	}

	@Override
	public void toggle(GuiGraphics g, int x, int y, boolean on, UiState state) {
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		int track = on ? (hover ? p.accentHover() : p.accent()) : (hover ? mix(p.raised(), 0xFFFFFFFF, 0.1F) : p.raised());
		GuiDraw.rounded(g, x, y, 17, 9, 4, track);
		if (on) {
			GuiDraw.roundedOutline(g, x, y, 17, 9, 4, alpha(GOLD, 0x30));
		}
		int knobX = on ? x + 9 : x + 1;
		GuiDraw.rounded(g, knobX, y + 1, 7, 7, 3, on ? 0xFFFFFFFF : mix(p.dim(), 0xFFFFFFFF, 0.3F));
		if (state == UiState.DISABLED) {
			GuiDraw.rounded(g, x, y, 17, 9, 4, alpha(p.window(), 0x90));
		}
	}

	@Override
	public void checkbox(GuiGraphics g, int x, int y, int size, boolean checked, UiState state) {
		boolean hover = state == UiState.HOVER;
		int r = Math.min(2, size / 3);
		if (checked) {
			GuiDraw.rounded(g, x, y, size, size, r, hover ? p.accentHover() : p.accent());
			if (size >= 7) {
				Icons.check(g, x + (size - 7) / 2, y + (size - 5) / 2, p.onAccent());
			} else {
				g.fill(x + 2, y + 2, x + size - 2, y + size - 2, p.onAccent());
			}
		} else {
			box(g, x, y, size, size, r, p.input(), hover ? alpha(p.accent(), 0xC0) : alpha(p.text(), 0x40));
		}
		if (state == UiState.DISABLED) {
			GuiDraw.rounded(g, x, y, size, size, r, alpha(p.window(), 0x90));
		}
	}

	@Override
	public void tab(GuiGraphics g, Font font, int x, int y, int width, int height, String label, String count, boolean active,
		boolean vertical, UiState state) {
		boolean hover = state == UiState.HOVER;
		int textY = y + (height - 8) / 2;
		int textColor = active ? p.text() : hover ? p.text() : p.dim();
		switch (p.tabs()) {
			case FILL -> {
				if (active) {
					GuiDraw.rounded(g, x, y, width, height, p.controlRadius(), alpha(p.text(), 0x14));
					if (vertical) {
						GuiDraw.rounded(g, x, y + 3, 2, height - 6, 1, p.accent());
					}
				} else if (hover) {
					GuiDraw.rounded(g, x, y, width, height, p.controlRadius(), alpha(p.text(), 0x0A));
				}
			}
			case PILL -> {
				int r = Math.min(height / 2, 6);
				if (active) {
					GuiDraw.rounded(g, x, y, width, height, r, alpha(p.accent(), 0x48));
					textColor = mix(p.accent(), 0xFFFFFFFF, 0.45F);
				} else if (hover) {
					GuiDraw.rounded(g, x, y, width, height, r, alpha(p.text(), 0x10));
				}
			}
			case UNDERLINE -> {
				if (hover && !active) {
					GuiDraw.rounded(g, x, y, width, height, 2, alpha(p.text(), 0x08));
				}
				if (active) {
					if (vertical) {
						g.fill(x, y + 2, x + 2, y + height - 2, p.accent());
						GuiDraw.rounded(g, x + 2, y, width - 2, height, 2, alpha(p.text(), 0x0C));
					} else {
						g.fill(x + 3, y + height - 2, x + width - 3, y + height, p.accent());
					}
				}
			}
		}
		if (vertical) {
			int countW = count == null ? 0 : font.width(count) + 4;
			if (count != null) {
				GuiDraw.text(g, font, count, x + width - 5 - font.width(count), textY, active ? p.dim() : alpha(p.dim(), 0xB0), false);
			}
			TextFit.draw(g, font, label, x + 7, textY, width - 12 - countW, textColor);
			return;
		}
		String text = count == null ? label : label + " " + count;
		TextFit.drawCentered(g, font, text, x + width / 2, textY, width - 6, textColor);
	}

	@Override
	public void row(GuiGraphics g, int x, int y, int width, int height, boolean selected, UiState state) {
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		if (height > 24) {
			int fill = hover ? p.cardHover() : p.card();
			box(g, x, y, width, height, p.radius(), fill, selected ? alpha(p.accent(), 0xD0) : hover ? alpha(GOLD, 0x50) : alpha(GOLD, 0x14));
			goldLight(g, x, y, width, height, hover ? 0x90 : 0x48, hover ? 16 : 0);
			if (state == UiState.DISABLED) {
				GuiDraw.rounded(g, x, y, width, height, p.radius(), alpha(p.window(), 0x80));
			}
			return;
		}
		if (selected) {
			GuiDraw.rounded(g, x, y, width, height, p.controlRadius(), alpha(p.accent(), 0x30));
		} else if (hover) {
			GuiDraw.rounded(g, x, y, width, height, p.controlRadius(), alpha(p.text(), 0x0E));
		}
	}

	@Override
	public void input(GuiGraphics g, int x, int y, int width, int height, boolean focused) {
		box(g, x, y, width, height, p.controlRadius(), p.input(), focused ? alpha(p.accent(), 0xE0) : p.line());
	}

	@Override
	public void slider(GuiGraphics g, int x, int y, int width, int height, float value, UiState state) {
		float v = Math.max(0, Math.min(1, value));
		int knob = Math.min(8, height);
		int trackY = y + (height - 3) / 2;
		int left = x + knob / 2;
		int right = x + width - knob / 2;
		GuiDraw.rounded(g, left, trackY, right - left, 3, 1, p.raised());
		int kx = left + Math.round((right - left) * v);
		if (kx > left) {
			GuiDraw.rounded(g, left, trackY, kx - left, 3, 1, p.accent());
		}
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		int ky = y + (height - knob) / 2;
		GuiDraw.rounded(g, kx - knob / 2, ky, knob, knob, knob / 2, state == UiState.DISABLED ? p.dim() : 0xFFFFFFFF);
		if (hover) {
			GuiDraw.roundedOutline(g, kx - knob / 2 - 1, ky - 1, knob + 2, knob + 2, knob / 2 + 1, alpha(p.accent(), 0xC0));
		}
	}

	@Override
	public void scrollbar(GuiGraphics g, int x, int y, int width, int height, int thumbY, int thumbHeight, UiState state) {
		boolean hover = state == UiState.HOVER || state == UiState.PRESSED;
		int w = Math.min(width, 3);
		int cx = x + (width - w) / 2;
		GuiDraw.rounded(g, cx, y + thumbY, w, thumbHeight, 1, hover ? alpha(p.text(), 0x90) : alpha(p.text(), 0x40));
	}

	@Override
	public void badge(GuiGraphics g, Font font, int x, int y, String text) {
		int w = Math.max(11, font.width(text) + 7);
		GuiDraw.rounded(g, x - w, y, w, 11, 5, p.accent());
		GuiDraw.text(g, font, text, x - w + (w - font.width(text) + 1) / 2, y + 2, p.onAccent(), false);
	}

	@Override
	public void tag(GuiGraphics g, Font font, int x, int y, String text) {
		int w = tagWidth(font, text);
		box(g, x, y, w, tagHeight(), 3, alpha(p.raised(), 0xE0), p.line());
		GuiDraw.text(g, font, text, x + 5, y + 3, p.text(), false);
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
		g.fill(x, y, x + width, y + 1, alpha(GOLD, 0x1C));
	}

	// ------------------------------------------------------------------ Schrift

	@Override
	public void heading(GuiGraphics g, Font font, String text, int x, int y, int color, float scale) {
		bold(g, font, text, x, y, color, scale);
	}

	@Override
	public int headingWidth(Font font, String text, float scale) {
		return boldWidth(font, text, scale);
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
