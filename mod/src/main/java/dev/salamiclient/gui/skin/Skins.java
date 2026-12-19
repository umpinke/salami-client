package dev.salamiclient.gui.skin;

import dev.salamiclient.SalamiClient;

import java.util.List;
import java.util.Map;

/**
 * Welcher {@link Skin} gilt. Standard ist „Anschnitt“ (wie Launcher und App); der Spieler kann unter
 * Configs → „Design des Menüs“ einen anderen wählen ({@code LookChoiceScreen}, {@link #use}). Den Look aus
 * {@code -Dsalami.look} (ältere Launcher) liest die Mod nicht mehr – der Launcher hat nur noch „Anschnitt“.
 * Die Gametests setzen den Look über {@code -PsalamiLook=…} ({@code -Dsalami.testlook}).
 *
 * <p>Jeder Look liegt in seinem eigenen Paket ({@code gui.skin.anschnitt.AnschnittSkin} usw.) und wird hier
 * nur über den Klassennamen aus {@link #CLASSES} geladen – ein neuer Look braucht dort einen Eintrag.
 */
public final class Skins {
	public static final String DEFAULT = "anschnitt";

	/** Die Looks, die die Auswahl im Spiel anbietet (wie im Launcher), in dieser Reihenfolge. */
	public static final List<String> CHOOSABLE = List.of("anschnitt", "klar", "regal", "panorama", "klassik");

	private static final Map<String, String> CLASSES = Map.of(
		"anschnitt", "dev.salamiclient.gui.skin.anschnitt.AnschnittSkin",
		"klar", "dev.salamiclient.gui.skin.klar.KlarSkin",
		"regal", "dev.salamiclient.gui.skin.regal.RegalSkin",
		"panorama", "dev.salamiclient.gui.skin.panorama.PanoramaSkin",
		"klassik", "dev.salamiclient.gui.skin.klassik.KlassikSkin",
		"theke", "dev.salamiclient.gui.skin.theke.ThekeSkin",
		"werkbank", "dev.salamiclient.gui.skin.werkbank.WerkbankSkin",
		"salumeria", "dev.salamiclient.gui.skin.salumeria.SalumeriaSkin"
	);

	private static Skin current;

	private Skins() {}

	/** Der Look dieser Sitzung. */
	public static Skin current() {
		if (current == null) {
			current = create(System.getProperty("salami.testlook", DEFAULT));
		}
		return current;
	}

	/** Look wechseln (Gametests). */
	public static void use(String id) {
		current = create(id);
	}

	private static Skin create(String id) {
		Skin skin = instantiate(CLASSES.get(id));
		if (skin == null && !DEFAULT.equals(id)) {
			SalamiClient.LOG.warn("Look '{}' unbekannt oder nicht verfügbar – nehme '{}'", id, DEFAULT);
			skin = instantiate(CLASSES.get(DEFAULT));
		}
		if (skin == null) {
			throw new IllegalStateException("Salami-Look '" + DEFAULT + "' fehlt");
		}
		return skin;
	}

	private static Skin instantiate(String className) {
		if (className == null) {
			return null;
		}
		try {
			return (Skin) Class.forName(className).getDeclaredConstructor().newInstance();
		} catch (ReflectiveOperationException | ClassCastException e) {
			return null;
		}
	}

	/** Ein Look nur zum Anzeigen (Vorschau in der Auswahl), ohne ihn zu wählen; {@code null}, wenn es ihn nicht gibt. */
	public static Skin preview(String id) {
		return instantiate(CLASSES.get(id));
	}

	/** Gibt es diesen Look? */
	public static boolean exists(String id) {
		return CLASSES.containsKey(id);
	}
}
