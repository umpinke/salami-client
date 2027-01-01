package dev.salamiclient.util;

import net.minecraft.client.Minecraft;
//? if <26.3
import org.lwjgl.glfw.GLFW;

/**
 * Zurück im Spiel, Mauszeiger weg: Wechselt man im Vollbild auf einen anderen Bildschirm, öffnet
 * Minecraft das Pausenmenü und will den Zeiger freigeben. Ohne Fokus wirkt das unter Windows nur halb –
 * GLFW hat ihn beim Verlassen ausgeblendet, und er steht noch auf dem anderen Bildschirm. Ist das Fenster
 * wieder vorn und ein Menü offen, holen wir ihn deshalb herein und blenden ihn neu ein.
 * Ab 26.3 (SDL) stimmt das von selbst.
 */
public final class CursorReturn {
	private static boolean wasActive = true;

	private CursorReturn() {
	}

	/** Jeden Tick; @return ob der Zeiger gerade zurückgeholt wurde. */
	public static boolean tick(Minecraft mc) {
		return tick(mc, mc.isWindowActive());
	}

	/** Für Tests mit vorgegebenem Fokus. */
	public static boolean tick(Minecraft mc, boolean active) {
		boolean returned = active && !wasActive;
		wasActive = active;
		//? if <26.3 {
		if (returned && mc.screen != null && !mc.mouseHandler.isMouseGrabbed()) {
			restore(mc.getWindow().handle());
			return true;
		}
		//?}
		return false;
	}

	//? if <26.3 {
	private static void restore(long window) {
		double[] x = new double[1];
		double[] y = new double[1];
		int[] width = new int[1];
		int[] height = new int[1];
		GLFW.glfwGetCursorPos(window, x, y);
		GLFW.glfwGetWindowSize(window, width, height);
		// Wer mit einem Klick zurückkommt, hat den Zeiger schon im Fenster – dann bleibt er, wo er ist
		if (x[0] < 0 || y[0] < 0 || x[0] >= width[0] || y[0] >= height[0]) {
			GLFW.glfwSetCursorPos(window, width[0] / 2.0, height[0] / 2.0);
		}
		// GLFW überspringt einen Modus, der schon gesetzt ist: einmal umschalten, damit er wirklich gilt
		GLFW.glfwSetInputMode(window, GLFW.GLFW_CURSOR, GLFW.GLFW_CURSOR_HIDDEN);
		GLFW.glfwSetInputMode(window, GLFW.GLFW_CURSOR, GLFW.GLFW_CURSOR_NORMAL);
	}
	//?}
}
