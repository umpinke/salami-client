package dev.salamiclient.gui.wardrobe;

import dev.salamiclient.capes.Rewards;
import dev.salamiclient.cosmetics.Unlock;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.emotes.EmoteWheel;
import dev.salamiclient.gui.figure.FigureIcons;
import dev.salamiclient.gui.figure.Picture;
import dev.salamiclient.gui.figure.WornSlots;
import dev.salamiclient.gui.skin.anschnitt.Archivo;
import dev.salamiclient.gui.skin.anschnitt.Schnitt;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;
import org.jetbrains.annotations.Nullable;

import java.util.List;

/**
 * Bühne von Emote-Menü und Reiter „Emotes“: oben, welches Emote die Figur vormacht, unten die acht Emotes auf den Tasten
 * 1 bis 8. Belegen geht mit „Ändern“ (Platz, dann Emote) oder durch Ziehen.
 */
public final class QuickSlots {
	private static final int W = 28;
	private static final int H = 34;
	private static final int[] BAR = {10, 34, 137, 58};
	private static final long BLINK_MS = 450L;

	/** Belegen ist an; {@link #next} ist der Platz, der als Nächstes ein Emote bekommt. */
	private boolean editing;
	private int next;
	/** Was die Maus gerade zieht, und der Platz, aus dem es kommt (-1: aus dem Raster). */
	private @Nullable Emote dragged;
	private int draggedFrom = -1;
	private boolean moved;
	private double pressX;
	private double pressY;
	private long blinkUntil;

	public static int[] rect(int index) {
		return Kit.rect(10 + index % 4 * 33, 226 + index / 4 * 37, W, H);
	}

	public boolean editing() {
		return editing;
	}

	public void stopEditing() {
		editing = false;
	}

	/** Platz unter der Maus oder -1. */
	public int hit(double x, double y) {
		for (int i = 0; i < EmoteWheel.SLOTS; i++) {
			if (Kit.inside(rect(i), x, y)) {
				return i;
			}
		}
		return -1;
	}

	/** „Ändern“ oder „Fertig“ angeklickt? */
	public boolean clickedEdit(double x, double y) {
		if (!WornSlots.hitAction(x, y)) {
			return false;
		}
		if (editing) {
			editing = false;
		} else {
			edit();
		}
		return true;
	}

	/** Belegen anfangen, beim ersten leeren Platz, sonst beim ersten. */
	public void edit() {
		editing = true;
		next = Math.max(0, EmoteWheel.slots().indexOf(null));
	}

	/** Beim Ändern einen Platz auswählen. */
	public void select(int slot) {
		next = slot;
	}

	/** Beim Ändern: das Emote auf den gewählten Platz legen, danach ist der nächste dran. */
	public void assign(Emote emote) {
		EmoteWheel.set(next, emote);
		next = (next + 1) % EmoteWheel.SLOTS;
	}

	/** Die Leiste oben kurz aufleuchten lassen: Das ist gesperrt. */
	public void blink() {
		blinkUntil = System.currentTimeMillis() + BLINK_MS;
	}

	// ------------------------------------------------------------------ Ziehen

	public void press(@Nullable Emote emote, int from, double x, double y) {
		dragged = emote;
		draggedFrom = from;
		moved = false;
		pressX = x;
		pressY = y;
	}

	public void drag(double x, double y) {
		moved |= dragged != null && Math.hypot(x - pressX, y - pressY) > 4;
	}

	/** Worauf die Maus gedrückt hat. */
	public @Nullable Emote pressed() {
		return dragged;
	}

	/** Platz, auf den die Maus gedrückt hat, oder -1. */
	public int pressedFrom() {
		return draggedFrom;
	}

	/** Wird gerade etwas gezogen (nicht nur gedrückt)? */
	public boolean dragging() {
		return moved && dragged != null;
	}

	/** Loslassen; {@code true}, wenn etwas gezogen wurde – dann war es kein Klick. */
	public boolean release(double x, double y) {
		boolean was = dragging();
		int slot = hit(x, y);
		if (was && slot >= 0 && slot != draggedFrom && Rewards.has(dragged.reward())) {
			if (draggedFrom >= 0) {
				EmoteWheel.swap(draggedFrom, slot);
			} else {
				EmoteWheel.set(slot, dragged);
			}
		}
		dragged = null;
		moved = false;
		return was;
	}

	/** Was die Maus zieht, am Mauszeiger – zuletzt zeichnen. */
	public void drawDragged(GuiGraphics g, int mx, int my) {
		if (dragging()) {
			Picture picture = FigureIcons.emote(dragged);
			if (picture != null) {
				picture.contain(g, mx - 17, my - 26, 34, 24, false, 0xE0FFFFFF);
			}
		}
	}

	// ------------------------------------------------------------------ Zeichnen

	/** @param keys zeigt „1 bis 8“ neben der Überschrift (nur, wo die Tasten gelten) */
	public void draw(GuiGraphics g, Font font, @Nullable Emote shown, boolean keys, int mx, int my) {
		WornSlots.head(g, font, I18n.get("salami.emotes.quick"), I18n.get(editing ? "salami.cosmetics.wheel.done" : "salami.cosmetics.wheel.edit"), mx, my);
		if (keys) {
			float x = 10 + Archivo.width(font, Archivo.Face.BOLD, I18n.get("salami.emotes.quick"), 6.6F) + 5;
			Kit.key(g, font, I18n.get("salami.emotes.quick_keys"), x, 213, Kit.ON_RED, Kit.ON_RED);
		}
		List<@Nullable Emote> slots = EmoteWheel.slots();
		for (int i = 0; i < EmoteWheel.SLOTS; i++) {
			int[] r = rect(i);
			Emote emote = slots.get(i);
			boolean hover = Kit.inside(r, mx, my);
			boolean marked = dragging() ? hover : editing ? i == next : emote != null && emote == shown;
			Kit.box(g, r, Schnitt.R_FIELD, marked || hover ? Kit.RED_DEEP_HI : Kit.RED_DEEP);
			if (emote == null) {
				Kit.icon(g, "menu_plus", r[0] + 10, r[1] + 15, 8, Kit.ON_RED);
			} else {
				Picture picture = FigureIcons.emote(emote);
				if (picture != null) {
					g.enableScissor(r[0] + 1, r[1] + 7, r[2] - 1, r[3] - 1);
					picture.contain(g, r[0] + 3, r[1] + 8, 23, 24, false, Rewards.has(emote.reward()) ? 0xFFFFFFFF : 0x90FFFFFF);
					g.disableScissor();
				}
			}
			Kit.text(g, font, Archivo.Face.BOLD, String.valueOf(i + 1), r[0] + 3, r[1] + 2, 5.9F, 8, Schnitt.CREAM);
			if (marked) {
				Kit.outline(g, r, Schnitt.R_FIELD, Schnitt.CREAM);
			}
		}
	}

	/** Leiste über der Figur: Name des Emotes und auf welcher Taste es liegt. */
	public void drawBar(GuiGraphics g, Font font, @Nullable Emote shown) {
		boolean locked = shown != null && !Rewards.has(shown.reward());
		boolean blink = System.currentTimeMillis() < blinkUntil;
		Kit.box(g, BAR, Schnitt.R_FIELD, blink ? Kit.WORN : Kit.RED_DEEP);
		String title = editing ? I18n.get("salami.emotes.editing", next + 1) : shown == null ? I18n.get("salami.cosmetics.tab.emotes") : shown.displayName();
		String line;
		if (editing) {
			line = I18n.get("salami.emotes.editing_hint");
		} else if (shown == null) {
			line = I18n.get("salami.emotes.choose");
		} else if (locked) {
			Unlock unlock = Unlock.of(shown.reward());
			line = unlock.bundle().isEmpty() ? unlock.brief() : unlock.bundle() + " · " + unlock.brief();
		} else {
			int slot = EmoteWheel.slotOf(shown);
			line = slot < 0 ? I18n.get("salami.emotes.no_key") : I18n.get("salami.emotes.on_key", slot + 1);
		}
		boolean symbol = !editing && shown != null;
		Kit.shrinking(g, font, Archivo.Face.WIDE, title, 17, 38.3F, 8, 6, symbol ? 101 : 115, Schnitt.CREAM);
		Kit.text(g, font, Archivo.Face.TEXT, line, 17, 49.2F, 5.7F, symbol ? 101 : 115, Kit.ON_RED);
		if (symbol) {
			Kit.icon(g, locked ? "menu_lock" : "menu_play", 122, 42, 8, Schnitt.CREAM);
		}
	}
}
