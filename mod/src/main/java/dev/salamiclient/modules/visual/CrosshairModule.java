package dev.salamiclient.modules.visual;

import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.gui.CrosshairEditorScreen;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.setting.ActionSetting;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.ColorSetting;
import dev.salamiclient.setting.ModeSetting;
import dev.salamiclient.setting.NumberSetting;
import dev.salamiclient.setting.PixelGrid;
import dev.salamiclient.setting.PixelGridListSetting;
import dev.salamiclient.setting.PixelGridSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.LivingEntity;

/**
 * Custom Crosshair: ersetzt das Vanilla-Fadenkreuz – als Form (Kreuz, Punkt, Kreis, Salamischeibe, T,
 * X, Quadrat; mit Größe, Abstand, Dicke), als selbst gezeichnete Vorlage oder als eigenes Pixelbild aus
 * dem Zeichen-Bildschirm ({@link CrosshairEditorScreen}). Farbe samt Effekten (Regenbogen …), Umriss
 * mit Farbe und Breite, auf Wunsch eine andere Farbe, solange ein Wesen anvisiert ist.
 *
 * <p>Ersetzt wird nur das Kreuz-Bild in Minecrafts eigenem Fadenkreuz ({@code GuiMixin}): Ich-Sicht,
 * die Zuschauer-Regel, das F3-Fadenkreuz und die Angriffsanzeige („Fadenkreuz“ in den Optionen)
 * bleiben, wie Minecraft sie macht.
 */
public final class CrosshairModule extends Module {
	/** Neue Werte nur hinten anfügen (gespeichert wird der Name). */
	public enum Style { CROSS, DOT, CIRCLE, SALAMI, T_SHAPE, X, SQUARE }

	/** Woher das Fadenkreuz kommt. Ohne Eintrag in alten Configs: Form (wie vor dem Update). */
	public enum Source { SHAPE, PRESET, CUSTOM }

	/** Selbst gezeichnete Vorlagen (ungerade Kantenlänge, Mitte = Bildmitte). */
	public enum Preset {
		CLASSIC(
			"....X....",
			"....X....",
			"....X....",
			"....X....",
			"XXXXXXXXX",
			"....X....",
			"....X....",
			"....X....",
			"....X...."),
		GAP_CROSS(
			".....X.....",
			".....X.....",
			".....X.....",
			"...........",
			"...........",
			"XXX..X..XXX",
			"...........",
			"...........",
			".....X.....",
			".....X.....",
			".....X....."),
		DOT(
			"XXX",
			"XXX",
			"XXX"),
		SMALL_DOT("X"),
		CIRCLE(
			"...XXX...",
			".XX...XX.",
			".X.....X.",
			"X.......X",
			"X...X...X",
			"X.......X",
			".X.....X.",
			".XX...XX.",
			"...XXX..."),
		CIRCLE_DOT(
			"..XXX..",
			".X...X.",
			"X.....X",
			"X..X..X",
			"X.....X",
			".X...X.",
			"..XXX.."),
		X_SHAPE(
			"X.......X",
			".X.....X.",
			"..X...X..",
			".........",
			"....X....",
			".........",
			"..X...X..",
			".X.....X.",
			"X.......X"),
		T_SHAPE(
			".........",
			".........",
			".........",
			".........",
			"XXX.X.XXX",
			".........",
			"....X....",
			"....X....",
			"....X...."),
		CHEVRON(
			".........",
			".........",
			".........",
			"....X....",
			"...X.X...",
			"..X...X..",
			".X.....X."),
		SQUARE(
			"XXXXXXX",
			"X.....X",
			"X.....X",
			"X..X..X",
			"X.....X",
			"X.....X",
			"XXXXXXX"),
		CORNERS(
			"XXX.....XXX",
			"X.........X",
			"X.........X",
			"...........",
			"...........",
			".....X.....",
			"...........",
			"...........",
			"X.........X",
			"X.........X",
			"XXX.....XXX"),
		THICK_PLUS(
			"...XXX...",
			"...XXX...",
			"...XXX...",
			"XXX...XXX",
			"XXX...XXX",
			"XXX...XXX",
			"...XXX...",
			"...XXX...",
			"...XXX..."),
		HEART(
			".XX.XX.",
			"XXXXXXX",
			"XXXXXXX",
			".XXXXX.",
			"..XXX..",
			"...X...",
			".......");

		private final PixelGrid grid;

		Preset(String... rows) {
			this.grid = PixelGrid.ofArt(name().toLowerCase(java.util.Locale.ROOT), rows);
		}

		public PixelGrid grid() {
			return grid;
		}
	}

	private final ModeSetting<Source> source = add(new ModeSetting<>("source", Source.SHAPE));
	private final ModeSetting<Style> style = add(new ModeSetting<>("style", Style.CROSS));
	private final ModeSetting<Preset> preset = add(new ModeSetting<>("preset", Preset.CLASSIC));
	private final ActionSetting editor = add(new ActionSetting("editor", this::openEditor).button("salami.module.crosshair.setting.editor.button"));
	/** Das eigene Fadenkreuz (nur im Zeichen-Bildschirm bearbeitet). */
	private final PixelGridSetting drawing = add(new PixelGridSetting("drawing", Preset.CLASSIC.grid().withName("")));
	/** Gespeicherte eigene Fadenkreuze. */
	private final PixelGridListSetting saved = add(new PixelGridListSetting("saved", 24));
	private final ColorSetting color = add(new ColorSetting("color", 0xFFFFFFFF));
	private final BoolSetting themeColor = add(new BoolSetting("theme_color", false));
	private final NumberSetting size = add(new NumberSetting("size", 5, 1, 20, 1).unit("px"));
	private final NumberSetting gap = add(new NumberSetting("gap", 2, 0, 10, 1).unit("px"));
	private final NumberSetting thickness = add(new NumberSetting("thickness", 1, 1, 6, 1).unit("px"));
	private final NumberSetting pixelScale = add(new NumberSetting("pixel_scale", 1, 0.5, 4, 0.5).unit("×"));
	private final BoolSetting centerDot = add(new BoolSetting("center_dot", false));
	private final NumberSetting centerDotSize = add(new NumberSetting("center_dot_size", 1, 1, 5, 1).unit("px"));
	private final BoolSetting outline = add(new BoolSetting("outline", true));
	private final ColorSetting outlineColor = add(new ColorSetting("outline_color", 0xA0000000));
	private final NumberSetting outlineWidth = add(new NumberSetting("outline_width", 1, 1, 3, 1).unit("px"));
	private final BoolSetting dynamicColor = add(new BoolSetting("dynamic_color", false));
	private final ColorSetting colorEntity = add(new ColorSetting("color_entity", 0xFFFF5555));

	/** Minecrafts Fadenkreuz-Bild ({@code hud/crosshair}). */
	private static final Identifier VANILLA_SPRITE = Identifier.withDefaultNamespace("hud/crosshair");

	public CrosshairModule() {
		super("crosshair", Category.VISUAL);
		drawing.hide();
		saved.hide();
		source.group("shape");
		style.group("shape").showIf(() -> source.get() == Source.SHAPE);
		preset.group("shape").showIf(() -> source.get() == Source.PRESET);
		editor.group("shape").showIf(() -> source.get() == Source.CUSTOM);
		size.group("shape").showIf(() -> source.get() == Source.SHAPE);
		gap.group("shape").showIf(() -> source.get() == Source.SHAPE);
		thickness.group("shape").showIf(() -> source.get() == Source.SHAPE);
		pixelScale.group("shape").showIf(() -> source.get() != Source.SHAPE);
		centerDot.group("shape").showIf(() -> source.get() == Source.SHAPE);
		centerDotSize.group("shape").showIf(() -> source.get() == Source.SHAPE && centerDot.isOn());
		color.group("color");
		themeColor.group("color");
		dynamicColor.group("color");
		colorEntity.group("color").showIf(dynamicColor::isOn);
		outline.group("outline");
		outlineColor.group("outline").showIf(outline::isOn);
		outlineWidth.group("outline").showIf(outline::isOn);
	}

	private void openEditor() {
		Minecraft mc = Minecraft.getInstance();
		mc.setScreen(new CrosshairEditorScreen(this, mc.screen));
	}

	public PixelGridSetting drawing() {
		return drawing;
	}

	public PixelGridListSetting saved() {
		return saved;
	}

	public ModeSetting<Source> source() {
		return source;
	}

	/** Grundfarbe von jetzt (Theme oder eigene Farbe samt Effekt), ohne die Farbe je Ziel. */
	public int baseColor() {
		return themeColor.isOn() ? SalamiClient.get().theme().accent() : color.argb();
	}

	/** Das Pixelbild, das gerade gilt ({@code null} bei einer Form). */
	public PixelGrid currentGrid() {
		return switch (source.get()) {
			case SHAPE -> null;
			case PRESET -> preset.get().grid();
			case CUSTOM -> drawing.get();
		};
	}

	/**
	 * Aus dem Vanilla-Fadenkreuz: Ist {@code sprite} das Kreuz und das Modul an, zeichnet es das eigene
	 * Fadenkreuz und liefert {@code true} (Minecraft zeichnet das Kreuz dann nicht).
	 */
	public static boolean replaceVanilla(GuiGraphics graphics, Identifier sprite) {
		if (!VANILLA_SPRITE.equals(sprite) || SalamiClient.get() == null) {
			return false;
		}
		CrosshairModule module = SalamiClient.get().modules().get(CrosshairModule.class);
		if (!module.isEnabled()) {
			return false;
		}
		module.render(graphics);
		return true;
	}

	public void render(GuiGraphics g) {
		int argb = baseColor();
		if (dynamicColor.isOn() && Minecraft.getInstance().crosshairPickEntity instanceof LivingEntity) {
			argb = colorEntity.argb();
		}
		renderAt(g, g.guiWidth() / 2, g.guiHeight() / 2, argb);
	}

	/** Fadenkreuz mit der Mitte bei {@code cx, cy} (Spiel und Vorschau). */
	public void renderAt(GuiGraphics g, int cx, int cy, int argb) {
		PixelGrid grid = currentGrid();
		if (grid != null) {
			float scale = pixelScale.floatValue();
			g.pose().pushMatrix();
			g.pose().translate(cx, cy);
			g.pose().scale(scale, scale);
			drawGrid(g, grid, argb, outline.isOn() ? outlineColor.argb() : 0, outlineWidth.intValue());
			g.pose().popMatrix();
			return;
		}
		int s = size.intValue();
		int gp = gap.intValue();
		int t = thickness.intValue();
		int half = t / 2;

		switch (style.get()) {
			case CROSS, T_SHAPE -> {
				rect(g, cx - gp - s, cy - half, cx - gp, cy - half + t, argb);
				rect(g, cx + gp + 1, cy - half, cx + gp + 1 + s, cy - half + t, argb);
				if (style.get() == Style.CROSS) {
					rect(g, cx - half, cy - gp - s, cx - half + t, cy - gp, argb);
				}
				rect(g, cx - half, cy + gp + 1, cx - half + t, cy + gp + 1 + s, argb);
			}
			case DOT -> rect(g, cx - half - 1, cy - half - 1, cx - half + t + 1, cy - half + t + 1, argb);
			case CIRCLE -> {
				int r = s + gp;
				for (int i = 0; i < 48; i++) {
					double a = Math.PI * 2 * i / 48;
					int px = cx + (int) Math.round(Math.cos(a) * r);
					int py = cy + (int) Math.round(Math.sin(a) * r);
					g.fill(px - half, py - half, px - half + t, py - half + t, argb);
				}
			}
			case X -> {
				// vier Schrägen aus Quadraten der Dicke, ab dem Abstand nach außen
				int outlineArgb = outline.isOn() ? outlineColor.argb() : 0;
				int ow = outlineWidth.intValue();
				for (int pass = outlineArgb != 0 ? 0 : 1; pass < 2; pass++) {
					for (int i = gp + 1; i <= gp + s; i++) {
						for (int[] d : new int[][] {{1, 1}, {1, -1}, {-1, 1}, {-1, -1}}) {
							int px = cx + d[0] * i - half;
							int py = cy + d[1] * i - half;
							if (pass == 0) {
								g.fill(px - ow, py - ow, px + t + ow, py + t + ow, outlineArgb);
							} else {
								g.fill(px, py, px + t, py + t, argb);
							}
						}
					}
				}
			}
			case SQUARE -> {
				int r = s + gp;
				rect(g, cx - r, cy - r, cx + r + 1, cy - r + t, argb);
				rect(g, cx - r, cy + r + 1 - t, cx + r + 1, cy + r + 1, argb);
				rect(g, cx - r, cy - r + t, cx - r + t, cy + r + 1 - t, argb);
				rect(g, cx + r + 1 - t, cy - r + t, cx + r + 1, cy + r + 1 - t, argb);
			}
			case SALAMI -> {
				int d = Math.max(6, s * 2);
				g.blit(GuiDraw.TEXTURED, WatermarkModule.LOGO, cx - d / 2, cy - d / 2, 0f, 0f, d, d,
					WatermarkModule.LOGO_TEXTURE_SIZE, WatermarkModule.LOGO_TEXTURE_SIZE,
					WatermarkModule.LOGO_TEXTURE_SIZE, WatermarkModule.LOGO_TEXTURE_SIZE);
			}
		}
		if (centerDot.isOn() && style.get() != Style.DOT) {
			int d = centerDotSize.intValue();
			int from = -(d - 1) / 2;
			g.fill(cx + from, cy + from, cx + from + d, cy + from + d, argb);
		}
	}

	/**
	 * Zeichnet ein Pixelbild mit der Mitte im Ursprung: erst der Umriss (jeder Pixel um {@code outlineWidth}
	 * vergrößert), dann die Pixel. Waagrechte Läufe gleicher Farbe werden zu einem Rechteck zusammengefasst,
	 * damit auch große Bilder nur wenige Zeichenaufrufe brauchen.
	 */
	public static void drawGrid(GuiGraphics g, PixelGrid grid, int mono, int outlineArgb, int outlineWidth) {
		int n = grid.size();
		int origin = -(n / 2);
		for (int pass = outlineArgb != 0 ? 0 : 1; pass < 2; pass++) {
			for (int y = 0; y < n; y++) {
				int x = 0;
				while (x < n) {
					int color = grid.color(x, y, mono);
					if (color == 0) {
						x++;
						continue;
					}
					int end = x + 1;
					while (end < n && (pass == 0 ? grid.isSet(end, y) : grid.color(end, y, mono) == color)) {
						end++;
					}
					int x0 = origin + x;
					int x1 = origin + end;
					int y0 = origin + y;
					if (pass == 0) {
						g.fill(x0 - outlineWidth, y0 - outlineWidth, x1 + outlineWidth, y0 + 1 + outlineWidth, outlineArgb);
					} else {
						g.fill(x0, y0, x1, y0 + 1, color);
					}
					x = end;
				}
			}
		}
	}

	/** Rechteck mit optionaler Kontur für Sichtbarkeit auf hellem Grund. */
	private void rect(GuiGraphics g, int x1, int y1, int x2, int y2, int argb) {
		if (outline.isOn()) {
			int w = outlineWidth.intValue();
			g.fill(x1 - w, y1 - w, x2 + w, y2 + w, outlineColor.argb());
		}
		g.fill(x1, y1, x2, y2, argb);
	}

	@Override
	public boolean hasPreview() {
		return true;
	}

	/** Vorschau: auf hellem und dunklem Grund, jeweils in echter und dreifacher Größe. */
	@Override
	public void renderPreview(GuiGraphics g, int x, int y, int width, int height) {
		int half = width / 2;
		g.fill(x, y, x + half, y + height, 0xFFD8D2C4);
		g.fill(x + half, y, x + width, y + height, 0xFF26221F);
		int argb = baseColor();
		for (int side = 0; side < 2; side++) {
			int left = x + side * half;
			int cy = y + height / 2;
			renderAt(g, left + half / 4, cy, argb);
			g.pose().pushMatrix();
			g.pose().translate(left + half * 5 / 8F, cy);
			g.pose().scale(3, 3);
			renderAt(g, 0, 0, argb);
			g.pose().popMatrix();
		}
	}
}
