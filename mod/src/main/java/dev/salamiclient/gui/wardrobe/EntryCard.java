package dev.salamiclient.gui.wardrobe;

import dev.salamiclient.capes.CapePictures;
import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.ShieldCatalog;
import dev.salamiclient.cosmetics.Unlock;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.cosmetics.outfits.Look;
import dev.salamiclient.cosmetics.outfits.Outfit;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.gui.CosmeticsScreen.Tab;
import dev.salamiclient.gui.figure.FigureIcons;
import dev.salamiclient.gui.figure.OutfitPictures;
import dev.salamiclient.gui.figure.Picture;
import dev.salamiclient.gui.figure.WornSlots;
import dev.salamiclient.gui.skin.anschnitt.Archivo;
import dev.salamiclient.gui.skin.anschnitt.Schnitt;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.core.ClientAsset;

import java.util.List;
import java.util.Locale;

/** Zeichnet die Karten der Garderobe und des Emote-Menüs. */
public final class EntryCard {
	/** Gesperrte Bilder sind etwas leiser, unter der Maus nicht. */
	private static final int DIMMED = 0xD6FFFFFF;
	private static final int FULL = 0xFFFFFFFF;
	private static final int PAD = 4;
	private static final int TEXT_W = 47;

	private EntryCard() {}

	/** Zustand einer Karte in diesem Bild. */
	public record State(boolean worn, boolean hover, boolean loved, boolean overHeart, boolean searching) {}

	/** Trefferfläche des Herzens in der Karte {@code r}. */
	public static int[] heart(int[] r) {
		return new int[] {r[2] - 14, r[1], r[2], r[1] + 14};
	}

	/** Karte 55 × 58 (Cape im eigenen Bereich: 55 × 88) mit Bild, Name und zweiter Zeile. */
	public static void draw(GuiGraphics g, Font font, Entry entry, int[] r, State s, Look now) {
		boolean locked = entry.locked();
		int fill = s.worn() ? s.hover() ? Kit.WORN_HI : Kit.WORN : s.hover() ? Kit.CARD_HI : Kit.CARD;
		Kit.box(g, r, Schnitt.R_CARD, fill);
		boolean tall = r[3] - r[1] > 60;
		int nameY = tall ? r[1] + 71 : r[1] + 42;
		float lineY = tall ? r[1] + 78.7F : r[1] + 49.7F;
		int pictureEnd = tall ? r[1] + 69 : r[1] + 39;
		String name = entry.shortName(s.searching());
		List<String> lines = Archivo.twoLines(font, Archivo.Face.BOLD, name, 6F, TEXT_W);
		boolean keepsLine = locked || s.searching() || entry.warns();
		if (lines.size() > 1 && keepsLine) {
			nameY -= 7;
			pictureEnd -= 7;
		}
		g.enableScissor(r[0] + 1, r[1] + 1, r[2] - 1, pictureEnd);
		picture(g, entry, r[0], r[1], tall, locked && !s.hover() ? DIMMED : FULL);
		g.disableScissor();

		int nameColor = locked && !s.hover() ? Kit.CALM : Kit.CREAM;
		for (int i = 0; i < lines.size(); i++) {
			Kit.text(g, font, Archivo.Face.BOLD, lines.get(i), r[0] + PAD, nameY + i * 7, 6F, TEXT_W, nameColor);
		}
		if (lines.size() == 1 || keepsLine) {
			line(g, font, entry, r[0] + PAD, lineY, s, now);
		}
		if (s.worn()) {
			Kit.check(g, r[0] + 4, r[1] + 4, 8);
		} else if (locked) {
			Kit.plate(g, r[0] + 2, r[1] + 2, "menu_lock", 6.5F, fill, s.hover() ? Kit.CREAM : Kit.QUIET);
		} else if (entry.waiting()) {
			Kit.plate(g, r[0] + 2, r[1] + 2, "clock", 6.5F, fill, Kit.WARNING);
		}
		if (entry.tab() != Tab.OUTFITS) {
			drawHeart(g, r[2] - 10F, r[1] + 4F, s);
		}
		if (s.hover()) {
			Kit.outline(g, r, Schnitt.R_CARD, Kit.CREAM);
		}
	}

	private static void drawHeart(GuiGraphics g, float x, float y, State s) {
		if (s.loved() || s.hover()) {
			Kit.icon(g, s.loved() ? "heart_filled" : "heart", x, y, 6.5F, s.loved() ? s.worn() ? Kit.CREAM : Kit.HEART : s.overHeart() ? Kit.HEART : Kit.CREAM);
		}
	}

	/** Zweite Zeile: was es ist oder was man dafür braucht. */
	private static void line(GuiGraphics g, Font font, Entry entry, float x, float y, State s, Look now) {
		Unlock unlock = entry.unlock();
		int color = s.worn() ? Kit.ON_WORN : entry.warns() ? Kit.WARNING : s.hover() ? Kit.CREAM : Kit.QUIET;
		if (unlock == null) {
			Kit.text(g, font, Archivo.Face.TEXT, entry.detail(now, s.searching()), x, y, 5.7F, TEXT_W, color);
			return;
		}
		if (s.searching()) {
			// die Art als Symbol, sonst passt „Körper · 1.500 Punkte“ nicht
			Kit.icon(g, tabIcon(entry.tab()), x, y + 0.6F, 6F, color);
			Kit.text(g, font, Archivo.Face.TEXT, unlock.briefest(), x + 8, y, 5.7F, TEXT_W - 8, color);
			return;
		}
		String text = unlock.brief();
		String bundle = unlock.bundle();
		if (!bundle.isEmpty()) {
			while (bundle.length() > 3 && Archivo.width(font, Archivo.Face.TEXT, shown(bundle, unlock) + " " + text, 5.7F) > TEXT_W) {
				bundle = bundle.substring(0, bundle.length() - 1).stripTrailing();
			}
			text = shown(bundle, unlock) + " " + text;
		}
		Kit.text(g, font, Archivo.Face.TEXT, text, x, y, 5.7F, TEXT_W, color);
	}

	private static String shown(String bundle, Unlock unlock) {
		return bundle.equals(unlock.bundle()) ? bundle : bundle + "…";
	}

	public static String tabIcon(Tab tab) {
		return "tab_" + tab.name().toLowerCase(Locale.ROOT);
	}

	private static void picture(GuiGraphics g, Entry entry, int x, int y, boolean tall, int tint) {
		switch (entry.tab()) {
			case CAPES -> {
				if (tall) {
					cape(g, entry.key(), x + 8, y + 5, 39, 62.4F, tint);
				} else {
					cape(g, entry.key(), x + 16.5F, y + 4, 22, 35.2F, tint);
				}
			}
			case SHIELDS -> WornSlots.shield(g, (ShieldCatalog.Shield) entry.part(), x + 18, y + 4, 19, 34, tint);
			case HATS -> contain(g, FigureIcons.hat((Hat) entry.part()), x + 4, y + 1.2F, 47, 40.7F, false, tint);
			case BELTS -> contain(g, FigureIcons.belt((Belt) entry.part()), x + 4, y + 1.2F, 47, 40.7F, false, tint);
			case WINGS -> contain(g, FigureIcons.wings((Wings) entry.part()), x + 4, y + 1.2F, 47, 37F, false, tint);
			case BUDDIES -> contain(g, FigureIcons.buddy((Hat) entry.part()), x + 8.5F, y + 10, 38, 28, true, tint);
			case EMOTES -> {
				Picture emote = FigureIcons.emote((Emote) entry.part());
				if (emote != null && emote.filled()) {
					emote.cover(g, x, y + 1, 55, 39, tint);
				} else {
					contain(g, emote, x + 5, y + 3, 45, 36, false, tint);
				}
			}
			case OUTFITS -> contain(g, OutfitPictures.get(entry.id(), entry.split().available()), x + 5, y + 1.5F, 45, 37, false, tint);
			case MINIME -> {
				// hat keine Karten
			}
		}
	}

	private static void contain(GuiGraphics g, Picture picture, float x, float y, float w, float h, boolean middle, int tint) {
		if (picture != null) {
			picture.contain(g, x, y, w, h, middle, tint);
		}
	}

	/** Vorderseite eines Capes; solange es lädt, bleibt eine dunkle Fläche stehen. */
	public static void cape(GuiGraphics g, String key, float x, float y, float w, float h, int tint) {
		ClientAsset.Texture texture = CapePictures.get(key);
		if (texture != null) {
			FigureIcons.cape(g, texture.texturePath(), 64, x, y, w, h, tint);
			return;
		}
		int x0 = Math.round(x);
		int y0 = Math.round(y);
		g.fill(x0, y0, Math.round(x + w), Math.round(y + h), 0x40140B0A);
		if (CapePictures.broken(key)) {
			Kit.icon(g, "menu_close", x + w / 2F - 5F, y + h / 2F - 5F, 10F, Kit.WARNING);
		}
	}

	// ------------------------------------------------------------------ Emotes

	/**
	 * Karte eines Emotes: Bild, mittiger Name, die Taste aus der Schnellwahl. Im Emote-Menü ({@code menu}) ist das unter der
	 * Maus creme, weil Loslassen es abspielt.
	 *
	 * @param key Taste (1 bis 8) oder 0
	 */
	public static void emote(GuiGraphics g, Font font, Emote emote, boolean locked, int key, int[] r, State s, boolean menu) {
		boolean cream = menu && s.hover() && !locked;
		int fill = cream ? Kit.CREAM : s.worn() ? s.hover() ? Kit.WORN_HI : Kit.WORN : s.hover() ? Kit.CARD_HI : Kit.CARD;
		int w = r[2] - r[0];
		Kit.box(g, r, Schnitt.R_CARD, fill);
		List<String> lines = Archivo.twoLines(font, Archivo.Face.TEXT, emote.displayName(), 5.7F, w - 3);
		boolean two = lines.size() > 1;
		float bottom = two ? 25F : 31F;
		Picture picture = FigureIcons.emote(emote);
		if (picture != null) {
			int tint = locked && !s.hover() ? DIMMED : FULL;
			g.enableScissor(r[0] + 1, r[1] + 1, r[2] - 1, r[1] + Math.round(bottom));
			if (picture.filled()) {
				picture.cover(g, r[0], r[1], w, bottom, tint);
			} else {
				picture.contain(g, r[0] + 3, r[1] + 2.5F, w - 6, bottom - 2.5F, false, tint);
			}
			g.disableScissor();
		}
		int color = cream ? Kit.ON_CREAM : locked && !s.hover() ? Kit.CALM : Kit.CREAM;
		for (int i = 0; i < lines.size(); i++) {
			Kit.centered(g, font, Archivo.Face.TEXT, lines.get(i), r[0] + w / 2F, r[1] + (two ? 26.8F + i * 6.3F : 32.3F), 5.7F, w - 3, color);
		}
		if (key > 0) {
			Kit.counter(g, font, r[0] + 3, r[1] + 3, key, cream ? Kit.ACCENT : Kit.WORN, Kit.WHITE);
		} else if (locked) {
			Kit.plate(g, r[0] + 2, r[1] + 2, "menu_lock", 6F, fill, s.hover() ? Kit.CREAM : Kit.QUIET);
		}
		if (!menu) {
			drawHeart(g, r[2] - 10F, r[1] + 4F, s);
		}
		if (s.hover() && !cream) {
			Kit.outline(g, r, Schnitt.R_CARD, Kit.CREAM);
		}
	}

	// ------------------------------------------------------------------ Outfits

	/** Karte 69 × 110 mit der ganzen Figur; Name und Zeile fehlen, solange das Namensfeld offen ist. */
	public static void outfit(GuiGraphics g, Font font, Entry entry, int[] r, State s, boolean changed, boolean renaming, boolean open, boolean overDots) {
		Outfit outfit = (Outfit) entry.part();
		Kit.box(g, r, Schnitt.R_CARD, s.worn() ? s.hover() ? Kit.WORN_HI : Kit.WORN : s.hover() ? Kit.CARD_HI : Kit.CARD);
		Picture picture = OutfitPictures.get(outfit.id(), entry.split().available());
		if (picture != null) {
			picture.whole(g, r[0], r[1], 69, 85, FULL);
		}
		if (!renaming) {
			int missing = entry.split().missing().size();
			Kit.text(g, font, Archivo.Face.BOLD, outfit.name(), r[0] + 6, r[1] + 89, 7F, 45, Kit.CREAM);
			String line = changed ? net.minecraft.client.resources.language.I18n.get("salami.outfits.modified") : entry.detail(Look.NOTHING, false);
			Kit.text(g, font, Archivo.Face.TEXT, line, r[0] + 6, r[1] + 98.5F, 5.7F, 45,
				missing > 0 && !changed ? Kit.WARNING : s.worn() ? Kit.ON_WORN : Kit.QUIET);
			int[] dots = dots(r);
			boolean bright = s.hover() || open;
			if (bright) {
				Kit.box(g, dots, Schnitt.R_FIELD, overDots || open ? Schnitt.CREAM_HI : Kit.CREAM);
			}
			Kit.icon(g, "menu_more", dots[0] + 2, dots[1] + 2, 8F, bright ? Kit.ON_CREAM : s.worn() ? Kit.ON_WORN : Kit.QUIET);
		}
		if (s.worn()) {
			Kit.check(g, r[0] + 5, r[1] + 5, 10);
		}
		if (s.hover() || open) {
			Kit.outline(g, r, Schnitt.R_CARD, Kit.CREAM);
		}
	}

	/** Die drei Punkte in der Ecke einer Outfit-Karte. */
	public static int[] dots(int[] r) {
		return Kit.rect(r[0] + 53, r[1] + 92, 12, 12);
	}
}
