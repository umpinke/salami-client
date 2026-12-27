package dev.salamiclient.gui.skin.anschnitt;

import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.cosmetics.WingsCatalog;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.emotes.EmoteCatalog;
import dev.salamiclient.gui.Anim;
import dev.salamiclient.gui.figure.FigureIcons;
import dev.salamiclient.gui.figure.FigureStage;
import dev.salamiclient.gui.figure.MenuFigure;
import dev.salamiclient.gui.skin.MenuView;
import dev.salamiclient.gui.skin.ModIcons;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.ChatFormatting;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Startmenü im Look „Anschnitt“: das breite Fenster mit deiner Figur ({@link FigureStage}, zeichnet der Bildschirm). Rechts
 * zwei große Kacheln für Mods (creme) und Cosmetics (rot), darunter die übrigen Menüs und sechs Schnellschalter; beim Suchen
 * stehen dort die Treffer. Zeichnen und Klicken nutzen dieselbe {@link #layout}.
 */
final class AnschnittMenuView implements MenuView {
	private static final int LEFT = FigureStage.LEFT;
	private static final int WIDTH = FigureStage.RIGHT - LEFT;
	private static final int TOP = 35;
	private static final int GAP = 5;
	private static final int BIG_H = 96;
	private static final int TILE_H = 46;
	private static final int QUICK_Y = TOP + BIG_H + 2 * (TILE_H + GAP) + GAP;
	private static final int QUICK_H = 17;
	private static final int QUICKS = 6;
	private static final int FOUND_H = 21;
	private static final List<Kind> SMALL = List.of(Kind.EMOTES, Kind.FRIENDS, Kind.MINIGAMES, Kind.HUD, Kind.CONFIGS, Kind.MUSIC);
	private static final int TILE = 0xFF3B2724;
	private static final int TILE_HI = 0xFF4A332F;

	private final Anim anim = new Anim();
	private float[] hover = new float[0];

	private record Rect(int x, int y, int w, int h) {
		boolean contains(double px, double py) {
			return px >= x && py >= y && px < x + w && py < y + h;
		}
	}

	private record Place(Entry entry, Rect at) {}

	private record Layout(List<Place> entries, List<Rect> quick) {}

	@Override
	public boolean stage() {
		return true;
	}

	private static Rect column(int col, int columns, int y, int h) {
		int span = WIDTH + GAP;
		int x0 = col * span / columns;
		return new Rect(LEFT + x0, y, (col + 1) * span / columns - GAP - x0, h);
	}

	/** Die Schnellschalter stehen weiter auseinander: ihr Rahmen erscheint erst unter der Maus. */
	private static Rect quickColumn(int col, int y) {
		Rect r = column(col, 3, y, QUICK_H);
		return new Rect(r.x() + col * 4, y, r.w() - 8, QUICK_H);
	}

	private static Layout layout(Model model) {
		List<Place> entries = new ArrayList<>();
		List<Rect> quick = new ArrayList<>();
		if (model.stage().searching()) {
			int i = 0;
			for (Entry entry : model.entries()) {
				entries.add(new Place(entry, found(i++)));
			}
			for (int k = 0; k < model.quick().size(); k++) {
				quick.add(found(i++));
			}
			return new Layout(entries, quick);
		}
		place(entries, model.entry(Kind.MODS), column(0, 2, TOP, BIG_H));
		place(entries, model.entry(Kind.COSMETICS), column(1, 2, TOP, BIG_H));
		for (int i = 0; i < SMALL.size(); i++) {
			place(entries, model.entry(SMALL.get(i)), column(i % 3, 3, TOP + BIG_H + GAP + i / 3 * (TILE_H + GAP), TILE_H));
		}
		place(entries, model.entry(Kind.PANELS), new Rect(LEFT + WIDTH - 62, QUICK_Y, 62, 13));
		for (int i = 0; i < Math.min(QUICKS, model.quick().size()); i++) {
			quick.add(quickColumn(i % 3, QUICK_Y + 15 + i / 3 * QUICK_H));
		}
		return new Layout(entries, quick);
	}

	private static void place(List<Place> entries, @Nullable Entry entry, Rect at) {
		if (entry != null) {
			entries.add(new Place(entry, at));
		}
	}

	/** Treffer der Suche: zwei Spalten. */
	private static Rect found(int index) {
		return column(index % 2, 2, TOP + index / 2 * (FOUND_H + 4), FOUND_H);
	}

	// ------------------------------------------------------------------ Zeichnen

	@Override
	public void render(GuiGraphics g, Font font, Model model, int uiW, int uiH, int mouseX, int mouseY) {
		boolean preview = mouseX <= -1000; // Vorschau in der Auswahl des Designs: verkleinert und ohne Bewegung
		if (!preview) {
			anim.frame();
			content(g, font, model, mouseX, mouseY, false);
			return;
		}
		float scale = Math.min(uiW / (float) FigureStage.W, uiH / (float) FigureStage.H);
		g.pose().pushMatrix();
		g.pose().translate((uiW - FigureStage.W * scale) / 2F, (uiH - FigureStage.H * scale) / 2F);
		g.pose().scale(scale, scale);
		FigureStage.preview(g, font);
		Archivo.fitted(g, font, Archivo.Face.WIDE, model.title(), LEFT, 18, 13, 200, Schnitt.CREAM);
		content(g, font, model, mouseX, mouseY, true);
		g.pose().popMatrix();
	}

	private void content(GuiGraphics g, Font font, Model model, int mx, int my, boolean preview) {
		Layout l = layout(model);
		boolean searching = model.stage().searching();
		if (hover.length != l.entries().size()) {
			hover = new float[l.entries().size()];
		}
		for (int i = 0; i < l.entries().size(); i++) {
			Entry entry = l.entries().get(i).entry();
			Rect r = l.entries().get(i).at();
			boolean over = !preview && r.contains(mx, my);
			float t = preview ? 0F : anim.toward(hover[i], over ? 1F : 0F);
			hover[i] = t;
			if (searching) {
				foundEntry(g, font, entry, r, over);
			} else {
				switch (entry.kind()) {
					case MODS -> mods(g, font, model, entry, r, t);
					case COSMETICS -> cosmetics(g, font, model, entry, r, t);
					case PANELS -> Archivo.right(g, font, Archivo.Face.TEXT, entry.label(), r.x() + r.w(), r.y() + r.h() / 2F, 6.5F, r.w(),
						over ? Schnitt.CREAM : 0xFFCDB3A4);
					default -> tile(g, font, entry, r, t);
				}
			}
		}
		if (searching) {
			for (int i = 0; i < l.quick().size(); i++) {
				foundMod(g, font, model.quick().get(i), l.quick().get(i), !preview && l.quick().get(i).contains(mx, my));
			}
			if (l.entries().isEmpty() && l.quick().isEmpty()) {
				Archivo.centered(g, font, Archivo.Face.TEXT, Component.translatable("salami.cosmetics.nothing_found").getString(), LEFT + WIDTH / 2F,
					TOP + 60, 8F, WIDTH, 0xFFCDB3A4);
			}
			return;
		}
		Archivo.fitted(g, font, Archivo.Face.BOLD, Component.translatable("salami.menu.quick").getString(), LEFT, QUICK_Y + 6.5F, 8F, WIDTH - 70, Schnitt.CREAM);
		for (int i = 0; i < l.quick().size(); i++) {
			quick(g, font, model.quick().get(i), l.quick().get(i), !preview && l.quick().get(i).contains(mx, my));
		}
	}

	/** Große Kachel links: die Hauptaktion, cremefarben, mit Symbolen von neun Mods (rot = an). */
	private static void mods(GuiGraphics g, Font font, Model model, Entry entry, Rect r, float t) {
		GuiDraw.rounded(g, r.x(), r.y(), r.w(), r.h(), Schnitt.R_CARD, Schnitt.mix(Schnitt.CREAM, Schnitt.CREAM_HI, t));
		ModIcons.draw(g, "menu_mods", r.x() + 8, r.y() + 8, 11, Schnitt.ON_CREAM);
		Archivo.fitted(g, font, Archivo.Face.BOLD, entry.label(), r.x() + 8, r.y() + r.h() - 23, 11F, r.w() - 90, Schnitt.ON_CREAM);
		Archivo.fitted(g, font, Archivo.Face.TEXT, model.stage().enabled(), r.x() + 8, r.y() + r.h() - 11, 6.7F, r.w() - 90, Schnitt.ON_CREAM);
		for (int i = 0; i < Math.min(9, model.stage().grid().size()); i++) {
			Quick mod = model.stage().grid().get(i);
			int x = r.x() + r.w() - 82 + i % 3 * 25;
			int y = r.y() + 12 + i / 3 * 25;
			GuiDraw.rounded(g, x, y, 22, 22, Schnitt.R_FIELD, mod.on() ? 0xFFD2352F : 0xFFEAD4C1);
			ModIcons.draw(g, mod.id(), x + 6, y + 6, 10, mod.on() ? Schnitt.WHITE : Schnitt.ON_CREAM);
		}
	}

	/** Große Kachel rechts: deine Figur von hinten mit ihren Flügeln – oder, zum Lustmachen, mit den ersten im Katalog. */
	private static void cosmetics(GuiGraphics g, Font font, Model model, Entry entry, Rect r, float t) {
		GuiDraw.rounded(g, r.x(), r.y(), r.w(), r.h(), Schnitt.R_CARD, Schnitt.mix(0xFFB52B27, 0xFFC2322D, t));
		Wings wings = MenuFigure.wings() != null ? MenuFigure.wings() : WingsCatalog.get("neon_wings");
		if (wings == null && !WingsCatalog.all().isEmpty()) {
			wings = WingsCatalog.all().get(0);
		}
		Identifier picture = wings == null ? null : FigureIcons.wings(wings);
		if (picture != null) {
			FigureIcons.blit(g, picture, r.x() + r.w() - 97, r.y() + 5, 92, 87, 0xFFFFFFFF);
		}
		ModIcons.draw(g, "menu_cosmetics", r.x() + 8, r.y() + 8, 11, Schnitt.CREAM);
		Archivo.fitted(g, font, Archivo.Face.BOLD, entry.label(), r.x() + 8, r.y() + r.h() - 23, 11F, 74, Schnitt.CREAM);
		Archivo.fitted(g, font, Archivo.Face.TEXT, model.stage().worn(), r.x() + 8, r.y() + r.h() - 11, 6.7F, 74, Schnitt.CREAM);
	}

	private static String icon(Kind kind) {
		return kind == Kind.EMOTES ? "tab_emotes" : "menu_" + kind.name().toLowerCase(Locale.ROOT);
	}

	private static void tile(GuiGraphics g, Font font, Entry entry, Rect r, float t) {
		GuiDraw.rounded(g, r.x(), r.y(), r.w(), r.h(), Schnitt.R_CARD, Schnitt.mix(TILE, TILE_HI, t));
		if (entry.kind() == Kind.EMOTES) {
			Emote emote = EmoteCatalog.get("cheer");
			if (emote == null && !EmoteCatalog.all().isEmpty()) {
				emote = EmoteCatalog.all().get(0);
			}
			Identifier picture = emote == null ? null : FigureIcons.emote(emote);
			if (picture != null) {
				FigureIcons.blit(g, picture, r.x() + r.w() - 48, r.y() + 1, 46, 44, 0xFFFFFFFF);
			}
		}
		ModIcons.draw(g, icon(entry.kind()), r.x() + 8, r.y() + 8, 11, Schnitt.CREAM);
		badge(g, font, entry, r.x() + r.w() - 8, r.y() + 8);
		float middle = r.y() + r.h() - 12F;
		float w = Archivo.fitted(g, font, Archivo.Face.BOLD, entry.label(), r.x() + 8, middle, 8.5F, r.w() - (entry.kind() == Kind.EMOTES ? 56 : 16), Schnitt.CREAM);
		if (entry.detail() != null) {
			Archivo.right(g, font, Archivo.Face.TEXT, entry.detail(), r.x() + r.w() - 8, middle, 6.5F, r.w() - 22 - w, 0xFFCDB3A4);
		}
	}

	/** Rote Marke (ungelesene Nachrichten, Anfragen), rechtsbündig bei {@code right}; Rückgabe: ihre Breite. */
	private static int badge(GuiGraphics g, Font font, Entry entry, int right, int y) {
		if (entry.badge() <= 0) {
			return 0;
		}
		String text = String.valueOf(entry.badge());
		int w = Math.max(11, (int) Math.ceil(Archivo.width(font, Archivo.Face.BOLD, text, 7.5F)) + 6);
		GuiDraw.rounded(g, right - w, y, w, 11, 5, 0xFFD2352F);
		Archivo.centered(g, font, Archivo.Face.BOLD, text, right - w / 2F, y + 5.5F, 7.5F, w, Schnitt.WHITE);
		return w;
	}

	private static void foundEntry(GuiGraphics g, Font font, Entry entry, Rect r, boolean over) {
		GuiDraw.rounded(g, r.x(), r.y(), r.w(), r.h(), Schnitt.R_FIELD, over ? Schnitt.CREAM_HI : Schnitt.CREAM);
		ModIcons.draw(g, icon(entry.kind()), r.x() + 7, r.y() + 6, 9, Schnitt.ON_CREAM);
		Archivo.fitted(g, font, Archivo.Face.BOLD, entry.label(), r.x() + 21, r.y() + r.h() / 2F, 7.5F, r.w() - 40, Schnitt.ON_CREAM);
		ModIcons.draw(g, "menu_open", r.x() + r.w() - 16, r.y() + 6, 9, Schnitt.ON_CREAM);
	}

	private static void foundMod(GuiGraphics g, Font font, Quick q, Rect r, boolean over) {
		GuiDraw.rounded(g, r.x(), r.y(), r.w(), r.h(), Schnitt.R_FIELD, over ? TILE_HI : TILE);
		ModIcons.draw(g, q.id(), r.x() + 7, r.y() + 6, 9, Schnitt.CREAM);
		Archivo.fitted(g, font, Archivo.Face.BOLD, q.label(), r.x() + 21, r.y() + r.h() / 2F, 7.5F, r.w() - 50, Schnitt.CREAM);
		Schnitt.toggle(g, r.x() + r.w() - 25, r.y() + 6, 18, 9, q.on(), over);
	}

	/** Schnellschalter: Name, Taste im Kästchen, Schalter rechts. */
	private void quick(GuiGraphics g, Font font, Quick q, Rect r, boolean over) {
		if (over) {
			GuiDraw.rounded(g, r.x() - 4, r.y(), r.w() + 8, r.h(), Schnitt.R_FIELD, TILE);
		}
		float centerY = r.y() + r.h() / 2F;
		int x = r.x();
		int toggleX = r.x() + r.w() - 18;
		int keyW = q.key() == null ? 0 : Math.max(11, (int) Math.ceil(Archivo.width(font, Archivo.Face.BOLD, q.key(), 7F)) + 6);
		int room = toggleX - 5 - x - (keyW == 0 ? 0 : keyW + 5);
		float w = Archivo.fitted(g, font, q.on() ? Archivo.Face.BOLD : Archivo.Face.TEXT, q.label(), x, centerY, 8F, room,
			q.on() || over ? Schnitt.CREAM : Schnitt.TEXT);
		if (keyW > 0) {
			int kx = x + (int) Math.ceil(w) + 5;
			Schnitt.box(g, kx, r.y() + 3, keyW, 10, 2, Schnitt.S2, Schnitt.LINE_STRONG);
			Archivo.centered(g, font, Archivo.Face.BOLD, q.key(), kx + keyW / 2F, centerY, 7F, keyW, Schnitt.TEXT);
		}
		Schnitt.toggle(g, toggleX, r.y() + 3, 18, 9, q.on(), over);
	}

	// ------------------------------------------------------------------ Eingabe

	@Override
	public Entry hit(Model model, int uiW, int uiH, double x, double y) {
		for (Place place : layout(model).entries()) {
			if (place.at().contains(x, y)) {
				return place.entry();
			}
		}
		return null;
	}

	@Override
	public int hitQuick(Model model, int uiW, int uiH, double x, double y) {
		List<Rect> quick = layout(model).quick();
		for (int i = 0; i < quick.size(); i++) {
			if (quick.get(i).contains(x, y)) {
				return i;
			}
		}
		return -1;
	}

	@Override
	public List<Component> tooltip(Font font, Model model, int uiW, int uiH, int mouseX, int mouseY) {
		int index = hitQuick(model, uiW, uiH, mouseX, mouseY);
		if (index < 0) {
			return null;
		}
		Quick q = model.quick().get(index);
		List<Component> lines = new ArrayList<>();
		lines.add(Component.literal(q.label()));
		if (q.description() != null) {
			lines.add(q.description().copy().withStyle(ChatFormatting.GRAY));
		}
		if (q.hasSettings()) {
			lines.add(Component.translatable("salami.clean.quick_settings").withStyle(ChatFormatting.DARK_GRAY));
		}
		return lines;
	}
}
