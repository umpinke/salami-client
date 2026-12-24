package dev.salamiclient.gui;

import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.gui.skin.Skin;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.modules.client.GuiScaleModule;
import dev.salamiclient.modules.visual.CrosshairModule;
import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.setting.PixelGrid;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.network.chat.Component;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Eigenes Fadenkreuz zeichnen: Raster (15, 21 oder 31 Pixel), Linksklick/Ziehen malt, Rechtsklick/Ziehen
 * radiert, Mittelklick nimmt die Farbe auf. Spiegeln (waagrecht, senkrecht, vierfach), Vorlage laden,
 * Leeren, Rückgängig/Wiederholen (Strg+Z/Strg+Y, 50 Schritte), Teilen-Code kopieren/einfügen und
 * Speicherplätze (Klick lädt, Rechtsklick löscht).
 *
 * <p>Die erste Farbe ist „Modulfarbe“: ein Bild nur daraus ist einfarbig und nimmt im Spiel die Farbe
 * des Moduls samt Regenbogen an. Jede andere Farbe macht es mehrfarbig (gezeichnet wie gemalt). Jede
 * Änderung landet sofort im Modul, und das Fadenkreuz schaltet auf „Eigenes“.
 */
public final class CrosshairEditorScreen extends Screen {
	/** Malfarben; die erste steht für „Modulfarbe“ (weiß gespeichert, im Spiel eingefärbt). */
	static final int[] COLORS = {0xFFFFFFFF, 0xFF000000, 0xFFFF5555, 0xFF55FF55, 0xFF5599FF, 0xFFFFDD44, 0xFF55FFFF, 0xFFFF66CC};
	private static final int MONO = COLORS[0];
	private static final int MAX_UNDO = 50;
	private static final int TOOLS_W = 150;
	private static final int BUTTON_H = 14;
	private static final int SWATCH_H = 12;
	private static final int SECTION_H = 12;
	private static final int TILE = 20;
	/** Kleinste Kachel, bevor Speicherplätze nicht mehr alle hineinpassen. */
	private static final int MIN_TILE = 10;
	/** Schmalste Vorschau (zwei Felder für hell/dunkel). */
	private static final int MIN_PREVIEW_W = 56;

	enum Mirror { NONE, HORIZONTAL, VERTICAL, QUAD }

	private enum Tool { PAINT, ERASE, UNDO, REDO, MIRROR, SIZE, COLOR, PRESET, CLEAR, COPY, PASTE, SAVE }

	private final CrosshairModule module;
	private final Screen parent;
	private float uiScale = 1F;
	private int size;
	private int[] cells;
	private Mirror mirror = Mirror.QUAD;
	private int paint = MONO;
	/** Linksklick radiert statt zu malen. */
	private boolean eraser;
	private int presetIndex = -1;
	/** Malt (1), radiert (0) oder nichts (-1) beim Ziehen. */
	private int stroke = -1;
	private final Deque<int[]> undo = new ArrayDeque<>();
	private final Deque<int[]> redo = new ArrayDeque<>();
	private String status;
	private long statusUntil;

	public CrosshairEditorScreen(CrosshairModule module, Screen parent) {
		super(Component.translatable("salami.crosshair_editor.title"));
		this.module = module;
		this.parent = parent;
		load(module.drawing().get());
	}

	@Override
	protected void init() {
		uiScale = SalamiWindow.fitScale(width, height, 400, 235);
	}

	@Override
	public void onClose() {
		minecraft.setScreen(parent);
	}

	@Override
	public boolean isPauseScreen() {
		return SalamiMenuScreen.pausesGame();
	}

	// ------------------------------------------------------------------ Bild <-> Raster

	private void load(PixelGrid grid) {
		size = grid.size();
		cells = new int[size * size];
		for (int y = 0; y < size; y++) {
			for (int x = 0; x < size; x++) {
				cells[y * size + x] = grid.color(x, y, MONO);
			}
		}
	}

	/** Das Raster als Bild: nur Modulfarbe = einfarbig, sonst mehrfarbig (höchstens 15 Farben). */
	static PixelGrid toGrid(int size, int[] cells, String name) {
		Set<Integer> used = new LinkedHashSet<>();
		boolean mono = true;
		for (int cell : cells) {
			if (cell != 0) {
				used.add(cell);
				mono &= cell == MONO;
			}
		}
		byte[] pixels = new byte[cells.length];
		if (mono) {
			for (int i = 0; i < cells.length; i++) {
				pixels[i] = (byte) (cells[i] != 0 ? 1 : 0);
			}
			return PixelGrid.of(name, size, null, pixels);
		}
		List<Integer> palette = new ArrayList<>(used);
		if (palette.size() > PixelGrid.MAX_COLORS) {
			palette = palette.subList(0, PixelGrid.MAX_COLORS);
		}
		int[] colors = palette.stream().mapToInt(Integer::intValue).toArray();
		for (int i = 0; i < cells.length; i++) {
			int index = palette.indexOf(cells[i]);
			pixels[i] = (byte) (cells[i] == 0 ? 0 : index < 0 ? 1 : index + 1);
		}
		return PixelGrid.of(name, size, colors, pixels);
	}

	private PixelGrid grid() {
		return toGrid(size, cells, "");
	}

	/** Änderung übernehmen: ins Modul schreiben und auf „Eigenes“ schalten. */
	private void commit() {
		module.drawing().set(grid());
		module.source().set(CrosshairModule.Source.CUSTOM);
	}

	private void snapshot() {
		undo.push(cells.clone());
		while (undo.size() > MAX_UNDO) {
			undo.removeLast();
		}
		redo.clear();
	}

	private void undo() {
		if (!undo.isEmpty()) {
			redo.push(cells.clone());
			restore(undo.pop());
		}
	}

	private void redo() {
		if (!redo.isEmpty()) {
			undo.push(cells.clone());
			restore(redo.pop());
		}
	}

	private void restore(int[] state) {
		size = (int) Math.round(Math.sqrt(state.length));
		cells = state;
		commit();
	}

	/** Setzt einen Pixel samt Spiegelungen. */
	void plot(int x, int y, int color) {
		set(x, y, color);
		int mx = size - 1 - x;
		int my = size - 1 - y;
		if (mirror == Mirror.HORIZONTAL || mirror == Mirror.QUAD) {
			set(mx, y, color);
		}
		if (mirror == Mirror.VERTICAL || mirror == Mirror.QUAD) {
			set(x, my, color);
		}
		if (mirror == Mirror.QUAD) {
			set(mx, my, color);
		}
	}

	private void set(int x, int y, int color) {
		if (x >= 0 && y >= 0 && x < size && y < size) {
			cells[y * size + x] = color;
		}
	}

	/** Neue Kantenlänge, Inhalt bleibt mittig (was nicht passt, fällt weg). */
	private void resize(int next) {
		int[] out = new int[next * next];
		int shift = (next - size) / 2;
		for (int y = 0; y < size; y++) {
			for (int x = 0; x < size; x++) {
				int nx = x + shift;
				int ny = y + shift;
				if (nx >= 0 && ny >= 0 && nx < next && ny < next) {
					out[ny * next + nx] = cells[y * size + x];
				}
			}
		}
		size = next;
		cells = out;
	}

	private void say(String key, Object... args) {
		status = I18n.get(key, args);
		statusUntil = System.currentTimeMillis() + 2500;
	}

	// ------------------------------------------------------------------ Layout

	/** Bedienelement rechts: Art, Index (Spiegeln, Raster, Farbe) und Rechteck. */
	private record Item(Tool tool, int index, int[] r) {}

	/** Abschnitts-Überschrift rechts. */
	private record Heading(String text, int x, int y) {}

	/** Alles, was gezeichnet und angeklickt wird – Zeichnen und Klicks rechnen mit demselben Aufbau. */
	/** {@code tile}: Kantenlänge der Speicher-Kacheln, so gewählt, dass alle Plätze in den Bereich passen; {@code capacity}: so viele passen. */
	private record Layout(int[] canvas, List<Item> items, List<Heading> headings, int[] preview, int[] saved, int perRow, int tile, int capacity) {}

	private int uiW() {
		return Math.round(width / uiScale);
	}

	private int uiH() {
		return Math.round(height / uiScale);
	}

	private String hintText() {
		return I18n.get("salami.crosshair_editor.hint");
	}

	private int[] frame() {
		return SalamiWindow.frame(uiW(), uiH() - SalamiWindow.hintHeight(font, hintText(), uiW()), 460, 330);
	}

	private Layout layout() {
		int[] f = frame();
		int pad = SalamiWindow.PAD;
		int top = SalamiWindow.contentTop(f);
		int bottomH = SECTION_H + 2 * (TILE + 2);
		int bottomTop = f[3] - pad - bottomH;
		// Rechte Spalte: Werkzeuge in Abschnitten (bei wenig Höhe ohne Überschriften)
		int toolsX = f[2] - pad - TOOLS_W;
		int need = 4 * SECTION_H + 6 * (BUTTON_H + 2) + 2 * (SWATCH_H + 2) + 3 * 4;
		boolean headings = need <= bottomTop - 4 - top;
		List<Item> items = new ArrayList<>();
		List<Heading> heads = new ArrayList<>();
		int y = top;
		int half = (TOOLS_W - 2) / 2;
		// Werkzeug
		if (headings) {
			heads.add(new Heading(I18n.get("salami.crosshair_editor.section.tool"), toolsX, y));
			y += SECTION_H;
		}
		items.add(new Item(Tool.PAINT, 0, new int[] {toolsX, y, toolsX + half, y + BUTTON_H}));
		items.add(new Item(Tool.ERASE, 0, new int[] {toolsX + half + 2, y, toolsX + TOOLS_W, y + BUTTON_H}));
		y += BUTTON_H + 2;
		items.add(new Item(Tool.UNDO, 0, new int[] {toolsX, y, toolsX + half, y + BUTTON_H}));
		items.add(new Item(Tool.REDO, 0, new int[] {toolsX + half + 2, y, toolsX + TOOLS_W, y + BUTTON_H}));
		y += BUTTON_H + 2 + 4;
		// Spiegeln + Raster nebeneinander
		int mirrorW = (TOOLS_W - 3 * 2) * 4 / 7;
		int chip = (mirrorW - 3 * 2) / 4;
		int gridX = toolsX + 4 * (chip + 2) + 4;
		int gridChip = (toolsX + TOOLS_W - gridX - 2 * 2) / 3;
		if (headings) {
			heads.add(new Heading(I18n.get("salami.crosshair_editor.section.mirror"), toolsX, y));
			heads.add(new Heading(I18n.get("salami.crosshair_editor.section.grid"), gridX, y));
			y += SECTION_H;
		}
		for (int i = 0; i < 4; i++) {
			int x = toolsX + i * (chip + 2);
			items.add(new Item(Tool.MIRROR, i, new int[] {x, y, x + chip, y + BUTTON_H}));
		}
		for (int i = 0; i < PixelGrid.SIZES.length; i++) {
			int x = gridX + i * (gridChip + 2);
			items.add(new Item(Tool.SIZE, i, new int[] {x, y, x + gridChip, y + BUTTON_H}));
		}
		y += BUTTON_H + 2 + 4;
		// Farbe: 2 Reihen à 4
		if (headings) {
			heads.add(new Heading(I18n.get("salami.crosshair_editor.section.color"), toolsX, y));
			y += SECTION_H;
		}
		int sw = (TOOLS_W - 3 * 2) / 4;
		for (int i = 0; i < COLORS.length; i++) {
			int x = toolsX + (i % 4) * (sw + 2);
			int sy = y + (i / 4) * (SWATCH_H + 2);
			items.add(new Item(Tool.COLOR, i, new int[] {x, sy, x + sw, sy + SWATCH_H}));
		}
		y += 2 * (SWATCH_H + 2) + 4;
		// Bild: Vorlage/Leeren, Kopieren/Einfügen, Speichern
		if (headings) {
			heads.add(new Heading(I18n.get("salami.crosshair_editor.section.image"), toolsX, y));
			y += SECTION_H;
		}
		items.add(new Item(Tool.PRESET, 0, new int[] {toolsX, y, toolsX + half, y + BUTTON_H}));
		items.add(new Item(Tool.CLEAR, 0, new int[] {toolsX + half + 2, y, toolsX + TOOLS_W, y + BUTTON_H}));
		y += BUTTON_H + 2;
		items.add(new Item(Tool.COPY, 0, new int[] {toolsX, y, toolsX + half, y + BUTTON_H}));
		items.add(new Item(Tool.PASTE, 0, new int[] {toolsX + half + 2, y, toolsX + TOOLS_W, y + BUTTON_H}));
		y += BUTTON_H + 2;
		items.add(new Item(Tool.SAVE, 0, new int[] {toolsX, y, toolsX + TOOLS_W, y + BUTTON_H}));

		// Raster links, so groß wie es passt
		int availH = bottomTop - 6 - top;
		int availW = toolsX - 10 - (f[0] + pad);
		int cell = Math.max(1, Math.min(availH, availW) / size);
		int side = cell * size;
		int canvasX = f[0] + pad + Math.max(0, (availW - side) / 2);
		int[] canvas = {canvasX, top + Math.max(0, (availH - side) / 2), cell};

		// unten: Vorschau links, Speicherplätze rechts. Reicht die Werkzeug-Spalte bis nach unten, enden die
		// Speicherplätze links davon; die Vorschau wird schmaler, bis alle Speicherplätze hineinpassen.
		int savedRight = y + BUTTON_H > bottomTop ? toolsX - 10 : f[2] - pad;
		int areaH = 2 * (TILE + 2);
		int fullPreview = Math.min(150, (f[2] - f[0] - 2 * pad) / 3);
		int previewW = fullPreview;
		int tile = TILE;
		int perRow = 1;
		int capacity = 0;
		// erst die Vorschau schmaler (Kacheln mindestens 14), erst danach noch kleinere Kacheln
		search:
		for (int minTile : new int[] {Math.max(MIN_TILE, 14), MIN_TILE}) {
			for (previewW = fullPreview; ; previewW = Math.max(MIN_PREVIEW_W, previewW - 4)) {
				int areaW = savedRight - (f[0] + pad + previewW + 10) + 2;
				// Kacheln so groß wie möglich (höchstens TILE), aber alle Speicherplätze sollen hineinpassen
				tile = TILE;
				perRow = Math.max(1, areaW / (tile + 2));
				while (tile > minTile && perRow * Math.max(1, areaH / (tile + 2)) < module.saved().max()) {
					tile--;
					perRow = Math.max(1, areaW / (tile + 2));
				}
				capacity = perRow * Math.max(1, areaH / (tile + 2));
				if (capacity >= module.saved().max()) {
					break search;
				}
				if (previewW <= MIN_PREVIEW_W) {
					break;
				}
			}
		}
		int[] preview = {f[0] + pad, bottomTop + SECTION_H, f[0] + pad + previewW, f[3] - pad};
		int[] saved = {preview[2] + 10, bottomTop + SECTION_H, savedRight, f[3] - pad};
		heads.add(new Heading(I18n.get("salami.crosshair_editor.section.preview"), preview[0], bottomTop));
		heads.add(new Heading(I18n.get("salami.crosshair_editor.section.saved", module.saved().get().size(), module.saved().max()), saved[0], bottomTop));
		return new Layout(canvas, items, heads, preview, saved, perRow, tile, capacity);
	}

	/** Raster {x0, y0, Zellgröße}. */
	private int[] canvas() {
		return layout().canvas();
	}

	private int[] tile(Layout l, int index) {
		int x = l.saved()[0] + (index % l.perRow()) * (l.tile() + 2);
		int y = l.saved()[1] + (index / l.perRow()) * (l.tile() + 2);
		return new int[] {x, y, x + l.tile(), y + l.tile()};
	}

	/** Für Tests: so viele Speicherplätze passen gerade sichtbar in den Bereich. */
	public int savedCapacityForTest() {
		Layout l = layout();
		for (int i = 0; i < tilesShown(l); i++) {
			int[] t = tile(l, i);
			for (Item item : l.items()) {
				int[] r = item.r();
				if (t[0] < r[2] && r[0] < t[2] && t[1] < r[3] && r[1] < t[3]) {
					return -1; // Kachel liegt unter einem Werkzeug
				}
			}
		}
		return l.capacity();
	}

	private int tilesShown(Layout l) {
		return Math.min(module.saved().get().size(), l.capacity());
	}

	private String label(Item item) {
		return switch (item.tool()) {
			case PAINT -> I18n.get("salami.crosshair_editor.paint");
			case ERASE -> I18n.get("salami.crosshair_editor.erase");
			case MIRROR, COLOR -> "";
			case SIZE -> Integer.toString(PixelGrid.SIZES[item.index()]);
			case PRESET -> I18n.get("salami.crosshair_editor.preset");
			case CLEAR -> I18n.get("salami.crosshair_editor.clear");
			case UNDO -> I18n.get("salami.crosshair_editor.undo");
			case REDO -> I18n.get("salami.crosshair_editor.redo");
			case COPY -> I18n.get("salami.crosshair_editor.copy");
			case PASTE -> I18n.get("salami.crosshair_editor.paste");
			case SAVE -> I18n.get("salami.crosshair_editor.save");
		};
	}

	/** Ist das Element gerade gewählt (Werkzeug, Spiegeln, Raster)? */
	private boolean selected(Item item) {
		return switch (item.tool()) {
			case PAINT -> !eraser;
			case ERASE -> eraser;
			case MIRROR -> mirror.ordinal() == item.index();
			case SIZE -> PixelGrid.SIZES[item.index()] == size;
			case COLOR -> COLORS[item.index()] == paint && !eraser;
			default -> false;
		};
	}

	private boolean enabled(Item item) {
		return switch (item.tool()) {
			case UNDO -> !undo.isEmpty();
			case REDO -> !redo.isEmpty();
			// nur so viele, wie im Editor auch zu sehen (laden/löschen) sind
			case SAVE -> !module.saved().isFull() && module.saved().get().size() < layout().capacity();
			default -> true;
		};
	}

	private Component tooltip(Item item) {
		return switch (item.tool()) {
			case MIRROR -> Component.translatable("salami.crosshair_editor.mirror." + Mirror.values()[item.index()].name().toLowerCase(Locale.ROOT));
			case SIZE -> Component.translatable("salami.crosshair_editor.size", PixelGrid.SIZES[item.index()], PixelGrid.SIZES[item.index()]);
			case COLOR -> Component.translatable(item.index() == 0 ? "salami.crosshair_editor.color_module" : "salami.crosshair_editor.color_own");
			case PRESET -> Component.translatable("salami.crosshair_editor.preset.desc");
			case UNDO -> Component.translatable("salami.crosshair_editor.undo.desc");
			case REDO -> Component.translatable("salami.crosshair_editor.redo.desc");
			case COPY -> Component.translatable("salami.crosshair_editor.copy.desc");
			case PASTE -> Component.translatable("salami.crosshair_editor.paste.desc");
			case ERASE -> Component.translatable("salami.crosshair_editor.erase.desc");
			default -> null;
		};
	}

	// ------------------------------------------------------------------ Zeichnen

	@Override
	//? if >=26.1 {
	/*public void extractBackground(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
		if (!SalamiWindow.seeThrough()) super.extractBackground(graphics, mouseX, mouseY, partialTick);
	*///?} else {
	public void renderBackground(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
		if (!SalamiWindow.seeThrough()) super.renderBackground(graphics, mouseX, mouseY, partialTick);
	//?}
		SalamiWindow.backdrop(graphics, width, height, uiScale);
	}

	@Override
	//? if >=26.1 {
	/*public void extractRenderState(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
		super.extractRenderState(g, mouseX, mouseY, partialTick);
	*///?} else {
	public void render(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
		super.render(g, mouseX, mouseY, partialTick);
	//?}
		Skin skin = SalamiWindow.skin();
		Skin.Ink ink = skin.ink(Skin.Surface.WINDOW);
		int mx = (int) (mouseX / uiScale);
		int my = (int) (mouseY / uiScale);
		Component tooltip = null;
		g.pose().pushMatrix();
		g.pose().scale(uiScale, uiScale);

		int[] f = frame();
		SalamiWindow.draw(g, font, f, I18n.get("salami.crosshair_editor.title"), mx, my, 0);
		Layout l = layout();

		// Raster: Schachbrett, Mittelkreuz als Hilfslinie, Pixel
		int[] c = l.canvas();
		int cell = c[2];
		int side = cell * size;
		boolean mono = !grid().multicolor();
		int monoColor = module.baseColor();
		g.fill(c[0] - 3, c[1] - 3, c[0] + side + 3, c[1] + side + 3, 0xFF1C1715);
		for (int y = 0; y < size; y++) {
			for (int x = 0; x < size; x++) {
				int px = c[0] + x * cell;
				int py = c[1] + y * cell;
				int color = cells[y * size + x];
				if (color == 0) {
					g.fill(px, py, px + cell, py + cell, (x + y) % 2 == 0 ? 0xFF3A3330 : 0xFF332D2A);
				} else {
					g.fill(px, py, px + cell, py + cell, mono ? monoColor | 0xFF000000 : color);
				}
			}
		}
		int mid = size / 2;
		// Zeichenfeld bleibt absichtlich neutral dunkel (siehe SKINS.md); Hilfslinien und Radierer im Akzent des Looks
		int accent = ink.accent() | 0xFF000000;
		int guide = GuiDraw.fade(accent, 0.33F);
		g.fill(c[0], c[1] + mid * cell + cell / 2, c[0] + side, c[1] + mid * cell + cell / 2 + 1, guide);
		g.fill(c[0] + mid * cell + cell / 2, c[1], c[0] + mid * cell + cell / 2 + 1, c[1] + side, guide);
		GuiDraw.outline(g, c[0] - 1, c[1] - 1, side + 2, side + 2, ink.line());
		int[] hover = cellAt(mx, my);
		if (hover != null) {
			// die Zelle und ihre Spiegelbilder
			int brush = eraser ? accent : 0xFFFFFFFF;
			for (int[] m : mirrored(hover[0], hover[1])) {
				GuiDraw.outline(g, c[0] + m[0] * cell, c[1] + m[1] * cell, cell, cell, GuiDraw.fade(brush, 0.55F));
			}
			GuiDraw.outline(g, c[0] + hover[0] * cell, c[1] + hover[1] * cell, cell, cell, brush);
		}
		if (status != null && System.currentTimeMillis() < statusUntil) {
			skin.tag(g, font, c[0] + (side - skin.tagWidth(font, status)) / 2, c[1] + side - skin.tagHeight() - 4, status);
		}

		// Werkzeuge
		for (Heading h : l.headings()) {
			skin.heading(g, font, h.text(), h.x(), h.y(), ink.accent(), 1f);
		}
		for (Item item : l.items()) {
			int[] b = item.r();
			boolean over = SalamiWindow.inside(b, mx, my);
			if (item.tool() == Tool.COLOR) {
				int i = item.index();
				g.fill(b[0], b[1], b[2], b[3], i == 0 ? monoColor | 0xFF000000 : COLORS[i]);
				boolean sel = selected(item);
				GuiDraw.outline(g, b[0], b[1], b[2] - b[0], b[3] - b[1], sel ? ink.accent() : over ? ink.text() : ink.line());
				if (sel) {
					GuiDraw.outline(g, b[0] - 1, b[1] - 1, b[2] - b[0] + 2, b[3] - b[1] + 2, ink.accent());
				}
				if (i == 0) {
					// „Modulfarbe“: kleines M
					int ink0 = GuiDraw.textOn(monoColor | 0xFF000000);
					TextFit.line(g, font, "M", b[0] + (b[2] - b[0] - TextFit.lineWidth(font, "M")) / 2, b[1] + (b[3] - b[1] - 8) / 2 + 1, ink0, false);
				}
			} else {
				Skin.ButtonKind kind = item.tool() == Tool.SAVE ? Skin.ButtonKind.PRIMARY : selected(item) ? Skin.ButtonKind.SELECTED : Skin.ButtonKind.SECONDARY;
				Skin.UiState state = Skin.UiState.of(over, enabled(item));
				skin.button(g, font, b[0], b[1], b[2] - b[0], b[3] - b[1], label(item), kind, state);
				if (item.tool() == Tool.MIRROR) {
					mirrorIcon(g, b, Mirror.values()[item.index()], skin.buttonInk(kind, state));
				}
			}
			if (over) {
				tooltip = tooltip(item);
			}
		}

		// Vorschau in echter Größe auf hellem und dunklem Grund
		int[] p = l.preview();
		int half = (p[2] - p[0]) / 2;
		g.fill(p[0], p[1], p[0] + half, p[3], 0xFFD8D2C4);
		g.fill(p[0] + half, p[1], p[2], p[3], 0xFF26221F);
		GuiDraw.outline(g, p[0], p[1], p[2] - p[0], p[3] - p[1], ink.line());
		PixelGrid shown = grid();
		// wie im Spiel ausgerichtet: mittig, egal wo im Raster gemalt wurde
		float[] shift = module.shift(shown);
		for (int s = 0; s < 2; s++) {
			g.pose().pushMatrix();
			g.pose().translate(p[0] + s * half + half / 2F, (p[1] + p[3]) / 2F);
			g.pose().translate(shift[0], shift[1]);
			CrosshairModule.drawGrid(g, shown, monoColor, 0xA0000000, 1);
			g.pose().popMatrix();
		}

		// Speicherplätze
		List<PixelGrid> saved = module.saved().get();
		for (int i = 0; i < tilesShown(l); i++) {
			int[] t = tile(l, i);
			boolean over = SalamiWindow.inside(t, mx, my);
			int ts = t[2] - t[0];
			skin.surface(g, Skin.Surface.CARD, t[0], t[1], ts, ts);
			PixelGrid grid = saved.get(i);
			float scale = (ts - 4) / (float) grid.size();
			g.pose().pushMatrix();
			g.pose().translate((t[0] + t[2]) / 2F, (t[1] + t[3]) / 2F);
			g.pose().scale(scale, scale);
			CrosshairModule.drawGrid(g, grid, ink.text(), 0, 0);
			g.pose().popMatrix();
			if (over) {
				GuiDraw.outline(g, t[0], t[1], ts, ts, ink.accent());
				tooltip = Component.literal((grid.name().isEmpty() ? I18n.get("salami.crosshair_editor.slot", i + 1) : grid.name())
					+ "\n" + I18n.get("salami.crosshair_editor.slot.desc"));
			}
		}
		if (saved.isEmpty()) {
			int[] sv = l.saved();
			TextFit.line(g, font, I18n.get("salami.crosshair_editor.no_saved"), sv[0], sv[1] + 6, ink.dim(), false);
		}

		SalamiWindow.hint(g, font, hintText(), uiW(), uiH());
		g.pose().popMatrix();
		if (tooltip != null) {
			g.setTooltipForNextFrame(font.split(tooltip, 220), mouseX, mouseY);
		}
	}

	/** Spiegel-Symbol: Rahmen mit Punkt und Spiegelachse(n). */
	private static void mirrorIcon(GuiGraphics g, int[] b, Mirror m, int color) {
		int cx = (b[0] + b[2]) / 2;
		int cy = (b[1] + b[3]) / 2;
		int dim = GuiDraw.fade(color, 0.45F);
		GuiDraw.outline(g, cx - 4, cy - 4, 9, 9, dim);
		g.fill(cx - 2, cy - 2, cx - 1, cy - 1, color);
		if (m == Mirror.HORIZONTAL || m == Mirror.QUAD) {
			g.fill(cx, cy - 4, cx + 1, cy + 5, color);
			g.fill(cx + 2, cy - 2, cx + 3, cy - 1, color);
		}
		if (m == Mirror.VERTICAL || m == Mirror.QUAD) {
			g.fill(cx - 4, cy, cx + 5, cy + 1, color);
			g.fill(cx - 2, cy + 2, cx - 1, cy + 3, color);
		}
		if (m == Mirror.QUAD) {
			g.fill(cx + 2, cy + 2, cx + 3, cy + 3, color);
		}
	}

	/** Spiegelbilder einer Zelle (ohne die Zelle selbst). */
	private List<int[]> mirrored(int x, int y) {
		List<int[]> out = new ArrayList<>();
		int mx = size - 1 - x;
		int my = size - 1 - y;
		if (mirror == Mirror.HORIZONTAL || mirror == Mirror.QUAD) {
			out.add(new int[] {mx, y});
		}
		if (mirror == Mirror.VERTICAL || mirror == Mirror.QUAD) {
			out.add(new int[] {x, my});
		}
		if (mirror == Mirror.QUAD) {
			out.add(new int[] {mx, my});
		}
		return out;
	}

	/** Rasterzelle unter der Maus {x, y} oder {@code null}. */
	private int[] cellAt(double mx, double my) {
		int[] c = canvas();
		int x = (int) Math.floor((mx - c[0]) / c[2]);
		int y = (int) Math.floor((my - c[1]) / c[2]);
		return mx < c[0] || my < c[1] || x >= size || y >= size ? null : new int[] {x, y};
	}

	// ------------------------------------------------------------------ Eingabe

	@Override
	public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
		double x = event.x() / uiScale;
		double y = event.y() / uiScale;
		int button = event.button();
		int[] f = frame();
		if (SalamiWindow.inside(SalamiWindow.backButton(font, f), x, y)) {
			onClose();
			return true;
		}
		int[] cell = cellAt(x, y);
		if (cell != null) {
			if (button == InputConstants.MOUSE_BUTTON_MIDDLE) {
				int picked = cells[cell[1] * size + cell[0]];
				if (picked != 0) {
					paint = picked;
					eraser = false;
				}
				return true;
			}
			snapshot();
			stroke = button == InputConstants.MOUSE_BUTTON_RIGHT || eraser ? 0 : 1;
			plot(cell[0], cell[1], stroke == 1 ? paint : 0);
			commit();
			return true;
		}
		Layout l = layout();
		for (Item item : l.items()) {
			if (SalamiWindow.inside(item.r(), x, y)) {
				if (enabled(item)) {
					click(item, button == InputConstants.MOUSE_BUTTON_RIGHT);
				}
				return true;
			}
		}
		for (int i = 0; i < tilesShown(l); i++) {
			if (SalamiWindow.inside(tile(l, i), x, y)) {
				if (button == InputConstants.MOUSE_BUTTON_RIGHT) {
					module.saved().remove(i);
					say("salami.crosshair_editor.deleted");
				} else {
					snapshot();
					load(module.saved().get().get(i));
					commit();
				}
				return true;
			}
		}
		return super.mouseClicked(event, doubleClick);
	}

	private void click(Item item, boolean back) {
		switch (item.tool()) {
			case PAINT -> eraser = false;
			case ERASE -> eraser = true;
			case COLOR -> {
				paint = COLORS[item.index()];
				eraser = false;
			}
			case MIRROR -> mirror = Mirror.values()[item.index()];
			case SIZE -> {
				int next = PixelGrid.SIZES[item.index()];
				if (next != size) {
					snapshot();
					resize(next);
					commit();
				}
			}
			default -> click(item.tool(), back);
		}
	}

	private void click(Tool tool, boolean back) {
		switch (tool) {
			case PRESET -> {
				CrosshairModule.Preset[] presets = CrosshairModule.Preset.values();
				presetIndex = Math.floorMod(presetIndex + (back ? -1 : 1), presets.length);
				snapshot();
				int keep = size;
				load(presets[presetIndex].grid());
				if (size != keep) {
					resize(keep);
				}
				commit();
				say("salami.crosshair_editor.preset_loaded",
					I18n.get("salami.module.crosshair.setting.preset." + presets[presetIndex].name().toLowerCase(Locale.ROOT)));
			}
			case CLEAR -> {
				snapshot();
				cells = new int[size * size];
				commit();
			}
			case UNDO -> undo();
			case REDO -> redo();
			case COPY -> {
				minecraft.keyboardHandler.setClipboard(grid().shareCode());
				say("salami.crosshair_editor.copied");
			}
			case PASTE -> paste(minecraft.keyboardHandler.getClipboard());
			case SAVE -> {
				PixelGrid named = grid().withName(I18n.get("salami.crosshair_editor.slot", module.saved().get().size() + 1));
				if (module.saved().append(named)) {
					say("salami.crosshair_editor.saved");
				}
			}
			default -> {
			}
		}
	}

	/** Teilen-Code übernehmen – nur, wenn er genau stimmt. */
	public boolean paste(String code) {
		PixelGrid grid = PixelGrid.fromShareCode(code);
		if (grid == null) {
			say("salami.crosshair_editor.invalid");
			return false;
		}
		snapshot();
		load(grid);
		commit();
		say("salami.crosshair_editor.pasted");
		return true;
	}

	@Override
	public boolean mouseDragged(MouseButtonEvent event, double dragX, double dragY) {
		if (stroke >= 0) {
			int[] cell = cellAt(event.x() / uiScale, event.y() / uiScale);
			if (cell != null) {
				int before = cells[cell[1] * size + cell[0]];
				int next = stroke == 1 ? paint : 0;
				if (before != next) {
					plot(cell[0], cell[1], next);
					commit();
				}
			}
			return true;
		}
		return super.mouseDragged(event, dragX, dragY);
	}

	@Override
	public boolean mouseReleased(MouseButtonEvent event) {
		stroke = -1;
		return super.mouseReleased(event);
	}

	@Override
	public boolean keyPressed(KeyEvent event) {
		if (event.hasControlDown() && event.key() == InputConstants.KEY_Z) {
			undo();
			return true;
		}
		if (event.hasControlDown() && event.key() == InputConstants.KEY_Y) {
			redo();
			return true;
		}
		if (event.hasControlDown() && event.key() == InputConstants.KEY_C) {
			click(Tool.COPY, false);
			return true;
		}
		if (event.hasControlDown() && event.key() == InputConstants.KEY_V) {
			click(Tool.PASTE, false);
			return true;
		}
		if (event.key() == InputConstants.KEY_DELETE) {
			click(Tool.CLEAR, false);
			return true;
		}
		return super.keyPressed(event);
	}

	// ------------------------------------------------------------------ für Tests

	/** Malt einen Pixel wie ein Linksklick mit der gewählten Farbe (samt Spiegeln) und übernimmt ihn. */
	public void paintForTest(int x, int y) {
		snapshot();
		plot(x, y, paint);
		commit();
	}

	public void setMirrorForTest(String name) {
		mirror = Mirror.valueOf(name);
	}

	public void undoForTest() {
		undo();
	}

	public int sizeForTest() {
		return size;
	}
}
