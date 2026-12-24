package dev.salamiclient.gui;

import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.gui.skin.Skin;
import dev.salamiclient.gui.skin.Skins;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.setting.ColorSetting;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;

/**
 * Farbwähler für eine {@link ColorSetting} – als kleines Fenster über ClickGUI oder Mods-Menü:
 * Farbfeld (Sättigung/Helligkeit), Farbton, Deckkraft, Hex-Eingabe, Schnellauswahl, Effekt
 * (Fest/Regenbogen/Verlauf/Pulsieren) mit Tempo und zweiter Farbe, Zurücksetzen. Arbeitet in den
 * (skalierten) Koordinaten des Bildschirms.
 *
 * <p>Mit „Farbe 2“ bearbeiten Farbfeld, Hex und Schnellauswahl die zweite Farbe des Effekts.
 */
public final class ColorPicker {
	private static final int PAD = 6;
	private static final int GAP = 6;
	private static final int INNER_W = 156;
	private static final int FIELD_H = 72;
	private static final int BAR_W = 10;
	private static final int ROW_H = 12;
	private static final int SWATCH = 9;
	public static final int WIDTH = PAD + INNER_W + PAD;
	public static final int HEIGHT = PAD + FIELD_H + GAP + ROW_H + GAP + SWATCH + GAP + ROW_H + PAD;
	/** Mit Effekten (Kacheln mit Namen, Farbe 1/2, Tempo) – bei Farben, die Effekte erlauben. */
	public static final int HEIGHT_EFFECTS = HEIGHT + 9 + 2 * (ROW_H + GAP);
	/** Auf niedrigen Bildschirmen wird das Farbfeld flacher, mindestens so hoch. */
	private static final int MIN_FIELD_H = 24;

	private enum Drag { NONE, FIELD, HUE, ALPHA, SPEED }

	private final ColorSetting setting;
	private final int x0;
	private final int y0;
	private final int fieldH;
	private float hue;
	private float saturation;
	private float value;
	private int alpha;
	/** Zuletzt übernommener Wert – ändert er sich von außen (z. B. Zurücksetzen), neu einlesen. */
	private int shown;
	private Drag drag = Drag.NONE;
	/** Schrift beim Ziehen des Tempo-Reglers (die Breite der Anzeige gehört zum Layout). */
	private Font speedFont;
	private boolean editingHex;
	private String hexBuffer = "";
	private boolean hexInvalid;
	/** Bearbeitet gerade die zweite Farbe (Verlauf, Pulsieren) statt der Grundfarbe. */
	private boolean second;

	/** Öffnet unter (bzw. über) dem Anker, innerhalb von {@code screenW × screenH}. */
	public ColorPicker(ColorSetting setting, int anchorRight, int anchorBottom, int screenW, int screenH) {
		this(setting, anchorRight, anchorBottom - 14, anchorBottom, new int[] {0, 0, screenW, screenH});
	}

	/**
	 * Öffnet unter der Zeile ({@code anchorTop..anchorBottom}), wenn es dort in {@code bounds}
	 * ({@code x0, y0, x1, y1}, z. B. den Fensterrahmen) passt, sonst darüber; passt es in keine Richtung,
	 * dorthin, wo mehr Platz ist, und notfalls an den Rahmen geschoben.
	 */
	public ColorPicker(ColorSetting setting, int anchorRight, int anchorTop, int anchorBottom, int[] bounds) {
		this.setting = setting;
		int full = setting.chromaAllowed() ? HEIGHT_EFFECTS : HEIGHT;
		this.fieldH = Math.max(MIN_FIELD_H, Math.min(FIELD_H, FIELD_H - full + bounds[3] - bounds[1] - 4));
		int height = full - FIELD_H + fieldH;
		int minY = bounds[1] + 2;
		int maxY = bounds[3] - 2;
		int below = anchorBottom + 2;
		int above = anchorTop - 2 - height;
		int y;
		if (below + height <= maxY) {
			y = below;
		} else if (above >= minY) {
			y = above;
		} else {
			y = maxY - anchorBottom > anchorTop - minY ? below : above;
		}
		this.x0 = Math.max(bounds[0] + 2, Math.min(anchorRight - WIDTH, bounds[2] - WIDTH - 2));
		this.y0 = Math.max(minY, Math.min(y, maxY - height));
		load(setting.get());
	}

	public ColorSetting setting() {
		return setting;
	}

	/** Gerade Texteingabe (Hex) – Tasten gehören dann dem Farbwähler. */
	public boolean isEditingText() {
		return editingHex;
	}

	public boolean isDragging() {
		return drag != Drag.NONE;
	}

	private int height() {
		return (setting.chromaAllowed() ? HEIGHT_EFFECTS : HEIGHT) - FIELD_H + fieldH;
	}

	/** Die Farbe, die Farbfeld, Hex und Schnellauswahl gerade bearbeiten. */
	private int target() {
		return second ? setting.color2() : setting.get();
	}

	private void store(int argb) {
		if (second) {
			setting.setColor2(argb);
		} else {
			setting.set(argb);
		}
	}

	private void load(int argb) {
		float[] hsv = ColorSetting.toHsv(argb);
		// Bei Grau/Schwarz den Farbton behalten, sonst springt der Regler auf Rot
		if (hsv[1] > 0 && hsv[2] > 0) {
			hue = hsv[0];
		}
		saturation = hsv[1];
		value = hsv[2];
		alpha = argb >>> 24;
		shown = argb;
	}

	private void apply() {
		int argb = ColorSetting.fromHsv(hue, saturation, value, setting.alphaAllowed() ? alpha : 255);
		shown = argb;
		store(argb);
	}

	// ------------------------------------------------------------------ Layout

	private int fieldW() {
		return INNER_W - GAP - BAR_W - (setting.alphaAllowed() ? GAP + BAR_W : 0);
	}

	private int[] field() {
		return new int[] {x0 + PAD, y0 + PAD, x0 + PAD + fieldW(), y0 + PAD + fieldH};
	}

	private int[] hueBar() {
		int x = field()[2] + GAP;
		return new int[] {x, y0 + PAD, x + BAR_W, y0 + PAD + fieldH};
	}

	private int[] alphaBar() {
		int x = hueBar()[2] + GAP;
		return new int[] {x, y0 + PAD, x + BAR_W, y0 + PAD + fieldH};
	}

	private int hexRowY() {
		return y0 + PAD + fieldH + GAP;
	}

	private int[] preview() {
		return new int[] {x0 + PAD, hexRowY(), x0 + PAD + 18, hexRowY() + ROW_H};
	}

	private int[] hexBox() {
		return new int[] {x0 + PAD + 22, hexRowY(), x0 + PAD + INNER_W, hexRowY() + ROW_H};
	}

	private int swatchY() {
		return hexRowY() + ROW_H + GAP;
	}

	private int[] swatch(int index) {
		int step = (INNER_W + 2) / ColorSetting.PALETTE.length;
		int x = x0 + PAD + index * step;
		return new int[] {x, swatchY(), x + step - 2, swatchY() + SWATCH};
	}

	private int buttonY() {
		return swatchY() + SWATCH + GAP;
	}

	private static String effectName(ColorSetting.Effect effect) {
		return I18n.get("salami.colorpicker.effect." + effect.name().toLowerCase(java.util.Locale.ROOT));
	}

	private static final int CHIP_GAP = 3;

	/** Kachel eines Effekts (zeigt ihn als laufenden Streifen): Klick wählt ihn. */
	private int[] effectChip(int index) {
		int n = ColorSetting.Effect.values().length;
		int left = x0 + PAD;
		int w = (INNER_W - (n - 1) * CHIP_GAP) / n;
		int x = left + index * (w + CHIP_GAP);
		if (index == n - 1) {
			w = left + INNER_W - x; // Rest der Teilung
		}
		return new int[] {x, buttonY(), x + w, buttonY() + ROW_H + 9};
	}

	/** „Farbe 1“ bzw. „Farbe 2“: welche davon Farbfeld, Hex und Schnellauswahl ändern. */
	private int[] colorTab(boolean two) {
		int w = (INNER_W - CHIP_GAP) / 2;
		int x = x0 + PAD + (two ? w + CHIP_GAP : 0);
		int y = buttonY() + ROW_H + 9 + GAP;
		return new int[] {x, y, x + w, y + ROW_H};
	}

	private int effectRowY() {
		return buttonY() + ROW_H + 9 + GAP + ROW_H + GAP;
	}

	/** Zeile unter der Schnellauswahl: Effekte (falls erlaubt), sonst nur Zurücksetzen. */
	private int bottomRowY() {
		return setting.chromaAllowed() ? effectRowY() : buttonY();
	}

	/** Tempo-Regler (Sekunden je Umlauf). */
	private int[] speedSlider(Font font) {
		int right = resetButton(font)[0] - 5;
		return new int[] {x0 + PAD, effectRowY(), right, effectRowY() + ROW_H};
	}

	private boolean usesSecond() {
		return setting.effect() == ColorSetting.Effect.GRADIENT || setting.effect() == ColorSetting.Effect.PULSE;
	}

	/** Zurücksetzen: mit Effekten nur ein Symbol am Ende der letzten Zeile, sonst ein Knopf mit Text. */
	private int[] resetButton(Font font) {
		int right = x0 + PAD + INNER_W;
		int w = setting.chromaAllowed() ? ROW_H + 2 : TextFit.lineWidth(font, I18n.get("salami.colorpicker.reset")) + 12;
		return new int[] {right - w, bottomRowY(), right, bottomRowY() + ROW_H};
	}

	/** Tooltip für die Stelle unter der Maus oder {@code null}. */
	public String tooltip(Font font, int mouseX, int mouseY) {
		if (!contains(mouseX, mouseY)) {
			return null;
		}
		if (setting.chromaAllowed()) {
			ColorSetting.Effect[] effects = ColorSetting.Effect.values();
			for (int i = 0; i < effects.length; i++) {
				if (inside(effectChip(i), mouseX, mouseY)) {
					return effectName(effects[i]) + " – " + I18n.get("salami.colorpicker.effect." + effects[i].name().toLowerCase(java.util.Locale.ROOT) + ".desc");
				}
			}
			if (inside(colorTab(true), mouseX, mouseY)) {
				return I18n.get(usesSecond() ? "salami.colorpicker.second.desc" : "salami.colorpicker.second.off");
			}
			if (inside(speedSlider(font), mouseX, mouseY)) {
				return I18n.get("salami.colorpicker.speed.desc");
			}
		}
		if (inside(resetButton(font), mouseX, mouseY)) {
			return I18n.get("salami.colorpicker.reset.desc", ColorSetting.toHex(setting.defaultValue()));
		}
		return null;
	}

	private static boolean inside(int[] r, double x, double y) {
		return x >= r[0] && x < r[2] && y >= r[1] && y < r[3];
	}

	/** {x0, y0, x1, y1} des Fensters. */
	public int[] bounds() {
		return new int[] {x0, y0, x0 + WIDTH, y0 + height()};
	}

	public boolean contains(double x, double y) {
		return x >= x0 && x < x0 + WIDTH && y >= y0 && y < y0 + height();
	}

	// ------------------------------------------------------------------ Zeichnen

	public void render(GuiGraphics g, Font font, int mouseX, int mouseY) {
		if (second && !usesSecond()) {
			second = false;
			load(setting.get());
		}
		if (target() != shown && drag == Drag.NONE) {
			load(target());
		}
		Skin skin = Skins.current();
		Skin.Ink ink = skin.ink(Skin.Surface.POPUP);
		skin.surface(g, Skin.Surface.POPUP, x0, y0, WIDTH, height());

		// Farbfeld: links weiß → rechts volle Farbe, oben hell → unten schwarz
		int[] f = field();
		int w = f[2] - f[0];
		for (int i = 0; i < w; i++) {
			int top = ColorSetting.fromHsv(hue, i / (float) (w - 1), 1F, 255);
			g.fillGradient(f[0] + i, f[1], f[0] + i + 1, f[3], top, 0xFF000000);
		}
		GuiDraw.outline(g, f[0] - 1, f[1] - 1, w + 2, f[3] - f[1] + 2, ink.line());
		int markX = f[0] + Math.round(saturation * (w - 1));
		int markY = f[1] + Math.round((1 - value) * (fieldH - 1));
		GuiDraw.outline(g, markX - 2, markY - 2, 5, 5, 0xFF000000);
		GuiDraw.outline(g, markX - 1, markY - 1, 3, 3, 0xFFFFFFFF);

		// Farbton
		int[] h = hueBar();
		for (int j = 0; j < fieldH; j++) {
			g.fill(h[0], h[1] + j, h[2], h[1] + j + 1, ColorSetting.fromHsv(j / (float) (fieldH - 1), 1F, 1F, 255));
		}
		GuiDraw.outline(g, h[0] - 1, h[1] - 1, BAR_W + 2, fieldH + 2, ink.line());
		barMarker(g, h, Math.round(hue * (fieldH - 1)));

		int opaque = ColorSetting.fromHsv(hue, saturation, value, 255);
		// Deckkraft
		if (setting.alphaAllowed()) {
			int[] a = alphaBar();
			checker(g, a);
			g.fillGradient(a[0], a[1], a[2], a[3], opaque, opaque & 0x00FFFFFF);
			GuiDraw.outline(g, a[0] - 1, a[1] - 1, BAR_W + 2, fieldH + 2, ink.line());
			barMarker(g, a, Math.round((1 - alpha / 255F) * (fieldH - 1)));
		}

		// Vorschau + Hex
		int[] p = preview();
		checker(g, p);
		if (second) {
			// links die laufende Farbe, rechts die zweite, die gerade bearbeitet wird
			int mid = (p[0] + p[2]) / 2;
			g.fill(p[0], p[1], mid, p[3], setting.argb());
			g.fill(mid, p[1], p[2], p[3], setting.color2());
		} else {
			g.fill(p[0], p[1], p[2], p[3], setting.argb());
		}
		GuiDraw.outline(g, p[0], p[1], p[2] - p[0], p[3] - p[1], ink.line());
		int[] hb = hexBox();
		skin.input(g, hb[0], hb[1], hb[2] - hb[0], hb[3] - hb[1], editingHex);
		if (hexInvalid) {
			GuiDraw.outline(g, hb[0], hb[1], hb[2] - hb[0], hb[3] - hb[1], ink.warning());
		}
		Skin.Ink inputInk = skin.ink(Skin.Surface.INPUT);
		String hex = editingHex ? hexBuffer : ColorSetting.toHex(target());
		TextFit.line(g, font, hex, hb[0] + 3, hb[1] + 2, inputInk.text(), false);
		if (editingHex && (System.currentTimeMillis() / 500) % 2 == 0) {
			int cx = hb[0] + 3 + TextFit.lineWidth(font, hex);
			g.fill(cx, hb[1] + 2, cx + 1, hb[3] - 2, inputInk.text());
		}

		// Schnellauswahl
		for (int i = 0; i < ColorSetting.PALETTE.length; i++) {
			int[] s = swatch(i);
			g.fill(s[0], s[1], s[2], s[3], ColorSetting.PALETTE[i]);
			boolean selected = (second || !setting.isChroma()) && (target() | 0xFF000000) == ColorSetting.PALETTE[i];
			GuiDraw.outline(g, s[0], s[1], s[2] - s[0], s[3] - s[1],
				selected ? ink.accent() : inside(s, mouseX, mouseY) ? ink.text() : ink.line());
		}

		// Effekte als Kacheln, darunter Tempo, zweite Farbe und Zurücksetzen
		if (setting.chromaAllowed()) {
			ColorSetting.Effect[] effects = ColorSetting.Effect.values();
			long now = System.currentTimeMillis();
			for (int i = 0; i < effects.length; i++) {
				int[] c = effectChip(i);
				int cw = c[2] - c[0];
				for (int px = 0; px < cw; px++) {
					int argb = ColorSetting.compute(setting.get(), setting.color2(), effects[i], setting.speed(), setting.saturation(), now,
						px / (float) cw * 0.5F);
					g.fill(c[0] + px, c[1], c[0] + px + 1, c[1] + ROW_H, argb | 0xFF000000);
				}
				boolean active = setting.effect() == effects[i];
				boolean over = inside(c, mouseX, mouseY);
				GuiDraw.outline(g, c[0], c[1], cw, ROW_H, active ? ink.accent() : over ? ink.text() : ink.line());
				if (active) {
					GuiDraw.outline(g, c[0] - 1, c[1] - 1, cw + 2, ROW_H + 2, ink.accent());
				}
				TextFit.drawCentered(g, font, effectName(effects[i]), (c[0] + c[2]) / 2, c[1] + ROW_H + 2, cw, active || over ? ink.text() : ink.dim());
			}
			boolean animated = setting.isAnimated();
			int[] sp = speedSlider(font);
			float fraction = (float) ((setting.speed() - ColorSetting.MIN_SPEED) / (ColorSetting.MAX_SPEED - ColorSetting.MIN_SPEED));
			String speed = String.format(java.util.Locale.ROOT, "%.1f s", setting.speed());
			int track = sp[2] - sp[0] - TextFit.lineWidth(font, speed) - 4;
			skin.slider(g, sp[0], sp[1] + 2, track, ROW_H - 4, fraction,
				!animated ? Skin.UiState.DISABLED : drag == Drag.SPEED ? Skin.UiState.PRESSED : Skin.UiState.of(inside(sp, mouseX, mouseY)));
			TextFit.line(g, font, speed, sp[2] - TextFit.lineWidth(font, speed), sp[1] + 2, animated ? ink.text() : ink.dim(), false);
			for (boolean two : new boolean[] {false, true}) {
				int[] t = colorTab(two);
				boolean usable = !two || usesSecond();
				Skin.UiState ts = Skin.UiState.of(inside(t, mouseX, mouseY), usable);
				skin.button(g, font, t[0], t[1], t[2] - t[0], t[3] - t[1], "", Skin.ButtonKind.SECONDARY, ts);
				if (usesSecond() && second == two) {
					GuiDraw.outline(g, t[0], t[1], t[2] - t[0], t[3] - t[1], ink.accent());
				}
				if (usable) {
					g.fill(t[0] + 3, t[1] + 3, t[0] + 13, t[3] - 3, (two ? setting.color2() : setting.get()) | 0xFF000000);
				}
				TextFit.draw(g, font, I18n.get(two ? "salami.colorpicker.color2" : "salami.colorpicker.color1"), t[0] + 17, t[1] + 2,
					t[2] - t[0] - 20, skin.buttonInk(Skin.ButtonKind.SECONDARY, ts));
			}
			int[] r = resetButton(font);
			Skin.UiState rs = Skin.UiState.of(inside(r, mouseX, mouseY), setting.isChanged());
			skin.button(g, font, r[0], r[1], r[2] - r[0], r[3] - r[1], "", Skin.ButtonKind.SECONDARY, rs);
			dev.salamiclient.gui.skin.Icons.reset(g, r[0] + (r[2] - r[0] - 7) / 2, r[1] + (r[3] - r[1] - 7) / 2, skin.buttonInk(Skin.ButtonKind.SECONDARY, rs));
		} else {
			int[] r = resetButton(font);
			skin.button(g, font, r[0], r[1], r[2] - r[0], r[3] - r[1], I18n.get("salami.colorpicker.reset"), Skin.ButtonKind.SECONDARY,
				Skin.UiState.of(inside(r, mouseX, mouseY), setting.isChanged()));
		}
	}

	private static void barMarker(GuiGraphics g, int[] bar, int offset) {
		int y = bar[1] + offset;
		g.fill(bar[0] - 2, y - 1, bar[2] + 2, y + 2, 0xFF000000);
		g.fill(bar[0] - 1, y, bar[2] + 1, y + 1, 0xFFFFFFFF);
	}

	/** Schachbrett hinter durchsichtigen Farben. */
	private static void checker(GuiGraphics g, int[] r) {
		g.fill(r[0], r[1], r[2], r[3], 0xFFCCCCCC);
		for (int y = r[1]; y < r[3]; y += 4) {
			for (int x = r[0] + ((y - r[1]) / 4 % 2) * 4; x < r[2]; x += 8) {
				g.fill(x, y, Math.min(x + 4, r[2]), Math.min(y + 4, r[3]), 0xFF888888);
			}
		}
	}

	// ------------------------------------------------------------------ Eingabe

	/** {@code false}, wenn außerhalb geklickt wurde (dann schließt der Bildschirm den Farbwähler). */
	public boolean mouseClicked(Font font, double x, double y, int button) {
		if (!contains(x, y)) {
			commitHex();
			return false;
		}
		if (setting.chromaAllowed()) {
			ColorSetting.Effect[] effects = ColorSetting.Effect.values();
			for (int i = 0; i < effects.length; i++) {
				if (inside(effectChip(i), x, y)) {
					commitHex();
					setting.setEffect(effects[i]);
					return true;
				}
			}
		}
		if (button != InputConstants.MOUSE_BUTTON_LEFT) {
			return true;
		}
		if (inside(hexBox(), x, y)) {
			if (!editingHex) {
				editingHex = true;
				hexInvalid = false;
				hexBuffer = ColorSetting.toHex(target());
			}
			return true;
		}
		commitHex();
		if (inside(field(), x, y)) {
			drag = Drag.FIELD;
		} else if (inside(hueBar(), x, y)) {
			drag = Drag.HUE;
		} else if (setting.alphaAllowed() && inside(alphaBar(), x, y)) {
			drag = Drag.ALPHA;
		} else if (setting.chromaAllowed() && setting.isAnimated() && inside(speedSlider(font), x, y)) {
			drag = Drag.SPEED;
			speedFont = font;
		} else if (setting.chromaAllowed() && usesSecond() && (inside(colorTab(false), x, y) || inside(colorTab(true), x, y))) {
			second = inside(colorTab(true), x, y);
			load(target());
			return true;
		} else if (inside(resetButton(font), x, y)) {
			setting.resetAll();
			second = false;
			load(setting.get());
			return true;
		} else {
			for (int i = 0; i < ColorSetting.PALETTE.length; i++) {
				if (inside(swatch(i), x, y)) {
					if (!second && setting.effect() == ColorSetting.Effect.RAINBOW) {
						setting.setChroma(false);
					}
					int keepAlpha = target() >>> 24;
					load(ColorSetting.PALETTE[i]);
					alpha = setting.alphaAllowed() ? keepAlpha : 255; // Deckkraft behalten
					apply();
					return true;
				}
			}
			return true;
		}
		mouseDragged(x, y);
		return true;
	}

	public void mouseDragged(double x, double y) {
		switch (drag) {
			case FIELD -> {
				int[] f = field();
				saturation = clamp01((x - f[0]) / (f[2] - f[0] - 1));
				value = 1 - clamp01((y - f[1]) / (fieldH - 1));
				apply();
			}
			case HUE -> {
				hue = clamp01((y - hueBar()[1]) / (fieldH - 1));
				apply();
			}
			case ALPHA -> {
				alpha = Math.round((1 - clamp01((y - alphaBar()[1]) / (fieldH - 1))) * 255);
				apply();
			}
			case SPEED -> {
				int[] sp = speedSlider(speedFont);
				String speed = String.format(java.util.Locale.ROOT, "%.1f s", setting.speed());
				int track = Math.max(1, sp[2] - sp[0] - speedFont.width(speed) - 4);
				setting.setSpeed(ColorSetting.MIN_SPEED + clamp01((x - sp[0]) / track) * (ColorSetting.MAX_SPEED - ColorSetting.MIN_SPEED));
			}
			case NONE -> {
			}
		}
	}

	public void mouseReleased() {
		drag = Drag.NONE;
	}

	/** {@code true}, wenn die Taste verbraucht wurde; Esc ohne Texteingabe gehört dem Bildschirm. */
	public boolean keyPressed(int key) {
		if (!editingHex) {
			return false;
		}
		switch (key) {
			case InputConstants.KEY_RETURN, InputConstants.KEY_NUMPADENTER -> commitHex();
			case InputConstants.KEY_ESCAPE -> editingHex = false;
			case InputConstants.KEY_BACKSPACE -> {
				if (!hexBuffer.isEmpty()) {
					hexBuffer = hexBuffer.substring(0, hexBuffer.length() - 1);
				}
				hexInvalid = false;
			}
			default -> {
			}
		}
		return true;
	}

	public boolean charTyped(String text) {
		if (!editingHex) {
			return false;
		}
		for (char c : text.toCharArray()) {
			boolean hexDigit = Character.digit(c, 16) >= 0;
			if ((hexDigit || (c == '#' && hexBuffer.isEmpty())) && hexBuffer.length() < 9) {
				hexBuffer += Character.toUpperCase(c);
			}
		}
		hexInvalid = false;
		return true;
	}

	private void commitHex() {
		if (!editingHex) {
			return;
		}
		Integer parsed = ColorSetting.parseHex(hexBuffer);
		if (parsed == null) {
			hexInvalid = true;
			editingHex = false;
			return;
		}
		editingHex = false;
		if (!second && setting.effect() == ColorSetting.Effect.RAINBOW) {
			setting.setChroma(false);
		}
		load(parsed);
		if (!setting.alphaAllowed()) {
			alpha = 255;
		}
		apply();
	}

	private static float clamp01(double v) {
		return (float) Math.max(0, Math.min(1, v));
	}
}
