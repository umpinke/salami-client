package dev.salamiclient.gui;

import dev.salamiclient.gui.skin.Skin;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.setting.DeviceSetting;
import dev.salamiclient.setting.ModeSetting;
import dev.salamiclient.setting.Setting;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;

import java.util.List;

/**
 * Auswahlliste für eine {@link ModeSetting} mit vielen Werten (Plan A7) oder ein {@link DeviceSetting}: klappt unter (bzw. über) dem
 * Bedienfeld auf, ein Klick wählt und schließt. Hat die Einstellung eine {@link ModeSetting#gallery()},
 * erscheinen die Werte als Kacheln mit Bild (Plan A4, z. B. Fadenkreuz-Vorlagen); der Name steht im Tooltip.
 * Arbeitet in den (skalierten) Koordinaten des Bildschirms, wie {@link ColorPicker}.
 */
public final class ModeDropdown {
	/** Ab so vielen Werten öffnet ein Klick die Liste statt weiterzuschalten. */
	public static final int MIN_VALUES = 4;
	private static final int ITEM_H = 13;
	private static final int MAX_ITEMS = 10;
	private static final int TILE = 30;
	private static final int TILE_GAP = 3;
	private static final int PAD = 3;

	private final Setting<?> setting;
	/** Werte in Reihenfolge (Enum-Konstanten bzw. Gerätenamen); bleibt stehen, solange die Liste offen ist. */
	private final List<?> choices;
	private final boolean gallery;
	private final int cols;
	private final int x0;
	private final int y0;
	private final int w;
	private final int h;
	/** Erste sichtbare Zeile (Liste) bzw. Kachel-Reihe (Galerie). */
	private int first;

	/**
	 * @param anchor Bedienfeld {x0, y0, x1, y1}
	 * @param bounds Bereich, in dem die Liste bleiben soll {x0, y0, x1, y1}
	 */
	public ModeDropdown(Setting<?> setting, Font font, int[] anchor, int[] bounds) {
		this.setting = setting;
		this.choices = setting instanceof DeviceSetting device ? device.choices() : ((ModeSetting<?>) setting).choices();
		this.gallery = setting instanceof ModeSetting<?> mode && mode.gallery() != null;
		int n = choices.size();
		int width;
		int height;
		if (gallery) {
			int maxCols = Math.max(1, (bounds[2] - bounds[0] - 2 * PAD - 4) / (TILE + TILE_GAP));
			cols = Math.max(1, Math.min(Math.min(5, maxCols), n));
			int rows = (n + cols - 1) / cols;
			width = 2 * PAD + cols * (TILE + TILE_GAP) - TILE_GAP;
			height = 2 * PAD + Math.min(rows, maxRows(bounds)) * (TILE + TILE_GAP) - TILE_GAP;
		} else {
			cols = 1;
			int labelW = 0;
			for (int i = 0; i < n; i++) {
				labelW = Math.max(labelW, TextFit.lineWidth(font, label(i)));
			}
			width = Math.min(bounds[2] - bounds[0] - 4, Math.max(anchor[2] - anchor[0], labelW + 2 * PAD + 12));
			height = 2 * PAD + Math.min(n, MAX_ITEMS) * ITEM_H;
		}
		this.w = width;
		int maxH = Math.max(ITEM_H + 2 * PAD, bounds[3] - bounds[1] - 4);
		this.h = Math.min(height, gallery ? height : maxH - (maxH - 2 * PAD) % ITEM_H);
		int x = anchor[2] - w;
		int below = anchor[3] + 2;
		int above = anchor[1] - 2 - h;
		int y = below + h <= bounds[3] - 2 ? below : above >= bounds[1] + 2 ? above
			: bounds[3] - anchor[3] > anchor[1] - bounds[1] ? below : above;
		this.x0 = Math.max(bounds[0] + 2, Math.min(x, bounds[2] - w - 2));
		this.y0 = Math.max(bounds[1] + 2, Math.min(y, bounds[3] - h - 2));
		// Gewählten Wert sichtbar machen
		int index = choices.indexOf(setting.get());
		int line = gallery ? index / cols : index;
		if (line >= first + visibleLines()) {
			first = Math.min(line, Math.max(0, lines() - visibleLines()));
		}
	}

	private static int maxRows(int[] bounds) {
		return Math.max(1, (bounds[3] - bounds[1] - 2 * PAD - 4 + TILE_GAP) / (TILE + TILE_GAP));
	}

	public Setting<?> setting() {
		return setting;
	}

	private String label(int index) {
		return setting instanceof DeviceSetting ? SettingText.deviceLabel((String) choices.get(index))
			: SettingText.modeLabel((ModeSetting<?>) setting, (Enum<?>) choices.get(index));
	}

	private void select(int index) {
		if (setting instanceof DeviceSetting device) {
			device.set((String) choices.get(index));
		} else {
			((ModeSetting<?>) setting).select((Enum<?>) choices.get(index));
		}
	}

	private int lines() {
		return gallery ? (choices.size() + cols - 1) / cols : choices.size();
	}

	private int lineH() {
		return gallery ? TILE + TILE_GAP : ITEM_H;
	}

	private int visibleLines() {
		return Math.max(1, (h - 2 * PAD + (gallery ? TILE_GAP : 0)) / lineH());
	}

	public boolean contains(double x, double y) {
		return x >= x0 && x < x0 + w && y >= y0 && y < y0 + h;
	}

	/** Index des Werts unter (x, y) oder -1. */
	private int indexAt(double x, double y) {
		if (!contains(x, y)) {
			return -1;
		}
		int line = (int) ((y - y0 - PAD) / lineH());
		if (line < 0 || line >= visibleLines()) {
			return -1;
		}
		int col = gallery ? (int) ((x - x0 - PAD) / (TILE + TILE_GAP)) : 0;
		if (col < 0 || col >= cols) {
			return -1;
		}
		int index = (first + line) * cols + col;
		return index < choices.size() ? index : -1;
	}

	private int[] cell(int index) {
		int line = index / cols - first;
		if (gallery) {
			int col = index % cols;
			int x = x0 + PAD + col * (TILE + TILE_GAP);
			int y = y0 + PAD + line * (TILE + TILE_GAP);
			return new int[] {x, y, x + TILE, y + TILE};
		}
		int y = y0 + PAD + line * ITEM_H;
		return new int[] {x0 + PAD, y, x0 + w - PAD, y + ITEM_H};
	}

	public void render(GuiGraphics g, Font font, Skin skin, int mx, int my) {
		Skin.Ink ink = skin.ink(Skin.Surface.POPUP);
		skin.surface(g, Skin.Surface.POPUP, x0, y0, w, h);
		int hover = indexAt(mx, my);
		Object current = setting.get();
		int from = first * cols;
		int to = Math.min(choices.size(), (first + visibleLines()) * cols);
		for (int i = from; i < to; i++) {
			int[] c = cell(i);
			boolean selected = choices.get(i).equals(current);
			if (gallery) {
				g.fill(c[0], c[1], c[2], c[3], 0xFF26221F);
				g.enableScissor(c[0], c[1], c[2], c[3]);
				((ModeSetting<?>) setting).drawTile(g, (Enum<?>) choices.get(i), (c[0] + c[2]) / 2, (c[1] + c[3]) / 2, TILE - 4);
				g.disableScissor();
				int frame = selected ? ink.accent() : i == hover ? ink.text() : ink.line();
				GuiDraw.outline(g, c[0], c[1], TILE, TILE, frame);
				if (selected) {
					GuiDraw.outline(g, c[0] - 1, c[1] - 1, TILE + 2, TILE + 2, ink.accent());
				}
			} else {
				if (i == hover) {
					g.fill(c[0], c[1], c[2], c[3], GuiDraw.fade(ink.accent(), 0.25F));
				}
				if (selected) {
					g.fill(c[0], c[1] + 2, c[0] + 2, c[3] - 2, ink.accent());
				}
				String label = GuiDraw.ellipsize(font, label(i), c[2] - c[0] - 10);
				TextFit.line(g, font, label, c[0] + 6, c[1] + 3, selected ? ink.accent() : ink.text(), false);
			}
		}
		if (lines() > visibleLines()) {
			int track = h - 2 * PAD;
			int thumb = Math.max(8, track * visibleLines() / lines());
			int thumbY = Math.round((track - thumb) * first / (float) (lines() - visibleLines()));
			skin.scrollbar(g, x0 + w - 3, y0 + PAD, 2, track, thumbY, thumb, Skin.UiState.NORMAL);
		}
	}

	/** Name des Werts unter der Maus (Galerie: Tooltip), sonst {@code null}. */
	public String tooltip(int mx, int my) {
		int index = indexAt(mx, my);
		return gallery && index >= 0 ? label(index) : null;
	}

	/** @return {@code true}, wenn der Klick in der Liste lag (dann ist gewählt; die Liste schließt der Aufrufer) */
	public boolean mouseClicked(double x, double y) {
		int index = indexAt(x, y);
		if (index >= 0) {
			select(index);
		}
		return contains(x, y);
	}

	public void mouseScrolled(double scrollY) {
		first = Math.max(0, Math.min(lines() - visibleLines(), first - (int) Math.signum(scrollY)));
	}

	/** Pfeiltasten: Wert davor/danach wählen. */
	public void step(int direction) {
		int next = Math.floorMod(choices.indexOf(setting.get()) + direction, choices.size());
		select(next);
		int line = next / cols;
		if (line < first) {
			first = line;
		} else if (line >= first + visibleLines()) {
			first = line - visibleLines() + 1;
		}
	}
}
