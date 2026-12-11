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
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;
import org.jetbrains.annotations.Nullable;

import java.util.UUID;

/**
 * Anruf im Spiel: klingelt es, ein Hinweis oben in der Mitte mit den Tasten zum Annehmen und Ablehnen;
 * im Gespräch ein kleines Feld am rechten Rand mit Figur oder Kopf des Freundes, Name, Dauer und
 * Stumm-Anzeige. Der leuchtende Rahmen zeigt, wie laut der andere gerade spricht.
 *
 * <p>Die Bausteine ({@link #tile}, {@link #duration}, Symbole) nutzt auch das Freunde-Menü.
 */
public final class CallOverlay {
	/** Grün für „Kamera an“ und den Sprech-Rahmen – auf hellen und dunklen Flächen lesbar (wie Online-Grün im Freunde-Menü). */
	public static final int LIVE = 0xFF3E9B4F;
	private static final int FALLBACK_BACKGROUND = 0xC0101014;
	private static final int TILE_W = 34;
	private static final int TILE_H = 44;

	private CallOverlay() {}

	/** Aus {@code FriendsModule.onHud}: nur wenn gerade etwas klingelt oder läuft. */
	public static void renderHud(GuiGraphics g) {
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
		g.pose().pushMatrix();
		g.pose().scale(scale, scale);
		if (phase == CallMachine.Phase.CONNECTED) {
			connected(g, font, theme, style, module, screenW);
		} else {
			ringing(g, font, theme, style, module, phase, screenW);
		}
		g.pose().popMatrix();
	}

	private static void connected(GuiGraphics g, Font font, Theme theme, HudStyle style, FriendsModule module, int screenW) {
		String name = Calls.peerName();
		String time = duration(Calls.seconds());
		String hint = keyHint(module.hangupKey(), "salami.calls.hangup");
		int textW = Math.max(Math.min(90, font.width(name)), Math.max(font.width(time) + 30, hint != null ? Math.min(90, font.width(hint)) : 0));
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
		if (hint != null) {
			TextFit.draw(g, font, hint, tx, y + 41, textW, theme.textDim(), TextFit.MIN_SCALE, style.shadow());
		}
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
		int textW = Math.min(170, Math.max(font.width(title), font.width(hint)));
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
		TextFit.draw(g, font, hint, tx, y + 18, textW, incoming ? theme.accent() : theme.textDim(), TextFit.MIN_SCALE, style.shadow());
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
		bitmap(g, x, y, PHONE, color);
	}

	/** Mikrofon, 7 × 7; {@code off} streicht es durch. */
	public static void microphone(GuiGraphics g, int x, int y, boolean off, int color, int offColor) {
		bitmap(g, x, y, MICROPHONE, color);
		if (off) {
			for (int i = 0; i < 7; i++) {
				g.fill(x + i, y + 6 - i, x + i + 1, y + 7 - i, offColor);
			}
		}
	}

	/** Kamera, 7 × 7. */
	public static void camera(GuiGraphics g, int x, int y, int color) {
		bitmap(g, x, y, CAMERA, color);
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
