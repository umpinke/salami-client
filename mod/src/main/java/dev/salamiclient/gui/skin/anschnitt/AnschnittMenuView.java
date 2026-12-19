package dev.salamiclient.gui.skin.anschnitt;

import dev.salamiclient.gui.Anim;
import dev.salamiclient.gui.skin.Icons;
import dev.salamiclient.gui.skin.MenuView;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.ChatFormatting;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Startmenü im Look „Anschnitt“: ein kompaktes Fenster – Kopfband mit „SALAMI“ und der angeschnittenen
 * Scheibe, darunter der rote Mods-Knopf, sechs Kacheln und die Schnellschalter. Gerechnet wird in der
 * natürlichen Größe {@link #W} × {@link #H}; ist die Fläche kleiner, wird alles zusammen verkleinert.
 * Zeichnen und Klicken nutzen dieselbe {@link #layout}.
 */
final class AnschnittMenuView implements MenuView {
	static final int W = 364;
	static final int H = 228;
	private static final int PAD = 10;
	private static final int BAND = 44;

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

	private Layout layout(Model model, int uiW, int uiH) {
		List<Rect> entries = new ArrayList<>();
		List<Rect> quick = new ArrayList<>();
		int inner = W - PAD * 2;
		int y = BAND + 7;
		entries.add(new Rect(PAD, y, inner, 28));
		y += 28 + 5;
		int others = Math.max(0, model.entries().size() - 1);
		int cols = 3;
		int gap = 4;
		int tileW = (inner - gap * (cols - 1)) / cols;
		for (int i = 0; i < others; i++) {
			entries.add(new Rect(PAD + (i % cols) * (tileW + gap), y + (i / cols) * (25 + gap), tileW, 25));
		}
		y += ((others + cols - 1) / cols) * (25 + gap);
		int quickLabelY = -1;
		if (!model.quick().isEmpty()) {
			quickLabelY = y + 3;
			y += 14;
			for (int i = 0; i < model.quick().size(); i++) {
				quick.add(new Rect(PAD + (i % cols) * (tileW + gap), y + (i / cols) * 18, tileW, 15));
			}
			y += ((model.quick().size() + cols - 1) / cols) * 18;
		}
		int hintY = -1;
		if (model.hint() != null && !model.hint().isEmpty()) {
			hintY = y + 3;
			y += 13;
		}
		int height = y + 5;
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
		header(g, font, model, in);

		for (int i = 0; i < model.entries().size() && i < l.entries().size(); i++) {
			Rect r = l.entries().get(i);
			boolean over = !preview && r.contains(mx, my);
			hover[i] = preview ? 0F : anim.toward(hover[i], over ? 1F : 0F);
			if (i == 0) {
				mods(g, font, model.entries().get(i), r, over, hover[i]);
			} else {
				tile(g, font, model.entries().get(i), r, over, hover[i]);
			}
		}
		if (!l.quick().isEmpty()) {
			String label = Component.translatable("salami.clean.quick").getString().toUpperCase(Locale.ROOT);
			GuiDraw.text(g, font, label, PAD + 1, l.quickLabelY(), Schnitt.FAINT, false);
			int lineX = PAD + font.width(label) + 7;
			g.fill(lineX, l.quickLabelY() + 4, W - PAD, l.quickLabelY() + 5, Schnitt.LINE);
			for (int i = 0; i < l.quick().size(); i++) {
				Rect r = l.quick().get(i);
				int h = model.entries().size() + i;
				boolean over = !preview && r.contains(mx, my);
				hover[h] = preview ? 0F : anim.toward(hover[h], over ? 1F : 0F);
				chip(g, font, model.quick().get(i), r, over);
			}
		}
		if (l.hintY() >= 0) {
			TextFit.drawCentered(g, font, model.hint(), W / 2, l.hintY(), W - 24, Schnitt.FAINT);
		}
		g.pose().popMatrix();
	}

	private void header(GuiGraphics g, Font font, Model model, float in) {
		AnschnittSkin.band(g, 0, 0, W, BAND);
		// die angeschnittene Scheibe: ragt über den rechten Rand des Bands hinaus und rollt beim Öffnen herein
		g.enableScissor(1, 1, W - 1, BAND - 2);
		Schnitt.slice(g, W - 30 + (1F - in) * 40F, BAND / 2F + 5, 34);
		g.disableScissor();
		// roter Balken vor dem Titel
		g.fill(PAD, 8, PAD + 3, 36, Schnitt.MEAT);
		String title = model.title().toUpperCase(Locale.ROOT);
		Schnitt.bold(g, font, title, PAD + 9, 8, Schnitt.WHITE, 2.5F);
		TextFit.draw(g, font, model.status(), PAD + 10, 29, W - 120, Schnitt.MUTED);
	}

	/** Der Mods-Knopf: die eine Hauptaktion, in Salami-Rot. */
	private void mods(GuiGraphics g, Font font, Entry entry, Rect r, boolean over, float t) {
		int x = r.x();
		Schnitt.cut(g, x + 1, r.y() + 2, r.w(), r.h(), 6, 0x60000000);
		Schnitt.cut(g, x, r.y(), r.w(), r.h(), 6, Schnitt.mix(Schnitt.MEAT, Schnitt.MEAT_HI, t));
		g.fill(x, r.y() + r.h() - 2, x + r.w(), r.y() + r.h(), 0x38000000);
		// dunkles Feld links mit dem Symbol
		g.fill(x, r.y(), x + 28, r.y() + r.h(), Schnitt.MEAT_DARK);
		Icons.draw(g, Kind.MODS, x + 8, r.y() + 8, Schnitt.WHITE);
		Schnitt.bold(g, font, entry.label().toUpperCase(Locale.ROOT), x + 36, r.y() + 8, Schnitt.WHITE, 1.5F);
		int right = x + r.w() - 12 + Math.round(t * 3);
		Icons.chevron(g, right - 5, r.y() + 11, false, Schnitt.WHITE);
		if (entry.detail() != null) {
			Component detail = Component.literal(entry.detail()).withStyle(ChatFormatting.BOLD);
			GuiDraw.text(g, font, detail, right - 12 - font.width(detail), r.y() + 10, Schnitt.FAT, false);
		}
		if (over) {
			Schnitt.cutOutline(g, x, r.y(), r.w(), r.h(), 6, Schnitt.WHITE);
		}
	}

	private void tile(GuiGraphics g, Font font, Entry entry, Rect r, boolean over, float t) {
		int lift = Math.round(t);
		int y = r.y() - lift;
		Schnitt.box(g, r.x(), y, r.w(), r.h(), 5, Schnitt.mix(Schnitt.S2, Schnitt.S3, t), over ? Schnitt.WHITE : Schnitt.LINE);
		// roter Streifen links, wächst beim Hover zum Symbolfeld
		int bar = 3 + Math.round(t * 20);
		g.fill(r.x() + 1, y + 1, r.x() + 1 + bar, y + r.h() - 1, Schnitt.mix(Schnitt.MEAT, Schnitt.MEAT_HI, t));
		Icons.draw(g, entry.kind(), r.x() + 8, y + 7, over ? 0xFFFFFFFF : Schnitt.CREAM);
		int textW = r.w() - 32;
		TextFit.draw(g, font, entry.label(), r.x() + 28, y + (entry.detail() == null ? 9 : 4), textW, over ? 0xFFFFFFFF : Schnitt.CREAM);
		if (entry.detail() != null) {
			TextFit.draw(g, font, entry.detail(), r.x() + 28, y + 14, textW, Schnitt.MUTED);
		}
		if (entry.badge() > 0) {
			String text = String.valueOf(entry.badge());
			int w = Math.max(11, font.width(text) + 6);
			g.fill(r.x() + r.w() - w - 6, y + 7, r.x() + r.w() - 6, y + 18, Schnitt.MEAT);
			GuiDraw.text(g, font, text, r.x() + r.w() - w - 6 + (w - font.width(text) + 1) / 2, y + 9, Schnitt.WHITE, false);
		}
	}

	/** Schnellschalter: an = rote Fläche, aus = dunkel mit leerem Kästchen. */
	private void chip(GuiGraphics g, Font font, Quick q, Rect r, boolean over) {
		if (q.on()) {
			Schnitt.cut(g, r.x(), r.y(), r.w(), r.h(), 4, over ? Schnitt.MEAT_HI : Schnitt.MEAT);
			g.fill(r.x() + 5, r.y() + 5, r.x() + 10, r.y() + 10, Schnitt.WHITE);
		} else {
			Schnitt.box(g, r.x(), r.y(), r.w(), r.h(), 4, over ? Schnitt.S3 : Schnitt.S1, Schnitt.LINE);
			GuiDraw.outline(g, r.x() + 5, r.y() + 5, 5, 5, over ? Schnitt.CREAM : Schnitt.FAINT);
		}
		if (over) {
			Schnitt.cutOutline(g, r.x(), r.y(), r.w(), r.h(), 4, Schnitt.WHITE);
		}
		int keyW = q.key() == null ? 0 : font.width(q.key()) + 7;
		TextFit.draw(g, font, q.label(), r.x() + 15, r.y() + 4, r.w() - 19 - keyW, q.on() ? 0xFFFFFFFF : over ? Schnitt.CREAM : Schnitt.MUTED);
		if (q.key() != null) {
			GuiDraw.text(g, font, q.key(), r.x() + r.w() - 5 - font.width(q.key()), r.y() + 4, q.on() ? Schnitt.FAT : Schnitt.FAINT, false);
		}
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
