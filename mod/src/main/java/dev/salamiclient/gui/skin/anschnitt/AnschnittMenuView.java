package dev.salamiclient.gui.skin.anschnitt;

import dev.salamiclient.gui.Anim;
import dev.salamiclient.gui.skin.MenuView;
import dev.salamiclient.gui.skin.ModIcons;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.ChatFormatting;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Startmenü im Look „Anschnitt“: kleines durchscheinendes Fenster – Scheibe und „Salami“, der cremefarbene Mods-Knopf,
 * sechs ruhige Kacheln und die Schnellschalter mit echten Schaltern und der Taste im Kästchen. Gerechnet wird in der
 * natürlichen Größe {@link #W} × {@link #H}; ist die Fläche kleiner, wird alles zusammen verkleinert.
 * Zeichnen und Klicken nutzen dieselbe {@link #layout}.
 */
final class AnschnittMenuView implements MenuView {
	static final int W = 364;
	static final int H = 228;
	private static final int PAD = 12;
	private static final int COLS = 3;
	private static final int TILE_H = 27;
	private static final int QUICK_H = 16;
	/** Abstand der Spalten bei den Schnellschaltern. */
	private static final int QUICK_GAP = 18;

	private final Anim anim = new Anim();
	/** Wann zuletzt gezeichnet wurde – nach einer Pause gilt das Menü als neu geöffnet. */
	private long lastRender;
	private float open = 1F;
	private float[] hover = new float[0];

	private record Rect(int x, int y, int w, int h) {
		boolean contains(double px, double py) {
			return px >= x && py >= y && px < x + w && py < y + h;
		}
	}

	private record Layout(float ox, float oy, float scale, int height, List<Rect> entries, List<Rect> quick, int quickLabelY, int hintY) {
		double lx(double x) {
			return (x - ox) / scale;
		}

		double ly(double y) {
			return (y - oy) / scale;
		}
	}

	/** Spalte {@code col} über die volle Breite – die letzte schließt mit dem Mods-Knopf ab. */
	private static Rect column(int col, int gap, int y, int h) {
		int span = W - PAD * 2 + gap;
		int x0 = col * span / COLS;
		return new Rect(PAD + x0, y, (col + 1) * span / COLS - gap - x0, h);
	}

	private Layout layout(Model model, int uiW, int uiH) {
		List<Rect> entries = new ArrayList<>();
		List<Rect> quick = new ArrayList<>();
		int inner = W - PAD * 2;
		int y = 42;
		entries.add(new Rect(PAD, y, inner, 30));
		y += 30 + 5;
		int others = Math.max(0, model.entries().size() - 1);
		int gap = 4;
		for (int i = 0; i < others; i++) {
			entries.add(column(i % COLS, gap, y + (i / COLS) * (TILE_H + gap), TILE_H));
		}
		y += ((others + COLS - 1) / COLS) * (TILE_H + gap);
		int quickLabelY = -1;
		if (!model.quick().isEmpty()) {
			quickLabelY = y + 9;
			y += 17;
			for (int i = 0; i < model.quick().size(); i++) {
				quick.add(column(i % COLS, QUICK_GAP, y + (i / COLS) * QUICK_H, QUICK_H));
			}
			y += ((model.quick().size() + COLS - 1) / COLS) * QUICK_H;
		}
		int hintY = -1;
		if (model.hint() != null && !model.hint().isEmpty()) {
			hintY = y + 10;
			y += 16;
		}
		int height = y + 4;
		float scale = Math.min(1F, Math.min(uiW / (float) W, uiH / (float) height));
		return new Layout((uiW - W * scale) / 2F, (uiH - height * scale) / 2F, scale, height, entries, quick, quickLabelY, hintY);
	}

	// ------------------------------------------------------------------ Zeichnen

	@Override
	public void render(GuiGraphics g, Font font, Model model, int uiW, int uiH, int mouseX, int mouseY) {
		Layout l = layout(model, uiW, uiH);
		double mx = l.lx(mouseX);
		double my = l.ly(mouseY);
		boolean preview = mouseX <= -1000; // Vorschau in der Auswahl des Designs: ohne Bewegung

		long now = System.currentTimeMillis();
		if (!preview) {
			anim.frame();
			if (now - lastRender > 250) {
				open = Anim.enabled() ? 0F : 1F;
			}
			lastRender = now;
			open = anim.toward(open, 1F);
		}
		float in = preview ? 1F : Anim.easeOut(open);
		int count = model.entries().size() + model.quick().size();
		if (hover.length != count) {
			hover = new float[count];
		}

		g.pose().pushMatrix();
		g.pose().translate(l.ox(), l.oy() + (1F - in) * 10F * l.scale());
		g.pose().scale(l.scale(), l.scale());

		AnschnittSkin.window(g, 0, 0, W, l.height());
		header(g, font, model);

		for (int i = 0; i < model.entries().size() && i < l.entries().size(); i++) {
			Rect r = l.entries().get(i);
			boolean over = !preview && r.contains(mx, my);
			hover[i] = preview ? 0F : anim.toward(hover[i], over ? 1F : 0F);
			if (i == 0) {
				mods(g, font, model.entries().get(i), r, hover[i]);
			} else {
				tile(g, font, model.entries().get(i), r, hover[i]);
			}
		}
		if (!l.quick().isEmpty()) {
			Archivo.fitted(g, font, Archivo.Face.BOLD, Component.translatable("salami.clean.quick").getString(), PAD, l.quickLabelY(), 8F, W - PAD * 2, Schnitt.CREAM);
			for (int i = 0; i < l.quick().size(); i++) {
				Rect r = l.quick().get(i);
				int h = model.entries().size() + i;
				boolean over = !preview && r.contains(mx, my);
				hover[h] = preview ? 0F : anim.toward(hover[h], over ? 1F : 0F);
				quick(g, font, model.quick().get(i), r, over);
			}
		}
		if (l.hintY() >= 0) {
			Archivo.centered(g, font, Archivo.Face.TEXT, model.hint(), W / 2F, l.hintY(), 7F, W - 24, Schnitt.MUTED);
		}
		g.pose().popMatrix();
	}

	private void header(GuiGraphics g, Font font, Model model) {
		Schnitt.slice(g, PAD, 10, 24);
		float title = Archivo.fitted(g, font, Archivo.Face.WIDE, model.title(), PAD + 31, 22, 17F, 200, Schnitt.CREAM);
		Archivo.right(g, font, Archivo.Face.TEXT, model.status(), W - PAD, 22, 8F, W - PAD * 2 - 31 - title - 12, Schnitt.TEXT);
	}

	/** Der Mods-Knopf: die eine Hauptaktion, cremefarben gefüllt. */
	private void mods(GuiGraphics g, Font font, Entry entry, Rect r, float t) {
		GuiDraw.rounded(g, r.x(), r.y(), r.w(), r.h(), Schnitt.R_CARD, Schnitt.mix(Schnitt.CREAM, Schnitt.CREAM_HI, t));
		float centerY = r.y() + r.h() / 2F;
		Archivo.fitted(g, font, Archivo.Face.WIDE, entry.label(), r.x() + 12, centerY, 13F, r.w() / 2F, Schnitt.ON_CREAM);
		int right = r.x() + r.w() - 11 + Math.round(t * 2);
		ModIcons.draw(g, "menu_open", right - 12, r.y() + r.h() / 2 - 6, 12, Schnitt.ON_CREAM);
		if (entry.detail() != null) {
			Archivo.right(g, font, Archivo.Face.BOLD, entry.detail(), right - 16, centerY, 9F, r.w() / 3F, Schnitt.ON_CREAM);
		}
	}

	private static String icon(Kind kind) {
		return "menu_" + kind.name().toLowerCase(Locale.ROOT);
	}

	private void tile(GuiGraphics g, Font font, Entry entry, Rect r, float t) {
		GuiDraw.rounded(g, r.x(), r.y(), r.w(), r.h(), Schnitt.R_CARD, Schnitt.mix(Schnitt.S2, Schnitt.S4, t));
		ModIcons.draw(g, icon(entry.kind()), r.x() + 8, r.y() + 7, 13, Schnitt.CREAM);
		int right = r.x() + r.w() - 8;
		if (entry.badge() > 0) {
			String text = String.valueOf(entry.badge());
			int w = Math.max(11, (int) Math.ceil(Archivo.width(font, Archivo.Face.BOLD, text, 7.5F)) + 6);
			GuiDraw.rounded(g, right - w, r.y() + 8, w, 11, 5, Schnitt.MEAT);
			Archivo.centered(g, font, Archivo.Face.BOLD, text, right - w / 2F, r.y() + 13.5F, 7.5F, w, Schnitt.WHITE);
			right -= w + 4;
		}
		int x = r.x() + 28;
		boolean two = entry.detail() != null;
		Archivo.fitted(g, font, Archivo.Face.BOLD, entry.label(), x, r.y() + (two ? 9.5F : r.h() / 2F), 9F, right - x, Schnitt.CREAM);
		if (two) {
			Archivo.fitted(g, font, Archivo.Face.TEXT, entry.detail(), x, r.y() + 19, 7F, right - x, Schnitt.MUTED);
		}
	}

	/** Schnellschalter: Name, Taste im Kästchen, Schalter rechts. */
	private void quick(GuiGraphics g, Font font, Quick q, Rect r, boolean over) {
		if (over) {
			GuiDraw.rounded(g, r.x() - 5, r.y(), r.w() + 10, r.h(), Schnitt.R_FIELD, Schnitt.S2);
		}
		float centerY = r.y() + r.h() / 2F;
		int toggleX = r.x() + r.w() - 18;
		int keyW = q.key() == null ? 0 : Math.max(11, (int) Math.ceil(Archivo.width(font, Archivo.Face.BOLD, q.key(), 7F)) + 6);
		int room = toggleX - 5 - r.x() - (keyW == 0 ? 0 : keyW + 5);
		float w = Archivo.fitted(g, font, q.on() ? Archivo.Face.BOLD : Archivo.Face.TEXT, q.label(), r.x(), centerY, 8F, room,
			q.on() || over ? Schnitt.CREAM : Schnitt.TEXT);
		if (keyW > 0) {
			int kx = r.x() + (int) Math.ceil(w) + 5;
			Schnitt.box(g, kx, r.y() + 3, keyW, 10, 2, Schnitt.S2, Schnitt.LINE_STRONG);
			Archivo.centered(g, font, Archivo.Face.BOLD, q.key(), kx + keyW / 2F, centerY, 7F, keyW, Schnitt.TEXT);
		}
		Schnitt.toggle(g, toggleX, r.y() + 3, 18, 9, q.on(), over);
	}

	// ------------------------------------------------------------------ Eingabe

	@Override
	public Entry hit(Model model, int uiW, int uiH, double x, double y) {
		Layout l = layout(model, uiW, uiH);
		double lx = l.lx(x);
		double ly = l.ly(y);
		for (int i = 0; i < model.entries().size() && i < l.entries().size(); i++) {
			if (l.entries().get(i).contains(lx, ly)) {
				return model.entries().get(i);
			}
		}
		return null;
	}

	@Override
	public int hitQuick(Model model, int uiW, int uiH, double x, double y) {
		Layout l = layout(model, uiW, uiH);
		double lx = l.lx(x);
		double ly = l.ly(y);
		for (int i = 0; i < l.quick().size(); i++) {
			if (l.quick().get(i).contains(lx, ly)) {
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
