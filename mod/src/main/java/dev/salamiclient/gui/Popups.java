package dev.salamiclient.gui;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.modules.client.GuiScaleModule;
import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.theme.Theme;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.locale.Language;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FormattedText;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;
import net.minecraft.util.FormattedCharSequence;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

/**
 * Meldungen der Mod als Karten oben rechts: gleiten herein, bleiben ein paar Sekunden und gleiten wieder
 * hinaus. Höchstens {@link #MAX} gleichzeitig – kommt eine weitere, geht die älteste. Gezeichnet wird an der
 * Stelle der Minecraft-Toasts (siehe {@code ToastManagerMixin}): über HUD und Menüs, mit F1 ausgeblendet.
 *
 * <p>Wer eine Meldung zeigen will, ruft {@link dev.salamiclient.util.Chat} auf – dort entscheidet das Modul
 * „Meldungen als Popup“, ob sie hier oder im Chat landet.
 */
public final class Popups {
	public enum Kind {
		INFO(0xFFA88C7A),
		SUCCESS(0xFF5CC46A),
		WARN(0xFFFFB020),
		ERROR(0xFFFF5555);

		private final int color;

		Kind(int color) {
			this.color = color;
		}
	}

	/** So viele Karten stehen höchstens untereinander. */
	public static final int MAX = 4;
	/** Mehr Zeilen zeigt eine Karte nicht; der Rest endet mit „…“. */
	public static final int MAX_LINES = 3;

	private static final Identifier ICON = Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "icon/salami");
	private static final int MARGIN = 6;
	private static final int GAP = 4;
	private static final int BAR = 3;
	private static final int ICON_SIZE = 16;
	private static final int PAD = 4;
	private static final int TEXT_MAX = 170;
	private static final int LINE = 10;
	private static final long IN_MS = 220;
	private static final long OUT_MS = 260;

	private static final List<Entry> entries = new ArrayList<>();
	private static long lastFrame;

	private Popups() {}

	private static final class Entry {
		final Kind kind;
		final Component text;
		final String plain;
		long duration;
		/** Erster Frame, in dem die Karte dran war (0 = noch nie) – erst dann läuft ihre Zeit. */
		long shownAt;
		long exitAt = -1;
		float y = Float.NaN;
		List<FormattedCharSequence> lines;
		int layoutWidth = -1;
		int textWidth;

		Entry(Kind kind, Component text, long duration) {
			this.kind = kind;
			this.text = text;
			this.plain = text.getString();
			this.duration = duration;
		}

		int height() {
			return Math.max(ICON_SIZE, lines.size() * LINE - 1) + 2 * PAD;
		}

		int width() {
			return BAR + PAD + ICON_SIZE + PAD + textWidth + PAD + 2;
		}
	}

	/** Neue Karte; steht dieselbe Meldung schon da, bleibt sie nur länger stehen. */
	public static void push(Kind kind, Component text, long durationMs) {
		synchronized (entries) {
			String plain = text.getString();
			for (Entry entry : entries) {
				if (entry.exitAt < 0 && entry.kind == kind && entry.plain.equals(plain)) {
					if (entry.shownAt != 0) {
						entry.shownAt = now() - IN_MS;
					}
					entry.duration = Math.max(entry.duration, durationMs);
					return;
				}
			}
			entries.add(new Entry(kind, text, durationMs));
		}
		SalamiClient.LOG.info("[Popup] {}", text.getString());
	}

	/** Alle Karten sofort weg (Tests). */
	public static void clear() {
		synchronized (entries) {
			entries.clear();
		}
	}

	/** Texte der Karten, die gerade stehen oder hereinkommen (Tests). */
	public static List<String> visible() {
		synchronized (entries) {
			List<String> list = new ArrayList<>();
			for (Entry entry : entries) {
				if (entry.exitAt < 0) {
					list.add(entry.plain);
				}
			}
			return list;
		}
	}

	private static long now() {
		return System.nanoTime() / 1_000_000L;
	}

	/**
	 * Einmal pro Frame: Zeit weiterzählen und – außer bei {@code hidden} (F1) – zeichnen.
	 *
	 * @param top Platz, den Minecrafts eigene Toasts oben rechts gerade belegen
	 */
	public static void render(GuiGraphics g, int top, boolean hidden) {
		synchronized (entries) {
			if (entries.isEmpty()) {
				return;
			}
			long now = now();
			float dt = lastFrame == 0 ? 0 : Math.min(100, now - lastFrame);
			lastFrame = now;
			boolean animate = GuiScaleModule.animations();
			long inMs = animate ? IN_MS : 0;
			long outMs = animate ? OUT_MS : 0;

			int standing = 0;
			for (Entry entry : entries) {
				if (entry.shownAt == 0) {
					entry.shownAt = now;
				}
				if (entry.exitAt < 0 && now - entry.shownAt >= entry.duration) {
					entry.exitAt = now;
				}
				if (entry.exitAt < 0) {
					standing++;
				}
			}
			for (Iterator<Entry> it = entries.iterator(); it.hasNext();) {
				Entry entry = it.next();
				if (entry.exitAt >= 0 && now - entry.exitAt >= outMs) {
					it.remove();
				} else if (entry.exitAt < 0 && standing > MAX) {
					entry.exitAt = now;
					standing--;
				}
			}
			if (hidden || entries.isEmpty()) {
				return;
			}

			Minecraft mc = Minecraft.getInstance();
			Font font = mc.font;
			Theme theme = SalamiClient.get().theme();
			int screen = g.guiWidth();
			int textMax = Math.max(60, Math.min(TEXT_MAX, screen / 2 - 40));
			float follow = animate ? 1f - (float) Math.exp(-dt / 70f) : 1f;
			int target = top + MARGIN;
			for (Entry entry : entries) {
				if (entry.layoutWidth != textMax) {
					layout(entry, font, textMax);
				}
				entry.y = Float.isNaN(entry.y) ? target : entry.y + (target - entry.y) * follow;
				int height = entry.height();
				target += height + GAP;

				float in = inMs == 0 ? 1f : Math.min(1f, (now - entry.shownAt) / (float) inMs);
				float out = entry.exitAt < 0 ? 0f : outMs == 0 ? 1f : Math.min(1f, (now - entry.exitAt) / (float) outMs);
				float shown = (1f - (1f - in) * (1f - in) * (1f - in)) * (1f - out * out);
				if (shown <= 0.02f) {
					continue;
				}
				int width = entry.width();
				int x = screen - MARGIN - Math.round(width * shown) + Math.round((1f - shown) * MARGIN);
				draw(g, font, theme, entry, x, Math.round(entry.y), width, height, shown);
			}
		}
	}

	private static void layout(Entry entry, Font font, int textMax) {
		List<FormattedText> split = new ArrayList<>(font.getSplitter().splitLines(entry.text, textMax, Style.EMPTY));
		if (split.size() > MAX_LINES) {
			String dots = "…";
			FormattedText last = font.substrByWidth(split.get(MAX_LINES - 1), textMax - font.width(dots));
			split = new ArrayList<>(split.subList(0, MAX_LINES - 1));
			split.add(FormattedText.composite(last, FormattedText.of(dots)));
		}
		List<FormattedCharSequence> lines = new ArrayList<>();
		int width = 0;
		for (FormattedText line : split) {
			FormattedCharSequence ordered = Language.getInstance().getVisualOrder(line);
			lines.add(ordered);
			width = Math.max(width, font.width(ordered));
		}
		entry.lines = lines;
		entry.textWidth = width;
		entry.layoutWidth = textMax;
	}

	private static void draw(GuiGraphics g, Font font, Theme theme, Entry entry, int x, int y, int width, int height, float alpha) {
		GuiDraw.rounded(g, x, y, width, height, 3, GuiDraw.fade(theme.panel() | 0xF0000000, alpha));
		GuiDraw.roundedOutline(g, x, y, width, height, 3, GuiDraw.fade(theme.outline(), alpha));
		// Farbbalken links je Art der Meldung
		g.fill(x + 1, y + 3, x + BAR, y + height - 3, GuiDraw.fade(entry.kind.color, alpha));
		int white = GuiDraw.fade(0xFFFFFFFF, alpha);
		g.blitSprite(GuiDraw.TEXTURED, ICON, x + BAR + PAD, y + (height - ICON_SIZE) / 2, ICON_SIZE, ICON_SIZE, white);
		if (alpha < 0.1f) {
			return;
		}
		int color = GuiDraw.fade(theme.text() | 0xFF000000, alpha);
		int textX = x + BAR + PAD + ICON_SIZE + PAD;
		int textY = y + (height - (entry.lines.size() * LINE - 2)) / 2;
		for (FormattedCharSequence line : entry.lines) {
			GuiDraw.text(g, font, line, textX, textY, color, false);
			textY += LINE;
		}
	}
}
