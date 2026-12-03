package dev.salamiclient.gui.skin.clean;

/**
 * Farben und Formen eines „cleanen“ Looks (Klar, Regal, Panorama, Klassik) – passend zum gleichnamigen
 * Look im Launcher. Alle Farben ARGB.
 *
 * @param veilTop     Schleier über der Welt oben
 * @param veilBottom  Schleier unten (dichter: dort liegen Hotbar und Chat)
 * @param window      Hauptfenster
 * @param side        Seitenleiste, Panel-Kopf
 * @param card        Kasten, Karte im Fenster
 * @param cardHover   Karte unter der Maus
 * @param raised      Knöpfe, Schalter aus, Symbolfelder
 * @param input       Eingabefeld
 * @param text        Schrift
 * @param dim         Nebenschrift
 * @param line        feine Linien, Ränder
 * @param accent      Akzent (Hauptaktion, an)
 * @param accentHover Akzent unter der Maus
 * @param onAccent    Schrift auf dem Akzent
 * @param accent2     zweite Verlaufsfarbe des Akzents (Klassik), sonst wie {@code accent}
 * @param warning     Warnung
 * @param radius      Eckenradius von Fenstern und Karten
 * @param controlRadius Eckenradius von Knöpfen und Feldern
 * @param tabs        Stil der Reiter
 * @param menu        Aufbau des Startmenüs
 */
public record Palette(
	int veilTop, int veilBottom,
	int window, int side, int card, int cardHover, int raised, int input,
	int text, int dim, int line,
	int accent, int accentHover, int onAccent, int accent2, int warning,
	int radius, int controlRadius, TabStyle tabs, MenuLayout menu
) {
	/** Wie der gewählte Reiter aussieht. */
	public enum TabStyle {
		/** helle Fläche mit Akzentstrich (Klar) */
		FILL,
		/** Pille im Akzent-Schleier (Regal) */
		PILL,
		/** nur Schrift mit Akzentlinie darunter bzw. daneben (Panorama, Klassik) */
		UNDERLINE
	}

	/** Aufbau des Startmenüs. */
	public enum MenuLayout {
		/** Kopf links, große Mods-Karte, darunter 3 × 2 Kacheln (Klar) */
		GRID,
		/** Kopf, Einträge als Liste mit runden Symbolfeldern (Regal) */
		LIST,
		/** großer Titel mittig, breiter Mods-Knopf, darunter eine Reihe Kacheln (Panorama, Klassik) */
		HERO
	}

	private static final int RED = 0xFFD2453F;
	private static final int RED_HI = 0xFFE25A53;

	public static final Palette KLAR = new Palette(
		0xB8120E0C, 0xE0120E0C,
		0xF21D1916, 0xF2171310, 0xFF26201C, 0xFF2E2722, 0xFF372F29, 0xFF14100E,
		0xFFF6EEE6, 0xFFA89C92, 0x1FF6EEE6,
		RED, RED_HI, 0xFFFFFFFF, RED, 0xFFF0A060,
		6, 4, TabStyle.FILL, MenuLayout.GRID);

	public static final Palette REGAL = new Palette(
		0xB0101114, 0xE0101114,
		0xF216181C, 0xF21D1F23, 0xFF26282D, 0xFF2E3036, 0xFF34363C, 0xFF101114,
		0xFFFFFFFF, 0xFFB0BAC5, 0x1FC1BED1,
		RED, RED_HI, 0xFFFFFFFF, RED, 0xFFF0A060,
		6, 6, TabStyle.PILL, MenuLayout.LIST);

	public static final Palette PANORAMA = new Palette(
		0x900A0B0F, 0xE00A0B0F,
		0xF00E1015, 0xF20A0B0F, 0xFF15181D, 0xFF1D2027, 0xFF272B33, 0xFF0A0B0F,
		0xFFFFFFFF, 0xFFA9B0BC, 0x14FFFFFF,
		RED, RED_HI, 0xFFFFFFFF, RED, 0xFFF0A060,
		4, 3, TabStyle.UNDERLINE, MenuLayout.HERO);

	public static final Palette KLASSIK = new Palette(
		0xA8160F2B, 0xE0160F2B,
		0xF21C1433, 0xF2160F2B, 0xFF251B42, 0xFF2F2452, 0xFF3A2E63, 0xFF150F27,
		0xFFFFFFFF, 0xFFC6BCE4, 0x24C4B0FF,
		RED, RED_HI, 0xFFFFFFFF, 0xFF7A4FD8, 0xFFF0A060,
		5, 4, TabStyle.UNDERLINE, MenuLayout.HERO);
}
