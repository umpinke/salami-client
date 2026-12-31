package dev.salamiclient.gui.wardrobe;

import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.List;

/**
 * Das rollende Raster rechts: Regale mit Überschrift, darin Karten in festen Spalten. Beginnt ein Regal noch in der ersten
 * Reihe, läuft es dort weiter; jedes spätere fängt eine neue Reihe an. Rechnet nur – zeichnen tut der Bildschirm.
 *
 * @param <T> was auf den Karten steht
 */
public final class CardGrid<T> {
	/** So lange braucht das Rollen etwa für den größten Teil des Wegs. */
	private static final float GLIDE_MS = 120F / 3.5F;
	private static final int MIN_THUMB = 20;
	private static final int LABEL = 10;

	/** Ein Regal; {@code count} erscheint hinter dem Namen (-1: nicht), ohne Namen gibt es keine Überschrift. */
	public record Shelf<T>(@Nullable String name, int count, List<T> items) {}

	/** Eine Karte im Inhalt ({@code y} ab dessen Oberkante, ungerollt). */
	public record Cell<T>(T item, int x, int y, int w, int h) {}

	public record Label(String name, int count, int x, int y) {}

	/** Maße eines Bereichs. */
	public record Measure(int columns, int cardW, int cardH, int stepX, int stepY) {}

	private int x;
	private int y;
	private int w;
	private int h;
	private int step = 1;
	private int contentH;
	private List<Cell<T>> cells = List.of();
	private List<Label> labels = List.of();
	private float scroll;
	private float target;
	private boolean gripped;
	private float grip;

	/** Sichtbarer Ausschnitt im Fenster. */
	public void view(int left, int top, int width, int height) {
		x = left;
		y = top;
		w = width;
		h = height;
	}

	public void fill(Measure m, List<Shelf<T>> shelves) {
		List<Cell<T>> next = new ArrayList<>();
		List<Label> names = new ArrayList<>();
		int column = 0;
		int top = 0;
		int row = 0;
		int cardsTop = -1;
		for (Shelf<T> shelf : shelves) {
			if (shelf.items().isEmpty()) {
				continue;
			}
			boolean titled = shelf.name() != null;
			if (row > 0 && column > 0 && titled) {
				top += m.stepY();
				column = 0;
				row++;
				cardsTop = -1;
			}
			if (titled && cardsTop < 0) {
				top += row > 0 ? 1 : 0;
				cardsTop = top + LABEL;
				names.add(new Label(shelf.name(), shelf.count(), column * m.stepX(), top));
				top = cardsTop;
			} else if (titled) {
				names.add(new Label(shelf.name(), shelf.count(), column * m.stepX(), top - LABEL));
			}
			for (T item : shelf.items()) {
				if (column == m.columns()) {
					column = 0;
					row++;
					top += m.stepY();
				}
				next.add(new Cell<>(item, column * m.stepX(), top, m.cardW(), m.cardH()));
				column++;
			}
			if (column == m.columns()) {
				column = 0;
				row++;
				top += m.stepY();
				cardsTop = -1;
			}
		}
		cells = next;
		labels = names;
		step = m.stepY();
		contentH = next.isEmpty() ? 0 : next.getLast().y() + m.cardH();
		scrollTo(target);
		scroll = Math.max(0, Math.min(scroll, max()));
	}

	public List<Cell<T>> cells() {
		return cells;
	}

	public List<Label> labels() {
		return labels;
	}

	/** Rechteck der Karte im Fenster, mit dem Stand des Rollens. */
	public int[] rect(Cell<T> cell) {
		int top = y + cell.y() - Math.round(scroll);
		return new int[] {x + cell.x(), top, x + cell.x() + cell.w(), top + cell.h()};
	}

	/** Ist etwas von dem Rechteck zu sehen? */
	public boolean visible(int[] r) {
		return r[3] > y && r[1] < y + h;
	}

	public int[] view() {
		return new int[] {x, y, x + w, y + h};
	}

	public int labelY(Label label) {
		return y + label.y() - Math.round(scroll);
	}

	public int labelX(Label label) {
		return x + label.x();
	}

	public @Nullable Cell<T> at(double px, double py) {
		if (px < x || px >= x + w || py < y || py >= y + h) {
			return null;
		}
		for (Cell<T> cell : cells) {
			if (Kit.inside(rect(cell), px, py)) {
				return cell;
			}
		}
		return null;
	}

	// ------------------------------------------------------------------ Rollen

	private float max() {
		return Math.max(0, contentH - h);
	}

	public float scroll() {
		return target;
	}

	/** Ohne Gleiten dorthin. */
	public void jump(float to) {
		scrollTo(to);
		scroll = target;
	}

	public void scrollTo(float to) {
		target = Math.max(0, Math.min(to, max()));
	}

	/** Eine Raste des Mausrads ist eine Kartenreihe. */
	public void wheel(double notches) {
		scrollTo(target - (float) notches * step);
	}

	/** Bringt die Karte ganz ins Bild, samt Regalschild darüber. */
	public void reveal(Cell<T> cell) {
		if (cell.y() - LABEL - 1 < target) {
			scrollTo(cell.y() - LABEL - 1 <= 1 ? 0 : cell.y() - LABEL - 1);
		} else if (cell.y() + cell.h() > target + h) {
			scrollTo(cell.y() + cell.h() - h);
		}
	}

	public void frame(float delta, boolean glide) {
		if (!glide || gripped || Math.abs(target - scroll) < 0.4F) {
			scroll = target;
		} else {
			scroll += (target - scroll) * (1F - (float) Math.exp(-delta / GLIDE_MS));
		}
	}

	/** Gleitet das Raster noch? Dann probiert die Figur nichts an. */
	public boolean moving() {
		return Math.abs(target - scroll) > 1F || gripped;
	}

	/** Oberkante und Länge des Griffs; {@code null}, wenn alles passt. */
	public int @Nullable [] thumb() {
		if (max() <= 0) {
			return null;
		}
		int length = Math.max(MIN_THUMB, Math.round(h * h / (float) contentH));
		return new int[] {y + Math.round((h - length) * scroll / max()), length};
	}

	public int[] track() {
		return new int[] {x + w + 4, y, 2, h};
	}

	private boolean onTrack(double px, double py) {
		return thumb() != null && px >= x + w + 2 && px < x + w + 8 && py >= y && py < y + h;
	}

	public boolean hoverTrack(double px, double py) {
		return gripped || onTrack(px, py);
	}

	public boolean grip(double px, double py) {
		if (!onTrack(px, py)) {
			return false;
		}
		int[] thumb = thumb();
		grip = py >= thumb[0] && py < thumb[0] + thumb[1] ? (float) py - thumb[0] : thumb[1] / 2F;
		gripped = true;
		drag(py);
		return true;
	}

	public boolean drag(double py) {
		if (!gripped) {
			return false;
		}
		int[] thumb = thumb();
		if (thumb != null) {
			scrollTo(((float) py - grip - y) / (h - thumb[1]) * max());
			scroll = target;
		}
		return true;
	}

	public void release() {
		gripped = false;
	}
}
