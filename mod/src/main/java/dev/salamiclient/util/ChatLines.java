package dev.salamiclient.util;

import java.util.List;

/**
 * Von {@code ChatComponentMixin} an Minecrafts Chat gehängt: der Klartext der Nachrichten, die gerade im
 * Chat stehen (neueste zuerst) – für Tests des Stapelns und des Wortfilters.
 */
public interface ChatLines {
	List<String> salami$messages();

	/** Angezeigte Zeilen: wie viele, und wie viele davon eine Nachricht abschließen (je Nachricht genau eine). */
	int[] salami$lineCounts();
}
