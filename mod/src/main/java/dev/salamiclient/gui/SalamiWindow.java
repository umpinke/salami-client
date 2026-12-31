package dev.salamiclient.gui;

import dev.salamiclient.gui.skin.Skin;
import dev.salamiclient.gui.skin.Skins;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;

import java.util.ArrayList;
import java.util.List;

/**
 * Gemeinsamer Rahmen der Salami-Fenster (Einstellungen eines Mods, Configs, Cosmetics, Freunde,
 * Minispiele): Hintergrund des Looks, Fenster mittig unter dessen Deko, oben „Zurück“, Titel und eine
 * Linie. Alles kommt aus dem {@link Skin}; die Bildschirme rechnen mit denselben Rechtecken.
 */
public final class SalamiWindow {
	/** Höhe der Kopfzeile (Zurück, Titel) bis zur Linie. */
	public static final int HEADER = 24;
	/** Abstand des Inhalts vom Fensterrand. */
	public static final int PAD = 10;

	private SalamiWindow() {}

	public static Skin skin() {
		return Skins.current();
	}

	/** Kompaktes Fenster der Salami-Menüs in UI-Pixeln (folgt Minecrafts GUI-Größe statt der Fenstergröße). */
	public static final int COMPACT_W = 364;
	public static final int COMPACT_H = 228;

	/**
	 * In der Welt bleibt das Spiel hinter den Salami-Menüs sichtbar: keine Unschärfe und keine Abdunklung von
	 * Minecraft (die Bildschirme lassen dann {@code super.renderBackground} weg), nur ein leichter Schleier.
	 */
	public static boolean seeThrough() {
		return net.minecraft.client.Minecraft.getInstance().level != null;
	}

	/**
	 * Hintergrund hinter einem Salami-Bildschirm: in der Welt nur ein sehr leichter Schleier (man sieht das
	 * Spiel weiter), ohne Welt etwas dichter über dem Panorama. Die Fenster bringen ihre Fläche selbst mit.
	 */
	public static void backdrop(GuiGraphics g, int width, int height, float uiScale) {
		if (seeThrough()) {
			g.fill(0, 0, width, height, 0x24000000);
		} else {
			g.fillGradient(0, 0, width, height, 0x70000000, 0x90000000);
		}
	}

	/**
	 * Menügröße (Modul „Oberfläche“), aber höchstens so groß, dass mindestens {@code minW × minH} UI-Pixel
	 * auf den Bildschirm passen – große Menüs auf kleinen Fenstern bleiben so bedienbar statt abgeschnitten.
	 */
	public static float fitScale(int width, int height, int minW, int minH) {
		float wanted = dev.salamiclient.modules.client.GuiScaleModule.clickGuiScale();
		float fit = Math.min(width / (float) minW, height / (float) minH);
		return Math.max(0.5F, Math.min(wanted, Math.max(fit, Math.min(1F, wanted))));
	}

	/**
	 * Die Fläche eines kompakten Menüs (Startmenü, Mod-Liste): {@code w × h} UI-Pixel mittig auf dem Bildschirm.
	 * Der Look rechnet und zeichnet nur in dieser Fläche (0,0 … w,h); {@link #x}/{@link #y} rechnen die Maus um.
	 * Passt die Fläche nicht auf den Bildschirm (kleines Fenster, große Menügröße), wird sie verkleinert.
	 *
	 * @param scale GUI-Pixel pro UI-Pixel
	 * @param ox    linke Kante in GUI-Pixeln
	 * @param oy    obere Kante in GUI-Pixeln
	 */
	public record Canvas(float scale, float ox, float oy, int w, int h) {
		public double x(double guiX) {
			return (guiX - ox) / scale;
		}

		public double y(double guiY) {
			return (guiY - oy) / scale;
		}

		public double guiX(double uiX) {
			return ox + uiX * scale;
		}

		public double guiY(double uiY) {
			return oy + uiY * scale;
		}
	}

	/** {@link Canvas} in der kompakten Größe für einen Bildschirm von {@code width × height} GUI-Pixeln. */
	public static Canvas canvas(int width, int height) {
		return canvas(width, height, COMPACT_W, COMPACT_H);
	}

	/** {@link Canvas} für ein Fenster von {@code w × h} UI-Pixeln. */
	public static Canvas canvas(int width, int height, int w, int h) {
		float wanted = dev.salamiclient.modules.client.GuiScaleModule.clickGuiScale();
		float fit = Math.min((width - 8) / (float) w, (height - 8) / (float) h);
		float scale = Math.max(0.4F, Math.min(wanted, fit));
		return new Canvas(scale, (width - w * scale) / 2F, (height - h * scale) / 2F, w, h);
	}

	/**
	 * Fenster {x0, y0, x1, y1}: höchstens {@code maxW × maxH} und nie größer als das kompakte Fenster
	 * ({@link #COMPACT_W} × {@link #COMPACT_H}), mittig auf dem Bildschirm.
	 */
	public static int[] frame(int uiW, int uiH, int maxW, int maxH) {
		return frameUpTo(uiW, uiH, Math.min(maxW, COMPACT_W), Math.min(maxH, COMPACT_H));
	}

	/** Wie {@link #frame}, aber ohne die kompakte Obergrenze (Minispiele: das Spielfeld braucht Platz). */
	public static int[] frameUpTo(int uiW, int uiH, int maxW, int maxH) {
		int w = Math.min(uiW - 8, maxW);
		int h = Math.min(uiH - 8, maxH);
		int x0 = (uiW - w) / 2;
		int y0 = Math.max(4, (uiH - h) / 2);
		return new int[] {x0, y0, x0 + w, y0 + h};
	}

	/** „Zurück“ oben links im Fenster. */
	public static int[] backButton(Font font, int[] frame) {
		if (skin().titleLeft()) {
			return new int[] {frame[0] + PAD - 4, frame[1] + 5, frame[0] + PAD + 10, frame[1] + 19};
		}
		int w = font.width(I18n.get("salami.mods.back")) + 12;
		return new int[] {frame[0] + 5, frame[1] + 5, frame[0] + 5 + w, frame[1] + 19};
	}

	/** Oberkante des Inhalts unter der Kopfzeile. */
	public static int contentTop(int[] frame) {
		return frame[1] + HEADER + 5;
	}

	/** Zeichnet „Zurück“: als Pfeil ({@link Skin#titleLeft}) oder als Text. */
	public static void drawBack(GuiGraphics g, Font font, int[] back, int mx, int my) {
		Skin skin = skin();
		Skin.UiState state = state(back, mx, my);
		if (skin.titleLeft()) {
			skin.iconButton(g, back[0], back[1], back[2] - back[0], Skin.ButtonKind.GHOST, state);
			dev.salamiclient.gui.skin.Icons.back(g, (back[0] + back[2]) / 2F, (back[1] + back[3]) / 2F, skin.buttonInk(Skin.ButtonKind.GHOST, state));
			return;
		}
		skin.button(g, font, back[0], back[1], back[2] - back[0], back[3] - back[1], I18n.get("salami.mods.back"), Skin.ButtonKind.GHOST, state);
	}

	/** Titel links neben dem Pfeil: groß, wenn er bis {@code right} passt, sonst klein und notfalls mit „…“. */
	public static void drawLeftTitle(GuiGraphics g, Font font, int[] back, String title, int right) {
		Skin skin = skin();
		int x = back[2] + 4;
		float scale = skin.headingWidth(font, title, 1.5f) <= right - x ? 1.5f : 1f;
		String shown = title;
		while (shown.length() > 2 && skin.headingWidth(font, shown, scale) > right - x) {
			shown = shown.substring(0, shown.length() - 2).stripTrailing() + "…";
		}
		skin.heading(g, font, shown, x, back[1] + (scale > 1 ? 2 : 3), skin.ink(Skin.Surface.WINDOW).text(), scale);
	}

	/**
	 * Liegt dieses HUD-Element (z. B. das Wasserzeichen) gerade unter einem Salami-Fenster, der Einstellungsleiste oder der
	 * Knopfleiste der Panel-Ansicht? Dann wird es nicht gezeichnet, sonst scheint es durch die Knöpfe.
	 */
	public static boolean covers(dev.salamiclient.module.HudModule hud, int guiWidth, int guiHeight) {
		net.minecraft.client.Minecraft mc = net.minecraft.client.Minecraft.getInstance();
		net.minecraft.client.gui.screens.Screen screen = mc.screen;
		if (screen instanceof ModSettingsScreen settings) {
			return hud.screenX(guiWidth) + hud.boxWidth() * hud.effectiveScale() / 2F < settings.sidebarWidth();
		}
		if (screen instanceof dev.salamiclient.gui.clickgui.ClickGuiScreen panels) {
			return hud.screenY(guiHeight) < panels.barHeight();
		}
		if (!compactOpen(screen)) {
			return false;
		}
		Canvas window = screen instanceof CosmeticsScreen || screen instanceof EmoteWheelScreen || screen instanceof SalamiMenuScreen && Skins.current().menuView().stage() ? dev.salamiclient.gui.figure.FigureStage.canvas(guiWidth, guiHeight)
			: canvas(guiWidth, guiHeight);
		float left = hud.screenX(guiWidth);
		float top = hud.screenY(guiHeight);
		return left < window.guiX(window.w()) && left + hud.boxWidth() * hud.effectiveScale() > window.ox()
			&& top < window.guiY(window.h()) && top + hud.boxHeight() * hud.effectiveScale() > window.oy();
	}

	/** Ist gerade ein Salami-Fenster in der Bildschirmmitte offen? Dann bleibt auch das Fadenkreuz darunter weg. */
	public static boolean compactOpen(net.minecraft.client.gui.screens.Screen screen) {
		return screen instanceof SalamiMenuScreen || screen instanceof ModsScreen || screen instanceof ConfigsScreen
			|| screen instanceof CosmeticsScreen || screen instanceof EmoteWheelScreen || screen instanceof FriendsScreen || screen instanceof MusicScreen
			|| screen instanceof ProfilesScreen || screen instanceof ShareProfileScreen || screen instanceof MinigamesScreen;
	}

	/**
	 * Fenster, „Zurück“, Titel (mittig, so groß wie es zwischen „Zurück“ und {@code rightReserve} Pixeln am
	 * rechten Rand passt) und die Linie unter der Kopfzeile.
	 */
	public static void draw(GuiGraphics g, Font font, int[] frame, String title, int mx, int my, int rightReserve) {
		Skin skin = skin();
		skin.surface(g, Skin.Surface.WINDOW, frame[0], frame[1], frame[2] - frame[0], frame[3] - frame[1]);
		boolean band = skin.windowHeader(g, frame[0], frame[1], frame[2] - frame[0], HEADER);
		Skin.Ink ink = skin.ink(Skin.Surface.WINDOW);
		int[] back = backButton(font, frame);
		drawBack(g, font, back, mx, my);
		if (skin.titleLeft()) {
			drawLeftTitle(g, font, back, title, frame[2] - Math.max(PAD, rightReserve + 6));
			return;
		}
		int center = (frame[0] + frame[2]) / 2;
		int half = Math.min(center - back[2] - 6, frame[2] - rightReserve - 6 - center);
		float scale = skin.headingWidth(font, title, 1.5f) <= 2 * half ? 1.5f : 1f;
		int w = skin.headingWidth(font, title, scale);
		skin.heading(g, font, title, center - w / 2, frame[1] + (scale > 1 ? 7 : 8), ink.text(), scale);
		// die cleanen Looks: feine Linie statt der kräftigen in Schriftfarbe
		int line = skin instanceof dev.salamiclient.gui.skin.clean.CleanSkin ? ink.line() : ink.text();
		if (!band) {
			g.fill(frame[0] + PAD - 2, frame[1] + HEADER, frame[2] - PAD + 2, frame[1] + HEADER + 1, line);
		}
	}

	/**
	 * Tasten-Hinweis unten mittig als {@link Skin#tag Schild}; passt er nicht in die Breite, wird er an „·“
	 * auf mehrere Schilder übereinander verteilt.
	 */
	public static void hint(GuiGraphics g, Font font, String text, int uiW, int uiH) {
		Skin skin = skin();
		List<String> lines = hintLines(font, text, uiW);
		int h = skin.tagHeight();
		int y = uiH - 4 - lines.size() * (h + 2) + 2;
		for (String l : lines) {
			skin.tag(g, font, (uiW - skin.tagWidth(font, l)) / 2, y, l);
			y += h + 2;
		}
	}

	/** Platz, den {@link #hint} unten braucht (samt Abstand). */
	public static int hintHeight(Font font, String text, int uiW) {
		return hintLines(font, text, uiW).size() * (skin().tagHeight() + 2) + 6;
	}

	private static List<String> hintLines(Font font, String text, int uiW) {
		Skin skin = skin();
		List<String> lines = new ArrayList<>();
		StringBuilder line = new StringBuilder();
		for (String part : text.split("\\s*·\\s*")) {
			String candidate = line.isEmpty() ? part : line + "  ·  " + part;
			if (!line.isEmpty() && skin.tagWidth(font, candidate) > uiW - 8) {
				lines.add(line.toString());
				line = new StringBuilder(part);
			} else {
				line = new StringBuilder(candidate);
			}
		}
		if (!line.isEmpty()) {
			lines.add(line.toString());
		}
		return lines;
	}

	public static boolean inside(int[] r, double x, double y) {
		return x >= r[0] && x < r[2] && y >= r[1] && y < r[3];
	}

	/** Zustand eines Bedienelements unter der Maus. */
	public static Skin.UiState state(int[] r, double x, double y) {
		return Skin.UiState.of(inside(r, x, y));
	}
}
