package dev.salamiclient.gui;

import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.gui.skin.Skin;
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
import java.util.Arrays;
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
	private static final int TOOLS_W = 118;
	private static final int BUTTON_H = 14;
	private static final int TILE = 20;
	private static final int SAVED_H = 2 * (TILE + 2) + 2;

	enum Mirror { NONE, HORIZONTAL, VERTICAL, QUAD }

	private enum Tool { MIRROR, SIZE, PRESET, CLEAR, UNDO, REDO, COPY, PASTE, SAVE }

	private final CrosshairModule module;
	private final Screen parent;
	private float uiScale = 1F;
	private int size;
	private int[] cells;
	private Mirror mirror = Mirror.QUAD;
	private int paint = MONO;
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
		uiScale = GuiScaleModule.clickGuiScale();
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
		return SalamiWindow.frame(uiW(), uiH() - SalamiWindow.hintHeight(font, hintText(), uiW()), 430, 320);
	}

	/** Raster {x0, y0, Zellgröße}. */
	private int[] canvas() {
		int[] f = frame();
		int top = SalamiWindow.contentTop(f);
		int availH = f[3] - SalamiWindow.PAD - SAVED_H - 4 - top;
		int availW = f[2] - f[0] - 2 * SalamiWindow.PAD - TOOLS_W - 8;
		int cell = Math.max(1, Math.min(availH, availW) / size);
		return new int[] {f[0] + SalamiWindow.PAD, top, cell};
	}

	private int[] tools() {
		int[] c = canvas();
		int[] f = frame();
		int x = c[0] + c[2] * size + 8;
		return new int[] {x, c[1], f[2] - SalamiWindow.PAD, f[3] - SalamiWindow.PAD - SAVED_H - 4};
	}

	private int[] toolButton(Tool tool) {
		int[] t = tools();
		int w = t[2] - t[0];
		int row = switch (tool) {
			case MIRROR -> 0;
			case SIZE -> 1;
			case PRESET -> 2;
			case CLEAR -> 3;
			case UNDO, REDO -> 4;
			case COPY, PASTE -> 5;
			case SAVE -> 6;
		};
		int y = t[1] + row * (BUTTON_H + 2);
		boolean right = tool == Tool.REDO || tool == Tool.PASTE;
		boolean half = tool == Tool.UNDO || tool == Tool.REDO || tool == Tool.COPY || tool == Tool.PASTE;
		int x0 = half && right ? t[0] + w / 2 + 1 : t[0];
		int x1 = half && !right ? t[0] + w / 2 - 1 : t[2];
		return new int[] {x0, y, x1, y + BUTTON_H};
	}

	private int[] swatch(int index) {
		int[] t = tools();
		int y = t[1] + 7 * (BUTTON_H + 2) + 2;
		int step = (t[2] - t[0] + 2) / COLORS.length;
		return new int[] {t[0] + index * step, y, t[0] + index * step + step - 2, y + 10};
	}

	private int[] previewBox() {
		int[] t = tools();
		int y = swatch(0)[3] + 6;
		return new int[] {t[0], y, t[2], Math.max(y + 10, t[3])};
	}

	private int[] tile(int index) {
		int[] f = frame();
		int top = f[3] - SalamiWindow.PAD - SAVED_H;
		int perRow = Math.max(1, (f[2] - f[0] - 2 * SalamiWindow.PAD + 2) / (TILE + 2));
		int x = f[0] + SalamiWindow.PAD + (index % perRow) * (TILE + 2);
		int y = top + (index / perRow) * (TILE + 2);
		return new int[] {x, y, x + TILE, y + TILE};
	}

	private int tilesShown() {
		int[] f = frame();
		int perRow = Math.max(1, (f[2] - f[0] - 2 * SalamiWindow.PAD + 2) / (TILE + 2));
		return Math.min(module.saved().get().size(), perRow * 2);
	}

	private String label(Tool tool) {
		return switch (tool) {
			case MIRROR -> I18n.get("salami.crosshair_editor.mirror." + mirror.name().toLowerCase(Locale.ROOT));
			case SIZE -> I18n.get("salami.crosshair_editor.size", size, size);
			case PRESET -> I18n.get("salami.crosshair_editor.preset");
			case CLEAR -> I18n.get("salami.crosshair_editor.clear");
			case UNDO -> I18n.get("salami.crosshair_editor.undo");
			case REDO -> I18n.get("salami.crosshair_editor.redo");
			case COPY -> I18n.get("salami.crosshair_editor.copy");
			case PASTE -> I18n.get("salami.crosshair_editor.paste");
			case SAVE -> I18n.get("salami.crosshair_editor.save");
		};
	}

	// ------------------------------------------------------------------ Zeichnen

	@Override
	//? if >=26.1 {
	/*public void extractBackground(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
		super.extractBackground(graphics, mouseX, mouseY, partialTick);
	*///?} else {
	public void renderBackground(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
		super.renderBackground(graphics, mouseX, mouseY, partialTick);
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

		// Raster: Schachbrett, Mittelkreuz als Hilfslinie, Pixel
		int[] c = canvas();
		int cell = c[2];
		int side = cell * size;
		boolean mono = !grid().multicolor();
		int monoColor = module.baseColor();
		for (int y = 0; y < size; y++) {
			for (int x = 0; x < size; x++) {
				int px = c[0] + x * cell;
				int py = c[1] + y * cell;
				int color = cells[y * size + x];
				if (color == 0) {
					g.fill(px, py, px + cell, py + cell, (x + y) % 2 == 0 ? 0xFF3A3A3A : 0xFF333333);
				} else {
					g.fill(px, py, px + cell, py + cell, mono ? monoColor | 0xFF000000 : color);
				}
			}
		}
		int mid = size / 2;
		int guide = 0x60FF4040;
		g.fill(c[0], c[1] + mid * cell + cell / 2, c[0] + side, c[1] + mid * cell + cell / 2 + 1, guide);
		g.fill(c[0] + mid * cell + cell / 2, c[1], c[0] + mid * cell + cell / 2 + 1, c[1] + side, guide);
		GuiDraw.outline(g, c[0] - 1, c[1] - 1, side + 2, side + 2, ink.line());
		int[] hover = cellAt(mx, my);
		if (hover != null) {
			GuiDraw.outline(g, c[0] + hover[0] * cell, c[1] + hover[1] * cell, cell, cell, 0xFFFFFFFF);
		}

		// Werkzeuge
		for (Tool tool : Tool.values()) {
			int[] b = toolButton(tool);
			boolean enabled = switch (tool) {
				case UNDO -> !undo.isEmpty();
				case REDO -> !redo.isEmpty();
				case SAVE -> !module.saved().isFull();
				default -> true;
			};
			skin.button(g, font, b[0], b[1], b[2] - b[0], b[3] - b[1], label(tool),
				tool == Tool.SAVE ? Skin.ButtonKind.PRIMARY : Skin.ButtonKind.SECONDARY,
				Skin.UiState.of(SalamiWindow.inside(b, mx, my), enabled));
		}
		for (int i = 0; i < COLORS.length; i++) {
			int[] s = swatch(i);
			g.fill(s[0], s[1], s[2], s[3], i == 0 ? monoColor | 0xFF000000 : COLORS[i]);
			GuiDraw.outline(g, s[0], s[1], s[2] - s[0], s[3] - s[1],
				COLORS[i] == paint ? ink.accent() : SalamiWindow.inside(s, mx, my) ? ink.text() : ink.line());
			if (SalamiWindow.inside(s, mx, my)) {
				tooltip = Component.translatable(i == 0 ? "salami.crosshair_editor.color_module" : "salami.crosshair_editor.color_own");
			}
		}

		// Vorschau in echter Größe auf hellem und dunklem Grund
		int[] p = previewBox();
		int half = (p[2] - p[0]) / 2;
		g.fill(p[0], p[1], p[0] + half, p[3], 0xFFD8D2C4);
		g.fill(p[0] + half, p[1], p[2], p[3], 0xFF26221F);
		PixelGrid shown = grid();
		for (int s = 0; s < 2; s++) {
			g.pose().pushMatrix();
			g.pose().translate(p[0] + s * half + half / 2F, (p[1] + p[3]) / 2F);
			CrosshairModule.drawGrid(g, shown, monoColor, 0xA0000000, 1);
			g.pose().popMatrix();
		}
		if (status != null && System.currentTimeMillis() < statusUntil) {
			GuiDraw.text(g, font, status, p[0] + 2, p[1] + 2, 0xFF2B1D1A, false);
		}

		// Speicherplätze
		List<PixelGrid> saved = module.saved().get();
		for (int i = 0; i < tilesShown(); i++) {
			int[] t = tile(i);
			boolean over = SalamiWindow.inside(t, mx, my);
			skin.surface(g, Skin.Surface.CARD, t[0], t[1], TILE, TILE);
			PixelGrid grid = saved.get(i);
			float scale = (TILE - 4) / (float) grid.size();
			g.pose().pushMatrix();
			g.pose().translate((t[0] + t[2]) / 2F, (t[1] + t[3]) / 2F);
			g.pose().scale(scale, scale);
			CrosshairModule.drawGrid(g, grid, ink.text(), 0, 0);
			g.pose().popMatrix();
			if (over) {
				GuiDraw.outline(g, t[0], t[1], TILE, TILE, ink.accent());
				tooltip = Component.literal(grid.name().isEmpty() ? I18n.get("salami.crosshair_editor.slot", i + 1) : grid.name());
			}
		}
		if (saved.isEmpty()) {
			int[] t = tile(0);
			GuiDraw.text(g, font, I18n.get("salami.crosshair_editor.no_saved"), t[0], t[1] + 6, ink.dim(), false);
		}

		SalamiWindow.hint(g, font, hintText(), uiW(), uiH());
		g.pose().popMatrix();
		if (tooltip != null) {
			g.setTooltipForNextFrame(font.split(tooltip, 220), mouseX, mouseY);
		}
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
				}
				return true;
			}
			snapshot();
			stroke = button == InputConstants.MOUSE_BUTTON_RIGHT ? 0 : 1;
			plot(cell[0], cell[1], stroke == 1 ? paint : 0);
			commit();
			return true;
		}
		for (Tool tool : Tool.values()) {
			if (SalamiWindow.inside(toolButton(tool), x, y)) {
				click(tool, button == InputConstants.MOUSE_BUTTON_RIGHT);
				return true;
			}
		}
		for (int i = 0; i < COLORS.length; i++) {
			if (SalamiWindow.inside(swatch(i), x, y)) {
				paint = COLORS[i];
				return true;
			}
		}
		for (int i = 0; i < tilesShown(); i++) {
			if (SalamiWindow.inside(tile(i), x, y)) {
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

	private void click(Tool tool, boolean back) {
		switch (tool) {
			case MIRROR -> {
				Mirror[] all = Mirror.values();
				mirror = all[Math.floorMod(mirror.ordinal() + (back ? -1 : 1), all.length)];
			}
			case SIZE -> {
				int index = Arrays.stream(PixelGrid.SIZES).boxed().toList().indexOf(size);
				int next = PixelGrid.SIZES[Math.floorMod(index + (back ? -1 : 1), PixelGrid.SIZES.length)];
				snapshot();
				resize(next);
				commit();
			}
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
