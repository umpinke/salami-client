package dev.salamiclient.friends;

import org.jetbrains.annotations.Nullable;

import java.util.HashMap;
import java.util.Map;

/**
 * Kleiner Puffer zwischen Netz und Lautsprecher: sortiert Pakete nach Sequenznummer (uint16, läuft
 * über), gleicht ungleichmäßige Ankunft aus und meldet Lücken, damit der Decoder sie überbrücken
 * kann. Alle Methoden sind synchronisiert (Netz-Thread schreibt, Ton-Thread liest).
 */
public final class CallJitterBuffer {
	public enum Kind {
		/** Paket da: {@link Result#opus()} abspielen. */
		PACKET,
		/** Paket fehlt, spätere sind da: Lücke überbrücken. */
		LOST,
		/** Nichts da (Stille, Stummschaltung oder noch am Sammeln). */
		EMPTY
	}

	public record Result(Kind kind, byte @Nullable [] opus) {
		static final Result LOST = new Result(Kind.LOST, null);
		static final Result EMPTY = new Result(Kind.EMPTY, null);
	}

	private final int target;
	private final int max;
	private final Map<Integer, byte[]> packets = new HashMap<>();
	private boolean playing;
	private int next;
	private long lost;
	private long late;

	/**
	 * @param target so viele Pakete sammeln, bevor die Wiedergabe (wieder) beginnt
	 * @param max    mehr Pakete liegen nie im Puffer – die ältesten fallen weg (hält die Verzögerung klein)
	 */
	public CallJitterBuffer(int target, int max) {
		this.target = Math.max(1, target);
		this.max = Math.max(this.target + 1, max);
	}

	/** Abstand a − b im Ring der Sequenznummern (−32768…32767). */
	static int distance(int a, int b) {
		return (short) (a - b);
	}

	public synchronized void push(int sequence, byte[] opus) {
		int seq = sequence & 0xFFFF;
		if (playing) {
			int ahead = distance(seq, next);
			if (ahead < 0) {
				if (ahead < -200) {
					// weit zurück: die Gegenseite hat neu angefangen
					reset();
				} else {
					late++;
					return;
				}
			} else if (ahead > 500) {
				reset();
			}
		}
		packets.put(seq, opus);
		while (packets.size() > max) {
			dropOldest();
		}
	}

	/** Nächstes Paket für die folgenden 20 ms. */
	public synchronized Result pop() {
		if (!playing) {
			if (packets.size() < target) {
				return Result.EMPTY;
			}
			next = oldest();
			playing = true;
		}
		byte[] packet = packets.remove(next);
		if (packet != null) {
			next = (next + 1) & 0xFFFF;
			return new Result(Kind.PACKET, packet);
		}
		if (packets.isEmpty()) {
			// Sprechpause oder Aussetzer: neu sammeln
			playing = false;
			return Result.EMPTY;
		}
		next = (next + 1) & 0xFFFF;
		lost++;
		return Result.LOST;
	}

	public synchronized void reset() {
		packets.clear();
		playing = false;
	}

	public synchronized int size() {
		return packets.size();
	}

	/** Überbrückte Lücken seit Beginn. */
	public synchronized long lost() {
		return lost;
	}

	/** Zu spät gekommene, verworfene Pakete. */
	public synchronized long late() {
		return late;
	}

	private int oldest() {
		Integer first = null;
		for (Integer seq : packets.keySet()) {
			if (first == null || distance(seq, first) < 0) {
				first = seq;
			}
		}
		return first == null ? next : first;
	}

	private void dropOldest() {
		int first = oldest();
		packets.remove(first);
		if (playing && distance(first, next) >= 0) {
			next = (first + 1) & 0xFFFF;
		}
	}
}
