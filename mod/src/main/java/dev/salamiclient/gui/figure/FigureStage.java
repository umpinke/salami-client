package dev.salamiclient.gui.figure;

import dev.salamiclient.gui.Anim;
import dev.salamiclient.gui.SalamiWindow;
import dev.salamiclient.gui.skin.ModIcons;
import dev.salamiclient.gui.skin.anschnitt.Archivo;
import dev.salamiclient.gui.skin.anschnitt.Schnitt;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.resources.Identifier;

/**
 * Das breite Fenster mit der roten Bühne links: dein Name, deine Figur auf der Salamischeibe und ein Knopf zum Umdrehen.
 * Mit der Maus gezogen dreht sie sich mit. Alle Maße in UI-Pixeln des Fensters ({@link #W} × {@link #H}).
 */
public final class FigureStage {
	public static final int W = 540;
	public static final int H = 307;
	/** Breite der Bühne. */
	public static final int STAGE = 167;
	public static final int RED = 0xFF8F2323;
	public static final int RED_DARK = 0xFF6B1717;
	public static final int RED_DARK_HI = 0xFF7F1F1F;
	public static final int ON_RED = 0xFFF3C9B8;
	/** Inhalt rechts neben der Bühne: linke und rechte Kante. */
	public static final int LEFT = STAGE + 10;
	public static final int RIGHT = W - 11;
	/** Suchfeld und Schließen-Knopf in der Kopfzeile. */
	public static final int[] SEARCH = {RIGHT - 132, 9, RIGHT - 22, 26};
	public static final int[] CLOSE = {RIGHT - 17, 9, RIGHT, 26};
	private static final int GROUND = 0xF0241614;
	private static final int[] TURN = {143, 7, 159, 23};
	private static final int TOP = 26;
	private static final int BOTTOM = 246;
	private static final float FEET = 223F;
	private static final float BLOCK = 66F;
	private static final float PITCH = 13F;
	private static final float FRONT = -26F;

	private float yaw = FRONT;
	private float target = FRONT;
	private boolean dragging;

	public static SalamiWindow.Canvas canvas(int width, int height) {
		return SalamiWindow.canvas(width, height, W, H);
	}

	/** Dreht die Figur weich nach vorn oder zeigt ihren Rücken. */
	public void face(boolean back) {
		float wanted = back ? 180F + FRONT : FRONT;
		yaw = yaw - 360F * (float) Math.floor((yaw - wanted + 180F) / 360F); // kürzester Weg
		target = wanted;
	}

	/** Fenster, Bühne und Figur; {@code g} steht schon im Fenster, {@code canvas} rechnet für die Figur um. */
	public void draw(GuiGraphics g, Font font, SalamiWindow.Canvas canvas, Anim anim, int mx, int my) {
		if (!dragging) {
			yaw = (float) anim.smooth(yaw, target);
		}
		window(g);
		int x0 = (int) Math.ceil(canvas.guiX(1));
		int x1 = (int) Math.floor(canvas.guiX(STAGE - 1));
		int y0 = (int) Math.ceil(canvas.guiY(TOP));
		int y1 = (int) Math.floor(canvas.guiY(BOTTOM));
		MenuFigure.draw(g, x0, y0, x1, y1, (float) canvas.guiY(FEET), BLOCK * canvas.scale(), yaw, PITCH);

		Archivo.fitted(g, font, Archivo.Face.WIDE, MenuFigure.name(), 10, 15, 10, TURN[0] - 18, Schnitt.CREAM);
		GuiDraw.rounded(g, TURN[0], TURN[1], 16, 16, Schnitt.R_FIELD, SalamiWindow.inside(TURN, mx, my) ? RED_DARK_HI : RED_DARK);
		ModIcons.draw(g, "menu_turn", TURN[0] + 3, TURN[1] + 3, 10, Schnitt.CREAM);
	}

	private static void window(GuiGraphics g) {
		// eine Fläche mit runden Ecken, links rot und rechts dunkel
		g.enableScissor(0, 0, STAGE, H);
		GuiDraw.rounded(g, 0, 0, W, H, Schnitt.R_WINDOW, RED);
		g.disableScissor();
		g.enableScissor(STAGE, 0, W, H);
		GuiDraw.rounded(g, 0, 0, W, H, Schnitt.R_WINDOW, GROUND);
		g.disableScissor();

		ModIcons.stage(g, 12, (int) FEET - 20, 143, 40);
	}

	/** Kleine Vorschau in der Auswahl des Designs: dasselbe Fenster, die Figur als Bild. */
	public static void preview(GuiGraphics g, Font font) {
		window(g);
		Identifier figure = FigureIcons.standing();
		if (figure != null) {
			FigureIcons.blit(g, figure, 12, (int) FEET - 126, 143, 135, 0xFFFFFFFF);
		}
		Archivo.fitted(g, font, Archivo.Face.WIDE, MenuFigure.name(), 10, 15, 10, STAGE - 20, Schnitt.CREAM);
	}

	/** Kopfzeile rechts: Titel, Suchfeld und Schließen. */
	public static void head(GuiGraphics g, Font font, String title, String query, String placeholder, boolean focused, int mx, int my) {
		Archivo.fitted(g, font, Archivo.Face.WIDE, title, LEFT, 18, 13, SEARCH[0] - LEFT - 8, Schnitt.CREAM);
		Schnitt.box(g, SEARCH[0], SEARCH[1], SEARCH[2] - SEARCH[0], SEARCH[3] - SEARCH[1], Schnitt.R_FIELD, 0xFF140B0A, focused ? Schnitt.CREAM : 0);
		ModIcons.draw(g, "menu_search", SEARCH[0] + 5, SEARCH[1] + 5, 7, 0xFFCDB3A4);
		field(g, font, query, placeholder, SEARCH[0] + 16, SEARCH, focused);
		GuiDraw.rounded(g, CLOSE[0], CLOSE[1], 17, 17, Schnitt.R_FIELD, SalamiWindow.inside(CLOSE, mx, my) ? 0xFFB52B27 : 0xFF45302C);
		ModIcons.draw(g, "menu_close", CLOSE[0] + 5, CLOSE[1] + 5, 7, Schnitt.CREAM);
	}

	/** Text eines Eingabefelds mit Platzhalter und blinkender Marke. */
	public static void field(GuiGraphics g, Font font, String text, String placeholder, int x, int[] r, boolean focused) {
		float middle = (r[1] + r[3]) / 2F;
		int room = r[2] - x - 5;
		if (text.isEmpty() && !focused) {
			Archivo.fitted(g, font, Archivo.Face.TEXT, placeholder, x, middle, 7F, room, 0xFFCDB3A4);
			return;
		}
		String shown = text;
		while (!shown.isEmpty() && Archivo.width(font, Archivo.Face.TEXT, shown, 7F) > room) {
			shown = shown.substring(1); // das Ende bleibt zu sehen
		}
		float w = shown.isEmpty() ? 0F : Archivo.fitted(g, font, Archivo.Face.TEXT, shown, x, middle, 7F, room + 1, Schnitt.CREAM);
		if (focused && System.currentTimeMillis() / 500 % 2 == 0) {
			int cx = x + Math.round(w) + 1;
			g.fill(cx, r[1] + 4, cx + 1, r[3] - 4, Schnitt.CREAM);
		}
	}

	public boolean pressed(double x, double y) {
		if (SalamiWindow.inside(TURN, x, y)) {
			face(Math.abs(target - FRONT) < 90F);
			return true;
		}
		if (x >= 0 && x < STAGE && y >= TOP && y < BOTTOM) {
			dragging = true;
			return true;
		}
		return false;
	}

	/** Maus gezogen, {@code dx} in UI-Pixeln. */
	public boolean dragged(double dx) {
		if (!dragging) {
			return false;
		}
		yaw -= (float) dx * 1.4F;
		target = yaw;
		return true;
	}

	public void released() {
		dragging = false;
	}
}
