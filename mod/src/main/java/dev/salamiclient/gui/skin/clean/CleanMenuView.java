package dev.salamiclient.gui.skin.clean;

import dev.salamiclient.gui.skin.Icons;
import dev.salamiclient.gui.skin.MenuView;
import dev.salamiclient.gui.skin.Skin.UiState;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Startmenü der cleanen Looks in drei Aufbauten ({@link Palette.MenuLayout}): GRID (Klar), LIST (Regal),
 * HERO (Panorama, Klassik). Gerechnet wird in einer „natürlichen“ Größe; passt sie nicht auf den
 * Bildschirm, wird das ganze Menü verkleinert. Zeichnen und Klicken nutzen dieselbe {@link #layout}.
 */
final class CleanMenuView implements MenuView {
	private static final int MARGIN = 10;

	private final CleanSkin skin;

	CleanMenuView(CleanSkin skin) {
		this.skin = skin;
	}

	private record Rect(int x, int y, int w, int h) {
		boolean contains(double px, double py) {
			return px >= x && py >= y && px < x + w && py < y + h;
		}
	}

	/** Plätze in natürlichen Koordinaten; {@code ox/oy/scale} bilden sie auf den Bildschirm ab. */
	private record Layout(float ox, float oy, float scale, int width, int height, Rect header, List<Rect> entries, List<Rect> quick) {
		double lx(double x) {
			return (x - ox) / scale;
		}

		double ly(double y) {
			return (y - oy) / scale;
		}
	}

	/**
	 * Plätze des Menüs. Müsste es für die Schnellschalter deutlich verkleinert werden (kleines Fenster,
	 * große Menügröße), fallen die Schnellschalter weg – lieber lesbar als vollständig.
	 */
	private Layout layout(Font font, Model model, int uiW, int uiH) {
		Layout full = layout(font, model, uiW, uiH, true);
		if (full.scale() >= 0.85F || model.quick().isEmpty()) {
			return full;
		}
		return layout(font, model, uiW, uiH, false);
	}

	private Layout layout(Font font, Model model, int uiW, int uiH, boolean withQuick) {
		Palette.MenuLayout kind = skin.palette().menu();
		int maxW = switch (kind) {
			case GRID -> 344;
			case LIST -> 300;
			case HERO -> 344;
		};
		int width = Math.max(220, Math.min(maxW, uiW - MARGIN * 2));
		List<Rect> entries = new ArrayList<>();
		List<Rect> quick = new ArrayList<>();
		int others = Math.max(0, model.entries().size() - 1);
		int y;
		Rect header;
		switch (kind) {
			case GRID -> {
				header = new Rect(0, 0, width, 30);
				y = 38;
				entries.add(new Rect(0, y, width, 46));
				y += 46 + 8;
				int cols = 3;
				int gap = 6;
				int tileW = (width - gap * (cols - 1)) / cols;
				for (int i = 0; i < others; i++) {
					entries.add(new Rect((i % cols) * (tileW + gap), y + (i / cols) * (36 + gap), tileW, 36));
				}
				y += rows(others, cols) * (36 + gap);
			}
			case LIST -> {
				header = new Rect(0, 0, width, 32);
				y = 40;
				for (int i = 0; i <= others; i++) {
					int h = i == 0 ? 30 : 24;
					entries.add(new Rect(0, y, width, h));
					y += h + 3;
				}
				y += 4;
			}
			default -> {
				header = new Rect(0, 0, width, 40);
				y = 46;
				int buttonW = Math.min(width, 280);
				entries.add(new Rect((width - buttonW) / 2, y, buttonW, 34));
				y += 34 + 12;
				int gap = 6;
				int cols = width >= 6 * 62 + 5 * gap ? Math.max(1, others) : 3;
				int tileW = (width - gap * (cols - 1)) / cols;
				for (int i = 0; i < others; i++) {
					entries.add(new Rect((i % cols) * (tileW + gap), y + (i / cols) * (46 + gap), tileW, 46));
				}
				y += rows(others, cols) * (46 + gap);
			}
		}
		if (withQuick && !model.quick().isEmpty()) {
			y += 10; // Platz für die Überschrift „Schnellschalter“ steht im Abstand
			int cols = width >= 330 ? 3 : 2;
			int gap = 5;
			int chipW = (width - gap * (cols - 1)) / cols;
			for (int i = 0; i < model.quick().size(); i++) {
				quick.add(new Rect((i % cols) * (chipW + gap), y + (i / cols) * (20 + gap), chipW, 20));
			}
			y += rows(model.quick().size(), cols) * (20 + gap);
		}
		int height = y;
		// der Tasten-Hinweis steht nur, wenn er ohne Verkleinern unter das Menü ins Fenster passt
		int hint = model.hint() == null || model.hint().isEmpty() ? 0 : 13;
		if (height + hint > uiH - MARGIN * 2) {
			hint = 0;
		}
		float scale = Math.min(1F, Math.min((uiW - MARGIN * 2F) / width, (uiH - MARGIN * 2F - hint) / height));
		float ox = (uiW - width * scale) / 2F;
		float oy = Math.max(MARGIN, (uiH - hint - height * scale) / 2F);
		return new Layout(ox, oy, scale, width, height, header, entries, quick);
	}

	private static int rows(int count, int cols) {
		return count == 0 ? 0 : (count + cols - 1) / cols;
	}

	// ------------------------------------------------------------------ Zeichnen

	@Override
	public void render(GuiGraphics g, Font font, Model model, int uiW, int uiH, int mouseX, int mouseY) {
		Layout l = layout(font, model, uiW, uiH);
		double mx = l.lx(mouseX);
		double my = l.ly(mouseY);
		Palette p = skin.palette();

		// Fenster um das Menü: der Hintergrund ist nur noch ein leichter Schleier
		int pad = MARGIN - 2;
		int wx = Math.max(0, Math.round(l.ox()) - pad);
		int wy = Math.max(0, Math.round(l.oy()) - pad);
		int wh = Math.min(uiH - wy, Math.round(l.height() * l.scale()) + pad * 2 + (hintShown(model, l, uiH) ? 13 : 0));
		skin.surface(g, dev.salamiclient.gui.skin.Skin.Surface.WINDOW, wx, wy, uiW - wx * 2, wh);

		g.pose().pushMatrix();
		g.pose().translate(l.ox(), l.oy());
		g.pose().scale(l.scale(), l.scale());

		header(g, font, model, l, p);
		for (int i = 0; i < model.entries().size() && i < l.entries().size(); i++) {
			Entry entry = model.entries().get(i);
			Rect r = l.entries().get(i);
			boolean hover = r.contains(mx, my);
			if (i == 0) {
				mods(g, font, entry, r, hover, p);
			} else {
				tile(g, font, entry, r, hover, p);
			}
		}
		if (!l.quick().isEmpty()) {
			Rect first = l.quick().get(0);
			GuiDraw.text(g, font, Component.translatable("salami.clean.quick").getString(), first.x() + 1, first.y() - 11, p.dim(), false);
			for (int i = 0; i < l.quick().size(); i++) {
				quickChip(g, font, model.quick().get(i), l.quick().get(i), l.quick().get(i).contains(mx, my), p);
			}
		}
		g.pose().popMatrix();

		if (hintShown(model, l, uiH)) {
			TextFit.drawCentered(g, font, model.hint(), uiW / 2, Math.round(l.oy() + l.height() * l.scale()) + 3, uiW - 20, CleanSkin.alpha(p.dim(), 0xC0));
		}
	}

	private static boolean hintShown(Model model, Layout l, int uiH) {
		return model.hint() != null && !model.hint().isEmpty() && l.scale() == 1F && l.oy() + l.height() + 13 <= uiH - MARGIN + 2;
	}

	private void header(GuiGraphics g, Font font, Model model, Layout l, Palette p) {
		Rect h = l.header();
		switch (p.menu()) {
			case GRID -> {
				skin.bold(g, font, model.title(), h.x(), h.y(), skin.titleColor(), 2F);
				TextFit.draw(g, font, model.status(), h.x() + 1, h.y() + 20, h.w(), p.dim());
			}
			case LIST -> {
				skin.accentFill(g, h.x(), h.y() + 2, 28, 28, 6, false);
				Icons.draw(g, Kind.MODS, h.x() + 8, h.y() + 10, p.onAccent());
				skin.bold(g, font, model.title(), h.x() + 36, h.y() + 4, skin.titleColor(), 1.5F);
				TextFit.draw(g, font, model.status(), h.x() + 36, h.y() + 19, h.w() - 36, p.dim());
			}
			default -> {
				String title = model.title().toUpperCase(java.util.Locale.ROOT);
				int w = skin.boldWidth(font, title, 3F);
				skin.bold(g, font, title, h.x() + (h.w() - w) / 2, h.y(), skin.titleColor(), 3F);
				TextFit.drawCentered(g, font, model.status(), h.x() + h.w() / 2, h.y() + 29, h.w(), p.dim());
			}
		}
	}

	private void mods(GuiGraphics g, Font font, Entry entry, Rect r, boolean hover, Palette p) {
		switch (p.menu()) {
			case GRID -> {
				skin.row(g, r.x(), r.y(), r.w(), r.h(), false, UiState.of(hover));
				skin.accentFill(g, r.x() + 8, r.y() + 8, 30, 30, 5, hover);
				Icons.draw(g, Kind.MODS, r.x() + 17, r.y() + 17, p.onAccent());
				skin.bold(g, font, entry.label(), r.x() + 48, r.y() + 11, p.text(), 1.5F);
				if (entry.detail() != null) {
					TextFit.draw(g, font, entry.detail(), r.x() + 48, r.y() + 27, r.w() - 80, p.dim());
				}
				Icons.chevron(g, r.x() + r.w() - 18, r.y() + 19, false, hover ? p.text() : p.dim());
			}
			case LIST -> {
				GuiDraw.rounded(g, r.x(), r.y(), r.w(), r.h(), 6, CleanSkin.alpha(p.accent(), hover ? 0x48 : 0x30));
				skin.accentFill(g, r.x() + 5, r.y() + 4, 22, 22, 6, hover);
				Icons.draw(g, Kind.MODS, r.x() + 10, r.y() + 9, p.onAccent());
				skin.bold(g, font, entry.label(), r.x() + 34, r.y() + 11, p.text(), 1F);
				detail(g, font, entry, r, CleanSkin.mix(p.accent(), 0xFFFFFFFF, 0.5F));
			}
			default -> {
				skin.shadow(g, r.x(), r.y(), r.w(), r.h(), p.controlRadius());
				skin.accentFill(g, r.x(), r.y(), r.w(), r.h(), p.controlRadius(), hover);
				skin.goldRim(g, r.x(), r.y(), r.w(), r.h(), p.controlRadius(), hover);
				String label = entry.label();
				int labelW = skin.boldWidth(font, label, 1.5F);
				int total = Icons.BIG + 8 + labelW;
				int x = r.x() + (r.w() - total) / 2;
				Icons.draw(g, Kind.MODS, x, r.y() + 11, p.onAccent());
				skin.bold(g, font, label, x + Icons.BIG + 8, r.y() + 11, p.onAccent(), 1.5F);
				if (entry.detail() != null && r.w() - total > 90) {
					String d = entry.detail();
					GuiDraw.text(g, font, d, r.x() + r.w() - 10 - font.width(d), r.y() + 13, CleanSkin.alpha(p.onAccent(), 0xB0), false);
				}
			}
		}
	}

	private void tile(GuiGraphics g, Font font, Entry entry, Rect r, boolean hover, Palette p) {
		switch (p.menu()) {
			case GRID -> {
				skin.row(g, r.x(), r.y(), r.w(), r.h(), false, UiState.of(hover));
				GuiDraw.rounded(g, r.x() + 7, r.y() + 7, 22, 22, 4, hover ? CleanSkin.alpha(p.accent(), 0x40) : p.raised());
				Icons.draw(g, entry.kind(), r.x() + 12, r.y() + 12, hover ? p.text() : p.dim());
				int textW = r.w() - 42;
				TextFit.draw(g, font, entry.label(), r.x() + 36, r.y() + (entry.detail() == null ? 14 : 9), textW, p.text());
				if (entry.detail() != null) {
					TextFit.draw(g, font, entry.detail(), r.x() + 36, r.y() + 20, textW, p.dim());
				}
			}
			case LIST -> {
				skin.row(g, r.x(), r.y(), r.w(), r.h(), false, UiState.of(hover));
				GuiDraw.rounded(g, r.x() + 5, r.y() + 2, 20, 20, 6, hover ? CleanSkin.alpha(p.accent(), 0x40) : p.raised());
				Icons.draw(g, entry.kind(), r.x() + 9, r.y() + 6, hover ? p.text() : p.dim());
				TextFit.draw(g, font, entry.label(), r.x() + 34, r.y() + 8, r.w() - 110, p.text());
				detail(g, font, entry, r, p.dim());
			}
			default -> {
				skin.row(g, r.x(), r.y(), r.w(), r.h(), false, UiState.of(hover));
				Icons.draw(g, entry.kind(), r.x() + (r.w() - Icons.BIG) / 2, r.y() + 9, hover ? p.accentHover() : p.text());
				TextFit.drawCentered(g, font, entry.label(), r.x() + r.w() / 2, r.y() + 27, r.w() - 6, hover ? p.text() : p.dim());
				if (hover) {
					g.fill(r.x() + 8, r.y() + r.h() - 2, r.x() + r.w() - 8, r.y() + r.h(), p.accent());
				}
			}
		}
		if (entry.badge() > 0) {
			skin.badge(g, font, r.x() + r.w() - 3, r.y() + 3, String.valueOf(entry.badge()));
		}
	}

	/** Zusatzangabe rechts in einer Listenzeile (mit Pfeil). */
	private void detail(GuiGraphics g, Font font, Entry entry, Rect r, int color) {
		int right = r.x() + r.w() - 10;
		Icons.chevron(g, right - 5, r.y() + (r.h() - 7) / 2 + 1, false, color);
		if (entry.detail() != null && entry.badge() == 0) {
			String d = GuiDraw.ellipsize(font, entry.detail(), 90);
			GuiDraw.text(g, font, d, right - 12 - font.width(d), r.y() + (r.h() - 8) / 2, color, false);
		}
	}

	private void quickChip(GuiGraphics g, Font font, Quick q, Rect r, boolean hover, Palette p) {
		GuiDraw.rounded(g, r.x(), r.y(), r.w(), r.h(), p.controlRadius(), hover ? p.cardHover() : CleanSkin.alpha(p.card(), 0xE0));
		skin.toggle(g, r.x() + 6, r.y() + 6, q.on(), UiState.of(hover));
		int textX = r.x() + 28;
		int keyW = q.key() == null ? 0 : font.width(q.key()) + 6;
		TextFit.draw(g, font, q.label(), textX, r.y() + 6, r.w() - 34 - keyW, q.on() ? p.text() : p.dim());
		if (q.key() != null) {
			GuiDraw.text(g, font, q.key(), r.x() + r.w() - 6 - font.width(q.key()), r.y() + 6, CleanSkin.alpha(p.dim(), 0xA0), false);
		}
	}

	// ------------------------------------------------------------------ Eingabe

	@Override
	public Entry hit(Model model, int uiW, int uiH, double x, double y) {
		Layout l = layout(net.minecraft.client.Minecraft.getInstance().font, model, uiW, uiH);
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
		Layout l = layout(net.minecraft.client.Minecraft.getInstance().font, model, uiW, uiH);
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
			lines.add(q.description().copy().withStyle(net.minecraft.ChatFormatting.GRAY));
		}
		if (q.hasSettings()) {
			lines.add(Component.translatable("salami.clean.quick_settings").withStyle(net.minecraft.ChatFormatting.DARK_GRAY));
		}
		return lines;
	}
}
