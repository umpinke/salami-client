package dev.salamiclient.gui.wardrobe;

import dev.salamiclient.gui.skin.anschnitt.Archivo;
import dev.salamiclient.gui.skin.anschnitt.Schnitt;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;

import java.util.List;

/** Eine Zeile, in der man wählt, wo ein Buddy oder das Mini Me sitzt: die Plätze liegen nebeneinander in einer dunklen Rille. */
public final class PlaceRow {
	public static final int H = 20;
	private final int x;
	private final int y;
	private final int w;
	private final int grooveX;
	private final int[] widths;

	/** @param widths Breite jedes Platzes; {@code grooveX} ab der linken Kante der Zeile */
	public PlaceRow(int x, int y, int w, int grooveX, int... widths) {
		this.x = x;
		this.y = y;
		this.w = w;
		this.grooveX = grooveX;
		this.widths = widths;
	}

	private int[] groove() {
		int width = 2;
		for (int part : widths) {
			width += part;
		}
		return Kit.rect(x + grooveX, y + 3, width, 14);
	}

	public int[] place(int index) {
		int left = x + grooveX + 1;
		for (int i = 0; i < index; i++) {
			left += widths[i];
		}
		return Kit.rect(left, y + 4, widths[index], 12);
	}

	private int[] removeButton() {
		return Kit.rect(x + w - 20, y + 3, 16, 14);
	}

	/** Platz unter der Maus oder -1. */
	public int at(double px, double py) {
		for (int i = 0; i < widths.length; i++) {
			if (Kit.inside(place(i), px, py)) {
				return i;
			}
		}
		return -1;
	}

	public boolean hitRemove(double px, double py) {
		return Kit.inside(removeButton(), px, py);
	}

	public void draw(GuiGraphics g, Font font, List<String> labels, int chosen, boolean removable, int mx, int my) {
		Kit.box(g, Kit.rect(x, y, w, H), Schnitt.R_FIELD, Kit.CARD);
		Kit.box(g, groove(), Schnitt.R_FIELD, Kit.FIELD);
		int over = at(mx, my);
		for (int i = 0; i < widths.length; i++) {
			int[] r = place(i);
			boolean active = i == chosen;
			if (active) {
				Kit.box(g, r, 3, Kit.WORN);
			}
			if (i == over) {
				Kit.outline(g, r, 3, Kit.CREAM);
			}
			Archivo.centered(g, font, active ? Archivo.Face.BOLD : Archivo.Face.TEXT, labels.get(i), (r[0] + r[2]) / 2F, (r[1] + r[3]) / 2F, 5.9F,
				widths[i] - 4, active || i == over ? Kit.CREAM : Kit.CALM);
		}
		if (removable) {
			Kit.icon(g, "menu_close", x + w - 15.5F, y + 6.5F, 7F, hitRemove(mx, my) ? Kit.CREAM : Kit.QUIET);
		}
	}
}
