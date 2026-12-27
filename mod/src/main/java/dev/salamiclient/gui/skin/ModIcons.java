package dev.salamiclient.gui.skin;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.resources.Identifier;

import java.util.HashMap;
import java.util.Map;

/**
 * Symbole der Mod-Kacheln: weiße Bilder {@code textures/gui/mods/<Modul-ID>.png}, hier eingefärbt. Sie kommen aus
 * {@code scripts/render_mod_icons.py}; ohne eigenes Bild (mitgelieferte Mods) erscheint das Puzzleteil.
 */
public final class ModIcons {
	private static final int TEXTURE = 64;
	private static final Identifier DEFAULT = texture("default");
	private static final Map<String, Identifier> known = new HashMap<>();

	private ModIcons() {}

	private static Identifier texture(String name) {
		return Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "textures/gui/mods/" + name + ".png");
	}

	private static Identifier find(String id) {
		if (id == null || !id.matches("[a-z0-9_]+")) {
			return DEFAULT;
		}
		Identifier texture = texture(id);
		return Minecraft.getInstance().getResourceManager().getResource(texture).isPresent() ? texture : DEFAULT;
	}

	/** Symbol {@code id} ({@code size × size}, linke obere Ecke bei x, y) in {@code color}. */
	public static void draw(GuiGraphics g, String id, int x, int y, int size, int color) {
		g.blit(GuiDraw.TEXTURED, known.computeIfAbsent(String.valueOf(id), ModIcons::find), x, y, 0f, 0f, size, size,
			TEXTURE, TEXTURE, TEXTURE, TEXTURE, color);
	}

	/** Die liegende Salamischeibe, auf der die Figur im Menü steht (430 × 120 Pixel). */
	public static void stage(GuiGraphics g, int x, int y, int w, int h) {
		g.blit(GuiDraw.TEXTURED, texture("stage_slice"), x, y, 0f, 0f, w, h, 430, 120, 430, 120, 0xFFFFFFFF);
	}

	public static void star(GuiGraphics g, boolean filled, int x, int y, int size, int color) {
		draw(g, filled ? "star_filled" : "star", x, y, size, color);
	}
}
