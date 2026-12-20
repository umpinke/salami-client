package dev.salamiclient.util;

/** Von {@code WindowMixin} implementiert (bis 26.2): den Vollbild-Modus sofort neu anwenden. */
public interface BorderlessWindow {
	/** Läuft das Spiel im Vollbild, wechselt es jetzt zwischen echtem Vollbild und randlosem Fenster. */
	void salami$reapplyFullscreen();
}
