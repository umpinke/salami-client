package dev.salamiclient.util;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Iterator;

/**
 * Merkt sich die letzten Chat-Nachrichten und erkennt Wiederholungen („Nachricht (x3)“). Kennt nur
 * Texte und Zähler; das Entfernen der alten Zeile aus dem Chat macht {@code ChatComponentMixin} über
 * die Marke {@code T}, die es zu jeder Nachricht mitgibt (die angezeigte Komponente).
 *
 * @param <T> Marke der angezeigten Zeile
 */
public final class ChatStacker<T> {
	/** Mehr als das merkt sich der Stapler nie (obere Grenze von „innerhalb der letzten N Nachrichten“). */
	public static final int MAX_WINDOW = 20;

	/** Ergebnis für eine neue Nachricht: wie oft sie jetzt da war und welche alte Zeile dafür verschwindet. */
	public record Result<T>(int count, T replaced) {}

	private static final class Entry<T> {
		final String key;
		final long time;
		int count;
		T handle;

		Entry(String key, long time, int count) {
			this.key = key;
			this.time = time;
			this.count = count;
		}
	}

	/** Neueste zuerst. */
	private final Deque<Entry<T>> recent = new ArrayDeque<>();
	private Entry<T> last;

	/**
	 * Meldet eine neue Nachricht.
	 *
	 * @param text       Klartext ohne Uhrzeit
	 * @param window     so viele der letzten Nachrichten werden verglichen (1 = nur die direkt davor)
	 * @param maxAgeMs   älter als das zählt nicht mehr als Wiederholung (0 = egal)
	 * @param now        Zeit in Millisekunden
	 */
	public Result<T> add(String text, int window, long maxAgeMs, long now) {
		int limit = Math.clamp(window, 1, MAX_WINDOW);
		String key = stackable(text) ? text : null;
		Entry<T> match = null;
		if (key != null) {
			int seen = 0;
			for (Iterator<Entry<T>> it = recent.iterator(); it.hasNext() && seen < limit; seen++) {
				Entry<T> entry = it.next();
				if (key.equals(entry.key) && (maxAgeMs <= 0 || now - entry.time <= maxAgeMs)) {
					match = entry;
					it.remove();
					break;
				}
			}
		}
		Entry<T> entry = new Entry<>(key, now, match == null ? 1 : match.count + 1);
		recent.addFirst(entry);
		while (recent.size() > MAX_WINDOW) {
			recent.removeLast();
		}
		last = entry;
		return new Result<>(entry.count, match == null ? null : match.handle);
	}

	/** Die Marke der zuletzt gemeldeten Nachricht (die Zeile, die der Chat dafür anzeigt). */
	public void bind(T handle) {
		if (last != null) {
			last.handle = handle;
		}
	}

	public void clear() {
		recent.clear();
		last = null;
	}

	/**
	 * Leere Zeilen und Trennlinien (nur Striche, Gleichheitszeichen, Sterne, Leerzeichen …) werden nie
	 * gestapelt – sonst zerfallen die Kästen, die Server damit in den Chat malen.
	 */
	public static boolean stackable(String text) {
		if (text == null) {
			return false;
		}
		for (int i = 0; i < text.length(); i++) {
			if (Character.isLetterOrDigit(text.charAt(i))) {
				return true;
			}
		}
		return false;
	}
}
