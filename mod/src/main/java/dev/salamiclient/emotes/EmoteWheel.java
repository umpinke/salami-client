package dev.salamiclient.emotes;

import dev.salamiclient.capes.Rewards;
import dev.salamiclient.gui.Favorites;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.List;

/**
 * Welche Emotes im Rad liegen: auf der ersten Seite die selbst gewählten (Cosmetics → Emotes → Bearbeiten), danach alle
 * übrigen. Wer nichts gewählt hat, blättert wie früher durch den ganzen Katalog.
 */
public final class EmoteWheel {
	/** Felder je Seite. */
	public static final int SLOTS = 8;
	private static final String KEY = "emoteWheel";

	private EmoteWheel() {}

	private static List<Emote> chosen() {
		return Favorites.list(KEY).stream().map(EmoteCatalog::get).filter(emote -> emote != null).limit(SLOTS).toList();
	}

	/** Alle Felder der Reihe nach; {@code null} = leeres Feld auf der ersten Seite. */
	public static List<@Nullable Emote> order() {
		List<Emote> chosen = chosen();
		List<@Nullable Emote> all = new ArrayList<>(chosen);
		while (!chosen.isEmpty() && all.size() < SLOTS) {
			all.add(null);
		}
		// was man noch nicht verdient hat, steht ganz hinten
		for (boolean open : new boolean[] {true, false}) {
			for (Emote emote : EmoteCatalog.all()) {
				if (Rewards.has(emote.reward()) == open && !chosen.contains(emote)) {
					all.add(emote);
				}
			}
		}
		return all;
	}

	/** Die Felder der ersten Seite (höchstens {@link #SLOTS}). */
	public static List<@Nullable Emote> firstPage() {
		List<@Nullable Emote> all = order();
		return all.subList(0, Math.min(SLOTS, all.size()));
	}

	/** Emote ins Rad legen oder herausnehmen; {@code false}, wenn kein Feld mehr frei ist. */
	public static boolean toggle(Emote emote) {
		List<String> ids = new ArrayList<>();
		for (Emote now : firstPage()) {
			if (now != null) {
				ids.add(now.id());
			}
		}
		if (!ids.remove(emote.id())) {
			if (ids.size() >= SLOTS) {
				return false;
			}
			ids.add(emote.id());
		}
		Favorites.set(KEY, ids);
		return true;
	}
}
