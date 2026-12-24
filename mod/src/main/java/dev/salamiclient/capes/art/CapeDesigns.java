package dev.salamiclient.capes.art;

import java.util.List;
import java.util.Set;

/** Alle gemalten Capes, in der Reihenfolge der Galerie. */
public final class CapeDesigns {
	private static final List<CapeDesign> ALL = List.of(
		new NeonCape(),
		new PrismCape());
	/** Capes, die es nicht mehr gibt; ältere Clients und gespeicherte Auswahlen nennen sie noch. */
	private static final Set<String> RETIRED = Set.of(
		"salami", "pepperoni", "board", "aurora", "magma", "galaxy", "sakura", "storm", "dragon", "winter");
	/** Vorgabe und Ersatz für entfernte Capes. */
	public static final String DEFAULT = "neon";

	private CapeDesigns() {}

	public static List<CapeDesign> all() {
		return ALL;
	}

	/** Heutiger Name des mitgelieferten Capes: für entfernte Capes {@link #DEFAULT}, sonst unverändert. */
	public static String current(String name) {
		return RETIRED.contains(name) ? DEFAULT : name;
	}

	/** Wie {@link #current} für eine Auswahl im Format {@code builtin:<name>}; alles andere bleibt gleich. */
	public static String currentSelection(String selection) {
		String prefix = "builtin:";
		return selection != null && selection.startsWith(prefix) ? prefix + current(selection.substring(prefix.length())) : selection;
	}

	/** Motiv mit diesem Namen ({@code "neon"} …) oder {@code null}. */
	public static CapeDesign byName(String name) {
		for (CapeDesign design : ALL) {
			if (design.name.equals(name)) {
				return design;
			}
		}
		return null;
	}
}
