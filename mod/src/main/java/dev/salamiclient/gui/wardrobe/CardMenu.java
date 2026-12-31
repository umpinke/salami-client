package dev.salamiclient.gui.wardrobe;

import dev.salamiclient.gui.skin.anschnitt.Archivo;
import dev.salamiclient.gui.skin.anschnitt.Schnitt;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;
import org.jetbrains.annotations.Nullable;

import java.util.List;

/** Das kleine Menü neben einer Outfit-Karte (Umbenennen, Überschreiben, Löschen) oder einem eigenen Cape (nur Löschen). */
public final class CardMenu {
	public enum Action {
		RENAME("menu_rename", 15), OVERWRITE("auto_reconnect", 20), DELETE("menu_delete", 15);

		final String icon;
		final int height;

		Action(String icon, int height) {
			this.icon = icon;
			this.height = height;
		}

		private String key() {
			return "salami.outfits.menu." + name().toLowerCase(java.util.Locale.ROOT);
		}

		/** Was die Hinweiszeile dazu sagt. */
		public String hint() {
			return I18n.get(key() + ".hint");
		}
	}

	private static final int W = 71;
	private static final int ROW_X = 3;

	/** Kachel-Schlüssel, zu dem es gehört. */
	public final String key;
	private final List<Action> actions;
	/** „Löschen“ fragt in seiner Zeile nach. */
	private boolean asking;
	private int x;
	private int y;

	public CardMenu(String key, List<Action> actions) {
		this.key = key;
		this.actions = actions;
	}

	private int height() {
		return actions.stream().mapToInt(action -> action.height + 2).sum() + 5;
	}

	/** Neben die Karte, sonst links von ihr; ganz im sichtbaren Teil {@code view}. */
	public void place(int[] card, int[] view, int below) {
		x = card[2] + 2 + W <= view[2] ? card[2] + 2 : card[0] - 2 - W;
		y = Math.max(view[1], Math.min(card[1] + below, view[3] - height()));
	}

	private int[] row(int index) {
		int top = y + 3;
		for (int i = 0; i < index; i++) {
			top += actions.get(i).height + 2;
		}
		return Kit.rect(x + ROW_X, top, W - 2 * ROW_X, actions.get(index).height);
	}

	/** Zeile einer Aktion – für Tests. */
	public int[] rect(Action action) {
		return row(actions.indexOf(action));
	}

	public boolean contains(double px, double py) {
		return Kit.inside(Kit.rect(x, y, W, height()), px, py);
	}

	public @Nullable Action at(double px, double py) {
		for (int i = 0; i < actions.size(); i++) {
			if (Kit.inside(row(i), px, py)) {
				return actions.get(i);
			}
		}
		return null;
	}

	/** Beim ersten Klick auf „Löschen“ wird daraus „Wirklich?“; {@code true} beim zweiten. */
	public boolean confirmed() {
		boolean sure = asking;
		asking = true;
		return sure;
	}

	public void draw(GuiGraphics g, Font font, int mx, int my) {
		int[] all = Kit.rect(x, y, W, height());
		Kit.box(g, all, Schnitt.R_FIELD, Kit.FIELD);
		Kit.outline(g, all, Schnitt.R_FIELD, Kit.CREAM);
		Action hovered = at(mx, my);
		for (int i = 0; i < actions.size(); i++) {
			Action action = actions.get(i);
			int[] r = row(i);
			boolean over = action == hovered;
			if (over) {
				Kit.box(g, r, 3, Kit.WORN);
			}
			int color = action == Action.DELETE && !over ? Kit.WARNING : Kit.CREAM;
			Kit.icon(g, action.icon, r[0] + 4, r[1] + action.height / 2F - 3.5F, 7F, color);
			String label = I18n.get(action == Action.DELETE && asking ? "salami.outfits.menu.sure" : action.key());
			List<String> lines = Archivo.twoLines(font, Archivo.Face.TEXT, label, 5.9F, 47);
			float middle = (r[1] + r[3]) / 2F;
			for (int l = 0; l < lines.size(); l++) {
				Archivo.fitted(g, font, Archivo.Face.TEXT, lines.get(l), r[0] + 16, middle + (l * 2 - lines.size() + 1) * 3.5F, 5.9F, 47, color);
			}
		}
	}
}
