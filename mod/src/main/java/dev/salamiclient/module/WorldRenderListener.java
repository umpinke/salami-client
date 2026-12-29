package dev.salamiclient.module;

import dev.salamiclient.render.WorldContext;

/** Für Module, die in die 3D-Welt zeichnen. Linien und Boxen kommen am Ende des Haupt-Renderdurchgangs. */
public interface WorldRenderListener {
	void renderWorld(WorldContext context);

	/**
	 * Feste Figuren (Buddys, Mini Mes, Requisiten) werden zusammen mit Minecrafts Wesen gezeichnet: Shader (Iris)
	 * rechnen danach Licht und Schatten aus, und was erst am Ende dazukommt, bliebe davon unberührt.
	 */
	default boolean solid() {
		return false;
	}
}
