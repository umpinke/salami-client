package dev.salamiclient.modules.visual;

import com.mojang.blaze3d.platform.Window;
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
	/** Eigenes Fadenkreuz immer mittig, egal wo im Raster es gemalt ist; aus = die Rastermitte ist die Bildmitte. */
	private final BoolSetting centered = add(new BoolSetting("centered", true));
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
		// Auswahl als Kacheln mit Bild (Mods-Menü)
		preset.gallery((g, value, cx, cy, box) -> {
			PixelGrid grid = value.grid();
			int used = 0;
			for (int y = 0; y < grid.size(); y++) {
				for (int x = 0; x < grid.size(); x++) {
					if (grid.isSet(x, y)) {
						used = Math.max(used, Math.max(Math.abs(x - grid.size() / 2), Math.abs(y - grid.size() / 2)));
					}
				}
			}
			float scale = Math.max(1, box / (2 * used + 3));
			g.pose().pushMatrix();
			g.pose().translate(cx, cy);
			g.pose().scale(scale, scale);
			drawGrid(g, grid, baseColor(), outline.isOn() ? outlineColor.argb() : 0, outlineWidth.intValue());
			g.pose().popMatrix();
		});
		editor.group("shape").showIf(() -> source.get() == Source.CUSTOM);
		centered.group("shape").showIf(() -> source.get() == Source.CUSTOM);
		size.group("shape").showIf(() -> source.get() == Source.SHAPE);
		gap.group("shape").showIf(() -> source.get() == Source.SHAPE);
		thickness.group("shape").showIf(() -> source.get() == Source.SHAPE);
		pixelScale.group("shape").showIf(() -> source.get() != Source.SHAPE);
		centerDot.group("shape").showIf(() -> source.get() == Source.SHAPE);
		centerDotSize.group("shape").showIf(() -> source.get() == Source.SHAPE && centerDot.isOn());
		// Die Salamischeibe ist ein fertiges Bild: Farbe und Umriss gelten dort nur für den Mittelpunkt.
		java.util.function.BooleanSupplier tinted = () -> source.get() != Source.SHAPE || style.get() != Style.SALAMI || centerDot.isOn();
		color.group("color").showIf(tinted);
		themeColor.group("color").showIf(tinted);
		dynamicColor.group("color").showIf(tinted);
		colorEntity.group("color").showIf(() -> tinted.getAsBoolean() && dynamicColor.isOn());
		outline.group("outline").showIf(tinted);
		outlineColor.group("outline").showIf(() -> tinted.getAsBoolean() && outline.isOn());
		outlineWidth.group("outline").showIf(() -> tinted.getAsBoolean() && outline.isOn());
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
		PixelGrid grid = currentGrid();
		if (grid != null) {
			// die echte Fenstermitte: guiWidth() / 2 ist gerundet
			Window window = Minecraft.getInstance().getWindow();
			float guiScale = window.getGuiScale();
			renderGrid(g, grid, window.getWidth() / 2F / guiScale, window.getHeight() / 2F / guiScale, argb);
			return;
		}
		renderAt(g, g.guiWidth() / 2, g.guiHeight() / 2, argb);
	}

	/** Fadenkreuz mit der Mitte bei {@code cx, cy} (Spiel und Vorschau). */
	public void renderAt(GuiGraphics g, int cx, int cy, int argb) {
		PixelGrid grid = currentGrid();
		if (grid != null) {
			renderGrid(g, grid, cx, cy, argb);
			return;
		}
		if (style.get() == Style.SALAMI) {
			int d = Math.max(6, size.intValue() * 2);
			g.blit(GuiDraw.TEXTURED, WatermarkModule.LOGO, cx - d / 2, cy - d / 2, 0f, 0f, d, d,
				WatermarkModule.LOGO_TEXTURE_SIZE, WatermarkModule.LOGO_TEXTURE_SIZE,
				WatermarkModule.LOGO_TEXTURE_SIZE, WatermarkModule.LOGO_TEXTURE_SIZE);
		}
		Mask mask = shapeMask();
		if (mask != null) {
			mask.draw(g, cx, cy, argb, outline.isOn() ? outlineColor.argb() : 0);
		}
	}

	private void renderGrid(GuiGraphics g, PixelGrid grid, float cx, float cy, int argb) {
		float scale = pixelScale.floatValue();
		float[] shift = shift(grid);
		// auf ganze Bildschirmpixel, damit alle Pixel des Bildes gleich groß und scharf bleiben
		float guiScale = Minecraft.getInstance().getWindow().getGuiScale();
		g.pose().pushMatrix();
		g.pose().translate(Math.round((cx + shift[0] * scale) * guiScale) / guiScale, Math.round((cy + shift[1] * scale) * guiScale) / guiScale);
		g.pose().scale(scale, scale);
		drawGrid(g, grid, argb, outline.isOn() ? outlineColor.argb() : 0, outlineWidth.intValue());
		g.pose().popMatrix();
	}

	/**
	 * So weit (in Bildpixeln) muss {@link #drawGrid} verschoben werden, damit die Mitte wirklich im Ursprung
	 * liegt: Dort beginnt der mittlere Pixel, er liegt also einen halben Pixel zu weit rechts unten. Ein
	 * gemaltes Bild wird dazu an seinen eigenen Rändern ausgerichtet ({@link PixelGrid#middle()}).
	 */
	public float[] shift(PixelGrid grid) {
		int half = grid.size() / 2;
		float[] middle = source.get() == Source.CUSTOM && centered.isOn() ? grid.middle() : new float[] {half + 0.5F, half + 0.5F};
		return new float[] {half - middle[0], half - middle[1]};
	}

	/** Gecachte Maske der Form; nur neu gebaut, wenn sich eine der Einstellungen ändert. */
	private Mask shapeMask;
	private final int[] shapeKey = new int[6];

	private Mask shapeMask() {
		Style st = style.get();
		int s = size.intValue();
		int gp = gap.intValue();
		int t = thickness.intValue();
		int dot = centerDot.isOn() && st != Style.DOT ? centerDotSize.intValue() : 0;
		int ow = outline.isOn() ? outlineWidth.intValue() : 0;
		if (shapeMask != null && shapeKey[0] == st.ordinal() && shapeKey[1] == s && shapeKey[2] == gp
			&& shapeKey[3] == t && shapeKey[4] == dot && shapeKey[5] == ow) {
			return shapeMask;
		}
		shapeKey[0] = st.ordinal();
		shapeKey[1] = s;
		shapeKey[2] = gp;
		shapeKey[3] = t;
		shapeKey[4] = dot;
		shapeKey[5] = ow;
		int r = s + gp + t + 4;
		MaskBuilder m = new MaskBuilder(r);
		int half = t / 2;
		switch (st) {
			case CROSS, T_SHAPE -> {
				m.rect(-gp - s, -half, -gp, -half + t);
				m.rect(gp + 1, -half, gp + 1 + s, -half + t);
				if (st == Style.CROSS) {
					m.rect(-half, -gp - s, -half + t, -gp);
				}
				m.rect(-half, gp + 1, -half + t, gp + 1 + s);
			}
			case DOT -> m.rect(-half - 1, -half - 1, -half + t + 1, -half + t + 1);
			case CIRCLE -> {
				int rr = s + gp;
				// so viele Punkte, dass sie sich auch beim größten Kreis berühren (sonst wird er zur Punktreihe)
				int points = Math.max(48, (int) Math.ceil(Math.PI * 2 * rr * 1.5));
				for (int i = 0; i < points; i++) {
					double a = Math.PI * 2 * i / points;
					int px = (int) Math.round(Math.cos(a) * rr);
					int py = (int) Math.round(Math.sin(a) * rr);
					m.rect(px - half, py - half, px - half + t, py - half + t);
				}
			}
			case X -> {
				// vier Schrägen aus Quadraten der Dicke, ab dem Abstand nach außen
				for (int i = gp + 1; i <= gp + s; i++) {
					for (int[] d : DIAGONALS) {
						int px = d[0] * i - half;
						int py = d[1] * i - half;
						m.rect(px, py, px + t, py + t);
					}
				}
			}
			case SQUARE -> {
				int rr = s + gp;
				m.rect(-rr, -rr, rr + 1, -rr + t);
				m.rect(-rr, rr + 1 - t, rr + 1, rr + 1);
				m.rect(-rr, -rr + t, -rr + t, rr + 1 - t);
				m.rect(rr + 1 - t, -rr + t, rr + 1, rr + 1 - t);
			}
			case SALAMI -> {
			}
		}
		if (dot > 0) {
			int from = -(dot - 1) / 2;
			m.rect(from, from, from + dot, from + dot);
		}
		shapeMask = m.build(null, 0, ow);
		return shapeMask;
	}

	private static final int[][] DIAGONALS = {{1, 1}, {1, -1}, {-1, 1}, {-1, -1}};

	/** Masken der Pixelbilder mit Umriss (Editor-Kacheln zeichnen viele Bilder; die zuletzt benutzten bleiben). */
	private static final java.util.Map<PixelGrid, Mask> GRID_MASKS = new java.util.LinkedHashMap<>(16, 0.75f, true) {
		@Override
		protected boolean removeEldestEntry(java.util.Map.Entry<PixelGrid, Mask> eldest) {
			return size() > 48;
		}
	};

	/**
	 * Zeichnet ein Pixelbild mit der Mitte im Ursprung: erst der Umriss (alle Pixel im Abstand
	 * {@code outlineWidth} um das Bild, jeder genau einmal, damit sich halbdurchsichtige Umrisse nicht
	 * aufaddieren und keine Füllung überdecken), dann die Pixel. Waagrechte Läufe gleicher Farbe werden zu
	 * einem Rechteck zusammengefasst, damit auch große Bilder nur wenige Zeichenaufrufe brauchen.
	 */
	public static void drawGrid(GuiGraphics g, PixelGrid grid, int mono, int outlineArgb, int outlineWidth) {
		int ow = outlineArgb != 0 ? Math.max(0, outlineWidth) : 0;
		Mask mask = GRID_MASKS.get(grid);
		if (mask == null || mask.outlineWidth != ow) {
			int n = grid.size();
			int origin = -(n / 2);
			MaskBuilder m = new MaskBuilder(n / 2 + 1);
			for (int y = 0; y < n; y++) {
				for (int x = 0; x < n; x++) {
					if (grid.isSet(x, y)) {
						m.rect(origin + x, origin + y, origin + x + 1, origin + y + 1);
					}
				}
			}
			mask = m.build(grid, origin, ow);
			GRID_MASKS.put(grid, mask);
		}
		mask.draw(g, 0, 0, mono, outlineArgb);
	}

	/** Sammelt gefüllte Pixel auf einem quadratischen Feld um die Mitte (Radius {@code r} plus Umriss-Rand). */
	private static final class MaskBuilder {
		private final int r;
		private final int side;
		private final boolean[] fill;

		MaskBuilder(int r) {
			this.r = r + 4; // Platz für den Umriss (höchstens 3 px)
			this.side = 2 * this.r + 1;
			this.fill = new boolean[side * side];
		}

		void rect(int x1, int y1, int x2, int y2) {
			for (int y = Math.max(y1, -r); y < Math.min(y2, r + 1); y++) {
				for (int x = Math.max(x1, -r); x < Math.min(x2, r + 1); x++) {
					fill[(y + r) * side + (x + r)] = true;
				}
			}
		}

		Mask build(PixelGrid grid, int gridOrigin, int ow) {
			boolean[] edge = new boolean[side * side];
			if (ow > 0) {
				// Quadratische Erweiterung um ow, getrennt nach Zeilen und Spalten
				boolean[] rows = new boolean[side * side];
				for (int y = 0; y < side; y++) {
					for (int x = 0; x < side; x++) {
						if (fill[y * side + x]) {
							for (int dx = Math.max(0, x - ow); dx <= Math.min(side - 1, x + ow); dx++) {
								rows[y * side + dx] = true;
							}
						}
					}
				}
				for (int y = 0; y < side; y++) {
					for (int x = 0; x < side; x++) {
						if (rows[y * side + x]) {
							for (int dy = Math.max(0, y - ow); dy <= Math.min(side - 1, y + ow); dy++) {
								edge[dy * side + x] = true;
							}
						}
					}
				}
				for (int i = 0; i < edge.length; i++) {
					edge[i] &= !fill[i];
				}
			}
			return new Mask(r, side, fill, edge, grid, gridOrigin, ow);
		}
	}

	/** Fertige Maske: gefüllte Pixel und Umriss-Pixel (ohne Überschneidung). */
	private record Mask(int r, int side, boolean[] fill, boolean[] edge, PixelGrid grid, int gridOrigin, int outlineWidth) {
		int color(int x, int y, int mono) {
			if (grid == null) {
				return mono;
			}
			return grid.color(x - r - gridOrigin, y - r - gridOrigin, mono);
		}

		void draw(GuiGraphics g, int cx, int cy, int mono, int outlineArgb) {
			int left = cx - r;
			int top = cy - r;
			if (outlineWidth > 0 && outlineArgb != 0) {
				for (int y = 0; y < side; y++) {
					int x = 0;
					while (x < side) {
						if (!edge[y * side + x]) {
							x++;
							continue;
						}
						int end = x + 1;
						while (end < side && edge[y * side + end]) {
							end++;
						}
						g.fill(left + x, top + y, left + end, top + y + 1, outlineArgb);
						x = end;
					}
				}
			}
			for (int y = 0; y < side; y++) {
				int x = 0;
				while (x < side) {
					if (!fill[y * side + x]) {
						x++;
						continue;
					}
					int c = color(x, y, mono);
					int end = x + 1;
					while (end < side && fill[y * side + end] && color(end, y, mono) == c) {
						end++;
					}
					if (c != 0) {
						g.fill(left + x, top + y, left + end, top + y + 1, c);
					}
					x = end;
				}
			}
		}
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
			boolean narrow = half < 110; // Seitenleiste: kein Platz für beide nebeneinander
			if (!narrow) {
				renderAt(g, left + half / 4, cy, argb);
			}
			g.pose().pushMatrix();
			g.pose().translate(left + half * (narrow ? 0.5F : 0.625F), cy);
			g.pose().scale(narrow ? 2 : 3, narrow ? 2 : 3);
			renderAt(g, 0, 0, argb);
			g.pose().popMatrix();
		}
	}
}
