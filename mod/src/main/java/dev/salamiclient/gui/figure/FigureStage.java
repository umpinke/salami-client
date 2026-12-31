package dev.salamiclient.gui.figure;

import dev.salamiclient.emotes.Emote;
import dev.salamiclient.gui.Anim;
import dev.salamiclient.gui.SalamiWindow;
import dev.salamiclient.gui.skin.ModIcons;
import dev.salamiclient.gui.skin.anschnitt.Archivo;
import dev.salamiclient.gui.skin.anschnitt.Schnitt;
import dev.salamiclient.gui.wardrobe.Kit;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;
import org.jetbrains.annotations.Nullable;

/**
 * Das breite Fenster mit der roten Bühne links: dein Name, deine Figur auf der Salamischeibe und ein Knopf zum Umdrehen.
 * Mit der Maus gezogen dreht sie sich mit. In Startmenü, Garderobe und Emote-Menü ist die Bühne gleich, damit beim Wechsel
 * nichts springt. Alle Maße in UI-Pixeln des Fensters ({@link #W} × {@link #H}).
 */
public final class FigureStage {
	public static final int W = 540;
	public static final int H = 307;
	/** Breite der Bühne. */
	public static final int STAGE = 147;
	public static final int RED = 0xFF8F2323;
	/** Inhalt rechts neben der Bühne: linke und rechte Kante. */
	public static final int LEFT = STAGE + 10;
	public static final int RIGHT = W - 10;
	/** Suchfeld und Schließen-Knopf in der Kopfzeile. */
	public static final int[] SEARCH = {403, 10, 509, 27};
	public static final int[] CLOSE = {513, 10, 530, 27};
	private static final int[] CLEAR = {493, 10, 509, 27};
	private static final int GROUND = 0xF0241614;
	private static final int[] TURN = {120, 10, 137, 27};
	private static final int TOP = 59;
	private static final int BOTTOM = 212;
	private static final float PITCH = 13F;
	private static final float FRONT = -(float) Math.toDegrees(0.25);
	/** Blöcke je Modell-Pixel (Minecraft verkleinert den Spieler um 0,9375). */
	private static final float PIXEL = 0.9375F / 16F;
	private static final float NAME_MAX = 106F;

	private float yaw = FRONT;
	private float target = FRONT;
	private boolean dragging;
	private boolean lying;
	private float before = FRONT;
	private float scale = -1F;
	private float centerX = FigureFit.CENTER_X;
	private float feetY = FigureFit.FEET_Y;

	public static SalamiWindow.Canvas canvas(int width, int height) {
		SalamiWindow.Canvas usual = SalamiWindow.canvas(width, height, W, H);
		if (net.minecraft.client.Minecraft.getInstance().getWindow().getGuiScale() > 1) {
			return usual;
		}
		// bei GUI-Größe 1 wäre die Schrift 6 Bildpunkte hoch: so groß wie bei 2, wenn es passt
		float scale = Math.max(usual.scale(), Math.min(2F, Math.min((width - 8) / (float) W, (height - 8) / (float) H)));
		return new SalamiWindow.Canvas(scale, (width - W * scale) / 2F, (height - H * scale) / 2F, W, H);
	}

	/** Dreht die Figur weich nach vorn oder zeigt ihren Rücken. */
	public void face(boolean back) {
		lying = false;
		turnTo(back ? 180F + FRONT : FRONT);
	}

	private void turnTo(float wanted) {
		yaw = yaw - 360F * (float) Math.floor((yaw - wanted + 180F) / 360F); // kürzester Weg
		target = wanted;
	}

	/** Fenster, Bühne und Figur; {@code g} steht schon im Fenster, {@code canvas} rechnet für die Figur um. */
	public void draw(GuiGraphics g, Font font, SalamiWindow.Canvas canvas, Anim anim, int mx, int my) {
		Emote emote = MenuFigure.shownEmote();
		boolean lies = FigureFit.lying(emote);
		if (lies != lying) {
			// liegende Emotes erkennt man nur von der Seite
			lying = lies;
			if (lies) {
				before = target;
			}
			turnTo(lies ? FigureFit.LYING_YAW : before);
		}
		if (!dragging) {
			yaw = (float) anim.smooth(yaw, target);
		}
		FigureFit.Place place = FigureFit.of(target, PITCH);
		if (scale < 0F) {
			scale = place.scale();
			centerX = place.x();
			feetY = place.feet();
		}
		scale = (float) anim.smooth(scale * 100F, place.scale() * 100F) / 100F;
		centerX = (float) anim.smooth(centerX, place.x());
		feetY = (float) anim.smooth(feetY, place.feet());
		window(g);
		int x0 = (int) Math.ceil(canvas.guiX(0));
		int x1 = (int) Math.floor(canvas.guiX(STAGE));
		int y0 = (int) Math.ceil(canvas.guiY(TOP));
		int y1 = (int) Math.floor(canvas.guiY(BOTTOM));
		MenuFigure.draw(g, x0, y0, x1, y1, (float) canvas.guiX(centerX), (float) canvas.guiY(feetY), scale / PIXEL * canvas.scale(), yaw, PITCH);

		String name = MenuFigure.name();
		Kit.shrinking(g, font, Archivo.Face.WIDE, name, 10, 10, 10, 7, NAME_MAX, Schnitt.CREAM);
		if (MenuFigure.tried() != null) {
			// neben dem Knopf auf dessen Höhe; unter einem langen Namen läge es im Weg, dann bleibt es darunter
			int y = Archivo.width(font, Archivo.Face.WIDE, name, 10F) > 60F ? 22 : 16;
			if (y == 16) {
				Kit.button(g, font, Kit.rect(72, y, 44, 11), "menu_eye", I18n.get("salami.cosmetics.trying_on"), 5.9F, Schnitt.R_FIELD, Kit.RED_DEEP, Kit.ON_RED);
			} else {
				Kit.icon(g, "menu_eye", 10F, 23.5F, 7F, Kit.ON_RED);
				Archivo.fitted(g, font, Archivo.Face.BOLD, I18n.get("salami.cosmetics.trying_on"), 20F, 27F, 5.9F, 90F, Kit.ON_RED);
			}
		}
		Kit.box(g, TURN, Schnitt.R_FIELD, SalamiWindow.inside(TURN, mx, my) ? Kit.RED_DEEP_HI : Kit.RED_DEEP);
		Kit.icon(g, "menu_turn", TURN[0] + 4, TURN[1] + 4, 9, Schnitt.CREAM);
	}

	private static void window(GuiGraphics g) {
		// eine Fläche mit runden Ecken, links rot und rechts dunkel
		g.enableScissor(STAGE - 1, 0, W, H); // eins unter das Rot: verkleinert bliebe sonst ein heller Spalt
		GuiDraw.rounded(g, 0, 0, W, H, Schnitt.R_WINDOW, GROUND);
		g.disableScissor();
		g.enableScissor(0, 0, STAGE, H);
		GuiDraw.rounded(g, 0, 0, W, H, Schnitt.R_WINDOW, RED);
		g.disableScissor();
		ModIcons.stage(g, 14, 180, 119, 33);
	}

	/** Kleine Vorschau in der Auswahl des Designs: dasselbe Fenster, die Figur als Bild. */
	public static void preview(GuiGraphics g, Font font) {
		window(g);
		Picture figure = FigureIcons.standing();
		if (figure != null) {
			figure.contain(g, 14, 76, 119, 126, false, 0xFFFFFFFF);
		}
		Kit.shrinking(g, font, Archivo.Face.WIDE, MenuFigure.name(), 10, 10, 10, 7, STAGE - 20, Schnitt.CREAM);
	}

	/** Kopfzeile rechts: Titel ab {@code x}, Suchfeld und Schließen. Liefert die Breite des Titels. */
	public static float head(GuiGraphics g, Font font, int x, String title, String query, String placeholder, boolean focused, int mx, int my) {
		float w = Archivo.fitted(g, font, Archivo.Face.WIDE, title, x, 18.5F, 13, SEARCH[0] - x - 8, Schnitt.CREAM);
		Schnitt.box(g, SEARCH[0], SEARCH[1], SEARCH[2] - SEARCH[0], SEARCH[3] - SEARCH[1], Schnitt.R_FIELD, Kit.FIELD, focused ? Schnitt.CREAM : 0);
		Kit.icon(g, "menu_search", SEARCH[0] + 5, SEARCH[1] + 5, 7, Kit.QUIET);
		boolean clearable = !query.isEmpty();
		field(g, font, query, placeholder, SEARCH[0] + 16, new int[] {SEARCH[0], SEARCH[1], clearable ? CLEAR[0] : SEARCH[2], SEARCH[3]}, focused);
		if (clearable) {
			Kit.icon(g, "menu_close", SEARCH[0] + 94, SEARCH[1] + 5, 7, SalamiWindow.inside(CLEAR, mx, my) ? Schnitt.CREAM : Kit.QUIET);
		}
		Kit.box(g, CLOSE, Schnitt.R_FIELD, SalamiWindow.inside(CLOSE, mx, my) ? Kit.WORN : Kit.BUTTON);
		Kit.icon(g, "menu_close", CLOSE[0] + 4.5F, CLOSE[1] + 4.5F, 8, Schnitt.CREAM);
		return w;
	}

	/** Das „x“ im Suchfeld; nur, wenn dort etwas steht. */
	public static boolean hitClear(String query, double x, double y) {
		return !query.isEmpty() && SalamiWindow.inside(CLEAR, x, y);
	}

	/** Text eines Eingabefelds mit Platzhalter und blinkender Marke. */
	public static void field(GuiGraphics g, Font font, String text, String placeholder, int x, int[] r, boolean focused) {
		field(g, font, Archivo.Face.TEXT, 6.2F, text, placeholder, x, r, focused);
	}

	public static void field(GuiGraphics g, Font font, Archivo.Face face, float size, String text, String placeholder, int x, int[] r, boolean focused) {
		float middle = (r[1] + r[3]) / 2F;
		int room = r[2] - x - 3;
		if (text.isEmpty() && !focused) {
			Archivo.fitted(g, font, Archivo.Face.TEXT, placeholder, x, middle, size, room, Kit.QUIET);
			return;
		}
		String shown = text;
		while (!shown.isEmpty() && Archivo.width(font, face, shown, size) > room) {
			shown = shown.substring(1); // das Ende bleibt zu sehen
		}
		float w = shown.isEmpty() ? 0F : Archivo.fitted(g, font, face, shown, x, middle, size, room + 1, Schnitt.CREAM);
		if (focused && System.currentTimeMillis() / 500 % 2 == 0) {
			g.pose().pushMatrix();
			g.pose().translate(x + w + 0.8F, middle - 4F);
			g.pose().scale(0.67F, 1F);
			g.fill(0, 0, 1, 8, Schnitt.CREAM);
			g.pose().popMatrix();
		}
	}

	public boolean pressed(double x, double y) {
		if (SalamiWindow.inside(TURN, x, y)) {
			turnTo(target + 180F);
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

	/** Die Figur macht dieses Emote vor ({@code null}: steht wieder still); dasselbe läuft einfach weiter. */
	public static void show(@Nullable Emote emote) {
		if (MenuFigure.shownEmote() != emote) {
			MenuFigure.showEmote(emote);
		}
	}
}
