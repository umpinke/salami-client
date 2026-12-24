package dev.salamiclient.gui;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.friends.CallMachine;
import dev.salamiclient.friends.Calls;
import dev.salamiclient.gui.skin.Icons;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.module.HudStyle;
import dev.salamiclient.modules.client.GuiScaleModule;
import dev.salamiclient.modules.social.FriendsModule;
import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.setting.KeybindSetting;
import dev.salamiclient.theme.Theme;
import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.fabricmc.fabric.api.client.screen.v1.ScreenMouseEvents;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Anruf im Spiel: klingelt es, ein Hinweis oben in der Mitte mit den Tasten zum Annehmen und Ablehnen;
 * im Gespräch ein kleines Feld am rechten Rand mit Figur oder Kopf des Freundes, Name, Dauer und
 * Stumm-Anzeige. Der leuchtende Rahmen zeigt, wie laut der andere gerade spricht.
 *
 * <p>Ist ein Bildschirm offen (Hauptmenü, Inventar, Pause …), liegt dieselbe Anzeige über ihm – dort gibt es
 * kein HUD und die Tasten gehören dem Bildschirm, deshalb stehen statt der Tasten Knöpfe zum Anklicken da.
 *
 * <p>Die Bausteine ({@link #tile}, {@link #duration}, Symbole) nutzt auch das Freunde-Menü.
 */
public final class CallOverlay {
	/** Grün für „Kamera an“ und den Sprech-Rahmen – auf hellen und dunklen Flächen lesbar (wie Online-Grün im Freunde-Menü). */
	public static final int LIVE = 0xFF3E9B4F;
	private static final int FALLBACK_BACKGROUND = 0xC0101014;
	private static final int TILE_W = 34;
	private static final int TILE_H = 44;

	/** Ein Knopf der Anzeige über einem Bildschirm, in Bildschirm-Koordinaten. */
	private record Button(float x, float y, float w, float h, Runnable action) {
		boolean hit(double mouseX, double mouseY) {
			return mouseX >= x && mouseX < x + w && mouseY >= y && mouseY < y + h;
		}
	}

	/** Die Knöpfe des zuletzt gezeichneten Bildes (leer, solange kein Bildschirm offen ist oder nichts klingelt). */
	private static final List<Button> buttons = new ArrayList<>();
	/** Nur für {@link #button}: gilt während eines Zeichen-Durchgangs. */
	private static boolean onScreen;
	private static float drawScale = 1f;
	private static int mouseX;
	private static int mouseY;
	private static boolean failed;

	private CallOverlay() {}

	/** Anzeige und Knöpfe über jedem Bildschirm (auch im Hauptmenü, wo es kein HUD gibt). */
	public static void register() {
		ScreenEvents.AFTER_INIT.register((client, screen, width, height) -> {
			//? if >=26.4 {
			/*ScreenEvents.afterExtract(screen).register((s, graphics) -> renderScreen(graphics, graphics.mouseX(), graphics.mouseY()));
			*///?} else if >=26.1 {
			/*ScreenEvents.afterExtract(screen).register((s, graphics, x, y, delta) -> renderScreen(graphics, x, y));
			*///?} else
			ScreenEvents.afterRender(screen).register((s, graphics, x, y, delta) -> renderScreen(graphics, x, y));
			ScreenMouseEvents.allowMouseClick(screen).register((s, event) -> !click(event.x(), event.y(), event.button()));
		});
	}

	/** Aus {@code FriendsModule.onHud}: nur wenn gerade etwas klingelt oder läuft. */
	public static void renderHud(GuiGraphics g) {
		Minecraft mc = Minecraft.getInstance();
		if (mc.screen != null) {
			return; // über einem offenen Bildschirm zeichnet renderScreen (sonst läge die Anzeige darunter)
		}
		onScreen = false;
		render(g);
	}

	/** Über einem offenen Bildschirm: dieselbe Anzeige, mit Knöpfen statt Tasten. */
	public static void renderScreen(GuiGraphics g, int x, int y) {
		buttons.clear();
		FriendsModule module = FriendsModule.instance();
		if (module == null || !module.isEnabled() || Calls.phase() == CallMachine.Phase.IDLE) {
			return;
		}
		onScreen = true;
		mouseX = x;
		mouseY = y;
		try {
			render(g);
		} catch (RuntimeException e) {
			if (!failed) {
				failed = true;
				SalamiClient.LOG.warn("Anruf-Anzeige über dem Bildschirm fehlgeschlagen", e);
			}
		} finally {
			onScreen = false;
		}
	}

	/** Klick auf einen Knopf der Anzeige? Dann gehört er ihr und nicht dem Bildschirm darunter. */
	public static boolean click(double x, double y, int button) {
		if (button != 0) {
			return false;
		}
		for (Button candidate : buttons) {
			if (candidate.hit(x, y)) {
				buttons.clear();
				candidate.action().run();
				return true;
			}
		}
		return false;
	}

	/** Für Gametests: wie viele Knöpfe das letzte Bild über einem Bildschirm hatte. */
	public static int buttonCount() {
		return buttons.size();
	}

	/** Für Gametests: Mitte des Knopfes {@code index} in Bildschirm-Koordinaten. */
	public static double[] buttonCenter(int index) {
		Button button = buttons.get(index);
		return new double[] {button.x() + button.w() / 2, button.y() + button.h() / 2};
	}

	private static void render(GuiGraphics g) {
		CallMachine.Phase phase = Calls.phase();
		if (phase == CallMachine.Phase.IDLE) {
			return;
		}
		Minecraft mc = Minecraft.getInstance();
		FriendsModule module = FriendsModule.instance();
		if (module == null || mc.screen instanceof FriendsScreen) {
			return; // das Freunde-Menü zeigt den Anruf selbst
		}
		Font font = mc.font;
		Theme theme = SalamiClient.get().theme();
		HudStyle style = GuiScaleModule.hudStyle();
		float scale = GuiScaleModule.hudScale();
		int screenW = Math.round(g.guiWidth() / scale);
		drawScale = scale;
		g.pose().pushMatrix();
		g.pose().scale(scale, scale);
		// gehört zum HUD: Minecrafts Schrift, auch wenn das Menü eine eigene hat
		TextFit.plain = true;
		try {
			if (phase == CallMachine.Phase.CONNECTED) {
				connected(g, font, theme, style, module, screenW);
			} else {
				ringing(g, font, theme, style, module, phase, screenW);
			}
		} finally {
			TextFit.plain = false;
		}
		g.pose().popMatrix();
	}

	private static void connected(GuiGraphics g, Font font, Theme theme, HudStyle style, FriendsModule module, int screenW) {
		String name = Calls.peerName();
		String time = duration(Calls.seconds());
		String hangup = I18n.get("salami.calls.hangup");
		String hint = onScreen ? null : keyHint(module.hangupKey(), "salami.calls.hangup");
		int textW = Math.max(Math.min(90, font.width(name)), Math.max(font.width(time) + 30, hint != null ? Math.min(90, font.width(hint)) : 0));
		if (onScreen) {
			textW = Math.max(textW, font.width(hangup) + 10);
		}
		int w = TILE_W + 6 + textW + 8;
		int h = TILE_H + 8;
		int x = screenW - w - 6;
		int y = 58; // unter Minecrafts Trank-Symbolen
		panel(g, style, x, y, w, h);
		tile(g, x + 4, y + 4, TILE_W, TILE_H, Calls.peer(), Calls.peerCameraOn(), theme.outline());
		int tx = x + 4 + TILE_W + 6;
		TextFit.draw(g, font, name, tx, y + 6, textW, theme.text(), TextFit.MIN_SCALE, style.shadow());
		GuiDraw.text(g, font, time, tx, y + 18, theme.textDim(), style.shadow());
		// Symbole: eigenes Mikrofon (durchgestrichen = stumm), Kamera an, der andere stumm
		int ix = tx;
		int iy = y + 30;
		microphone(g, ix, iy, Calls.muted() || Calls.microphoneMissing(), Calls.muted() ? theme.warning() : theme.text(), theme.warning());
		ix += 11;
		if (Calls.cameraOn()) {
			camera(g, ix, iy, LIVE);
			ix += 11;
		}
		if (Calls.peerMuted()) {
			Icons.speaker(g, ix, iy, true, theme.textDim(), theme.warning());
		}
		if (onScreen) {
			button(g, font, theme, tx, y + 39, textW, hangup, theme.warning(), Calls::hangup);
		} else if (hint != null) {
			TextFit.draw(g, font, hint, tx, y + 41, textW, theme.textDim(), TextFit.MIN_SCALE, style.shadow());
		}
	}

	/** Knopf zum Anklicken (nur über einem Bildschirm): gezeichnet im HUD-Maßstab, gemerkt in Bildschirm-Koordinaten. */
	private static void button(GuiGraphics g, Font font, Theme theme, int x, int y, int w, String label, int color, Runnable action) {
		int h = 11;
		Button button = new Button(x * drawScale, y * drawScale, w * drawScale, h * drawScale, action);
		buttons.add(button);
		boolean hovered = button.hit(mouseX, mouseY);
		GuiDraw.rounded(g, x, y, w, h, 2, GuiDraw.fade(color, hovered ? 0.75f : 0.45f));
		GuiDraw.roundedOutline(g, x, y, w, h, 2, color);
		TextFit.draw(g, font, label, x + Math.max(2, (w - font.width(label)) / 2), y + 2, w - 4, theme.text(), TextFit.MIN_SCALE, false);
	}

	private static void ringing(GuiGraphics g, Font font, Theme theme, HudStyle style, FriendsModule module, CallMachine.Phase phase, int screenW) {
		boolean incoming = phase == CallMachine.Phase.INCOMING;
		String title = I18n.get(incoming ? "salami.calls.incoming" : phase == CallMachine.Phase.ANSWERING ? "salami.calls.connecting" : "salami.calls.calling",
			Calls.peerName());
		String hint;
		if (incoming) {
			String accept = keyHint(module.acceptKey(), "salami.calls.accept");
			String decline = keyHint(module.declineKey(), "salami.calls.decline");
			hint = accept != null && decline != null ? accept + "  ·  " + decline : I18n.get("salami.calls.hint_menu");
		} else {
			hint = keyHint(module.hangupKey(), "salami.calls.hangup");
			if (hint == null) {
				hint = I18n.get("salami.calls.hint_menu");
			}
		}
		String accept = I18n.get("salami.calls.accept");
		String decline = I18n.get(incoming ? "salami.calls.decline" : "salami.calls.hangup");
		int textW = Math.min(170, Math.max(font.width(title), font.width(hint)));
		if (onScreen) {
			// Platz für die Knöpfe statt für den Tasten-Hinweis
			int needed = incoming ? font.width(accept) + font.width(decline) + 24 : font.width(decline) + 10;
			textW = Math.min(170, Math.max(font.width(title), needed));
		}
		int w = 24 + 6 + textW + 10;
		int h = 32;
		int x = (screenW - w) / 2;
		int y = 36; // unter der Bossleiste
		panel(g, style, x, y, w, h);
		// pulsierender Rahmen, solange es klingelt
		float pulse = 0.5f + 0.5f * (float) Math.sin(System.currentTimeMillis() % 1200L / 1200.0 * Math.PI * 2);
		GuiDraw.roundedOutline(g, x, y, w, h, style.radius(), GuiDraw.fade(incoming ? LIVE : theme.accent(), 0.35f + 0.65f * pulse));
		CallFigure.head(g, Calls.peer(), x + 4, y + 4, 24);
		int tx = x + 4 + 24 + 6;
		TextFit.draw(g, font, title, tx, y + 6, textW, theme.text(), TextFit.MIN_SCALE, style.shadow());
		if (!onScreen) {
			TextFit.draw(g, font, hint, tx, y + 18, textW, incoming ? theme.accent() : theme.textDim(), TextFit.MIN_SCALE, style.shadow());
		} else if (incoming) {
			int half = (textW - 4) / 2;
			button(g, font, theme, tx, y + 17, half, accept, LIVE, Calls::accept);
			button(g, font, theme, tx + half + 4, y + 17, half, decline, theme.warning(), Calls::decline);
		} else {
			button(g, font, theme, tx, y + 17, textW, decline, theme.warning(), Calls::hangup);
		}
	}

	private static void panel(GuiGraphics g, HudStyle style, int x, int y, int w, int h) {
		GuiDraw.rounded(g, x, y, w, h, style.radius(), style.hasBackground() ? style.background() : FALLBACK_BACKGROUND);
		if (style.border() != 0) {
			GuiDraw.roundedOutline(g, x, y, w, h, style.radius(), style.border());
		}
	}

	/** „[Y] Annehmen“ oder {@code null}, wenn die Taste nicht belegt ist. */
	private static @Nullable String keyHint(KeybindSetting key, String action) {
		return key.isBound() ? "[" + key.keyName() + "] " + I18n.get(action) : null;
	}

	// ------------------------------------------------------------------ Bausteine (auch fürs Freunde-Menü)

	/**
	 * Bild des Freundes: seine Figur in der übertragenen Haltung, wenn er die Kamera an hat, sonst nur der
	 * Kopf. Der Rahmen leuchtet mit der Sprechlautstärke.
	 */
	public static void tile(GuiGraphics g, int x, int y, int w, int h, @Nullable UUID player, boolean camera, int lineColor) {
		Calls.FigureView view = Calls.figure();
		g.fill(x, y, x + w, y + h, 0x38000000);
		if (camera) {
			CallFigure.figure(g, player, x + 2, y + 2, w - 4, h - 3, view);
		} else {
			int size = Math.max(8, Math.min(w, h) - 10) / 8 * 8;
			CallFigure.head(g, player, x + (w - size) / 2, y + (h - size) / 2, size);
		}
		float level = Math.max(0f, Math.min(1f, view.level()));
		GuiDraw.outline(g, x, y, w, h, level > 0.05f ? GuiDraw.fade(LIVE, 0.35f + 0.65f * level) : lineColor);
		if (level > 0.35f) {
			GuiDraw.outline(g, x - 1, y - 1, w + 2, h + 2, GuiDraw.fade(LIVE, (level - 0.35f) * 0.9f));
		}
	}

	/** Gesprächsdauer als {@code m:ss} bzw. {@code h:mm:ss}. */
	public static String duration(long seconds) {
		long s = Math.max(0, seconds);
		return s >= 3600
			? String.format(java.util.Locale.ROOT, "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60)
			: String.format(java.util.Locale.ROOT, "%d:%02d", s / 60, s % 60);
	}

	private static final String[] PHONE = {".##....", "###....", "##.....", ".##....", "..##.##", "...####", "....##."};
	private static final String[] MICROPHONE = {"..###..", "..###..", "..###..", "#.###.#", ".#####.", "...#...", ".#####."};
	private static final String[] CAMERA = {".......", "####..#", "#####.#", "#######", "#####.#", "####..#", "......."};

	/** Telefonhörer, 7 × 7. */
	public static void phone(GuiGraphics g, int x, int y, int color) {
		if (!Icons.line(g, "phone", x + 3.5F, y + 3.5F, 9, color)) {
			bitmap(g, x, y, PHONE, color);
		}
	}

	/** Mikrofon, 7 × 7; {@code off} streicht es durch. */
	public static void microphone(GuiGraphics g, int x, int y, boolean off, int color, int offColor) {
		if (Icons.line(g, off ? "mic_off" : "mic", x + 3.5F, y + 3.5F, 10, off ? offColor : color)) {
			return;
		}
		bitmap(g, x, y, MICROPHONE, color);
		if (off) {
			for (int i = 0; i < 7; i++) {
				g.fill(x + i, y + 6 - i, x + i + 1, y + 7 - i, offColor);
			}
		}
	}

	/** Kamera, 7 × 7. */
	public static void camera(GuiGraphics g, int x, int y, int color) {
		if (!Icons.line(g, "camera", x + 3.5F, y + 3.5F, 10, color)) {
			bitmap(g, x, y, CAMERA, color);
		}
	}

	private static void bitmap(GuiGraphics g, int x, int y, String[] rows, int color) {
		for (int row = 0; row < rows.length; row++) {
			String line = rows[row];
			int start = -1;
			for (int col = 0; col <= line.length(); col++) {
				boolean on = col < line.length() && line.charAt(col) == '#';
				if (on && start < 0) {
					start = col;
				} else if (!on && start >= 0) {
					g.fill(x + start, y + row, x + col, y + row + 1, color);
					start = -1;
				}
			}
		}
	}
}
