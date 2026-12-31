package dev.salamiclient.emotes;

import dev.salamiclient.capes.Rewards;
import dev.salamiclient.gui.Favorites;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.List;

/**
 * Die Schnellwahl: welches Emote auf den Tasten 1 bis 8 liegt. Steht als Liste von IDs in der Config; ein leerer Text ist
 * ein leerer Platz. Wer nichts gewählt hat, bekommt die ersten acht, die er abspielen darf.
 */
public final class EmoteWheel {
	/** Plätze der Schnellwahl. */
	public static final int SLOTS = 8;
	private static final String KEY = "emoteWheel";

	private EmoteWheel() {}

	/** IDs der acht Plätze, leer = nichts. Auch solche, die der Katalog (noch) nicht kennt: sie bleiben beim Ändern liegen. */
	private static List<String> ids() {
		List<String> ids = new ArrayList<>(Favorites.list(KEY));
		if (ids.isEmpty()) {
			EmoteCatalog.all().stream().filter(emote -> Rewards.has(emote.reward())).limit(SLOTS).map(Emote::id).forEach(ids::add);
		}
		while (ids.size() < SLOTS) {
			ids.add("");
		}
		return ids.subList(0, SLOTS);
	}

	/** Die acht Plätze; {@code null} = leer. */
	public static List<@Nullable Emote> slots() {
		List<@Nullable Emote> slots = new ArrayList<>();
		for (String id : ids()) {
			slots.add(EmoteCatalog.get(id));
		}
		return slots;
	}

	/** Platz (0 bis 7) des Emotes oder -1. */
	public static int slotOf(Emote emote) {
		return slots().indexOf(emote);
	}

	/** Emote auf einen Platz legen; lag es schon woanders, tauschen die beiden. {@code null} leert den Platz. */
	public static void set(int slot, @Nullable Emote emote) {
		List<String> ids = new ArrayList<>(ids());
		String id = emote == null ? "" : emote.id();
		int before = emote == null ? -1 : ids.indexOf(id);
		if (before >= 0) {
			ids.set(before, ids.get(slot));
		}
		ids.set(slot, id);
		Favorites.set(KEY, ids);
	}

	/** Zwei Plätze tauschen. */
	public static void swap(int a, int b) {
		List<String> ids = new ArrayList<>(ids());
		String moved = ids.get(a);
		ids.set(a, ids.get(b));
		ids.set(b, moved);
		Favorites.set(KEY, ids);
	}

	/** Alle Emotes für das Menü: in der Reihenfolge des Katalogs, was man noch nicht verdient hat am Ende. */
	public static List<Emote> all() {
		List<Emote> all = new ArrayList<>();
		for (boolean open : new boolean[] {true, false}) {
			for (Emote emote : EmoteCatalog.all()) {
				if (Rewards.has(emote.reward()) == open) {
					all.add(emote);
				}
			}
		}
		return all;
	}
}
